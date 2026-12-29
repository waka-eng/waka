/**
 * The moment's note (goal `the-week-comes-home`, E2): `/api/notes`, behind
 * WAKA_COHORTS. A note is its writer's only and never material; a mark is
 * the one bridge, and it makes an ordinary save from the marked lines.
 *
 * EVERY CALL SAYS WHOSE IT IS (`as`, 2026-12-29): what waits goes by itself,
 * and another person may be signed in by then.
 */
import { apiPath, getJson, postJson, pressedAs, putJson } from "./http";

export interface ApiMomentNote {
  id: string;
  momentId: string | null;
  text: string;
  updatedAt: string;
  marks: Array<{ inspirationId: string; lineStart: number; lineEnd: number; markedAt: string }>;
}

export async function readMomentNote(momentId: string, as: string, signal?: AbortSignal): Promise<ApiMomentNote | null> {
  return (await getJson<{ note: ApiMomentNote | null }>(apiPath(`/notes/moment/${encodeURIComponent(momentId)}${pressedAs(as)}`), "Could not read the note", signal)).note;
}

/** One note a talk: writing again replaces its words. `was` is the text they
    were begun from, "" for none; where the server holds another, nothing is
    written, and the refusal (`changed_elsewhere`) carries it as `heldNote`. */
export async function writeMomentNote(momentId: string, words: { text: string; was: string }, as: string, signal?: AbortSignal): Promise<ApiMomentNote> {
  return (await putJson<{ note: ApiMomentNote }>(apiPath(`/notes/moment/${encodeURIComponent(momentId)}${pressedAs(as)}`), words, "Could not keep the note", signal)).note;
}

/** The marked lines become a save; with nothing on them, a save holding only its time.
    Private unless `inCohort`, then under the note's talk (ruling 1). `expected`
    is the words the phone sees on those lines (the server refuses others);
    `clientMarkId` makes a mark sent again from the queue one save. */
export function markNoteLines(noteId: string, mark: { lineStart: number; lineEnd: number; inCohort?: boolean; expected?: string; clientMarkId?: string; /** when it was pressed; a queued mark arrives later */ markedAt?: string }, as: string, signal?: AbortSignal): Promise<{ inspirationId: string; text: string; inCohort: boolean }> {
  return postJson(apiPath(`/notes/${encodeURIComponent(noteId)}/marks${pressedAs(as)}`), { ...mark, inCohort: mark.inCohort ?? false }, "Could not mark it", signal);
}

/** Where one press downloads the note as Markdown. */
export function noteExportPath(noteId: string, as: string): string {
  return apiPath(`/notes/${encodeURIComponent(noteId)}/export${pressedAs(as)}`);
}
