/**
 * WHAT A SPEAKER SAID YES TO BEFORE THEIR WORDS ARE PUBLISHED (goal
 * `broadcast-lists`, "Lines from a talk").
 *
 * The yes given for a recording covers less: only a student who marked a
 * minute sees the words of that minute. Showing chosen lines to the whole
 * program goes beyond it, so the speaker is asked again, in one sentence.
 *
 * THE SENTENCE HAS A VERSION, and the version is stored with the yes. A yes to
 * an older sentence is not a yes to this one: publishing asks again. So the
 * sentence is never changed in place: a new one gets a new version here, and
 * the old one stays, so that a stored version can always be read back.
 *
 * WAITING FOR THE FOUNDER: this wording is a working one. The page shows it
 * from the web's own catalogue (`speakerYesSentence`), with its own version
 * constant; `test/lines-from-a-talk.test.tsx` there holds the two to this file.
 */
export const SPEAKER_YES_WORDINGS: Readonly<Record<string, { ko: string; en: string }>> = {
  '2026-12-30': {
    ko: '강연에서 하신 말씀 몇 줄을 골라 프로그램 학생들에게 보여 드려도 될까요? 학생은 마음에 드는 말을 자기 와카에 저장할 수 있어요. 내려 달라고 하시면 바로 내리고, 이미 저장한 것은 학생에게 남아요.',
    en: 'May we choose a few lines from your talk and show them to the students in the program? A student can save the ones they like in their own WAKA. If you ask us to take them down, we do it right away. What a student has already saved stays with them.',
  },
};

/** The one asked today. */
export const SPEAKER_YES_VERSION = '2026-12-30';

/**
 * Whether the sentence is settled. UNTIL THE FOUNDER HAS SETTLED IT THIS IS
 * FALSE, and a speaker's words chosen for a list are read by the program's
 * organizer alone: the server publishes no such line whatever yes comes with
 * it, and a site admin is not shown the list that holds it. Not a setting: it
 * changes here, in a commit, together with the sentence. The page's own copy
 * (`packages/web/src/lib/speaker-yes.ts`) only says so sooner.
 */
export const speakerSentence = { settled: false };
