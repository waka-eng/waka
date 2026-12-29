/**
 * THE LINES THEY MAY PICK FOR THE FILM OF THEIR SEASON.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure rules over the invented
 * people of `report-people.ts` and lines made here.
 */
import { describe, expect, it } from 'vitest';
import { REPORT_PEOPLE } from '../../test/fixtures/report-people.js';
import { holdsChat } from '../../../web/src/lib/chat-lines.js';
import { CHATS, NOT_CHATS } from '../../test/fixtures/chats.js';
import { linesToPick, photoIssue, pressed, REPORT_LINES_OFFERED, REPORT_LINES_OF_ONE, untouchable, type ReportSave } from './report-lines.js';

let n = 0;
const save = (text: string, day = 1, more: Partial<ReportSave> = {}): ReportSave => ({ id: `s${n += 1}`, savedAt: new Date(Date.UTC(2026, 11, day)), text, ...more });
const words = (...saves: ReportSave[]) => linesToPick(saves).map(one => one.words);
const wants = (...saves: ReportSave[]) => linesToPick(saves).filter(one => one.want).map(one => one.words);

it('each of the nine gets what is theirs', () => {
  expect(Object.fromEntries(REPORT_PEOPLE.map(({ key, saves }) => [key, linesToPick(saves).map(one => `${one.want ? '>> ' : ''}${one.kind ?? '-'}: ${one.words}${one.photo ? ` (${one.photo})` : ''}${one.ask ? ' ?' : ''}`)]))).toMatchInlineSnapshot(`
    {
      "doyun": [
        "said: 학교 뒤 계단이 노을 제일 늦게 짐 (wires)",
        "said: 맑음",
      ],
      "eunsu": [
        "said: 반죽은 재촉하면 티가 난다",
        "said: 첫 식빵은 옆집 문고리에 걸어 둠",
      ],
      "harin": [
        ">> said: 동네 책방 열면 의자는 두 개만 둘래",
        "said: 회의 때 말 안 하는 게 편하다",
        "said: 질문 하나 하고 하루종일 기분 좋았음",
        "said: 연필 깎는 소리 좋아하는 사람 나 말고 또 있나",
      ],
      "jia": [],
      "minjae": [
        "said: 국밥은 혼자 먹어야됨",
        "said: 버스 맨뒷자리가 젤 따뜻하다",
        "said: 졸려",
        "said: 어제 산 장갑 한짝 또 일어버림",
      ],
      "noa": [
        ">> said: I want to run a kitchen that opens when the others close",
        "said: I came home early to be alone",
        "said: I should learn to talk to people at parties",
        "-: left the door open in case anyone came by",
      ],
      "seoi": [
        ">> said: 밤 열한 시에 여는 꽃집 있으면 좋겠다",
        "place: 불 하나 켜 둔 빨래방 (wash)",
        "place: 마감 십 분 전 수영장 (pool)",
        "place: 종강 날 빈 강의실",
        "said: 사람 막 나간 데가 좋다",
        "said: 사람 많은 데는 좀 싫다",
        "said: 혼자 있고 싶어서 나왔다",
        "said: 눈 오는데 자판기만 켜져 있었다 (vend)",
        "said: 불 켜진 데가 있으면 꼭 들어가 본다",
        "said: 놀이공원 폐장 음악 나오면 그때부터 좋음",
        "said: 누가 온다는 거잖아 (wash)",
        "said: 물이 나만 기다린 것 같다 (pool)",
      ],
      "woojin": [
        ">> said: 악기 없는 곡 만들고 싶다",
        ">> said: 기타 배워야지",
        "place: 공 하나 남은 체육관 (gym)",
        "said: 바람 불면 전깃줄도 운다 (wires)",
        "said: 조용하면 뭐라도 튼다",
        "said: 할머니 밥솥이 드럼보다 낫다 (cook)",
        "said: 조용한 게 제일 좋다",
        "-: 벨 눌렀는데 아무도 안 내린 버스 (river)",
        "said: 하나만 남으면 제일 크게 울린다 (gym)",
      ],
      "yuna": [
        ">> said: 언젠가 내 이름표 달린 목도리 팔고 싶다",
        "-: 실 고르는 데만 두 시간 (desk)",
        "said: 뜨개질은 틀리면 다 풀어도 되는 게 좋다",
        "said: 서연이가 만든 목도리 너무 예쁨 ?",
      ],
    }
  `);
});

describe('what may be picked', () => {
  it('is word for word theirs, few, and one of each inspiration before a second of any', () => {
    const saves = Array.from({ length: 40 }, (_, at) => save(['초록 의자', '빈 버스 뒷자리', '젖은 운동화', '귤 껍질 냄새', '느린 엘리베이터'][at % 5]! + ` ${'가나다라마바사아'[at >> 3]}${'골길집숲벽문창굴'[at & 7]}. 물 끓는 소리 ${'가나다라마바사아'[at >> 3]}${'골길집숲벽문창굴'[at & 7]}. 접힌 우산 ${'가나다라마바사아'[at >> 3]}${'골길집숲벽문창굴'[at & 7]}`));
    const lines = linesToPick(saves); expect(lines).toHaveLength(REPORT_LINES_OFFERED);
    expect(new Set(lines.map(one => one.from)).size).toBe(REPORT_LINES_OFFERED);
    for (const one of lines) expect(saves.find(had => had.id === one.from)!.text).toContain(one.words);
    const few = linesToPick(saves.slice(0, 3)); expect(few.filter(one => one.from === saves[0]!.id).length).toBeLessThanOrEqual(REPORT_LINES_OF_ONE);
  });
  it('the small and silly are welcome', () => { expect(words(save('ㅋㅋ 배고파'), save('아 졸려'), save('국밥은 혼자 먹어야됨ㅋㅋ')).sort()).toEqual(['ㅋㅋ 배고파', '국밥은 혼자 먹어야됨', '아 졸려'].sort()); });
  it('nothing of pain, nothing with a numeral, and nothing that needs a heading to be understood', () => {
    for (const text of ['오늘 진짜 외롭다', '살기 싫다', '팀장 진짜 짜증난다', '아빠한테 맞았다', '버스 3대 놓쳤다', '병원 복도가 길다', '우유 사기', '이어폰', '좋은 하루']) expect(words(save(text)), text).toEqual([]);
    expect(words(save('국수가 맛있었다. 장례식 끝나고 다 같이 먹었다.'))).toEqual([]);
    expect(words(save('초록 의자가 줄지어 있다', 1, { answers: [{ question: '어디였어?', answer: '엄마 수술하는 동안 앉아 있던 곳' }] }))).toEqual([]);
  });
  it('somebody by name comes last, marked, and never as a want', () => {
    const lines = linesToPick([save('서연이가 또 늦었다'), save('눈이 많이 왔다')]);
    expect(lines.map(one => [one.words, one.ask])).toEqual([['눈이 많이 왔다', null], ['서연이가 또 늦었다', 'someone']]);
  });
});

describe('whose words', () => {
  const ask = '혼자야, 밤이야? [사람 막 나간 데 / 불 켜진 창문]';
  it('an answer WAKA worded and they pressed is not theirs, and one they typed is', () => {
    expect(pressed({ question: ask, answer: '불 켜진 창문' })).toBe(true); expect(pressed({ question: ask, answer: '불 켜진' })).toBe(false); expect(pressed({ question: '왜 좋았어?', answer: '불 켜진 창문' })).toBe(false);
    expect(words(save('', 1, { answers: [{ question: ask, answer: '사람 막 나간 데' }] }))).toEqual([]);
    expect(words(save('', 1, { answers: [{ question: ask, answer: '물 끓는 소리가 좋다' }] }))).toEqual(['물 끓는 소리가 좋다']);
  });
  it('a pasted chat, with a person or an AI, gives nothing: no rule says which half is theirs', () => {
    for (const text of CHATS) {
      expect(holdsChat(text), text).toBe(true); expect(words(save(text)), text).toEqual([]);
      expect(words(save(`비 오는 날 옥상이 좋다. ${'그래서 그냥 걸었다. '.repeat(60)}\n${text}`)), `${text}, past where lines are cut from`).toEqual([]);
      expect(words(save('', 1, { answers: [{ question: ask, answer: text }] })), `${text}, as an answer`).toEqual([]);
    }
    for (const text of NOT_CHATS) expect(holdsChat(text), text).toBe(false);
  });
  it('nor does a quoted line or one inside quote marks', () => { expect(words(save('> 누가 한 말이 여기 있다'), save('"빵이 떨어지면 문을 닫는다"'))).toEqual([]); });
});

describe('a want that has not happened', () => {
  it('is whole, newest first, and before the rest', () => { expect(wants(save('언젠가 책방 열고 싶다', 1), save('수영 배우고 싶다!!', 5), save('우유 사기', 9))).toEqual(['수영 배우고 싶다', '언젠가 책방 열고 싶다']); });
  it('is not one they have since done, or that is old', () => {
    expect(wants(save('기타 배워야지', 1), save('기타 시작했다. 손끝이 아리다', 9))).toEqual([]);
    expect(wants(save('기타 배워야지', 1), save('기타 소리 좋다', 9))).toEqual(['기타 배워야지']);
    expect(wants(save('기타 배워야지', 1, { savedAt: new Date('2025-06-01') }), save('귤 냄새 좋다', 9))).toEqual([]);
  });
  it('is never dark, about somebody, or a question', () => {
    for (const text of ['다 버리고 섬에서 사라지고 싶다', '엄마랑 책 만들고 싶다', '책방 열고 싶다? 글쎄', '너무 외롭다. 언젠가 책방 열고 싶다', '장례식 다녀왔다. 언젠가 책방 열고 싶다', '책방 열고 싶었다']) expect(wants(save(text)), text).toEqual([]);
  });
});

describe('a photo that may go behind a line unasked', () => {
  const read = (reading: string | null) => photoIssue({ reading });
  it('is a photograph with nobody in it, no page of words, and no place of pain or worship', () => {
    expect(read('Words: none\nImage: A photograph of an empty indoor swimming pool.')).toBeNull();
    expect(read(null)).toBe('unread'); expect(read('Words: none\nImage: A screenshot of a chat in a messaging app.')).toBe('not_a_photo');
    expect(read('Words: none\nImage: A photograph of a young woman in a scarf.')).toBe('somebody'); expect(read('Words: none\nImage: A photograph of a hospital corridor.')).toBe('tender');
    expect(read('Words: 카페 모서리 영수증 아이스 아메리카노 당근케이크 합계 감사합니다 또 오세요\nImage: A photograph of a receipt.')).toBe('holds_words');
  });
  it('is not that of an inspiration that speaks of pain', () => { expect(untouchable(save('', 1, { photos: [{ id: 'p', reading: 'Words: 장례식장\nImage: A photograph of a sign.' }] }))).toBe(true); });
});
