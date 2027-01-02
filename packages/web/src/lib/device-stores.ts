/**
 * EVERY DATABASE THE APP KEEPS IN THE BROWSER, and what becomes of it
 * (2026-12-29). Deleting an account cleared the notepad's drafts of the one
 * profile on the screen, and recordings that waited stayed on the device, an
 * agent's too. `test/device-keys.test.ts` reads the source and fails for a
 * database that is not here.
 *
 *   - `signingOut`: as in `ON_THIS_DEVICE` (`draft-eviction`, which does it).
 *   - `forget`: the account is gone, and so is everything of all its profiles,
 *     waiting or not. Null where an account is never named in it because it is
 *     deleted whole each time the app opens.
 */
import { forgetClipsOf } from './archive-clip-store';
import { forgetDictationClipsOf } from './dictation-clip-store';
import { forgetDraftsOf } from './inspiration-draft-store';
import { dropSharedPictures } from './shared-pictures';

export const DEVICE_STORES: Readonly<Record<string, { signingOut: 'goes' | 'unsent stays' | 'stays'; forget: ((accountId: string) => Promise<void>) | null }>> = {
  'waka-inspiration-drafts': { signingOut: 'unsent stays', forget: forgetDraftsOf },
  /* A recording is only here until the server has it. */
  'waka-archive-clips': { signingOut: 'stays', forget: forgetClipsOf },
  /* Spoken dictation not yet submitted: cleared on sign-out and account delete
     so raw voice PII never survives logout on shared devices (security review, 2027-01-02). */
  'waka-dictation-clips': { signingOut: 'goes', forget: forgetDictationClipsOf },
  /* Names nobody (`shared-pictures`), and holds one for minutes: all of it. */
  'waka-shared-pictures': { signingOut: 'goes', forget: dropSharedPictures },
  /* Retired: `forgetLegacyHeldStores`. */
  'waka-held-answers': { signingOut: 'goes', forget: null }, 'waka-held-answers-v2': { signingOut: 'goes', forget: null },
};

/** Each on its own: one that cannot be opened leaves none of the others. */
export async function forgetStoresOf(accountId: string): Promise<void> {
  await Promise.allSettled(Object.values(DEVICE_STORES).map((one) => one.forget?.(accountId)));
}
