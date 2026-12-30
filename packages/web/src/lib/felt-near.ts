/**
 * WHAT A FACE KEEPS NEAR THAT IS NO TOP OF MIND (founder, 2026-12-30: "if something is not a
 * top of mind, still label this as like what type of thing it is and still let them react
 * to it with the emojis"). The page's half of `packages/api/src/lib/felt-near.ts`: what the
 * server says stands near, and every face given outside a reading, by its words.
 *
 * What stands here stands until they press on, as the lines of a reading do (`held-lead`;
 * founder, 2026-12-30): a press never moves what it was pressed on.
 */
import { useMemo } from 'react';

import type { CloseSave } from './api/inspirations';
import { feltSave, placeFor, type LineReaction, type LineReactionKind } from './line-reactions';
import { useVisitRef, type HomeVisit } from './home-visit';
import type { MessageKey } from './locales';
import { openingDay } from './opening-day';

/** What was said: a line of a reading, a pattern or a guess (`line`), or one of the other kinds. */
export type FeltOf = 'line' | 'pattern' | 'thought' | 'save' | 'principle' | 'asked' | 'night';
export interface Feelable { id: string; body: string; reaction?: LineReaction | null; of?: FeltOf; /** Its writer's own word for what the sentence does (`line-answers`); absent on one from before. */ does?: string | null }
export interface ApiNear { near: 'thought' | 'save' | 'asked' | 'night'; id: string; text: string; reaction: LineReaction; saves: CloseSave[]; from?: string;
  /** Of a thought about one save: its writer's word for what it does, and what they might ask next. */ does?: string | null; asks?: string[] }
export interface ApiFelt { told: Array<{ text: string; reaction: LineReaction }>; near: ApiNear[] }

/** WAKA says after a press only what is so of that kind; every other pairing is what `saidAs` says. */
const SAYS: Partial<Record<FeltOf, Partial<Record<LineReactionKind, MessageKey>>>> = {
  save: { no: 'feelNoSaveSays' },
  principle: { me: 'feelMePrincipleSays', no: 'feelNoPrincipleSays' },
};
export const feltSays = (kind: LineReactionKind, of: FeltOf = 'line'): MessageKey | undefined => SAYS[of]?.[kind];

/** What is said of a memo that was brought up is itself; of anything else, its words. */
export const feltKept = (thought: { id: string; line: string | null; does?: string; save?: { id: string } }): Feelable | null =>
  thought.line ? { id: thought.id, body: thought.line, of: 'thought', does: thought.does } : thought.save ? { id: thought.save.id, body: feltSave(thought.save.id), of: 'save' } : null;

const NOTHING: ApiFelt = { told: [], near: [] };
/** As it stood when they last pressed on, or saved. `at`: the dot they pressed, which stands whatever else goes. */
export function useHeldFelt(felt: ApiFelt | null | undefined, scope: string | null, state: { presses: number; saves: number; at: string; visit?: HomeVisit }): ApiFelt {
  const { presses, saves, at } = state, held = useVisitRef<{ scope: string | null; presses: number; saves: number; felt: ApiFelt | null }>(state.visit, 'near', () => ({ scope: null, presses, saves, felt: null })), was = held.current;
  if (was.scope !== scope || was.saves !== saves || !was.felt) held.current = { scope, presses, saves, felt: felt ?? null };
  else if (was.presses !== presses) {
    const now = felt ?? NOTHING, stays = was.felt.near.find(row => at === `near:${row.near}:${row.id}` && !now.near.some(one => one.near === row.near && one.id === row.id));
    held.current = { scope, presses, saves, felt: stays ? { ...now, near: [stays, ...now.near] } : now };
  }
  return held.current.felt ?? NOTHING;
}

/** Their principles as a face orders them: the ones kept near or due back, then the rest, without any they are still thinking over. */
export function usePrinciplesAsFelt<Row extends { statement: string }>(rows: readonly Row[], told: ApiFelt['told']): { near: Row[]; rest: Row[] } {
  return useMemo(() => {
    const day = openingDay(), place = (row: Row) => placeFor(told.find(one => one.text === row.statement)?.reaction, day);
    return { near: rows.filter(row => ['stays', 'back'].includes(place(row) ?? '')), rest: rows.filter(row => place(row) === null) };
  }, [rows, told]);
}
