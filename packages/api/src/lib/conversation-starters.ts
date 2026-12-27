/**
 * ═══ WHAT A NEW CHAT OFFERS TO BEGIN ON (founder, 2026-12-27) ═════════════
 *
 * "이것도 항상 suggested convo starter 몇개 추천해줘": the new chat page was
 * a creature alone over an empty field. It now offers two to four things to
 * begin on, each one something of THIS person's that is already stored:
 *
 *   - the line home is saying (the pinned line, else the first), said as
 *     the question its writer already stored beside it (`prompt`, written
 *     in the same call as the line) when there is one, else as the line;
 *   - a principle they hold, quoted, with one short question;
 *   - their newest save, quoted;
 *   - a save from three weeks ago or longer, quoted.
 *
 * NO MODEL IS CALLED HERE, AND NOTHING IS WRITTEN. This file reads four
 * tables through the profile's own id and phrases in code. It imports no
 * provider, no queue and no job; opening the page costs four small reads.
 * The sharp question itself is asked when one is PRESSED, by the path
 * "Chat about this" already uses, so spend follows a press, never a visit.
 *
 * ONLY THE PERSON'S OWN, AND ONLY WHAT STILL STANDS: every read is scoped
 * to `profileId`; a deleted save has no row; a save taken out of memory
 * (`memory_excluded_at`) is never quoted; a line must be readable and not
 * dismissed; a principle must be one they hold (a proposal they have not
 * answered is home's to ask, not a chat's to assume).
 *
 * NOT ONE JUST USED: whatever the three newest chats began on is left out,
 * so a starter pressed a moment ago is not offered again beside its chat.
 *
 * REPLACES the removal of the three starter pills (2026-10: "so many
 * different buttons that I have no idea what its supposed to do"). Those
 * were three fixed sentences about anyone, each SENT as the person's
 * message on one press. These are about the person, say nothing for them,
 * and a press only opens a chat on the thing quoted.
 */
import {and,asc,desc,eq,gt,isNull,lte,sql} from 'drizzle-orm';
import {conversations,inspirations,principles,topOfMindEntries,topOfMinds} from '../db/index.js';
import type {getDb} from './db.js';
import {personalEntryReadable,personalPrincipleReadable} from './personal-output.js';
import {PRINCIPLE_MIN_SIGNALS} from './principle-generation.js';
import en from '../../../web/src/lib/i18n/messages/en-US.json';
import ko from '../../../web/src/lib/i18n/messages/ko-KR.json';

type Reader=Pick<ReturnType<typeof getDb>,'select'>;
export type StarterLocale='en-US'|'ko-KR';
export interface ConversationStarter{
  kind:'top_of_mind_entry'|'principle'|'inspiration';id:string;
  /** What the row says. */
  say:string;
  /** The stored words the chat binds to: the line's body, the save's text. A principle is opened by its id. */
  text?:string;
  from:'line'|'principle'|'newest'|'earlier';
}
export const STARTERS_MAX=4;
/** How old a save is before it is "from a while ago". */
export const STARTER_EARLIER_MS=21*86_400_000;
/** How many of the newest chats count as "just used". */
const JUST_USED=3;
const QUOTE_MAX=56;

/** The save's first line, cut at a word when long. Never empty for a worded save. */
export function starterQuote(text:string){
  const line=text.trim().split('\n')[0]!.trim().replace(/\s+/g,' ');
  if([...line].length<=QUOTE_MAX)return line;
  const cut=[...line].slice(0,QUOTE_MAX).join(''),at=cut.lastIndexOf(' ');
  return (at>QUOTE_MAX/2?cut.slice(0,at):cut).replace(/[\s,.;:!?·…]+$/u,'')+'…';
}
const phrase=(locale:StarterLocale,key:'worldStarterPrinciple'|'worldStarterNewest'|'worldStarterEarlier',words:string)=>(locale==='ko-KR'?ko:en)[key].replace('{words}',words);

export async function readConversationStarters(db:Reader,profileId:string,locale:StarterLocale,now=new Date()):Promise<ConversationStarter[]>{
  const recent=await db.select({opening:conversations.opening,principleId:conversations.initialPrincipleId,inspirationId:conversations.initialInspirationId})
    .from(conversations).where(and(eq(conversations.profileId,profileId),isNull(conversations.deletedAt))).orderBy(desc(conversations.createdAt),desc(conversations.id)).limit(JUST_USED);
  const used=new Set(recent.flatMap(row=>{const opening=row.opening as {kind?:string;source?:{id?:string}}|null;
    return [row.principleId,row.inspirationId,opening?.kind==='source'?opening.source?.id:null].filter((id):id is string=>typeof id==='string');}));
  const fresh=<T extends {id:string}>(rows:T[])=>rows.filter(row=>!used.has(row.id));

  const lines=fresh(await db.select({id:topOfMindEntries.id,text:topOfMindEntries.body,prompt:topOfMindEntries.prompt}).from(topOfMindEntries)
    .innerJoin(topOfMinds,eq(topOfMinds.id,topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId,profileId),eq(topOfMinds.status,'live'),isNull(topOfMindEntries.dismissedAt),personalEntryReadable(profileId)))
    /* home's own choice of the line it says: the pinned one, else the first */
    .orderBy(sql`${topOfMindEntries.pinnedAt} IS NULL`,asc(topOfMindEntries.sortOrder),asc(topOfMindEntries.id)).limit(JUST_USED+1));
  const held=fresh(await db.select({id:principles.id,text:principles.statement}).from(principles)
    .where(and(eq(principles.profileId,profileId),personalPrincipleReadable(profileId,PRINCIPLE_MIN_SIGNALS))).orderBy(asc(principles.rank),asc(principles.id)).limit(JUST_USED+1));
  const worded=and(eq(inspirations.profileId,profileId),isNull(inspirations.memoryExcludedAt),gt(sql`length(trim(${inspirations.text}))`,0));
  const save={id:inspirations.id,text:inspirations.text};
  const newest=fresh(await db.select(save).from(inspirations).where(worded).orderBy(desc(inspirations.createdAt),desc(inspirations.id)).limit(JUST_USED+STARTERS_MAX));
  const earlier=fresh(await db.select(save).from(inspirations).where(and(worded,lte(inspirations.createdAt,new Date(now.getTime()-STARTER_EARLIER_MS))))
    .orderBy(asc(inspirations.createdAt),asc(inspirations.id)).limit(JUST_USED+2));

  const out:ConversationStarter[]=[];
  const line=lines.find(row=>row.text.trim());
  if(line)out.push({kind:'top_of_mind_entry',id:line.id,from:'line',text:line.text,say:line.prompt?.trim()||line.text.trim()});
  const principle=held.find(row=>row.text.trim());
  if(principle)out.push({kind:'principle',id:principle.id,from:'principle',say:phrase(locale,'worldStarterPrinciple',principle.text.trim())});
  const savedNow=newest[0];
  if(savedNow)out.push({kind:'inspiration',id:savedNow.id,from:'newest',text:savedNow.text.trim(),say:phrase(locale,'worldStarterNewest',starterQuote(savedNow.text))});
  const savedThen=earlier.find(row=>row.id!==savedNow?.id);
  if(savedThen)out.push({kind:'inspiration',id:savedThen.id,from:'earlier',text:savedThen.text.trim(),say:phrase(locale,'worldStarterEarlier',starterQuote(savedThen.text))});
  /* Always a few when there is anything to ask about: with no line, no
     principle and nothing old, the next newest saves fill in. */
  for(const row of newest.slice(1)){if(out.length>=3)break;if(out.some(made=>made.id===row.id))continue;
    out.push({kind:'inspiration',id:row.id,from:'newest',text:row.text.trim(),say:phrase(locale,'worldStarterNewest',starterQuote(row.text))});}
  return out.slice(0,STARTERS_MAX);
}

