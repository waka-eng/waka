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
const TYPED_ANSWER_PREFIX = 'typedAnswer:';
const WEEK_MS = 7 * 86_400_000;
/** What this device had no room for, while the page is open. */
const unkept = new Map<string, string>();
/** Signing out takes these with the ones on the device. */
export const forgetUnkept = (): void => unkept.clear();

/** `about` is what it answers: `principle:<id>`, `line:<id>`, `guess:<id>`;
    and what WAKA said of an inspiration: `save:<id>` on its own page, `pair:<id>` on the page of it and the one it joins. */
export function keepTyped(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer | null): void {
  const words = typed && (typed.text.trim() || typed.over?.trim());
  const name = TYPED_ANSWER_PREFIX + about, key = profileStorageKey(scope, name), value = words ? JSON.stringify({ ...typed, at: Date.now() }) : '', older = readProfileText(scope, name);
  if (!key) return;
  unkept.delete(key); writeProfileText(scope, name, value);
  if (readProfileText(scope, name) === value) return;
  /* No room: the place of the older words is given to these. Where that is not enough, these are held here and win over them. */
  writeProfileText(scope, name, ''); writeProfileText(scope, name, value);
  if (readProfileText(scope, name) === value) return;
  writeProfileText(scope, name, older); unkept.set(key, value);
}

export function readTyped(scope: ProfileStorageScope | null, about: string): TypedAnswer | null {
  const raw = unkept.get(profileStorageKey(scope, TYPED_ANSWER_PREFIX + about) ?? '') ?? readProfileText(scope, TYPED_ANSWER_PREFIX + about);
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

/** What is left half typed about what WAKA said of an inspiration, on any of its pages. */
export function typedOfSave(scope: ProfileStorageScope | null): { about: string; of: 'save' | 'pair'; id: string; text: string } | null {
  const start = profileStorageKey(scope, TYPED_ANSWER_PREFIX);
  if (!start) return null;
  try {
    for (const key of Object.keys(localStorage)) {
      const [, of, id] = (key.startsWith(start) && /^(save|pair):(.+)$/.exec(key.slice(start.length))) || [];
      const left = of && id ? readTyped(scope, `${of}:${id}`) : null;
      if (left) return { about: `${of}:${id}`, of: of as 'save' | 'pair', id: id!, text: left.text };
    }
  } catch { /* unreadable: nothing to give back */ }
  return null;
}
