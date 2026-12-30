/**
 * WHAT A TEXT COLUMN CAN HOLD (2026-12-30). Postgres holds every character but one:
 * NUL (U+0000), which it refuses only when the row is written, after everything before
 * it was paid for. So it is looked for where words come in. (Half of a surrogate pair
 * is stored as U+FFFD by the driver, and refused by nobody.)
 */
export const holdsNul = (text: string): boolean => text.includes('\0');
/** For words nobody here can be asked to type again: a name a provider sends. */
export const withoutNul = (text: string): string => text.replaceAll('\0', '');
