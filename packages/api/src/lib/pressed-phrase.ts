/**
 * THE WORDS OF A LINE THAT REACHED THEM (goal `broadcast-lists`, "Lines from a
 * talk"). A line of a talk breaks into phrases; one press on a phrase adds the
 * line to their own saves and lights that phrase alone. It is kept with the
 * save (`broadcast_item_saves.pressed_phrase`), moves when they press another,
 * is in their export, is read first when a thought is made of the save, and
 * goes when the save goes or its words are rewritten.
 *
 * TOLD TO NOBODY. It is a fact about the student, not about the line: no
 * organizer, speaker, classmate or total reads it.
 * `routes/pressed-phrase.test.ts` names every file that may touch it.
 */
import { and, eq, isNotNull, sql } from 'drizzle-orm';

import { broadcastItemSaves, inspirations } from '../db/index.js';
import type { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;

/** Words with every run of space as one: what a phrase and its line are compared by. */
export const squeezed = (words: string) => words.replace(/\s+/gu, ' ').trim();
/** Whether a phrase still stands in the words of a save, however they are spaced. */
export const phraseStands = (phrase: string, text: string) => Boolean(squeezed(phrase)) && squeezed(text).includes(squeezed(phrase));

/** The words of this one save that reached them, or null. */
export async function pressedIn(db: Pick<Db, 'select'>, profileId: string, inspirationId: string): Promise<string | null> {
  const [row] = await db.select({ pressed: broadcastItemSaves.pressedPhrase, text: inspirations.text }).from(broadcastItemSaves)
    .innerJoin(inspirations, and(eq(inspirations.profileId, broadcastItemSaves.profileId), eq(inspirations.id, broadcastItemSaves.inspirationId)))
    .where(and(eq(broadcastItemSaves.profileId, profileId), eq(broadcastItemSaves.inspirationId, inspirationId))).limit(1);
  return row?.pressed && phraseStands(row.pressed, row.text) ? row.pressed : null;
}

/** The light moves to another phrase of a line they hold, or goes out (null). False when they hold no save of it, or it does not say that. */
export async function pressPhrase(db: Db, input: { profileId: string; itemId: string; phrase: string | null }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [held] = await tx.select({ text: inspirations.text }).from(broadcastItemSaves)
      .innerJoin(inspirations, and(eq(inspirations.profileId, broadcastItemSaves.profileId), eq(inspirations.id, broadcastItemSaves.inspirationId)))
      .where(and(eq(broadcastItemSaves.profileId, input.profileId), eq(broadcastItemSaves.itemId, input.itemId))).for('update', { of: broadcastItemSaves });
    if (!held || (input.phrase !== null && !phraseStands(input.phrase, held.text))) return false;
    await tx.update(broadcastItemSaves).set({ pressedPhrase: input.phrase && squeezed(input.phrase) })
      .where(and(eq(broadcastItemSaves.profileId, input.profileId), eq(broadcastItemSaves.itemId, input.itemId)));
    return true;
  });
}

/** They rewrote the save: a phrase it no longer says is not kept behind it. */
export async function dropLostPhrase(tx: Pick<Db, 'update'>, input: { profileId: string; inspirationId: string; text: string }): Promise<void> {
  await tx.update(broadcastItemSaves).set({ pressedPhrase: null })
    .where(and(eq(broadcastItemSaves.profileId, input.profileId), eq(broadcastItemSaves.inspirationId, input.inspirationId), isNotNull(broadcastItemSaves.pressedPhrase),
      sql`position(${broadcastItemSaves.pressedPhrase} in ${squeezed(input.text)}::text) = 0`));
}
