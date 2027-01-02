/**
 * The notice a participant reads and agrees to before joining a cohort
 * (ruling 3, goal `the-week-comes-home`; updated 2027-01-02 during pre-counsel
 * legal review to align with live cohort sharing, read-ledger, AI processing,
 * groupings, talk transcripts, and unfloored admin shared-list counts).
 *
 * Changing a word here means a new `COHORT_NOTICE_VERSION`: every agreement is
 * stored with the version it answered, and a join that names an older version
 * is refused so nobody is held to words they did not read.
 */
import type { SupportedLocale } from './locales.js';

export const COHORT_NOTICE_VERSION = '2027-01-02';

/**
 * The version of the notice that names teams, buses and tours, and so covers
 * asking a participant which is theirs (`noticeCoversGroupings`, `PUT
 * /groups/:groupId/groupings`). `cohort-notice.test.ts` fails when this is set
 * and either language omits them.
 */
export const COHORT_NOTICE_COVERS_GROUPINGS: string | null = COHORT_NOTICE_VERSION;

export const noticeCoversGroupings = (): boolean => COHORT_NOTICE_COVERS_GROUPINGS === COHORT_NOTICE_VERSION;

const NOTICE: Record<SupportedLocale, string[]> = {
  'ko-KR': [
    '이 기수에 참여하기 전에 읽어 주세요.',
    '무엇을 보관하나요: 이 프로그램 동안 WAKA에 저장한 것(글, 링크, 스크린샷, 녹음)과 저장 시각, 기수에 올리거나 내린 시각, "같이 저장한 사람"을 처음 본 시각, 공유 모음을 열거나 저장한 기록, 익명화된 일별 열람 기록(프로필 내보내기에서 확인 가능), 그리고 직접 고른 조·버스·투어 정보예요.',
    '누가 무엇을 보나요: 저장한 것은 기본적으로 나만 봐요. 내가 직접 "공개" 또는 기수 공유를 고른 항목만 이 기수 사람들과 운영진에게 내 이름과 함께 보여요(자동 공유 없음). 운영진은 내 이름, 참여·동의 여부와 시각, 소모임 희망 여부, 소모임용으로 입력한 도시와 소모임 제안의 근거가 된 공개 메모, 기수 전체 합계, 조·버스·투어별 인원 합계(누가 골랐는지 이름 없음), 그리고 공유 모음을 열어보거나 저장한 사람 수(이름 없는 집계 숫자)를 봐요.',
    'AI 처리와 강연 기록: 기수에 공개한 메모는 미국 서버의 AI 제공업체(OpenAI, OpenRouter 경유 Google Gemini; 모델 학습 비활성화)에서 처리해 기수 읽기, 같이 저장한 사람, 만남 제안, 소모임 제안을 만들어요. 운영진은 공유 모음을 보내고 강연 녹음이나 전사본을 올릴 수 있으며, 강연 오디오와 전체 전사본은 7일 뒤 자동 삭제돼요(내 메모에 인용된 문구는 그 메모를 지울 때까지 유지).',
    '어떻게 나가고 지우나요: 언제든 기수에서 나갈 수 있어요. 나가면 내가 공개한 메모와 조·버스·투어 선택이 기수에서 사라져요. 설정에서 계정을 지우면 저장한 모든 것이 영구히 지워져요.',
    '동의하면 이 안내의 버전과 시각이 함께 기록돼요. 문의는 team@waka.im으로 보내 주세요.',
  ],
  'en-US': [
    'Please read this before you join this cohort.',
    'What is kept: what you save in WAKA during this program (words, links, screenshots, recordings), when you saved it, when you placed a save in or removed it from the cohort, when you first viewed "also saved by", when you opened or saved items from a shared list, an anonymized daily read ledger (downloadable in your export), and any team, bus, or tours you optionally choose.',
    'Who sees what: what you save is private by default. Only saves you explicitly mark "Public" or place in this cohort, one at a time, are shown to cohort members and organizers with your name (nothing is shared automatically). Organizers see your name, that you joined and agreed (with time), whether you opted into a small group (pod), the city you typed and placed saves behind pod proposals, anything you make public, nameless program totals, aggregate team/bus/tour counts (never who picked which), and nameless aggregate counts of how many people opened or saved shared lists.',
    'AI processing and talks: saves you place in the cohort are processed by US-based AI providers (OpenAI and Google Gemini via OpenRouter, with model training off) to build cohort readings, "also saved by", meeting suggestions, and pod proposals. Organizers may share curated lists and upload talk recordings or transcripts, which are automatically deleted after 7 days (quotes already attached to your saves stay until those saves are deleted).',
    'How to leave and erase: you can leave the cohort at any time. Leaving removes everything you placed in the cohort and your team, bus, and tour selections. Deleting your account in Settings permanently erases everything you saved.',
    'If you agree, the version and timestamp of this notice are recorded with your yes. Questions can be sent to team@waka.im.',
  ],
};

export function cohortNotice(locale: SupportedLocale): { version: string; locale: SupportedLocale; paragraphs: string[] } {
  return { version: COHORT_NOTICE_VERSION, locale, paragraphs: NOTICE[locale] };
}
