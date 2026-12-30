/**
 * The version of the sentence a speaker is asked before their words are shown
 * to a program (`speakerYesSentence`). WAITING FOR THE FOUNDER: a working
 * wording. Changing the sentence means a new version here and in
 * `packages/api/src/lib/speaker-yes.ts`, which keeps every wording ever asked;
 * `test/lines-from-a-talk.test.tsx` holds the words and the version to it.
 */
export const SPEAKER_YES_VERSION = "2026-12-30";

/** Until the sentence is settled, lines can be chosen and saved as a draft, and the server publishes none. */
export const speakerSentence = { settled: false };
