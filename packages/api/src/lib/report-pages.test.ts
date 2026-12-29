/**
 * WHAT MAY STAND ON A PAGE SOMEBODY POSTS.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The people are invented
 * (`test/fixtures/report-people.ts`) and the rules are pure.
 */
import { describe, expect, it } from 'vitest';
import { REPORT_PEOPLE } from '../../test/fixtures/report-people.js';
import { lineIssue, namesSomeone, ownPhrases, photoIssue, settleReport, titleIssue, type ReportSave, type TitleIssue } from './report-pages.js';

const save = (id: string, text: string, more: Partial<ReportSave> = {}): ReportSave => ({ id, savedAt: new Date('2026-12-01T00:00:00Z'), text, source: 'app', ...more });
const held = (...saves: ReportSave[]) => new Map(saves.map(one => [one.id, one]));
const settled = (key: string) => { const { draft, saves, name, season, refused } = REPORT_PEOPLE.find(one => one.key === key)!; return settleReport({ draft, saves, name, season, ...(refused ? { refused } : {}) }); };
const wordsOf = (key: string) => JSON.stringify(settled(key).pages.map(one => one.page));

/* A shelf the twenty titles below are tried against. */
const SHELF = held(
  save('a', '놀이공원 폐장 음악 나오면 그때부터 좋음'), save('b', '마감 십 분 전 수영장'), save('c', '악기 없는 곡 만들고 싶다'), save('d', '할머니 밥솥은 세 번째 김이 제일 길다'),
  save('e', '벨 눌렀는데 아무도 안 내린 버스'), save('f', '첫 식빵은 옆집 문고리에 걸어 둠'), save('g', '의자 두 개만 있는 책방 열래'), save('h', '밤에 걷다가 자꾸 멈춘다'),
  save('i', 'the florist let me stay after closing'), save('j', 'chairs go up on tables and people start telling the truth'), save('k', '병원 복도 의자'), save('l', '전깃줄이 낮은 음으로 운다'),
);

describe('a title', () => {
  it.each<[string, string[], string]>([
    ['폐장 후', ['a', 'b'], 'their own word for when they start to like a place'],
    ['악기 없음', ['c', 'd'], 'says what the song will not have, and only this person wants that song'],
    ['세 번째 김', ['d', 'l'], 'nobody else listens to a pressure cooker this closely'],
    ['마감 십 분 전', ['b', 'a'], 'an hour of theirs, by its name and not its numerals'],
    ['옆집 문고리', ['f', 'g'], 'a thing in one stairwell'],
    ['의자 두 개', ['g', 'j'], 'the whole shop they want, in the furniture'],
    ['안 내린 버스', ['e', 'l'], 'an odd small event only they wrote down'],
    ['낮은 음', ['l', 'd'], 'how the wires sounded, in their word'],
    ['After closing', ['i', 'j'], 'when their best things happen'],
    ['Chairs on tables', ['j', 'i'], 'the picture they keep seeing'],
  ])('stands: %s', (title, restsOn) => { expect(titleIssue({ title, restsOn }, SHELF)).toBeNull(); });

  it.each<[string, string[], TitleIssue, string]>([
    ['밤의 조각들', ['h', 'a'], 'anybody', 'could stand over any winter'],
    ['나의 겨울 이야기', ['a', 'b'], 'anybody', 'the title of every diary'],
    ['Quiet moments', ['i', 'j'], 'anybody', 'the caption of a candle'],
    ['고독한 산책자', ['h', 'a'], 'kind_of_person', 'a type, and one they never called themselves'],
    ['소리 수집가', ['d', 'l'], 'kind_of_person', 'flattering, and a label'],
    ['버려진 유원지', ['a', 'b'], 'not_theirs', 'WAKA’s picture, in no word of theirs'],
    ['옆집 문고리', ['f'], 'rests', 'rests on one inspiration, so it is a quote and not a title'],
    ['오후 3시', ['a', 'b'], 'numeral', 'a numeral'],
    ['천천히 가자', ['h', 'b'], 'instruction', 'advice'],
    ['병원 의자', ['k', 'g'], 'tender', 'nobody’s illness is a poster'],
  ])('is refused: %s', (title, restsOn, why) => { expect(titleIssue({ title, restsOn }, SHELF)).toBe(why); });

  it('is refused for its length, its marks, an inspiration that is not there, and a no they gave', () => {
    expect(titleIssue({ title: '벨 눌렀는데 아무도 안 내린', restsOn: ['e', 'a'] }, SHELF)).toBe('long');
    expect(titleIssue({ title: '폐장 후 🎡', restsOn: ['a', 'b'] }, SHELF)).toBe('mark');
    expect(titleIssue({ title: '폐장 후', restsOn: ['a', 'nowhere'] }, SHELF)).toBe('rests');
    expect(titleIssue({ title: '폐장 후', restsOn: ['a', 'b'] }, SHELF, { refused: new Set(['폐장 후']) })).toBe('refused');
  });
});

describe('a line', () => {
  const shelf = held(save('p', '빨래방은 늘 늦게까지 연다. 그래서 들어감'), save('q', '“사는 건 별게 아니다” 라고 책에 있었다\n> 답은 이렇습니다 천천히 하세요'), save('r', '이사하고 싶다', { arrivedVia: 'share' }),
    save('s', '냉장고 소리', { source: 'agent' }), save('t', '', { answers: ['할머니 때문에 좋아하게 됨'] }), save('u', '엄마 수술 끝나고 본 하늘이 예뻤다'));
  const issue = (text: string, from: string) => lineIssue({ text, from }, 'name', shelf);
  it('is cut from what they said themselves, whole words only', () => {
    expect(issue('빨래방', 'p'), 'without what hangs off it').toBeNull();
    expect(issue('그래서 들어감', 'p')).toBeNull();
    expect(issue('할머니 때문에 좋아하게 됨', 't'), 'an answer is theirs').toBeNull();
    expect(issue('래방은 늘', 'p'), 'begins inside a word').toBe('not_theirs');
    expect(issue('빨래방이 좋다', 'p'), 'close is not theirs').toBe('not_theirs');
    expect(issue('늘 늦', 'p'), 'ends inside a word').toBe('not_theirs');
  });
  it('is never somebody else’s', () => {
    expect(issue('사는 건 별게 아니다', 'q'), 'inside quote marks').toBe('not_theirs');
    expect(issue('답은 이렇습니다', 'q'), 'a quoted line').toBe('not_theirs');
    expect(issue('이사하고 싶다', 'r'), 'came in from another app').toBe('not_theirs');
    expect(issue('냉장고 소리', 's'), 'an agent wrote it').toBe('not_theirs');
  });
  it('is never cut from a hard day, even where the line itself is mild', () => {
    expect(issue('하늘이 예뻤다', 'u')).toBe('tender');
  });
});

describe('another person by name', () => {
  it.each(['서연이가 만든 목도리', '지훈이랑 간 바다', '박민수 선배', '김하늘 씨가 준 책', '@some.one 이 올린 것', 'coffee with Hannah'])('is seen: %s', text => expect(namesSomeone(text)).toBe(true));
  it.each(['고양이가 창문에 앉아 있다', '떡볶이는 밀떡', '할머니 밥솥', '아는 언니가 준 화분', '빵집 사장님', '놀이가 끝나면', '아무도 안 쳐다봄', 'the florist let me stay', '둘이 같이 먹는 밥', '종이가 젖었다'])('is not made up: %s', text => expect(namesSomeone(text)).toBe(false));
});

describe('a photo chosen for them', () => {
  const issue = (reading: string | null, more: Partial<ReportSave> = {}) => photoIssue(save('x', '', { ...more }), { reading });
  it('is one they took, of a thing or a place', () => {
    expect(issue('Words: 빨래방\nImage: A photograph of a laundromat at night.')).toBeNull();
    expect(issue('Words: none\nImage: A photo of a pressure cooker on a stove.')).toBeNull();
  });
  it('is never a screenshot, a post, a person, a page of words, or one nobody has read', () => {
    expect(issue('Words: 내일 봐\nImage: A screenshot of a chat in a messaging app.')).toBe('not_a_photo');
    expect(issue('Words: none\nImage: A screenshot of an Instagram post showing a photograph of a cafe.')).toBe('not_a_photo');
    expect(issue('Words: none\nImage: A photograph of a page of a book.')).toBe('not_a_photo');
    expect(issue('Words: none\nImage: A photograph of two friends laughing.')).toBe('somebody');
    expect(issue('Words: 카페 모서리 영수증 아이스 아메리카노 당근케이크 합계 만천오백원 카드 승인번호\nImage: A photograph of a receipt.')).toBe('holds_words');
    expect(issue('Words: none\nImage: A cosy interior with plants.'), 'not said to be a photo').toBe('not_a_photo');
    expect(issue(null)).toBe('unread');
    expect(issue('Words: none\nImage: A photograph of a bakery.', { arrivedVia: 'share' }), 'came in from another app').toBe('from_elsewhere');
    expect(issue('Words: none\nImage: A photograph of a hospital corridor.')).toBe('tender');
  });
});

describe('ordinary people', () => {
  it('are settled as the test page shows them', async () => {
    const all = REPORT_PEOPLE.map(({ key, who, name, locale, season, saves, draft, refused }) => ({ key, who, name, locale, ...settleReport({ draft, saves, name, season, ...(refused ? { refused } : {}) }) }));
    await expect(`${JSON.stringify(all, null, 1)}\n`).toMatchFileSnapshot('../../test/fixtures/report-people.settled.json');
  });
  it('have no numeral, no hard day and nobody else on any page', () => {
    for (const { key } of REPORT_PEOPLE) { expect(wordsOf(key), key).not.toMatch(/\p{N}/u); expect(wordsOf(key), key).not.toMatch(/장례|병원|서연|내일 봐|빵집/u); }
    expect(settled('yuna').pages.map(one => one.photo).filter(Boolean)).toEqual(['desk']);
  });
  it('get their own phrase as the title when no title stands, or no call was made', () => {
    const minjae = settled('minjae');
    expect(minjae.pages[0]!.page).toMatchObject({ kind: 'poster' });
    expect(REPORT_PEOPLE.find(one => one.key === 'minjae')!.saves.some(one => one.text.includes((minjae.pages[0]!.page as { title: string }).title))).toBe(true);
    expect(minjae.state).toBe('few');
  });
  it('who only saved links have nothing printed, and it says so', () => { expect(settled('jia')).toMatchObject({ pages: [], state: 'none' }); });
  it('never meet a no again', () => {
    const one = REPORT_PEOPLE.find(person => person.key === 'seoi')!;
    const again = settleReport({ ...one, refused: ['폐장 후', '밤 열한 시에 여는 꽃집'] });
    expect(again.pages[0]!.page).toMatchObject({ title: '마감 손님' });
    expect(again.pages.map(page => page.page.kind)).not.toContain('want');
    expect(JSON.stringify([again.pages, again.spareTitles])).not.toContain('폐장 후');
  });
  it('are offered phrases that can stand alone', () => {
    for (const { key, saves } of REPORT_PEOPLE) for (const { text } of ownPhrases(saves)) expect(text, key).not.toMatch(/(?:은|는|을|를|고)$/u);
  });
});
