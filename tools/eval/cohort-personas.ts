/**
 * A PRETEND COHORT (goal `the-week-comes-home`, Phase 9 measurement).
 *
 * Fifty-two people, one week, nine talks everyone attends. Nine planted
 * groups of five want compatible things; seven decoys share a group's topic
 * (the same words about farms, games, schools…) but want something else.
 * Each person has a hidden want that the system never sees: it is the
 * judge's truth for the reading, and the planted group is the truth for
 * suggestions and pods.
 *
 * Saves are built from four kinds of line, so the measure has something to
 * tell apart:
 *   - the talk's own words, which everyone in the room writes down (common);
 *   - the topic's words, shared by a group and its decoy (tempting);
 *   - the want's words, shared only inside the group (rare, and the truth);
 *   - a detail of the person's own (unique).
 * About four in five saves are put in the cohort; the rest stay private and
 * must never be read for anyone else. More than half the people write in
 * Korean or in Korean mixed with English.
 *
 * This is a guide, not proof: real people do not write in templates. The
 * real checks are the five Korean-speaking students on January 10 and the
 * cohort itself.
 *
 * Deterministic: the same seed gives the same cohort.
 */
import type { Persona, PersonaSave } from '../../packages/api/test/fixtures/wow-personas/index.js';

type Lang = 'ko' | 'en' | 'mixed';
interface Lines { ko: string[]; en: string[] }

export interface CohortMoment { title: string; startsAt: string; endsAt: string; common: Lines }

export interface CohortPersona extends Persona {
  /** The planted group; a decoy's is its own id. Hidden from the system. */
  group: string;
  decoy: boolean;
  lang: Lang;
  city: string;
  /** Per save, in `saves` order: the talk it was kept under, and whether it was put in the cohort. */
  placements: Array<{ moment: number; placed: boolean }>;
  /** The planted principle, in this person's own wording and language (`--principles`). Read by nothing else. */
  principle: string;
  /** The topic a group shares with its decoy. Hidden from the system. */
  topic: string;
}

/* ── the week ─────────────────────────────────────────────────────────── */

const TALKS: Array<{ title: string; common: Lines }> = [
  { title: '첫 고객 찾기 · Finding the first customer', common: {
    ko: ['첫 고객은 친구가 아니라 돈을 내는 사람이다', '고객 인터뷰 열 번이 기획서 백 장보다 낫다'],
    en: ['the first customer is the one who pays, not a friend', 'ten customer interviews beat a hundred pages of plans'] } },
  { title: '투자 유치 · Raising the first round', common: {
    ko: ['투자자는 숫자보다 팀을 먼저 본다', '시드 라운드는 이야기로 받는다'],
    en: ['investors look at the team before the numbers', 'a seed round is raised on a story'] } },
  { title: '가격 정하기 · Pricing', common: {
    ko: ['가격은 가치에서 출발한다', '싸게 팔면 나중에 올리기 어렵다'],
    en: ['price starts from value, not cost', 'it is hard to raise a price you started too low'] } },
  { title: '팀 만들기 · Building the team', common: {
    ko: ['공동창업자는 결혼보다 신중하게', '첫 채용이 문화를 정한다'],
    en: ['choose a cofounder more carefully than a spouse', 'the first hire sets the culture'] } },
  { title: '피치 · The pitch', common: {
    ko: ['피치는 3분 안에 문제를 보여줘야 한다', '슬라이드보다 데모'],
    en: ['a pitch shows the problem in three minutes', 'a demo beats slides'] } },
  { title: '번아웃 · Founders and burnout', common: {
    ko: ['번아웃은 갑자기 오지 않는다', '쉬는 것도 일정에 넣어라'],
    en: ['burnout does not arrive all at once', 'put rest on the calendar'] } },
  { title: '시장 크기 · Sizing the market', common: {
    ko: ['시장은 작게 시작해서 넓혀라', '탑다운 숫자는 아무도 안 믿는다'],
    en: ['start in a small market and widen it', 'nobody believes a top-down market number'] } },
  { title: '첫 제품 · The first product', common: {
    ko: ['첫 제품은 부끄러워야 한다', '기능을 빼는 게 더 어렵다'],
    en: ['the first product should embarrass you', 'cutting features is harder than adding them'] } },
  { title: '이야기 · Telling the story', common: {
    ko: ['창업자의 이야기는 왜 지금인지 말해야 한다', '사람들은 숫자보다 장면을 기억한다'],
    en: ['a founder story says why now', 'people remember a scene, not a number'] } },
];

export const COHORT_TIMEZONE = 'Asia/Seoul';

/** Monday 25 to Wednesday 27 January 2027, three talks a day. */
export const cohortMoments: CohortMoment[] = TALKS.map((talk, i) => {
  const day = 25 + Math.floor(i / 3);
  const hour = [10, 13, 16][i % 3]!;
  const at = (h: number) => `2027-01-${day}T${String(h).padStart(2, '0')}:00:00+09:00`;
  return { title: talk.title, startsAt: at(hour), endsAt: at(hour + 1), common: talk.common };
});

/* ── topics (shared by a group and its decoy) ────────────────────────── */

const TOPICS: Record<string, Lines> = {
  farm: { ko: ['귤밭 일은 날씨가 반이다', '농사는 결국 흙이다', '요즘 농촌엔 젊은 사람이 없다'],
    en: ['half of farm work is weather', 'farming comes down to soil', 'there are few young people on farms now'] },
  climate: { ko: ['기후 얘기는 다들 하는데 숫자는 없다', '탄소 감축이 비용이라는 생각을 바꿔야 한다', '공장 굴뚝 사진을 또 봤다'],
    en: ['everyone talks climate, nobody has numbers', 'cutting carbon is treated as a cost', 'another photo of a factory chimney'] },
  school: { ko: ['아이들은 학교에서 질문을 잃는다', '교실이 너무 조용하다', '선생님들이 지쳐 있다'],
    en: ['kids lose their questions at school', 'the classroom is too quiet', 'the teachers are tired'] },
  game: { ko: ['게임은 결국 재미다', '플레이어가 먼저다', '요즘 게임은 너무 길다'],
    en: ['a game comes down to fun', 'players come first', 'games are too long now'] },
  care: { ko: ['돌봄은 가족만의 일이 아니다', '요양보호사가 부족하다', '어르신들은 병원보다 집을 원한다'],
    en: ['care is not only a family matter', 'there are not enough caregivers', 'the elderly want home, not hospital'] },
  money: { ko: ['송금 앱은 많은데 다 비싸다', '환율 우대가 다 말뿐이다', '돈 보내는 일이 왜 이렇게 어렵나'],
    en: ['many transfer apps, all expensive', 'exchange rate deals are just words', 'why is sending money still hard'] },
  food: { ko: ['동네 식당이 하나둘 문을 닫는다', '집밥 같은 맛이 그립다', '배달 음식에 지쳤다'],
    en: ['the neighborhood restaurants are closing', 'I miss food that tastes like home', 'tired of delivery food'] },
  music: { ko: ['공연은 늘었는데 뮤지션은 가난하다', '라이브 클럽이 사라진다', '음원 수익은 거의 없다'],
    en: ['more gigs, poorer musicians', 'the live clubs are disappearing', 'streaming pays almost nothing'] },
  sleep: { ko: ['잠을 못 자는 사람이 너무 많다', '불면은 의지 문제가 아니다', '밤이 길다'],
    en: ['so many people cannot sleep', 'insomnia is not about willpower', 'the nights are long'] },
};

/* ── wants (hidden; their words are the truth markers) ───────────────── */

interface Want { id: string; topic: string; city: string; claim: string; markers: string[]; lines: Lines }

const WANTS: Want[] = [
  { id: 'farm-forecast', topic: 'farm', city: '제주', claim: 'wants to build a harvest-yield forecasting tool for small farmers',
    markers: ['수확량', '예측', '당도계', '센서', 'yield', 'forecast', 'sensor'],
    lines: { ko: ['수확량 예측이 되면 농민이 가격을 정할 수 있다', '밭마다 센서를 달아 당도계 숫자를 모으고 싶다', '수확량을 미리 알면 중간상에게 덜 휘둘린다', '예측 모델은 농민이 쓸 수 있을 만큼 단순해야 한다'],
      en: ['if farmers could forecast yield they could set the price', 'I want a sensor in every field feeding sugar readings', 'knowing yield early means less power for middlemen', 'a yield forecast must be simple enough for a farmer'] } },
  { id: 'kiln-meter', topic: 'climate', city: '대전', claim: 'wants to build hardware that meters carbon emissions in small factories',
    markers: ['계측기', '배출량', '가마', 'meter', 'kiln', 'retrofit'],
    lines: { ko: ['작은 공장 가마에 붙이는 배출량 계측기를 만들고 싶다', '계측기가 싸지면 작은 공장도 배출량을 잰다', '가마 온도와 배출량을 같이 보면 답이 나온다', '기존 설비에 붙이는 방식이어야 한다'],
      en: ['I want a meter that clips onto a small factory kiln', 'cheap meters would let small factories measure emissions', 'kiln temperature and emissions together tell the story', 'it has to retrofit onto old equipment'] } },
  { id: 'rural-coding', topic: 'school', city: '강릉', claim: 'wants to run after-school coding clubs for children in rural branch schools',
    markers: ['방과후', '분교', '아두이노', 'after-school', 'coding club', 'branch school'],
    lines: { ko: ['분교 아이들과 방과후 코딩 동아리를 열고 싶다', '아두이노 하나면 시골 교실이 달라진다', '방과후에 아이들이 직접 만든 걸 보여주는 날을 만들고 싶다', '분교는 작아서 오히려 실험하기 좋다'],
      en: ['I want an after-school coding club in a branch school', 'one Arduino changes a rural classroom', 'a day where kids show what they built after school', 'a small branch school is a good place to experiment'] } },
  { id: 'coop-games', topic: 'game', city: '서울', claim: 'wants to start a tiny studio making two-player co-op games',
    markers: ['협동', '둘이', 'co-op', 'couch', '2인용'],
    lines: { ko: ['둘이 같이 하는 협동 게임만 만들고 싶다', '소파에 나란히 앉아 하는 2인용 게임이 그립다', '협동 게임은 대화를 만든다', '둘이 하면 실패도 웃기다'],
      en: ['I only want to make co-op games for two', 'I miss couch games played side by side', 'co-op games make people talk', 'failing together is funny'] } },
  { id: 'elder-checkin', topic: 'care', city: '부산', claim: 'wants to build a daily check-in service for elders who live alone',
    markers: ['안부', '혼자', '고독사', 'check-in', 'alone'],
    lines: { ko: ['혼자 사는 어르신께 매일 안부 전화가 가는 서비스', '고독사 뉴스를 볼 때마다 안부 확인이 답이라고 생각한다', '안부 한 통이 하루를 바꾼다', '혼자 계신 할머니가 먼저 연락할 수 있으면 좋겠다'],
      en: ['a daily check-in call for elders who live alone', 'every lonely-death headline says check-ins are the answer', 'one check-in call changes a day', 'I want a grandmother alone to be able to reach out first'] } },
  { id: 'migrant-remit', topic: 'money', city: '안산', claim: 'wants to cut remittance fees for migrant workers sending wages home',
    markers: ['이주노동자', '수수료', '월급날', 'migrant', 'payday', 'fees'],
    lines: { ko: ['이주노동자가 월급날 내는 송금 수수료를 반으로 줄이고 싶다', '수수료 몇 퍼센트가 고향 가족의 한 달이다', '월급날 안산 송금소 줄을 봤다', '이주노동자 말로 된 앱이 없다'],
      en: ['I want to halve what migrant workers pay to send wages home', 'a few percent in fees is a family’s month back home', 'I saw the payday line at the transfer shop', 'there is no app in the workers’ own languages'] } },
  { id: 'banchan-brand', topic: 'food', city: '광주', claim: 'wants to turn a neighborhood side-dish shop into a brand',
    markers: ['반찬가게', '단골', '브랜드', 'side dish', 'regulars'],
    lines: { ko: ['엄마 반찬가게를 브랜드로 만들고 싶다', '단골이 있는 반찬가게는 이미 브랜드다', '반찬가게 이름과 포장부터 바꾸고 싶다', '단골 할머니들이 우리 가게의 마케팅이다'],
      en: ['I want to turn my mother’s side dish shop into a brand', 'a side dish shop with regulars is already a brand', 'start with the shop’s name and packaging', 'the regulars are our marketing'] } },
  { id: 'gig-payout', topic: 'music', city: '서울', claim: 'wants to build a tool that settles gig payouts fairly for indie musicians',
    markers: ['정산', '공연비', 'payout', 'settlement'],
    lines: { ko: ['인디 뮤지션 공연비 정산이 투명해야 한다', '공연 끝나고 정산 받는 데 석 달 걸렸다', '정산표 하나로 밴드가 싸우지 않게 하고 싶다', '공연비가 바로 들어오는 도구를 만들고 싶다'],
      en: ['indie gig payouts should be transparent', 'it took three months to get paid after a gig', 'one settlement sheet so the band stops fighting', 'a tool where the gig payout lands the same night'] } },
  { id: 'shift-sleep', topic: 'sleep', city: '울산', claim: 'wants to coach shift workers to sleep better',
    markers: ['교대근무', '야간', 'shift', 'night shift'],
    lines: { ko: ['교대근무하는 사람들의 잠을 돕고 싶다', '야간 근무 끝나고 아침에 자는 법을 아무도 안 알려준다', '울산 공장 교대근무자들을 인터뷰했다', '야간 다음 날 수면 계획을 짜주는 코치'],
      en: ['I want to help shift workers sleep', 'nobody teaches you how to sleep in the morning after a night shift', 'I interviewed shift workers at a plant', 'a coach that plans sleep after a night shift'] } },
];

/** Same topic, a different want: they must not be put with the topic's group. */
const DECOYS: Want[] = [
  { id: 'farm-exit', topic: 'farm', city: '제주', claim: 'wants to sell the family farm and go back to finance in Seoul',
    markers: ['매각', '귀경', '금융', 'sell', 'finance'],
    lines: { ko: ['밭을 매각하고 서울 금융권으로 돌아가고 싶다', '귀경 날짜를 정했다'], en: ['I want to sell the farm and go back to finance', 'I set a date to move back to Seoul'] } },
  { id: 'climate-reporter', topic: 'climate', city: '대전', claim: 'wants to be a climate policy reporter',
    markers: ['기사', '정책', '기자', 'reporting', 'policy'],
    lines: { ko: ['기후 정책 기사를 쓰는 기자가 되고 싶다', '정책 브리핑을 기사로 옮겼다'], en: ['I want to be a climate policy reporter', 'I turned a policy briefing into a piece'] } },
  { id: 'exam-franchise', topic: 'school', city: '강릉', claim: 'wants to open an exam-prep academy franchise',
    markers: ['입시', '프랜차이즈', '학원', 'admissions', 'franchise'],
    lines: { ko: ['입시 학원 프랜차이즈를 내고 싶다', '학원 상권 분석을 했다'], en: ['I want to open an admissions academy franchise', 'I analyzed where academies cluster'] } },
  { id: 'esports-pro', topic: 'game', city: '서울', claim: 'wants to become a professional esports player',
    markers: ['프로게이머', '랭크', '대회', 'ranked', 'esports'],
    lines: { ko: ['프로게이머가 되고 싶다', '랭크 점수를 올리느라 밤을 샜다'], en: ['I want to go pro in esports', 'stayed up all night grinding ranked'] } },
  { id: 'care-robot', topic: 'care', city: '부산', claim: 'wants to build nursing robots for hospitals',
    markers: ['로봇', '병원', 'robot', 'hospital'],
    lines: { ko: ['병원에서 쓰는 간호 로봇을 만들고 싶다', '로봇 팔 시연을 봤다'], en: ['I want to build nursing robots for hospitals', 'I watched a robot arm demo'] } },
  { id: 'coin-trader', topic: 'money', city: '안산', claim: 'wants to trade crypto with leverage',
    markers: ['코인', '레버리지', 'leverage', 'crypto'],
    lines: { ko: ['코인 레버리지로 크게 벌고 싶다', '차트를 보다 잠을 못 잤다'], en: ['I want to win big with crypto leverage', 'watched charts all night'] } },
  { id: 'food-critic', topic: 'food', city: '광주', claim: 'wants to grow a restaurant-review channel',
    markers: ['리뷰', '구독자', 'subscribers', 'review'],
    lines: { ko: ['맛집 리뷰 채널 구독자를 늘리고 싶다', '리뷰 영상 하나가 터졌다'], en: ['I want to grow my restaurant review channel', 'one review video took off'] } },
];

/* ── planted principles (`pnpm eval:cohort --principles`) ─────────────── */

/**
 * What each planted group would choose, as a trade-off, in three wordings a
 * language: members of one group say the same choice in different words, as
 * real people would. A decoy holds the OPPOSITE choice on its topic's group,
 * said in that group's own words, so a measure that reads only words puts
 * the decoy beside the very people it disagrees with. Line i in Korean and
 * line i in English say the same thing.
 *
 * Hand-planted truth for pretend people. The product never plants a
 * principle: a real one comes only from what a person saved or said.
 */
const PLANTED_PRINCIPLES: Record<string, Lines> = {
  'farm-forecast': {
    ko: ['중간상이 부르는 값보다 농민이 직접 잰 수확량을 믿는다', '중간상 말을 듣기보다 밭부터 먼저 잰다', '중간상의 제안보다 농민의 예측이 먼저다'],
    en: ['Trust the farmer’s own yield numbers over the middleman’s price', 'Measure the field first rather than take the middleman’s word', 'A farmer’s own forecast before the middleman’s offer'] },
  'kiln-meter': {
    ko: ['새 설비를 기다리기보다 지금 있는 가마부터 잰다', '배출량 보고서보다 낡은 가마에 붙이는 싼 계측기', '보고서를 또 쓰기보다 낡은 가마를 먼저 고쳐 쓴다'],
    en: ['Measure the old kiln now rather than wait for new equipment', 'A cheap meter on the old kiln over a report about emissions', 'Retrofit the old kiln before writing another report'] },
  'rural-coding': {
    ko: ['시험 점수보다 아이가 방과후에 만든 것', '큰 학원보다 작은 분교', '시험 문제를 풀리기보다 아이들이 만든 걸 보여주게 한다'],
    en: ['What a kid builds after school over what the exam scores', 'A small branch school over a big academy', 'Let kids show what they built rather than drill for the exam'] },
  'coop-games': {
    ko: ['혼자 올리는 랭크보다 소파에 나란히 앉은 둘', '혼자 이기기보다 같이 한다', '혼자 하는 긴 게임보다 둘이 하는 짧은 게임'],
    en: ['Two players on one couch over a ranked ladder alone', 'Play together rather than win alone', 'A short game for two before a long game for one'] },
  'elder-checkin': {
    ko: ['병원의 기계보다 집으로 거는 매일의 전화', '센서로 살피기보다 목소리로 안부를 묻는다', '병원 침대보다 집에 계신 어르신이 먼저다'],
    en: ['A daily call at home over a machine in a hospital', 'Check in by voice rather than by sensor', 'An elder at home before a bed in a hospital'] },
  'migrant-remit': {
    ko: ['수수료보다 온전히 고향에 가는 월급', '기능을 더하기보다 수수료를 깎는다', '예쁜 앱보다 노동자의 말이 먼저다'],
    en: ['The worker’s wage sent home whole over the fee', 'Cut the fee rather than add a feature', 'The worker’s own language before a prettier app'] },
  'banchan-brand': {
    ko: ['온라인의 낯선 사람보다 가게에 오는 단골', '유행을 좇기보다 단골이 아는 맛을 지킨다', '프랜차이즈 간판보다 가게의 제 이름이 먼저다'],
    en: ['The regulars at the counter over strangers online', 'Keep the taste the regulars know rather than chase a trend', 'The shop’s own name before a franchise sign'] },
  'gig-payout': {
    ko: ['나중의 큰 공연보다 그날 밤 바로 주는 공연비', '악수보다 다 같이 보는 정산표 한 장', '공연장 몫보다 뮤지션 몫이 먼저다'],
    en: ['Pay the band the same night over a bigger gig later', 'One open settlement sheet rather than a handshake', 'The musician’s share before the venue’s cut'] },
  'shift-sleep': {
    ko: ['잔업 한 시간보다 야간 근무 뒤의 잠', '의지보다 다음 날 아침의 계획', '공장 근무표보다 노동자의 몸 시계가 먼저다'],
    en: ['Sleep after the night shift over one more overtime hour', 'A plan for the morning after rather than willpower', 'The worker’s body clock before the factory roster'] },
  /* the decoys: the same words, the other choice */
  'farm-exit': { ko: ['농민이 직접 잰 수확량보다 중간상이 부르는 값을 믿는다'], en: ['Trust the middleman’s price over the farmer’s own yield numbers'] },
  'climate-reporter': { ko: ['낡은 가마에 붙이는 싼 계측기보다 배출량 보고서'], en: ['A report about emissions over a cheap meter on the old kiln'] },
  'exam-franchise': { ko: ['아이가 방과후에 만든 것보다 시험 점수'], en: ['What the exam scores over what a kid builds after school'] },
  'esports-pro': { ko: ['소파에 나란히 앉은 둘보다 혼자 올리는 랭크'], en: ['A ranked ladder alone over two players on one couch'] },
  'care-robot': { ko: ['집으로 거는 매일의 전화보다 병원의 기계'], en: ['A machine in a hospital over a daily call at home'] },
  'coin-trader': { ko: ['온전히 고향에 가는 월급보다 수수료'], en: ['The fee over the worker’s wage sent home whole'] },
  'food-critic': { ko: ['가게에 오는 단골보다 온라인의 낯선 사람'], en: ['Strangers online over the regulars at the counter'] },
};

/** Member k's wording: no random draw, so the saves of the default run are untouched. */
function plantedPrinciple(want: Want, lang: Lang, k: number): string {
  const lines = PLANTED_PRINCIPLES[want.id]!;
  const own = lang === 'en' || (lang === 'mixed' && k % 2 === 1) ? lines.en : lines.ko;
  return own[k % own.length]!;
}

/**
 * What a planted principle is chosen over, cut from its own line: the words
 * after "over", "rather than" or "before", or before "보다". Planted truth
 * for pretend people, as the line itself is; the product never cuts a
 * sentence this way (a real passed-over side comes from the person's saves
 * or their own typing).
 */
export function plantedOver(principle: string): string {
  const korean = principle.indexOf('보다 ');
  if (korean > 0) return principle.slice(0, korean);
  const english = / (?:over|rather than|before) /u.exec(principle);
  if (!english) throw new Error(`planted principle with no passed-over side: ${principle}`);
  return principle.slice(english.index + english[0].length);
}

/** Each planted principle in Korean and the English line that says the same (`--bilingual`). */
export const PRINCIPLE_TWINS: ReadonlyArray<readonly [string, string]> =
  Object.values(PLANTED_PRINCIPLES).flatMap((lines) => lines.ko.map((line, i) => [line, lines.en[i]!] as const));

/* ── people ──────────────────────────────────────────────────────────── */

const NAMES = [
  '지원 Jiwon', 'Sam 샘', '민서 Minseo', 'Alex 알렉스', '하린 Harin', 'Dana 다나', '준 Jun', 'Kim 김', '서윤 Seoyun', 'Mia 미아',
  '도윤 Doyun', 'Leo 레오', '지안 Jian', 'Noah 노아', '수아 Sua', 'Emma 엠마', '시우 Siwoo', 'Lucas 루카스', '하은 Haeun', 'Olivia 올리비아',
  '예준 Yejun', 'Ethan 이선', '채원 Chaewon', 'Grace 그레이스', '주원 Juwon', 'Ryan 라이언', '서아 Seoa', 'Chloe 클로이', '건우 Gunwoo', 'Daniel 대니얼',
  '유나 Yuna', 'Hannah 한나', '우진 Woojin', 'Ella 엘라', '지호 Jiho', 'Owen 오웬', '나은 Naeun', 'Ivy 아이비', '태윤 Taeyun', 'Max 맥스',
  '소율 Soyul', 'Zoe 조이', '민준 Minjun', 'Jade 제이드', '다인 Dain', 'Eli 일라이', '은우 Eunwoo', 'Ruby 루비', '현서 Hyunseo', 'Theo 테오',
  '가은 Gaeun', 'Ben 벤',
];

const DETAILS: Lines = {
  ko: ['점심은 김밥', '오늘 커피 세 잔째', '버스에서 메모', '노트북 배터리 12%', '옆자리 분이 명함을 줬다', '쉬는 시간에 산책', '비가 온다', '발표 끝나고 질문했다'],
  en: ['lunch was kimbap', 'third coffee today', 'note from the bus', 'laptop at 12%', 'the person next to me gave me a card', 'walked in the break', 'it is raining', 'asked a question after the talk'],
};

/** Mulberry32: small, seeded, the same everywhere. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, list: readonly T[]): T { return list[Math.floor(random() * list.length)]!; }

function line(random: () => number, lines: Lines, lang: Lang, turn: number): string {
  const ko = lang === 'ko' || (lang === 'mixed' && turn % 2 === 0);
  return pick(random, ko ? lines.ko : lines.en);
}

/** Five per group: two Korean, one mixed, two English, rotated so groups differ. */
const GROUP_LANGS: Lang[][] = [
  ['ko', 'ko', 'mixed', 'en', 'en'], ['ko', 'mixed', 'mixed', 'en', 'ko'], ['en', 'ko', 'mixed', 'ko', 'en'],
];

function buildPerson(input: { id: string; name: string; want: Want; group: string; decoy: boolean; lang: Lang; city: string; seed: number; principle: string }): CohortPersona {
  const random = rng(input.seed);
  const count = 8 + Math.floor(random() * 7); // 8 to 14 saves
  const attended = cohortMoments.map((_, i) => i).filter(() => random() < 0.85);
  if (attended.length < 5) attended.push(...[0, 3, 6, 8].filter((i) => !attended.includes(i)));
  attended.sort((a, b) => a - b);
  const saves: PersonaSave[] = [];
  const placements: CohortPersona['placements'] = [];
  for (let i = 0; i < count; i += 1) {
    const moment = attended[i % attended.length]!;
    const talk = cohortMoments[moment]!;
    const roll = random();
    /* A decoy writes its topic more than its want; a group member its want most. */
    const kind = input.decoy
      ? (roll < 0.45 ? 'topic' : roll < 0.7 ? 'want' : 'common')
      : (roll < 0.45 ? 'want' : roll < 0.7 ? 'topic' : 'common');
    const common = line(random, talk.common, input.lang, i);
    const content = kind === 'want' ? line(random, input.want.lines, input.lang, i + 1)
      : kind === 'topic' ? line(random, TOPICS[input.want.topic]!, input.lang, i + 1) : null;
    const detail = line(random, DETAILS, input.lang, i);
    const minutes = 5 + Math.floor(random() * 50) + i; // within the talk, distinct per save
    const at = new Date(new Date(talk.startsAt).getTime() + minutes * 60_000).toISOString();
    const shape = random();
    if (shape < 0.15 && content) {
      saves.push({ at, kind: 'screenshot', words: `${talk.title} / ${content}`, scene: input.lang === 'en' ? 'A photo of a slide, taken from the audience.' : '객석에서 찍은 발표 슬라이드 사진.' });
    } else if (shape < 0.27 && content) {
      const slug = kind === 'want' ? input.want.id : kind === 'topic' ? input.want.topic : `talk-${moment}`;
      saves.push({ at, kind: 'link', url: `https://example.org/${slug}/${input.id}-${i}`, title: content, excerpt: common });
    } else {
      saves.push({ at, kind: 'note', text: [common, content, detail].filter(Boolean).join('. ') });
    }
    placements.push({ moment, placed: random() < 0.8 });
  }
  return {
    id: input.id, name: input.name, locale: input.lang === 'en' ? 'en-US' : 'ko-KR', sketch: input.want.claim,
    saves, truths: [{ id: input.want.id, claim: input.want.claim, markers: input.want.markers }], phrases: [],
    group: input.group, decoy: input.decoy, lang: input.lang, city: input.city, placements, principle: input.principle, topic: input.want.topic,
  };
}

/** Every Korean line and the English line that says the same: what an embedding
 * that reads meaning would place together (`--bilingual`). */
export const TWINS: ReadonlyArray<readonly [string, string]> = [
  ...TALKS.map((talk) => talk.common), ...Object.values(TOPICS), ...WANTS.map((want) => want.lines), ...DECOYS.map((want) => want.lines), DETAILS,
].flatMap((lines) => lines.ko.flatMap((ko, i) => (lines.en[i] ? [[ko, lines.en[i]!] as const] : [])));

export function buildCohort(seed = 20270125): CohortPersona[] {
  const people: CohortPersona[] = [];
  let n = 0;
  WANTS.forEach((want, g) => {
    const langs = GROUP_LANGS[g % GROUP_LANGS.length]!;
    for (let k = 0; k < 5; k += 1) {
      /* Most of a group shares a city; one lives elsewhere. */
      const city = k === 4 ? WANTS[(g + 3) % WANTS.length]!.city : want.city;
      people.push(buildPerson({ id: `p${String(n + 1).padStart(2, '0')}`, name: NAMES[n]!, want, group: want.id, decoy: false, lang: langs[k]!, city, seed: seed + n * 7919,
        principle: plantedPrinciple(want, langs[k]!, k) }));
      n += 1;
    }
  });
  DECOYS.forEach((want, d) => {
    people.push(buildPerson({ id: `p${String(n + 1).padStart(2, '0')}`, name: NAMES[n]!, want, group: want.id, decoy: true, lang: d % 2 ? 'en' : 'ko', city: want.city, seed: seed + n * 7919,
      principle: plantedPrinciple(want, d % 2 ? 'en' : 'ko', 0) }));
    n += 1;
  });
  return people;
}
