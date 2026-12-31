/**
 * ═══ WHAT THEY WERE SAYING BACK, KEPT WHILE THEY SAY IT (2026-12-28) ═══
 * A phone closes an app whenever it likes, and what was half typed under
 * "Not quite" went with it. It is kept as a chat's unsent words are
 * (`conversation-drafts.ts`): on this device, under this person, with the id of
 * what it answers and never that sentence's words. It goes when it is sent,
 * when they put it away, on signing out (`draft-eviction.ts`), and after a week.
 *
 * WORDS OUTLIVE THE PRESS (2026-12-31). Their own words put over WAKA's were let go of
 * as they were sent, so with the page left before the answer a refusal took them, and
 * nobody was told. They go once the server has them (`wordsWent`). Where it has not and
 * the page is gone, they are marked (`wordsDidNotGo`) and the bar says so. Words put
 * over a sentence are kept under THAT sentence (`lineKey`, which cannot be read back):
 * once it says something else, by them on another device or because the send had landed
 * after all, they answer nothing and are not offered.
 */
import { useSyncExternalStore } from 'react';

import { orStalled } from './or-stalled';
import { profileStorageKey, readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

export type TypedAnswer = { text: string; over?: string };
const TYPED_ANSWER_PREFIX = 'typedAnswer:';
const WEEK_MS = 7 * 86_400_000;
/** What this device had no room for, while the page is open. */
const unkept = new Map<string, string>();
/** Signing out takes these with the ones on the device. */
export const forgetUnkept = (): void => unkept.clear();

const watchers = new Set<() => void>();
const tell = (): void => { for (const told of [...watchers]) told(); };

/** The words something is put over, as a short key. */
export function lineKey(words: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const letter of words.trim()) { const code = letter.codePointAt(0)!; a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** `about` is what it answers: `principle:<id>`, `line:<id>`, `guess:<id>`;
    and what WAKA said of an inspiration: `save:<id>` on its own page, `pair:<id>` on the page of it and the one it joins.
    Put over what stands: `reword:<lineKey>`, `heard:<inspiration>:<recording>:<lineKey>`, `name:<lineKey>`, `peopleLine:<lineKey>`.
    To somebody: `people:<talk>`, `peopleStart`. Of a sentence brought in: `harvest:<id>` put right, `harvestWhy:<id>` their own reason. */
export function keepTyped(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer | null): void {
  keepRow(scope, about, typed); tell();
}
function keepRow(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer & { unsent?: true } | null): void {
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

export function readTyped(scope: ProfileStorageScope | null, about: string): TypedAnswer & { unsent?: true } | null {
  const raw = unkept.get(profileStorageKey(scope, TYPED_ANSWER_PREFIX + about) ?? '') ?? readProfileText(scope, TYPED_ANSWER_PREFIX + about);
  if (!raw) return null;
  try {
    const row = JSON.parse(raw) as { text?: unknown; over?: unknown; at?: unknown; unsent?: unknown };
    if (typeof row.text === 'string' && typeof row.at === 'number' && Date.now() - row.at < WEEK_MS)
      return { text: row.text, ...(typeof row.over === 'string' ? { over: row.over } : {}), ...(row.unsent === true ? { unsent: true as const } : {}) };
  } catch { /* unreadable: nothing to give back */ }
  keepRow(scope, about, null);
  return null;
}

/** These words are the server's now. Newer ones about the same thing stay. */
export function wordsWent(scope: ProfileStorageScope | null, about: string, sent: string): void {
  if (readTyped(scope, about)?.text.trim() === sent.trim()) keepTyped(scope, about, null);
}
/** Sent, not answered for, and their page left: first whether they are there after all (or something newer is), then the bar. */
export async function leftUnanswered(scope: ProfileStorageScope | null, about: string, sent: string, there: () => Promise<boolean>): Promise<void> {
  if (await orStalled(there()).catch(() => false)) wordsWent(scope, about, sent); else wordsDidNotGo(scope, about, sent);
}
/** In front of them again: nothing about it is said on the bar. */
export function wordsSeen(scope: ProfileStorageScope | null, about: string): void {
  const left = readTyped(scope, about);
  if (left?.unsent) keepTyped(scope, about, { text: left.text, ...(left.over === undefined ? {} : { over: left.over }) });
}
/** These did not go and their page was left: the bar says so. Not where they have written newer ones, put them away or signed out since. */
export function wordsDidNotGo(scope: ProfileStorageScope | null, about: string, sent: string): void {
  const left = readTyped(scope, about);
  if (left && left.text.trim() === sent.trim()) { keepRow(scope, about, { ...left, unsent: true }); tell(); }
}
const kept = (scope: ProfileStorageScope | null): string[] => {
  const start = profileStorageKey(scope, TYPED_ANSWER_PREFIX);
  if (!start) return [];
  try { return [...new Set([...Object.keys(localStorage), ...unkept.keys()])].filter(key => key.startsWith(start)).map(key => key.slice(start.length)).sort(); } catch { return []; }
};
/** Of these, only `about` can still be answered: what the others were put over is not there any more. */
export function onlyTyped(scope: ProfileStorageScope | null, start: string, about: string): void {
  for (const one of kept(scope)) if (one.startsWith(start) && one !== about) keepTyped(scope, one, null);
}
/** What did not go, by what it is about, on this device under this person. */
export function useUnsentWords(scope: ProfileStorageScope | null): readonly string[] {
  const now = useSyncExternalStore(watchWords, () => kept(scope).filter(about => readTyped(scope, about)?.unsent).join('\n'));
  return now ? now.split('\n') : [];
}
function watchWords(told: () => void): () => void {
  watchers.add(told); window.addEventListener('storage', told);
  return () => { watchers.delete(told); window.removeEventListener('storage', told); };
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
