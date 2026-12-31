import { askedBeforeAvailable, storedAskedLine } from './asked-before.js';
import {wornAmong,wornBehind} from './save-material.js';
import {wearyAmong,type Weary} from './weary-words.js';
import {and,asc,desc,eq,inArray,isNull,sql} from 'drizzle-orm';
import {z} from 'zod';
import {askedBefore,attachments,hunches,inspirations,principles,principleSignals,saveDrawings,saveReactions,signalEvidence,signals,topOfMindEntries,topOfMindEntrySignals,topOfMinds} from '../db/index.js';
import type {getDb} from './db.js';
import {conversationHash,currentConversationReferences,matchesReference,readConversationContext,type ConversationSource} from './conversation-context.js';
import {hiddenLineIds} from './hidden-lines.js';
import {MAY_CLAIM_FEELING} from './borrowed-feeling.js';
import {isUntrue,wordsOf} from './untrue-lines.js';
import {noneTender,reactionSayable} from './tender.js';
import {together} from './together.js';
import {readConversationReadings} from './conversation-readings.js';
import {personalSignalReadable} from './personal-output.js';
import {citationStatementCurrent,citationBodyCurrent} from './signal-support-state.js';
import {loadSignalEvidence} from './review-evidence.js';
import {refusedSignals} from './refused-signals.js';
import {isRefused,saidNo} from './said-no.js';
import {GROUND_SAVES_MIN,loadGroundSaves} from './ground-saves.js';
import {buildTextPreview} from './inspiration-serialization.js';
import {imageWordsState} from './image-words.js';
import {assembleTheWeather} from './the-weather.js';
import en from '../../../web/src/lib/i18n/messages/en-US.json';
import {besideAddress,linkTitle,quotedText,saveKinds,savedAs} from './quoted-save.js';
import ko from '../../../web/src/lib/i18n/messages/ko-KR.json';

const uuid=z.string().uuid().transform(value=>value.toLowerCase());
const locale=z.enum(['en-US','ko-KR']);
const reference=z.object({kind:z.enum(['principle','top_of_mind_entry','inspiration']),id:uuid,hash:z.string().min(1).max(100)}).strict();
// Public application copy only. Never accept a caller's assistant/system text.
const promptKeys=['worldCompanionChatPrompt','worldInspirationReviewQuestion','worldGroundNone','worldGroundSome','worldGroundReady','worldBubbleKept','worldHarvestKept','worldTalkFailed','worldHarvestKeepFailed','worldLinkCopied','worldLinkCopyFailed','worldNotSaved','worldDisputeNotRecorded','worldPrincipleStillHere','worldOrderNotSaved','profileSignOutError','worldSittingDone'] as const;
const base={version:z.literal(1),locale,hash:z.string().regex(/^[a-f0-9]{64}$/)};
export const conversationOpeningSchema=z.discriminatedUnion('kind',[
  z.object({...base,kind:z.literal('source'),source:reference,why:z.boolean(),supports:z.array(reference).max(3),question:z.literal('worldInspirationReviewQuestion').optional(),imageId:uuid.optional(),reaction:z.string().regex(/^[a-f0-9]{64}$/).optional(),hunch:z.object({id:uuid,hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict().optional()}).strict(),
  z.object({...base,kind:z.literal('prompt'),key:z.enum(promptKeys)}).strict(),
  z.object({...base,kind:z.literal('activity'),asOf:z.string().datetime(),day:z.number().int().min(0).max(13),backing:z.enum(['inspirations','suppressions','top_of_minds','consultations'])}).strict(),
]);
export type ConversationOpening=z.infer<typeof conversationOpeningSchema>;
export const openingSelectionSchema=z.object({locale,text:z.string().max(16000),source:z.object({kind:reference.shape.kind,id:uuid,why:z.boolean().optional(),question:z.literal('worldInspirationReviewQuestion').optional(),imageId:uuid.optional(),reaction:z.literal(true).optional(),drawing:z.literal(true).optional(),asked:z.literal(true).optional(),hunch:uuid.optional(),supportIds:z.array(uuid).max(3).optional()}).strict().optional()}).strict();
type Reader=Pick<ReturnType<typeof getDb>,'select'|'execute'>;
const identity=(row:{kind:string;id:string;hash:string})=>[row.kind,row.id,row.hash];
/** JSONB key order is not an idempotency token. Compare a canonical tuple. */
export function openingIdentity(value:unknown):string{
  if(value==null)return 'none';const row=conversationOpeningSchema.parse(value);
  return conversationHash(row.kind==='source'?[1,row.locale,row.kind,row.hash,identity(row.source),row.why,row.supports.map(identity),row.question??null,row.imageId??null,...(row.reaction?[row.reaction]:[]),...(row.hunch?['hunch',row.hunch.id,row.hunch.hash]:[])]:row.kind==='prompt'?[1,row.locale,row.kind,row.hash,row.key]:[1,row.locale,row.kind,row.hash,row.asOf,row.day,row.backing]);
}
/* A chat stands on a principle's WORDS: put in another place in the list, or
   resting on a save fewer, it is the same sentence and the chat still opens on it.
   And on a save's own words: what was read in its picture or its link later, an
   answer added under it or a photo put beside it is the same save, and its chat
   said "That has changed or been deleted" over it (2026-12-29). What a reply
   is written from is still held to all of it (`contextHash`). */
const ref=(row:ConversationSource)=>({kind:row.kind,id:row.id,hash:row.wordsHash??row.hash});
const same=(a:unknown,b:unknown)=>conversationHash(a)===conversationHash(b);
/* The creature no longer says these (2026-12-28), but a chat already begun on it still opens on the words it was begun with. */
const RETIRED={'en-US':{'worldCompanionChatPrompt':'Want to chat about what’s on your mind?','worldSittingDone':'That’s all I wanted to ask. I’ll think about what you said.','worldHarvestKept':'Saved.'},'ko-KR':{'worldCompanionChatPrompt':'요즘 자주 하는 생각, 같이 얘기해 볼까요?','worldSittingDone':'궁금한 건 여기까지예요. 답해 준 걸로 다시 생각해 볼게요.','worldHarvestKept':'저장했어요.'}} as const;
const catalogue=(lang:'en-US'|'ko-KR')=>({...(lang==='ko-KR'?ko:en),...RETIRED[lang]});
/* THE CREATURE'S LINE BACK TO A SAVE (founder, 2026-11-28) opens the chat
   about it: the stored line is WAKA's first turn, named in the binding by
   its digest. The digest is NOT part of the source proof: when the line is
   forgotten (the save it cited was deleted) or no longer matches, the chat
   still opens on the save, without that line, instead of "unavailable"
   (code review round 3). */
const reactionDigest=(line:string)=>conversationHash(['save_reaction',line]);
/* Drawings are gone (2026-12-29). A chat begun from the question under one still
   opens on that drawing's sentence, bound the same way; its row gone, on the save. */
async function storedDrawingLine(db:Reader,profileId:string,inspirationId:string){
  const [row]=await db.select({line:saveDrawings.sentence}).from(saveDrawings).where(and(eq(saveDrawings.profileId,profileId),eq(saveDrawings.inspirationId,inspirationId))).limit(1);
  return row?.line??undefined;
}
async function storedReaction(db:Reader,profileId:string,inspirationId:string,isNew=false){
  const [row]=await db.select({line:saveReactions.line,...(isNew?{words:sql<string[]|null>`CASE WHEN "save_reactions"."line" ~* ${MAY_CLAIM_FEELING} THEN ${wordsOf(profileId,sql`array_append("save_reactions"."connects_to","save_reactions"."inspiration_id")`)} END`}:{})})
    .from(saveReactions).where(and(eq(saveReactions.profileId,profileId),eq(saveReactions.inspirationId,inspirationId),isNull(saveReactions.closerAt),reactionSayable(profileId))).limit(1);
  /* A new talk does not begin on a line no page says (`untrue-lines.ts`); it opens on the inspiration. One begun goes on. */
  return row&&!(isNew&&isUntrue(row.line,(row as {words?:string[]|null}).words))?row.line:undefined;
}
/* HOME'S EARLY GUESS OPENS A CHAT AS A LINE OF THE READING DOES (2026-12-28).
   The chat stands on the saves the guess rests on, the first as its source and
   the other beside it, and opens on the guess itself. A guess is named by its
   row and its words: answered or replaced later, the chat already begun on it
   still opens; deleted with its save, it does not.
   A PATTERN SAID FIRST IS OPENED THE SAME WAY (2026-12-30), so 🔥 on it leads somewhere too:
   on its words and the inspirations home shows under it. Its evidence grows and goes.
   A TALK THEY CHOSE IS THEIRS TO GO ON WITH (2026-12-30). No new one opens on what rests on something WAKA
   leaves alone (`tender.ts`), nor on a pattern no longer said. One already begun (`begunOn`) opens on the words
   it began with whatever WAKA judged since: telling them it changed or was deleted would be untrue. What it was
   begun on is proved by the caller, save by save: one of those edited or deleted, it does not open. */
const hunchDigest=(body:string)=>conversationHash(['hunch',body]);
async function storedHunch(db:Reader,profileId:string,id:string,begunOn?:string[]){
  const [row]=await db.select({body:hunches.body,inspirationIds:hunches.inspirationIds}).from(hunches).where(and(eq(hunches.profileId,profileId),eq(hunches.id,id),begunOn?undefined:noneTender(profileId,sql`${hunches.inspirationIds}`))).limit(1);
  /* A guess they said no to opens no new one, as no line and no pattern does. */
  if(row)return !begunOn&&isRefused(row.body,await saidNo(db as Parameters<typeof saidNo>[0],profileId))?null:row;
  if(begunOn){
    const [begun]=await db.select({body:signals.statement}).from(signals).where(and(eq(signals.id,id),eq(signals.profileId,profileId),
      sql`NOT EXISTS (SELECT 1 FROM signal_evidence proof WHERE proof.signal_id=${signals.id} AND proof.owner_profile_id<>${profileId}::uuid)`)).limit(1);
    return begun?{body:begun.body,inspirationIds:begunOn}:null;
  }
  const [signal]=await db.select({body:signals.statement,under:sql<string[]>`ARRAY(SELECT proof.inspiration_id::text FROM signal_evidence proof WHERE proof.signal_id="signals"."id" AND proof.profile_id=${profileId}::uuid AND proof.owner_profile_id=${profileId}::uuid AND proof.inspiration_id IS NOT NULL)`})
    .from(signals).where(and(eq(signals.id,id),eq(signals.profileId,profileId),personalSignalReadable(profileId))).limit(1);
  if(!signal||(await refusedSignals(db,profileId,[id])).size)return null;
  const on=(await loadGroundSaves(db,profileId,[{id,signalIds:[id],min:1}])).get(id)?.map(save=>save.inspirationId)??[];
  return on.length&&on.every(save=>signal.under.includes(save))?{body:signal.body,inspirationIds:on}:null;
}
/** The binding hash: the source proof alone. */
const sourceHash=(source:unknown,why:boolean,supports:unknown,question:string|null,imageId:string|null)=>
  conversationHash([source,why,supports,question,imageId]);
async function sourceText(db:Reader,profileId:string,source:ConversationSource,imageId?:string,question?:string){
  if(source.kind==='top_of_mind_entry')return (await readConversationReadings(db,profileId,'',[source.id]))[0]?.text;
  if(source.kind==='inspiration'){
    const [row]=await db.select({text:inspirations.text}).from(inspirations).where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,source.id)));
    if(!row)return undefined;
    if(imageId){
      const [image]=await db.select().from(attachments).where(and(eq(attachments.profileId,profileId),eq(attachments.inspirationId,source.id),eq(attachments.id,imageId),eq(attachments.type,'image')));
      const words=image?imageWordsState(image):null;if(words?.status!=='ready'||!words.text?.trim())return undefined;
      return [row.text.trim(),`“${words.text.trim()}”`].filter(Boolean).join('\n\n');
    }
    if(question&&!row.text){const [media]=await db.select({name:attachments.name,url:attachments.url,type:attachments.type}).from(attachments).where(and(eq(attachments.profileId,profileId),eq(attachments.inspirationId,source.id))).orderBy(asc(attachments.createdAt),asc(attachments.id)).limit(1);return media?.name??media?.url??media?.type??'';}
    return question?row.text:row.text.trim();
  }
  return source.text;
}
/** What a save that is only a link is quoted by, when a screen sends that back as its words. */
async function quotedAs(db:Reader,profileId:string,id:string){
  const [row]=await db.select({text:inspirations.text,title:linkTitle()}).from(inspirations).where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,id)));
  const said=row?quotedText(row.text,row.title):null;return said===row?.text?null:said;
}
/** The saves home shows under this line, in home's order; none when home shows none. */
async function homeGrounds(db:Reader,profileId:string,entryId:string,signalIds?:string[]){
  const cited=signalIds??(await db.select({id:topOfMindEntrySignals.signalId}).from(topOfMindEntrySignals).where(and(eq(topOfMindEntrySignals.entryId,entryId),eq(topOfMindEntrySignals.ownerProfileId,profileId)))).map(row=>row.id).filter((id):id is string=>typeof id==='string');
  const [entry]=await db.select({stored:topOfMindEntries.groundSaveIds}).from(topOfMindEntries).where(eq(topOfMindEntries.id,entryId));
  const ground=(await loadGroundSaves(db,profileId,[{id:entryId,signalIds:cited,storedSaveIds:Array.isArray(entry?.stored)?entry.stored.filter((id):id is string=>typeof id==='string'):null}])).get(entryId)??[];
  return ground.length<GROUND_SAVES_MIN?[]:ground.map(row=>row.inspirationId);
}
/** The signals this line cites that still hold, and the saves they were seen in. */
async function whyWitnesses(db:Reader,profileId:string,entryId:string){
  const links=await db.select({id:signals.id}).from(topOfMindEntrySignals)
    .innerJoin(topOfMindEntries,eq(topOfMindEntries.id,topOfMindEntrySignals.entryId))
    .innerJoin(signals,and(eq(signals.id,topOfMindEntrySignals.signalId),eq(signals.profileId,profileId)))
    .where(and(eq(topOfMindEntrySignals.entryId,entryId),personalSignalReadable(profileId),citationStatementCurrent('top_of_mind_entry_signals'),citationBodyCurrent('top_of_mind_entry_signals','top_of_mind_entries','entry_body_revision','body_revision')))
    .orderBy(asc(topOfMindEntrySignals.createdAt),asc(topOfMindEntrySignals.id)).limit(100);
  const evidence=await loadSignalEvidence(db,profileId,links.map(row=>row.id));
  const available=[...new Set(links.flatMap(link=>(evidence.witnesses.get(link.id)??[]).flatMap(row=>row.lineage?.originIds??[])))];
  return {links,available};
}
async function whyReferences(db:Reader,profileId:string,entryId:string,wanted?:string[],witnesses=false,unread:readonly string[]=[]){
  const reads=(ids:string[])=>readConversationContext(db,profileId,'',ids.map(id=>({kind:'inspiration' as const,id,hash:'prepare'})));
  /* Saves already named are read beside the proof that they still stand. */
  const [cited,named]=await together(()=>whyWitnesses(db,profileId,entryId),()=>wanted?.length?reads(wanted):null);
  const {links,available}=cited;
  /* ═══ THE CHAT SHOWS THE SAVES HOME SHOWS (founder, 2026-12-27) ═══
     "이 내용으로 대화하기 눌렀을때 이건 좀 이상한데?" Home showed a line
     with no saves under it and the chat it opened showed two. This read took
     the first three witnesses of the cited signals; home takes the pair the
     line was written from, else the serve-time choice, and shows none when
     fewer than two stand or the only two were one sitting
     (`lib/ground-saves.ts`). One rule now: with no ids asked for, the saves
     the chat stands on are home's, in home's order, and none when home
     shows none. Ids a caller names are still checked against the witnesses,
     as before. A line home shows alone can still be ASKED about: the
     opening question reads the line's witnesses itself (`lineWitnesses`). */
  let ids=wanted;
  if(!ids)ids=witnesses?available.filter(id=>!unread.includes(id)).slice(0,3):(await homeGrounds(db,profileId,entryId,links.map(row=>row.id))).filter(id=>available.includes(id));
  if(ids.some(id=>!available.includes(id))||new Set(ids).size!==ids.length)return null;
  if(!ids.length)return [];
  const context=named??await reads(ids);
  return ids.map(id=>context.inspirations.find(row=>row.id===id)).every(Boolean)?ids.map(id=>context.inspirations.find(row=>row.id===id)!):null;
}
/** The saves a line's cited signals were seen in, up to three: what an
 * opening question is asked from when home shows the line alone. Never
 * shown; scoped to the profile by every read under it. `unread`: the ones a
 * reader still has (`beingRead`), which are not among them. */
export async function lineWitnesses(db:Reader,profileId:string,entryId:string,unread:readonly string[]){return await whyReferences(db,profileId,entryId,undefined,true,unread)??[];}
/** The saves a principle rests on, up to three: the newest under each of its
 * signals that still hold, one signal at a time. Never shown; scoped as above. */
export async function principleWitnesses(db:Reader,profileId:string,principleId:string,unread:readonly string[]){
  const links=await db.select({id:signals.id}).from(principleSignals)
    .innerJoin(principles,and(eq(principles.id,principleSignals.principleId),eq(principles.profileId,profileId)))
    .innerJoin(signals,and(eq(signals.id,principleSignals.signalId),eq(signals.profileId,profileId)))
    .where(and(eq(principleSignals.principleId,principleId),personalSignalReadable(profileId),citationStatementCurrent('principle_signals'),citationBodyCurrent('principle_signals','principles','principle_statement_revision','statement_revision')))
    .orderBy(asc(signals.id)).limit(20);
  const evidence=await loadSignalEvidence(db,profileId,links.map(row=>row.id));
  const under=links.map(link=>(evidence.witnesses.get(link.id)??[]).flatMap(row=>row.lineage?.kind==='inspiration'?row.lineage.originIds:[]).filter(id=>!unread.includes(id)).reverse());
  const ids=[...new Set([0,1,2].flatMap(at=>under.flatMap(row=>row[at]??[])))].slice(0,3);
  if(!ids.length)return [];
  const read=(await readConversationContext(db,profileId,'',ids.map(id=>({kind:'inspiration' as const,id,hash:'prepare'})))).inspirations;
  return ids.flatMap(id=>read.find(row=>row.id===id)??[]);
}
/* ═══ WHAT A CHAT WAS OPENED FROM, HEARD WHOLE (2026-12-30) ═════════════════════════════
   A thought shown alone, written from "다 끝내고 싶어", opened a chat that did not know it: that save
   is handed to nobody who writes, so it was gone before anyone asked. The save pressed is asked whole. Every save behind
   the thing pressed, the shown and the unshown, is asked as home asks (`wornBehind`), and so are the thing's own words. Only whether, and
   how plainly: none of them is handed on. The newest BEHIND_READ of them. */
const BEHIND_READ=60;
export async function wearyBehind(db:Reader,profileId:string,from:{opening:unknown;principleId?:string|null;inspirationId?:string|null}):Promise<Weary|null>{
  const parsed=conversationOpeningSchema.safeParse(from.opening),binding=parsed.success&&parsed.data.kind==='source'?parsed.data:null;
  const named=[...(binding?[binding.source,...binding.supports]:[]),...(from.principleId?[{kind:'principle' as const,id:from.principleId}]:[]),...(from.inspirationId?[{kind:'inspiration' as const,id:from.inspirationId}]:[])];
  if(!named.length)return null;
  const of=(kind:string)=>[...new Set(named.filter(row=>row.kind===kind).map(row=>row.id))],pressed=binding?.source.kind==='inspiration'&&!binding.hunch?binding.source.id:from.inspirationId??null,saves=of('inspiration').filter(id=>id!==pressed),held=of('principle'),lines=of('top_of_mind_entry');
  /* A sentence said of a save stands on the other save it was written about too, or on the question it answers. */
  if(binding?.reaction){
    const [reactions,answered]=await together(()=>db.select({to:saveReactions.connectsTo}).from(saveReactions).where(and(eq(saveReactions.profileId,profileId),eq(saveReactions.inspirationId,binding.source.id))),
      ()=>askedBeforeAvailable()?db.select({entry:askedBefore.entryId,line:askedBefore.sentence}).from(askedBefore).where(and(eq(askedBefore.profileId,profileId),eq(askedBefore.inspirationId,binding.source.id))):[]);
    saves.push(...reactions.flatMap(row=>row.to));lines.push(...answered.filter(row=>row.line&&reactionDigest(row.line)===binding.reaction).map(row=>row.entry));
  }
  const under=(ids:string[])=>ids.length?db.select({id:signalEvidence.inspirationId}).from(signalEvidence).where(and(eq(signalEvidence.ownerProfileId,profileId),inArray(signalEvidence.signalId,ids))).orderBy(desc(signalEvidence.createdAt)).limit(BEHIND_READ):[];
  const [entries,statements,cited,rested]=await together(()=>lines.length?db.select({text:topOfMindEntries.body,grounds:topOfMindEntries.groundSaveIds}).from(topOfMindEntries).innerJoin(topOfMinds,and(eq(topOfMinds.id,topOfMindEntries.topOfMindId),eq(topOfMinds.profileId,profileId))).where(inArray(topOfMindEntries.id,lines)):[],
    ()=>held.length?db.select({text:principles.statement}).from(principles).where(and(eq(principles.profileId,profileId),inArray(principles.id,held))):[],
    ()=>lines.length?db.select({id:topOfMindEntrySignals.signalId}).from(topOfMindEntrySignals).innerJoin(topOfMindEntries,eq(topOfMindEntries.id,topOfMindEntrySignals.entryId)).innerJoin(topOfMinds,and(eq(topOfMinds.id,topOfMindEntries.topOfMindId),eq(topOfMinds.profileId,profileId))).where(inArray(topOfMindEntrySignals.entryId,lines)):[],
    ()=>held.length?db.select({id:principleSignals.signalId}).from(principleSignals).innerJoin(principles,and(eq(principles.id,principleSignals.principleId),eq(principles.profileId,profileId))).where(inArray(principleSignals.principleId,held)):[]);
  /* A pattern is opened as a guess is, on the saves shown under it: the others it was seen in are behind it too. */
  const seenIn=await under([...cited,...rested,...(binding?.hunch?[binding.hunch]:[])].flatMap(row=>row.id??[]));
  const own=pressed?await wornAmong(db,profileId,[pressed]):null;
  if(own)return own;
  const behind=[...new Set([...saves,...entries.flatMap(row=>Array.isArray(row.grounds)?row.grounds.filter(id=>typeof id==='string'):[]),...seenIn.map(row=>row.id)])];
  /* Beside the save that was pressed, no other is what it rests on alone. */
  const worn=await wornBehind(db,profileId,pressed?[pressed,...behind]:behind);
  return wearyAmong([...entries,...statements].map(row=>row.text))==='plain'?'plain':worn;
}
const sentence=(text:string,lang:'en-US'|'ko-KR')=>lang==='ko-KR'?text:text.charAt(0).toLocaleUpperCase('en-US')+text.slice(1);
async function activity(db:Reader,profileId:string,lang:'en-US'|'ko-KR',asOf:string){
  const weather=await assembleTheWeather(db as ReturnType<typeof getDb>,{profileId,now:new Date(asOf),includeAntechamber:false,locale:lang});
  return weather.days.flatMap(day=>day.sentences.filter(row=>row.text!=='the sky held'&&row.backing!=='signals'&&row.backing!=='signal_evidence').map(row=>({day:day.daysAgo,backing:row.backing,text:sentence(`${row.text} ${day.label}.`,lang)})));
}
export async function prepareConversationOpening(db:Reader,profileId:string,selection:z.infer<typeof openingSelectionSchema>,now=new Date()):Promise<ConversationOpening|null>{
  const lang=selection.locale;
  if(selection.source){
    /* No new chat opens on a line home no longer says. */
    if(selection.source.kind==='top_of_mind_entry'){
      const rows=await db.select({id:topOfMindEntries.id,body:topOfMindEntries.body,lockedAt:topOfMindEntries.lockedAt,pinnedAt:topOfMindEntries.pinnedAt,dismissedAt:topOfMindEntries.dismissedAt})
        .from(topOfMindEntries).innerJoin(topOfMinds,eq(topOfMinds.id,topOfMindEntries.topOfMindId)).where(and(eq(topOfMinds.profileId,profileId),eq(topOfMindEntries.id,selection.source.id)));
      if((await hiddenLineIds(db,profileId,rows)).size)return null;
    }
    if(selection.source.hunch){
      const {kind,id,hunch:hunchId,why,question,imageId,reaction,drawing,asked,supportIds}=selection.source;
      if(kind!=='inspiration'||why||question||imageId||reaction||drawing||asked||supportIds)return null;
      const guess=await storedHunch(db,profileId,hunchId);
      if(!guess||guess.body!==selection.text||guess.inspirationIds[0]!==id)return null;
      const read=(await readConversationContext(db,profileId,'',guess.inspirationIds.map(id=>({kind:'inspiration' as const,id,hash:'prepare'})))).inspirations;
      const saves=guess.inspirationIds.flatMap(id=>read.find(row=>row.id===id)??[]);
      if(saves.length!==guess.inspirationIds.length)return null;
      const [first,...rest]=saves.map(ref);
      return {version:1,locale:lang,kind:'source',source:first!,why:false,supports:rest,hunch:{id:hunchId,hash:hunchDigest(guess.body)},hash:sourceHash(first,false,rest,null,null)};
    }
    const context=await readConversationContext(db,profileId,'',[{...selection.source,hash:'prepare'}]);
    const primary=[...context.principles,...context.reading,...context.inspirations].find(row=>row.kind===selection.source!.kind&&row.id===selection.source!.id);
    const titled=primary?.kind==='inspiration'?await quotedAs(db,profileId,primary.id):null;
    /* The sentence that says what answered an old question (`asked-before.ts`) is what the chat opens on, so it is what is proved. */
    const answered=selection.source.asked?(await storedAskedLine(db,profileId,selection.source.id)).find(line=>line===selection.text):undefined;
    if(!primary)return null;
    if(answered===undefined&&(titled===null||titled!==selection.text)){
      const said=await sourceText(db,profileId,primary,selection.source.imageId,selection.source.question);
      /* A picture's words after theirs: a screen quotes the two without the address between. */
      if(said!==selection.text&&(said===undefined||titled===null||besideAddress(said)!==selection.text))return null;
    }
    const why=selection.source.why===true;
    if(why&&primary.kind!=='top_of_mind_entry'||(selection.source.question||selection.source.imageId)&&primary.kind!=='inspiration'||selection.source.supportIds&&!why)return null;
    const witnesses=why?await whyReferences(db,profileId,primary.id,selection.source.supportIds):[];if(!witnesses)return null;
    const supports=witnesses.map(ref);
    /* Begun on what one of its pictures says, it stands on those words too. */
    const stoodOn=selection.source.imageId?{kind:primary.kind,id:primary.id,hash:primary.hash}:ref(primary);
    const question=selection.source.question,imageId=selection.source.imageId,wantsDrawing=selection.source.drawing===true,wantsReaction=selection.source.reaction===true||wantsDrawing||selection.source.asked===true;
    if(wantsReaction&&(primary.kind!=='inspiration'||question||imageId))return null;
    /* A line gone since the bubble said it (its cited save deleted) opens
       the chat on the save alone, never a refusal (code review round 4). */
    const line=answered??(wantsReaction&&!selection.source.asked?await (wantsDrawing?storedDrawingLine(db,profileId,primary.id):storedReaction(db,profileId,primary.id,true)):undefined);
    return {version:1,locale:lang,kind:'source',source:stoodOn,why,supports,...(question?{question}:{}),...(imageId?{imageId}:{}),...(line?{reaction:reactionDigest(line)}:{}),hash:sourceHash(stoodOn,why,supports,question??null,imageId??null)};
  }
  const key=promptKeys.find(key=>catalogue(lang)[key]===selection.text);
  if(key)return {version:1,locale:lang,kind:'prompt',key,hash:conversationHash(selection.text)};
  const asOf=now.toISOString(),found=(await activity(db,profileId,lang,asOf)).find(row=>row.text===selection.text);
  if(!found)return null;
  return conversationOpeningSchema.parse({version:1,locale:lang,kind:'activity',asOf,day:found.day,backing:found.backing,hash:conversationHash(found.text)});
}
export async function resolveConversationOpening(db:Reader,profileId:string,value:unknown,options:{display?:boolean;oneSnapshot?:boolean}={}){
  if(value==null)return null;
  const parsed=conversationOpeningSchema.safeParse(value);
  if(!parsed.success)return {available:false as const,provenance:'application' as const};
  const binding=parsed.data,missing={binding,available:false as const,provenance:'application' as const};
  if(binding.kind==='source'){
    if(binding.why&&binding.source.kind!=='top_of_mind_entry'||!binding.why&&!binding.hunch&&binding.supports.length||binding.hunch&&(binding.why||binding.question||binding.imageId||binding.reaction||binding.source.kind!=='inspiration')||binding.supports.some(row=>row.kind!=='inspiration')||new Set(binding.supports.map(row=>row.id)).size!==binding.supports.length||(binding.question||binding.imageId||binding.reaction)&&binding.source.kind!=='inspiration'||binding.reaction&&(binding.question||binding.imageId))return missing;
    /* Read once per resolve (code review round 3). A line gone or changed
       is simply not said: the chat opens on the save alone. */
    const references=[binding.source,...binding.supports];
    /* The whole proof, asked for at once: what was said, that each source reads as it did, and that the line still rests on them. */
    const prove=()=>together(()=>currentConversationReferences(db,profileId,references),()=>binding.why?whyReferences(db,profileId,binding.source.id,binding.supports.map(row=>row.id)):null);
    const [[sources,witnesses],reactionLine,drawingLine,guess,askedLines]=await together(()=>prove(),()=>binding.reaction?storedReaction(db,profileId,binding.source.id):undefined,
      ()=>binding.reaction?storedDrawingLine(db,profileId,binding.source.id):undefined,()=>binding.hunch?storedHunch(db,profileId,binding.hunch.id,[binding.source,...binding.supports].map(row=>row.id)):undefined,()=>binding.reaction?storedAskedLine(db,profileId,binding.source.id):[]);
    const line=[reactionLine,drawingLine,...askedLines].find(line=>line!==undefined&&reactionDigest(line)===binding.reaction);
    if(binding.hunch&&(!guess||hunchDigest(guess.body)!==binding.hunch.hash||!same(guess.inspirationIds,[binding.source,...binding.supports].map(row=>row.id))))return missing;
    const ask=guess?.body??line??(binding.question?catalogue(binding.locale)[binding.question]:undefined);
    const stands=(sources:Array<ConversationSource|null>,witnesses:ConversationSource[]|null)=>sources.every(Boolean)&&(!binding.why||witnesses!==null&&witnesses.length===binding.supports.length&&witnesses.every((row,at)=>matchesReference(row,binding.supports[at]!)));
    if(!stands(sources,witnesses))return missing;
    /* Each source was matched to its reference above; one bound before a source had words of its own to be named by still stands. */
    if(binding.hash!==sourceHash(binding.source,binding.why,binding.supports,binding.question??null,binding.imageId??null))return missing;
    if(options.display===false)return {binding,available:true as const,provenance:'application' as const,...(guess?{ask:guess.body}:binding.source.kind==='inspiration'?{quote:sources[0]!.text,...(ask!==undefined?{ask}:{})}:{ask:sources[0]!.text}),sources:[],context:sources as ConversationSource[]};
    /* Under a guess, every save it rests on stands as one of its saves. */
    const supportIds=[...(guess?[binding.source]:[]),...binding.supports].map(row=>row.id),aSave=binding.source.kind==='inspiration';
    const [text,supportRows,[photo],[raw]]=await together(()=>sourceText(db,profileId,sources[0]!,binding.imageId,binding.question),
      ()=>supportIds.length?db.select({id:inspirations.id,text:inspirations.text,title:linkTitle(),kinds:saveKinds(),photoId:sql<string|null>`(SELECT a.id FROM attachments a WHERE a.profile_id=${profileId}::uuid AND a.inspiration_id=${sql.raw('"inspirations"."id"')} AND a.type='image' ORDER BY a.created_at,a.id LIMIT 1)`}).from(inspirations).where(and(eq(inspirations.profileId,profileId),inArray(inspirations.id,supportIds))):[],
      ()=>aSave&&!guess?db.select({id:attachments.id}).from(attachments).where(and(eq(attachments.profileId,profileId),eq(attachments.inspirationId,binding.source.id),eq(attachments.type,'image'))).orderBy(asc(attachments.createdAt),asc(attachments.id)).limit(1):[],
      ()=>aSave?db.select({text:inspirations.text,title:linkTitle(),kinds:saveKinds()}).from(inspirations).where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,binding.source.id))):[]);
    if(text===undefined)return missing;
    const supports=supportIds.flatMap(id=>{const row=supportRows.find(row=>row.id===id);return row?[{id,preview:buildTextPreview(savedAs(row).slice(0,400),savedAs(row).length),...(row.photoId?{photoId:row.photoId}:{}),wordless:!row.text.trim()}]:[];});
    if(supports.length!==supportIds.length)return missing;
    // Full display prose/media were read after the first proof. Re-prove all
    // identities after those reads so READ COMMITTED cannot pair new words
    // with an old hash when an editor interleaves the statements.
    // A repeatable-read caller read all of it from one snapshot: nothing can.
    if(!options.oneSnapshot&&!stands(...await prove()))return missing;
    return {binding,available:true as const,provenance:'application' as const,...(photo?{photoId:photo.id}:{}),wordless:binding.source.kind==='inspiration'&&!guess&&!binding.imageId&&!raw?.text.trim(),...(guess?{ask:guess.body}:binding.source.kind==='inspiration'?{quote:raw&&binding.question&&!raw.text.trim()?savedAs(raw):quotedText(text,raw?.title),...(ask!==undefined?{ask}:{})}:{ask:text}),sources:supports,context:sources as ConversationSource[]};
  }
  const text=binding.kind==='prompt'?catalogue(binding.locale)[binding.key]:(await activity(db,profileId,binding.locale,binding.asOf)).find(row=>row.day===binding.day&&row.backing===binding.backing)?.text;
  if(typeof text!=='string'||conversationHash(text)!==binding.hash)return missing;
  return {binding,available:true as const,provenance:'application' as const,ask:text,sources:[],context:[] as ConversationSource[]};
}
/** The public projection never returns internal context excerpts twice. */
export async function projectConversationOpening(db:Reader,profileId:string,value:unknown,options:{oneSnapshot?:boolean}={}){
  const resolved=await resolveConversationOpening(db,profileId,value,options);if(!resolved)return null;
  const {context:_,...view}={context:undefined,...resolved};return view;
}
