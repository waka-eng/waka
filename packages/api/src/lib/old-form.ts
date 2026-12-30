/**
 * ═══ A LINE SAID THE OLD WAY IS NOT SHOWN BEHIND THE FIRST ═══
 * (founder, 2026-12-30, of a 또 드는 생각 that hedged and gave a riddle for a reason.)
 *
 * It supposes, permits or hedges. What they disliked first they dislike second. The first
 * line of a reading keeps its place whatever its form: with it gone, home would say nothing.
 *
 * BY ITS WORDS AND NOT BY ITS DATE, so it holds for what is written tomorrow too, and no
 * model is asked. Nothing is deleted: the line is stored, and stands in 그동안 든 생각.
 * One they pinned, kept, rewrote, said yes to or felt something at is theirs, and stays.
 *
 * WHOEVER ELSE SAYS A LINE OF THE LIVE READING ASKS `unshownLiveLines`: the public page,
 * the questions written ahead, what a chat is given to go by, a line held out for others.
 * None of them may say what home does not.
 */
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { hiddenLineIds, type LineForHiding } from './hidden-lines.js';
import { personalEntryReadable } from './personal-output.js';
import { together } from './together.js';
import { lineIsTheirs } from './untrue-lines.js';

type Db = Pick<ReturnType<typeof getDb>, 'select' | 'execute'>;

export const HEDGES = /지도 ?(?:몰라|모르)|것 같|듯해|듯싶|아마|\b(?:maybe|perhaps|probably|might|may|seems?|i (?:think|guess|suppose))\b/iu;

/* "이라면", "된다면", "만약". Not noodles ("컵라면"), and not every "~면": "누르면 열려요" supposes nothing. */
const SUPPOSES_KO = /(?:^|\s)(?:만약|만일)(?=[\s에,])|[가-힣](?:[다]면|(?<!컵|신|봉지|짜장|비빔)라면)(?:은|요)?(?=[\s,.]|$)|(?:[해아어여워려져커]지|게 되|[이가] 되)면(?=[\s,.]|$)/u;
const SUPPOSES_EN = /(?<!\b(?:as|even) )\bif\b|\b(?:suppose|supposing|assuming|imagine)\b|^once\b/iu;

/* "물어봐도 될지도", "해도 좋을지도", "시작해도 돼요". "내 방에서도 될지도" is about a place. */
const PERMITS_KO = /(?:물어봐|물어 봐|[해어아] ?봐)도(?=[\s,.]|$)|(?<!에|게|한테)(?:[해봐가어아여워와써줘둬내꿔려켜쳐져펴서]|[가-힣]아)도 ?(?:될|돼|되(?!는 )|좋을|좋아|좋겠|괜찮(?!았|은 ))/u;
const PERMITS_EN = /\b(?:all right|alright|okay|ok|fine) (?:for you )?to\b|\bworth (?:asking|trying)\b|\byou (?:could|can|might|may|should) (?:just |also |first |always )*(?:ask|try|start|tell|say|write|send|show|invite|call|pick|let|go|bring|offer)\b/iu;

/** More Korean than not. */
export const korean = (text: string) => (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= (text.match(/\p{L}/gu)?.length ?? 0);
const tidy = (line: string) => line.normalize('NFC').replace(/\s+/gu, ' ').trim();
export const supposes = (line: string): boolean => { const text = tidy(line); return (korean(text) ? SUPPOSES_KO : SUPPOSES_EN).test(text); };
export const permits = (line: string): boolean => { const text = tidy(line); return (korean(text) ? PERMITS_KO : PERMITS_EN).test(text); };

/** Of a line that states: whether it is said the old way. */
export const notBehind = (line: string): boolean => !asksOrOffers(line) && (HEDGES.test(tidy(line)) || supposes(line) || permits(line));

/** The ids, of these lines of a reading, that are not shown behind another. One question, asked only when a wording could be one of these. */
export async function notBehindIds(db: Db, profileId: string, rows: readonly LineForHiding[]): Promise<ReadonlySet<string>> {
  const may = rows.filter(row => row.lockedAt === null && row.pinnedAt === null && row.dismissedAt === null && notBehind(row.body));
  if (!may.length) return new Set();
  return new Set((await db.select({ id: topOfMindEntries.id }).from(topOfMindEntries)
    .where(and(inArray(topOfMindEntries.id, may.map(row => row.id)), sql`NOT ${lineIsTheirs(profileId)}`))).map(row => row.id));
}

/** `ids` without the reading's own first line, which keeps its place. `rows`: those that are said, in their order. */
export function butTheFirst(rows: ReadonlyArray<{ id: string; body: string; pinnedAt: Date | null }>, ids: ReadonlySet<string>): ReadonlySet<string> {
  const states = rows.filter(row => !asksOrOffers(row.body)), first = states.find(row => row.pinnedAt) ?? states[0];
  return new Set([...ids].filter(id => id !== first?.id));
}

/** The lines of the live reading that home does not say: hidden everywhere, or said the old way behind the first. */
export async function unshownLiveLines(db: Db, profileId: string, now = new Date()): Promise<Array<{ id: string; body: string; /** Hidden everywhere (`hidden-lines.ts`), not only behind. */ hidden: boolean }>> {
  const rows = await db.select({ id: topOfMindEntries.id, body: topOfMindEntries.body, lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt,
    readable: sql<boolean>`${personalEntryReadable(profileId)}` }).from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt))).orderBy(asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id));
  const [hidden, old] = await together(() => hiddenLineIds(db, profileId, rows, now), () => notBehindIds(db, profileId, rows));
  const behind = butTheFirst(rows.filter(row => row.readable && !hidden.has(row.id)), old);
  return rows.filter(row => hidden.has(row.id) || behind.has(row.id)).map(({ id, body }) => ({ id, body, hidden: hidden.has(id) }));
}
