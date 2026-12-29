/** ORDINARY PEOPLE, FOR THE LINES OF A FILM. All invented: nobody's words, name or photo. */
import type { ReportSave } from '../../src/lib/report-lines.js';

export interface ReportPerson { key: string; who: string; saves: ReportSave[] }

const day = (month: number, date: number) => new Date(Date.UTC(2026, month - 1, date, 14));
const save = (id: string, at: [number, number], text: string, more: Partial<ReportSave> = {}): ReportSave => ({ id, savedAt: day(...at), text, ...more });
const photo = (id: string, image: string, words = 'none') => ({ photos: [{ id, reading: `Words: ${words}\nImage: ${image}` }] });

export const REPORT_PEOPLE: ReportPerson[] = [
  { key: 'seoi', who: 'A dozen inspirations, five photos', saves: [
    save('a1', [10, 4], '사람 많은 데는 좀 싫다'),
    save('a2', [11, 3], '마감 십 분 전 수영장. 물이 나만 기다린 것 같다', photo('pool', 'A photograph of an empty indoor swimming pool with lane ropes.')),
    save('a3', [11, 9], '놀이공원 폐장 음악 나오면 그때부터 좋음'),
    save('a4', [11, 24], '불 하나 켜 둔 빨래방\n누가 온다는 거잖아. 그래서 들어감', photo('wash', 'A photograph of a laundromat at night seen from the street.', '빨래방')),
    save('a5', [12, 14], '눈 오는데 자판기만 켜져 있었다', photo('vend', 'A photo of a red vending machine in the snow at night.')),
    save('a6', [12, 16], '사람 막 나간 데가 좋다'),
    save('a7', [12, 18], '밤 열한 시에 여는 꽃집 있으면 좋겠다'),
    save('a8', [12, 19], '종강 날 빈 강의실'),
    save('a9', [12, 21], '또 마감 손님', photo('receipt', 'A photograph of a cafe receipt on a wooden table.', '카페 모서리 영수증 2026-12-21 아이스 아메리카노 4,500 당근케이크 7,000 합계 11,500')),
    save('a10', [12, 22], '혼자 있고 싶어서 나왔다'),
    save('a11', [12, 23], '불 켜진 데가 있으면 꼭 들어가 본다'),
    save('a12', [12, 24], '', photo('desk', 'A photograph of a desk with an open laptop and a cup of coffee.')),
  ] },

  { key: 'woojin', who: 'Writes down sounds', saves: [
    save('b1', [10, 2], '기타 배워야지'),
    save('b2', [11, 17], '바람 불면 전깃줄도 운다', photo('wires', 'A photograph of power lines and a utility pole against a grey sky.')),
    save('b3', [11, 28], '공 하나 남은 체육관\n하나만 남으면 제일 크게 울린다', photo('gym', 'A photograph of a single basketball on an empty gym floor.')),
    save('b4', [12, 9], '할머니 밥솥이 드럼보다 낫다', photo('cook', 'A photo of a pressure cooker steaming on a gas stove.')),
    save('b5', [12, 12], '악기 없는 곡 만들고 싶다'),
    save('b6', [12, 15], '벨 눌렀는데 아무도 안 내린 버스', photo('river', 'A photograph of blurred city lights through a wet bus window at night.')),
    save('b7', [12, 18], '조용한 게 제일 좋다'), save('b8', [12, 19], '조용하면 뭐라도 튼다'),
  ] },

  { key: 'minjae', who: 'Short lines and typos, no photo', saves: [
    save('c1', [12, 1], '졸려'), save('c2', [12, 2], 'ㅋㅋㅋㅋ'), save('c3', [12, 5], '국밥은 혼자 먹어야됨ㅋㅋ'), save('c4', [12, 8], '왜 3층 자판기만 맨날 고장임'),
    save('c5', [12, 11], '버스 맨뒷자리가 젤 따뜻하다'), save('c6', [12, 15], '좋은 하루'), save('c7', [12, 20], '어제 산 장갑 한짝 또 일어버림'),
  ] },

  { key: 'harin', who: 'No photo', saves: [
    save('d1', [10, 20], '회의 때 말 안 하는 게 편하다'), save('d2', [11, 30], '질문 하나 하고 하루종일 기분 좋았음'),
    save('d3', [12, 3], '도서관 4층 창가 자리는 오후 3시가 제일 따뜻'), save('d4', [12, 9], '동네 책방 열면 의자는 두 개만 둘래'), save('d5', [12, 13], '연필 깎는 소리 좋아하는 사람 나 말고 또 있나'),
  ] },

  { key: 'doyun', who: 'One photo, two inspirations', saves: [
    save('e1', [12, 20], '학교 뒤 계단이 노을 제일 늦게 짐', photo('wires', 'A photograph of a utility pole against an evening sky.')), save('e2', [12, 22], '맑음'),
  ] },

  { key: 'jia', who: 'Only links', saves: [
    save('f1', [12, 2], 'https://example.com/kitchen-for-one'), save('f2', [12, 9], 'https://example.com/%EC%9E%91%EC%9D%80-%EB%B6%80%EC%97%8C'), save('f3', [12, 15], '작은 부엌이 좋은 이유 10가지 https://example.com/a'),
  ] },

  { key: 'yuna', who: 'A picture of a chat, a friend by name', saves: [
    save('g1', [12, 1], '이거 보고 한참 웃음', photo('chat', 'A screenshot of a chat conversation in a messaging app.', '야 너 진짜 그럴 거야? ㅋㅋㅋ 내일 봐')),
    save('g3', [12, 8], '서연이가 만든 목도리 너무 예쁨', photo('friend', 'A photograph of a young woman wearing a knitted scarf.')),
    save('g4', [12, 12], '뜨개질은 틀리면 다 풀어도 되는 게 좋다'), save('g5', [12, 17], '실 고르는 데만 두 시간', photo('desk', 'A photograph of balls of yarn on a desk.')), save('g6', [12, 20], '언젠가 내 이름표 달린 목도리 팔고 싶다'),
  ] },

  { key: 'eunsu', who: 'A hard winter, and ordinary days in it', saves: [
    save('h1', [11, 2], '할아버지 장례식 끝나고 먹은 국수가 자꾸 생각난다', photo('noodle', 'A photograph of a bowl of noodles.')), save('h2', [11, 20], '병원 복도 의자는 왜 다 초록색일까'), save('h3', [12, 1], '요즘 잠이 안 와서 새벽에 식빵 굽는다'),
    save('h4', [12, 10], '첫 식빵은 옆집 문고리에 걸어 둠'), save('h5', [12, 18], '반죽은 재촉하면 티가 난다'),
  ] },

  { key: 'noa', who: 'English, long lines', saves: [
    save('i1', [10, 1], 'I should learn to talk to people at parties'), save('i2', [11, 12], 'the florist let me stay after closing and sweep', photo('vend', 'A photograph of a lit shop front at night.')),
    save('i3', [11, 28], 'Best conversations happen while someone is putting chairs on tables', photo('gym', 'A photograph of an empty hall with stacked chairs.')), save('i4', [12, 6], 'I want to run a kitchen that opens when the others close'),
    save('i5', [12, 11], 'I came home early to be alone'), save('i6', [12, 12], 'left the door open in case anyone came by'),
  ] },
];
