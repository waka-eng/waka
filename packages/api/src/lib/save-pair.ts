/**
 * ═══ A PAIR TO FIND (founder: "make humans smarter is my ultimate goal";
 * "the most frictionless and beautiful and exciting and gamified experience
 * possible"; 2026-12-28) ═══
 * One of the person's own saves, the earlier one its stored line joins it to,
 * and one other earlier save that is not joined to it. Home asks which of the
 * two it goes with before saying the sentence, so they see the link
 * themselves a beat before they are told.
 *
 * NEVER OVER WHAT WAKA LEAVES ALONE: every card is one a reader judged and said
 * no of (`tender.ts`). One nobody has judged yet is no card either.
 *
 * Read only: nothing is asked of a model and nothing is written. The link is
 * `readSaveLink`'s, judged against both saves as they are now, so an edit, a
 * delete or a save left out of memory means that pair is not offered.
 *
 * ONE A DAY, AND THE SAME ONE ALL DAY: the links that stand are put in an
 * order of their own and the day picks its place in it, so the next day has
 * another. The ones already played come in with the request (`exclude`); the
 * device keeps them, not the server.
 *
 * THE OTHER ONE IS FAIR OR THERE IS NO GAME. It is theirs, readable, from
 * another day, shares no word with the save, and nothing WAKA holds joins the
 * two: no line, no signal, no nearness of meaning. Of those, the one most
 * like the joined save on its face (a picture beside a picture, words of
 * about its length, in its script), so what a card looks like says nothing.
 */
import { wearyAmong } from './weary-words.js';
import { createHash } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';

import { inspirations, saveReactions, signalEvidence } from '../db/index.js';
import { goneQuiet } from './brought-back.js';
import { readReactionAsks } from './chat-openings.js';
import type { getDb } from './db.js';
import { asShown, firstPhotos, nearest, readSaveLink, type CloseSave, type ShownSaveLink } from './save-close.js';
import { readLineWords } from './line-words.js';
import { lineWordsAvailable } from './line-words-flag.js';
import { clearOfTender, loadLiftable, reactionSayable } from './tender.js';
import { lineOverEarlier } from './save-thought.js';
import { letters, overlapSpans } from './shared-words.js';

type Db = ReturnType<typeof getDb>;

const DAY_MS = 86_400_000;
/** A link younger than this was just shown to them, so there is nothing to find. */
export const PAIR_MIN_DAYS = 3;
/** The newest links looked at, and the saves the other one is picked from. */
export const PAIR_LINKS_READ = 30;
export const PAIR_OTHERS_READ = 60;
/** The played ids one request may carry. */
export const PAIR_PLAYED_MAX = 60;
/** What of a card can be read: past this, two lengths look the same. */
const CARD_CHARS = 90;
/** Fewer letters than this says nothing to choose by ("ㅋㅋㅋ", a bare address). */
const CARD_MIN_LETTERS = 6;

export interface PairToFind { own: CloseSave; pair: Pick<ShownSaveLink, 'save' | 'why'>; other: CloseSave; asks: string[] | null }

const order = (seed: string) => createHash('sha256').update(seed).digest('hex');
const byOrder = <Row extends { id: string }>(rows: Row[]) => rows.map(row => ({ row, at: order(row.id) })).sort((a, b) => a.at < b.at ? -1 : 1).map(({ row }) => row);
/** Something to choose by: its picture, or words that say something. */
const tells = (save: CloseSave) => save.photoId !== null || letters(save.words) >= CARD_MIN_LETTERS;
/** How different two cards look, before a word of either is read. */
function unlike(a: CloseSave, b: CloseSave): number {
  if ((a.photoId === null) !== (b.photoId === null)) return 10;
  if (a.photoId !== null) return 0;
  const long = (save: CloseSave) => Math.min(save.words.length, CARD_CHARS) / CARD_CHARS, korean = (save: CloseSave) => /[가-힣]/u.test(save.words);
  return (korean(a) === korean(b) ? 0 : 5) + Math.abs(long(a) - long(b));
}

/** `day`: the person's own date (YYYY-MM-DD), within a day of the server's. */
export async function readPairToFind(db: Db, profileId: string, day: string, exclude: readonly string[]): Promise<PairToFind | null> {
  /* A game is not put in front of somebody who wrote of not going on, that day or the next (`weary-words.ts`). */
  if (await wornLately(db, profileId)) return null;
  const midnight = Date.parse(`${day}T00:00:00Z`);
  /* Held to the date and not the hour, so no save grows old enough during
     the day and moves the pick. One day more than the least, for zones. */
  const before = new Date(midnight - (PAIR_MIN_DAYS + 1) * DAY_MS);
  const rows = await db.select({ id: saveReactions.inspirationId, line: saveReactions.line, connectsTo: saveReactions.connectsTo, moment: saveReactions.moment })
    .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), sql`cardinality(${saveReactions.connectsTo}) > 0`, isNull(saveReactions.closerAt), isNull(inspirations.memoryExcludedAt), clearOfTender(), sql`NOT ${goneQuiet(profileId)}`, reactionSayable(profileId), eq(inspirations.source, 'app'),
      lt(inspirations.createdAt, before), ...(exclude.length ? [notInArray(saveReactions.inspirationId, [...exclude])] : [])))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(PAIR_LINKS_READ);
  if (!rows.length) return null;
  const mine = await writtenByThem(db, profileId, rows.map(row => row.connectsTo[0]!));
  const materials = await loadLiftable(db, profileId, rows.flatMap(row => [row.id, ...(mine.has(row.connectsTo[0]!) ? [row.connectsTo[0]!] : [])]));
  const stand = byOrder(rows.filter(row => {
    const own = materials.get(row.id), earlier = mine.has(row.connectsTo[0]!) ? materials.get(row.connectsTo[0]!) : undefined;
    return own && earlier && lineOverEarlier(own, earlier, row.line);
  }));
  if (!stand.length) return null;
  const today = stand[Math.floor(midnight / DAY_MS) % stand.length]!;
  const link = await readSaveLink(db, profileId, today.id, { ...today, standsOn: lineWordsAvailable() ? readLineWords(today.moment) : null });
  const shown = link ? asShown(materials.get(today.id)!, (await firstPhotos(db, profileId, [today.id])).get(today.id) ?? null) : null;
  if (!link || !shown || !tells(shown) || !tells(link.save)) return null;
  const own = { ...shown, words: link.own.words };
  const other = await fairOther(db, profileId, own, link.save, today.connectsTo);
  return other ? { own, pair: { save: link.save, why: link.why }, other, asks: await readReactionAsks(db, profileId, own.id, link.why) } : null;
}

const WORN_READ = 40;
async function wornLately(db: Db, profileId: string): Promise<boolean> {
  const since = sql`now() - interval '24 hours'`;
  const saved = await db.select({ text: inspirations.text }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), gt(inspirations.createdAt, since))).orderBy(desc(inspirations.createdAt)).limit(WORN_READ);
  return wearyAmong(saved.map(row => row.text)) !== null;
}

/** Which of these the person saved: an agent's keep is never part of it, nor one they said has gone quiet. */
async function writtenByThem(db: Db, profileId: string, ids: string[]): Promise<Set<string>> {
  const rows = await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), eq(inspirations.source, 'app'), isNull(inspirations.memoryExcludedAt), clearOfTender(), sql`NOT ${goneQuiet(profileId)}`));
  return new Set(rows.map(row => row.id));
}

async function fairOther(db: Db, profileId: string, own: CloseSave, joined: CloseSave, cited: readonly string[]): Promise<CloseSave | null> {
  const savedAt = new Date(own.savedAt), apart = (at: Date, from: string) => Math.abs(at.getTime() - Date.parse(from)) >= DAY_MS;
  const rows = (await db.select({ id: inspirations.id, createdAt: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, 'app'), isNull(inspirations.memoryExcludedAt), clearOfTender(), lt(inspirations.createdAt, savedAt),
      notInArray(inspirations.id, [own.id, joined.id, ...cited])))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(PAIR_OTHERS_READ)).filter(row => apart(row.createdAt, own.savedAt) && apart(row.createdAt, joined.savedAt));
  if (!rows.length) return null;
  const ids = rows.map(row => row.id), pair = new Set([own.id, joined.id]);
  const [lines, evidence, near] = await Promise.all([
    db.select({ id: saveReactions.inspirationId, connectsTo: saveReactions.connectsTo }).from(saveReactions)
      .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, [joined.id, ...ids]))),
    db.select({ id: signalEvidence.inspirationId, signalId: signalEvidence.signalId }).from(signalEvidence)
      .where(and(eq(signalEvidence.ownerProfileId, profileId), inArray(signalEvidence.inspirationId, [own.id, ...ids]))),
    nearest(db, profileId, own.id, savedAt),
  ]);
  const signals = new Set(evidence.filter(row => row.id === own.id).map(row => row.signalId));
  const tied = new Set([...near ?? [], ...evidence.filter(row => signals.has(row.signalId)).map(row => row.id),
    ...lines.flatMap(row => row.id === joined.id ? row.connectsTo : row.connectsTo.some(id => pair.has(id)) ? [row.id] : [])]);
  const free = ids.filter(id => !tied.has(id));
  const [materials, photos] = await Promise.all([loadLiftable(db, profileId, free), firstPhotos(db, profileId, free)]);
  const fair = free.flatMap(id => {
    const save = materials.get(id), card = save ? asShown(save, photos.get(id) ?? null) : null;
    return card && tells(card) && !overlapSpans(card.words, own.words).a.length ? [card] : [];
  });
  /* Among equals, one of its own order: not always the newest. */
  return byOrder(fair).sort((a, b) => unlike(a, joined) - unlike(b, joined))[0] ?? null;
}
