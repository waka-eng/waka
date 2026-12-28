/**
 * THE SECOND HELD-OUT SET (goal: docs/goals/lines-worth-reading.md, round two).
 *
 * Twelve invented people, six writing in Korean and six in English, written
 * and committed before any round two instruction existed. Four are thin (three
 * to five saves), two save only links, two save only pictures, and most type
 * the way people do: half sentences, no capitals, a word and nothing else.
 * None is taken from, or modelled on, a real account.
 *
 * MEASURED ONCE. If a line type misses its target here, this set becomes
 * development material and a new one is written.
 */
import type { LinePerson } from './index.js';

const S = (at: string, text: string) => ({ at, kind: 'note' as const, text });
const P = (at: string, scene: string, words = 'none', text?: string) => ({ at, kind: 'screenshot' as const, scene, words, ...(text ? { text } : {}) });
const L = (at: string, slug: string, title: string, excerpt: string, text?: string) => ({ at, kind: 'link' as const, url: `https://example.com/${slug}`, title, excerpt, ...(text ? { text } : {}) });

export const ROUND_TWO_HELD_OUT: readonly LinePerson[] = [
  { id: 'haneul', name: '하늘', locale: 'ko-KR', sketch: '대학교 1학년, 저장 세 개.', saves: [
    S('2026-12-11T00:40:00+09:00', '교수님이 질문 있냐고 했는데 아무도 안 함. 나도 있었는데'),
    S('2026-12-16T18:20:00+09:00', '과외 학생이 "쌤 이건 왜 그래요?" 백번 물어봄 ㅋㅋ 귀찮은데 좀 부럽'),
    S('2026-12-22T23:05:00+09:00', '계절학기 신청함 철학 입문. 출석 20 토론 40'),
  ] },
  { id: 'doyoon', name: '도윤', locale: 'ko-KR', sketch: '카페 바리스타, 스물일곱.', saves: [
    S('2026-10-04T23:10:00+09:00', '단골 할머니 오늘도 라떼 우유 많이. 이름은 모름'),
    S('2026-10-15T22:00:00+09:00', '사장님이 내년에 2호점 낸다고 나보고 맡아볼래 하심. 생각해본다고 함'),
    P('2026-10-29T15:30:00+09:00', '손글씨 레시피 노트. 물 온도와 초가 빼곡하고 여러 번 고쳐 씀.', '92도 28초 → 신맛 / 93도 30초 → 이거'),
    S('2026-11-12T01:15:00+09:00', '형이 언제까지 알바할거냐고. 알바 아닌데'),
    L('2026-11-23T10:00:00+09:00', 'one-seat-bar', '여덟 자리만 두는 커피 바', '자리를 늘리자는 말을 매년 듣는다. 늘리면 손님 얼굴을 못 외운다고 했다.'),
    S('2026-12-09T23:50:00+09:00', '신입한테 스팀 가르쳐줌. 내 노트 보여줬더니 사진 찍어감. 기분 이상하게 좋았음'),
    S('2026-12-20T21:30:00+09:00', '2호점 자리 봤는데 엄청 큼. 40석'),
  ] },
  { id: 'eunji', name: '은지', locale: 'ko-KR', sketch: '링크만 저장하는 직장인 삼 년 차.', saves: [
    L('2026-08-20T08:10:00+09:00', 'quiet-meeting', '회의에서 말 안 하는 사람이 제일 많이 아는 이유', '발언량과 정보량을 비교했더니 거꾸로였다. 다만 아무도 그 사람에게 묻지 않았다.'),
    L('2026-09-13T22:40:00+09:00', 'pottery-class', '성수동 물레 원데이 클래스 후기', '처음 만든 그릇은 거의 다 주저앉는다. 선생님은 그걸 다시 뭉쳐서 쓴다고 했다.'),
    L('2026-10-06T12:15:00+09:00', 'memo-to-boss', '상사에게 한 장으로 말하는 법', '말로 하면 끊기는 사람은 먼저 써서 보내라. 첫 줄에 원하는 결정을 적는다.'),
    L('2026-11-02T23:30:00+09:00', 'resign-letter', '퇴사하고 도자기 공방 차린 지 2년, 솔직한 정산', '첫해 수입은 전 직장의 3분의 1. 수업이 없으면 못 버텼다. 그릇은 수업이 끝난 밤에 만든다.'),
    L('2026-12-01T07:50:00+09:00', 'four-day-week', '주 4일 신청서, 이렇게 써서 통과됐어요', '빠지는 하루에 무슨 일이 멈추는지 먼저 적었다. 멈추는 일이 생각보다 없었다.'),
    L('2026-12-19T22:10:00+09:00', 'kiln-share', '가마 없이 도자기 굽기: 공동 가마 쓰는 곳 정리', '한 칸에 만 오천 원. 초벌 재벌 따로 예약.'),
  ] },
  { id: 'junho', name: '준호', locale: 'ko-KR', sketch: '사진만 저장하는 대학원생.', saves: [
    P('2026-07-08T19:40:00+09:00', '연구실 창문으로 보이는 운동장. 아이들이 축구를 하고 있음.'),
    P('2026-08-02T14:20:00+09:00', '화이트보드에 수식이 가득하고 구석에 작은 고양이 낙서.', '지우지 마시오'),
    P('2026-09-17T23:55:00+09:00', '논문 초고 화면. 제목 칸이 비어 있음.', 'Title: (나중에) / 3장 수정 14차'),
    P('2026-10-11T16:00:00+09:00', '초등학교 과학 축제 부스. 아이들이 드라이아이스 앞에 몰려 있음.', '진짜 과학자랑 이야기해요'),
    P('2026-10-11T18:30:00+09:00', '색연필로 그린 감사 카드. 흰 가운 입은 사람이 웃고 있음.', '선생님 구름은 왜 안 떨어져요?'),
    P('2026-11-26T10:05:00+09:00', '메일 화면 캡처.', '투고하신 원고는 독자층이 좁아 게재가 어렵습니다'),
    P('2026-12-18T21:15:00+09:00', '동네 과학관 채용 공고.', '전시 해설 및 어린이 프로그램 기획 / 경력 무관 / 1월 15일까지'),
  ] },
  { id: 'mirae', name: '미래', locale: 'ko-KR', sketch: '고3 수험생에서 막 벗어난 사람. 말이 짧다.', saves: [
    S('2026-11-20T02:00:00+09:00', '끝남'),
    S('2026-11-24T15:40:00+09:00', '하루종일 잠. 뭐하지'),
    S('2026-12-02T23:20:00+09:00', '아빠 가게 도와줌. 메뉴판 글씨 내가 다시 씀. 손님이 예쁘다고'),
    P('2026-12-13T20:00:00+09:00', '손으로 쓴 떡볶이집 메뉴판 사진. 글씨가 둥글고 가격 옆에 작은 그림.', '떡볶이 4.0 / 튀김 3.0 / 오늘은 순대가 맛있음'),
    S('2026-12-24T01:10:00+09:00', '원서 어디 쓰지 다들 경영 쓰라는데'),
  ] },
  { id: 'sunhee', name: '선희', locale: 'ko-KR', sketch: '예순셋, 딸이 앱을 깔아 줌.', saves: [
    S('2026-09-05T06:10:00+09:00', '새벽 수영 등록. 물이 무서운데 등록부터'),
    S('2026-09-28T07:30:00+09:00', '아직도 벽 잡고 있다. 옆 레인 언니가 자기는 일년 걸렸대'),
    S('2026-10-19T20:00:00+09:00', '딸이 제주 가자는데 바다는 구경만 한다고 했다'),
    P('2026-11-07T07:45:00+09:00', '수영장 거울 앞에서 수경 쓴 두 사람이 브이를 하고 있음.', '기초반 수료'),
    S('2026-11-29T21:20:00+09:00', '남편 떠나고 저녁이 길다. 국을 자꾸 많이 끓임'),
    S('2026-12-15T08:00:00+09:00', '옆 레인 언니도 혼자 산단다. 수영 끝나고 맨날 편의점 커피'),
    S('2026-12-23T19:10:00+09:00', '손 놓고 네 번 저었다!!'),
  ] },
  { id: 'marcus', name: 'Marcus', locale: 'en-US', sketch: 'Night shift warehouse lead. Three saves.', saves: [
    S('2026-12-08T11:20:00Z', 'redid the pick path on paper on my break. saves like 9 min a round'),
    S('2026-12-14T12:05:00Z', 'new kid asked why we go aisle 4 before 2. told him thats just how its done'),
    S('2026-12-21T10:50:00Z', 'day manager got employee of the quarter lol'),
  ] },
  { id: 'lena', name: 'Lena', locale: 'en-US', sketch: 'Freelance illustrator, new parent.', saves: [
    S('2026-07-19T04:10:00Z', '4am. drew the lamp with one hand while feeding him. its kind of good?'),
    L('2026-08-11T21:00:00Z', 'rates-2026', 'What illustrators actually charge', 'Most people who answered had not raised a rate in three years. Those who did lost one client on average, and it was the one they complained about.'),
    S('2026-09-02T22:30:00Z', 'said yes to the bank job again. beige people pointing at charts'),
    P('2026-09-30T05:00:00Z', 'A page of small quick ink drawings: a lamp, a bottle, a tiny foot, a window with one light on.', 'none', 'all from this month, all before 5'),
    S('2026-10-22T19:45:00Z', 'mom asked when im "getting back to work". i sent 3 invoices last week??'),
    S('2026-11-16T23:10:00Z', 'bank wants 12 more. same as before. they pay on time tho'),
    S('2026-12-12T05:20:00Z', 'he grabbed the pen. line across the whole page. kept it'),
  ] },
  { id: 'omar', name: 'Omar', locale: 'en-US', sketch: 'Only saves links. Physics teacher.', saves: [
    L('2026-08-14T16:00:00Z', 'wrong-answers', 'I grade the wrong answers first', 'A teacher in Leeds reads the most common mistake aloud and asks the class who can defend it. Attendance went up.'),
    L('2026-09-20T20:30:00Z', 'bridge-collapse', 'The student who found the flaw in the tower', 'She called the engineer to ask about her homework. He checked his numbers that weekend and found she was right to ask.'),
    L('2026-10-25T18:15:00Z', 'phone-ban', 'Our school banned phones. Here is what happened at lunch', 'The first week was silent. By the third the chess boards had run out.'),
    L('2026-11-30T21:40:00Z', 'department-head', 'What nobody tells you about becoming head of department', 'You teach two fewer classes. Most people I asked said they missed the classes.', 'hm'),
    L('2026-12-17T19:05:00Z', 'garage-physics', 'Saturday garage physics', 'He opened his garage door and put out a sign. Eleven kids came. No curriculum, just things to break.'),
  ] },
  { id: 'tess', name: 'Tess', locale: 'en-US', sketch: 'Only saves pictures. Just moved back to her home town.', saves: [
    P('2026-06-21T00:30:00Z', 'A closed roller rink with a faded sign, weeds in the parking lot.', 'SKATELAND  since 1978  FOR LEASE'),
    P('2026-07-15T23:00:00Z', 'An old photo of two girls on roller skates, one falling, both laughing.', 'none'),
    P('2026-08-30T18:20:00Z', 'A town hall notice board, one flyer.', 'Teens: nothing to do? Tell us. Wed 6pm'),
    P('2026-10-02T14:45:00Z', 'A laptop open to a remote job dashboard, next to a cold coffee.', '14 meetings this week'),
    P('2026-11-10T01:15:00Z', 'A pair of worn roller skates on a kitchen table with new laces beside them.', 'none'),
    P('2026-12-16T22:00:00Z', 'A text message.', 'Skateland guy says he would do month to month if someone just wants to try'),
  ] },
  { id: 'kofi', name: 'Kofi', locale: 'en-US', sketch: 'Nursing home cook and amateur choir singer.', saves: [
    S('2026-08-08T20:00:00Z', 'mr adeyemi wouldnt eat again. sat w him. he talked about jollof for 20 min'),
    S('2026-08-29T21:15:00Z', 'made it off menu. he cried a bit. ate all of it'),
    S('2026-09-26T23:30:00Z', 'choir: the altos carry the whole thing and nobody claps for altos'),
    P('2026-10-18T17:00:00Z', 'A printed weekly menu on a wall, every week the same.', 'MON chicken TUE pasta WED fish THU chicken'),
    S('2026-11-13T22:40:00Z', 'supervisor says menu is set by head office. ok'),
    S('2026-12-05T21:50:00Z', 'mrs lindqvist wrote down her cabbage rolls for me. shaky handwriting. 2 pages'),
    S('2026-12-20T23:05:00Z', 'thats 6 recipes now in the drawer'),
  ] },
  { id: 'iris', name: 'Iris', locale: 'en-US', sketch: 'College senior. Four saves.', saves: [
    S('2026-11-28T03:00:00Z', 'everyone has a job lined up. i have a spreadsheet of jobs'),
    S('2026-12-06T18:30:00Z', 'fixed the campus radio transmitter w duct tape & a coat hanger. on air in 11 min. felt like a god'),
    L('2026-12-13T20:20:00Z', 'field-engineer', 'A day with a broadcast field engineer', 'You drive to a hill, something is broken, forty thousand people cannot hear anything, and then they can.'),
    S('2026-12-22T04:40:00Z', 'career center lady said my resume needs "leadership". deleted the radio thing to make room'),
  ] },
];
