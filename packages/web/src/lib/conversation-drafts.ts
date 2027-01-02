import {isConversationOpening,type ConversationOpening} from './conversation-opening';
import {discardMessageAttachment,uploadMessageAttachment} from './api/attachments';
import {bytesOf,holdBytes,letGoOfBytes} from './staged-bytes';
import {profileStorageKey,type ProfileStorageScope} from './profile-storage';
export interface ConversationDraft{opening?:ConversationOpening|null;id:string;writer:string;updatedAt:number;content:string;revision:number;pending:boolean;correctsMessageId?:string;conversationId?:string;
  /** Whose memory a NEW chat answers from, kept with the first message so a reload re-sends it the same way. */
  talkWith?:'agent'|'both';
  /** Which agent `talkWith` names — kept with it, so a retried create asks
      for the same memory even if the agent shown has changed since. */
  agentId?:string;
  attachments?:ConversationDraftAttachment[];
  /** A photo or file of a chat deleted elsewhere did not come with it: said once, where this opens. */
  photoLeft?:true}
/* THE PHOTOS AND FILES ALREADY UPLOADED FOR THIS MESSAGE (2026-10-16).
 * Founder: chat attachments are kept "in the draft (persist with the draft
 * like talkWith/agentId) so a reload keeps them". Only what the server has
 * staged is here — its id is what the send names in `attachmentIds` — so a
 * draft read back tomorrow can still be sent with its chips. An upload still
 * in flight is a `File` in memory and cannot outlive the tab; it is not
 * written down, because a chip restored without its bytes could never finish.
 * The message `id` these were staged under must not change while any are
 * here, which `ConversationPanel`'s `edit` keeps. */
export interface ConversationDraftAttachment{id:string;type:'image'|'file';name:string|null;contentType:string|null;size:number|null}
export interface StoredConversationDraft{key:string;raw:string;value:ConversationDraft}
const prefix=(scope:ProfileStorageScope,id:string)=>profileStorageKey(scope,`conversation:${id}:draft:`)!;
const uuid=(value:unknown)=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value);
function valid(row:ConversationDraft,maxRevision=200){return row&&(row.opening==null||isConversationOpening(row.opening))&&uuid(row.id)&&uuid(row.writer)&&Number.isFinite(row.updatedAt)&&typeof row.content==='string'&&row.content.length<=40_000/* longer than one message holds: said, and kept (2026-12-29) */&&Number.isSafeInteger(row.revision)&&row.revision>=0&&row.revision<=maxRevision&&typeof row.pending==='boolean'&&(row.correctsMessageId===undefined||uuid(row.correctsMessageId))&&(row.conversationId===undefined||uuid(row.conversationId))&&(row.talkWith===undefined||row.talkWith==='agent'||row.talkWith==='both')&&(row.agentId===undefined||uuid(row.agentId))&&(row.attachments===undefined||Array.isArray(row.attachments)&&row.attachments.length<=6&&row.attachments.every(attached));}
const attached=(item:ConversationDraftAttachment)=>Boolean(item)&&uuid(item.id)&&(item.type==='image'||item.type==='file')&&(item.name===null||typeof item.name==='string')&&(item.contentType===null||typeof item.contentType==='string')&&(item.size===null||Number.isSafeInteger(item.size));
export function readConversationDrafts(scope:ProfileStorageScope,id:string){
  const start=prefix(scope,id);return Object.keys(localStorage).filter(key=>key.startsWith(start)).map(key=>{const raw=localStorage.getItem(key)!,value=JSON.parse(raw) as ConversationDraft;if(!valid(value,id.startsWith('thought:')?Number.MAX_SAFE_INTEGER:200)||key!==start+value.id)throw new Error('Unreadable conversation draft');return {key,raw,value};}).sort((a,b)=>b.value.updatedAt-a.value.updatedAt||a.key.localeCompare(b.key));
}
/**
 * WHAT WAS LEFT UNSENT IN A NEW CHAT (2026-12-28). A new chat has no address of
 * its own, so once the phone closed the app its words came back only by pressing
 * the same line again. The newest of them, with the journal they are under; the
 * draft names what they answer (`opening`), never its words. `principleId`: only
 * those about that principle. After a week they wait under their line alone, as
 * long as a photo staged with them lives. `begun`: a chat already begun counts
 * too (its journal is its id): once WAKA has gone on, the words are under it.
 */
export function leftUnsent(scope:ProfileStorageScope,principleId?:string,now=Date.now(),begun=false):{journal:string;value:ConversationDraft}|null{
  const base=profileStorageKey(scope,'conversation:');if(!base)return null;
  let newest:{journal:string;value:ConversationDraft}|null=null;
  try{for(const key of Object.keys(localStorage)){
    if(!key.startsWith(base))continue;
    const at=key.lastIndexOf(':draft:'),journal=key.slice(base.length,at);
    if(at<0||!(journal.startsWith('new:')||begun&&uuid(journal))||key.slice(at+7).includes(':'))continue;
    let value:ConversationDraft;try{value=JSON.parse(localStorage.getItem(key)!) as ConversationDraft;if(!valid(value))continue;}catch{continue;}
    const about=uuid(journal.slice(4))?journal.slice(4):value.opening?.kind==='source'&&value.opening.source.kind==='principle'?value.opening.source.id:undefined;
    if(principleId&&about!==principleId||!value.content.trim()&&!value.attachments?.length&&!value.photoLeft||now-value.updatedAt>7*86_400_000||newest&&newest.value.updatedAt>=value.updatedAt)continue;
    newest={journal,value};
  }}catch{return null;}
  return newest;
}
export type PendingConversationDraft=StoredConversationDraft&{journal:string};
/** Every message sent from this device that the server has not said it has, oldest first (`chat-outbox`). */
export function pendingConversationDrafts(scope:ProfileStorageScope):PendingConversationDraft[]{
  const base=profileStorageKey(scope,'conversation:');if(!base)return [];const found:PendingConversationDraft[]=[];
  try{for(const key of Object.keys(localStorage)){
    const at=key.lastIndexOf(':draft:'),journal=key.slice(base.length,at),raw=key.startsWith(base)&&at>0?localStorage.getItem(key):null;
    if(!raw||key.slice(at+7).includes(':')||!(journal.startsWith('new:')||uuid(journal)))continue;
    try{const value=JSON.parse(raw) as ConversationDraft;if(valid(value)&&value.pending&&(uuid(journal)||value.conversationId))found.push({key,raw,value,journal});}catch{/* not one of ours */}
  }}catch{return [];}
  return found.sort((a,b)=>a.value.updatedAt-b.value.updatedAt);
}
export function storeConversationDraft(scope:ProfileStorageScope,id:string,value:ConversationDraft,previous?:StoredConversationDraft){
  if(!valid(value,id.startsWith('thought:')?Number.MAX_SAFE_INTEGER:200))throw new Error('Invalid conversation draft');const key=prefix(scope,id)+value.id,raw=JSON.stringify(value),existing=localStorage.getItem(key);
  if(existing!==null&&existing!==raw&&(previous?.key!==key||previous.raw!==existing))throw new Error('Draft changed in another tab');
  localStorage.setItem(key,raw);if(localStorage.getItem(key)!==raw)throw new Error('Draft was not saved');return {key,raw,value};
}
export function clearConversationDraft(row:StoredConversationDraft){if(localStorage.getItem(row.key)===row.raw)localStorage.removeItem(row.key);}
/**
 * ITS CHAT WAS DELETED ON ANOTHER DEVICE (2026-12-29): the words written into
 * it go to a new chat, where they can be sent. They went with the chat, and a
 * message already sent into it was refused at every press.
 *
 * ITS PHOTOS GO TOO, IF THIS PAGE STILL HOLDS THEM (`staged-bytes`). The
 * server let go of the uploads with the chat, so they go up again for the new
 * one. Until they have, and for good where the bytes are gone, the new chat's
 * draft says one did not come (`photoLeft`), and that chat says it when it
 * opens: true at every moment, whatever closes first. The words are written
 * down before anything is waited for. Null when the device would not hold them.
 */
export interface MovedToNewChat{/** Words are in the new one. */words:boolean;/** Photos or files are there too. */photos:boolean;/** One did not come. */left:boolean}
const UPLOAD_WAIT_MS=20_000;
export async function moveToNewChat(scope:ProfileStorageScope,id:string):Promise<MovedToNewChat|null>{
  const moved:MovedToNewChat={words:false,photos:false,left:false},rescues:Promise<void>[]=[],made=new Set<string>(),now=Date.now();
  try{
    readConversationDrafts(scope,id).forEach(({value},at)=>{
      const photos=value.attachments??[],words=Boolean(value.content.trim());if(!words&&!photos.length&&!value.photoLeft)return;
      const next:ConversationDraft={id:crypto.randomUUID(),writer:value.writer,updatedAt:now-at,content:value.content,revision:0,pending:false,...(photos.length||value.photoLeft?{photoLeft:true as const}:{})};
      const row=storeConversationDraft(scope,'new:general',next);made.add(row.key);
      if(words)moved.words=true;if(next.photoLeft)moved.left=true;
      const here=photos.flatMap(item=>{const file=bytesOf(item.id);return file?[{item,file}]:[];});
      if(here.length)rescues.push(stageAgain(scope,row,here,here.length===photos.length&&!value.photoLeft));
    });
    dropConversationDrafts(scope,id);
  }catch{return null;}
  if(rescues.length){
    let late=0;await Promise.race([Promise.all(rescues),new Promise(done=>{late=window.setTimeout(done,UPLOAD_WAIT_MS);})]);window.clearTimeout(late);
    try{const there=readConversationDrafts(scope,'new:general').filter(row=>made.has(row.key));
      moved.photos=there.some(row=>row.value.attachments?.length);moved.left=there.some(row=>row.value.photoLeft);}catch{/* said as not come */}
  }
  return moved;
}
/** Up again, for the message in the new chat. A draft opened or written in since is not changed under them. */
async function stageAgain(scope:ProfileStorageScope,row:StoredConversationDraft,here:Array<{item:ConversationDraftAttachment;file:File}>,whole:boolean):Promise<void>{
  const conversationId=crypto.randomUUID();
  const came=(await Promise.all(here.map(async({item,file})=>{try{
    const made=await uploadMessageAttachment({profile:scope.profileId,conversationId,messageId:row.value.id,file,contentType:item.contentType??file.type,type:item.type,...(item.name?{name:item.name}:{})});
    holdBytes(made.id,file);
    return [{id:made.id,type:made.type,name:made.name,contentType:made.contentType,size:made.size} satisfies ConversationDraftAttachment];
  }catch{return [];}finally{letGoOfBytes([item]);}}))).flat();
  if(!came.length)return;
  const {photoLeft:_left,...rest}=row.value,all=whole&&came.length===here.length;
  try{if(localStorage.getItem(row.key)!==row.raw)throw new Error('The new chat went on without them');
    storeConversationDraft(scope,'new:general',{...rest,conversationId,attachments:came,...(all?{}:{photoLeft:true as const})},row);}
  catch{letGoOfBytes(came);for(const one of came)void discardMessageAttachment(one.id,{profile:scope.profileId}).catch(()=>undefined);}
}
/** A chat they deleted here takes its unsent words with it. */
export function dropConversationDrafts(scope:ProfileStorageScope,id:string){
  const start=prefix(scope,id);if(!start)return;for(const key of Object.keys(localStorage))if(key.startsWith(start))localStorage.removeItem(key);
}
/** EVERY COMPOSER THIS PROFILE LEFT HALF-TYPED, IN ONE SWEEP.
 * A per-conversation sweep would need the conversation id, and logout does
 * not know which conversations the person had open — the ids live in the keys,
 * which is exactly what makes a prefix sweep the right instrument here rather
 * than a list we would have to keep somewhere. Scoped to `conversation:` under
 * this profile and then to keys that actually carry `:draft:`, so a neighbour
 * like `conversationScroll:` (where the person had got to in a thread, which a
 * returning owner expects to find) is not swept up with the unsent words.
 * One PRESSED and not gone yet stays, as every other thing pressed does
 * (2026-12-29): it says it will send itself, and it does when they are back. */
const pressed=(raw:string|null)=>{try{return (JSON.parse(raw??'null') as {pending?:unknown}|null)?.pending===true;}catch{return false;}};
export function clearAllConversationDrafts(scope:ProfileStorageScope){
  const base=profileStorageKey(scope,'conversation:');if(!base)return;
  for(const key of Object.keys(localStorage))if(key.startsWith(base)&&key.slice(base.length).includes(':draft:')&&!pressed(localStorage.getItem(key)))localStorage.removeItem(key);
}
