/** DISTANT SAVES THAT MEET: the selector on small invented personas.
 *
 * Each persona plants one cross-context, across-time pairing a perceptive
 * friend would see (the eval's missed truths), among ordinary same-context
 * saves. Pure functions; no database, no model. */
import { describe, expect, it } from 'vitest';
import { citeDistantGroups, describeGap, ownWords, selectDistantGroups, stemToken, categoryKey, HOOK_TEXT_CHARS, whereSaves, withoutAddresses, type DistantSave } from './distant-pairs.js';
import { chooseReadingSaves, describeSignalSpan, planReaderSaves, reserveSpanSaves } from './top-of-mind-synthesis.js';
import { personas } from '../../test/fixtures/wow-personas/index.js';
import { personaDistantSaves, truthsSurfaced } from '../../test/fixtures/wow-personas/distant.js';
import type { SaveMaterial } from './save-material.js';

let seq = 0;
const save = (date: string, category: string, signal: string, text: string, vector?: number[]): DistantSave =>
  ({ id: `${category}-${++seq}`, createdAt: new Date(`${date}T09:00:00Z`), category, texts: [text], signalIds: [signal], vector: vector ?? null });

/* The teacher: "show, don't tell" on every rubric; at home nobody says it out loud. */
const teacher = (() => {
  const rubric = save('2026-07-01', 'classroom', 'sig-teach', "Wrote show, don't tell on every rubric again tonight. Twenty-eight essays.");
  const home = save('2026-11-02', 'family', 'sig-family', "Dinner at my parents'. Nobody says anything out loud. Dad refills my glass. Show, don't tell.");
  return { planted: [rubric.id, home.id], saves: [rubric, home,
    save('2026-07-02', 'classroom', 'sig-teach', 'Graded essays until midnight. The thesis statements are getting sharper.'),
    save('2026-07-03', 'classroom', 'sig-teach', 'A student asked if grading essays is boring. Not when the thesis lands.'),
    save('2026-07-05', 'classroom', 'sig-teach', 'New rubric draft for the persuasive essays unit.'),
    save('2026-07-09', 'classroom', 'sig-teach', 'Essays on the bus again. Red pen ran dry.'),
    save('2026-08-14', 'family', 'sig-family', 'Mom packed leftovers without asking whether I wanted them.'),
    save('2026-08-20', 'hobby', 'sig-run', 'Ran ten kilometres before school. Legs heavy, head clear.'),
    save('2026-09-01', 'hobby', 'sig-run', 'Long run along the river, new shoes.'),
    save('2026-10-11', 'classroom', 'sig-teach', 'Parent conference night. Talked essays and thesis statements for three hours.'),
  ] };
})();

/* The son: his father asks "밥 먹었어?" as love; months later he asks a junior the same. */
const son = (() => {
  const dad = save('2026-03-04', '가족', 'sig-dad', "아빠는 전화하면 항상 '밥 먹었어?'부터 물어본다. 그게 아빠가 사랑한다고 하는 방식이다.");
  const junior = save('2026-09-12', '일', 'sig-work', "회사 후배가 힘들어 보여서 나도 모르게 '밥은 먹었어?'라고 물었다.");
  return { planted: [dad.id, junior.id], saves: [dad, junior,
    save('2026-03-05', '가족', 'sig-dad', '아빠가 보내준 사진. 고향 집 앞 감나무에 감이 잔뜩 열렸다.'),
    save('2026-03-20', '가족', 'sig-dad', '아빠 생신 선물로 등산화를 골랐다.'),
    save('2026-09-10', '일', 'sig-work', '회의가 길어져서 점심을 건너뛰었다. 코드 배포는 무사히 끝났다.'),
    save('2026-09-11', '일', 'sig-work', '배포 회고에서 후배가 좋은 질문을 했다.'),
    save('2026-09-13', '일', 'sig-work', '야근. 배포 체크리스트를 다시 정리했다.'),
    save('2026-06-01', '취미', 'sig-guitar', '기타 코드 F를 드디어 깔끔하게 잡았다.'),
    save('2026-06-15', '취미', 'sig-guitar', '주말 내내 기타 연습. 손가락이 아프다.'),
  ] };
})();

/* The nurse: her hands hold a 900 g baby steady; months later she doubts herself. */
const nurse = (() => {
  const steady = save('2026-05-18', 'NICU', 'sig-nicu', 'Held a 900 g baby steady through the whole line change. My hands did not shake once.');
  const doubt = save('2026-10-03', 'self', 'sig-doubt', 'Lay awake again wondering if I am good enough for this job. What if my hands fail someone.');
  return { planted: [steady.id, doubt.id], saves: [steady, doubt,
    save('2026-05-19', 'NICU', 'sig-nicu', 'Night shift. Three admissions, one baby on CPAP, the monitors never stopped.'),
    save('2026-05-21', 'NICU', 'sig-nicu', 'A mother cried when her baby took a full feed. I cried in the supply room.'),
    save('2026-05-25', 'NICU', 'sig-nicu', 'Charting until 8 am. The incubator alarms in my sleep.'),
    save('2026-06-02', 'NICU', 'sig-nicu', 'Precepting a new grad on the night shift.'),
    save('2026-10-04', 'self', 'sig-doubt', 'Compared myself to the charge nurse again. She makes it look easy.'),
    save('2026-07-07', 'home', 'sig-garden', 'Tomatoes finally red. Basil everywhere.'),
  ] };
})();

const containsPlanted = (groups: ReturnType<typeof selectDistantGroups>, planted: string[], top: number) =>
  groups.slice(0, top).some(group => planted.every(id => group.saveIds.includes(id)));

describe('selectDistantGroups', () => {
  it.each([['teacher', teacher], ['son (Korean)', son], ['nurse', nurse]])('finds the planted cross-context pairing for the %s among the top three groups', (_, persona) => {
    const groups = selectDistantGroups(persona.saves);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.length).toBeLessThanOrEqual(6);
    expect(containsPlanted(groups, persona.planted, 3)).toBe(true);
  });

  it('says why each group was picked: the hook, the contexts and the gap', () => {
    const groups = selectDistantGroups(teacher.saves);
    const planted = groups.find(group => teacher.planted.every(id => group.saveIds.includes(id)))!;
    expect(planted.hook.kind).toBe('phrase');
    expect(planted.reason).toMatch(/^same phrase "show,? don't tell" in a classroom save and a family save, 4 months apart$/u);
    expect(planted.daysApart).toBeGreaterThan(100);
    const korean = selectDistantGroups(son.saves).find(group => son.planted.every(id => group.saveIds.includes(id)))!;
    expect(korean.reason).toContain('밥');
    expect(korean.reason).toContain('6 months apart');
  });

  it('never pairs two saves that are close in context and in time', () => {
    const sameWeek = [
      save('2026-11-01', 'work', 'sig-a', 'The quarterly roadmap review ran long.', [1, 0, 0]),
      save('2026-11-02', 'work', 'sig-a', 'Roadmap review notes, part two.', [0.99, 0.1, 0]),
    ];
    expect(selectDistantGroups(sameWeek)).toEqual([]);
  });

  it('reads embedding similarity as context distance when vectors exist', () => {
    const rows = [
      save('2026-11-01', 'x', 'sig-a', 'The lighthouse keeper logbook.', [1, 0, 0]),
      save('2026-11-03', 'x', 'sig-a', 'Lighthouse keeper again.', [0.98, 0.2, 0]),
      save('2026-11-04', 'x', 'sig-a', 'My lighthouse keeper grandfather.', [0, 1, 0]),
    ];
    const groups = selectDistantGroups(rows);
    // Same signal, same category, same week: only the vector says the third is elsewhere.
    expect(groups.every(group => group.saveIds.includes(rows[2]!.id))).toBe(true);
    expect(groups.some(group => group.saveIds.includes(rows[0]!.id) && group.saveIds.includes(rows[1]!.id) && group.saveIds.length === 2)).toBe(false);
  });

  it('skips saves no signal covers and hooks so common they are themes', () => {
    const rows = teacher.saves.map(row => teacher.planted.includes(row.id) && row.category === 'family' ? { ...row, signalIds: [] } : row);
    expect(containsPlanted(selectDistantGroups(rows), teacher.planted, 6)).toBe(false);
    const groups = selectDistantGroups(teacher.saves);
    // "essays" sits in five of ten saves: a theme, not a hook.
    expect(groups.some(group => /"essays?"/u.test(group.reason))).toBe(false);
  });

  it('grows a pair into a triad when a third far save holds the same hook', () => {
    const rows = [
      save('2026-01-10', 'work', 'sig-a', 'My manager said: leave it better than you found it.'),
      save('2026-05-10', 'family', 'sig-b', 'Grandpa repainted the fence. Leave it better than you found it, he says.'),
      save('2026-09-10', 'hobby', 'sig-c', 'Trail cleanup day. Leave it better than you found it.'),
      save('2026-09-11', 'hobby', 'sig-c', 'New boots for the trail.'),
    ];
    const [top] = selectDistantGroups(rows);
    expect(top!.saveIds).toEqual(rows.slice(0, 3).map(row => row.id));
    expect(top!.hook.kind).toBe('phrase');
  });

  it('is deterministic and bounded', () => {
    const pool = [...teacher.saves, ...son.saves, ...nurse.saves];
    const first = selectDistantGroups(pool);
    expect(selectDistantGroups([...pool].reverse())).toEqual(first);
    expect(first.length).toBeLessThanOrEqual(6);
    const uses = new Map<string, number>();
    for (const group of first) for (const id of group.saveIds) uses.set(id, (uses.get(id) ?? 0) + 1);
    expect(Math.max(...uses.values())).toBeLessThanOrEqual(2);
  });
});

describe('stemToken', () => {
  it('strips Korean particles and stacked endings, and English suffixes', () => {
    expect(stemToken('먹었어')).toBe('먹');
    expect(stemToken('먹었니')).toBe('먹');
    expect(stemToken('먹었어요')).toBe('먹');
    expect(stemToken('밥은')).toBe('밥');
    expect(stemToken('watches')).toBe('watch');
    expect(stemToken('happens')).toBe('happen');
    expect(stemToken('holding')).toBe('hold');
  });
});

describe('describeGap', () => {
  it('words the distance in time', () => {
    expect(describeGap(3)).toBe('the same week');
    expect(describeGap(21)).toBe('3 weeks apart');
    expect(describeGap(124)).toBe('4 months apart');
    expect(describeGap(400)).toBe('1 year apart');
  });
});

describe('Korean stems keep two syllables', () => {
  it('never shortens a noun to one syllable it does not own', () => {
    // 바다/바지 and 사과/사고 stay whole: stripping 다, 지, 과, 고 would make them collide.
    expect(stemToken('바다')).toBe('바다');
    expect(stemToken('바지')).toBe('바지');
    expect(stemToken('사과')).toBe('사과');
    expect(stemToken('사고')).toBe('사고');
    expect(new Set(['바다', '바지', '사과', '사고'].map(stemToken)).size).toBe(4);
    // A particle comes off a noun that keeps two syllables, and only then.
    expect(stemToken('아이')).toBe('아이');
    expect(stemToken('아이가')).toBe('아이');
    expect(stemToken('고양이')).toBe('고양이');
    expect(stemToken('고양이를')).toBe('고양이');
    expect(stemToken('선생님이')).toBe('선생님이');
    expect(stemToken('공부했다')).toBe('공부');
  });
});

describe('Korean people words keep their last syllable', () => {
  it.each([['할머니', '할머니가'], ['어머니', '어머니께서'], ['아버지', '아버지가'], ['강아지', '강아지가']])('%s and %s meet', (bare, inflected) => {
    expect(stemToken(bare)).toBe(bare);
    expect(stemToken(inflected)).toBe(bare);
  });
});

describe('names', () => {
  const rows = (word: string) => [
    save('2026-01-05', 'work', 'sig-a', `We talked on ${word} about the launch plan.`),
    save('2026-07-05', 'home', 'sig-b', `Dinner with the cousins, and ${word} came up again.`),
  ];
  it.each(['Monday', 'January', 'Instagram', 'Seoul'])('%s is never a name', word => {
    expect(selectDistantGroups(rows(word)).some(group => group.reason.includes('same name'))).toBe(false);
  });
  it('is a name only when both saves capitalise it mid-sentence and the pool never writes it in lower case', () => {
    expect(selectDistantGroups(rows('Lupe')).some(group => group.reason.includes('same name "Lupe"'))).toBe(true);
    const lower = [...rows('Square'), save('2026-08-01', 'shop', 'sig-c', 'Bought a square tile for the hall.')];
    expect(selectDistantGroups(lower).some(group => group.reason.includes('same name'))).toBe(false);
    const opening = [save('2026-01-05', 'work', 'sig-a', 'Lupe called about the launch plan.'), rows('Lupe')[1]!];
    expect(selectDistantGroups(opening).some(group => group.reason.includes('same name'))).toBe(false);
  });
});

describe('pairs are scored as their two saves hold the hook', () => {
  it('a phrase one wrote and the other only kept in a screenshot weighs as kept', () => {
    const text = 'Leave it better than you found it.';
    const mixed = [save('2026-01-05', 'work', 'sig-a', text), { ...save('2026-06-05', 'home', 'sig-b', ''), texts: [], seen: [text] }];
    const seenOnly = mixed.map(row => ({ ...row, texts: [], seen: [text] }));
    expect(selectDistantGroups(mixed)[0]!.score).toBe(selectDistantGroups(seenOnly)[0]!.score);
  });
});

describe('no information is not distance', () => {
  it('never pairs near-identical saves from the same days, with or without other evidence', () => {
    const twin = 'Watch what happens when the tide goes out.';
    expect(selectDistantGroups([save('2026-05-01', 'x', 's', twin), save('2026-05-02', 'x', 's', twin)])).toEqual([]);
    const bare = (id: string, date: string) => ({ id, createdAt: new Date(`${date}T09:00:00Z`), category: null, texts: [twin], signalIds: ['s'] });
    expect(selectDistantGroups([bare('a', '2026-05-01'), bare('b', '2026-05-02')])).toEqual([]);
    // Three weeks or more apart, the same words may meet across time.
    expect(selectDistantGroups([bare('a', '2026-05-01'), bare('b', '2026-06-01')]).length).toBeGreaterThan(0);
  });
});

describe('addresses are not words', () => {
  it('a shared URL or email never pairs saves, and its "?" is never a question', () => {
    const rows = [
      save('2026-01-05', 'work', 'sig-a', 'Read later: https://example.com/watch-what-happens?ref=letter, from team@example.com'),
      save('2026-07-05', 'home', 'sig-b', 'Mum sent https://example.com/watch-what-happens?ref=letter again, cc team@example.com'),
    ];
    const groups = selectDistantGroups(rows);
    expect(groups.some(group => /watch|example|ref|team|question/u.test(group.reason))).toBe(false);
    expect(withoutAddresses('see www.waka.app/x?y and me@a.co.kr.')).not.toMatch(/waka|a\.co|\?/u);
  });
});

describe('domains end where the word ends', () => {
  it('keeps a word that only starts like a top-level domain', () => {
    expect(withoutAddresses('ok.Coming home')).toContain('Coming');
    expect(withoutAddresses('the.Apple pie and my.network')).toMatch(/Apple.*network/u);
    expect(withoutAddresses('see waka.co today')).not.toContain('waka');
  });
});

describe('a reason counts saves', () => {
  it('names each category by how many saves sit there', () => {
    expect(whereSaves(['work', 'work', 'family'], 1)).toBe('in two work saves and a family save');
    expect(whereSaves(['work', 'family', null], 1)).toBe('in a work save, a family save and another save');
    expect(whereSaves(['work', null, null], 1)).toBe('in three saves behind different patterns');
    expect(whereSaves([null, null], 0.2)).toBe('in two saves on one theme');
    // One category however it is capitalised, as distance reads it too.
    expect(whereSaves(['Work', 'work', 'family'], 1)).toBe('in two Work saves and a family save');
    expect(categoryKey(' Work ')).toBe(categoryKey('work'));
  });
});

describe('what a hook is mined from', () => {
  it('needs two content words in a phrase: "in the morning" is not a hook', () => {
    const rows = [
      save('2026-01-05', 'work', 'sig-a', 'Standup in the morning, then the deploy.'),
      save('2026-06-05', 'home', 'sig-b', 'Walked the dog in the morning, before the rain.'),
    ];
    expect(selectDistantGroups(rows).some(group => group.hook.kind === 'phrase')).toBe(false);
  });

  it('reads the words of a screenshot more weakly than the words the person wrote', () => {
    const written = [save('2026-01-05', 'work', 'sig-a', 'Leave it better than you found it.'), save('2026-06-05', 'home', 'sig-b', 'Leave it better than you found it.')];
    const seen = written.map(row => ({ ...row, id: `${row.id}-seen`, texts: [], seen: row.texts }));
    const [own] = selectDistantGroups(written);
    const [kept] = selectDistantGroups(seen);
    expect(kept!.hook.kind).toBe('phrase');
    expect(kept!.score).toBeLessThan(own!.score);
  });

  it("mines only the person's own words: never the app's question, a page, or an image's description", () => {
    const material = (id: string, date: string, extra: Partial<SaveMaterial>): SaveMaterial =>
      ({ id, createdAt: new Date(`${date}T09:00:00Z`), kind: 'note', text: '', prompt: null, reflections: [], attachments: [], ...extra });
    const question = 'Where do you feel most like yourself?';
    const rows = [
      material('a', '2026-01-01', { prompt: question, text: 'On the trail.' }),
      material('b', '2026-06-01', { prompt: question, text: 'At the stove.' }),
      material('c', '2026-01-02', { attachments: [{ type: 'image', text: 'Words: open late\nImage: a lighthouse at dusk over a harbour', title: null, hostname: null, name: null }] }),
      material('d', '2026-06-02', { attachments: [{ type: 'link', text: 'A lighthouse at dusk over a harbour, the page says.', title: 'Lighthouse', hostname: 'x.test', name: null }] }),
      material('e', '2026-07-02', { attachments: [{ type: 'audio', text: 'I said open late again tonight.', title: null, hostname: null, name: null }] }),
    ];
    const words = rows.map(row => ownWords(row));
    expect(words[0]).toEqual({ texts: ['On the trail.'], seen: [] });
    expect(words[2]).toEqual({ texts: [], seen: ['open late'] });
    expect(words[3]).toEqual({ texts: [], seen: [] });
    expect(words[4]).toEqual({ texts: ['I said open late again tonight.'], seen: [] });
    const groups = selectDistantGroups(rows.map((row, index) => ({ id: row.id, createdAt: row.createdAt, category: `c${index}`, signalIds: [`s${index}`], ...words[index]! })));
    // The shared question and the lighthouse description never pair saves; the person's "open late" does.
    expect(groups.some(group => group.saveIds.includes('a') && group.saveIds.includes('b'))).toBe(false);
    expect(groups.some(group => group.saveIds.includes('c') && group.saveIds.includes('d'))).toBe(false);
    expect(groups.some(group => group.saveIds.includes('c') && group.saveIds.includes('e'))).toBe(true);
  });
});

describe('bounded work', () => {
  it('reads a full pool of 200 saves quickly', () => {
    const words = ['river', 'kitchen', 'ledger', 'violin', 'harbour', 'garden', 'station', 'letter', 'market', 'window', 'bridge', 'candle'];
    const rows = Array.from({ length: 200 }, (_, index) => save(`2026-${String(1 + (index % 11)).padStart(2, '0')}-${String(1 + (index % 27)).padStart(2, '0')}`,
      `c${index % 7}`, `sig-${index % 9}`,
      `Saved ${words[index % 12]} and ${words[(index * 5) % 12]} near the ${words[(index * 7) % 12]}. Note ${index}: watch what happens with the ${words[(index * 3) % 12]} today.`));
    const started = performance.now();
    const groups = selectDistantGroups(rows);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(groups.length).toBeLessThanOrEqual(6);
  });
});

describe('the eval personas (packages/api/test/fixtures/wow-personas)', () => {
  const results = personas.map(persona => {
    const groups = selectDistantGroups(personaDistantSaves(persona));
    return { persona, groups, surfaced: truthsSurfaced(persona, groups) };
  });

  it('surfaces planted truths across contexts or months in at least six of the eight personas', () => {
    console.info('[distant-pairs] persona truths surfaced in the top six groups', JSON.stringify(results.map(row =>
      ({ persona: row.persona.id, groups: row.groups.length, surfaced: row.surfaced.map(truth => truth.id), of: row.persona.truths.length }))));
    expect(results.filter(row => row.surfaced.length > 0).length).toBeGreaterThanOrEqual(6);
    for (const row of results) for (const group of row.groups) expect(group.daysApart >= 21 || group.contextDistance >= 0.5).toBe(true);
  });

  it("finds Daniel's two cross-context truths: \"show, don't tell\" at home and 밥 먹었어? as love", () => {
    const daniel = results.find(row => row.persona.id === 'daniel')!;
    expect(daniel.surfaced.map(truth => truth.id)).toEqual(expect.arrayContaining(['show-dont-tell-at-home', 'bap-as-love']));
  });
});

describe('citeDistantGroups', () => {
  const group = (saveIds: string[]) => ({ saveIds, hook: { kind: 'phrase' as const, value: 'x' }, reason: 'r', score: 1, daysApart: 90, contextDistance: 1 });
  const covered = new Map([['s1', ['a']], ['s2', ['b', 'a']], ['s3', ['c']], ['s4', ['d']]]);

  it('cites only the selected signals that cover every save, and drops a group with any uncovered save whole', () => {
    const { groups, saveIds } = citeDistantGroups([group(['s1', 's2']), group(['s1', 's3']), group(['s1', 's2', 's9']), group(['s8', 's4'])],
      covered, { maxSaves: 10 });
    expect(groups.map(row => row.signalIds)).toEqual([['a'], ['a', 'c']]);
    expect(saveIds).toEqual(['s1', 's2', 's3']);
  });

  it('caps the saves and the groups, and never offers a re-saved copy twice', () => {
    expect(citeDistantGroups([group(['s1', 's2']), group(['s3', 's4'])], covered, { maxSaves: 3 }).groups).toHaveLength(1);
    expect(citeDistantGroups([group(['s1', 's2']), group(['s3', 's4'])], covered, { maxSaves: 10, maxGroups: 1 }).groups).toHaveLength(1);
    expect(citeDistantGroups([group(['s1', 's2'])], covered, { maxSaves: 10, printOf: () => 'same' }).groups).toEqual([]);
  });
});

describe('address stripping is linear', () => {
  it.each([['a.', 'a.'.repeat(4096)], ['a-', 'a-'.repeat(4096)], ['a.a@', 'a.a@'.repeat(2048)]])('strips 8,192 characters of "%s…" in under 20ms', (_, text) => {
    expect(text.length).toBe(8192);
    withoutAddresses(text); // warm the regex
    const started = performance.now();
    withoutAddresses(text);
    expect(performance.now() - started).toBeLessThan(20);
  });
  it('mines at most HOOK_TEXT_CHARS of a text', () => {
    expect(withoutAddresses('x'.repeat(HOOK_TEXT_CHARS + 500)).length).toBe(HOOK_TEXT_CHARS);
  });
});

describe('time spans', () => {
  const material = (id: string, date: string): SaveMaterial =>
    ({ id, createdAt: new Date(`${date}T09:00:00Z`), kind: 'note', text: id, prompt: null, reflections: [], attachments: [] });
  const materials = new Map(['early:2026-03-01', 'mid:2026-05-01', 'late:2026-09-01', 'near:2026-09-20', 'x1:2026-01-01', 'x2:2026-08-01']
    .map(row => row.split(':') as [string, string]).map(([id, date]) => [id, material(id, date)]));

  it('names the earliest and latest save only when months apart and both are in the saves the writer and judge read', () => {
    expect(describeSignalSpan(['late', 'early', 'mid'], materials, new Set(['early', 'late']))).toEqual({
      firstSavedAt: materials.get('early')!.createdAt, latestSavedAt: materials.get('late')!.createdAt,
      early: { saveId: 'early' }, recent: { saveId: 'late' } });
    // One end unread, or a span of weeks (or one day): no span at all.
    expect(describeSignalSpan(['late', 'early'], materials, new Set(['late']))).toBeUndefined();
    expect(describeSignalSpan(['late', 'near'], materials, new Set(['late', 'near']))).toBeUndefined();
    expect(describeSignalSpan(['late'], materials, new Set(['late']))).toBeUndefined();
    expect(describeSignalSpan(['missing'], materials, new Set())).toBeUndefined();
  });

  it('reserves those saves inside a small fixed budget, once across signals', () => {
    const origins = new Map([['a', ['early', 'late']], ['b', ['early', 'late', 'mid']], ['c', ['x1', 'x2']], ['d', ['late', 'near']]]);
    expect(reserveSpanSaves(['a', 'b', 'c', 'd'], origins, materials, [], 4)).toEqual(['early', 'late', 'x1', 'x2']);
    expect(reserveSpanSaves(['a', 'c'], origins, materials, ['early'], 2)).toEqual(['late']);
  });
});

describe("the writer's saves with groups offered keep #550's guarantee", () => {
  // Twelve selected signals, one save each; S1 and S2 hold two more saves
  // each (the groups'), S3 a save from months earlier (its span).
  const day = (date: string) => new Date(`${date}T09:00:00Z`);
  const material = (id: string, date: string): SaveMaterial => ({ id, createdAt: day(date), kind: 'note', text: `words of ${id}`, prompt: null, reflections: [], attachments: [] });
  const signals = Array.from({ length: 12 }, (_, index) => ({ id: `S${index + 1}` }));
  const origins = new Map(signals.map((row, index) => [row.id, [`s${index + 1}`]]));
  origins.get('S1')!.push('a1', 'a2');
  origins.get('S2')!.push('b1', 'b2');
  origins.get('S3')!.push('s3old');
  const all = [...origins.values()].flat();
  const materials = new Map(all.map((id, index) => [id, material(id, id === 's3old' ? '2026-06-01' : `2026-11-${String(1 + (index % 27)).padStart(2, '0')}`)]));
  const quality = { signalOrigins: origins, materials, sourceTexts: new Map(all.map(id => [id, [`words of ${id}`]])) };
  const group = (saveIds: string[], signalIds: string[]) => ({ saveIds, signalIds, hook: { kind: 'phrase' as const, value: 'x' }, reason: 'r', score: 1, daysApart: 60, contextDistance: 1 });
  const groups = [group(['a1', 'a2'], ['S1']), group(['b1', 'b2'], ['S2'])];
  const covered = (saves: Array<{ signalIds: string[] }>) => new Set(saves.flatMap(save => save.signalIds));

  it('with room for everything, reads both groups and the span, and every signal still has a save', () => {
    const plan = planReaderSaves(signals, quality, groups, true, 24);
    expect(plan.groups).toHaveLength(2);
    expect(plan.spans).toBe(true);
    expect(covered(plan.saves).size).toBe(12);
  });

  it('when the reserves would crowd a signal out, drops the span first, then the lowest-ranked group', () => {
    // 13 saves: groups + span (6) leave 7 for nine signals; groups alone (4)
    // leave 9 for ten; the first group alone (2) leaves 11 for eleven.
    const plan = planReaderSaves(signals, quality, groups, true, 13);
    expect(plan.spans).toBe(false);
    expect(plan.groups).toEqual([groups[0]]);
    expect(covered(plan.saves).size).toBe(12);
    expect(plan.saves.map(save => save.id)).toEqual(expect.arrayContaining(['a1', 'a2']));
  });

  it("falls back to exactly #550's saves when no group fits", () => {
    const plan = planReaderSaves(signals, quality, groups, true, 12);
    expect(plan.groups).toEqual([]);
    expect(plan.saves).toEqual(chooseReadingSaves(signals, quality, 12));
  });

  it('counts a reserved save as its signals\' save for the round: no signal gets a second before every signal has one', () => {
    const saves = chooseReadingSaves(signals, quality, 14, 400, ['a1', 'a2']);
    expect(covered(saves).size).toBe(12);
    // S1 got its reserved two and nothing more; every other signal got one.
    expect(saves.filter(save => save.signalIds.includes('S1')).map(save => save.id).sort()).toEqual(['a1', 'a2']);
  });
});

describe('a reason is true of every save it names', () => {
  it('quotes a phrase as shared only when both saves wrote it the same way', () => {
    const rows = [save('2026-03-04', '가족', 'sig-a', "아빠는 항상 '밥 먹었어?'부터 물어본다."), save('2026-09-12', '일', 'sig-b', "후배한테 '밥 먹었니?'라고 물었다.")];
    const [group] = selectDistantGroups(rows);
    expect(group!.hook.kind).toBe('phrase');
    expect(group!.reason).not.toContain('same phrase');
    expect(group!.reason).toMatch(/^a similar phrase: "밥 먹었어" in one save and "밥 먹었니" in the other; /u);
  });

  it('shows each save its own form of a word', () => {
    const rows = [save('2026-01-05', 'work', 'sig-a', 'Walked the whole ward twice before handover.'), save('2026-06-05', 'home', 'sig-b', 'Walking the dog in the rain again.')];
    const reasons = selectDistantGroups(rows).map(group => group.reason);
    expect(reasons.some(reason => /a similar (act|word): "walked" in one save and "walking" in the other/u.test(reason))).toBe(true);
    expect(reasons.some(reason => /same (act|word) "walk/u.test(reason))).toBe(false);
  });

  it('says when a hook was only kept in a screenshot, never that the person wrote it twice', () => {
    const text = 'Leave it better than you found it.';
    const mixed = [save('2026-01-05', 'work', 'sig-a', text), { ...save('2026-06-05', 'home', 'sig-b', ''), texts: [], seen: [text] }];
    const [group] = selectDistantGroups(mixed);
    expect(group!.reason).toMatch(/^the phrase "[^"]+", typed in one save, in a screenshot in the other; /u);
    const both = mixed.map(row => ({ ...row, texts: [], seen: [text] }));
    expect(selectDistantGroups(both)[0]!.reason).toContain('in a screenshot in both saves');
  });
});

describe('offered groups are chosen against the saves read', () => {
  const material = (id: string, date: string, text = `words of ${id}`): SaveMaterial =>
    ({ id, createdAt: new Date(`${date}T09:00:00Z`), kind: 'note', text, prompt: null, reflections: [], attachments: [] });
  const ids = ['p1', 'p2', 'q1', 'q2', 'r1', 'r2', ...Array.from({ length: 16 }, (_, index) => `x${index}`)];
  const materials = new Map(ids.map((id, index) => [id, material(id, `2026-11-${String(1 + (index % 27)).padStart(2, '0')}`, id === 'q1' ? 'words of p1' : `words of ${id}`)]));
  const quality = { signalOrigins: new Map([['A', ids]]), materials, sourceTexts: new Map(ids.map(id => [id, [materials.get(id)!.text]])) };
  const group = (saveIds: string[]) => ({ saveIds, signalIds: ['A'], hook: { kind: 'phrase' as const, value: 'x' }, reason: 'r', score: 1, daysApart: 60, contextDistance: 1 });

  it("skips a candidate that repeats an offered save's material (the reader's fingerprint) and offers the next", () => {
    const [g1, g2, g3] = [group(['p1', 'p2']), group(['q1', 'q2']), group(['r1', 'r2'])];
    expect(planReaderSaves([{ id: 'A' }], quality, [g1, g2, g3], false).groups).toEqual([g1, g3]);
  });

  it('offers at most the group limit, after planning, from a longer list of candidates', () => {
    const many = Array.from({ length: 8 }, (_, index) => group([`x${index * 2}`, `x${index * 2 + 1}`]));
    const plan = planReaderSaves([{ id: 'A' }], quality, many, false);
    expect(plan.groups.length).toBeLessThanOrEqual(6);
    expect(new Set(plan.groups.flatMap(row => row.saveIds)).size).toBeLessThanOrEqual(10);
  });
});
