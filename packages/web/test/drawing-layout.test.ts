/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The grammar and the layout are
 * pure, so thousands of made-up specs are laid out here for real.
 *
 * THE CLASS OF PROBLEM THIS HOLDS (founder's sketches, 2026-12-28): labels
 * that sat on lines. Whatever a model composes, the drawing is clean or there
 * is none: no two words overlap, no line crosses a word, nothing leaves the
 * frame, all text fits, at a small phone, a phone and a wide page, in both
 * languages.
 */
import { describe, expect, it } from 'vitest';
import { DRAWING_ARRANGEMENTS, DRAWING_PLACES, DRAWING_RELATIONS, drawingShapeIssue, type DrawingSpec, type DrawingThing } from '../src/lib/drawing-spec';
import { DRAWING_MAX_HEIGHT, DRAWING_MAX_WIDTH, DRAWING_MIN_WIDTH, drawable, drawingFault, layDrawing, textWidth, wrapWords, type DrawingForm, type DrawnNode } from '../src/lib/drawing-layout';
import { drawingInWords } from '../src/lib/drawing-words';

const KO = ['밤', '빵집의 불', '비어 있는 시간', '같이 새운 밤', '하나만 끝내기', '남들이 다 가고 난 뒤의', '고장 난 스피커를 고치는 일', '도서관 맨 위층', '질문', '매끄러운 발표', '안 하는 시간', '가는 길', '내 손으로 여는 가게', '드러머의 기다림', '마감 전날 저녁', '부르면 오는 사람들'];
const EN = ['dusk', 'the bakery light', 'an hour nobody wants', 'posters with the club', 'finish only one', 'the kiln at two in the morning', 'someone asks', 'a gap', 'the library top floor', 'quiet with other people', 'a smooth talk', 'letting the dough sit', 'heavier legs', 'the shop I run', 'what the drummer waits for', 'easier to skip'];
/** A small seeded generator, so a failure names a spec that can be run again. */
function dice(seed: number) { let at = seed * 2654435761 >>> 0 || 1; const next = () => { at ^= at << 13; at >>>= 0; at ^= at >>> 17; at ^= at << 5; at >>>= 0; return at / 2 ** 32; };
  return { chance: (odds: number) => next() < odds, below: (max: number) => Math.floor(next() * max), pick: <T,>(from: readonly T[]): T => from[Math.floor(next() * from.length)]! }; }
function anySpec(seed: number): { spec: DrawingSpec; kinds: Map<string, DrawingForm> } {
  const d = dice(seed), pool = [...(d.chance(0.5) ? KO : EN)], count = 2 + d.below(6), arrange = d.pick(DRAWING_ARRANGEMENTS);
  const things: DrawingThing[] = Array.from({ length: count }, (_, at) => ({ id: 'abcdefg'[at]!, words: pool.splice(d.below(pool.length), 1)[0]!,
    ...(d.chance(0.15) ? { state: d.pick(['not_yet', 'not_taken'] as const) } : {}),
    ...(arrange === 'time' && d.chance(0.8) ? { at: d.pick(['before', 'now', 'after'] as const) } : arrange === 'two_ways' ? { at: d.pick(DRAWING_PLACES.slice(3)) } : {}),
    ...(arrange === 'time' && seed % 5 === 0 ? { way: d.pick(['rises', 'fades'] as const) } : {}) }));
  const kinds = new Map<string, DrawingForm>(); for (const thing of things) if (d.chance(0.35)) kinds.set(thing.id, d.pick(['inspiration', 'line', 'principle'] as const));
  const links = arrange === 'two_ways' || things[0]!.way ? [] : things.slice(1).flatMap((thing, at) => { const other = things[d.below(at + 1)]!, how = arrange === 'beside' ? 'shares' as const : arrange === 'inside' ? 'contains' as const : d.pick(DRAWING_RELATIONS); return [d.chance(0.6) ? { from: other.id, to: thing.id, how } : { from: thing.id, to: other.id, how }]; });
  if (arrange === 'circling' && count > 2 && d.chance(0.7)) { const ring = things.slice(0, Math.min(count, 3 + d.below(2))); links.splice(0, ring.length - 1, ...ring.slice(1).map((thing, at) => ({ from: ring[at]!.id, to: thing.id, how: 'leads' as const })), { from: ring.at(-1)!.id, to: 'a', how: 'feeds' }); }
  else if (links.length && d.chance(0.4)) links.push({ from: things.at(-1)!.id, to: things[0]!.id, how: 'feeds' });
  return { spec: { arrange, things, links, lit: d.pick(things).id, ...(arrange === 'two_ways' || d.chance(0.2) ? { ends: d.chance(0.5) ? ['혼자', '여럿이서'] : ['alone', 'together'] } : {}), ...(arrange === 'two_ways' ? { sides: ['조용한', '시끄러운'] } : {}) }, kinds };
}

describe('any spec the grammar allows', () => {
  it('is drawn cleanly at every width, or not at all', () => {
    let valid = 0, drawn = 0; const as = new Map<string, number>();
    for (let seed = 1; seed <= 4000; seed += 1) {
      const { spec, kinds } = anySpec(seed);
      if (drawingShapeIssue(spec)) continue;
      valid += 1;
      for (const width of [DRAWING_MIN_WIDTH, 342, DRAWING_MAX_WIDTH, 1000]) {
        const drawing = layDrawing(spec, kinds, width);
        if (!drawing) continue;
        if (width === 342) { drawn += 1; as.set(drawing.as, (as.get(drawing.as) ?? 0) + 1); }
        expect(drawingFault(drawing), `seed ${seed} at ${width}`).toBeNull();
        expect(drawing.height).toBeLessThanOrEqual(DRAWING_MAX_HEIGHT);
        /* One light, and no more than two others (three, only going round). */
        expect(drawing.nodes.filter(node => node.lit).map(node => node.id), `seed ${seed} loses its light`).toEqual([spec.lit]);
        expect(drawing.nodes.length).toBeGreaterThan(drawing.as === 'ways' ? 0 : 1); expect(drawing.nodes.length).toBeLessThanOrEqual(drawing.as === 'round' ? 4 : 3);
        for (const node of drawing.nodes) expect(node.lines.join(' ')).toBe(spec.things.find(thing => thing.id === node.id)!.words);
        for (const path of drawing.lines.map(line => line.d)) expect(path).toMatch(/^[ML\d .-]*$/u);
      }
    }
    if (process.env.SHOW_DRAWN) console.info({ valid, drawn, as });
    expect(valid).toBeGreaterThan(1500);
    /* Most of what the grammar allows can be drawn, and every arrangement is reached. */
    expect(drawn / valid).toBeGreaterThan(0.5);
    expect([...as.keys()].sort()).toEqual(['corners', 'inside', 'meet', 'pair', 'part', 'round', 'through', 'ways', 'weigh']);
  }, 60_000);
  it('the check itself sees each fault it is there for', () => {
    const node = (over: Partial<DrawnNode>): DrawnNode => ({ id: 'a', form: 'idea', lit: false, x: 20, y: 20, w: 60, h: 20, lines: ['밤'], size: 14, leading: 20, dot: null, step: 0, ...over });
    const line = (points: Array<[number, number]>) => ({ d: '', points, dotted: false, lit: false, quiet: false, step: 0 });
    const base = { width: 342, height: 200, nodes: [node({})], lines: [], words: [], rings: [] };
    expect(drawingFault(base)).toBeNull();
    expect(drawingFault({ ...base, nodes: [node({}), node({ id: 'b', x: 70 })] })).toMatch(/meets/);
    expect(drawingFault({ ...base, nodes: [node({ x: 300 })] })).toMatch(/leaves/);
    expect(drawingFault({ ...base, lines: [line([[10, 30], [40, 30]])] })).toMatch(/crosses/);
    expect(drawingFault({ ...base, nodes: [node({ lines: ['아주 길어서 들어가지 않는 말'] })] })).toMatch(/fit/);
    expect(drawingFault({ ...base, rings: [{ x: 60, y: 60, r: 40, lit: false, dotted: false, step: 0 }] })).toMatch(/circle crosses/);
    expect(drawingFault({ ...base, height: DRAWING_MAX_HEIGHT + 1 })).toBe('too tall');
  });
});

describe('the worked examples, which are the known good arrangements', () => {
  const thing = (id: string, words: string, over: Partial<DrawingThing> = {}): DrawingThing => ({ id, words, ...over });
  const cases: Array<[string, DrawingSpec, Array<[string, DrawingForm]>]> = [
    ['meet', { arrange: 'meeting', things: [thing('a', '밤에 혼자 가마 앞'), thing('b', '새벽 빵집의 불'), thing('c', '비어 있는 시간'), thing('d', '남들이 없는 시간에 제일 나답다', { from: 3 })], links: [{ from: 'a', to: 'c', how: 'leads' }, { from: 'b', to: 'c', how: 'leads' }, { from: 'd', to: 'c', how: 'holds_up' }], lit: 'c' }, [['a', 'inspiration'], ['b', 'inspiration'], ['d', 'principle']]],
    ['weigh', { arrange: 'weighing', things: [thing('p', 'Your best work happens alone', { from: 3 }), thing('a', 'the empty top floor'), thing('c', 'posters with the club')], links: [{ from: 'a', to: 'p', how: 'holds_up' }, { from: 'c', to: 'p', how: 'pulls' }], lit: 'c' }, [['p', 'line'], ['a', 'inspiration']]],
    ['round', { arrange: 'circling', things: [thing('a', 'a rough talk'), thing('b', 'a gap people see'), thing('c', 'someone asks')], links: [{ from: 'a', to: 'b', how: 'leads' }, { from: 'b', to: 'c', how: 'leads' }, { from: 'c', to: 'a', how: 'feeds' }], lit: 'c' }, []],
    ['through', { arrange: 'branching', things: [thing('a', '발표 부탁'), thing('b', '거절', { state: 'not_taken' }), thing('c', '일단 하기'), thing('d', '다음 부탁')], links: [{ from: 'a', to: 'b', how: 'leads' }, { from: 'a', to: 'c', how: 'leads' }, { from: 'c', to: 'd', how: 'leads' }, { from: 'd', to: 'c', how: 'feeds' }], lit: 'd' }, []],
    ['meet', { arrange: 'beside', things: [thing('a', '드러머의 기다림'), thing('b', '빵 반죽의 밤'), thing('c', '안 하는 시간')], links: [{ from: 'a', to: 'c', how: 'shares' }, { from: 'b', to: 'c', how: 'shares' }], lit: 'c', ends: ['전에', '지금'] }, [['b', 'inspiration']]],
  ];
  it.each(cases)('%s', (as, spec, kinds) => {
    expect(drawingShapeIssue(spec, new Map([[3, 'line']]))).toBeNull();
    expect(layDrawing(spec, new Map(kinds), 342)?.as).toBe(as);
    expect(drawable(spec, new Map(kinds))).toBe(true);
  });
  it('one that does not go round is not drawn as if it did', () => {
    const spec = { ...cases[0]![1], arrange: 'circling' as const };
    expect(layDrawing(spec, new Map(cases[0]![2]), 342)?.as).toBe('meet');
  });
  it('says the same thing in words, with the particles Korean needs', () => {
    expect(drawingInWords(cases[0]![1], true)).toContain('‘남들이 없는 시간에 제일 나답다’가 ‘비어 있는 시간’을 받쳐 줘요');
    expect(drawingInWords(cases[1]![1], false)).toContain('“posters with the club” pulls against “Your best work happens alone”');
  });
});

describe('the grammar', () => {
  const ok: DrawingSpec = { arrange: 'layered', things: [{ id: 'a', words: '밤' }, { id: 'b', words: '불' }], links: [{ from: 'a', to: 'b', how: 'leads' }], lit: 'b' };
  it.each<[string, DrawingSpec, string]>([
    ['a thing nothing holds', { ...ok, things: [...ok.things, { id: 'c', words: '빵' }] }, 'loose'],
    ['no point', { ...ok, lit: 'z' }, 'lit'],
    ['words longer than fit', { ...ok, things: [{ id: 'a', words: '이 말은 한 가지 것에 붙이기에는 너무 길어요' }, ok.things[1]!] }, 'words'],
    ['the same thing twice', { ...ok, things: [ok.things[0]!, { id: 'b', words: '밤' }] }, 'words'],
    ['a link to nothing', { ...ok, links: [{ from: 'a', to: 'z', how: 'leads' }] }, 'links'],
    ['two directions with no names', { ...ok, arrange: 'two_ways', links: [] }, 'ends'],
  ])('refuses %s', (_, spec, issue) => expect(drawingShapeIssue(spec)).toBe(issue));
});

it('words are wrapped in as few even lines as fit, and never broken', () => {
  expect(wrapWords('남들이 없는 시간에 제일 나답다', 120, 13.5)).toEqual(['남들이 없는 시간에', '제일 나답다']);
  expect(wrapWords('supercalifragilistic', 60, 14)).toBeNull();
  expect(textWidth('밤에 혼자', 10)).toBeGreaterThan(36);
});
