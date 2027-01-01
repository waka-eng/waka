import {embeddingPolicySql,parseEmbeddingPolicy,embeddingPolicyContextIdentity,embeddingCandidateRules} from './embedding-policy.js';
import {hasCurrentConversationIndex} from './conversation-retrieval.js';
import {lineWitnesses,principleWitnesses,resolveConversationOpening,wearyBehind} from './conversation-opening.js';
import {chargeChatRequest,ChatRateLimitError} from './chat-rate-limit.js';
import {recordOperationalFault} from './operational-fault.js';
import {randomUUID} from 'node:crypto';
import {and,asc,desc,eq,gte,inArray,sql} from 'drizzle-orm';
import {alias} from 'drizzle-orm/pg-core';
import {backgroundJobs,conversationMessages,conversationReplyRequests,conversations,generationRevisions,inspirationRevisions,profiles,type BackgroundJob,type ConversationReference} from '../db/index.js';
import type {getDb} from './db.js';
import {CONVERSATION_LIMITS,conversationHash,conversationMemory,conversationRepliesEnabled,currentConversationReferences,currentConversationReferenceGroups,memoryProfiles,readPerspectiveContext,conversationPromptSources,type ConversationMemory} from './conversation-context.js';
import {getDefaultModelProvider,type ConversationReplyInput} from './model-provider.js';
import {conversationInputForReply,parseConversationReply,parseConversationOpener} from '../queue/gemini.js';
import {REPLY_LIMITS,gateConversationOpener,hardProblems,type ReplyProblem,judgeConversationReply,mendAtOnce,openerRepairLines,replyRepairLines,setAside,settleConversationReply,withoutAsking,hereLine} from './conversation-reply-gates.js';
import {weary} from './weary-words.js';
import {cohortSpendHold} from './cohort-spend.js';
import {mayGoToAi} from './ai-answer.js';
import {CARE_WAIT_MS,careInTransaction,careNow,careWords} from './care-now.js';
import {heavyTalk,leansOnEarlier,turnMove} from './conversation-turn.js';
import {citedLine} from './cited-line.js';
import {onlyAnAnswer} from './only-an-answer.js';
import {onlyTheirs,theirWords} from './only-theirs.js';
import {homeIsStill,wasStillAt} from './still-days.js';
import {gateNextAsks,offered as mayOffer} from './chat-opening-gates.js';
import {readStandingOpenings,readyAnswerFor} from './chat-openings.js';
import {ECHO_MIN_AGE_DAYS,agoWords,echoCutoff} from './save-echoes.js';
import {readConversationContext,readUnsaidInspirations,type ConversationSource} from './conversation-context.js';
import {ModelDidNotAnswerError,type ConversationOpenerInput,type ConversationReplyResult} from './model-provider.js';
import {conversationSearchQuery} from './conversation-material.js';
import {conversationUsesSavedSources} from './conversation-corrections.js';
import {validateEmbeddingVector,type GeminiEmbeddingClient} from './inspiration-embeddings.js';
import {configuredEmbeddingClient,readableEmbeddingSpace} from './embedding-provider.js';
import type {ConversationRetrievalTrace} from './conversation-retrieval.js';
import {enqueueConversationReply,STALE_LOCK_SECONDS,wakeCommittedBackgroundJobs} from './queue.js';
import {attachmentNote,readMessageAttachments} from './conversation-attachments.js';
import {once,together,type AlreadyRead} from './together.js';
import {createConversationTiming,createConversationApiTiming,type ConversationAdmissionObserver} from './conversation-timing.js';
import {measurePerformanceStage} from './performance-stages.js';
import {loadLiftable,readNow} from './tender.js';
type Db=ReturnType<typeof getDb>;
type Tx=Parameters<Parameters<Db['transaction']>[0]>[0];
type Reader=Pick<Db,'select'|'execute'>;
type Request=typeof conversationReplyRequests.$inferSelect;
const HOUR=3600000;
/** How many saves a chat has not used yet stand in when the latest words find too few. */
const UNSAID_SAVES=3;
/* FIVE TURNS WHOLE (goal item 4, 2026-12-28): nine messages by the fifth. At
   eight the first thing they said was dropped just then. Replaces 8. */
const REPLY_HISTORY_MESSAGES=10;
export class ConversationReplyError extends Error{constructor(readonly status:404|409|410|429|503,message:string){super(message);}}
async function owned(db:Reader,profileId:string,id:string){
  const [row]=await db.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id)));
  if(!row)throw new ConversationReplyError(404,'Conversation not found.');if(row.deletedAt)throw new ConversationReplyError(410,'This conversation was deleted.');return row;
}
/** Whose memory a chat's citations may come from — its own, its agent's, or both. */
async function memoryOf(db:Reader,profileId:string,id:string){
  const [row]=await db.select({perspective:conversations.perspective,agentProfileId:conversations.agentProfileId}).from(conversations)
    .where(and(eq(conversations.profileId,profileId),eq(conversations.id,id)));
  return conversationMemory(db,profileId,row??{});
}
async function lockConversation(tx:Tx,profileId:string,id:string){
  const [row]=await tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id))).for('update');
  if(!row)throw new ConversationReplyError(404,'Conversation not found.');if(row.deletedAt)throw new ConversationReplyError(410,'This conversation was deleted.');return row;
}
async function lockMemory(tx:Tx,profileId:string,conversation?:{perspective:string;agentProfileId:string|null}){
  if(conversation?.agentProfileId&&['agent','both'].includes(conversation.perspective)){
    const owners=sql`SELECT id FROM profiles WHERE id=${profileId}::uuid UNION SELECT agent.id FROM profiles agent JOIN profiles person ON person.id=${profileId}::uuid AND person.type='human' AND person.account_id=agent.account_id WHERE agent.id=${conversation.agentProfileId}::uuid AND agent.type='agent'`;
    await tx.execute(sql`INSERT INTO generation_revisions(profile_id) ${owners} ON CONFLICT DO NOTHING`);
    await tx.select().from(generationRevisions).where(sql`${generationRevisions.profileId} IN (${owners})`).orderBy(asc(generationRevisions.profileId)).for('update');return;
  }
  // Most profiles already have their fence. Acquire that same row lock without
  // first sending an INSERT that can only conflict. The missing-row path still
  // serializes concurrent creators before any current-source proof is used.
  const [existing]=await tx.select().from(generationRevisions).where(eq(generationRevisions.profileId,profileId)).for('update');
  if(existing)return;
  await tx.insert(generationRevisions).values({profileId}).onConflictDoNothing();
  await tx.select().from(generationRevisions).where(eq(generationRevisions.profileId,profileId)).for('update');
}
/** The memory's lock as the first of what is asked for together. A person's own is one question. An agent's memory takes two, and
 * only the second holds anything, so it is taken whole here first: nothing it guards may be read, and no later lock taken, before it. */
async function memoryLockFirst(tx:Tx,profileId:string,conversation:{perspective:string;agentProfileId:string|null}):Promise<()=>Promise<void>>{
  if(conversation.perspective==='mine')return ()=>lockMemory(tx,profileId,conversation);
  await lockMemory(tx,profileId,conversation);return async()=>{};
}
export async function requestsFor(db:Reader,profileId:string,id:string){return db.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id))).orderBy(desc(conversationReplyRequests.createdAt),desc(conversationReplyRequests.id));}
type StateJob=Pick<typeof backgroundJobs.$inferSelect,'status'|'lockedAt'|'attempts'|'maxAttempts'|'runAfter'>;
function statusWithJob(status:Request['status'],job:StateJob|undefined){
  if(!['pending','running'].includes(status))return status;
  if(!job||job.status==='failed'||job.status==='succeeded'||job.status==='running'&&(!job.lockedAt||job.lockedAt.getTime()<Date.now()-STALE_LOCK_SECONDS*1000)&&job.attempts>=job.maxAttempts)return 'failed' as const;
  return status;
}
async function effectiveStatus(db:Reader,row:Request){
  if(!['pending','running'].includes(row.status))return row.status;
  const [job]=row.jobId?await db.select().from(backgroundJobs).where(and(eq(backgroundJobs.profileId,row.profileId),eq(backgroundJobs.id,row.jobId))):[];
  return statusWithJob(row.status,job);
}
export async function projectConversationMessages(db:Reader,profileId:string,id:string,messages:Array<typeof conversationMessages.$inferSelect>,memory?:ConversationMemory,asked?:Request[],held?:Awaited<ReturnType<typeof readMessageAttachments>>){
  // `asked`: this chat's requests, and `held` its attachments, when the caller has already read them.
  const requests=messages.some(message=>message.role==='assistant')?asked??await requestsFor(db,profileId,id):[];
  const byMessage=new Map<string,Request>();
  for(const request of requests)if(request.status==='ready'&&request.assistantMessageId&&!byMessage.has(request.assistantMessageId))byMessage.set(request.assistantMessageId,request);
  const scope=memory??await memoryOf(db,profileId,id);
  // Photos and files sent with the person's messages (0076); [] for every other message.
  const [groups,media]=await together(()=>currentConversationReferenceGroups(db,scope,messages.map(message=>message.role==='assistant'?byMessage.get(message.id)?.references??[]:[])),
    ()=>held??readMessageAttachments(db,profileId,id,messages.filter(message=>message.role==='user').map(message=>message.id)));
  return messages.map((message,index)=>{
    if(message.role==='user')return {...message,...(onlyAnAnswer(message.content)&&!media.get(message.id)?.length?{onlyAnswer:true as const}:{}),attachments:media.get(message.id)??[],followUpQuestion:null,nextAsks:[],memoryChanged:false,replyRequestId:null,citations:[]};
    const request=byMessage.get(message.id),current=groups[index];
    const memoryChanged=!request||current.some((row,index)=>row===null||row.historical===true&&request.references[index]?.historical!==true);
    return {...message,attachments:[],followUpQuestion:request?.followUpQuestion??null,
      /* Written from the saves the reply used: gone with them. */
      nextAsks:memoryChanged?[]:mayOffer(request?.nextAsks??[]),memoryChanged,replyRequestId:request?.id??null,
      citations:request?.references.map((reference,index)=>({index,kind:reference.kind,id:reference.id,available:current[index]!==null,
        ...(current[index]?{preview:citedLine(current[index]!.quoted??current[index]!.text).slice(0,96),...(current[index]!.photoId&&current[index]!.owner!=='agent'?{photoId:current[index]!.photoId}:{}),...(current[index]!.historical?{historical:true,recordedAt:current[index]!.recordedAt}:{} )}:{})}))??[]};
  });
}
/**
 * WHAT A REPLY READS, AND THE WORDS IT SEARCHES WITH — one selection of the
 * transcript, so the reply and `GET /:id/context` cannot disagree about what
 * a chat is about. The newest ten messages, newest first, until 8,000
 * characters; an assistant turn whose memory changed is left out.
 *
 * Retrieval searches with the person's words only: an attachment note
 * ("[Attached, not read: ...]") is not a question about their memory. For a
 * photo/file-only message the latest words IN THIS SELECTION stand in, and
 * with none, the names of what was attached (`conversationSearchQuery`) —
 * never words from further back than the reply itself can see.
 */
export function conversationReplyWindow(messages:ReadonlyArray<{role:'user'|'assistant';content:string;followUpQuestion:string|null;memoryChanged:boolean;
  correctsMessageId:string|null;attachments:ReadonlyArray<{type:'image'|'file';name:string|null}>}>){
  const history:ConversationReplyInput['history']=[];let characters=0,cut=false;
  const searchHistory:Array<{role:string;content:string;attachments:ReadonlyArray<{name:string|null}>}>=[];
  // Keep complete messages: truncating a human sentence can drop its negation
  // or correction. Missing earlier context is disclosed to the provider.
  for(const row of messages.slice(-REPLY_HISTORY_MESSAGES).reverse()){
    if(row.role==='assistant'&&row.memoryChanged)continue;
    const note=attachmentNote(row.attachments);
    const content=row.content+(row.followUpQuestion?'\n'+row.followUpQuestion:'')+(note?(row.content?'\n':'')+note:'');
    if(characters+content.length>8000){cut=true;break;}
    history.unshift({role:row.role,content,...(row.correctsMessageId?{correction:true}:{})});characters+=content.length;
    searchHistory.unshift({role:row.role,content:row.content,attachments:row.attachments});
  }
  return {history,cut,searchQuery:conversationSearchQuery(searchHistory)};
}
/** `turns`: messages in the chat, as its locked row says (a chat of one has no reply yet, or only an opening question: its request is read when it is met).
 * `held`: a second pass inside one transaction, under the same locks, keeps what the first pass read.
 * These are the words of the chat, before anything of theirs is looked up for them; `inputFor` adds what the reply stands on. */
const chatRows=(db:Reader,profileId:string,id:string,turns:number,held?:AlreadyRead)=>
  // One overflow row preserves contextChanged without transferring the whole
  // transcript at every admission/currentness/publication proof.
  once(held,'chat',()=>together(()=>db.select({conversation:conversations,locale:profiles.preferredLocale,profileType:profiles.type,embeddingPolicy:embeddingPolicySql(profileId)}).from(conversations)
    .innerJoin(profiles,eq(profiles.id,conversations.profileId)).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id))),
    ()=>db.select().from(conversationMessages).where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id)))
      .orderBy(desc(conversationMessages.position)).limit(REPLY_HISTORY_MESSAGES+1),
    ()=>turns>1?requestsFor(db,profileId,id):undefined,()=>readMessageAttachments(db,profileId,id)));
async function wordsFor(db:Reader,profileId:string,id:string,userMessageId:string,turns:number,held?:AlreadyRead){
  const [[owner],newest,asked,media]=await chatRows(db,profileId,id,turns,held);
  if(!owner)throw new ConversationReplyError(404,'Conversation not found.');
  const conversation=owner.conversation;if(conversation.deletedAt)throw new ConversationReplyError(410,'This conversation was deleted.');
  const messages=[...newest].reverse();
  const anchor=messages.find(row=>row.id===userMessageId&&row.role==='user');
  if(!anchor||anchor.position!==conversation.revision)return null;
  const memory=await conversationMemory(db,profileId,conversation,parseEmbeddingPolicy(profileId,owner.embeddingPolicy));
  const projected=await once(held,'told',()=>projectConversationMessages(db,profileId,id,messages.slice(-REPLY_HISTORY_MESSAGES),memory,asked,media));
  const window=conversationReplyWindow(projected),owners=memoryProfiles(memory),policies=embeddingPolicyContextIdentity((memory.embeddingPolicies??[]).filter(p=>owners.includes(p.profileId)));
  /* `memoryHash`: whose memory is searched and by which index, so the worker is held to what stood at the press. No words are in it. */
  return {owner,conversation,messages,anchor,memory,projected,window,policies,memoryHash:conversationHash([memory.perspective,owners,policies??null])};
}
/** Kept in the job; one from before this has none, and asks again. */
const unreadAtPress=(job:BackgroundJob)=>{const {unread}=job.payload as {unread?:unknown};return Array.isArray(unread)?unread.filter((id):id is string=>typeof id==='string'):undefined;};
async function inputFor(db:Reader,profileId:string,id:string,userMessageId:string,turns:number,queryVector?:number[],held?:AlreadyRead,unreadThen?:readonly string[]){
  const words=await wordsFor(db,profileId,id,userMessageId,turns,held);if(!words)return null;
  const {owner,conversation,messages,anchor,memory,projected,window,policies,memoryHash}=words,{history,searchQuery}=window;
  const contextChanged=messages.length>REPLY_HISTORY_MESSAGES||window.cut||projected.some(row=>row.memoryChanged);
  let retrievalTrace:ConversationRetrievalTrace|undefined;
  const useSavedSources=conversationUsesSavedSources(history);
  /* What a reader still had at the press (`beingRead`): only what the chat was opened on is in this reply. */
  const unread=unreadThen??(useSavedSources?await readNow(db,memoryProfiles(memory)):[]);
  // New chats belong to their selected profile. `mine` means that profile's
  // memory; when it is an agent, its work must not become the human's biography.
  const [found,opening,behind,still]=await together(
    ()=>useSavedSources?readPerspectiveContext(db,memory,searchQuery,conversation.initialPrincipleId,conversation.initialInspirationId,queryVector,trace=>{retrievalTrace=trace;},echoCutoff(anchor.createdAt),held,unread):{close:false,principles:[],reading:[],inspirations:[]},
    ()=>memory.perspective==='mine'&&(useSavedSources||conversation.opening?.kind==='prompt')?once(held,'opening',()=>resolveConversationOpening(db,profileId,conversation.opening,{display:false})):null,
    ()=>owner.profileType==='agent'?null:once(held,'behind',()=>wearyBehind(db,profileId,{opening:conversation.opening,principleId:conversation.initialPrincipleId,inspirationId:conversation.initialInspirationId})),
    /* AFTER DANGER (`only-theirs.ts`), as it stood when they wrote this: the same however long the reply takes. */
    async()=>owner.profileType!=='agent'&&memory.perspective!=='agent'&&(await once(held,'still',()=>wasStillAt(db as Db,profileId,[anchor.createdAt])))(anchor.createdAt));
  /* What they opened the chat on is their choice. What stands UNDER a line, or a guess, is not: one a reader has again,
     after an answer or an edit, is not in this reply. */
  const chosen=opening?.available&&opening.binding.kind==='source'&&!opening.binding.hunch?opening.binding.source.id:null;
  const openingSources=opening?.available?opening.context.filter(row=>!unread.includes(row.id)||row.id===chosen||row.id===conversation.initialInspirationId):[];
  /* WHAT HAS ALREADY BEEN SAID, AND WHAT HAS NOT (goal item 4, 2026-12-28).
     A source an earlier reply stood on is marked `used`. A nod, a no or words
     that find nothing leave the writer empty-handed, and empty-handed it
     asked. So saves this chat has not used yet stand in: first the ones the
     line it opened on was seen in, when home shows that line alone, then the
     newest. Bounded by the message's own time, so the check before a reply is
     shown reads the same ones. */
  const move=turnMove(history.at(-1)?.content??''),used=new Set(projected.flatMap(row=>row.citations.map(citation=>citation.kind+':'+citation.id)));
  /* THOSE TWO DAYS, WHAT THEY DID NOT BRING UP DOES NOT COME (2026-12-31). Never on the turns that ask
     about being hurt or not wanting to live: those are as they were, sources and all. */
  const latest=history.at(-1)?.content??'',quiet=still&&!heavyTalk({history,...(behind?{opened:behind}:{})}),theirs=quiet?theirWords(latest,searchQuery):null;
  const openedOn=(row:ConversationSource)=>row.id===conversation.initialPrincipleId||row.id===conversation.initialInspirationId||openingSources.some(source=>source.kind===row.kind&&source.id===row.id);
  const context=theirs?onlyTheirs({...found,close:found.close===true,inspirations:found.inspirations.filter(row=>openedOn(row)||!weary(row.text))},theirs,latest,openedOn,row=>used.has(row.kind+':'+row.id)):{...found,brought:true};
  /* "내가 뭐 저장했지?" is asked for, and nothing is searched for by it: the newest are the answer. */
  const fills=!theirs||theirs.named('inspiration')&&!context.brought;
  const alone=opening?.available&&opening.binding.kind==='source'&&opening.binding.why&&!opening.binding.supports.length?opening.binding.source.id:null;
  if(fills&&useSavedSources&&memory.perspective==='mine'&&move!=='ends'&&(theirs||move==='short'||move==='no'||!context.inspirations.length||alone)){
    const here=new Set([...openingSources,...context.inspirations].filter(row=>row.kind==='inspiration').map(row=>row.id)),known=(id:string)=>here.has(id)||used.has('inspiration:'+id);
    let places=Math.min(UNSAID_SAVES-[...here].filter(id=>!used.has('inspiration:'+id)).length,6-here.size),characters=4000-context.inspirations.reduce((sum,row)=>sum+row.text.length,0);
    const add=(rows:ConversationSource[])=>{for(const row of rows){if(places<=0||characters<=0||known(row.id))continue;const text=row.text.slice(0,Math.min(600,characters));
      context.inspirations=[...context.inspirations,{...row,text,truncated:row.truncated||text.length<row.text.length}];here.add(row.id);places--;characters-=text.length;}};
    if(places>0&&alone)add(await lineWitnesses(db,profileId,alone,unread));
    if(places>0)add(await readUnsaidInspirations(db,profileId,{before:anchor.createdAt,not:[...new Set([...unread,...here,...projected.flatMap(row=>row.citations.map(citation=>citation.id))])],limit:places}));
  }
  const filled=Boolean(theirs)&&fills&&context.inspirations.some(row=>!openedOn(row));
  /* A BARE NO CHANGES THE DIRECTION: the saves the refused turn stood on step
     back for this one turn, while another is there to go to. What the chat was
     opened on stays. */
  const refused=move==='no'&&leansOnEarlier(history.at(-1)!.content)?projected.filter(row=>row.role==='assistant').at(-1)?.citations.map(citation=>citation.id)??[]:[];
  const elsewhere=refused.length?context.inspirations.filter(row=>!refused.includes(row.id)||row.id===conversation.initialInspirationId):[];
  if(elsewhere.length)context.inspirations=elsewhere;
  // Same total/per-source/per-kind budgets, with the bound opening first.
  const seen=new Set<string>(),kindCounts={principle:0,top_of_mind_entry:0,inspiration:0},kindRemaining={principle:8000,top_of_mind_entry:4000,inspiration:4000};let remaining=CONVERSATION_LIMITS.contextCharacters;
  /* A save that says they may not want to live is thought about in no chat but the one opened on it (`weary-words.ts`). */
  const stands=(row:ConversationSource)=>row.kind==='inspiration'&&(row.id===conversation.initialInspirationId||openingSources.some(source=>source.kind===row.kind&&source.id===row.id));
  context.inspirations=context.inspirations.filter(row=>stands(row)||!weary(row.text));
  /* The dropped ones still count: a talk opened from what they are behind is heard first. */
  const opened=behind;
  const selected=opening?.available?[...openingSources,...context.principles,...context.reading,...context.inspirations].flatMap(source=>{
    const key=source.kind+':'+source.id,cap={principle:10,top_of_mind_entry:5,inspiration:6}[source.kind];
    if(seen.has(key)||kindCounts[source.kind]>=cap||remaining<=0||kindRemaining[source.kind]<=0)return [];
    seen.add(key);kindCounts[source.kind]++;const text=source.text.slice(0,Math.min(1600,remaining,kindRemaining[source.kind]));remaining-=text.length;kindRemaining[source.kind]-=text.length;
    return [{...source,text,truncated:source.truncated||text.length<source.text.length}];
  }):[...context.principles,...context.reading,...context.inspirations];
  const sources=selected
    .map(source=>owner.profileType==='agent'?{...source,owner:'agent' as const}:source);
  const perspective=owner.profileType==='agent'?'agent':memory.perspective;
  /* Pinning a keep into `sources` puts it in front of the model; pointing
   * `focusSourceNumber` at it is what tells the model that THIS is the one the
   * person is talking about. Without the second half, "the agent can read it"
   * is still only "the agent was handed it among six" — and the picked keep
   * sits after every principle and reading in the concatenation above, so its
   * source number is never 1 and nothing in the prompt distinguishes it.
   *
   * The principle keeps precedence, and the fallback order is deliberate: a
   * principle start is a fact about where the conversation came from and
   * cannot change, so a conversation that has one has always had it, and
   * demoting it would alter replies that work today. The inspiration pin takes
   * the slot only when it is unoccupied, which is every conversation the
   * founder's rail creates.
   *
   * One slot, not two. `focusSourceNumber` is singular and its prompt sentence
   * is written for one source; adding a second focus field would have meant
   * editing the conversation system prompt, which is a separately evaluated
   * surface and not what was asked for here. */
  const focusIndex=[
    sources.findIndex(source=>source.kind==='principle'&&source.id===conversation.initialPrincipleId),
    sources.findIndex(source=>source.kind==='inspiration'&&source.id===conversation.initialInspirationId),
  ].find(index=>index>=0)??-1;
  const applicationOpening=opening?{provenance:'application' as const,available:opening.available,...(opening.available?opening.binding.kind==='source'?{why:opening.binding.why,...((opening.binding.question||opening.binding.reaction||opening.binding.hunch)&&opening.ask?{text:opening.ask}:{}),sourceNumbers:openingSources.map(row=>sources.findIndex(source=>source.kind===row.kind&&source.id===row.id)+1).filter(number=>number>0)}:{text:opening.ask,...(opening.binding.kind==='activity'?{observedAt:opening.binding.asOf}:{})}:{})}:undefined;
  const mode=!theirs?null:context.brought||filled||theirs.asks&&(openingSources.length||focusIndex>=0)?'asked' as const:'plain' as const;
  const input:ConversationReplyInput={...(applicationOpening?{applicationOpening}:{}),...(perspective!=='mine'?{perspective}:{}),preferredLocale:owner.locale==='ko-KR'?'ko-KR':'en-US',messageDate:anchor.createdAt.toISOString().slice(0,10),contextChanged:contextChanged||Boolean(opening&&!opening.available),...(focusIndex>=0?{focusSourceNumber:focusIndex+1}:{}),...(opened?{opened}:{}),...(unread.some(id=>!sources.some(source=>source.id===id))?{stillReading:true as const}:{}),history,sources:conversationPromptSources(sources,anchor.createdAt).map((source,index)=>used.has(sources[index]!.kind+':'+sources[index]!.id)?{...source,used:true as const}:source),
    /* HELD TO ITS SAVES when code knows they are close: the chat was opened
       from a line, a principle or a save, or the search found a save near
       the message. Otherwise a reply may stand on the message alone. Once
       they are past their first message and the search ran and found nothing
       near a full one, they have moved on, and the opening no longer holds it. */
    ...(mode?{onlyTheirs:mode}:{}),
    ...(sources.length&&mode!=='plain'&&move!=='ends'&&!heavyTalk({history,...(opened?{opened}:{})})&&((openingSources.length||focusIndex>=0)&&!(queryVector&&!context.close&&move==='says'&&history.filter(row=>row.role==='user').length>1)||context.close===true)?{groundingExpected:true}:{})};
  return {input,searchQuery,memoryHash,unread,sources,memory,retrievalTrace,revision:conversation.revision,hash:conversationHash({input,...(policies?{embeddingPolicies:policies}:{}),identities:sources.map(({kind,id,hash})=>({kind,id,hash})),revision:conversation.revision})};
}
/** A reply the queue put off for longer than any retry of its own waits. */
const HELD_MS=5*60_000;
/** What the page is told. When it was asked for stays here. */
async function replyState(db:Reader,profileId:string,id:string){const {askedAt:_askedAt,...state}=await replyStateAsked(db,profileId,id);return state;}
async function replyStateAsked(db:Reader,profileId:string,id:string){
  const now=new Date(),boundary=new Date(now.getTime()-HOUR),owner=alias(profiles,'conversation_owner');
  // Select the user only from the last TWO positions, as before. These lateral
  // readers share one snapshot/round trip, not parallel work on a one-slot pool.
  const recent=db.select({id:conversationMessages.id,role:conversationMessages.role,position:conversationMessages.position}).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id)))
    .orderBy(desc(conversationMessages.position)).limit(2).as('recent_messages');
  const message=db.select({id:recent.id}).from(recent).where(eq(recent.role,'user')).orderBy(desc(recent.position)).limit(1).as('last_user');
  /* NAMED WHOLE: a column put into `sql` in the fields of a one-table select
     loses its table, so this read `r.user_message_id = r.id`, counted nothing,
     and "Try again" stood over a message the server refused at every press
     (2026-12-29). */
  const answered=sql.raw('"last_user"."id"');
  const latest=db.select({id:conversationReplyRequests.id,jobId:conversationReplyRequests.jobId,status:conversationReplyRequests.status,failureCode:conversationReplyRequests.failureCode,createdAt:conversationReplyRequests.createdAt,
    recentCount:sql<number>`(SELECT count(*)::int FROM conversation_reply_requests r WHERE r.profile_id=${profileId}::uuid AND r.conversation_id=${id}::uuid AND r.user_message_id=${answered} AND r.created_at>${boundary.toISOString()}::timestamptz)`.as('recent_count'),
    tries:sql<number>`(SELECT count(*)::int FROM conversation_reply_requests r WHERE r.profile_id=${profileId}::uuid AND r.conversation_id=${id}::uuid AND r.user_message_id=${answered} AND r.failure_code IS DISTINCT FROM 'budget')`.as('tries')})
    /* BEFORE THE PERSON HAS SAID ANYTHING, THE REQUEST IS THE OPENING QUESTION'S
       (it answers no message, so its message id is null). */
    .from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id),sql`(${conversationReplyRequests.userMessageId}=${message.id} OR (${message.id} IS NULL AND ${conversationReplyRequests.userMessageId} IS NULL))`))
    .orderBy(desc(conversationReplyRequests.createdAt),desc(conversationReplyRequests.id)).limit(1).as('latest_reply');
  const accountBudget=db.select({count:sql<number>`coalesce(sum(1 + CASE WHEN ${conversationReplyRequests.retrievalDispatchedAt} IS NOT NULL THEN 1 ELSE 0 END),0)::int`.as('call_count'),oldest:sql<string|null>`min(${conversationReplyRequests.dispatchedAt})::text`.as('oldest_dispatch')}).from(conversationReplyRequests)
    .innerJoin(profiles,eq(profiles.id,conversationReplyRequests.profileId)).where(and(eq(profiles.accountId,owner.accountId),gte(conversationReplyRequests.dispatchedAt,boundary))).as('account_budget');
  const [state]=await db.select({conversation:{id:conversations.id,revision:conversations.revision,deletedAt:conversations.deletedAt},accountId:owner.accountId,messageId:message.id,
    request:{id:latest.id,status:latest.status,failureCode:latest.failureCode,createdAt:latest.createdAt,recentCount:latest.recentCount,tries:latest.tries},
    budget:{count:accountBudget.count,oldest:accountBudget.oldest},
    job:{id:backgroundJobs.id,status:backgroundJobs.status,runAfter:backgroundJobs.runAfter,lockedAt:backgroundJobs.lockedAt,attempts:backgroundJobs.attempts,maxAttempts:backgroundJobs.maxAttempts}})
    .from(conversations).innerJoin(owner,eq(owner.id,conversations.profileId))
    .leftJoinLateral(message,sql`true`).leftJoinLateral(latest,sql`true`).leftJoinLateral(accountBudget,sql`true`)
    .leftJoin(backgroundJobs,and(eq(backgroundJobs.profileId,profileId),eq(backgroundJobs.id,latest.jobId)))
    .where(and(eq(conversations.profileId,profileId),eq(conversations.id,id)));
  if(!state)throw new ConversationReplyError(404,'Conversation not found.');
  const {conversation,messageId}=state;if(conversation.deletedAt)throw new ConversationReplyError(410,'This conversation was deleted.');
  const row=state.request?.id?state.request:undefined,job=state.job?.id?state.job:undefined;
  /* ASKED FOR ALL IT MAY BE THIS HOUR: nothing to press, and nothing promised,
     since a refused reply does not come by itself. Only a full hour does. */
  const spent=Boolean(row&&row.recentCount>=CONVERSATION_LIMITS.attemptsPerMessage);
  const budget=state.budget!;
  const retryAfter=budget.count>=CONVERSATION_LIMITS.modelCalls&&budget.oldest?new Date(Date.parse(budget.oldest)+HOUR).toISOString():null;
  const judged=row?statusWithJob(row.status,job):'idle';
  /* AN OPENING QUESTION THAT DID NOT COME IS NOT A FAILED REPLY: nothing is
     said about it and nothing is offered; the person speaks first. */
  const opener=Boolean(row)&&!messageId,needsYes=Boolean(row)&&['pending','running','failed'].includes(judged)&&!await mayGoToAi(db,profileId),phase=opener&&(needsYes||['failed','stopped','stale'].includes(judged))?'idle' as const:judged;
  const held=phase==='pending'&&job?.status==='pending'&&job.runAfter.getTime()-now.getTime()>HELD_MS;
  return {profileId,conversationId:id,messageId,requestId:row?.id??null,askedAt:row?new Date(row.createdAt!):null,phase,revision:conversation.revision,
    /* Put off, not under way: the account or its cohort is at a ceiling, and
       the queue looks again within the hour. Lights alone said "in a moment". */
    held,
    /* And whether it is the month that is spent: a yes for this person alone, and never why or how much. */
    ...(held&&state.accountId&&await cohortSpendHold(db as Db,state.accountId,now)?{resting:true as const}:{}),
    /* Nothing of theirs may go to AI (`ai-answer.ts`), so no answer comes until they say it may. */
    ...(needsYes&&!opener?{needsYes:true as const}:{}),
    runAfter:phase==='pending'&&job?.status==='pending'&&job.runAfter.getTime()>now.getTime()?job.runAfter.toISOString():null,
    failureCode:opener?null:row?.failureCode??null,/* How often a reply to this message has been asked for, a full hour aside: once more by itself, then a press. */tries:opener?0:row?.tries??0,retryAfter,canRetry:conversationRepliesEnabled()&&Boolean(messageId)&&conversation.revision<200&&!retryAfter&&!spent&&['idle','failed','stopped','stale'].includes(phase),generationEnabled:conversationRepliesEnabled()};
}
/** The single SELECT is the snapshot boundary. Splitting it into multiple reads
 * would require restoring an explicit repeatable-read transaction. */
export async function readConversationReplyState(db:Db,profileId:string,id:string){return measurePerformanceStage('reply_state','conversation',async()=>{
  const {askedAt,...state}=await replyStateAsked(db,profileId,id);
  /* PUT OFF, LATE OR FAILED, WHATEVER THE REASON: whoever wrote that they want to die, or are
     being hurt, is answered here (`care-now.ts`). It needs neither a worker nor a model. */
  const waited=askedAt?Date.now()-askedAt.getTime():0;
  const owed=state.messageId!==null&&state.requestId!==null&&('needsYes' in state||state.phase==='failed'||state.phase==='stale'
    ||(state.phase==='pending'||state.phase==='running')&&(state.runAfter!==null||waited>CARE_WAIT_MS[state.phase]));
  return owed&&await careNow(db,profileId,id)?replyState(db,profileId,id):state;
});}
export async function requestConversationReply(db:Db,profileId:string,id:string,input:{messageId:string;afterRequestId:string|null},quotaAccountId?:string){
  const timing=createConversationApiTiming('retry');timing.mark('transaction');
  try{
    const result=await db.transaction(async tx=>{try{return await requestConversationReplyInTransaction(tx,profileId,id,input,quotaAccountId,timing.observe);}finally{timing.bodyFinished();}});
    timing.mark('resolved');timing.mark('wake');await wakeCommittedBackgroundJobs();timing.finish(true);return result;
  }finally{timing.finish();}
}
/** Also used by Send's transaction: the message and its reply intent commit together. */
export async function requestConversationReplyInTransaction(tx:Tx,profileId:string,id:string,input:{messageId:string;afterRequestId:string|null},quotaAccountId?:string,onAdmission?:ConversationAdmissionObserver){
  const observed=(value:Awaited<ReturnType<typeof replyState>>,admission:'new'|'replay')=>{
    try{const result=onAdmission?.({requestId:value.requestId,revision:value.revision,admission});if(result&&typeof (result as PromiseLike<unknown>).then==='function')void Promise.resolve(result).catch(()=>{});}catch{/* diagnostic callback only */}
    return value;
  };
  return measurePerformanceStage('reply_admission','conversation',async()=>{
  if(!conversationRepliesEnabled())throw new ConversationReplyError(503,'Replies are not enabled here yet. Your messages are saved.');
    const [conversation,rows]=await together(()=>lockConversation(tx,profileId,id),()=>requestsFor(tx,profileId,id)),latest=rows.find(row=>row.userMessageId===input.messageId);
    // The predecessor is a compare-and-swap token. Replaying a lost retry
    // joins its successor even if it has already failed or finished.
    if((latest?.id??null)!==input.afterRequestId)return observed(await replyState(tx,profileId,id),'replay');
    if(latest&&!['failed','stopped','stale'].includes(await effectiveStatus(tx,latest)))return observed(await replyState(tx,profileId,id),'replay');
    if(conversation.revision>=200)throw new ConversationReplyError(429,'This conversation is full. Start another one.');
    const [work,standing]=await together(()=>inputFor(tx,profileId,id,input.messageId,conversation.revision),()=>!latest&&conversation.subjectHash?readStandingOpenings(tx,profileId,[conversation.subjectHash]):[]);if(!work)throw new ConversationReplyError(409,'The conversation changed. Check saved messages.');
    const recent=rows.filter(row=>row.userMessageId===input.messageId&&row.createdAt.getTime()>Date.now()-HOUR);
    if(recent.length>=CONVERSATION_LIMITS.attemptsPerMessage)throw new ConversationReplyError(429,'Please wait before retrying this reply. Your message is saved.');
    /* Before the new one is written: one reply at a time stands in a chat. */
    const supersede=()=>tx.update(conversationReplyRequests).set({status:'stale',finishedAt:new Date(),failureCode:'superseded'})
      .where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id),inArray(conversationReplyRequests.status,['pending','running'])));
    const requestId=randomUUID();
    /* PRESSED, AND ANSWERED AT ONCE (founder, 2026-12-28: "답변 속도도
       너무너무너무 느리고"). The answer to a question offered under the line
       was written with it: said here, in the press's own write, with no job
       and no model call, while every save it was written from still reads the
       same. Anything else goes to the writer below. */
    const ready=latest||work.input.opened?null:await readyAnswerFor(standing[0],work.input.history,references=>currentConversationReferences(tx,work.memory,references));
    if(ready){
      /* One trip, in the order written: the answer before what names it, the charge once nothing else is to be locked. */
      const assistantId=randomUUID();
      const written=await together(supersede,()=>tx.insert(conversationMessages).values({id:assistantId,profileId,conversationId:id,position:conversation.revision+1,role:'assistant',content:ready.answer}),
        ()=>tx.insert(conversationReplyRequests).values({id:requestId,profileId,conversationId:id,userMessageId:input.messageId,conversationRevision:work.revision,contextHash:work.hash,contextSources:work.sources.map(({kind,id,hash})=>({kind,id,hash})),
          status:'ready',assistantMessageId:assistantId,references:ready.references,nextAsks:ready.nextAsks.length&&!work.input.onlyTheirs?ready.nextAsks:null,finishedAt:new Date()}),
        ()=>tx.update(conversations).set({revision:conversation.revision+1,updatedAt:new Date()}).where(eq(conversations.id,id)),
        ()=>quotaAccountId?chargeChatRequest(tx,quotaAccountId):undefined,()=>replyState(tx,profileId,id));
      return observed(written[5],'new');
    }
    /* TOO MANY IN A MINUTE, AND THESE WORDS (`care-now.ts`): the message is kept and answered here,
       in the same write, and its job finds nothing left to do. Any other is refused, as it was. */
    let over=false;
    const charge=async()=>{if(quotaAccountId)try{await chargeChatRequest(tx,quotaAccountId);}catch(error){if(!(error instanceof ChatRateLimitError)||!careWords(work.input))throw error;over=true;}};
    /* Its job first, so the request is written once, already naming it. */
    const [,job]=await together(supersede,()=>enqueueConversationReply(profileId,id,requestId,tx,work.memoryHash,work.unread));
    const [,accepted]=await together(()=>tx.insert(conversationReplyRequests).values({id:requestId,profileId,conversationId:id,userMessageId:input.messageId,jobId:job.jobId,conversationRevision:work.revision,contextHash:work.hash,contextSources:work.sources.map(({kind,id,hash})=>({kind,id,hash}))}),
      ()=>replyState(tx,profileId,id),charge);
    if(over&&await careInTransaction(tx,profileId,id))return observed(await replyState(tx,profileId,id),'new');
    return observed(accepted,'new');
  });
}
export async function stopConversationReply(db:Db,profileId:string,id:string,requestId:string){
  return db.transaction(async tx=>{
    await lockConversation(tx,profileId,id);
    await tx.update(conversationReplyRequests).set({status:'stopped',failureCode:null,finishedAt:new Date()}).where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id),eq(conversationReplyRequests.id,requestId),inArray(conversationReplyRequests.status,['pending','running'])));
    await careInTransaction(tx,profileId,id,true);
    return replyState(tx,profileId,id);
  });
}
export async function readConversationReference(db:Db,profileId:string,id:string,requestId:string,index:number){
  return db.transaction(async tx=>{
    await owned(tx,profileId,id);const [request]=await tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id),eq(conversationReplyRequests.id,requestId),eq(conversationReplyRequests.status,'ready')));
    const reference=request?.references[index];if(!reference)throw new ConversationReplyError(404,'Reference not found.');
    const [source]=await currentConversationReferences(tx,await memoryOf(tx,profileId,id),[reference]);if(!source)throw new ConversationReplyError(409,'This memory changed since the reply.');
    if(!Number.isInteger(reference.quoteStart)||!Number.isInteger(reference.quoteLength)||reference.quoteStart!<0||reference.quoteLength!<4||reference.quoteLength!>300||reference.quoteStart!+reference.quoteLength!>source.text.length)throw new ConversationReplyError(409,'This reference cannot be verified.');
    return {profileId,conversationId:id,requestId,index,source:{kind:source.kind,id:source.id,text:source.text,state:source.state,supportCurrent:source.supportCurrent,recordedAt:source.recordedAt,historical:source.historical,artifactVersion:source.artifactVersion,
      quote:source.text.slice(reference.quoteStart??0,(reference.quoteStart??0)+(reference.quoteLength??0))}};
  },{isolationLevel:'repeatable read',accessMode:'read only'});
}

/** At most one query embedding and one answer per attempt, with both slots
 * accounted before transport. Uncertain attempts are not automatically replayed. */
export async function processConversationReply(db:Db,job:BackgroundJob,id:string,requestId:string,beforeCommit:(tx:Tx)=>Promise<void>,deps:{embeddingClient?:GeminiEmbeddingClient|null}={}){
  const timing=createConversationTiming();let answerAttempted=false,published=false,opener=false;
  try{
  const retrievalStarted=performance.now();

  const finish=async(status:'failed'|'stale',failureCode:string)=>db.update(conversationReplyRequests).set({status,failureCode,finishedAt:new Date()})
    .where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId),inArray(conversationReplyRequests.status,['pending','running'])));
  const initial=await timing.measure('prepare',()=>db.transaction(async tx=>{
    const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.profileId,job.profileId),eq(conversations.id,id))).for('update');
    if(!conversation||conversation.deletedAt)return null;
    /* The locks, in the order written; everything they guard is read after. */
    const held:AlreadyRead=new Map(),[,,[request],[owner]]=await together(await memoryLockFirst(tx,job.profileId,conversation),()=>beforeCommit(tx),
      ()=>tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId),eq(conversationReplyRequests.conversationId,id))).for('update'),
      ()=>tx.select({accountId:profiles.accountId}).from(profiles).where(eq(profiles.id,job.profileId)),()=>chatRows(tx,job.profileId,id,conversation.revision,held));
    if(!request||!['pending','running'].includes(request.status))return null;
    /* It answers no message: it is the opening question's, written below. */
    if(!request.userMessageId)return 'opener' as const;
    timing.correlate(request.id,request.conversationRevision);
    const refuse=async(status:'failed'|'stale',failureCode:string)=>{await tx.update(conversationReplyRequests).set({status,failureCode,finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));return null;};
    if(request.dispatchedAt)return refuse('failed','outcome_unknown');
    if(!conversationRepliesEnabled())return refuse('failed','disabled');
    /* WHAT THE SEARCH ASKS WITH IS THEIR WORDS ALONE (2026-12-28), so before one
       only they are read, and the memory to be searched is held to the one that
       stood at the press (`memoryHash`, in the job). What the reply stands on
       is read once, after it, and held then to what stood at the press
       (`revalidate`): reading it here too took half a second of every reply and
       told the search nothing. With no search to wait for, or a job from
       before this, it is read here as it was. */
    const words=await wordsFor(tx,job.profileId,id,request.userMessageId,conversation.revision,held);
    if(!words||conversation.revision!==request.conversationRevision)return refuse('stale','memory_changed');
    const said=words.window.history;
    if(!owner)return null;
    const policies=words.memory.embeddingPolicies??[],owners=memoryProfiles(words.memory),selected=policies.filter(p=>owners.includes(p.profileId));
    const cohort=owners.length>0&&owners.every(owner=>readableEmbeddingSpace(selected.find(p=>p.profileId===owner))!==null);
    const policy=selected[0],embeddingSpace=readableEmbeddingSpace(policy);
    const embeddingState=!cohort?{client:null,availability:'compatibility_held' as const}:deps.embeddingClient===undefined?configuredEmbeddingClient({timeoutMs:embeddingCandidateRules(policy)?.chat.lookupDeadlineMs??5000,exchangeTimeoutMs:embeddingCandidateRules(policy)?.chat.exchangeTimeoutMs??10000},policy):{client:deps.embeddingClient,availability:deps.embeddingClient?'ready' as const:'not_configured' as const};
    const embeddingClient=embeddingState.client;
    // Every owner must have a compatible policy before sharing one query vector.
    const searchable=conversationUsesSavedSources(said)&&Boolean(embeddingSpace)&&embeddingClient?.model===embeddingSpace?.model;
    /* The budget lock first, then what is counted under it. */
    const [,[usage],indexes]=await together(()=>tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'waka.conversation-budget:'+owner.accountId},0))`),
      ()=>tx.execute<{count:number}>(sql`SELECT coalesce(sum(1 + CASE WHEN r.retrieval_dispatched_at IS NOT NULL THEN 1 ELSE 0 END),0)::int AS count FROM conversation_reply_requests r JOIN profiles p ON p.id=r.profile_id
      WHERE p.account_id=${owner.accountId}::uuid AND r.dispatched_at>=now()-interval '1 hour'`),
      ()=>together(...(searchable?owners.map(owner=>()=>hasCurrentConversationIndex(tx,owner,selected.find(p=>p.profileId===owner))):[])));
    if(usage.count>=CONVERSATION_LIMITS.modelCalls)return refuse('failed','budget');
    const indexed=usage.count+2<=CONVERSATION_LIMITS.modelCalls&&indexes.some(Boolean);
    const semantic=indexed&&turnMove(said.at(-1)?.content??'')!=='ends';
    const pressed=(job.payload as {memoryHash?:unknown}).memoryHash;
    if(typeof pressed==='string'&&pressed!==words.memoryHash)return refuse('stale','memory_changed');
    const next=semantic&&typeof pressed==='string'?{hash:request.contextHash,searchQuery:words.window.searchQuery}:await inputFor(tx,job.profileId,id,request.userMessageId,conversation.revision,undefined,held,unreadAtPress(job));
    if(!next||next.hash!==request.contextHash)return refuse('stale','memory_changed');
    await tx.update(conversationReplyRequests).set({status:'running',dispatchedAt:sql`clock_timestamp()`,retrievalDispatchedAt:semantic?sql`clock_timestamp()`:null,failureCode:null}).where(eq(conversationReplyRequests.id,requestId));
    return {work:'input' in next?next:null,hash:next.hash,searchQuery:next.searchQuery,userMessageId:request.userMessageId,embeddingState,repairAllowed:usage.count+(semantic?2:1)<CONVERSATION_LIMITS.modelCalls};
  }));
  if(!initial)return;
  if(initial==='opener'){opener=true;await processConversationOpener(db,job,id,requestId,beforeCommit);return;}
  const embeddingState=initial.embeddingState,embeddingClient=embeddingState.client;
  let queryVector:number[]|undefined;
  if(!initial.work){
    try{queryVector=validateEmbeddingVector(await timing.measure('lookup',()=>embeddingClient!.embed(initial.searchQuery,'RETRIEVAL_QUERY')));}
    catch{ /* Bounded lexical context remains usable when semantic lookup fails. */ }
  }
  // The network call above owns no DB locks. Stop, deletion and edits during
  // lookup must be checked before spending the answer slot, not only afterward.
  const work=initial.work??await timing.measure('revalidate',()=>db.transaction(async tx=>{
    const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.profileId,job.profileId),eq(conversations.id,id))).for('update');
    if(!conversation||conversation.deletedAt)return null;
    const held:AlreadyRead=new Map(),[,,[request],unchanged]=await together(await memoryLockFirst(tx,job.profileId,conversation),()=>beforeCommit(tx),
      ()=>tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId))).for('update'),
      ()=>inputFor(tx,job.profileId,id,initial.userMessageId,conversation.revision,undefined,held,unreadAtPress(job)));
    if(!request||request.status!=='running')return null;
    /* Read once, judged twice: what has not changed since the press, then the
       same reads with the saves the search found. Publication reads it all anew. */
    if(!unchanged||unchanged.hash!==initial.hash){await tx.update(conversationReplyRequests).set({status:'stale',failureCode:'memory_changed',finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));return null;}
    const selected=queryVector?await inputFor(tx,job.profileId,id,initial.userMessageId,conversation.revision,queryVector,held,unreadAtPress(job)):unchanged;
    if(!selected)return null;
    await tx.update(conversationReplyRequests).set({contextHash:selected.hash,contextSources:selected.sources.map(({kind,id,hash})=>({kind,id,hash}))}).where(eq(conversationReplyRequests.id,requestId));
    return selected;
  }));
  if(!work)return;
  console.info('[conversation-retrieval]',JSON.stringify({requestId,profileId:job.profileId,
    mode:queryVector?'hybrid':!initial.work||embeddingState.availability==='compatibility_held'?'lexical_fallback':'lexical',embeddingAvailability:embeddingState.availability,preparationMs:Math.round(performance.now()-retrievalStarted),
    ...work.retrievalTrace,sources:work.sources.map(({kind,id,revision})=>({kind,id,revision}))}));
  let result;
  try{answerAttempted=true;result=await timing.measure('answer',()=>writeGatedReply(work.input,initial.repairAllowed,requestId));}
  catch{await finish('failed','provider_failed');return;}
  let staged=false;
  try{await timing.measure('publication',()=>db.transaction(async tx=>{
    const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.profileId,job.profileId),eq(conversations.id,id))).for('update');
    if(!conversation||conversation.deletedAt)return;
    // The final proof and write must serialize with every memory actually
    // selected by this chat. Do not hold these locks across provider calls,
    // or wait back on an agent editor that may already own a source row.
    // An agent's memory is locked owner by owner first; a person's own is one
    // lock, so it and all it guards are asked for in one trip, in this order.
    const [own,memory]=conversation.perspective==='mine'?[()=>lockMemory(tx,job.profileId,conversation),await conversationMemory(tx,job.profileId,conversation)]
      :[async()=>{},(await together(await memoryLockFirst(tx,job.profileId,conversation),()=>conversationMemory(tx,job.profileId,conversation)))[1]];
    for(const profileId of memoryProfiles(memory).filter(id=>id!==job.profileId)){
      const [revision]=await tx.select({profileId:generationRevisions.profileId}).from(generationRevisions)
        .where(eq(generationRevisions.profileId,profileId)).for('update',{noWait:true});
      if(!revision)throw new Error('Conversation memory is unavailable');
    }
    // Raw captures can enter chat before they have any signal evidence, so
    // their edits need not advance the profile's generation revision yet.
    // Lock the selected captures' own material revisions as well.
    const sourceIds=[...new Set(work.sources.filter(source=>source.kind==='inspiration').map(source=>source.id))];
    const [,locked,,[request],current]=await together(own,()=>sourceIds.length?tx.select({id:inspirationRevisions.inspirationId}).from(inspirationRevisions)
        .where(and(inArray(inspirationRevisions.profileId,memoryProfiles(memory)),inArray(inspirationRevisions.inspirationId,sourceIds)))
        .orderBy(asc(inspirationRevisions.profileId),asc(inspirationRevisions.inspirationId)).for('share',{noWait:true}):[],
      ()=>beforeCommit(tx),
      ()=>tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId))).for('update'),
      ()=>inputFor(tx,job.profileId,id,initial.userMessageId,conversation.revision,queryVector,undefined,unreadAtPress(job)));
    if(locked.length!==sourceIds.length)throw new Error('Conversation sources are unavailable');
    if(!request||request.status!=='running')return;
    if(!current||current.hash!==work.hash){await tx.update(conversationReplyRequests).set({status:'stale',failureCode:'memory_changed',finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));return;}
    const assistantId=randomUUID(),references:ConversationReference[]=result.citations.slice(0,REPLY_LIMITS.citations).map(citation=>{const source=work.sources[citation.sourceNumber-1]!;return {kind:source.kind,id:source.id,hash:source.hash,quoteStart:source.text.indexOf(citation.quote),quoteLength:citation.quote.length,...(source.kind==='top_of_mind_entry'?{historical:source.historical===true}:{})};});
    await together(()=>tx.insert(conversationMessages).values({id:assistantId,profileId:job.profileId,conversationId:id,position:conversation.revision+1,role:'assistant',content:result.answer}),
      ()=>tx.update(conversations).set({revision:conversation.revision+1,updatedAt:new Date()}).where(eq(conversations.id,id)),
      ()=>tx.update(conversationReplyRequests).set({status:'ready',assistantMessageId:assistantId,references,followUpQuestion:result.followUpQuestion,nextAsks:result.nextAsks?.length?result.nextAsks:null,finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId)));
    staged=true;
  }));published=staged;}catch{await finish('failed','publication_unconfirmed');}
  }finally{
    if(!opener)timing.finish({answerAttempted,published});
    /* Nothing was written, for whatever reason: words of dying or of being hurt are answered all the same. */
    if(!opener&&!published)try{await careNow(db,job.profileId,id);}catch{recordOperationalFault('maintenance');}
  }
}

/**
 * ═══ ONE REPLY, HELD TO THE RULINGS (founder, 2026-12-26) ══════════════════
 * The writer answers; `judgeConversationReply` reads what came back. A reply
 * that breaks a rule (too long, a quote that is in no save, a citation that
 * does not hold, nothing of theirs under it when a save was close) is asked
 * for ONCE more with the reason, and what is still wrong after that is
 * mended in code (`settleConversationReply`) rather than shown or failed.
 * The second call is made only while the account's hour still has room for
 * it; it is logged by code, never by content.
 */
async function writeGatedReply(input:ConversationReplyInput,repairAllowed:boolean,requestId:string):Promise<ConversationReplyResult>{
  let offered:string[]|undefined;
  let reply:ConversationReplyResult;
  try{reply=await writeHeldReply(input,repairAllowed,requestId,asks=>{offered=asks??offered;});}
  /* The one turn that may not end in "try again": code says the plain thing itself. */
  catch(error){const plain=setAside(null,input);if(!plain)throw error;console.info('[conversation-gate]',JSON.stringify({requestId,first:['unanswered'],second:null,repaired:false}));return plain;}
  const aside=setAside(reply,input);if(aside)return aside;
  const said=input.history.filter(row=>row.role==='user').map(row=>row.content);
  /* They said goodbye: nothing is put in front of them. */
  if(turnMove(said.at(-1)??'')==='ends')return {...reply,nextAsks:[]};
  /* Nothing asks them anything, and nothing is offered, in those two days (`only-theirs.ts`). */
  if(input.onlyTheirs){const told=withoutAsking(reply);
    /* Asked twice and nothing else said: what home says in those days. */
    return {...reply,...told,...(told===reply&&input.onlyTheirs==='plain'?{answer:hereLine(input),citations:[]}:{}),followUpQuestion:null,nextAsks:[]};}
  /* A QUESTION IS NOT HANDED BACK: they asked, so the way on is theirs too. */
  const theirs=turnMove(said.at(-1)??'')==='asks'&&reply.followUpQuestion?gateNextAsks(offered,{...reply,followUpQuestion:null},said):[];
  if(theirs.length)return {...reply,followUpQuestion:null,nextAsks:theirs};
  return {...reply,nextAsks:gateNextAsks(offered,reply,said)};
}
async function writeHeldReply(input:ConversationReplyInput,repairAllowed:boolean,requestId:string,offer:(asks:string[]|undefined)=>void):Promise<ConversationReplyResult>{
  const provider=await getDefaultModelProvider(),shown=conversationInputForReply(input);
  const first=judgeConversationReply(parseConversationReply(await provider.answerConversation(input),input),shown);
  offer(first.reply.nextAsks);
  if(!hardProblems(first.problems).length)return first.reply;
  /* What code will say, or put after it, is settled already: nothing is cut, and no second answer is bought. */
  if(setAside(first.reply,shown))return first.reply;
  const mended=mendAtOnce(first.reply,first.problems,shown);
  if(mended){console.info('[conversation-gate]',JSON.stringify({requestId,first:first.problems,second:null,repaired:true}));return mended;}
  let last=first.reply,again:Array<ReplyProblem|'unanswered'>|null=null;
  const hard=(problems:NonNullable<typeof again>)=>problems.includes('unanswered')?problems:hardProblems(problems as ReplyProblem[]);
  if(repairAllowed){
    try{
      const second=judgeConversationReply(parseConversationReply(await provider.answerConversation({...input,repair:{answer:first.reply.answer,followUpQuestion:first.reply.followUpQuestion,problems:replyRepairLines(first.problems,shown)}}),input),shown);
      again=second.problems;last=second.reply;offer(second.reply.nextAsks);
    }catch{again=['unanswered'];}
  }
  console.info('[conversation-gate]',JSON.stringify({requestId,first:first.problems,second:again,repaired:Boolean(again&&!hard(again).length)}));
  if(again&&!hard(again).length)return last;
  const settled=settleConversationReply(last,shown)??(last!==first.reply?settleConversationReply(first.reply,shown):null);
  if(!settled)throw new ModelDidNotAnswerError('conversation grounding');
  return settled;
}

/* ═══ THE OPENING QUESTION (founder, 2026-12-26) ════════════════════════════
   "chat about this from top of mind leads to this which feels like extremely
   ugly and poor ux." A chat opened from a line, a principle or one save
   begins with ONE question WAKA asks about the tension in the saves under
   it. It is written by the same job a reply is, as a reply request that
   answers no message, so the same hourly budget counts it and no route ever
   spends the key. It is asked for only when a person opens such a chat
   (never when a line is written), and a chat already opened from the same
   thing and not yet answered is opened again instead of asked for twice. */
const OPENER_SAVES=3,OPENER_SAVE_CHARACTERS=600;
const reference=({kind,id,hash}:ConversationSource)=>({kind,id,hash});
/** `thought`: what WAKA has just said about the save (its own line or an early
 * guess), so the question goes on from it and never says it again (2026-12-28).
 * What an opener is written from: the subject, the saves under it, and the
 * hash that says neither has changed. Shared by the press (below) and by the
 * next questions written ahead (`chat-openings.ts`, `asks`). */
export function openerWork(pinned:ConversationSource,found:ConversationSource[],at:number,locale:string|null|undefined,asks?:true,thought?:string){
  /* No clever question over words like these (`weary-words.ts`), and none that rests on them. */
  if(weary(pinned.text))return null;
  const saves=found.filter((row,index,all)=>row.text.trim()&&!weary(row.text)&&all.findIndex(other=>other.id===row.id)===index)
    /* What is WRITTEN AHEAD rests on the two saves its row goes with, so deleting either takes every word with it. */
    .slice(0,asks?2:OPENER_SAVES);
  if(!saves.length)return null;
  const input:ConversationOpenerInput={preferredLocale:locale==='ko-KR'?'ko-KR':'en-US',subject:thought?{kind:'top_of_mind_entry',text:thought.slice(0,1200)}:{kind:pinned.kind,text:pinned.text.slice(0,1200)},
    saves:saves.map(row=>{const days=row.recordedAt?Math.floor((at-Date.parse(row.recordedAt.replace(' ','T').replace(/([+-]\d\d)$/,'$1:00')))/86400000):NaN;
      return {text:row.text.slice(0,OPENER_SAVE_CHARACTERS),...(days>=ECHO_MIN_AGE_DAYS?{savedAgo:agoWords(days).en}:{})};}),...(asks?{asks}:{})};
  return {input,saves,hash:conversationHash({opener:1,input,identities:[pinned,...saves].map(reference)})};
}
/** The saves a subject is asked about: the ones the line rests on when it has
 * them; otherwise the save itself and the saves nearest its words. A word
 * search, so asking costs one call and no lookup. */
export async function openerSavesFor(db:Reader,profileId:string,pinned:ConversationSource,bound:ConversationSource[],unreadThen?:readonly string[]){
  /* None a reader still has (`tender.ts`), which takes no place from another either. */
  const unread=unreadThen??await readNow(db,[profileId]),supports=bound.slice(1).filter(row=>row.kind==='inspiration'&&!unread.includes(row.id));
  /* A line home shows alone (fewer than two saves stand under it there, so
     the chat shows none either, 2026-12-27) is still asked about from the
     saves its signals were seen in, before any word search. A principle is
     asked about from the saves it rests on, and even one of those is enough. */
  const witnessed=supports.length<2&&pinned.kind==='top_of_mind_entry'?await lineWitnesses(db,profileId,pinned.id,unread):pinned.kind==='principle'?await principleWitnesses(db,profileId,pinned.id,unread):[];
  const near=supports.length+witnessed.length>=(pinned.kind==='principle'?1:2)?[]:(await readConversationContext(db,profileId,pinned.text,undefined,null,null,undefined,undefined,undefined,undefined,undefined,unread)).inspirations;
  /* None WAKA leaves alone: it is not what a question is asked from. */
  const found=[...supports,...witnessed,...near],lifted=await loadLiftable(db,profileId,found.map(row=>row.id));
  return [...(pinned.kind==='inspiration'?[pinned]:[]),...found.filter(row=>lifted.has(row.id))];
}
async function openerInputFor(db:Reader,profileId:string,conversation:typeof conversations.$inferSelect,unreadThen?:readonly string[]){
  if(conversation.perspective!=='mine')return null;
  /* In the two days after danger nothing asks them anything (`only-theirs.ts`): what they opened stands, and WAKA waits. */
  const [[owner],still]=await together(()=>db.select({locale:profiles.preferredLocale}).from(profiles).where(eq(profiles.id,profileId)),()=>homeIsStill(db as Db,profileId));
  if(still)return null;
  const opening=conversation.opening?await resolveConversationOpening(db,profileId,conversation.opening,{display:false}):null;
  if(conversation.opening&&(!opening?.available||opening.binding.kind!=='source'))return null;
  const bound=opening?.available?opening.context:[];
  const pinned=bound[0]??(conversation.initialPrincipleId?(await readConversationContext(db,profileId,'',[{kind:'principle',id:conversation.initialPrincipleId,hash:'opener'}])).principles[0]
    :conversation.initialInspirationId?(await readConversationContext(db,profileId,'',[{kind:'inspiration',id:conversation.initialInspirationId,hash:'opener'}])).inspirations[0]:undefined);
  if(!pinned||await wearyBehind(db,profileId,{opening:conversation.opening,principleId:conversation.initialPrincipleId,inspirationId:conversation.initialInspirationId}))return null;
  /* A chat they open on something WAKA leaves alone, or does not know yet, begins with their words, and WAKA waits. */
  const unread=unreadThen??await readNow(db,[profileId]);
  if(pinned.kind==='inspiration'&&(unread.includes(pinned.id)||!(await loadLiftable(db,profileId,[pinned.id])).has(pinned.id)))return null;
  const work=openerWork(pinned,await openerSavesFor(db,profileId,pinned,bound,unread),conversation.createdAt.getTime(),owner?.locale,undefined,
    opening?.available&&pinned.kind==='inspiration'&&opening.binding.kind==='source'&&(opening.binding.reaction||opening.binding.hunch)?opening.ask:undefined);
  return work&&{...work,unread};
}
/** Asked for inside the transaction that opens the chat. False: nothing to ask from. */
export async function requestConversationOpenerInTransaction(tx:Tx,profileId:string,conversation:typeof conversations.$inferSelect){
  if(!conversationRepliesEnabled()||conversation.revision!==0)return false;
  const work=await openerInputFor(tx,profileId,conversation);if(!work)return false;
  await tx.update(conversationReplyRequests).set({status:'stale',finishedAt:new Date(),failureCode:'superseded'})
    .where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,conversation.id),inArray(conversationReplyRequests.status,['pending','running'])));
  const requestId=randomUUID();
  await tx.insert(conversationReplyRequests).values({id:requestId,profileId,conversationId:conversation.id,userMessageId:null,conversationRevision:0,contextHash:work.hash,contextSources:work.saves.map(reference)});
  const job=await enqueueConversationReply(profileId,conversation.id,requestId,tx,undefined,work.unread);
  await tx.update(conversationReplyRequests).set({jobId:job.jobId}).where(eq(conversationReplyRequests.id,requestId));
  return true;
}
async function processConversationOpener(db:Db,job:BackgroundJob,id:string,requestId:string,beforeCommit:(tx:Tx)=>Promise<void>){
  const timing=createConversationTiming();let answerAttempted=false,published=false;
  try{
  const finish=async(status:'failed'|'stale',failureCode:string)=>db.update(conversationReplyRequests).set({status,failureCode,finishedAt:new Date()})
    .where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId),inArray(conversationReplyRequests.status,['pending','running'])));
  const work=await timing.measure('prepare',()=>db.transaction(async tx=>{
    const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.profileId,job.profileId),eq(conversations.id,id))).for('update');
    if(!conversation||conversation.deletedAt)return null;
    await lockMemory(tx,job.profileId,conversation);await beforeCommit(tx);
    const [request]=await tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId),eq(conversationReplyRequests.conversationId,id))).for('update');
    if(!request||request.userMessageId||!['pending','running'].includes(request.status))return null;
    timing.correlate(request.id,1);
    const refuse=async(status:'failed'|'stale',failureCode:string)=>{await tx.update(conversationReplyRequests).set({status,failureCode,finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));return null;};
    if(request.dispatchedAt)return refuse('failed','outcome_unknown');
    if(!conversationRepliesEnabled())return refuse('failed','disabled');
    if(conversation.revision!==0)return refuse('stale','superseded');
    const next=await openerInputFor(tx,job.profileId,conversation,unreadAtPress(job));
    if(!next||next.hash!==request.contextHash)return refuse('stale','memory_changed');
    const [owner]=await tx.select({accountId:profiles.accountId}).from(profiles).where(eq(profiles.id,job.profileId));
    if(!owner)return null;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${'waka.conversation-budget:'+owner.accountId},0))`);
    const [usage]=await tx.execute<{count:number}>(sql`SELECT coalesce(sum(1 + CASE WHEN r.retrieval_dispatched_at IS NOT NULL THEN 1 ELSE 0 END),0)::int AS count FROM conversation_reply_requests r JOIN profiles p ON p.id=r.profile_id
      WHERE p.account_id=${owner.accountId}::uuid AND r.dispatched_at>=now()-interval '1 hour'`);
    if(usage.count>=CONVERSATION_LIMITS.modelCalls)return refuse('failed','budget');
    await tx.update(conversationReplyRequests).set({status:'running',dispatchedAt:sql`clock_timestamp()`,failureCode:null}).where(eq(conversationReplyRequests.id,requestId));
    return {...next,repairAllowed:usage.count+1<CONVERSATION_LIMITS.modelCalls};
  }));
  if(!work)return;
  const provider=await getDefaultModelProvider();
  if(!provider.openConversation){await finish('failed','opener_unavailable');return;}
  /* ONE QUESTION, ONE MORE TRY, OR NONE: a question that does not pass its
     gate twice is not shown, and the person speaks first. */
  let asked:{question:string;saveNumbers:number[]}|null=null;
  try{answerAttempted=true;asked=await timing.measure('answer',async()=>{
    const raw=parseConversationOpener(await provider.openConversation!(work.input)),first=gateConversationOpener(raw,work.input);
    if(!('problems' in first))return first;
    let again:string[]|null=null,second:ReturnType<typeof gateConversationOpener>|null=null;
    if(work.repairAllowed){
      try{second=gateConversationOpener(parseConversationOpener(await provider.openConversation!({...work.input,repair:{question:raw.question,problems:openerRepairLines(first.problems)}})),work.input);again='problems' in second?second.problems:[];}
      catch{again=['unanswered'];}
    }
    console.info('[conversation-gate]',JSON.stringify({requestId,opener:true,first:first.problems,second:again}));
    return second&&!('problems' in second)?second:null;
  });}
  catch{await finish('failed','provider_failed');return;}
  if(!asked){await finish('failed','opener_gate');return;}
  const question=asked.question,used=asked.saveNumbers;
  let staged=false;
  try{await timing.measure('publication',()=>db.transaction(async tx=>{
    const [conversation]=await tx.select().from(conversations).where(and(eq(conversations.profileId,job.profileId),eq(conversations.id,id))).for('update');
    if(!conversation||conversation.deletedAt)return;
    await lockMemory(tx,job.profileId,conversation);await beforeCommit(tx);
    const [request]=await tx.select().from(conversationReplyRequests).where(and(eq(conversationReplyRequests.profileId,job.profileId),eq(conversationReplyRequests.id,requestId))).for('update');
    if(!request||request.status!=='running')return;
    /* They spoke first, or what it was written from changed: it is not said. */
    const current=conversation.revision===0?await openerInputFor(tx,job.profileId,conversation,unreadAtPress(job)):null;
    if(!current||current.hash!==work.hash){await tx.update(conversationReplyRequests).set({status:'stale',failureCode:conversation.revision===0?'memory_changed':'superseded',finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));return;}
    const assistantId=randomUUID(),references:ConversationReference[]=used.slice(0,2).map(number=>{const source=work.saves[number-1]!;return reference(source);});
    await tx.insert(conversationMessages).values({id:assistantId,profileId:job.profileId,conversationId:id,position:1,role:'assistant',content:question});
    await tx.update(conversations).set({revision:1,updatedAt:new Date()}).where(eq(conversations.id,id));
    await tx.update(conversationReplyRequests).set({status:'ready',assistantMessageId:assistantId,references,followUpQuestion:null,finishedAt:new Date()}).where(eq(conversationReplyRequests.id,requestId));
    staged=true;
  }));published=staged;}catch{await finish('failed','publication_unconfirmed');}
  }finally{timing.finish({answerAttempted,published});}
}
