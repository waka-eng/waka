/**
 * ═══ FOILS THAT ARE NOBODY'S (pick your own of three, 2026-12-26) ═════════
 *
 * A foil is a line shown beside a person's own so they can be asked "which
 * one is yours?". The founder has NOT ruled that one student's line may be
 * shown to another, so the default foils are about no real person.
 *
 * These are written for the PRETEND cohort (`tools/eval/cohort-personas.ts`):
 * nine invented wants and seven invented decoys, each given one line in each
 * language, built from a talk everyone in that pretend week heard and a line
 * only that invented person wrote. They are in the lead's present shape
 * (`top-of-mind-quality.ts`: one sentence, about 40 Korean characters or 18
 * English words, a concrete word from each of two saves), so a foil does not
 * stand out by its form.
 *
 * WHAT THEY ARE NOT: they were written by hand, not by the lead writer. No
 * model was called to make them. A foil the real writer made from pretend
 * saves is a better foil; when such lines exist they are handed to the tool
 * with `--foil-file`.
 */
import type { SupportedLocale } from './locales.js';

export interface PretendLine { id: string; locale: SupportedLocale; line: string }

const ko = (id: string, line: string): PretendLine => ({ id: `pretend-cohort/${id}/ko`, locale: 'ko-KR', line });
const en = (id: string, line: string): PretendLine => ({ id: `pretend-cohort/${id}/en`, locale: 'en-US', line });

export const PRETEND_COHORT_LINES: readonly PretendLine[] = [
  ko('farm-forecast', '첫 고객은 돈을 내는 사람이라 적고, 당도계 숫자는 밭마다 모으고 싶어 해요.'),
  ko('kiln-meter', '가격은 가치에서 출발한다면서도 가마 계측기는 싸야 한다고 적었어요.'),
  ko('rural-coding', '시장은 작게 시작하라는 말 옆에 분교는 작아서 실험하기 좋다고 남겼네요.'),
  ko('coop-games', '슬라이드보다 데모라는 말과 둘이 하면 실패도 웃기다는 말을 같이 뒀어요.'),
  ko('elder-checkin', '쉬는 것도 일정에 넣으라 적은 날, 안부 한 통이 하루를 바꾼다고도 썼어요.'),
  ko('migrant-remit', '투자자는 팀을 먼저 본다는데, 월급날 송금소 줄을 본 건 혼자였네요.'),
  ko('banchan-brand', '첫 채용이 문화를 정한다 적고도 단골 할머니들을 마케팅이라 불러요.'),
  ko('gig-payout', '공동창업자는 신중하게 고르라면서 정산표 하나로 밴드 싸움을 막고 싶어 해요.'),
  ko('shift-sleep', '번아웃은 갑자기 오지 않는다 적고, 야간 다음 날 자는 법을 찾고 있어요.'),
  ko('farm-exit', '시드 라운드는 이야기로 받는다 적은 주에 귀경 날짜도 정했네요.'),
  ko('climate-reporter', '탑다운 숫자는 아무도 안 믿는다면서 정책 브리핑을 기사로 옮겼어요.'),
  ko('exam-franchise', '고객 인터뷰 열 번을 적어 두고 학원 상권 분석부터 해 봤네요.'),
  ko('esports-pro', '쉬는 것도 일정에 넣으라는 말을 남긴 날, 랭크 올리느라 밤을 샜어요.'),
  ko('care-robot', '기능을 빼는 게 더 어렵다 적고 로봇 팔 시연을 보러 갔네요.'),
  ko('coin-trader', '싸게 팔면 올리기 어렵다는 말 옆에, 차트 보다 못 잔 밤이 있어요.'),
  ko('food-critic', '첫 제품은 부끄러워야 한다더니 리뷰 영상 하나가 먼저 터졌네요.'),

  en('farm-forecast', 'The first customer is the one who pays, you wrote, and you want a sensor in every field.'),
  en('kiln-meter', 'Price starts from value, you saved, yet your kiln meter has to be cheap.'),
  en('rural-coding', 'Start in a small market, the talk said, and you saved that a small branch school suits experiments.'),
  en('coop-games', 'A demo beats slides, and failing together is funny: you saved both on the same day.'),
  en('elder-checkin', 'You put rest on the calendar, and one check-in call into a grandmother’s day.'),
  en('migrant-remit', 'Investors look at the team first, and you stood alone watching the payday line.'),
  en('banchan-brand', 'The first hire sets the culture, you saved, and you call the regulars your marketing.'),
  en('gig-payout', 'Choose a cofounder carefully, you wrote, beside one settlement sheet so the band stops fighting.'),
  en('shift-sleep', 'Burnout does not arrive all at once, and nobody teaches sleep after a night shift.'),
  en('farm-exit', 'A seed round is raised on a story, and you set a date to move back to Seoul.'),
  en('climate-reporter', 'Nobody believes a top-down number, you saved, then turned a policy briefing into a piece.'),
  en('exam-franchise', 'Ten customer interviews, you wrote down, and then you mapped where academies cluster.'),
  en('esports-pro', 'Put rest on the calendar, you saved, on the night you stayed up grinding ranked.'),
  en('care-robot', 'Cutting features is harder, you saved, and then went to watch a robot arm demo.'),
  en('coin-trader', 'It is hard to raise a price set too low, and you watched charts all night.'),
  en('food-critic', 'The first product should embarrass you, you wrote, and one review video took off.'),
];
