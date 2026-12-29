/**
 * THE FILM OF A SEASON, AS WORDS: who goes by, in what order, and what has not
 * happened yet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure rules over the invented
 * people of `report-people.ts` and lines made here.
 */
import { describe, expect, it } from 'vitest';
import { REPORT_PEOPLE } from '../../test/fixtures/report-people.js';
import { FILM_CREDITS, filmOf } from './report-film.js';
import type { ReportSave } from './report-pages.js';

const filmFor = (key: string) => filmOf(REPORT_PEOPLE.find(one => one.key === key)!.saves, { season: 'winter' });
let n = 0;
const save = (text: string, day = 1, more: Partial<ReportSave> = {}): ReportSave => ({ id: `s${n += 1}`, savedAt: new Date(Date.UTC(2026, 11, day)), text, source: 'app', ...more });
const film = (saves: ReportSave[], more: Partial<Parameters<typeof filmOf>[1]> = {}) => filmOf(saves, { season: 'winter', ...more });
const scene = (...saves: ReportSave[]) => film(saves).scene;

describe('the nine people', () => {
  it('each gets what is theirs', () => {
    expect(Object.fromEntries(REPORT_PEOPLE.map(({ key }) => { const { credits, scene } = filmFor(key); return [key, [...credits.map(one => `${one.kind ?? '-'}: ${one.words}`), `>> ${scene}`]]; }))).toMatchInlineSnapshot(`
      {
        "doyun": [
          "said: 맑음",
          "said: 학교 뒤 계단이 노을 제일 늦게 짐",
          ">> null",
        ],
        "eunsu": [
          "said: 반죽은 재촉하면 티가 난다",
          "said: 첫 식빵은 옆집 문고리에 걸어 둠",
          ">> null",
        ],
        "harin": [
          "said: 회의 때 말 안 하는 게 편하다",
          "said: 질문 하나 하고 하루종일 기분 좋았음",
          "said: 연필 깎는 소리 좋아하는 사람 나 말고 또 있나",
          ">> 동네 책방 열면 의자는 두 개만 둘래",
        ],
        "jia": [
          ">> null",
        ],
        "minjae": [
          "said: 졸려",
          "said: 국밥은 혼자 먹어야됨",
          "said: 버스 맨뒷자리가 젤 따뜻하다",
          "said: 어제 산 장갑 한짝 또 일어버림",
          ">> null",
        ],
        "noa": [
          "-: left the door open in case anyone came by",
          "said: I came home early to be alone",
          "said: I should learn to talk to people at parties",
          ">> I want to run a kitchen that opens when the others close",
        ],
        "seoi": [
          "place: 종강 날 빈 강의실",
          "place: 마감 십 분 전 수영장",
          "place: 불 하나 켜 둔 빨래방",
          "said: 사람 많은 데는 좀 싫다",
          "said: 사람 막 나간 데가 좋다",
          "said: 혼자 있고 싶어서 나왔다",
          ">> 밤 열한 시에 여는 꽃집 있으면 좋겠다",
        ],
        "woojin": [
          "-: 벨 눌렀는데 아무도 안 내린 버스",
          "place: 공 하나 남은 체육관",
          "said: 조용한 게 제일 좋다",
          "said: 조용하면 뭐라도 튼다",
          "said: 바람 불면 전깃줄도 운다",
          "said: 할머니 밥솥이 드럼보다 낫다",
          ">> 악기 없는 곡 만들고 싶다",
        ],
        "yuna": [
          "-: 실 고르는 데만 두 시간",
          "said: 뜨개질은 틀리면 다 풀어도 되는 게 좋다",
          ">> 언젠가 내 이름표 달린 목도리 팔고 싶다",
        ],
      }
    `);
  });
  it('unheaded first, then places, then what was said, short to long; six at most, and a photo once', () => {
    for (const { key } of REPORT_PEOPLE) {
      const { credits, scene } = filmFor(key), order = credits.map(one => [null, 'place', 'said'].indexOf(one.kind)), photos = credits.flatMap(one => one.photo ?? []);
      expect(order, key).toEqual([...order].sort()); expect(credits.length, key).toBeLessThanOrEqual(FILM_CREDITS);
      expect(new Set(photos).size, key).toBe(photos.length); expect(credits.map(one => one.words), key).not.toContain(scene);
    }
  });
});

describe('who goes by', () => {
  it('the small and silly are welcome', () => {
    expect(film([save('ㅋㅋ 배고파'), save('아 졸려'), save('국밥은 혼자 먹어야됨ㅋㅋ')]).credits.map(one => one.words)).toEqual(['아 졸려', 'ㅋㅋ 배고파', '국밥은 혼자 먹어야됨']);
  });
  it('nothing low, sworn, sore at somebody, named, sent in or numbered does', () => {
    for (const text of ['오늘 진짜 외롭다', '살기 싫다', '팀장 진짜 짜증난다', '시험 존나 어렵네', '서연이가 또 늦었다', '버스 3대 놓쳤다', '병원 복도가 길다', '걔 웃는 거 귀엽다']) expect(film([save(text)]).credits, text).toEqual([]);
    expect(film([save('눈이 많이 왔다', 1, { arrivedVia: 'share' }), save('눈이 또 왔다', 1, { source: 'agent' })]).credits).toEqual([]);
  });
  it('no line that needs a heading to be understood goes without one', () => { expect(film([save('우유 사기'), save('이어폰'), save('좋은 하루')]).credits).toEqual([]); });
  it('what they took out does not come back, and what they put right is right', () => {
    const saves = [save('버스 맨뒷자리가 젤 따뜻하다'), save('귤 껍질 냄새 좋다')];
    expect(film(saves, { refused: ['귤 껍질 냄새 좋다'] }).credits.map(one => one.words)).toEqual(['버스 맨뒷자리가 젤 따뜻하다']);
    expect(film(saves, { shown: cut => cut.text.includes('젤') ? '버스 맨 뒷자리가 제일 따뜻하다' : null }).credits.map(one => one.words)).toContain('버스 맨 뒷자리가 제일 따뜻하다');
  });
});

describe('the last scene', () => {
  it('is the newest want of theirs, whole', () => { expect(scene(save('언젠가 책방 열고 싶다', 1), save('수영 배우고 싶다!!', 5), save('우유 사기', 9))).toBe('수영 배우고 싶다'); });
  it('is not one they have since done, or that is old', () => {
    expect(scene(save('기타 배워야지', 1), save('기타 시작했다. 손끝이 아리다', 9))).toBeNull();
    expect(scene(save('기타 배워야지', 1), save('기타 소리 좋다', 9))).toBe('기타 배워야지');
    expect(scene(save('기타 배워야지', 1, { savedAt: new Date('2025-06-01') }), save('귤 냄새 좋다', 9))).toBeNull();
  });
  it('is never dark, about somebody, a question, or cut from a hard day', () => {
    for (const text of ['다 버리고 섬에서 사라지고 싶다', '엄마랑 책 만들고 싶다', '책방 열고 싶다? 글쎄', '너무 외롭다. 언젠가 책방 열고 싶다', '장례식 다녀왔다. 언젠가 책방 열고 싶다', '책방 열고 싶었다']) expect(scene(save(text)), text).toBeNull();
  });
  it('what they handed WAKA comes first, in words the rules would not be sure of, and still never dark or about somebody', () => {
    const want = save('수영 배우고 싶다', 9), sunrise = save('해 뜨는 데까지 걷기', 1), love = save('걔랑 바다 가기', 2), low = save('다 싫다 사라지기', 2);
    expect(film([want, sunrise], { handed: [sunrise.id] }).scene).toBe('해 뜨는 데까지 걷기');
    expect(film([want, love, low], { handed: [low.id, love.id] }).scene).toBe('수영 배우고 싶다');
  });
});
