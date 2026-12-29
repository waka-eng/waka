import jpeg from 'jpeg-js';

type Pixels = {width:number; height:number; data:Uint8ClampedArray};
type HeifImage = {
  readonly handle: unknown;
  is_primary(): boolean;
  get_width(): number;
  get_height(): number;
  display(pixels:Pixels, callback:(result:Pixels|null)=>void): void;
  free(): void;
};
type Decoder = {decoder:number|null; decode(bytes:Uint8Array):HeifImage[]};
type Channel = {width:number; height:number; stride:number; bits_per_pixel:number; data:Uint8Array};
type Heif = {
  heif_js_decode_image2(handle:unknown, colorspace:unknown, chroma:unknown): Promise<{code?:number; image?:unknown; channels?:Channel[]}|undefined>;
  heif_image_release(image:unknown): void;
  heif_colorspace:{heif_colorspace_RGB:unknown}; heif_chroma:{heif_chroma_interleaved_RGB:unknown};
  HeifDecoder: new()=>Decoder;
  heif_context_free(context:number):void;
};

// Standard 12 MP mobile photos (including 4032 × 3024) fit this bound.
// Each invocation permits one decoder so the RGBA and WASM heaps cannot
// multiply with the worker's job concurrency.
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 8192;
let modulePromise:Promise<Heif>|undefined;

function heifModule() {
  // The ESM bundle embeds its WASM. There is no external file or service.
  // @ts-expect-error The pinned embedded ESM initializer has no declaration.
  return import('libheif-js/libheif-wasm/libheif-bundle.mjs').then(async ({default:load}) =>
    await load({print:()=>{},printErr:()=>{}}) as Heif);
}

export class HeifImageError extends Error {
  constructor(readonly transient:boolean) {
    super(transient?'HEIF decoder unavailable':'HEIF image could not be converted within size limits');
  }
}

let converting=false;
export async function heifInferenceJpeg(bytes:Uint8Array, byteLimit:number):Promise<Uint8Array> {
  if (!bytes.length || bytes.length>byteLimit) throw new HeifImageError(false);
  if (converting) throw new HeifImageError(true);
  converting=true;
  try {
    const heif=await (modulePromise??=heifModule().catch(()=>{
      modulePromise=undefined;
      throw new HeifImageError(true);
    }));
    const decoder=new heif.HeifDecoder();
    let images:HeifImage[]=[];
    try {
      images=decoder.decode(bytes);
      const primary=images.find(image=>image.is_primary());
      if(!primary)throw new HeifImageError(false);
      const width=primary.get_width(),height=primary.get_height();
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
         width>MAX_SIDE||height>MAX_SIDE||width*height>MAX_PIXELS)throw new HeifImageError(false);
      const pixels=await new Promise<Pixels|null>(resolve=>{
        primary.display({width,height,data:new Uint8ClampedArray(width*height*4)},resolve);
      });
      if(!pixels||pixels.width!==width||pixels.height!==height)throw new HeifImageError(false);
      const image=jpeg.encode(pixels,85).data;
      if(image.length>byteLimit)throw new HeifImageError(false);
      return image;
    } catch {
      throw new HeifImageError(false);
    } finally {
      for(const image of images)image.free();
      if(decoder.decoder!==null)heif.heif_context_free(decoder.decoder);
    }
  } finally {
    converting=false;
  }
}

/** Every photo an iPhone takes, up to its 48 MP. What the decoder needs is
 * bounded by this (264 MB at the most), and what is drawn is made small enough
 * before it leaves the decoder's memory. */
const SEEN_PIXELS=50_000_000,SEEN_SIDE=16_384;
/** As sharp as four times over on a phone; the original stays for the rest. */
export const SEEN_EDGE=4096;
const WAITING_AT_MOST=4;
let last:Promise<unknown>=Promise.resolve(),waiting=0;

/**
 * A HEIF photo as a JPEG any browser draws, the right way up. One at a time in
 * a process, the others in line behind it (a few; past that it is transient).
 * It carries the pixels and, where the photo is in it, the name of its colours:
 * no place, no device, no time.
 */
export async function heifPicture(bytes:Uint8Array, edge=SEEN_EDGE):Promise<Uint8Array>{
  if(!bytes.length)throw new HeifImageError(false);
  if(waiting>=WAITING_AT_MOST)throw new HeifImageError(true);
  waiting++;
  const turn=last.then(()=>drawn(bytes,edge));
  last=turn.catch(()=>undefined);
  try{return await turn;}finally{waiting--;}
}
async function drawn(bytes:Uint8Array,edge:number):Promise<Uint8Array>{
  /* Its own decoder each time: this memory grows and is never given back while it lives. */
  const heif=await heifModule().catch(()=>{throw new HeifImageError(true);});
  const decoder=new heif.HeifDecoder();
  let images:HeifImage[]=[];
  try{
    images=decoder.decode(bytes);
    const primary=images.find(image=>image.is_primary());
    const width=primary?.get_width()??0,height=primary?.get_height()??0;
    if(!primary||!(width>0&&height>0&&width<=SEEN_SIDE&&height<=SEEN_SIDE&&width*height<=SEEN_PIXELS))throw new HeifImageError(false);
    const result=await heif.heif_js_decode_image2(primary.handle,heif.heif_colorspace.heif_colorspace_RGB,heif.heif_chroma.heif_chroma_interleaved_RGB);
    const plane=result?.channels?.[0];
    if(!plane||result?.code||plane.width!==width||plane.height!==height)throw new HeifImageError(false);
    const pixels=scaled(plane,edge);
    heif.heif_image_release(result!.image);
    return withColours(jpeg.encode(pixels,85).data,bytes);
  }catch{throw new HeifImageError(false);}
  finally{
    try{
      for(const image of images)image.free();
      if(decoder.decoder!==null)heif.heif_context_free(decoder.decoder);
    }catch{/* a decoder that fell over is dropped whole */}
  }
}
/** Read straight from the decoder's memory, so the whole photo is never held twice. */
function scaled({data,width,height,stride}:Channel,edge:number){
  const by=Math.min(1,edge/Math.max(width,height)),w=Math.max(1,Math.round(width*by)),h=Math.max(1,Math.round(height*by));
  const out=Buffer.allocUnsafe(w*h*4);
  for(let y=0,o=0;y<h;y++){
    const top=Math.floor(y*height/h),bottom=Math.max(top+1,Math.floor((y+1)*height/h));
    for(let x=0;x<w;x++){
      const left=Math.floor(x*width/w),right=Math.max(left+1,Math.floor((x+1)*width/w));
      let r=0,g=0,b=0;
      for(let j=top;j<bottom;j++)for(let i=left,at=j*stride+left*3;i<right;i++,at+=3){r+=data[at]!;g+=data[at+1]!;b+=data[at+2]!;}
      const n=(bottom-top)*(right-left);
      out[o++]=r/n;out[o++]=g/n;out[o++]=b/n;out[o++]=255;
    }
  }
  return {width:w,height:h,data:out};
}
/** An iPhone's photo is in Display P3 and says so in a small colour profile. A
 * JPEG without it is drawn dull. Only that profile is carried over. */
function withColours(image:Uint8Array,from:Uint8Array):Uint8Array{
  const source=Buffer.from(from.buffer,from.byteOffset,from.byteLength),at=source.indexOf('colrprof','latin1');
  if(at<4)return image;
  const profile=source.subarray(at+8,at-4+source.readUInt32BE(at-4));
  if(profile.length<128||profile.length>4096||profile.toString('latin1',36,40)!=='acsp'||!profile.includes(Buffer.from('\0D\0i\0s\0p\0l\0a\0y\0 \0P\x003','latin1')))return image;
  const head=Buffer.from('\xff\xe2\0\0ICC_PROFILE\0\x01\x01','latin1');head.writeUInt16BE(profile.length+16,2);
  return Buffer.concat([image.subarray(0,2),head,profile,image.subarray(2)]);
}
