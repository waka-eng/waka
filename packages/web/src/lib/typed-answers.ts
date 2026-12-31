/**
 * ═══ WHAT THEY WERE SAYING BACK, KEPT WHILE THEY SAY IT (2026-12-28) ═══
 * A phone closes an app whenever it likes, and what was half typed under
 * "Not quite" went with it. It is kept as a chat's unsent words are
 * (`conversation-drafts.ts`): on this device, under this person, with the id of
 * what it answers and never that sentence's words, but for `why:` and `whyFixed:`,
 * whose sentence is nowhere else by then. It goes when it is sent,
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
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { orStalled } from './or-stalled';
import { profileStorageKey, readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

/** `as`: the id these words were sent to somebody under, so that sent again they are there once. */
export type TypedAnswer = { text: string; over?: string; as?: string };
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

/** `about` is what it answers: `principle:<id>`, `line:<id>`, `guess:<lineKey>`;
    and what WAKA said of an inspiration: `save:<id>` on its own page, `pair:<id>` on the page of it and the one it joins.
    Put over what stands: `reword:<lineKey>`, `heard:<inspiration>:<recording>:<lineKey>`, `why:<candidate>`, `whyFixed:<candidate>`, `name:<lineKey>`, `peopleLine:<lineKey>`.
    To somebody: `people:<talk>`, `peopleStart`. */
export function keepTyped(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer | null): void {
  keepRow(scope, about, typed); tell();
}
type Row = TypedAnswer & { unsent?: true; at: number };
/** A row of the last week; anything else is none. */
function rowOf(raw: string | null | undefined): Row | null {
  try {
    const row = JSON.parse(raw || 'null') as { text?: unknown; over?: unknown; at?: unknown; unsent?: unknown; as?: unknown } | null;
    if (row && typeof row.text === 'string' && typeof row.at === 'number' && Date.now() - row.at < WEEK_MS)
      return { text: row.text, at: row.at, ...(typeof row.over === 'string' ? { over: row.over } : {}), ...(typeof row.as === 'string' ? { as: row.as } : {}), ...(row.unsent === true ? { unsent: true as const } : {}) };
  } catch { /* unreadable: nothing to give back */ }
  return null;
}
function keepRow(scope: ProfileStorageScope | null, about: string, typed: TypedAnswer & { unsent?: true } | null): void {
  const words = typed && (typed.text.trim() || typed.over?.trim());
  const name = TYPED_ANSWER_PREFIX + about, key = profileStorageKey(scope, name), older = readProfileText(scope, name);
  if (!key) return;
  /* The week is from when they were typed: seen, sent or told of, the same words are no newer. */
  const was = rowOf(unkept.get(key) ?? older), value = words ? JSON.stringify({ ...typed, at: was && was.text === typed.text && was.over === typed.over ? was.at : Date.now() }) : '';
  unkept.delete(key); writeProfileText(scope, name, value);
  if (readProfileText(scope, name) === value) return;
  /* No room: the place of the older words is given to these. Where that is not enough, these are held here and win over them. */
  writeProfileText(scope, name, ''); writeProfileText(scope, name, value);
  if (readProfileText(scope, name) === value) return;
  writeProfileText(scope, name, older); unkept.set(key, value);
}

export function readTyped(scope: ProfileStorageScope | null, about: string): Omit<Row, 'at'> | null {
  const raw = unkept.get(profileStorageKey(scope, TYPED_ANSWER_PREFIX + about) ?? '') ?? readProfileText(scope, TYPED_ANSWER_PREFIX + about);
  if (!raw) return null;
  const row = rowOf(raw);
  if (!row) { keepRow(scope, about, null); return null; }
  const { at: _at, ...left } = row;
  return left;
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
  if (left?.unsent) { const { unsent: _said, ...words } = left; keepTyped(scope, about, words); }
}
/** These did not go and their page was left: the bar says so. Not where they have written newer ones, put them away or signed out since. */
export function wordsDidNotGo(scope: ProfileStorageScope | null, about: string, sent: string): void {
  const left = readTyped(scope, about);
  if (left && left.text.trim() === sent.trim()) { keepRow(scope, about, { ...left, unsent: true }); tell(); }
}
/** Refused with their field in front of them, and then the page was left (2026-12-31: the refusal came as they pressed back,
    and nobody was told). What is given here is told as the page goes, if the words are still the ones that were sent. `null`: they are on their way again, or there is nothing any more to say them to. */
export function useRefusedHere(scope: ProfileStorageScope | null): (about: string, sent: string | null) => void {
  const refused = useRef(new Map<string, string>()), whose = useRef(scope); whose.current = scope;
  useEffect(() => { const those = refused.current; return () => { those.forEach((sent, about) => wordsDidNotGo(whose.current, about, sent)); those.clear(); }; }, []);
  return useCallback((about, sent) => { if (sent === null) refused.current.delete(about); else refused.current.set(about, sent); }, []);
}
/** Half typed over something of WAKA's as home goes still: they wait, and once those days are over the bar offers them
    (`fieldWaits` in `pages/Home`), whatever stands there by then. */
export function wordsWait(scope: ProfileStorageScope | null): void {
  for (const about of kept(scope)) { const left = /^(line|guess|save|pair|asked|reword):/.test(about) ? readTyped(scope, about) : null; if (left && !left.unsent) wordsDidNotGo(scope, about, left.text); }
}
const kept = (scope: ProfileStorageScope | null): string[] => {
  const start = profileStorageKey(scope, TYPED_ANSWER_PREFIX);
  if (!start) return [];
  try { return [...new Set([...Object.keys(localStorage), ...unkept.keys()])].filter(key => key.startsWith(start)).map(key => key.slice(start.length)).sort(); } catch { return []; }
};
/** Their own words that wait on this device: what they put over a sentence, wrote where nothing stood, or meant for somebody. */
export const typedTexts = (scope: ProfileStorageScope | null, of: (about: string) => boolean = about => /^(line|guess|save|pair|asked|reword|heard|why|whyFixed|principle|people|peopleLine):/.test(about)): string[] =>
  kept(scope).filter(of).flatMap(about => { const left = readTyped(scope, about); return left ? [left.text, ...(about.startsWith('principle:') && left.over ? [left.over] : [])] : []; });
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

/** A week on, words left under something that never came back are let go, when anybody opens home here: theirs, and
    those of somebody whose session ended on this device and who did not come back. */
export function dropOldTyped(): void {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith('waka.profile:') && key.split(':')[3] === 'typedAnswer' && !rowOf(localStorage.getItem(key))) localStorage.removeItem(key); } catch { /* the words stay */ }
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
