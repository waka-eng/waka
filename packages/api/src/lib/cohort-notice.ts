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

export const COHORT_NOTICE_VERSION = '2026-12-23-draft-1';

const NOTICE: Record<SupportedLocale, string[]> = {
  'ko-KR': [
    '이 코호트에 참여하기 전에 읽어 주세요.',
    '무엇을 보관하나요: 이 프로그램 동안 WAKA에 저장한 것(글, 링크, 스크린샷, 녹음)과, 저장한 순간이 언제였는지예요.',
    '누가 무엇을 보나요: 저장한 것은 기본적으로 나만 봐요. 내가 저장할 때마다 직접 "함께 보기"를 고른 것만 이 코호트 사람들에게 내 이름과 함께 보여요. 자동으로 공유되는 것은 없어요. 주최자는 누가 참여했고 동의했는지만 보고, 내가 함께 보기로 고르지 않은 내용은 보지 않아요.',
    '어떻게 나가고 지우나요: 언제든 코호트에서 나갈 수 있어요. 나가면 내가 함께 보기로 둔 것이 모두 코호트에서 사라져요. 계정을 지우면 저장한 모든 것이 영구히 지워져요.',
    '동의하면 이 안내의 판본과 날짜가 함께 기록돼요.',
  ],
  'en-US': [
    'Please read this before you join this cohort.',
    'What is kept: what you save in WAKA during this program (words, links, screenshots, recordings), and when you saved it.',
    'Who sees what: what you save is yours alone by default. Only a save you choose to put "In the cohort", one at a time, is shown to the people in this cohort, with your name. Nothing is shared automatically. The organizer sees who has joined and agreed, and never what you did not put in the cohort.',
    'How to leave and erase: you can leave the cohort at any time. Leaving takes everything you put in the cohort out of it. Erasing your account deletes everything you saved, for good.',
    'If you agree, the version and date of this notice are recorded with your yes.',
  ],
};

export function cohortNotice(locale: SupportedLocale): { version: string; locale: SupportedLocale; paragraphs: string[] } {
  return { version: COHORT_NOTICE_VERSION, locale, paragraphs: NOTICE[locale] };
}
