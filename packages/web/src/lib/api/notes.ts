/**
 * The moment's note (goal `the-week-comes-home`, E2): `/api/notes`, behind
 * WAKA_COHORTS. A note is its writer's only and never material; a mark is
 * the one bridge, and it makes an ordinary save from the marked lines.
 */
import { apiPath, getJson, postJson, putJson } from "./http";

export interface ApiMomentNote {
  id: string;
  momentId: string | null;
  text: string;
  updatedAt: string;
  marks: Array<{ inspirationId: string; lineStart: number; lineEnd: number; markedAt: string }>;
}

export async function readMomentNote(momentId: string, signal?: AbortSignal): Promise<ApiMomentNote | null> {
  return (await getJson<{ note: ApiMomentNote | null }>(apiPath(`/notes/moment/${encodeURIComponent(momentId)}`), "Could not read the note", signal)).note;
}

/** One note a talk: writing again replaces its words. */
export async function writeMomentNote(momentId: string, text: string, signal?: AbortSignal): Promise<ApiMomentNote> {
  return (await putJson<{ note: ApiMomentNote }>(apiPath(`/notes/moment/${encodeURIComponent(momentId)}`), { text }, "Could not keep the note", signal)).note;
}

/** The marked lines become a save; with nothing on them, a save holding only its time.
    Private unless `inCohort`, then under the note's talk (ruling 1). `expected`
    is the words the phone sees on those lines (the server refuses others);
    `clientMarkId` makes a mark sent again from the queue one save. */
export function markNoteLines(noteId: string, mark: { lineStart: number; lineEnd: number; inCohort?: boolean; expected?: string; clientMarkId?: string; /** when it was pressed; a queued mark arrives later */ markedAt?: string }, signal?: AbortSignal): Promise<{ inspirationId: string; text: string; inCohort: boolean }> {
  return postJson(apiPath(`/notes/${encodeURIComponent(noteId)}/marks`), { ...mark, inCohort: mark.inCohort ?? false }, "Could not mark it", signal);
}

/** Where one press downloads the note as Markdown. */
export function noteExportPath(noteId: string): string {
  return apiPath(`/notes/${encodeURIComponent(noteId)}/export`);
}
