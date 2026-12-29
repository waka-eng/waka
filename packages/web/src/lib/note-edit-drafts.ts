import { ApiError } from './api/http';
import { updateInspiration } from './api/inspirations';
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';
import { enqueueWeekSaves, inspirationBody } from './week-outbox';

export interface NoteEditDraft { base: string; text: string; revision: string;
  /** They saved it and it could not go: it is sent by itself (`flushNoteEdits`),
      to this profile's memory. Words nobody saved never are. */
  send?: string }

function key(scope: ProfileStorageScope | null, id: string) {
  return profileStorageKey(scope, `noteEdit:${id}`);
}

export function readNoteEdit(scope: ProfileStorageScope | null, id: string): NoteEditDraft | null {
  const name = key(scope, id);
  if (!name) return null;
  try {
    const row = JSON.parse(localStorage.getItem(name) ?? 'null');
    return row && typeof row.base === 'string' && typeof row.text === 'string' && typeof row.revision === 'string' ? row : null;
  } catch { return null; }
}

/** Synchronous on each edit: pagehide is too late on mobile. Never overwrite
 * another tab's draft, or let an older save acknowledgement clear newer words. */
export function writeNoteEdit(scope: ProfileStorageScope | null, id: string, base: string, text: string, previous: string | null): NoteEditDraft | null {
  const name = key(scope, id);
  if (!name) return null;
  if ((readNoteEdit(scope, id)?.revision ?? null) !== previous) throw new Error('Draft changed in another tab');
  const row = { base, text, revision: crypto.randomUUID() };
  localStorage.setItem(name, JSON.stringify(row));
  return row;
}

export function clearNoteEdit(scope: ProfileStorageScope | null, id: string, revision: string | null): void {
  const name = key(scope, id);
  if (name && readNoteEdit(scope, id)?.revision === revision) localStorage.removeItem(name);
}

const watchers = new Set<() => void>();
export const watchEdits = (told: () => void): (() => void) => { watchers.add(told); return () => { watchers.delete(told); }; };

/** Saved, and it could not go: the shell sends it with everything else that waits. */
export function sendNoteEditLater(scope: ProfileStorageScope | null, id: string, revision: string | null): boolean {
  const name = key(scope, id), row = readNoteEdit(scope, id);
  if (!name || !scope || !row || row.revision !== revision) return false;
  try { localStorage.setItem(name, JSON.stringify({ ...row, send: scope.profileId })); for (const told of watchers) told(); return true; } catch { return false; }
}

/** "Later" and "no answer" are worth sending again; anything else is an answer. */
export const editMayStillGo = (error: unknown): boolean => !(error instanceof ApiError)
  || error.status === 0 || error.status === 401 || error.status === 408 || error.status === 429 || error.status >= 500;

/** The note is not there any more: deleted, here or on another device. */
export const editedNoteGone = (error: unknown): boolean => error instanceof ApiError && (error.status === 404 || error.status === 410);

/**
 * WORDS WRITTEN IN A NOTE DELETED ON ANOTHER DEVICE (2026-12-29) had nowhere
 * to go: every press was refused and the page could not be left. They become a
 * note of their own, by the line every save goes in, under the edit's own id,
 * so two tabs make one note. False where this device cannot hold the line.
 */
export async function saveEditAsNew(owner: ProfileStorageScope | null, id: string): Promise<boolean> {
  const row = readNoteEdit(owner, id);
  if (!owner || !row?.text.trim()) return false;
  try {
    await enqueueWeekSaves(owner, [{ text: row.text, media: [], sent: { requestId: row.revision, input: inspirationBody(row.text, []) } }], null);
    clearNoteEdit(owner, id, row.revision);
    return true;
  } catch { return false; }
}

function waitingEdits(accountId: string): Array<{ name: string; id: string; row: NoteEditDraft }> {
  const mine = `waka.profile:${encodeURIComponent(accountId)}:`, found: Array<{ name: string; id: string; row: NoteEditDraft }> = [];
  try {
    for (const name of Object.keys(localStorage)) {
      const at = name.indexOf(':noteEdit:');
      if (at < 0 || !name.startsWith(mine)) continue;
      const row = JSON.parse(localStorage.getItem(name) ?? 'null') as NoteEditDraft | null;
      if (row?.send && typeof row.text === 'string' && typeof row.base === 'string') found.push({ name, id: name.slice(at + ':noteEdit:'.length), row });
    }
  } catch { /* nothing readable waits */ }
  return found;
}
export const noteEditsWaiting = (accountId: string): number => waitingEdits(accountId).length;

/** Sends each edit that waits, over the words it began from and no others. A
    refusal leaves the words on the device, to be met when the note opens. */
export async function flushNoteEdits(accountId: string, signal: AbortSignal): Promise<void> {
  for (const { name, id, row } of waitingEdits(accountId)) {
    if (signal.aborted) return;
    const still = () => { try { return (JSON.parse(localStorage.getItem(name) ?? 'null') as NoteEditDraft | null)?.revision === row.revision; } catch { return false; } };
    try {
      await updateInspiration(id, { text: row.text.trim(), was: row.base.trim() }, { profile: row.send! });
      if (still()) localStorage.removeItem(name);
    } catch (error) {
      if (editMayStillGo(error)) return;
      if (editedNoteGone(error) && await saveEditAsNew({ accountId, profileId: row.send! }, id)) continue;
      if (still()) try { localStorage.setItem(name, JSON.stringify({ base: row.base, text: row.text, revision: row.revision })); } catch { /* it is tried again */ }
    }
  }
}

/** Two devices changed one note: both are kept in the field, theirs under the
    other's, unless one already holds the other. */
export function bothEdits(mine: string, theirs: string): string {
  const a = mine.trim(), b = theirs.trim();
  return a.includes(b) ? mine : b.includes(a) ? theirs : `${a}\n\n${b}`;
}
