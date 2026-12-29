/**
 * The notice a student reads and says yes to before joining a cohort
 * (ruling 3, goal `the-week-comes-home`).
 *
 * DRAFT, NOT REVIEWED. The founder reviews both languages, and the university
 * confirms whether it needs its own approval, before `WAKA_COHORTS` is turned
 * on anywhere students can reach. Changing a word here means a new
 * `COHORT_NOTICE_VERSION`: a yes is stored with the version it answered, and
 * a join that names an older version is refused, so nobody is held to words
 * they did not read.
 */
import type { SupportedLocale } from './locales.js';

export const COHORT_NOTICE_VERSION = '2026-12-29-draft-3';

/**
 * The version of the notice that names teams, buses and tours, and so covers
 * asking a student which is theirs. None does yet. Until this is the version in
 * force, no program can be given one (`noticeCoversGroupings`, `PUT
 * /groups/:groupId/groupings`). Set it in the commit that puts them in both
 * languages of the text below, and again with any version after that:
 * `cohort-notice.test.ts` fails when it is set and the text does not name them.
 */
export const COHORT_NOTICE_COVERS_GROUPINGS: string | null = null;

export const noticeCoversGroupings = (): boolean => COHORT_NOTICE_COVERS_GROUPINGS === COHORT_NOTICE_VERSION;

const NOTICE: Record<SupportedLocale, string[]> = {
  'ko-KR': [
    '이 기수에 참여하기 전에 읽어 주세요.',
    '무엇을 보관하나요: 이 프로그램 동안 WAKA에 저장한 것(글, 링크, 스크린샷, 녹음), 저장한 시각, 그리고 공유 모음을 연 시각과 모음에서 저장한 항목이에요.',
    '누가 무엇을 보나요: 저장한 것은 기본적으로 나만 봐요. 내가 저장할 때마다 직접 "공개"를 고른 것만 이 기수 사람들과 운영진에게 내 이름과 함께 보여요. 자동으로 공유되는 것은 없어요. 운영진은 내 이름, 참여·동의 여부, 소모임 희망 여부, 내가 공개한 내용, 기수 전체 합계, 그리고 공유 모음을 열어보거나 저장한 사람 수(5명 미만이면 "5명 미만"으로 표시, 이름 없음)만 봐요.',
    '어떻게 나가고 지우나요: 언제든 기수에서 나갈 수 있어요. 나가면 내가 공개로 둔 것이 모두 기수에서 사라져요. 계정을 지우면 저장한 모든 것이 영구히 지워져요.',
    '동의하면 이 안내의 버전과 날짜가 함께 기록돼요.',
  ],
  'en-US': [
    'Please read this before you join this cohort.',
    'What is kept: what you save in WAKA during this program (words, links, screenshots, recordings), when you saved it, when you opened a shared list, and which lines you saved from it.',
    'Who sees what: what you save is yours alone by default. Only a save you choose to mark "Public", one at a time, is shown to people in this cohort and the organizers, with your name. Nothing is shared automatically. Organizers see your name, that you joined and agreed, whether you want a small group, anything you make public, and totals for the whole program. For shared lists they see only how many people opened or saved, and a count below 5 shows as "Under 5", never with names.',
    'How to leave and erase: you can leave the cohort at any time. Leaving takes everything you made public out of it. Erasing your account deletes everything you saved, for good.',
    'If you agree, the version and date of this notice are recorded with your yes.',
  ],
};

export function cohortNotice(locale: SupportedLocale): { version: string; locale: SupportedLocale; paragraphs: string[] } {
  return { version: COHORT_NOTICE_VERSION, locale, paragraphs: NOTICE[locale] };
}
