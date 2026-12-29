import {isOpeningView,type ConversationOpening,type ConversationOpeningView,type OpeningSelection} from '../conversation-opening';
import {ApiError,apiPath,deleteJson,getJson,postJson} from './http';
import {noteChatStands} from '../chat-stands';
import {forgetChat} from '../chat-subjects';
import {isApiMessageAttachment,type ApiMessageAttachment} from './attachments';
import type {SaveDrawing} from './inspirations';
export type ConversationSourceKind='principle'|'top_of_mind_entry'|'inspiration';
export interface ApiConversationMessage{id:string;profileId:string;conversationId:string;position:number;role:'user'|'assistant';content:string;createdAt:string;correctsMessageId?:string|null;savedInspirationIds?:string[];followUpQuestion?:string|null;/** What the person might ask next, under a reply that asks them nothing. */nextAsks?:string[];memoryChanged?:boolean;replyRequestId?:string|null;
  /** What stands under a WAKA reply: its picture, one being drawn, or the act that asks for one (`asked`: they typed it). Absent: nothing does. */
  picture?:{phase:'ready';drawing:SaveDrawing}|{phase:'drawing'}|{phase:'offered';asked:boolean};
  /** Photos and files sent with a user message (`attachmentIds`); [] when none. Open one with `fetchAttachmentUrl(id)`. A message may be attachments only: `content` is then ''. */
  attachments?:ApiMessageAttachment[];citations?:Array<{index:number;kind:ConversationSourceKind;id:string;available:boolean;preview?:string;photoId?:string;historical?:boolean;recordedAt?:string}>}
export interface ApiConversation{opening?:ConversationOpeningView|null;id:string;profileId:string;revision:number;perspective?:'mine'|'agent'|'both';agentProfileId?:string|null;createdAt:string;updatedAt:string;messages:ApiConversationMessage[];messageWindowStart?:number;preview?:string;generationEnabled?:boolean;initialPrinciple?:{id:string;statement:string;state:string}|null;
  /* WHAT THIS CONVERSATION IS PINNED TO. Founder: "user can pick an
     inspiration on the right ... and then when the user specifically brings
     that up then the agent can read it." The server pins it into the reply's
     sources rather than leaving it to semantic retrieval; see
     `conversation-context.ts`. Null is the ordinary case — WAKA reading from
     everything, which is what this product promises on its door. */
  initialInspiration?:{id:string;text:string;/** What its link calls itself, when the save is only a link; their words, when an address stands beside them. */called?:string}|null}
export interface ConversationSummary{id:string;profileId:string;revision:number;updatedAt:string;preview:string;match?:string;foundBy?:'words'}
export interface ConversationReplyState{profileId:string;conversationId:string;messageId:string|null;requestId:string|null;phase:'idle'|'pending'|'running'|'ready'|'failed'|'stopped'|'stale';/** put off for a while: a ceiling was reached */held?:boolean;/** how often a reply to this message was asked for; an older server does not say */tries?:number;revision:number;failureCode:string|null;retryAfter:string|null;runAfter:string|null;canRetry:boolean;generationEnabled:boolean}
const path=(profile:string,suffix='')=>apiPath(`/conversations${suffix}?profile=${encodeURIComponent(profile)}`);
const windowPath=(profile:string,suffix:string,from?:number)=>path(profile,suffix)+(from!==undefined?`&from=${from}`:'&limit=30');
const legacyWindowRefusal=(error:unknown)=>error instanceof ApiError&&error.status===400&&error.message==='Invalid profile';
async function readWindow(profile:string,suffix:string,signal?:AbortSignal,from?:number){
  try{return await getJson<{conversation:ApiConversation;generationEnabled:boolean}>(windowPath(profile,suffix,from),'Could not open the conversation.',signal);}
  catch(error){if(!legacyWindowRefusal(error))throw error;return getJson<{conversation:ApiConversation;generationEnabled:boolean}>(path(profile,suffix),'Could not open the conversation.',signal);}
}
async function writeWindow(profile:string,suffix:string,body:unknown,message:string,signal?:AbortSignal,from?:number){
  try{return await postJson<{conversation:ApiConversation;generationEnabled:boolean}>(windowPath(profile,suffix,from),body,message,signal);}
  catch(error){if(!legacyWindowRefusal(error))throw error;return postJson<{conversation:ApiConversation;generationEnabled:boolean}>(path(profile,suffix),body,message,signal);}
}
const invalid=()=>new ApiError({status:200,code:'invalid_conversation',message:'Could not verify this conversation.'});
const historicalMetadataValid=(row:{historical?:boolean;recordedAt?:string})=>(row.historical===undefined||typeof row.historical==='boolean')&&
  (row.recordedAt===undefined||typeof row.recordedAt==='string'&&Number.isFinite(Date.parse(row.recordedAt)))&&
  (row.historical!==true||typeof row.recordedAt==='string'&&Number.isFinite(Date.parse(row.recordedAt)));
function checked(body:{conversation:ApiConversation;generationEnabled:boolean},profile:string,id:string){
  const row=body?.conversation;
  const start=row?.messageWindowStart??1;
  if(row?.opening!=null&&!isOpeningView(row.opening))throw invalid();
  if(row?.messageWindowStart!==undefined&&!Number.isSafeInteger(row.messageWindowStart)||!Number.isSafeInteger(start)||start<1||start>Math.max(1,row?.revision??0)||row?.preview!==undefined&&(typeof row.preview!=='string'||row.preview.length>120))throw invalid();
  if(!row||row.id!==id||row.profileId!==profile||typeof body.generationEnabled!=='boolean'||!Number.isSafeInteger(row.revision)||row.revision<0||row.revision>200||!Array.isArray(row.messages)||row.messages.length>200||
    row.messages.length!==(row.revision?row.revision-start+1:0)||!Number.isFinite(Date.parse(row.createdAt))||!Number.isFinite(Date.parse(row.updatedAt))||row.messages.some((message,index)=>message.profileId!==profile||message.conversationId!==id||typeof message.id!=='string'||typeof message.content!=='string'||message.content.length>8000||message.position!==start+index||!['user','assistant'].includes(message.role)||!Number.isFinite(Date.parse(message.createdAt)))||new Set(row.messages.map(message=>message.id)).size!==row.messages.length)throw invalid();
  if(row.messages.some(message=>message.followUpQuestion!=null&&typeof message.followUpQuestion!=='string'||message.nextAsks!==undefined&&(!Array.isArray(message.nextAsks)||message.nextAsks.length>3||message.nextAsks.some(ask=>typeof ask!=='string'))||message.memoryChanged!==undefined&&typeof message.memoryChanged!=='boolean'||message.citations!==undefined&&(!Array.isArray(message.citations)||message.citations.length>3||message.citations.some(citation=>!['principle','top_of_mind_entry','inspiration'].includes(citation.kind)||typeof citation.id!=='string'||!Number.isInteger(citation.index)||citation.index<0||citation.index>2||typeof citation.available!=='boolean'))))throw invalid();
  if(row.messages.some(message=>message.citations?.some(citation=>citation.preview!==undefined&&(typeof citation.preview!=='string'||citation.preview.length>96||!citation.available))))throw invalid();
  if(row.messages.some(message=>message.citations?.some(reference=>!historicalMetadataValid(reference))))throw invalid();
  // A message's attachments are its own: right conversation, right message, never staged once sent, at most six.
  if(row.messages.some(message=>message.attachments!==undefined&&(!Array.isArray(message.attachments)||message.attachments.length>6||
    message.attachments.some(item=>!isApiMessageAttachment(item)||item.conversationId!==id||item.messageId!==message.id||item.staged))))throw invalid();
  return {...row,generationEnabled:body.generationEnabled};
}
/** `page`: so many of them, after the last one already listed. `more` is absent from a server that sends them all. */
export async function listConversations(profile:string,signal?:AbortSignal,query='',page?:{limit:number;before?:string}){const body=await getJson<{profileId:string;conversations:ConversationSummary[];generationEnabled:boolean;more?:boolean}>(path(profile)+(query.trim()?`&q=${encodeURIComponent(query.trim())}`:'')+(page?`&limit=${page.limit}${page.before?`&before=${encodeURIComponent(page.before)}`:''}`:''),'Could not load conversations.',signal);if(body?.profileId!==profile||typeof body.generationEnabled!=='boolean'||!Array.isArray(body.conversations)||body.conversations.length>100||body.conversations.some(row=>row.profileId!==profile||typeof row.id!=='string'||typeof row.preview!=='string'))throw invalid();return body;}
export async function fetchConversation(profile:string,id:string,signal?:AbortSignal,from?:number){return checked(await readWindow(profile,`/${encodeURIComponent(id)}`,signal,from),profile,id);}
/** `talkWith` picks whose memory the reply reads — see `conversations.perspective`
    on the server. Absent is the person's own, as every chat before it. */
/** `inspirationId` pins a save as what the chat is about (design E5): the server keeps it as `initialInspiration`, reads it first for the reply, and the chat shows it on top. */
/* A chat begun, or words sent into one, is a chat that stands: home's round
   Chat hears it here and never asks (`chat-stands`). An opening question
   nobody has answered is not one yet, so `openConversationWithQuestion`
   says nothing. */
export async function createConversation(profile:string,id:string,signal?:AbortSignal,principleId?:string,firstMessage?:{id:string;content:string;requestReply?:boolean;attachmentIds?:string[]},talkWith?:{perspective:'agent'|'both';agentId:string},inspirationId?:string,opening?:ConversationOpening){const made=checked(await writeWindow(profile,'',{id,...(opening?{opening}:{}),...(principleId?{principleId}:{}),...(inspirationId?{inspirationId}:{}),...(firstMessage?{firstMessage}:{}),...(talkWith?talkWith:{})},'Could not start the conversation.',signal),profile,id);noteChatStands(profile,true);return made;}
/** OPENED FROM A LINE, A PRINCIPLE OR ONE SAVE (founder, 2026-12-26: "WAKA asks
    one sharp question"). Makes the chat before the person has said anything
    and asks the server for WAKA's opening question, which arrives as an
    ordinary reply. A chat already opened from the same thing and not yet
    answered comes back instead, so the id returned may not be the id sent.
    Refused (409) when there is nothing to ask from: no chat is made then,
    and the person speaks first. */
export async function openConversationWithQuestion(profile:string,id:string,from:{opening?:ConversationOpening;principleId?:string;inspirationId?:string},signal?:AbortSignal){
  const body=await writeWindow(profile,'',{id,...from,requestOpener:true},'Could not start the conversation.',signal);
  const made=(body as {conversation?:{id?:unknown}})?.conversation?.id;
  return checked(body,profile,typeof made==='string'?made:id);
}
/* `pinConversationInspiration` WENT WITH THE DRAWER THAT CALLED IT.
   Founder: "let's get rid of the side part and referencing inspiration ...
   it's too complicated right now." The ROUTE is live and tested — PATCH
   with `{inspirationId}` or `{inspirationId: null}` — and
   `initialInspiration` still arrives on the row below, so bringing this
   back is one wrapper and one panel. See the long note at the removal
   site in `ConversationPanel`. */
export async function saveConversationMessage(profile:string,id:string,input:{id:string;content:string;revision:number;requestReply?:boolean;correctsMessageId?:string;attachmentIds?:string[]},signal?:AbortSignal,from?:number){const saved=checked(await writeWindow(profile,`/${encodeURIComponent(id)}/messages`,input,'Could not confirm this message. Check your saved messages before retrying.',signal,from),profile,id);noteChatStands(profile,true);return saved;}
/* DELETING A CONVERSATION LEFT WITH THE `···` MENU IT WAS HIDDEN IN.
 * Founder on the surface that held it: "so many different buttons that I have
 * no idea what its supposed to do."
 *
 * IT IS BACK, AND IT IS WHERE THAT NOTE SAID TO PUT IT. The removal was
 * right and so was the reason: the only thing calling it was a `···` menu
 * inside the conversation you were reading, where "delete" sits one slip away
 * from "send". What it was waiting for was a LIST of conversations to sit
 * beside, and that list now exists — `components/ConversationsOverlay`, one
 * of the three things the left corner opens over the world.
 *
 * So the verb has a row to belong to and `createConversation` has its partner
 * again (`test/verb-pairs.test.ts`). Soft delete on the server: the row keeps
 * its `deletedAt` and stops being listed, because fading never deletes. */
/* WHAT THE REPLY WAS ALLOWED TO READ (`fetchConversationContext`) AND THE
 * QUOTE BEHIND A FOOTNOTE (`fetchConversationCitation`) WENT WITH THEIR TWO
 * SURFACES: the "Your memory" sheet and the references list under each reply.
 * Both answered a question about generation rather than about the
 * conversation, and both are described at length in `ConversationPanel`'s
 * header. The routes remain on the server. `historicalMetadataValid` stays
 * because saved messages still carry citation metadata on the wire and it is
 * still checked before anything is believed. */
function checkedReply(row:ConversationReplyState,profile:string,id:string){if(!row||row.profileId!==profile||row.conversationId!==id||!['idle','pending','running','ready','failed','stopped','stale'].includes(row.phase)||!Number.isSafeInteger(row.revision)||typeof row.canRetry!=='boolean'||typeof row.generationEnabled!=='boolean'||![row.retryAfter,row.runAfter].every(value=>value===null||Number.isFinite(Date.parse(value)))||![row.messageId,row.requestId].every(value=>value===null||typeof value==='string'))throw invalid();return row;}
/** `seen`: the newest message on screen. When the chat has moved past it the server sends the chat along with
 * the news, so a reply's words do not wait for a second request. A server that does not know to is asked as before. */
export async function fetchConversationReply(profile:string,id:string,signal?:AbortSignal,seen?:{revision:number;from?:number}):Promise<ConversationReplyState&{conversation?:ApiConversation}>{
  type Answer=ConversationReplyState&{conversation?:ApiConversation};const suffix=`/${encodeURIComponent(id)}/reply`,message='Could not check the reply.';let answer:Answer;
  try{answer=await getJson<Answer>(seen?windowPath(profile,suffix,seen.from)+`&after=${seen.revision}`:path(profile,suffix),message,signal);}
  catch(error){if(!seen||!legacyWindowRefusal(error))throw error;answer=await getJson<Answer>(path(profile,suffix),message,signal);}
  const {conversation,...state}=checkedReply(answer,profile,id) as Answer;
  return conversation===undefined?state:{...state,conversation:checked({conversation,generationEnabled:state.generationEnabled},profile,id)};
}
/** Retry the existing message. The previous request id prevents duplicate generations. */
export async function requestConversationReply(profile:string,id:string,messageId:string,afterRequestId:string,signal?:AbortSignal){
  return checkedReply(await postJson(path(profile,`/${encodeURIComponent(id)}/replies`),{messageId,afterRequestId},'Could not retry the reply.',signal),profile,id);
}
/* Erasing one, from the list it is listed in. The server soft-deletes, so
   this is the end of the conversation being OFFERED rather than the end of
   its existence — and it reports failure rather than swallowing it, because
   a row that silently stays is a person pressing delete twice. */
export async function deleteConversation(profile:string,id:string,signal?:AbortSignal){
  /* The delete answers whether any chat is left, so home's round Chat goes
     with the last one without a second request. */
  const body=await deleteJson<{deleted:boolean;hasChat?:boolean}>(path(profile,`/${encodeURIComponent(id)}`),{},'Could not delete this conversation.',signal);
  forgetChat(id);
  if(typeof body?.hasChat==='boolean')noteChatStands(profile,body.hasChat);
}
export async function stopConversationReply(profile:string,id:string,requestId:string,signal?:AbortSignal){return checkedReply(await postJson(path(profile,`/${encodeURIComponent(id)}/replies/${encodeURIComponent(requestId)}/stop`),{},'Could not confirm stopping.',signal),profile,id);}

export async function prepareConversationOpening(profile:string,input:OpeningSelection|{binding:ConversationOpening},signal?:AbortSignal){
  const body=await postJson<{opening:ConversationOpeningView}>(path(profile,'/opening'),input,'This opening changed or is no longer available.',signal);
  if(!isOpeningView(body?.opening)||!body.opening.available||!body.opening.binding)throw invalid();return body.opening;
}
/** A REPLY, SEEN AS A PICTURE (founder, 2026-12-28; `ReplyPicture`). `failed`: the writer did not answer, and it may be asked for again. */
export type TalkDrawingLook={phase:'ready';drawing:SaveDrawing}|{phase:'drawing'|'none'|'failed'};
const drawingPath=(profile:string,id:string,messageId:string,seen='')=>path(profile,`/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/drawing${seen}`);
/** They asked to see it: it is drawn once, however often this is pressed. */
export async function askTalkDrawing(profile:string,id:string,messageId:string,signal?:AbortSignal):Promise<TalkDrawingLook>{return postJson<TalkDrawingLook>(drawingPath(profile,id,messageId),{},'Could not read the picture.',signal);}
/** Looks again while it is being made; asks for nothing. */
export async function fetchTalkDrawing(profile:string,id:string,messageId:string,signal?:AbortSignal):Promise<TalkDrawingLook>{return getJson<TalkDrawingLook>(drawingPath(profile,id,messageId),'Could not read the picture.',signal);}
export async function markTalkDrawingSeen(profile:string,id:string,messageId:string):Promise<void>{await postJson(drawingPath(profile,id,messageId,'/seen'),{},'Could not mark the picture seen.');}
