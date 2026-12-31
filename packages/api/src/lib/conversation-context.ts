import {embeddingPolicySql,parseEmbeddingPolicy,type EmbeddingIndexPolicy} from './embedding-policy.js';
import {createHash} from 'node:crypto';
import {and,asc,desc,eq,inArray,isNull,lte,notInArray,sql} from 'drizzle-orm';
import {alias} from 'drizzle-orm/pg-core';
import {inspirations,principles,profiles,type ConversationPerspective,type ConversationReference} from '../db/index.js';
import type {getDb} from './db.js';
import {personalPrincipleReadable,personalPrincipleSupportCurrent} from './personal-output.js';
import {PRINCIPLE_MIN_SIGNALS} from './principle-generation.js';
import {CONVERSATION_REPLY_OUTPUT_TOKENS,type ConversationReplyInput} from './model-provider.js';
import {linkTitle,saveKinds,savedAs} from './quoted-save.js';
import {conversationSearchTerms,readConversationMaterial} from './conversation-material.js';
import {rankConversationCandidates,readSemanticConversationCandidates,type ConversationRetrievalTrace} from './conversation-retrieval.js';
import {measurePerformanceStage} from './performance-stages.js';
import {readConversationReadings} from './conversation-readings.js';
import {ECHO_MIN_AGE_DAYS,agoWords} from './save-echoes.js';
import {sharesMoreThanWho} from './distant-pairs.js';
import {loadSaveMaterials,saveSourceTexts} from './save-material.js';
import {isTender,loadLiftable,notTender} from './tender.js';
import {saysTender} from './tender-words.js';
import {once,together,type AlreadyRead} from './together.js';
/** How many inspirations a reply is shown; an echo takes the last place. */
const CONVERSATION_ECHO_PLACES=6;
export const CONVERSATION_LIMITS={conversations:100,messages:200,inputCharacters:4000,contextCharacters:16000,modelCalls:20,attemptsPerMessage:3,outputTokens:CONVERSATION_REPLY_OUTPUT_TOKENS} as const;
export const CONVERSATION_REFERENCE_BATCH_LIMITS={principle:10,top_of_mind_entry:5,inspiration:6} as const;
export const conversationRepliesEnabled=()=>process.env.WAKA_CONVERSATION_REPLIES==='1';
export const conversationCapabilities=()=>({generationEnabled:conversationRepliesEnabled(),limits:{...CONVERSATION_LIMITS,modelCalls:conversationRepliesEnabled()?CONVERSATION_LIMITS.modelCalls:0}});
type Reader=Pick<ReturnType<typeof getDb>,'select'|'execute'>;
export const conversationHash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export interface ConversationSource {kind:'principle'|'top_of_mind_entry'|'inspiration';id:string;text:string;/** What its card says of a save: `text` is written for the model (`savedAs`). */quoted?:string;/** The picture its card is, for a save with no words. */photoId?:string;hash:string;owner?:'person'|'agent';legacyHash?:string;/** A principle or a save by its words alone, for a chat that opens on it. */wordsHash?:string;revision?:string;recordedAt?:string;artifactVersion?:number;historical?:boolean;state?:string;rank?:number;locked?:boolean;supportCurrent?:boolean;truncated:boolean}
/** The provider receives dated prose, not private record IDs or proof hashes. */
/** `createdAt::text` as Postgres writes it ("2026-10-03 12:00:00+00"), or ISO. */
const savedAt=(value:string)=>Date.parse(value.replace(' ','T').replace(/([+-]\d\d)$/,'$1:00'));
/**
 * WHAT THE WRITER IS SHOWN OF EACH SOURCE. An inspiration saved three weeks
 * or more before the latest message carries `savedAgo` ("months ago"), the
 * same age and the same words the line after a save uses for an echo
 * (`save-echoes.ts`), so a reply can bring it back as something saved then.
 * Counted from the message's own date, never the clock, so the same
 * message always shows the same thing.
 */
export function conversationPromptSources(sources:ConversationSource[],messageAt?:Date):ConversationReplyInput['sources']{
  return sources.map(({kind,text,owner,recordedAt,artifactVersion,historical,state,rank,locked,supportCurrent,truncated})=>{
    const days=kind==='inspiration'&&recordedAt&&messageAt?Math.floor((messageAt.getTime()-savedAt(recordedAt))/86400000):NaN;
    return {kind,text,...(owner?{owner}:{}),...(recordedAt?{recordedAt}:{}),...(days>=ECHO_MIN_AGE_DAYS?{savedAgo:agoWords(days).en}:{}),...(artifactVersion?{artifactVersion,historical}:{}),state,rank,locked,supportCurrent,truncated};
  });
}
/**
 * Reuse exactly the serving predicates; no cached excerpts or model calls.
 *
 * `initialInspirationId` is the keep the person has pointed this conversation
 * at, and it is PINNED rather than ranked: present in `inspirations` whether
 * or not either retrieval path would have found it, and first in the list.
 *
 * Why pinning and not a ranking boost: the founder's case is "pick an
 * inspiration on the right and then like chat about it", and the sentence
 * typed about a keep routinely shares no words and no embedding neighbourhood
 * with it. A boost moves a candidate that was already a candidate; a keep that
 * scored nothing has nothing to boost. Nothing short of pinning makes "the
 * agent can read it" true.
 */
export async function readConversationContext(db:Reader,profileId:string,question:string,referenceIds?:ConversationReference[],initialPrincipleId?:string|null,initialInspirationId?:string|null,queryVector?:number[],onRetrievalTrace?:(trace:ConversationRetrievalTrace)=>void,embeddingPolicy?:EmbeddingIndexPolicy,echoBefore?:Date,held?:AlreadyRead,unread?:readonly string[]){
  return measurePerformanceStage('context_read','conversation',async()=>{
  const byKind=(kind:ConversationReference['kind'])=>referenceIds?.filter(row=>row.kind===kind).map(row=>row.id);
  const pIds=byKind('principle'),rIds=byKind('top_of_mind_entry'),iIds=byKind('inspiration');
  /* What a reader still has takes no place from the rest, by words or by meaning: it is left out before the few are picked. */
  const not=unread?.filter(id=>id!==initialInspirationId);
  /* None of the three needs another, so they are asked for together; `held` lets a second pass in one transaction keep them. */
  const readPrinciples=async()=>pIds?.length===0?[]:db.select({id:principles.id,text:principles.statement,revision:sql<string>`${principles.statementRevision}::text`,rank:principles.rank,state:principles.state,locked:sql<boolean>`${principles.lockedAt} IS NOT NULL`,supportCurrent:sql<boolean>`${principles.unsupportedAt} IS NULL AND ${personalPrincipleSupportCurrent(profileId,PRINCIPLE_MIN_SIGNALS)}`})
    .from(principles).where(and(eq(principles.profileId,profileId),personalPrincipleReadable(profileId,PRINCIPLE_MIN_SIGNALS),pIds?inArray(principles.id,pIds):undefined)).orderBy(...(initialPrincipleId?[desc(sql`${principles.id}=${initialPrincipleId}::uuid`)]:[]),asc(principles.rank),asc(principles.id)).limit(10);
  const [p,readings,lexical]=await once(held,`context:${profileId}`,()=>together(()=>readPrinciples(),()=>rIds?.length===0?[]:readConversationReadings(db,profileId,question,rIds),()=>readConversationMaterial(db,profileId,conversationSearchTerms(question),iIds,{not})));
  const r=readings.map(row=>{
    const {historical,...proof}=row;
    return {...row,hash:'reading-v2:'+conversationHash(proof),legacyHash:conversationHash({id:row.id,text:row.text,revision:row.revision,locked:row.locked,supportCurrent:row.supportCurrent})};
  });
  let i=lexical,close=false;
  if(queryVector&&!referenceIds){
    const semantic=await readSemanticConversationCandidates(db,profileId,queryVector,undefined,i.map(row=>row.id),embeddingPolicy,not);
    onRetrievalTrace?.(semantic.trace);
    const ids=rankConversationCandidates(i.map(row=>row.id),semantic.candidates,semantic.similarities,embeddingPolicy);
    close=semantic.candidates.length>0;
    /* AN ECHO, WHEN ONE IS CLOSE (founder, 2026-12-26: replies were
       generic; the time axis is what a friend who read everything has).
       If nothing chosen is three weeks older than the message, the closest
       save that is takes the last place. Only saves the search already
       found close, only this profile's, never one that left memory. */
    if(echoBefore&&semantic.candidates.length){
      const pool=[...ids,...semantic.candidates.map(row=>row.id).filter(id=>!ids.includes(id)).slice(0,12)];
      const older=new Set((await db.select({id:inspirations.id}).from(inspirations).where(and(eq(inspirations.profileId,profileId),inArray(inspirations.id,pool),isNull(inspirations.memoryExcludedAt),notTender(),lte(inspirations.createdAt,echoBefore)))).map(row=>row.id));
      const echo=ids.some(id=>older.has(id))?undefined:pool.find(id=>older.has(id));
      if(echo){if(ids.length>=CONVERSATION_ECHO_PLACES)ids[ids.length-1]=echo;else ids.push(echo);}
    }
    // What the machine ranked for itself: never a save left out of memory (conversation-material.ts).
    i=await readConversationMaterial(db,profileId,[],ids,{inMemoryOnly:true});
  }
  /* SOMETHING WAKA LEAVES ALONE IS NOT BROUGHT INTO A TALK OF SOMETHING ELSE
   * (`tender.ts`, 2026-12-29): "아빠한테 맞았다" while they ask what to give 아빠
   * for his birthday. It comes when what they wrote is about that very thing: a
   * word in both that says more than who, or one of these things said outright
   * about the same person. A chat opened on it has it (the pin, below). One
   * nobody has judged yet (`unread`) was not looked for at all: the writer is
   * told only that one is still being read. */
  if(!referenceIds&&i.length){
    const found=await loadSaveMaterials(db,profileId,i.map(row=>row.id));
    i=i.filter(row=>{const save=found.get(row.id);
      return row.id===initialInspirationId||!save||!isTender(save)||sharesMoreThanWho(question,saveSourceTexts(save),{orWho:saysTender(question)});});
  }
  /* THE PIN, APPLIED LAST so it survives both retrieval paths above — lexical
   * on its own (`GET /:id/context`, and a reply with no embedding yet) and the
   * hybrid re-read that replaces `i` wholesale when `queryVector` is supplied,
   * which is the live path `conversation-replies.ts` takes. Pinning before
   * either would have been silently discarded by the second one; this is the
   * only position where one piece of code covers both.
   *
   * NOT WHEN `referenceIds` IS GIVEN. That is the historical-citation read
   * (`readConversationReferenceSources`), which asks for an exact, closed set
   * of sources so an old citation can be re-opened and its hash re-proved.
   * An unrequested extra source there is not merely noise: `bound` below
   * spends one shared character allowance in list order, so a pinned keep
   * placed first would eat the allowance of the very source being re-opened
   * and could truncate or drop it — turning "your citation changed" on for a
   * record that never changed.
   *
   * Re-read rather than re-sorted in memory: `readConversationMaterial` is
   * the only thing that knows how to assemble a keep's reflections and media
   * into its excerpt, and a pinned keep that retrieval never saw has no row
   * here to sort. Handing it the ids re-reads with `array_position` ordering,
   * so the pin lands first and the retrieved order behind it is preserved.
   *
   * OWNER SCOPING COSTS NOTHING HERE: `readConversationMaterial` filters on
   * `profileId`, so a foreign or deleted id yields no row and the pin simply
   * does not appear — the same answer the composite FK already guarantees
   * cannot be stored. Skipped entirely when the pin is already in front,
   * which is the steady state once a conversation has one. */
  if(initialInspirationId&&!referenceIds&&i[0]?.id!==initialInspirationId)
    i=await readConversationMaterial(db,profileId,[],[initialInspirationId,...i.map(row=>row.id).filter(id=>id!==initialInspirationId)].slice(0,6));
  const bound=<T extends {id:string;text:string}>(kind:ConversationSource['kind'],rows:T[],allowance:number):ConversationSource[]=>rows.flatMap(row=>{
    if(allowance<=0)return [];const text=row.text.slice(0,Math.min(1600,allowance));allowance-=text.length;
    return [{...row,kind,text,hash:'hash' in row&&typeof row.hash==='string'?row.hash:conversationHash(row),truncated:text.length<row.text.length||('truncated' in row&&row.truncated===true)}];
  });
  return {profileId,close,principles:bound('principle',p.map(row=>({...row,hash:conversationHash(row),wordsHash:'principle-words:'+conversationHash([row.id,row.text])})),referenceIds?16000:8000),reading:bound('top_of_mind_entry',r,referenceIds?8000:4000),inspirations:bound('inspiration',i,referenceIds?9600:4000),...conversationCapabilities()};
  });
}
/** The newest saves this chat has not stood on yet, for a turn whose words find
 * too few. Theirs only, in memory only, and none newer than the message. */
export async function readUnsaidInspirations(db:Reader,profileId:string,options:{before:Date;not:string[];limit:number}):Promise<ConversationSource[]>{
  const rows=await db.select({id:inspirations.id}).from(inspirations).where(and(eq(inspirations.profileId,profileId),isNull(inspirations.memoryExcludedAt),notTender(),lte(inspirations.createdAt,options.before),options.not.length?notInArray(inspirations.id,options.not):undefined))
    .orderBy(desc(inspirations.createdAt),asc(inspirations.id)).limit(options.limit);
  const lifted=await loadLiftable(db,profileId,rows.map(row=>row.id));
  return (await readConversationMaterial(db,profileId,[],rows.flatMap(row=>lifted.has(row.id)?[row.id]:[]),{inMemoryOnly:true})).filter(row=>row.text.trim()).map(row=>({...row,kind:'inspiration' as const}));
}
async function readConversationReferenceSources(db:Reader,profileId:string,references:ConversationReference[]):Promise<ConversationSource[]>{
  if(!references.length)return [];
  const context=await readConversationContext(db,profileId,'',references),sources=[...context.principles,...context.reading,...context.inspirations];
  // Old citations refer only to the original text. Preserve their exact hash
  // and offsets; do not relabel a plain-text quote as enriched material.
  const legacyIds=references.filter(row=>row.kind==='inspiration'&&/^[a-f0-9]{64}$/.test(row.hash)).map(row=>row.id);
  const legacy=legacyIds.length?await db.select({title:linkTitle(),kinds:saveKinds(),id:inspirations.id,text:inspirations.text,recordedAt:sql<string>`${inspirations.createdAt}::text`,revision:sql<string>`${inspirations.updatedAt}::text`})
    .from(inspirations).where(and(eq(inspirations.profileId,profileId),inArray(inspirations.id,legacyIds))).limit(6):[];
  return [...sources,...legacy.map(({title,kinds,...row})=>({...row,quoted:savedAs({text:row.text,title,kinds}),kind:'inspiration' as const,hash:conversationHash(row),truncated:row.text.length>1600,text:row.text.slice(0,1600)}))];
}
export const matchesReference=(source:ConversationSource,reference:ConversationReference)=>source.kind===reference.kind&&source.id===reference.id&&
  (source.hash===reference.hash||source.wordsHash!==undefined&&source.wordsHash===reference.hash||source.kind==='top_of_mind_entry'&&source.legacyHash===reference.hash);
/** Whose sources a read may find: one profile (a chat about the person's own
 * memory, or a caller with no chat), or a chat's memory. */
export type ConversationScope=string|ConversationMemory;
/** A chat that reads two memories re-proves its citations against both: ids
 * are unique across profiles, so a source is found in whichever one holds it,
 * and each comes back tagged with whose it is — the same `owner` the reply's
 * own sources carried, so a re-proven 'both' context keeps its labels. */
async function referenceSourcesIn(db:Reader,scope:ConversationScope,references:ConversationReference[]):Promise<ConversationSource[]>{
  const out:ConversationSource[]=[];
  for(const {profileId,owner} of scopeProfiles(scope)){
    const rows=await readConversationReferenceSources(db,profileId,references);
    out.push(...(owner?rows.map(row=>({...row,owner})):rows));
  }
  return out;
}
function scopeProfiles(scope:ConversationScope):Array<{profileId:string;owner?:'person'|'agent'}>{
  if(typeof scope==='string')return [{profileId:scope}];
  if(scope.perspective==='mine'||!scope.agentId)return [{profileId:scope.personId}];
  if(scope.perspective==='agent')return [{profileId:scope.agentId,owner:'agent'}];
  return [{profileId:scope.personId,owner:'person'},{profileId:scope.agentId,owner:'agent'}];
}
export async function currentConversationReferences(db:Reader,scope:ConversationScope,references:ConversationReference[]):Promise<Array<ConversationSource|null>>{
  const available=await referenceSourcesIn(db,scope,references);
  return references.map(reference=>available.find(source=>matchesReference(source,reference))??null);
}
/** Per-read, per-kind batches fit both the SQL row cap and excerpt allowance
 * (10*1600 principles, 5*1600 readings, 6*1600 material). No proof cache. */
export async function currentConversationReferenceGroups(db:Reader,scope:ConversationScope,groups:ConversationReference[][]):Promise<Array<Array<ConversationSource|null>>>{
  if(groups.length>CONVERSATION_LIMITS.messages||groups.some(group=>group.length>3))throw new Error('Conversation reference bounds');
  const key=(source:{kind:string;id:string})=>`${source.kind}:${source.id}`;
  const identities=new Map<string,ConversationReference>();
  for(const reference of groups.flat()){
    // A legacy inspiration needs its original-text projection as well as the
    // enriched one. Prefer that representative if either proof is requested.
    if(!identities.has(key(reference))||reference.kind==='inspiration'&&/^[a-f0-9]{64}$/.test(reference.hash))identities.set(key(reference),reference);
  }
  const available=new Map<string,ConversationSource[]>(),batches:Array<()=>Promise<ConversationSource[]>>=[];
  for(const kind of ['principle','top_of_mind_entry','inspiration'] as const){
    const selected=[...identities.values()].filter(reference=>reference.kind===kind),limit=CONVERSATION_REFERENCE_BATCH_LIMITS[kind];
    for(let offset=0;offset<selected.length;offset+=limit)batches.push(()=>referenceSourcesIn(db,scope,selected.slice(offset,offset+limit)));
  }
  for(const source of (await together(...batches)).flat()){const rows=available.get(key(source))??[];rows.push(source);available.set(key(source),rows);}
  return groups.map(group=>group.map(reference=>available.get(key(reference))?.find(source=>matchesReference(source,reference))??null));
}

/* ═══ WHOSE MEMORY A CHAT READS ═══════════════════════════════════════════
   Founder, 2026-10-15: "new chat should also let you select if you want to
   chat with me vs my agent or both perspectives." See `conversations.
   perspective`. The chat stays the person's; this decides which memory the
   reply stands on. */
export interface ConversationMemory{perspective:ConversationPerspective;personId:string;agentId:string|null;embeddingPolicies?:EmbeddingIndexPolicy[]}
/** The memory a chat reads, re-checked every time: an agent that has since
 * been removed, or that is not this person's, falls back to their own. */
export async function conversationMemory(db:Reader,profileId:string,conversation:{perspective?:string|null;agentProfileId?:string|null},policy?:EmbeddingIndexPolicy):Promise<ConversationMemory>{
  const wanted=conversation.perspective==='agent'||conversation.perspective==='both'?conversation.perspective:'mine';
  if(wanted==='mine'||!conversation.agentProfileId)return {perspective:'mine',personId:profileId,agentId:null,...(policy?{embeddingPolicies:[policy]}:{})};
  const agent=await ownedAgent(db,profileId,conversation.agentProfileId,Boolean(policy));
  return agent?{perspective:wanted,personId:profileId,agentId:agent.id,...(policy?{embeddingPolicies:[policy,parseEmbeddingPolicy(agent.id,agent.policy)]}:{})}:{perspective:'mine',personId:profileId,agentId:null,...(policy?{embeddingPolicies:[policy]}:{})};
}
/** `agentId`, when it is an agent of the same account as `profileId` and
 * `profileId` is that account's person; otherwise null. The one ownership
 * rule for a chat's agent: checked when the chat is started, and again every
 * time it is read. */
async function ownedAgent(db:Reader,profileId:string,agentId:string,withPolicy:boolean){
  /* One self-join: policy rides the existing owned-agent query. */
  const person=alias(profiles,'person');
  const [agent]=await db.select({id:profiles.id,...(withPolicy?{policy:embeddingPolicySql(agentId)}:{})}).from(profiles)
    .innerJoin(person,and(eq(person.id,profileId),eq(person.type,'human'),eq(person.accountId,profiles.accountId)))
    .where(and(eq(profiles.id,agentId),eq(profiles.type,'agent')));
  return agent??null;
}
/** Every profile whose sources this chat may cite. */
export function memoryProfiles(memory:ConversationMemory):string[]{
  return scopeProfiles(memory).map(({profileId})=>profileId);
}
/* Two memories in one reply, without growing the reply: each kind is
   interleaved — yours, then the agent's, then yours — and held to the same
   character allowance and a source count under the prompt's ceiling, so a
   'both' chat costs what a 'mine' chat costs. */
const PERSPECTIVE_CAPS={principle:{chars:8000,count:8},top_of_mind_entry:{chars:4000,count:4},inspiration:{chars:4000,count:6}} as const;
function interleave(kind:ConversationSource['kind'],a:ConversationSource[],b:ConversationSource[]):ConversationSource[]{
  const out:ConversationSource[]=[];let chars=0;
  for(let i=0;i<Math.max(a.length,b.length);i++)for(const row of [a[i],b[i]]){
    if(!row||out.length>=PERSPECTIVE_CAPS[kind].count)continue;
    if(chars+row.text.length>PERSPECTIVE_CAPS[kind].chars)continue;
    chars+=row.text.length;out.push(row);
  }
  return out;
}
export async function readPerspectiveContext(db:Reader,memory:ConversationMemory,question:string,initialPrincipleId?:string|null,initialInspirationId?:string|null,queryVector?:number[],onRetrievalTrace?:(trace:ConversationRetrievalTrace)=>void,echoBefore?:Date,held?:AlreadyRead,unread?:readonly string[]){
  const policy=(id:string)=>memory.embeddingPolicies?.find(p=>p.profileId===id);
  if(memory.perspective==='both'&&new Set(memory.embeddingPolicies?.map(p=>p.activeSpace)).size>1)queryVector=undefined;
  if(memory.perspective==='mine'||!memory.agentId)
    return readConversationContext(db,memory.personId,question,undefined,initialPrincipleId,initialInspirationId,queryVector,onRetrievalTrace,policy(memory.personId),echoBefore,held,unread);
  const tag=(owner:'person'|'agent',rows:ConversationSource[])=>rows.map(row=>({...row,owner}));
  /* The pins belong to the person's own memory; the agent's is read plain.
     A chat on the agent's memory alone carries no pins at all — the routes
     refuse them — so nothing pinned can be shown that the model never saw. */
  const agent=await readConversationContext(db,memory.agentId,question,undefined,null,null,queryVector,memory.perspective==='agent'?onRetrievalTrace:undefined,policy(memory.agentId),undefined,held,unread);
  if(memory.perspective==='agent')
    /* The context is still the person's chat's: `profileId` names them, not the agent. */
    return {...agent,profileId:memory.personId,principles:tag('agent',agent.principles),reading:tag('agent',agent.reading),inspirations:tag('agent',agent.inspirations)};
  const mine=await readConversationContext(db,memory.personId,question,undefined,initialPrincipleId,initialInspirationId,queryVector,onRetrievalTrace,policy(memory.personId),echoBefore,held,unread);
  return {...mine,
    principles:interleave('principle',tag('person',mine.principles),tag('agent',agent.principles)),
    reading:interleave('top_of_mind_entry',tag('person',mine.reading),tag('agent',agent.reading)),
    inspirations:interleave('inspiration',tag('person',mine.inspirations),tag('agent',agent.inspirations))};
}
