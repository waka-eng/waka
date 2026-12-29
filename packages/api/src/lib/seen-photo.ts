/**
 * ONE JPEG OF ONE HEIC PHOTO, MADE ONCE. An iPhone's own format is drawn by
 * Safari alone; every other browser showed a blank where the photo is. The
 * photo itself is never changed: beside it in the file store, under its own
 * key, stands the JPEG, made the first time a browser that cannot draw the
 * photo asks for it, and gone when the photo goes (`withSeenCopies`).
 *
 * The ledger (`attachment_objects`) holds the turn. A row is written BEFORE
 * the file, so a file is never there that nothing knows of: one whose maker
 * died, or whose photo was taken away meanwhile, comes due and is swept. A
 * photo that cannot be converted is written down as that and not tried again.
 */
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { attachmentObjects } from '../db/index.js';
import { getAttachmentsBucket } from './attachment-storage.js';
import { attachmentKeyHash, attachmentStorageScope, drainAttachmentObjects } from './attachment-sweep.js';
import { unreferencedAttachmentKeys } from './conversation-attachments.js';
import type { getDb } from './db.js';
import { HeifImageError, heifPicture } from './heif-image.js';
import { MAX_ATTACHMENT_UPLOAD_BYTES } from './inspiration-attachment-input.js';
import { seenKey } from './seen-key.js';

/** A maker is given this long; then another may. */
const TURN_MS=90_000,SWEEP_MS=10*60_000;
/** How long one that finds it being made stands by. */
const STAND_BY_MS=20_000,LOOK_MS=400;
const CANNOT='cannot_convert';

export const isHeifType=(type:string|null)=>/^image\/hei[cf]$/i.test(type?.trim()??'');

/** The key of the JPEG; `cannot` when this photo has none; `later` when it is not there yet. */
export async function seenPhoto(db:ReturnType<typeof getDb>,s3:S3Client,photo:string):Promise<{key:string}|'cannot'|'later'>{
  const Key=seenKey(photo),Bucket=getAttachmentsBucket(),here=eq(attachmentObjects.keyHash,attachmentKeyHash(Key));
  const there=()=>s3.send(new HeadObjectCommand({Bucket,Key}),{abortSignal:AbortSignal.timeout(8_000)}).then(()=>true,(error:{$metadata?:{httpStatusCode?:number}})=>{
    if(error.$metadata?.httpStatusCode===404)return false;throw error;});
  const mine=async()=>(await db.insert(attachmentObjects).values({keyHash:attachmentKeyHash(Key),key:Key,storageScope:attachmentStorageScope(),
      uploadExpiresAt:new Date(Date.now()+TURN_MS),dueAt:new Date(Date.now()+SWEEP_MS)})
    .onConflictDoUpdate({target:attachmentObjects.keyHash,set:{key:Key,storageScope:attachmentStorageScope(),uploadExpiresAt:new Date(Date.now()+TURN_MS),dueAt:new Date(Date.now()+SWEEP_MS)},
      setWhere:and(isNull(attachmentObjects.closedAt),or(isNull(attachmentObjects.uploadExpiresAt),lt(attachmentObjects.uploadExpiresAt,new Date())),sql`${attachmentObjects.lastError} IS DISTINCT FROM ${CANNOT}`)})
    .returning({hash:attachmentObjects.keyHash})).length>0;
  for(const until=Date.now()+STAND_BY_MS;;await new Promise(resolve=>setTimeout(resolve,LOOK_MS))){
    const [row]=await db.select({error:attachmentObjects.lastError,closed:attachmentObjects.closedAt}).from(attachmentObjects).where(here).limit(1);
    if(row?.error===CANNOT)return 'cannot';
    if(row&&await there())return {key:Key};
    if(row?.closed)return 'later';
    if(await mine())break;
    if(Date.now()>until)return 'later';
  }
  const rest={key:null,uploadExpiresAt:null,dueAt:null};
  try{
    const whole=await s3.send(new GetObjectCommand({Bucket,Key:photo}),{abortSignal:AbortSignal.timeout(20_000)});
    if((whole.ContentLength??0)>MAX_ATTACHMENT_UPLOAD_BYTES)throw new HeifImageError(false);
    const Body=await heifPicture(await whole.Body!.transformToByteArray());
    await s3.send(new PutObjectCommand({Bucket,Key,Body,ContentType:'image/jpeg'}),{abortSignal:AbortSignal.timeout(20_000)});
  }catch(error){
    const never=error instanceof HeifImageError&&!error.transient;
    /* Not there, or perhaps half there: only a photo that can have none is settled now. */
    await db.update(attachmentObjects).set(never?{...rest,lastError:CANNOT}:{uploadExpiresAt:null}).where(here);
    return never?'cannot':'later';
  }
  /* TAKEN AWAY WHILE IT WAS BEING MADE: what was just written goes as well. */
  if((await unreferencedAttachmentKeys(db,[Key])).length){
    await db.update(attachmentObjects).set({key:Key,uploadExpiresAt:null,dueAt:new Date()}).where(here);
    await drainAttachmentObjects(db,{keys:[Key]});
    return 'later';
  }
  await db.update(attachmentObjects).set(rest).where(here);
  return {key:Key};
}
