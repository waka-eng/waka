/**
 * Pick your own of three: choosing foils, the seeded order, the sheet in
 * both languages, the key, and the read-out's arithmetic.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions over lines
 * and counts, plus two reads of source text. The people here are invented
 * and so are their lines; the database read has its own suite
 * (`pick-of-three.db.test.ts`).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { goodReadings } from '../../test/fixtures/specific-readings.js';
import { PRETEND_COHORT_LINES } from './pick-of-three-foils.js';
import {
  buildPickSheets, chooseFoils, FoilShortage, FOIL_LENGTH_RATIO, lineLanguage, lineLength, pickReadout, PICK_FIVE_BAR, PICK_FLOOR,
  readPickKey, readPickResults, renderPickReadout, renderPickSheets, resultsTemplate, seededRandom, sentenceCount, smallTestBar,
  type Foil, type OwnLine, type PickKey, type PickResult,
} from './pick-of-three.js';
import { READING_LEAD_MAX_KOREAN_CHARS, READING_LEAD_MAX_WORDS } from './top-of-mind-quality.js';

const here = dirname(fileURLToPath(import.meta.url));
const pretend: Foil[] = [
  ...PRETEND_COHORT_LINES.map((foil) => ({ ...foil, source: 'pretend' as const })),
  ...goodReadings.map((fixture) => ({ id: `specific-readings/${fixture.id}`, locale: fixture.locale, line: fixture.reading, source: 'pretend' as const })),
];
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/* Five invented students, three reading Korean and two English. */
const people: OwnLine[] = [
  { profileId: id(1), locale: 'ko-KR', line: '제주 감귤 창고 사진 옆에 서울 팝업 임대료 표를 같이 저장했어요.' },
  { profileId: id(2), locale: 'ko-KR', line: '할머니 손글씨 레시피를 남긴 날, 무인 주문기 견적도 받아 뒀네요.' },
  { profileId: id(3), locale: 'ko-KR', line: '새벽 수영 기록과 투자자 미팅 일정이 같은 화면에 나란히 있어요.' },
  { profileId: id(4), locale: 'en-US', line: 'You saved the ferry timetable to Mokpo beside a spreadsheet of warehouse rents in Seongsu.' },
  { profileId: id(5), locale: 'en-US', line: 'A tide chart from Wando, and the same week a pitch deck about seaweed snacks.' },
];
const ownWords = people.map((person) => person.line!);

describe('the foils that are nobody\'s', () => {
  it('has both languages, in the lead\'s present shape and within the copy rules', () => {
    expect(PRETEND_COHORT_LINES.filter((foil) => foil.locale === 'ko-KR')).toHaveLength(16);
    expect(PRETEND_COHORT_LINES.filter((foil) => foil.locale === 'en-US')).toHaveLength(16);
    expect(new Set(PRETEND_COHORT_LINES.map((foil) => foil.id)).size).toBe(PRETEND_COHORT_LINES.length);
    for (const foil of PRETEND_COHORT_LINES) {
      expect(lineLanguage(foil.line), foil.id).toBe(foil.locale);
      expect(foil.line, foil.id).not.toMatch(/[—–]|노트|메모리|간직|당신|영감|니다[.!?]?$|\bnotes?\b|Kept|Could not|Failed to/);
      /* One sentence: a single full stop, at the end. */
      expect(foil.line.match(/[.!?]/g), foil.id).toHaveLength(1);
      if (foil.locale === 'ko-KR') expect(lineLength(foil.line, 'ko-KR'), foil.id).toBeLessThanOrEqual(READING_LEAD_MAX_KOREAN_CHARS);
      else expect(lineLength(foil.line, 'en-US'), foil.id).toBeLessThanOrEqual(READING_LEAD_MAX_WORDS);
    }
  });
});

describe('choosing two foils', () => {
  it('keeps to the line\'s own language and a similar length, and never returns the line itself', () => {
    for (const person of people) {
      const language = lineLanguage(person.line!);
      const length = lineLength(person.line!, language);
      const withOwn = [...pretend, { id: 'same', locale: language, line: ` ${person.line!.toUpperCase()} `, source: 'pretend' as const }];
      for (let run = 0; run < 40; run += 1) {
        const foils = chooseFoils({ profileId: person.profileId, line: person.line! }, [withOwn], seededRandom(`run-${run}`));
        expect(foils[0].id).not.toBe(foils[1].id);
        for (const foil of foils) {
          expect(foil.id).not.toBe('same');
          expect(foil.locale).toBe(language);
          expect(sentenceCount(foil.line)).toBe(sentenceCount(person.line!));
          const other = lineLength(foil.line, language);
          expect(Math.min(length, other) / Math.max(length, other)).toBeGreaterThanOrEqual(FOIL_LENGTH_RATIO);
        }
      }
    }
  });

  it('goes by the language the line is written in, not the person\'s setting', () => {
    const foils = chooseFoils({ profileId: id(9), line: people[3]!.line! }, [pretend], seededRandom('x'));
    expect(foils.every((foil) => foil.locale === 'en-US')).toBe(true);
    const built = buildPickSheets({ lines: [{ profileId: id(9), locale: 'ko-KR', line: people[3]!.line! }], pretend, seed: 'x' });
    expect(built.sheets[0]!.lines.every((line) => lineLanguage(line) === 'en-US')).toBe(true);
    expect(renderPickSheets(built.sheets)).toContain('어느 것이 내 것인가요?');
  });

  it('fails loudly, and makes no sheet at all, when two usable foils are not there', () => {
    const long: Foil = { id: 'long', locale: 'ko-KR', line: '가'.repeat(200), source: 'pretend' };
    const one: Foil = { id: 'one', locale: 'ko-KR', line: '둘이 하면 실패도 웃기다는 말과 데모가 낫다는 말을 같이 뒀어요.', source: 'pretend' };
    const english = pretend.filter((foil) => foil.locale === 'en-US');
    expect(() => chooseFoils({ profileId: id(1), line: people[0]!.line! }, [[long, one, ...english]], seededRandom('s'))).toThrow(FoilShortage);
    expect(() => chooseFoils({ profileId: id(1), line: people[0]!.line! }, [[]], seededRandom('s'))).toThrow(/Only 0 usable foil/);
    /* One person short of foils stops the whole run. */
    expect(() => buildPickSheets({ lines: people, pretend: english, seed: 's' })).toThrow(FoilShortage);
    /* A line of a few letters has no neighbour of its length. */
    expect(() => buildPickSheets({ lines: [{ profileId: id(1), locale: 'ko-KR', line: '좋아요.' }], pretend, seed: 's' })).toThrow(FoilShortage);
  });

  it('gives a two-sentence line two-sentence neighbours', () => {
    const two = '제주 한 달 살기 숙소를 세 군데나 저장했어요. 그런데 회사 일정표는 한 번도 안 지웠네요.';
    expect(sentenceCount(two)).toBe(2);
    expect(sentenceCount(people[0]!.line!)).toBe(1);
    for (let run = 0; run < 20; run += 1) {
      const foils = chooseFoils({ profileId: id(1), line: two }, [pretend], seededRandom(`two ${run}`));
      expect(foils.every((foil) => foil.id.startsWith('specific-readings/') && sentenceCount(foil.line) === 2)).toBe(true);
    }
  });

  it('takes from an earlier pool first and fills from the next', () => {
    const first: Foil[] = [{ id: 'first', locale: 'ko-KR', line: people[1]!.line!, source: 'participant', profileId: id(2) }];
    for (let run = 0; run < 20; run += 1) {
      const foils = chooseFoils({ profileId: id(1), line: people[0]!.line! }, [first, pretend], seededRandom(`r${run}`));
      expect(foils[0].id).toBe('first');
      expect(foils[1].source).toBe('pretend');
    }
  });
});

describe('the sheets and the key', () => {
  it('is the same for the same seed and different for another', () => {
    const a = buildPickSheets({ lines: people, pretend, seed: 'january-10' });
    const b = buildPickSheets({ lines: [...people].reverse(), pretend, seed: 'january-10' });
    const c = buildPickSheets({ lines: people, pretend, seed: 'another day' });
    expect(b).toEqual(a);
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });

  it('puts the real line in each of the three places about equally often', () => {
    const places = [0, 0, 0];
    for (let run = 0; run < 300; run += 1) {
      for (const person of buildPickSheets({ lines: people, pretend, seed: `seed ${run}` }).key.people) places[person.own - 1]! += 1;
    }
    /* 1500 draws; a third is 500. */
    for (const count of places) expect(count).toBeGreaterThan(430);
    expect(places.reduce((sum, count) => sum + count, 0)).toBe(1500);
  });

  it('gives each person a sheet of three lines with their own where the key says', () => {
    const { sheets, key } = buildPickSheets({ lines: people, pretend, seed: 'january-10' });
    expect(sheets).toHaveLength(5);
    expect(key).toMatchObject({ tool: 'pick-of-three', version: 1, seed: 'january-10', foilsFromParticipants: false, skipped: [] });
    expect(new Set(key.people.map((person) => person.profileId))).toEqual(new Set(people.map((person) => person.profileId)));
    for (const sheet of sheets) {
      const entry = key.people.find((person) => person.code === sheet.code)!;
      const person = people.find((candidate) => candidate.profileId === entry.profileId)!;
      expect(sheet.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{4}$/);
      expect(sheet.lines[entry.own - 1]).toBe(person.line);
      expect(sheet.own).toBe(person.line);
      expect(new Set(sheet.lines).size).toBe(3);
      expect(entry.foils.map((foil) => foil.position).sort()).toEqual([1, 2, 3].filter((position) => position !== entry.own));
      expect(sheet.locale).toBe(person.locale);
    }
    expect(sheets.map((sheet) => sheet.code)).toEqual([...sheets.map((sheet) => sheet.code)].sort());
  });

  it('PRIVACY: with the flag off, no sheet holds another participant\'s words', () => {
    const pretendWords = new Set(pretend.map((foil) => foil.line));
    for (let run = 0; run < 50; run += 1) {
      const { sheets, key } = buildPickSheets({ lines: people, pretend, seed: `privacy ${run}` });
      for (const sheet of sheets) {
        const page = renderPickSheets([sheet]);
        for (const words of ownWords) if (words !== sheet.own) expect(page).not.toContain(words);
        expect(sheet.lines.filter((line) => line !== sheet.own).every((line) => pretendWords.has(line))).toBe(true);
      }
      expect(key.people.flatMap((person) => person.foils).every((foil) => foil.source === 'pretend')).toBe(true);
    }
  });

  it('uses another participant\'s line only when asked, and the key says so', () => {
    const { sheets, key } = buildPickSheets({ lines: people, pretend, seed: 'with consent', fromParticipants: true });
    expect(key.foilsFromParticipants).toBe(true);
    const korean = key.people.filter((person) => person.locale === 'ko-KR');
    /* Three Korean readers: each gets the other two. */
    for (const person of korean) expect(person.foils.map((foil) => foil.source)).toEqual(['participant', 'participant']);
    /* Two English readers: one from the other, one pretend. Never their own line twice. */
    for (const person of key.people.filter((candidate) => candidate.locale === 'en-US')) {
      expect(person.foils.map((foil) => foil.source).sort()).toEqual(['participant', 'pretend']);
      expect(person.foils.map((foil) => foil.id)).not.toContain(`participant/${person.code}`);
    }
    for (const sheet of sheets) expect(new Set(sheet.lines).size).toBe(3);
  });

  it('refuses a real person\'s line passed off as a pretend one', () => {
    const smuggled: Foil = { id: 'x', locale: 'ko-KR', line: people[1]!.line!, source: 'participant', profileId: id(2) };
    expect(() => buildPickSheets({ lines: people, pretend: [...pretend, smuggled], seed: 's' })).toThrow(/no real person/);
  });

  it('gives no sheet to a person with no line, and says so in the key only', () => {
    const { sheets, key } = buildPickSheets({ lines: [...people, { profileId: id(6), locale: 'ko-KR', line: null }, { profileId: id(7), locale: 'en-US', line: '  ' }], pretend, seed: 's' });
    expect(sheets).toHaveLength(5);
    expect(key.skipped).toEqual([{ profileId: id(6), reason: 'no line' }, { profileId: id(7), reason: 'no line' }]);
  });
});

describe('the printed page', () => {
  const { sheets, key } = buildPickSheets({ lines: people, pretend, seed: 'january-10' });
  const sheetOf = (profileId: string) => sheets.find((sheet) => sheet.code === key.people.find((person) => person.profileId === profileId)!.code)!;

  it('asks in Korean with no English, and in English with no Korean', () => {
    const korean = renderPickSheets([sheetOf(id(1))]);
    expect(korean).toContain('셋 중 하나만 내가 저장한 것에서 나온 문장이에요. 어느 것이 내 것인가요?');
    for (const words of ['이 문장이 내가 저장한 것에서 나왔어요.', '맞아요, 알던 거예요', '맞아요, 처음 알았어요', '저랑은 달라요']) expect(korean).toContain(words);
    expect(korean).toContain('<html lang="ko">');
    expect(korean.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, '').replace(sheetOf(id(1)).code, '')).not.toMatch(/[A-Za-z]{3,}/);
    expect(korean).not.toMatch(/노트|메모리|간직|당신|영감|니다/);

    const english = renderPickSheets([sheetOf(id(4))]);
    expect(english).toContain('One of these three was written from what you saved. Which one is yours?');
    for (const words of ['This one was written from what you saved.', 'True, and I knew this', 'True, and I hadn’t seen this', 'Not me']) expect(english).toContain(words);
    expect(english).not.toMatch(/\p{Script=Hangul}/u);
  });

  it('keeps the pick on its own page: nothing before the page break tells which line is real', () => {
    for (const sheet of sheets) {
      const page = renderPickSheets([sheet]);
      const [pick, after] = page.split('<section').slice(1);
      expect(pick).toContain('data-page="pick"');
      expect(after).toContain('data-page="after"');
      expect(page).toMatch(/break-after: page/);
      /* The three lines are marked up alike, numbered 1 to 3, each once. */
      const items = pick!.match(/<li>.*<\/li>/g)!;
      expect(items).toHaveLength(3);
      items.forEach((item, index) => expect(item).toBe(`<li><span class="box"></span><span class="n">${index + 1}</span><span>${sheet.lines[index]}</span></li>`));
      expect(pick).not.toContain('맞아요');
      expect(pick).not.toContain('True, and');
      /* The second page shows the real line and nothing of the foils. */
      expect(after).toContain(`<blockquote>${sheet.own}</blockquote>`);
      for (const line of sheet.lines) if (line !== sheet.own) expect(after).not.toContain(line);
    }
  });

  it('carries a code and never an id, a name or an address', () => {
    const all = renderPickSheets(sheets);
    for (const sheet of sheets) expect(all).toContain(`<p class="code">${sheet.code}</p>`);
    for (const person of people) expect(all).not.toContain(person.profileId);
    expect(all).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    const body = all.replace(/<style>[\s\S]*?<\/style>/, '');
    expect(body).not.toContain('@');
    expect(body).not.toMatch(/pretend|participant|specific-readings|foil/i);
    const template = resultsTemplate(key);
    expect(template.split('\n')[0]).toBe('code,picked,answer');
    expect(template.trim().split('\n').slice(1)).toEqual(key.people.map((person) => `${person.code},,`));
  });

  it('escapes a line that holds markup', () => {
    const built = buildPickSheets({ lines: [{ profileId: id(1), locale: 'en-US', line: 'You saved <b>"Tom & Jerry"</b> beside a note on why slapstick outlives its decade, twice.' }], pretend, seed: 's' });
    const page = renderPickSheets(built.sheets);
    expect(page).toContain('&lt;b&gt;&quot;Tom &amp; Jerry&quot;&lt;/b&gt;');
    expect(page).not.toContain('<b>');
  });
});

describe('the read-out', () => {
  const keyOf = (own: number[]): PickKey => ({ tool: 'pick-of-three', version: 1, seed: 's', foilsFromParticipants: false, skipped: [],
    people: own.map((position, index) => ({ code: `C${String(index).padStart(3, '0')}`, profileId: id(index), locale: 'ko-KR', own: position as 1 | 2 | 3, foils: [] })) });
  /* `hits` people pick their own (place 1); the rest pick place 2. */
  const results = (people: number, hits: number, answers: Array<PickResult['answer']> = []): PickResult[] =>
    Array.from({ length: people }, (_, index) => ({ code: `C${String(index).padStart(3, '0')}`, picked: index < hits ? 1 : 2, answer: answers[index] ?? null }));
  const ones = (people: number) => keyOf(Array(people).fill(1));

  it('is exact for five people at one in three: 4 or more is 11/243, 3 or more is 51/243', () => {
    expect(pickReadout(ones(5), results(5, 4)).byChance).toBeCloseTo(11 / 243, 12);
    expect(pickReadout(ones(5), results(5, 3)).byChance).toBeCloseTo(51 / 243, 12);
    expect(pickReadout(ones(5), results(5, 5)).byChance).toBeCloseTo(1 / 243, 12);
    expect(pickReadout(ones(5), results(5, 0)).byChance).toBeCloseTo(1, 12);
  });

  it('sets the small bar where guessing reaches 5% or less: 4 of 5, 3 of 3, none for two', () => {
    expect(smallTestBar(5)).toBe(PICK_FIVE_BAR);
    expect(smallTestBar(3)).toBe(3);
    expect(smallTestBar(4)).toBe(4);
    expect(smallTestBar(2)).toBeNull();
    expect(smallTestBar(10)).toBe(7);
  });

  it('counts a pick against the key, and leaves out a person who did not pick', () => {
    const key = keyOf([1, 2, 3, 1, 2]);
    const read = pickReadout(key, readPickResults('code,picked,answer\nc000,1,new\nC001,2,knew\nC002,1,not_true\nC003,,\nC004,2,new\n'));
    expect(read).toMatchObject({ handedOut: 5, picked: 4, ownPicked: 3, answered: 4, knew: 1, fresh: 2, notTrue: 1 });
    expect(read.byChance).toBeCloseTo(1 / 9, 12);
  });

  it('prints the five-person result against 4 of 5, with the chance beside it and no words', () => {
    const pass = renderPickReadout(pickReadout(ones(5), results(5, 4, ['new', 'new', 'knew', 'knew', 'not_true'])));
    expect(pass).toContain('Picked their own: 4 of 5.');
    expect(pass).toContain('By guessing alone (1 in 3), 4 or more of 5 happens 4.5% of the time.');
    expect(pass).toContain('Bar: at least 4 of 5. Met.');
    expect(pass).toContain('| 3 of 5 | 21.0% |');
    expect(pass).toContain("True and knew it: 2. True and hadn't seen it: 2. Not true: 1.");
    const fail = renderPickReadout(pickReadout(ones(5), results(5, 3)));
    expect(fail).toContain('By guessing alone (1 in 3), 3 or more of 5 happens 21.0% of the time.');
    expect(fail).toContain('Bar: at least 4 of 5. Not met.');
    for (const report of [pass, fail]) {
      expect(report).not.toMatch(/C00\d|0000-4000|\p{Script=Hangul}/u);
    }
    expect(renderPickReadout(pickReadout(ones(2), results(2, 2)))).toContain('Bar: none.');
    expect(renderPickReadout(pickReadout(ones(4), results(4, 4)))).toContain('Bar: at least 4 of 4 (');
  });

  it('holds a cohort to the three bars', () => {
    const answers = (knew: number, fresh: number, notTrue: number) => [...Array(knew).fill('knew'), ...Array(fresh).fill('new'), ...Array(notTrue).fill('not_true')] as Array<PickResult['answer']>;
    const good = renderPickReadout(pickReadout(ones(60), results(60, 33, answers(30, 20, 5))), { cohort: true });
    expect(good).toContain('Picked their own: 33 of 60 (55%).');
    expect(good).toContain('Bar: at least 50% pick their own. Met.');
    expect(good).toContain("True and knew it: 30 (55%). True and hadn't seen it: 20 (36%). Not true: 5 (9%).");
    expect(good).toContain('Bar: at least 25% "true and hadn\'t seen it". Met.');
    expect(good).toContain('Bar: at most 10% "not true". Met.');
    expect(good).not.toContain('this is a guide');
    const bad = renderPickReadout(pickReadout(ones(40), results(40, 15, answers(25, 8, 7))), { cohort: true });
    expect(bad).toContain('Bar: at least 50% pick their own. Not met.');
    expect(bad).toContain('Bar: at least 25% "true and hadn\'t seen it". Not met.');
    expect(bad).toContain('Bar: at most 10% "not true". Not met.');
    expect(bad).toContain('With 40 people this is a guide: about 51 are needed');
  });

  it('applies the floor of five in cohort mode: nothing below it, and a small part hides its split', () => {
    expect(PICK_FLOOR).toBe(5);
    const few = renderPickReadout(pickReadout(ones(4), results(4, 4, ['new', 'new', 'new', 'new'])), { cohort: true });
    expect(few).toBe('# Pick your own of three\n\nFewer than 5 people picked: nothing is shown.\n');
    /* 28 of 30 picked their own: the two who did not are fewer than five. */
    const lopsided = renderPickReadout(pickReadout(ones(30), results(30, 28, [...Array(18).fill('new'), ...Array(10).fill('knew'), 'not_true', 'not_true'])), { cohort: true });
    expect(lopsided).toContain('Counts held back: one part holds fewer than 5 people.');
    expect(lopsided).not.toMatch(/\b28\b|\b93%/);
    expect(lopsided).toContain('Bar: at least 50% pick their own. Met.');
    expect(lopsided).toContain('Counts held back: one answer was given by fewer than 5 people.');
    expect(lopsided).not.toMatch(/Not true: \d|knew it: \d/);
    expect(lopsided).toContain('Bar: at most 10% "not true". Met.');
    /* Everyone picked, three answered about their line. */
    const quiet = renderPickReadout(pickReadout(ones(20), results(20, 10, ['new', 'new', 'new'])), { cohort: true });
    expect(quiet).toContain('Fewer than 5 people answered: nothing is shown.');
    expect(quiet).not.toContain('"not true"');
  });

  it('refuses a results file it cannot trust', () => {
    expect(() => readPickResults('code,pick\nA,1')).toThrow(/header/);
    expect(() => readPickResults('code,picked,answer\nA,4,')).toThrow(/line 2: picked must be 1, 2 or 3/);
    expect(() => readPickResults('code,picked,answer\nA,1,yes')).toThrow(/line 2: answer must be knew, new or not_true/);
    expect(() => readPickResults('code,picked,answer\nA,1,\na,2,')).toThrow(/appears twice/);
    expect(() => readPickResults('code,picked,answer\n,1,')).toThrow(/no code/);
    expect(() => pickReadout(ones(2), [{ code: 'ZZZZ', picked: 1, answer: null }])).toThrow(/not in this key/);
    expect(() => readPickKey('{"tool":"something else"}')).toThrow(/not a pick-of-three key/);
    expect(readPickKey(JSON.stringify(ones(2))).people).toHaveLength(2);
  });
});

describe('what the tool may touch', () => {
  const lib = readFileSync(resolve(here, 'pick-of-three.ts'), 'utf8');
  const script = readFileSync(resolve(here, '../../scripts/pick-of-three.ts'), 'utf8');

  it('reads the database and never writes it', () => {
    expect(lib).not.toMatch(/\.(insert|update|delete|execute)\(/);
    expect(script).not.toMatch(/\.(insert|update|delete|execute)\(|\bsql`|\.unsafe\(/);
    expect(script).toContain('default_transaction_read_only: true');
    expect(script).not.toMatch(/dotenv|readFileSync\([^)]*\.env/);
  });

  it('writes the key once, to the tester\'s path only, and never among the sheets', () => {
    expect(script.match(/writeFileSync\(keyPath/g)).toHaveLength(1);
    expect(script).toMatch(/writeFileSync\(keyPath, .*mode: 0o600, flag: "wx"/);
    expect(script).toContain('--key must be outside --out');
    /* Everything written into the sheets folder is rendered from sheets or codes. */
    expect(script.match(/writeFileSync\(resolve\(out, [^)]*\), (\w+)\(/g)).toHaveLength(3);
  });

  it('keeps other participants\' lines behind a flag that is off by default and warns', () => {
    expect(script).toContain('"foils-from-participants": { type: "boolean" }');
    expect(script).toContain('const fromParticipants = values["foils-from-participants"] === true;');
    expect(script).toContain('if (fromParticipants) console.error(CONSENT_WARNING);');
    expect(script).toContain('The founder has NOT ruled that this is allowed.');
  });

  it('calls no model', () => {
    expect(`${lib}${script}`).not.toMatch(/model-provider|modelProvider|openrouter|anthropic/i);
  });
});
