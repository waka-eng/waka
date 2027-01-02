// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): nothing at a module seam. Canvas `getContext` and `toBlob`
 * have no drawing implementation in jsdom. Record the real renderer's
 * destination coordinates and text, rather than stubbing its arrangement.
 * Actual pixels are also verified through the browser share workflow. */
import { expect, it, vi } from 'vitest';
import { renderShareCard } from '../src/lib/principle-artifact';

const short='다시 보고 싶은 화면';
const long='다시 보고 싶은 화면을 저장했어요. 나중에도 이 화면을 다시 보고 싶어요.';
it.each([[400,800,short],[1600,800,short],[1000,400,short],[400,800,long]] as const)(
  'preserves the whole %sx%s photo and its caption', async (width,height,text) => {
    const photo=document.createElement('canvas');
    photo.width=width;photo.height=height;
    const drawImage=vi.fn(),fillText=vi.fn();
    const noop=()=>{};
    const context=new Proxy({
      drawImage,fillText,measureText:(value:string)=>({width:value.length*28}),
      createLinearGradient:()=>({addColorStop:noop}),
      createRadialGradient:()=>({addColorStop:noop}),
    },{get:(target,key)=>Reflect.has(target,key)?Reflect.get(target,key):noop});
    const canvas=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){
      // The creature's own sprite has no canvas in jsdom; the card does.
      return this.width===1080?context:null;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);
    const blob=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(new Blob(['fixture'],{type:'image/png'})));
    try{
      const result=await renderShareCard({items:[{text}],name:'',appearance:'dark',format:'square',kind:'inspiration',proof:'Kept today',photo});
      const draws=drawImage.mock.calls.filter(call=>call[0]===photo);
      expect(draws).toHaveLength(1);
      // The 5-argument draw uses the complete source, not a cropped rectangle.
      expect(draws[0]).toHaveLength(5);
      const [,x,y,w,h]=draws[0]!;
      expect(Math.abs(w/h-width/height)).toBeLessThan(0.02);
      expect(x).toBeGreaterThanOrEqual(result.layout.bubble.x);
      expect(x+w).toBeLessThanOrEqual(result.layout.bubble.x+result.layout.bubble.w);
      expect(y+h).toBeLessThan(result.layout.text.y);
      expect(y+h).toBeLessThan(result.layout.edit.y);
      const captionLines=fillText.mock.calls.map(call=>call[0] as string).filter(line=>line!=='Kept today'&&line!=='WAKA');
      expect(captionLines.join('').replace(/\s/g,'')).toBe(text.replace(/\s/g,''));
      expect(captionLines.every(line=>line.length*28<=result.layout.text.w)).toBe(true);
      if(height>width&&text===short)expect(result.layout.bubble.w).toBeLessThan(856);
    }finally{canvas.mockRestore();blob.mockRestore();}
  }
);
