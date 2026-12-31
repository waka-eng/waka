/**
 * A FACE GIVEN, AND NOT ARRIVED WHEN WAKA WAS CLOSED (2026-12-30). A phone closes an app
 * whenever it likes: pressed with no network, the face was shown and then it was gone, and
 * nobody was told. It stays on this device, under this person, until it has arrived, was
 * refused or was said to be lost, and home sends it when it is opened (`felt-here`). One a
 * week old is let go: they would not know what it was about. Signing out clears it
 * (`draft-eviction`). A session that ends by itself does not, as with other half-typed
 * words: it goes when the same person is back, or after a week, whoever opens home then.
 */
import { ANSWERED, type Answered } from './line-does';
import { LINE_REACTIONS, type LineReactionKind } from './line-reactions';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

export interface Unsent { id: string; body: string; kind: LineReactionKind | null; to?: Answered; /** When it was pressed. */ at: number; /** Something stood there then, so nothing there now was taken back since. */ stood?: true;
  /** The press before it was on its way still. It may have arrived after this one was pressed, and is no answer given since. */ over?: LineReactionKind | null }
const WEEK_MS = 7 * 86_400_000;

/** Those of the last week. The rest go from the device too, when home is opened: theirs, and
    those of anybody whose session ended here and who did not come back. */
export function letOldGo(): void {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('waka.profile:') && key.endsWith(':feltUnsent')) {
      const text = window.localStorage.getItem(key), rows = read(text), kept = JSON.stringify(rows);
      if (!rows.length) window.localStorage.removeItem(key); else if (text !== kept) window.localStorage.setItem(key, kept);
    }
  } catch { /* no storage here: nothing was kept either */ }
}

function read(text: string | null): Unsent[] {
  try {
    const rows = JSON.parse(text || '[]') as Unsent[];
    return rows.filter(row => typeof row.id === 'string' && typeof row.body === 'string' && (row.kind === null || LINE_REACTIONS.includes(row.kind)) && (row.to === undefined || ANSWERED.includes(row.to))
      && typeof row.at === 'number' && Date.now() - row.at < WEEK_MS);
  } catch { return []; }
}
export const unsentFelt = (scope: ProfileStorageScope | null): Unsent[] => read(readProfileText(scope, 'feltUnsent'));

/** The last press at these words is the one that is kept; a time: the one pressed then needs no sending any more. A later one, of another tab, stays. */
export function keepUnsent(scope: ProfileStorageScope | null, body: string, row: Omit<Unsent, 'body'> | number): void {
  const was = unsentFelt(scope), done = typeof row === 'number', rest = was.filter(one => one.body !== body || done && one.at !== row);
  if (!done || rest.length !== was.length) writeProfileText(scope, 'feltUnsent', !done || rest.length ? JSON.stringify([...rest, ...(done ? [] : [{ ...row, body }])]) : '');
}
