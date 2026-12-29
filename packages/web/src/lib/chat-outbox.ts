/**
 * A MESSAGE WRITTEN WITH NO NETWORK GOES, THOUGH ITS CHAT WAS CLOSED
 * (2026-12-28). A pressed message that could not leave went again by itself
 * only while its own chat was on the screen; closed, it waited until that
 * chat was opened again, and nothing anywhere said so. Inspirations have
 * always gone from any page (`week-outbox`), and now so does a message.
 *
 * ONLY WHAT WAS SENT. A draft not yet sent is never touched. The same message
 * under the same id, which the server keeps once however often it comes.
 * THE CHAT ON THE SCREEN SENDS ITS OWN (`holdChat`): it alone can say what
 * happened to it. One answered with a refusal is left for its chat to explain.
 */
import {ApiError} from './api';
import {createConversation,fetchConversation,saveConversationMessage} from './api/conversations';
import {noteChatOn} from './chat-subjects';
import {anotherAccountHere} from './whose-session';
import {moveToNewChat,clearConversationDraft,pendingConversationDrafts,type PendingConversationDraft} from './conversation-drafts';
import {clearDraftLineage} from './draft-lineage';
import {letGoOfBytes} from './staged-bytes';
import type {ProfileStorageScope} from './profile-storage';

const held=new Map<string,number>(),refused=new Set<string>(),watchers=new Set<()=>void>();
const keyOf=(scope:ProfileStorageScope,journal:string)=>`${scope.accountId}:${scope.profileId}:${journal}`;
/** While its page is open the chat keeps its own messages. Returns the letting go. */
export function holdChat(scope:ProfileStorageScope,journal:string):()=>void{
  const key=keyOf(scope,journal);held.set(key,(held.get(key)??0)+1);let gone=false;
  return()=>{if(gone)return;gone=true;const left=(held.get(key)??1)-1;if(left)held.set(key,left);else held.delete(key);for(const told of watchers)told();};
}
/** Told when a chat is left, which is when what it could not send becomes ours. */
export function watchChats(told:()=>void):()=>void{watchers.add(told);return()=>{watchers.delete(told);};}

const waiting=(scope:ProfileStorageScope)=>pendingConversationDrafts(scope).filter(row=>!held.has(keyOf(scope,row.journal))&&!refused.has(row.value.id)&&!row.value.talkWith);
export const chatMessagesWaiting=(scope:ProfileStorageScope):number=>waiting(scope).length;

async function send(scope:ProfileStorageScope,{journal,value}:PendingConversationDraft,signal:AbortSignal):Promise<void>{
  const said={id:value.id,content:value.content,requestReply:true,...(value.attachments?.length?{attachmentIds:value.attachments.map(item=>item.id)}:{})};
  if(!journal.startsWith('new:')){
    try{await saveConversationMessage(scope.profileId,journal,{...said,revision:value.revision},signal);}
    catch(reason){
      /* The chat went on on another device: it is sent into the chat as it is now. */
      if(!(reason instanceof ApiError)||reason.code!=='conversation_moved')throw reason;
      const {revision}=await fetchConversation(scope.profileId,journal,signal);
      await saveConversationMessage(scope.profileId,journal,{...said,revision},signal);
    }
    return;
  }
  const opening=value.opening??undefined,source=opening?.kind==='source'&&!opening.hunch?opening.source:null,principle=/^new:([0-9a-f-]{36})$/i.exec(journal)?.[1];
  await createConversation(scope.profileId,value.conversationId!,signal,principle,said,undefined,source?.kind==='inspiration'?source.id:undefined,opening);
  /* A line is found by its words, which the server knows it by. */
  const about=principle??(source&&source.kind!=='top_of_mind_entry'?source.id:null);if(about)noteChatOn(scope.profileId,about,value.conversationId!);
}
/** One after the other, the oldest first; stops at the first the network does not take. */
export async function flushChatMessages(scope:ProfileStorageScope,signal:AbortSignal):Promise<void>{
  for(const row of waiting(scope)){
    if(signal.aborted)return;
    if(held.has(keyOf(scope,row.journal)))continue;
    try{await send(scope,row,signal);clearConversationDraft(row);letGoOfBytes(row.value.attachments);clearDraftLineage(scope,row.key);}
    catch(reason){
      if(signal.aborted||!(reason instanceof ApiError)||reason.status===0||reason.status===401||reason.status===408||reason.status===429&&reason.code!=='conversation_full'||reason.status>=500)return;
      /* not theirs to see: it waits for its writer */
      if(reason.status===404&&await anotherAccountHere(scope.accountId))return;
      /* its chat is gone: the words wait in a new one, never in a chat nobody can open */
      if((reason.status===404||reason.status===410)&&!row.journal.startsWith('new:')&&await moveToNewChat(scope,row.journal))continue;
      refused.add(row.value.id);
    }
  }
}
/** Tests only. */
export function forgetChatOutbox(){held.clear();refused.clear();watchers.clear();}
