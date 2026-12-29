/**
 * HOW WAKA'S BODY ANSWERS WHAT THEY FELT, AT THE PRESS: the one place it is chosen.
 * By feeling, so that a better answer to a yes or a no is put in here and nothing else
 * changes. All of them are moves it has already (`character/flourish`); under reduced
 * motion WAKA plays none and the press answers in light alone.
 */
import type { Flourish } from '../character/flourish';
import type { LineReactionKind } from './line-reactions';

export type Felt = 'yes' | 'no' | 'later';
export const FELT_AS: Record<LineReactionKind, Felt> = { moved: 'yes', me: 'yes', try: 'yes', think: 'later', no: 'no' };

/** The second beat of a heart. */
const BEAT_MS = 300;
/** For a yes: a heart beats twice, someone found out shivers, someone going hops twice. */
const YES: Partial<Record<LineReactionKind, readonly Flourish[]>> = { moved: ['pop', 'pop'], me: ['shiver'], try: ['double'] };

export function bodyAnswers(creature: { flourish: (kind?: Flourish) => void } | null, kind: LineReactionKind): void {
  const felt = FELT_AS[kind];
  const moves: readonly Flourish[] = felt === 'yes' ? YES[kind] ?? ['nod'] : felt === 'no' ? ['wiggle'] : ['curious'];
  moves.forEach((move, at) => { if (at) window.setTimeout(() => creature?.flourish(move), at * BEAT_MS); else creature?.flourish(move); });
}
