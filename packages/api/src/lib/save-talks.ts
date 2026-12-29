/**
 * WHICH TALK A SAVE CAME FROM (goal `the-week-comes-home`, 2026-12-25). What
 * a student keeps at one talk may be the talk's; what comes back at another
 * is theirs. A line about them can only tell the two apart if it knows where
 * each save was made: the talk whose note it was marked in, else the talk it
 * was placed under, else the talk that was on when it was saved. Of several on
 * at once it is the one of their own tour, bus or team, or none (`moment-clock.ts`). Null is
 * their own time: between talks, on the way home.
 *
 * `placed: false` leaves out what was put in the cohort: tonight's line reads
 * nothing of the cohort's, not even the student's own part of it.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';

import { groupInspirations, groupMoments, inspirationNoteOrigins, notes } from '../db/index.js';
import { whoseMoments } from './cohort-groupings.js';
import type { getDb } from './db.js';
import { momentOn } from './moment-clock.js';

type Db = ReturnType<typeof getDb>;

export async function saveTalks(db: Pick<Db, 'select'>, profileId: string, groupId: string,
  saves: ReadonlyArray<{ id: string; createdAt: Date }>, from: { placed: boolean } = { placed: true }): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (!saves.length) return found;
  const ids = saves.map((save) => save.id);
  const [talks, marked, placed] = await Promise.all([
    db.select({ id: groupMoments.id, title: groupMoments.title, startsAt: groupMoments.startsAt, endsAt: groupMoments.endsAt, removedAt: groupMoments.removedAt, groupingId: groupMoments.groupingId })
      .from(groupMoments).where(eq(groupMoments.groupId, groupId)).orderBy(asc(groupMoments.startsAt)),
    db.select({ id: inspirationNoteOrigins.inspirationId, talk: notes.groupMomentId }).from(inspirationNoteOrigins)
      .innerJoin(notes, and(eq(notes.id, inspirationNoteOrigins.noteId), eq(notes.profileId, inspirationNoteOrigins.profileId)))
      .where(and(eq(inspirationNoteOrigins.profileId, profileId), inArray(inspirationNoteOrigins.inspirationId, ids))),
    !from.placed ? [] : db.select({ id: groupInspirations.inspirationId, talk: groupInspirations.groupMomentId }).from(groupInspirations)
      .where(and(eq(groupInspirations.profileId, profileId), eq(groupInspirations.groupId, groupId), inArray(groupInspirations.inspirationId, ids))),
  ]);
  const mine = talks.some((talk) => talk.groupingId) ? await whoseMoments(db, groupId, profileId) : null;
  const clock = talks.filter((talk) => !talk.removedAt).map((talk) => ({ ...talk, ...(talk.groupingId && mine ? { mine: mine(talk.groupingId) } : {}) }));
  const titles = new Map(talks.map((talk) => [talk.id, talk.title]));
  const chosen = new Map([...placed, ...marked].flatMap((row) => row.talk && titles.has(row.talk) ? [[row.id, row.talk] as const] : []));
  for (const save of saves) {
    const talk = chosen.get(save.id) ?? momentOn(clock, save.createdAt.getTime())?.id;
    if (talk) found.set(save.id, titles.get(talk)!);
  }
  return found;
}

/** At most `limit` saves with every talk heard from: the newest of each talk
    first, then the next of each. A long week is read whole, not its last day.
    Newest first in, newest first out. */
export function acrossTalks<T extends { talk: string | null }>(saves: readonly T[], limit: number): T[] {
  if (saves.length <= limit) return [...saves];
  const places = new Map<string | null, number[]>();
  saves.forEach((save, at) => places.set(save.talk, [...places.get(save.talk) ?? [], at]));
  const taken: number[] = [];
  for (let turn = 0; taken.length < limit; turn += 1) {
    for (const place of places.values()) if (place[turn] !== undefined && taken.length < limit) taken.push(place[turn]!);
  }
  return taken.sort((a, b) => a - b).map((at) => saves[at]!);
}
