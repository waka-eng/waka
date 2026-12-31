/**
 * A page that lies over another at the same address (who answers, `HelpHere`), with a step of its own in the
 * history. While it is open a step back is out of it and out of nothing else, and home, which puts an open inspiration
 * down at every step back, asks here first.
 * `stays`: what it lies over can go while it is open (an answer on its way lands, danger is heard). Home then opens the
 * page itself, in that same step of the history: the numbers are not taken from under a finger (2026-12-31).
 */
export const overHere: { open: boolean; stays: ((now: boolean) => void) | null } = { open: false, stays: null };
