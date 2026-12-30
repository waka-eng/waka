/**
 * A FACE GIVEN, AND NOT ARRIVED WHEN WAKA WAS CLOSED (2026-12-30). A phone closes an app
 * whenever it likes: pressed with no network, the face was shown and then it was gone, and
 * nobody was told. It stays on this device, under this person, until it has arrived, was
 * refused or was said to be lost, and home sends it when it is opened (`felt-here`). One a
 * week old is let go: they would not know what it was about. Signing out clears it
 * (`draft-eviction`).
 */
import { ANSWERED, type Answered } from './line-does';
import { LINE_REACTIONS, type LineReactionKind } from './line-reactions';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

export interface Unsent { id: string; body: string; kind: LineReactionKind | null; to?: Answered; /** When it was pressed. */ at: number; /** Something stood there then, so nothing there now was taken back since. */ stood?: true }
const WEEK_MS = 7 * 86_400_000;

export function unsentFelt(scope: ProfileStorageScope | null): Unsent[] {
  try {
    const rows = JSON.parse(readProfileText(scope, 'feltUnsent') || '[]') as Unsent[];
    return rows.filter(row => typeof row.id === 'string' && typeof row.body === 'string' && (row.kind === null || LINE_REACTIONS.includes(row.kind)) && (row.to === undefined || ANSWERED.includes(row.to))
      && typeof row.at === 'number' && Date.now() - row.at < WEEK_MS);
  } catch { return []; }
}

/** The last press at these words is the one that is kept; null: it needs no sending any more. */
export function keepUnsent(scope: ProfileStorageScope | null, body: string, row: Omit<Unsent, 'body'> | null): void {
  const was = unsentFelt(scope), rest = was.filter(one => one.body !== body);
  if (row || rest.length !== was.length) writeProfileText(scope, 'feltUnsent', row || rest.length ? JSON.stringify([...rest, ...(row ? [{ ...row, body }] : [])]) : '');
}
