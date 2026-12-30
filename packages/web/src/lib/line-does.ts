import type { LineReactionKind } from './line-reactions';

/** What a sentence does, by name (`line-answers.ts` says what is said back to each). Read by the server too, so it asks for no words. */
export const ANSWERED = ['me', 'idea', 'todo', 'ask', 'memory', 'today', 'any'] as const;
export type Answered = (typeof ANSWERED)[number];
/** What a writer may name. The rest is known from what the thing is. */
export const NAMED = ['me', 'idea', 'todo', 'ask'] as const;
export type Named = (typeof NAMED)[number];
export const isNamed = (value: unknown): value is Named => NAMED.includes(value as Named);
/** What can be answered to each: the five a press may be (`LINE_REACTIONS`), as they are held out. "That is me" is
    never among what answers an idea, so agreeing with a thought cannot be kept as a yes about the person. */
export const HELD_OUT_FOR: Record<Answered, readonly LineReactionKind[]> = { me: ['me', 'think', 'no'], idea: ['moved', 'think', 'no'], todo: ['try', 'think', 'no'],
  ask: [], memory: ['moved', 'no'], today: ['me', 'no'], any: ['moved', 'think', 'no'] };
