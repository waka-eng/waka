/**
 * Lightweight persisted state for the day-one import ask, split out of
 * `day-one-import.ts` so `Home.tsx` does not statically bundle the upload
 * queue, zip reader, or text-sifting logic on initial load.
 */
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

/** Which of the ask's two doors the files came through. */
export type ImportDoor = 'photos' | 'files';

/**
 * "A NEW PERSON": FEWER THAN THIS MANY SAVES. Onboarding keeps up to three
 * answers as saves, so a person fresh from it already has three; the ask is
 * still theirs then, and a couple more saves of their own do not make the
 * pile in their other apps any smaller.
 */
export const FEW_SAVES = 6;

const ASKED = 'import:asked';
export function importAnswered(scope: ProfileStorageScope | null): boolean {
  return readProfileText(scope, ASKED) !== '';
}
export function rememberImportAnswer(scope: ProfileStorageScope | null, answer: ImportDoor | 'not_now'): void {
  writeProfileText(scope, ASKED, answer);
}
