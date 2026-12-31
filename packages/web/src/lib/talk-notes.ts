/**
 * A TALK'S NOTE IS KEPT ON THE PHONE AND SENT FROM ANY PAGE (2026-12-29).
 *
 * The note's page sent it, in the order things were pressed: with no signal a
 * saved line waited with its own copy of the whole note, and went after the
 * newest words, over them. Now there is one text, the one on the phone, and
 * only that is ever sent. A saved line waits as its own words; when it goes it
 * is found again in the text the server holds. A line changed since is saved
 * as the words it was saved for, by the way every other save waits
 * (`week-outbox`), under the same id.
 *
 * ONE SENDER FOR EACH TALK, tabs too, each request answered before the next.
 * EVERY TEXT GOES WITH THE ONE IT WAS BEGUN FROM. Where the server holds
 * another, from any device, it writes nothing and answers with what it holds:
 * lines another device wrote are put with these, and it goes again. Nothing is
 * written over, however close together two devices send.
 */
import { ApiError } from "./api/http";
import { markNoteLines, readMomentNote, writeMomentNote, type ApiMomentNote } from "./api/notes";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";
import { enqueueWeekSaves, inspirationBody } from "./week-outbox";

/** As long as the server takes (`moment-notes.ts`). */
export const NOTE_MAX_CHARS = 50_000;
const NOTE = "weekNote:", MARKS = "weekNoteMarks:";

export interface TalkText {
  text: string; unsent: boolean;
  /** What the server held when these words were begun; unknown when they were typed before it could be read. */ base?: string;
  /** Last sent, answered or not: if the server holds this, it holds ours. */ sent?: string;
  /** What the page that wrote this had before it: another tab whose words are
      not in it knows they were not seen, rather than taken out. */ over?: string;
  /** It could not go yet. */ tried?: true;
  /** It never will as it is: too long, or the talk is not theirs any more. */ refused?: true;
}
export interface TalkMark {
  clientMarkId: string; lineStart: number; lineEnd: number; expected: string; inCohort: boolean;
  /** when it was pressed, not when the network let it go */ at?: string;
  /** Whose talk it is, for a line saved on its own. */ groupId?: string;
}

/* What a full device would not keep is held while the app stands: the
   older copy on the device must not be sent in its place. */
const unkept = new Map<string, unknown>();
function readRow<T>(scope: ProfileStorageScope, name: string): T | null {
  const key = profileStorageKey(scope, name);
  if (!key) return null;
  if (unkept.has(key)) return unkept.get(key) as T;
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
function writeRow(scope: ProfileStorageScope, name: string, row: unknown): void {
  const key = profileStorageKey(scope, name);
  if (!key) return;
  try { if (row === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(row)); unkept.delete(key); }
  catch { unkept.set(key, row); }
}
export const talkText = (scope: ProfileStorageScope, momentId: string): TalkText | null => {
  const row = readRow<TalkText>(scope, NOTE + momentId);
  return typeof row?.text === "string" ? row : null;
};
export const talkMarks = (scope: ProfileStorageScope, momentId: string): TalkMark[] => {
  const rows = readRow<TalkMark[]>(scope, MARKS + momentId);
  return Array.isArray(rows) ? rows : [];
};
/** Not on the device: it goes only while the app stays open. */
export const talkUnkept = (scope: ProfileStorageScope, momentId: string): boolean => [NOTE, MARKS].some((name) => unkept.has(profileStorageKey(scope, name + momentId) ?? ""));

export type TalkNews = { scope: ProfileStorageScope; momentId: string } & (
  | { kind: "note"; note: ApiMomentNote }
  /** Another device's lines were put with these: before what was typed blind, else after it. */
  | { kind: "joined"; before: string; after: string }
  | { kind: "line"; mark: TalkMark; saved: { inspirationId: string; lineStart: number; lineEnd: number } | null }
  | { kind: "line-refused" }
  /** Nothing of it is being sent now. */ | { kind: "rests" });
const watching = new Set<(news: TalkNews) => void>();
export function watchTalkNotes(heard: (news: TalkNews) => void): () => void { watching.add(heard); return () => { watching.delete(heard); }; }
const tell = (news: TalkNews) => { for (const heard of [...watching]) heard(news); };

/** The account is gone: so is every word of it. */
export function forgetTalks(scope: ProfileStorageScope): void {
  held.clear(); away.add(scope.profileId);
  for (const name of [NOTE, MARKS]) {
    const start = profileStorageKey(scope, name);
    if (start) for (const key of [...Object.keys(localStorage), ...unkept.keys()]) if (key.startsWith(start)) { unkept.delete(key); localStorage.removeItem(key); }
  }
}

/** Another tab wrote this note down (`wrote`, its row). Where it had not seen
    the last words here, they are written back under its own; what it had and
    left out was taken out there. */
export function heardFromTab(scope: ProfileStorageScope, momentId: string, here: string, wrote: string | null): { text: string; back: boolean } | null {
  let row: TalkText | null = null;
  try { row = JSON.parse(wrote ?? "null") as TalkText | null; } catch { /* nothing readable was written */ }
  if (typeof row?.text !== "string") return null;
  const over = row.text === here ? "" : elsewhere(here, { text: row.text, base: row.over });
  if (!over) return { text: row.text, back: false };
  const text = `${row.text}\n${over}`;
  keepTalkText(scope, momentId, text, row.text);
  return { text, back: true };
}
/** Every letter: on the device before anything is sent. `from`: what this page
    had on it until now. Where the device holds more than that (another tab
    typed, or the server was read, while a syllable was being composed here),
    those lines are kept too, and returned for the page to show. */
export function keepTalkText(scope: ProfileStorageScope, momentId: string, typed: string, from?: string): string {
  const was = talkText(scope, momentId), more = was && from !== undefined && was.text !== from ? elsewhere(was.text, { text: typed, base: from }) : "";
  const text = more ? `${typed}\n${more}` : typed;
  /* Begun from what the server is known to hold; typed before it was read, from nothing known. */
  const base = was?.unsent ? was.base : was?.text;
  writeRow(scope, NOTE + momentId, { text, unsent: true, ...(from !== undefined ? { over: from } : {}), ...(base !== undefined ? { base } : {}), ...(was?.sent !== undefined ? { sent: was.sent } : {}), ...(was?.tried ? { tried: true } : {}) } satisfies TalkText);
  return more;
}
export function keepTalkMark(scope: ProfileStorageScope, momentId: string, mark: TalkMark): void {
  if (!talkText(scope, momentId)) keepTalkText(scope, momentId, "");
  writeRow(scope, MARKS + momentId, [...talkMarks(scope, momentId), mark]);
}

const keyOf = (scope: ProfileStorageScope, momentId: string) => profileStorageKey(scope, NOTE + momentId) ?? "";
/** What the server is known to hold: for a moment, as another device may be
    writing too, and forgotten at anything that did not go through. */
const held = new Map<string, { note: ApiMomentNote; at: number }>(), KNOWN_MS = 10_000;
const holds = (key: string, note: ApiMomentNote) => { held.set(key, { note, at: Date.now() }); };

const waits = (scope: ProfileStorageScope, momentId: string) => {
  const row = talkText(scope, momentId);
  return !row?.refused && (Boolean(row?.unsent) || talkMarks(scope, momentId).length > 0);
};
function talks(scope: ProfileStorageScope): string[] {
  const names = new Set<string>();
  try {
    for (const key of [...Object.keys(localStorage), ...unkept.keys()]) for (const name of [NOTE, MARKS]) {
      const start = profileStorageKey(scope, name);
      if (start && key.startsWith(start)) names.add(key.slice(start.length));
    }
  } catch { /* nothing readable waits */ }
  return [...names].filter((momentId) => waits(scope, momentId));
}
export const talkNotesWaiting = (scope: ProfileStorageScope): boolean => talks(scope).length > 0;

/* One thing at a time for each talk, in every tab. */
function inTurn<T>(scope: ProfileStorageScope, momentId: string, work: (key: string) => Promise<T>): Promise<T> {
  const key = keyOf(scope, momentId), locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  const run = (turn.get(key) ?? Promise.resolve()).catch(() => undefined).then(async () => (locks ? await locks.request(`waka-talk:${key}`, () => work(key)) as T : work(key)));
  turn.set(key, run);
  void run.catch(() => undefined).finally(() => { if (turn.get(key) === run) turn.delete(key); tell({ scope, momentId, kind: "rests" }); });
  return run;
}
const turn = new Map<string, Promise<unknown>>();
/** Asked for and not begun: one more ask is the same one. */
const next = new Map<string, Promise<void>>();

/** Send what waits of this talk. */
export function sendTalk(scope: ProfileStorageScope, momentId: string): Promise<void> {
  const key = keyOf(scope, momentId), asked = next.get(key);
  if (asked) return asked;
  const run = inTurn(scope, momentId, async () => {
    next.delete(key);
    if (waits(scope, momentId) && !someoneElse(scope)) await sendOne(scope, momentId, key);
  });
  next.set(key, run);
  return run;
}
/** The page of this talk opened: what the server holds is read, and what was waiting or typed meanwhile is sent. */
export function openTalk(scope: ProfileStorageScope, momentId: string): Promise<ApiMomentNote | null> {
  away.delete(scope.profileId);
  return inTurn(scope, momentId, async (key) => {
    const stopped = talkText(scope, momentId);
    if (stopped?.refused) { const { refused: _, ...again } = stopped; writeRow(scope, NOTE + momentId, again); }
    const note = await readMomentNote(momentId, scope.profileId).catch((error: unknown) => {
      const row = talkText(scope, momentId);
      if (row && waits(scope, momentId)) writeRow(scope, NOTE + momentId, { ...row, tried: true });
      throw error;
    });
    const row = talkText(scope, momentId);
    if (note && !row?.unsent) { holds(key, note); writeRow(scope, NOTE + momentId, { text: note.text, unsent: false }); }
    if (waits(scope, momentId) && !someoneElse(scope)) await sendOne(scope, momentId, key, note);
    return note;
  });
}
export async function flushTalkNotes(scope: ProfileStorageScope, signal?: AbortSignal): Promise<void> {
  for (const momentId of talks(scope)) if (!signal?.aborted) await sendTalk(scope, momentId);
}

/* The cookie is the whole browser's: another tab may have signed somebody
   else in, and this would be written into their note of the same talk. */
function someoneElse(scope: ProfileStorageScope): boolean {
  try {
    const now = (JSON.parse(localStorage.getItem("waka.auth.viewer") ?? "null") as { profile?: { id?: string } } | null)?.profile?.id;
    return Boolean(now) && now !== scope.profileId;
  } catch { return false; }
}

/* Another person's session is not a refusal, nor is another device that is quicker: it waits. */
const refused = (error: unknown) => error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)
  && error.code !== "another_account" && error.code !== "changed_elsewhere";
/** What the server holds instead, when it did not take a text begun from another. */
function heldInstead(error: unknown): ApiMomentNote | null {
  const note = error instanceof ApiError && error.code === "changed_elsewhere" ? error.heldNote as ApiMomentNote | undefined : undefined;
  return typeof note?.text === "string" ? note : null;
}

const tally = (text: string) => { const lines = new Map<string, number>(); for (const line of text.split("\n")) lines.set(line, (lines.get(line) ?? 0) + 1); return lines; };
/** Lines there that are neither here nor in what these words were begun from; one written twice there is there twice. */
function elsewhere(there: string, row: Pick<TalkText, "text" | "base">): string {
  const here = tally(row.text), begun = tally(row.base ?? ""), met = new Map<string, number>();
  return there.split("\n").filter((line) => {
    const nth = (met.get(line) ?? 0) + 1; met.set(line, nth);
    return line.trim() && nth > Math.max(here.get(line) ?? 0, begun.get(line) ?? 0);
  }).join("\n");
}
/** What the server holds, put with what is here; these words are begun from it now. */
function join(scope: ProfileStorageScope, momentId: string, there: ApiMomentNote): void {
  const row = talkText(scope, momentId);
  if (!row?.unsent) return;
  if ([row.text, row.base, row.sent].includes(there.text)) { writeRow(scope, NOTE + momentId, { ...row, base: there.text }); return; }
  const more = elsewhere(there.text, row), blind = row.base === undefined && row.sent === undefined;
  const before = more && blind ? `${more}\n` : "", after = more && !blind ? `\n${more}` : "";
  writeRow(scope, NOTE + momentId, { ...row, text: before + row.text + after, base: there.text });
  if (more) tell({ scope, momentId, kind: "joined", before, after });
}
/** How often in one go, while another device keeps being quicker. */
const JOINS = 6;
/** Where a saved line's words stand now: where they were, else the nearest place that has them. */
export function linesOf(text: string, mark: Pick<TalkMark, "lineStart" | "lineEnd" | "expected">): { lineStart: number; lineEnd: number } | null {
  const lines = text.split("\n"), words = mark.expected.split("\n"), long = mark.lineEnd - mark.lineStart;
  const reads = (from: number, to: number) => lines.slice(from, to + 1).join("\n").trim();
  if (reads(mark.lineStart, mark.lineEnd) === mark.expected) return { lineStart: mark.lineStart, lineEnd: mark.lineEnd };
  /* The moment alone: a line with nothing on it, which there always is past the end. */
  if (!mark.expected) return { lineStart: lines.length, lineEnd: lines.length };
  const found = lines.flatMap((_, from) => (reads(from, from + words.length - 1) === mark.expected ? [from] : []))
    .sort((a, b) => Math.abs(a - mark.lineStart) - Math.abs(b - mark.lineStart))[0];
  return found === undefined ? null : { lineStart: found, lineEnd: found + Math.min(long, words.length - 1) };
}

async function sendOne(scope: ProfileStorageScope, momentId: string, key: string, read?: ApiMomentNote | null): Promise<void> {
  const later = () => { held.delete(key); const row = talkText(scope, momentId); if (row) writeRow(scope, NOTE + momentId, { ...row, tried: true }); };
  const never = () => { const row = talkText(scope, momentId); if (row) writeRow(scope, NOTE + momentId, { ...row, refused: true }); };
  try {
    /* Another tab may have sent since: what is known here is used only while the device agrees. */
    const before = talkText(scope, momentId), known = held.get(key);
    let there = known && Date.now() - known.at < KNOWN_MS && known.note.text === (before?.unsent ? before.base : before?.text) ? known.note : null;
    if (!there) {
      there = read !== undefined ? read : await readMomentNote(momentId, scope.profileId);
      if (there) join(scope, momentId, there);
    }
    let text = "";
    for (let joins = 0; ; joins += 1) {
      const row = talkText(scope, momentId);
      text = row?.text ?? there?.text ?? "";
      if (text.length > NOTE_MAX_CHARS) { never(); return; }
      if (there && !(row?.unsent && there.text !== text)) break;
      if (row) writeRow(scope, NOTE + momentId, { ...row, sent: text });
      try {
        there = await writeMomentNote(momentId, { text, was: there?.text ?? "" }, scope.profileId);
        tell({ scope, momentId, kind: "note", note: there });
        break;
      } catch (error) {
        const instead = heldInstead(error);
        if (!instead || joins >= JOINS) throw error;
        there = instead;
        join(scope, momentId, instead);
      }
    }
    holds(key, there);
    /* What was typed meanwhile was begun from this. */
    const now = talkText(scope, momentId);
    writeRow(scope, NOTE + momentId, now && now.text !== text ? { text: now.text, unsent: true, base: text } : { text, unsent: false });
    for (const mark of talkMarks(scope, momentId)) {
      const found = linesOf(there.text, mark);
      /* Saved from words typed while this was on its way: it goes after them. */
      if (!found && talkText(scope, momentId)?.unsent) continue;
      const lines = found ?? { lineStart: mark.lineStart, lineEnd: mark.lineEnd };
      let saved: { inspirationId: string } | null = null;
      try {
        /* Asked even when its words are not there any more: it may have arrived before, and the server knows it by its id. */
        saved = await markNoteLines(there.id, { ...lines, inCohort: mark.inCohort, expected: mark.expected, clientMarkId: mark.clientMarkId, ...(mark.at ? { markedAt: mark.at } : {}) }, scope.profileId);
      } catch (error) {
        if (!refused(error)) throw error;
        const changed = (error as ApiError).status === 409 && mark.expected !== "";
        if (changed) await enqueueWeekSaves(scope, [{ text: mark.expected, media: [], sent: { requestId: mark.clientMarkId, input: inspirationBody(mark.expected, []) } }],
          mark.inCohort && mark.groupId ? { groupId: mark.groupId, momentId } : null);
        if (!changed) { drop(); tell({ scope, momentId, kind: "line-refused" }); continue; }
      }
      drop();
      /* Known by its id though its words are gone from the page: what stands on that line now is not saved. */
      tell({ scope, momentId, kind: "line", mark, saved: saved && { inspirationId: saved.inspirationId, ...(found ?? { lineStart: -1, lineEnd: -1 }) } });
      function drop() { writeRow(scope, MARKS + momentId, keepRest(talkMarks(scope, momentId), mark)); }
    }
    if (away.has(scope.profileId)) clearSentTalks(scope);
  } catch (error) { if (refused(error)) { held.delete(key); never(); } else later(); }
}
const keepRest = (rows: TalkMark[], gone: TalkMark) => { const rest = rows.filter((one) => one.clientMarkId !== gone.clientMarkId); return rest.length ? rest : null; };

/** Signed out with something still on its way: once it lands, that goes too. */
const away = new Set<string>();
/** Signing out: what the server has goes from the device; what it has not waits for its writer, as a save does. */
export function clearSentTalks(scope: ProfileStorageScope): void {
  held.clear(); away.add(scope.profileId);
  const start = profileStorageKey(scope, NOTE);
  if (!start) return;
  for (const key of Object.keys(localStorage)) if (key.startsWith(start)) {
    const momentId = key.slice(start.length);
    if (!talkText(scope, momentId)?.unsent && !talkMarks(scope, momentId).length) localStorage.removeItem(key);
  }
}
