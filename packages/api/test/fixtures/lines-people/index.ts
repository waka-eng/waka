/**
 * THE PEOPLE A LINE IS MEASURED AGAINST (goal: docs/goals/lines-worth-reading.md).
 *
 * The eight wow-personas are adults with 17 to 22 saves each. These eight are
 * the accounts they leave out: Korean first-year students, sparse accounts of
 * four to eight saves, mixed-language savers, people who mostly save pictures
 * and links, and one founder with a year of saves. Same shape, so one renderer
 * serves both. All invented; none is taken from, or modelled on, a real
 * account. No hidden truths: a line here is judged by what the person can do
 * after reading it, not by whether it found a planted insight.
 *
 * `DEV_PEOPLE` may be read while a prompt is being written. `HELD_OUT_PEOPLE`
 * are measured once, at the end.
 */
import { personas, type Persona } from '../wow-personas/index.js';

export type LinePerson = Pick<Persona, 'id' | 'name' | 'locale' | 'sketch' | 'saves'>;

const minseo: LinePerson = {
  id: 'minseo', name: '민서', locale: 'ko-KR', sketch: '대학교 1학년, 경영학과. 통학 두 시간. 과 활동과 전과 사이.',
  saves: [
    { at: '2026-09-02T23:40:00+09:00', kind: 'note', text: '개강총회 다녀옴. 다들 벌써 친해 보여서 화장실에 세 번 갔다 옴' },
    { at: '2026-09-07T08:10:00+09:00', kind: 'note', text: '1호선에서 두 시간. 이 시간에 책 읽는 사람 처음 봄. 할아버지였는데 연필로 줄 치면서' },
    { at: '2026-09-15T21:05:00+09:00', kind: 'screenshot', words: '복수전공 신청 자격: 평점 3.5 이상, 2학년 1학기부터 / 산업디자인학과 정원 7명', scene: '학교 포털 공지 캡처. 산업디자인학과 줄에 빨간 동그라미.' },
    { at: '2026-09-24T01:20:00+09:00', kind: 'note', text: '회계원리 과제 하다가 엑셀 칸 색만 한 시간 맞춤. 숫자는 아직 안 넣음' },
    { at: '2026-10-03T19:30:00+09:00', kind: 'link', url: 'https://example.com/chair-interview', title: '의자 하나를 4년 동안 만든 사람', excerpt: '처음 2년은 앉아 보기만 했다. 사람들은 완성된 의자를 보지만 내가 만든 건 앉지 못한 의자 열아홉 개다.', text: '4년...' },
    { at: '2026-10-11T22:15:00+09:00', kind: 'note', text: '엄마가 과 잘 다니냐고 물어봐서 재밌다고 함. 전과 얘기는 아직' },
    { at: '2026-10-19T17:45:00+09:00', kind: 'screenshot', words: '축제 부스 포스터 만들 사람?? 아무나 ㅠㅠ', scene: '과 단체 채팅방 캡처. 읽은 사람 41명, 답장 없음.' },
    { at: '2026-10-21T02:30:00+09:00', kind: 'note', text: '포스터 내가 한다고 함. 새벽 두 시 반인데 하나도 안 졸림. 글자 간격만 스무 번 바꿈' },
    { at: '2026-10-26T18:00:00+09:00', kind: 'note', text: '축제 때 어떤 선배가 이거 누가 만들었냐고 물어봤는데 그냥 우리 과에서 만들었다고 함' },
    { at: '2026-11-08T13:20:00+09:00', kind: 'link', url: 'https://example.com/portfolio-age', title: '비전공자 포트폴리오, 몇 개부터 보여줘도 되나요', excerpt: '세 개면 충분합니다. 대신 왜 만들었는지 한 문단씩 쓰세요. 대부분은 만들고도 안 보여줘서 떨어집니다.' },
    { at: '2026-11-20T23:55:00+09:00', kind: 'note', text: '중간 회계 B0. 평점 3.5 될지 계산해봄. 디자인과 교수님 메일 주소는 저장해둠' },
    { at: '2026-12-04T08:05:00+09:00', kind: 'note', text: '지하철에서 노선도 다시 그려봄. 환승 걷는 거리까지 넣은 거. 신도림은 진짜 길다' },
  ],
};
const yuna: LinePerson = {
  id: 'yuna', name: '유나', locale: 'ko-KR', sketch: '대학교 1학년, 자취 석 달째. 저장 네 개.',
  saves: [
    { at: '2026-11-29T22:10:00+09:00', kind: 'note', text: '혼자 밥 먹을 때 유튜브 안 틀고 먹어봤는데 십 분이 엄청 길었다' },
    { at: '2026-12-03T01:15:00+09:00', kind: 'screenshot', words: '읽지 않음 128', scene: '카카오톡 채팅 목록 캡처. 맨 위에 고등학교 친구들 단톡방.' },
    { at: '2026-12-10T19:20:00+09:00', kind: 'note', text: '룸메 구하는 글 올릴까 하다가 지움. 근데 월세 반이면 진짜 큰데' },
    { at: '2026-12-17T23:30:00+09:00', kind: 'note', text: '옆집에서 된장찌개 냄새 남. 누군지는 모르는데 반가웠음' },
  ],
};
const yura: LinePerson = {
  id: 'yura', name: '유라', locale: 'ko-KR', sketch: '동네 미용실 예약 도구를 만드는 창업자. 1년치 저장, 한국어와 영어가 섞임.',
  saves: [
    { at: '2025-12-20T09:00:00+09:00', kind: 'note', text: '원장님 열 명 만나고 시작하자. 만들기 전에. 이번엔 진짜로' },
    { at: '2026-01-08T23:10:00+09:00', kind: 'link', url: 'https://example.com/default-alive', title: 'Are you default alive?', excerpt: 'Most founders do not know the answer. If you have to raise to survive, you are not deciding anything, your runway is.', text: 'must reread every month' },
    { at: '2026-01-19T20:30:00+09:00', kind: 'note', text: '정 원장님은 예약을 달력에 연필로 씀. 지울 수 있어서 좋다고. 앱은 못 지울 것 같아서 무섭대' },
    { at: '2026-02-02T10:20:00+09:00', kind: 'note', text: 'Goal for the year: 1,000 salons. Win Seoul first, then the US. English-first product from day one' },
    { at: '2026-02-14T22:00:00+09:00', kind: 'voice', transcript: '오늘 데모했는데 원장님이 기능 말고 저 머리부터 잘라 주셨어요. 한 시간 동안 얘기 들었는데 그게 오늘 제일 좋았어요. 노쇼보다 단골이 말없이 안 오는 게 더 무섭다고.' },
    { at: '2026-03-05T01:40:00+09:00', kind: 'note', text: '투자자 미팅. 시장이 작지 않냐고 해서 미국 얘기만 삼십 분 함. 나오는데 내가 한 말 같지가 않았음' },
    { at: '2026-03-22T18:10:00+09:00', kind: 'screenshot', words: '“We don’t want more customers. We want the same ones to stay.”', scene: 'A tweet from a barbershop owner in Portland, 12 likes.' },
    { at: '2026-04-11T11:15:00+09:00', kind: 'note', text: '기능 요청 87개. 다 적어놨는데 원장님이 직접 말한 건 6개뿐이고 나머지는 우리가 상상한 거' },
    { at: '2026-04-30T23:30:00+09:00', kind: 'note', text: '첫 직원 뽑음. 내가 일을 주는 사람이 됐는데 뭘 줘야 할지 매일 아침에 정함' },
    { at: '2026-05-17T14:00:00+09:00', kind: 'link', url: 'https://example.com/slow-shop', title: '40년 된 이발소가 전화를 안 받는 이유', excerpt: '손님이 의자에 앉아 있을 때는 전화를 안 받는다. 앞에 있는 사람이 먼저다. 그래도 자리가 비는 날이 없다.' },
    { at: '2026-06-09T00:50:00+09:00', kind: 'note', text: '엄마 머리 염색 해드리기로 한 거 두 달째 미룸' },
    { at: '2026-06-28T09:45:00+09:00', kind: 'note', text: 'Told the team: say no to anything that is not booking. Same afternoon I promised 정 원장님 a birthday reminder' },
    { at: '2026-07-15T21:20:00+09:00', kind: 'note', text: '생일 알림 기능 쓰는 곳이 예약 기능 쓰는 곳보다 많아짐. 정 원장님이 옆 가게에도 알려줌' },
    { at: '2026-08-03T16:30:00+09:00', kind: 'screenshot', words: 'MoM growth 4% / churn 0.8%', scene: '대시보드 캡처. growth에 물음표가 손글씨로 적혀 있음.' },
    { at: '2026-08-21T22:40:00+09:00', kind: 'note', text: 'Investor update draft: 4%를 어떻게 좋게 쓰지. churn 얘기는 한 줄만 씀' },
    { at: '2026-09-12T08:20:00+09:00', kind: 'link', url: 'https://example.com/founder-mode-rest', title: 'The founder who closed on Mondays', excerpt: 'Revenue went down two percent. Nobody quit that year. She said the hard part was telling people she was closed.' },
    { at: '2026-10-05T19:00:00+09:00', kind: 'note', text: '런웨이 7개월. 원장님들한테 돈을 더 받는 얘기는 아무도 안 꺼냄. 나도' },
    { at: '2026-10-29T13:10:00+09:00', kind: 'voice', transcript: '정 원장님이 이거 얼마냐고, 자기는 두 배여도 쓴다고 했는데 내가 웃고 넘어갔어요. 왜 그랬지.' },
    { at: '2026-11-18T23:05:00+09:00', kind: 'note', text: 'US expansion deck v7. 미국 미용실은 아직 한 군데도 안 가봄' },
    { at: '2026-12-15T07:40:00+09:00', kind: 'note', text: '내년 목표 쓰려다가 작년 목표 다시 봄. 1,000 salons. 지금 212' },
  ],
};
const noa: LinePerson = {
  id: 'noa', name: 'Noa', locale: 'en-US', sketch: 'Saves pictures and links, almost never types. Junior set designer.',
  saves: [
    { at: '2026-08-04T20:00:00Z', kind: 'screenshot', words: 'none', scene: 'A stairwell in an apartment block, one lamp left on at the landing, a pair of shoes outside a door.' },
    { at: '2026-08-19T21:30:00Z', kind: 'link', url: 'https://example.com/ozu-hallways', title: 'Why Ozu films the hallway after everyone has left it', excerpt: 'The empty room is not a pause. It is where the audience finally feels what was said in it.' },
    { at: '2026-09-06T18:10:00Z', kind: 'screenshot', words: 'STRIKE BY 6AM. EVERYTHING GOES IN THE SKIP.', scene: 'A call sheet taped to a flat on a theatre stage.' },
    { at: '2026-09-07T05:50:00Z', kind: 'screenshot', words: 'none', scene: 'A skip full of painted wooden walls and a small handmade window frame on top, early light.' },
    { at: '2026-09-29T22:15:00Z', kind: 'link', url: 'https://example.com/tenement-museum', title: 'The museum that kept the wallpaper', excerpt: 'Twenty layers were found on one wall. The curators chose not to restore any of them.' },
    { at: '2026-10-17T19:40:00Z', kind: 'screenshot', text: 'mine', words: 'none', scene: 'A shelf holding eleven tiny model chairs made of card and wire, some broken.' },
    { at: '2026-11-02T23:00:00Z', kind: 'screenshot', words: 'Assistant Designer, touring production. 14 months, 31 cities. Apply by Jan 9.', scene: 'A job post on a theatre jobs board.' },
    { at: '2026-11-25T17:25:00Z', kind: 'link', url: 'https://example.com/lease-tips', title: 'Signing your first two year lease: what to ask', excerpt: 'Ask who fixes the heat. Ask if you may paint. Most people never ask if they may paint.' },
    { at: '2026-12-12T20:45:00Z', kind: 'screenshot', words: 'none', scene: 'A rented white living room with nothing on the walls and three paint sample cards held up to one corner.' },
  ],
};

const taeo: LinePerson = {
  id: 'taeo', name: '태오', locale: 'ko-KR', sketch: '대학교 1학년, 컴퓨터공학. 밴드 동아리와 알고리즘 공부.',
  saves: [
    { at: '2026-09-04T22:30:00+09:00', kind: 'note', text: '동아리 박람회에서 베이스 쳐본 적 있다고 거짓말함. 다음 주에 오디션' },
    { at: '2026-09-11T00:20:00+09:00', kind: 'note', text: '유튜브로 베이스 6일 배움. 손가락 물집. 이상하게 이건 안 미룸' },
    { at: '2026-09-18T15:00:00+09:00', kind: 'screenshot', words: '백준 1일차 ✅ 2일차 ✅ 3일차', scene: '메모 앱 체크리스트 캡처. 3일차부터 30일차까지 비어 있음.' },
    { at: '2026-09-30T21:10:00+09:00', kind: 'note', text: '합주 처음. 내가 틀려도 드럼이 기다려줌. 혼자 칠 때는 몰랐던 거' },
    { at: '2026-10-13T23:50:00+09:00', kind: 'link', url: 'https://example.com/study-streak', title: '연속 기록이 끊기면 왜 다 그만두게 될까', excerpt: '하루 빠진 사람과 사흘 빠진 사람의 차이는 의지가 아니라, 다음 날 누가 기다리고 있느냐였다.' },
    { at: '2026-10-25T02:00:00+09:00', kind: 'note', text: '알고리즘 과제 답지 봄. 이해는 됐는데 내 거 같지는 않음' },
    { at: '2026-11-06T20:40:00+09:00', kind: 'note', text: '선배가 코딩 스터디 같이 하자고 했는데 실력 좀 늘면 간다고 함' },
    { at: '2026-11-21T23:20:00+09:00', kind: 'note', text: '정기공연. 두 번 틀림. 아무도 모름. 드럼만 웃음' },
    { at: '2026-12-09T01:10:00+09:00', kind: 'note', text: '방학 계획: 백준 하루 두 문제. 혼자 도서관 9시' },
  ],
};
const priya: LinePerson = {
  id: 'priya', name: 'Priya', locale: 'en-US', sketch: 'Five saves. New manager, new city.',
  saves: [
    { at: '2026-11-22T01:10:00Z', kind: 'note', text: 'first week as a manager. fixed two of their tickets myself on saturday because it was faster' },
    { at: '2026-11-30T19:00:00Z', kind: 'link', url: 'https://example.com/tomatoes', title: 'Why you should stop watering your tomatoes every day', excerpt: 'Daily water keeps the roots at the surface. Skip days and they go down looking for it.' },
    { at: '2026-12-05T23:45:00Z', kind: 'note', text: 'Asked Leo how it was going. "good." asked again. "good." he had been stuck since tuesday' },
    { at: '2026-12-13T16:20:00Z', kind: 'screenshot', words: 'Your 1:1 with Leo was moved (3rd time)', scene: 'A calendar notification.' },
    { at: '2026-12-20T22:00:00Z', kind: 'note', text: 'my old boss never once told me she was unsure about anything. i only found out she was when she quit' },
  ],
};
const sora: LinePerson = {
  id: 'sora', name: '소라', locale: 'ko-KR', sketch: '사진과 링크만 저장하는 간호학과 학생. 글은 거의 안 씀.',
  saves: [
    { at: '2026-07-12T21:00:00+09:00', kind: 'screenshot', words: '3교대 근무표 7월 / N N N OFF E E', scene: '병원 실습 근무표 사진. OFF 칸에 형광펜.' },
    { at: '2026-07-30T05:40:00+09:00', kind: 'screenshot', words: 'none', scene: '새벽 병원 옥상에서 본 하늘. 난간에 믹스커피 종이컵.' },
    { at: '2026-08-16T20:10:00+09:00', kind: 'link', url: 'https://example.com/night-bakery', title: '새벽 3시에 여는 빵집', excerpt: '손님은 택시 기사, 간호사, 환경미화원. 사장님은 이 시간에 배고픈 사람은 다 아는 사람이라고 했다.' },
    { at: '2026-09-09T22:30:00+09:00', kind: 'screenshot', words: '환자분 성함보다 침대 번호를 먼저 외웠다', scene: '책 한 페이지 사진. 이 문장에 밑줄.' },
    { at: '2026-10-02T19:15:00+09:00', kind: 'screenshot', words: '305호 김OO님께서 전해 달라고 하셨어요: 이름 불러 줘서 고마웠어요', scene: '간호 스테이션 메모지 사진.' },
    { at: '2026-10-28T23:00:00+09:00', kind: 'link', url: 'https://example.com/abroad-nurse', title: '호주 간호사 준비, 영어 점수부터 비자까지', excerpt: '근무 시간당 환자 수가 법으로 정해져 있다. 한 사람과 이야기할 시간이 생겼다는 말이 가장 많았다.' },
    { at: '2026-11-19T18:20:00+09:00', kind: 'screenshot', words: '신규 간호사 1년 내 사직률 57%', scene: '뉴스 기사 캡처.' },
    { at: '2026-12-08T21:50:00+09:00', kind: 'screenshot', text: '붙었다', words: '○○대학병원 신규 간호사 최종 합격', scene: '합격 문자 캡처.' },
  ],
};
const jun: LinePerson = {
  id: 'jun', name: 'Jun', locale: 'en-US', sketch: 'Writes in English and Korean, moved to Toronto at 15, now 24. Eight saves.',
  saves: [
    { at: '2026-09-14T03:00:00Z', kind: 'note', text: '할머니 전화. 할 말이 "밥 먹었어"밖에 없어서 세 번 물어봄' },
    { at: '2026-09-27T01:30:00Z', kind: 'note', text: 'presented to 40 people today in English, not nervous at all. then ordered 국밥 in Korean and practiced it in my head first' },
    { at: '2026-10-10T22:00:00Z', kind: 'link', url: 'https://example.com/subtitle-translator', title: 'The subtitler who leaves one word untranslated', excerpt: 'She leaves it so the viewer knows there was something there. A perfect translation hides that anything was lost.' },
    { at: '2026-10-29T02:20:00Z', kind: 'screenshot', words: '가나다라 클래스 레벨 테스트 신청', scene: 'A Korean class sign-up page, level test date not chosen.' },
    { at: '2026-11-15T04:10:00Z', kind: 'note', text: 'cousin sent me a meme and i laughed before i understood it. then asked him to explain' },
    { at: '2026-11-28T20:00:00Z', kind: 'note', text: 'Grandma is 87. she tells the same story about the persimmon tree and every time i catch a bit more of it' },
    { at: '2026-12-14T03:40:00Z', kind: 'note', text: 'thought about recording the persimmon story. felt weird, like preparing for something. did not' },
    { at: '2026-12-22T01:00:00Z', kind: 'screenshot', words: 'YYZ → ICN Feb 11 $1,184', scene: 'A flight search, price alert turned on.' },
  ],
};

const existing = (id: string): LinePerson => { const found = personas.find(row => row.id === id); if (!found) throw new Error(`no persona ${id}`); return found; };
export const DEV_PEOPLE: readonly LinePerson[] = [minseo, yuna, yura, noa, ...['jiho', 'hana', 'maren', 'teo'].map(existing)];
export const HELD_OUT_PEOPLE: readonly LinePerson[] = [taeo, priya, sora, jun, ...['daniel', 'seoyeon', 'ines', 'rafa'].map(existing)];
/** Round two (2026-12-28): the first held-out eight have been read line by
 * line, so they are development people now. */
export const ROUND_TWO_DEV: readonly LinePerson[] = [...DEV_PEOPLE, ...HELD_OUT_PEOPLE];
