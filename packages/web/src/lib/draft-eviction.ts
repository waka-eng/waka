/**
 * WHAT THE NEXT PERSON AT THIS BROWSER MUST NOT BE ABLE TO READ.
 *
 * Draft text is kept on the device so that a closed tab, a crash, or a dead
 * network does not cost the person the sentence they were in the middle of.
 * That is the right trade for a signed-in owner and the wrong one the moment
 * they sign out: a shared laptop, a library machine, a handed-over phone, and
 * the words the previous person had not decided to send are still sitting
 * there — in a half-written save, or in a message to a room, which is the
 * material most likely to be unsent precisely because it was not settled.
 * Nothing about logout used to touch them.
 *
 * NARROW ON PURPOSE, and the line is "did the person decide this leaves?"
 *
 *   - Cleared: the save box's text and the IndexedDB copy beside it (links,
 *     photos, voice recordings); every chat composer this profile left
 *     half-typed; a principle card being composed to share; and three key
 *     namespaces from the retired review surfaces — see the list below for why
 *     those are still swept. Unsent by definition, every one.
 *   - NOT cleared: `pendingSave:` and the `unrecovered…`/`…Recovery:` backups.
 *     Those hold work the person DID submit, kept so that a save interrupted
 *     by a dead network is not silently lost — evicting them on logout would
 *     turn a privacy fix into a data-loss bug, and would do it in exactly the
 *     case (flaky network, person gives up and signs out) the backups exist
 *     for. Every prefix below ends in `:` for this reason and no other:
 *     `reviewSelection:` must not also match `reviewSelectionRecovery:`.
 *   - NOT cleared, for the same reason: `weekOutbox` and its `queued` draft
 *     rows (`week-outbox`): saves already pressed, waiting for a network.
 *   - A TALK'S NOTE goes once it is sent (2026-12-29); unsent, it waits as
 *     those do.
 *   - NOT cleared: anything a returning owner expects to find — their
 *     language, whether the last keep was public, where they had scrolled to.
 *     Those are settings and positions, not words withheld from anyone.
 *
 * WHY THE PREFIXES ARE LISTED HERE rather than each store exporting its own
 * sweep: logout does not know the ids. The keys are per inspiration, per
 * review, per principle, and the ids live in the keys — which is what makes a
 * prefix sweep the right instrument rather than a list we would have to keep
 * somewhere and keep correct. Listing them in one place also means the
 * cleared/kept decision above can be checked by reading one array.
 *
 * Keys are already scoped per account and per profile, so this clears one
 * person's drafts and leaves another profile signed into the same browser
 * alone.
 *
 * ── WHAT LOGOUT WAITS FOR, AND WHAT IT REFUSES TO WAIT FOR ─────────────────
 *
 * `localStorage` is synchronous, so every key above is gone before this
 * function returns its promise — before the first `await`, deliberately, so a
 * caller that forgets to await still gets the whole localStorage sweep. That
 * matters because the tab may be closed a millisecond later.
 *
 * The save box's IndexedDB copy cannot work that way: it is a transaction, it
 * can fail, and it can hang. So logout DOES await it, and awaits it under a
 * deadline. Both halves of that are chosen:
 *
 *   - Awaiting, because this is the store holding photographs and voice
 *     recordings, and "best effort, started, unobserved" is not a claim worth
 *     making about those. The wait is invisible on web — `applyViewer(null)`
 *     has already run, so the person is looking at the signed-out screen while
 *     this finishes.
 *   - Under a deadline, because `logout()` is awaited by the UI, and an
 *     IndexedDB open that never answers (another tab holding an older version
 *     open is the documented way this happens) would otherwise leave a person
 *     watching a control that never completes. Being unable to tidy up is not
 *     a reason to keep somebody signed in, and it is not a reason to leave
 *     them in a surface with no exit either.
 *
 * The eviction is NOT cancelled when the deadline passes; it is only stopped
 * being waited on. If it lands a second later it still lands.
 *
 * A failure is swallowed rather than surfaced, which is the same rule the
 * localStorage sweeps follow: logout itself can never fail for this.
 */
import { forgetUnkept } from './typed-answers';
import { clearAllConversationDrafts } from './conversation-drafts';
import { clearDraftLineageRecords } from './draft-lineage';
import { discardHeldAnswers } from './onboarding-answers';
import { clearInspirationDrafts } from './inspiration-draft-store';
import { forgetSearches } from './list-view-state';
import { dropSharedPictures } from './shared-pictures';
import { renewShares } from './shares-waiting';
import { forgetAllBytes } from './staged-bytes';
import { clearSentTalks } from './talk-notes';
import { profileStorageKey, writeProfileText, type ProfileStorageScope } from './profile-storage';
import { leftUnread } from './unread-save';

/**
 * Long enough that a working store always finishes inside it (these are a
 * handful of rows, keyed and indexed), short enough that a wedged one is not
 * mistaken by the person for the product being stuck.
 */
const INDEXED_DB_EVICTION_DEADLINE_MS = 2_000;

/**
 * EVERY KIND OF THING THE APP KEEPS UNDER A PERSON'S NAME, and what signing out
 * does with it (2026-12-29). A talk's note was a new kind and nobody had said,
 * so it stayed. `test/device-keys.test.ts` reads the source and fails for a
 * kind that is not here. A name ending in `:` is every key that begins so.
 *
 *   - `goes`: unsent words, a copy of what the server has, or a trace.
 *   - `unsent stays`: sent, it goes; pressed and not gone yet, it waits for its
 *     writer. Its own store says which is which.
 *   - `stays`: submitted and waiting, a backup, or a mark with no words in it.
 *
 * Deleting the account takes all of it (`forgetDevice`).
 *
 * A RETIRED SURFACE'S KEY IS STILL SWEPT. The reflection flow and the review
 * surfaces went on 2026-10-10; browsers that used them still hold sentences
 * their authors never submitted. This is about what a device HAS, not about
 * what the current build can write.
 */
export const ON_THIS_DEVICE: Readonly<Record<string, 'goes' | 'unsent stays' | 'stays'>> = {
  draft: 'goes', activeInspirationDraft: 'goes', inspirationDraft: 'goes', draftPageSettled: 'stays',
  'conversation:': 'unsent stays', 'draftLineage:': 'goes', 'listSearch:': 'goes', 'conversationScroll:': 'stays', chatOpener: 'goes',
  /* A face not arrived yet, with the line it was given to (`felt-unsent`). */
  feltUnsent: 'goes',
  'typedAnswer:': 'goes', 'principleArtifact:': 'goes', 'principleArtifactRecovery:': 'stays',
  'noteEdit:': 'unsent stays', 'weekNote:': 'unsent stays', 'weekNoteMarks:': 'unsent stays',
  /* Broadcast composer & multi-program send drafts: scoped per account, cleared on sign-out. */
  'broadcastDraft:': 'goes',
  /* The cohort's name for them and its talks: read again when they are back. */
  weekSeat: 'goes', weekSeats: 'goes',
  /* The lines they picked for their film, and the one they wrote; and which program's evening was answered. */
  filmPicks: 'goes', 'filmAnswered:': 'stays',
  /* The lines they put on their card, and that somebody else holds it; which way they want it to read. */
  cardLines: 'goes', cardHeld: 'goes', cardUpright: 'stays',
  /* That they were asked their team, tour or bus, and passed. */
  'groupingsAsked:': 'stays',
  /* Shared into WAKA and not saved yet: words nobody submitted (`shares-waiting`). */
  sharedIn: 'goes',
  /* That home may ask (`still-days`): asked anew by whoever signs in. */
  'still:no': 'goes',
  /* Which save is still being read, for a minute (`unread-save`): its id and a time. */
  'save:unread': 'goes',
  /* When WAKA was last pressed for its lines, for twelve hours (`calm-passed`): a time, and nothing of what for. */
  'lines:pressed': 'goes',
  /* Saved already: only its place on a talk's page is still asked for (`talk-owed`). */
  talksOwed: 'goes',
  /* What they answered about AI and the server does not have yet (`ai-yes`): it removes itself once the server has it. */
  aiAnswer: 'unsent stays',
  weekOutbox: 'stays', cohortPresses: 'stays', cohortPlacements: 'stays', cohortChoices: 'stays',
  'pendingSave:': 'stays', 'unrecoveredSave:': 'stays', archiveClips: 'stays',
  /* Ids, times and yes-or-no marks. */
  'pending-inspiration-deletes': 'stays', sourceProcessing: 'stays', readingRefresh: 'stays', noSmallPicture: 'stays', 'pairs-found': 'stays',
  /* That WAKA's secret was told here, once. */
  'secret-told': 'stays',
  'import:asked': 'stays', publicExplained: 'stays', 'publicExplained:': 'stays', 'principles:met': 'stays', 'ground:lit': 'stays', 'line:said': 'stays',
  /* Retired surfaces. */
  'list:named': 'goes',
  'reflectionDraft:': 'goes', 'reviewDialogue:': 'goes', 'reviewSelection:': 'goes',
};

function clearKind(scope: ProfileStorageScope, kind: string): void {
  const base = profileStorageKey(scope, kind);
  if (!base) return;
  for (const store of [localStorage, sessionStorage]) {
    /* Collected before removing: mutating the store while enumerating it by
       index is how a sweep skips every other key. */
    for (const key of Object.keys(store)) if (kind.endsWith(':') ? key.startsWith(base) : key === base) store.removeItem(key);
  }
}

/* `someoneElseHere`: another person is signed in already. What has no name on it (a picture
   from the phone, answers and typing held in memory) may be theirs by now, and is let be. */
export function clearUnsentDrafts(scope: ProfileStorageScope | null, someoneElseHere = false): Promise<void> {
  if (!scope?.accountId || !scope.profileId) return Promise.resolve();
  /* Each store independently: a browser that refuses one (Safari private mode
     throws on write, and enumerating keys can throw too) must not keep the
     other's words on the machine. Logout itself can never fail for this —
     being unable to tidy up is not a reason to leave the person signed in. */
  try { writeProfileText(scope, 'draft', ''); } catch { /* best effort */ }
  try { clearAllConversationDrafts(scope); } catch { /* best effort */ }
  /* The per-tab record of which chat drafts this tab forked: keys and
     fingerprints only, but this account's all the same. */
  clearDraftLineageRecords(scope);
  forgetSearches(scope);
  if (!someoneElseHere) { forgetUnkept(); forgetAllBytes(); }
  /* and what a save still on its way would mark as it lands */
  leftUnread(scope);
  for (const [kind, does] of Object.entries(ON_THIS_DEVICE)) if (does === 'goes') {
    try { clearKind(scope, kind); } catch { /* best effort */ }
  }
  /* One-time cleanup for legacy unscoped dev broadcast drafts (`waka:broadcast-draft:*`). */
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('waka:broadcast-draft:')) localStorage.removeItem(key);
      /* Retired 2026-12-30: the days a face or the star was pressed, when their words went after two. */
      if (/^waka:(?:felt|star)-once:/u.test(key)) localStorage.removeItem(key);
    }
  } catch { /* best effort */ }
  /* A talk's note: what the server has goes, a line or words it has not wait. */
  try { clearSentTalks(scope); } catch { /* best effort */ }

  // Saved-note edits can belong to any agent this account administers. One
  // they saved, and that waits to be sent or needs a look, was submitted, as a
  // waiting save was: it stays, and home says so when they are back.
  try {
    const accountPrefix = `waka.profile:${encodeURIComponent(scope.accountId)}:`;
    for (const key of Object.keys(localStorage)) if (key.startsWith(accountPrefix) && key.slice(accountPrefix.length).includes(':noteEdit:') ) {
      const row = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (!row?.send && !row?.look) localStorage.removeItem(key);
    }
  } catch { /* logout still completes if device storage is unavailable */ }

  /* Everything above has already happened by the time this promise exists. */
  let evicting: Promise<unknown>;
  /* and onboarding's answers held in memory before an account existed */
  if (!someoneElseHere) discardHeldAnswers();
  /* and a picture shared from the phone and not saved, and what still waits at the door */
  if (!someoneElseHere) renewShares([]);
  try { evicting = Promise.all([clearInspirationDrafts(scope), someoneElseHere ? undefined : dropSharedPictures()]); }
  catch { return Promise.resolve(); }

  return new Promise<void>(resolve => {
    const timer = setTimeout(resolve, INDEXED_DB_EVICTION_DEADLINE_MS);
    void evicting
      .catch(() => { /* a store that cannot be emptied must not fail the logout */ })
      .finally(() => { clearTimeout(timer); resolve(); });
  });
}
