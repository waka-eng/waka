/**
 * WHAT A FACE KEEPS NEAR THAT NO READING HOLDS (founder, 2026-12-30: "if something is not a
 * top of mind, still label this as like what type of thing it is and still let them react
 * to it with the emojis"). The thought after a save, a memo of theirs WAKA brought up, the
 * answer to a question from months ago, last night's line: home says each of them for a day
 * at most, so "I'll keep this one around longer" and "I'll bring it back" were not true of
 * them. Here they are, while a face keeps them or on the day it brings them back.
 *
 * ALWAYS BEHIND THE FIRST LINE, under its own name (`home-lines.ts`): none of these is a top
 * of mind, so none stands first however often they come.
 *
 * SAID ONLY AS IT WOULD BE SAID NEW: still standing on what it was written from, not refused
 * or put right since, and resting on nothing WAKA leaves alone (`tender.ts`). Then the face is
 * kept, and the line is not said.
 *
 * `told` is every other face they gave outside a reading, by its words, so whichever read
 * brings the line, home knows how they felt. Asked only for the person's own home.
 */
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { feltSave, type LineReaction } from '../../../web/src/lib/line-reactions.js';
import { askedBefore, inspirations, saveReactions, tonightLines, topOfMindEntries } from '../db/index.js';
import { askedBeforeAvailable } from './asked-before-flag.js';
import { readReactionAsks } from './chat-openings.js';
import type { getDb } from './db.js';
import { asFelt, keptByReaction, readLineReactions, type GivenReaction } from './felt-thoughts.js';
import { isRefused, type SaidNo } from './said-no.js';
import { asShown, firstPhotos, saysNow, type CloseSave } from './save-close.js';
import { loadLiftable, noneTender, notTender, reactionSayable } from './tender.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

/** The most of one kind that stand near at once, and of all of them, the newest press first. One that waits
    loses none of its days: they are counted only while it is in front of them (`useReactionDay`). */
const NEAR_EACH = 2, NEAR_MOST = 4;
export interface NearLine { near: 'thought' | 'save' | 'asked' | 'night'; id: string; text: string; reaction: LineReaction;
  /** What it rests on, as the page shows it; for a memo that was brought up, the memo itself. */ saves: CloseSave[]; /** When the question was asked, or the evening the line is of. */ from?: string;
  /** Of a thought: its writer's word for what it does and what they might ask next, as on the day it was first said. */ does?: string; asks?: string[] }
export interface FeltElsewhere { told: Array<{ text: string; reaction: LineReaction }>; near: NearLine[] }

/** Null when they gave none outside a reading: then nothing more is asked of the database. */
export async function feltElsewhere(db: Db, profileId: string, felt: ReadonlyMap<string, GivenReaction>, no: readonly SaidNo[]): Promise<FeltElsewhere | null> {
  const told = [...felt].filter(([, row]) => ['thought', 'save', 'principle', 'asked', 'night'].includes(row.of)).map(([text, row]) => ({ text, reaction: asFelt(row) }));
  if (!told.length) return null;
  const kept = (of: NearLine['near']) => keptByReaction(felt, of).slice(0, NEAR_EACH);
  const thoughts = kept('thought'), saves = kept('save'), asked = askedBeforeAvailable() ? kept('asked') : [], nights = kept('night');
  if (!thoughts.length && !saves.length && !asked.length && !nights.length) return { told, near: [] };
  const mine = (ids: string[]) => and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), isNull(inspirations.memoryExcludedAt), notTender());
  const [written, own, answers, evenings] = await together(
    () => thoughts.length ? db.select({ id: saveReactions.inspirationId, line: saveReactions.line, connectsTo: saveReactions.connectsTo, does: saveReactions.does }).from(saveReactions)
      .innerJoin(inspirations, and(eq(inspirations.id, saveReactions.inspirationId), mine(thoughts)))
      .where(and(eq(saveReactions.profileId, profileId), isNull(saveReactions.closerAt), reactionSayable(profileId))) : [],
    () => saves.length ? db.select({ id: inspirations.id }).from(inspirations).where(mine(saves)) : [],
    () => asked.length ? db.select({ id: askedBefore.entryId, sentence: askedBefore.sentence, saveId: askedBefore.inspirationId, at: askedBefore.shownAt, question: topOfMindEntries.body }).from(askedBefore)
      .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, askedBefore.entryId))
      .innerJoin(inspirations, and(eq(inspirations.id, askedBefore.inspirationId), eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), notTender()))
      .where(and(eq(askedBefore.profileId, profileId), inArray(askedBefore.entryId, asked), isNotNull(askedBefore.sentence), isNull(askedBefore.closerAt))) : [],
    () => nights.length ? db.select({ id: tonightLines.id, body: tonightLines.body, saveIds: tonightLines.inspirationIds, evening: tonightLines.evening }).from(tonightLines)
      .where(and(eq(tonightLines.profileId, profileId), inArray(tonightLines.id, nights), isNotNull(tonightLines.body), noneTender(profileId, sql`${tonightLines.inspirationIds}`))) : []);
  const stands: Array<Omit<NearLine, 'reaction' | 'saves'> & { on: string[] }> = [];
  for (const row of written) if (await saysNow(db, profileId, row.id, { line: row.line, connectsTo: row.connectsTo, ask: null, no }) === row.line)
  {
    const asks = await readReactionAsks(db, profileId, row.id, row.line);
    stands.push({ near: 'thought', id: row.id, text: row.line, ...(row.does ? { does: row.does } : {}), ...(asks?.length ? { asks } : {}), on: [row.id, ...row.connectsTo] });
  }
  for (const row of own) stands.push({ near: 'save', id: row.id, text: feltSave(row.id), on: [row.id] });
  for (const row of answers) if (!isRefused(row.sentence!, no) && !isRefused(row.question, no)) stands.push({ near: 'asked', id: row.id, text: row.sentence!, from: row.at.toISOString(), on: [row.saveId!] });
  for (const row of evenings) if (!isRefused(row.body!, no)) stands.push({ near: 'night', id: row.id, text: row.body!, from: row.evening, on: row.saveIds });
  const under = [...new Set(stands.flatMap(row => row.on))];
  const [materials, photos] = under.length ? await together(() => loadLiftable(db, profileId, under), () => firstPhotos(db, profileId, under)) : [null, null];
  const shown = (id: string) => { const row = materials?.get(id), save = row && asShown(row, photos!.get(id) ?? null); return save ? [save] : []; };
  /* The newest press first, whichever kind. A memo with nothing to show is not brought. */
  return { told, near: stands.flatMap(({ on, ...row }) => { const reaction = felt.get(row.text), rests = on.flatMap(shown);
    return reaction && (row.near !== 'save' || rests.length) ? [{ ...row, reaction: asFelt(reaction), saves: rests }] : []; })
    .sort((a, b) => Date.parse(b.reaction.at) - Date.parse(a.reaction.at)).slice(0, NEAR_MOST) };
}
/** The same, for a home that has no reading yet. */
export async function feltBeforeReading(db: Db, profileId: string, saidNo: () => Promise<SaidNo[]>): Promise<FeltElsewhere | null> {
  const felt = await readLineReactions(db, profileId);
  return [...felt.values()].some(row => !['line', 'pattern', 'guess'].includes(row.of)) ? feltElsewhere(db, profileId, felt, await saidNo()) : null;
}
