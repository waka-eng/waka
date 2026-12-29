import { ApiError } from './api/http';
import { updateInspiration } from './api/inspirations';
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';
import { anotherAccountHere } from './whose-session';
import { enqueueWeekSaves, inspirationBody } from './week-outbox';

export interface NoteEditDraft { base: string; text: string; revision: string;
  /** They saved it and it could not go: it is sent by itself (`flushNoteEdits`),
      to this profile's memory. Words nobody saved never are. */
  send?: string;
  /** They saved it and the server would not take it as it is (changed on
      another device meanwhile, or refused): it waits here for a look, in this
      profile's memory, until it is saved. Home points to it, and signing out
      leaves it where it is (2026-12-29; it was let go of without a word). */
  look?: string }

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
  const before = readNoteEdit(scope, id);
  if ((before?.revision ?? null) !== previous) throw new Error('Draft changed in another tab');
  /* Written on in, what they had saved is still not saved. */
  const look = before?.look ?? before?.send;
  const row = { base, text, revision: crypto.randomUUID(), ...(look ? { look } : {}) };
  localStorage.setItem(name, JSON.stringify(row));
  if (look) tell();
  return row;
}

export function clearNoteEdit(scope: ProfileStorageScope | null, id: string, revision: string | null): void {
  const name = key(scope, id);
  if (name && readNoteEdit(scope, id)?.revision === revision) { localStorage.removeItem(name); tell(); }
}

const watchers = new Set<() => void>();
function tell(): void { for (const told of [...watchers]) told(); }
export const watchEdits = (told: () => void): (() => void) => { watchers.add(told); return () => { watchers.delete(told); }; };

/** Saved, and it could not go: the shell sends it with everything else that waits. */
export function sendNoteEditLater(scope: ProfileStorageScope | null, id: string, revision: string | null): boolean {
  const name = key(scope, id), row = readNoteEdit(scope, id);
  if (!name || !scope || !row || row.revision !== revision) return false;
  const { look: _look, ...rest } = row;
  try { localStorage.setItem(name, JSON.stringify({ ...rest, send: scope.profileId })); tell(); return true; } catch { return false; }
}

/** Saved, and it will not go by itself: it is kept for a look. */
export function editNeedsLook(scope: ProfileStorageScope | null, id: string, revision: string | null): boolean {
  const name = key(scope, id), row = readNoteEdit(scope, id);
  if (!name || !scope || !row || row.revision !== revision) return false;
  const { send: _send, ...rest } = row;
  try { localStorage.setItem(name, JSON.stringify({ ...rest, look: scope.profileId })); tell(); return true; } catch { return false; }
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

function editsOf(accountId: string, which: 'send' | 'look'): Array<{ name: string; id: string; row: NoteEditDraft }> {
  const mine = `waka.profile:${encodeURIComponent(accountId)}:`, found: Array<{ name: string; id: string; row: NoteEditDraft }> = [];
  try {
    for (const name of Object.keys(localStorage)) {
      const at = name.indexOf(':noteEdit:');
      if (at < 0 || !name.startsWith(mine)) continue;
      const row = JSON.parse(localStorage.getItem(name) ?? 'null') as NoteEditDraft | null;
      if (row?.[which] && typeof row.text === 'string' && typeof row.base === 'string') found.push({ name, id: name.slice(at + ':noteEdit:'.length), row });
    }
  } catch { /* nothing readable waits */ }
  return found;
}
export const noteEditsWaiting = (accountId: string): number => editsOf(accountId, 'send').length;
/** One saved edit that needs a look, and whose memory it is in; never how many. */
export function editToLookAt(accountId: string): { profileId: string; id: string } | null {
  const first = editsOf(accountId, 'look')[0];
  return first ? { profileId: first.row.look!, id: first.id } : null;
}

/** Sends each edit that waits, over the words it began from and no others. A
    refusal keeps the words on the device, marked, and home points to them. */
export async function flushNoteEdits(accountId: string, signal: AbortSignal): Promise<void> {
  for (const { name, id, row } of editsOf(accountId, 'send')) {
    if (signal.aborted) return;
    const still = () => { try { return (JSON.parse(localStorage.getItem(name) ?? 'null') as NoteEditDraft | null)?.revision === row.revision; } catch { return false; } };
    try {
      await updateInspiration(id, { text: row.text.trim(), was: row.base.trim() }, { profile: row.send! });
      if (still()) { localStorage.removeItem(name); tell(); }
    } catch (error) {
      if (editMayStillGo(error)) return;
      /* not theirs to see: it waits for its writer */
      if (editedNoteGone(error) && await anotherAccountHere(accountId)) return;
      if (editedNoteGone(error) && await saveEditAsNew({ accountId, profileId: row.send! }, id)) continue;
      if (still()) editNeedsLook({ accountId, profileId: row.send! }, id, row.revision); /* where even that is refused, it is tried again */
    }
  }
}

/** Two devices changed one note: both are kept in the field, theirs under the
    other's, unless one already holds the other. */
export function bothEdits(mine: string, theirs: string): string {
  const a = mine.trim(), b = theirs.trim();
  return a.includes(b) ? mine : b.includes(a) ? theirs : `${a}\n\n${b}`;
}
