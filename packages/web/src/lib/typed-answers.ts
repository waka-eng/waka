/**
 * ═══ WHAT THEY WERE SAYING BACK, KEPT WHILE THEY SAY IT (2026-12-28) ═══
 * A phone closes an app whenever it likes, and what was half typed under
 * "Not quite" went with it. It is kept as a chat's unsent words are
 * (`conversation-drafts.ts`): on this device, under this person, with the id of
 * what it answers and never that sentence's words. It goes when it is sent,
 * when they put it away, on signing out (`draft-eviction.ts`), and after a week.
 */
import { profileStorageKey, readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

export type TypedAnswer = { text: string; over?: string };
export const TYPED_ANSWER_PREFIX = 'typedAnswer:';
const WEEK_MS = 7 * 86_400_000;

/** `about` is what it answers: `principle:<id>`, `line:<id>`, `guess:<id>`. */
export function keepTyped(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer | null): void {
  const words = typed && (typed.text.trim() || typed.over?.trim());
  writeProfileText(scope, TYPED_ANSWER_PREFIX + about, words ? JSON.stringify({ ...typed, at: Date.now() }) : '');
}

export function readTyped(scope: ProfileStorageScope | null, about: string): TypedAnswer | null {
  const raw = readProfileText(scope, TYPED_ANSWER_PREFIX + about);
  if (!raw) return null;
  try {
    const row = JSON.parse(raw) as { text?: unknown; over?: unknown; at?: unknown };
    if (typeof row.text === 'string' && typeof row.at === 'number' && Date.now() - row.at < WEEK_MS)
      return { text: row.text, ...(typeof row.over === 'string' ? { over: row.over } : {}) };
  } catch { /* unreadable: nothing to give back */ }
  keepTyped(scope, about, null);
  return null;
}

/** A week on, words left under something that never came back are let go. */
export function dropOldTyped(scope: ProfileStorageScope | null): void {
  const start = profileStorageKey(scope, TYPED_ANSWER_PREFIX);
  if (!start) return;
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(start)) readTyped(scope, key.slice(start.length)); } catch { /* the words stay */ }
}
