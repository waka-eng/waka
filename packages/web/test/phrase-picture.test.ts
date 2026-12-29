/**
 * Which words of an inspiration may stand in a picture, where they stand, and what is read for them.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s `fetchInspiration` and `fetchAttachmentUrl`, which would
 * ask a server. The words, the order, the places and the arithmetic are the shipped ones; a letter's width is
 * a fixed share of its size here, since jsdom has no fonts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchInspiration } from '../src/lib/api';
import type { Inspiration } from '../src/lib/data';
import { tallArea } from '../src/lib/home-picture';
import { busyIn, cardOf, heldFirst, heldWithin, TALL, WIDE } from '../src/lib/phrase-paint';
import { arrange, beside, nearest, stands, type Measure, type Scene } from '../src/lib/phrase-places';
import { phraseOf, wordsLength } from '../src/lib/phrase-of';
import { hasPhrase, ownPhotos, phraseReader } from '../src/lib/phrase-reads';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchInspiration: vi.fn(), fetchAttachmentUrl: vi.fn() }));
const wide: Measure = (text, size) => wordsLength(text) * size * 0.9;

describe('the words of an inspiration', () => {
  it('are a run of what was saved, whole sentences, and never cut', () => {
    const long = '오늘도 책상 앞에 앉아서 한 시간 동안 폴더 정리만 했다. 잘하고 싶은 마음이 크면 시작을 못 한다. 그래서 그냥 삼십 분만 하기로 했다.';
    expect(phraseOf('일단 하자')).toEqual({ text: '일단 하자' });
    expect(phraseOf(long)).toEqual({ text: '오늘도 책상 앞에 앉아서 한 시간 동안 폴더 정리만 했다.' });
    expect(phraseOf(`${'아주 '.repeat(50)}길다`), 'nothing in it can stand alone').toBeNull();
  });
  it('of somebody else come with their name, or not at all', () => {
    expect(phraseOf('“질문이 남는 하루면 충분하다” — 한서우')).toEqual({ text: '“질문이 남는 하루면 충분하다”', source: '한서우' });
    expect(phraseOf('"You can start anything, but not everything." — A. Writer. Saw it on a wall.')).toEqual({ text: '"You can start anything, but not everything."', source: 'A. Writer' });
    expect(phraseOf('A day is enough.\n- Seo Han')).toEqual({ text: 'A day is enough.', source: 'Seo Han' });
    expect(phraseOf('“질문이 남는 하루면 충분하다”')).toBeNull();
    expect(phraseOf(`“질문이 남는 하루면 충분하다” — ${'긴 이름 '.repeat(20)}`), 'a name too long to say whole').toBeNull();
    expect(phraseOf('엄마가 “밥은” 하고 물었다')?.text, 'a word somebody said, in a line of theirs').toBe('엄마가 “밥은” 하고 물었다');
  });
  it('are never an address, nor only laughing', () => {
    for (const none of ['https://example.test/a', 'ㅋㅋㅋ', '', '…']) expect(phraseOf(none)).toBeNull();
    expect(phraseOf('막차 놓치고 걸었다 https://example.test/a')?.text).toBe('막차 놓치고 걸었다');
  });
});

const row = (id: string, preview: string, day: number, more: Partial<Inspiration> = {}) => ({ id, preview, isPublic: false, kind: 'note', source: 'app', capturedMs: day, updatedMs: day, attachments: [], reflectionCount: 0, ...more }) as unknown as Inspiration;
const photo = (id: string, readLine?: string) => ({ id, type: 'image' as const, label: `${id}.jpg`, ...(readLine ? { readLine } : {}) });

describe('what is read for it', () => {
  const rows = [row('new', '새로 쓴 말', 9), row('old', '오래된 말', 1), row('agent', '도우미가 쓴 말', 8, { source: 'agent' }), row('link', '링크 옆의 말', 7, { attachments: [{ id: 'l', type: 'link', label: 'A page' }] }), row('taken', '받아 적은 말', 6), row('shot', '사진 옆의 말', 5, { attachments: [photo('p1')] }), row('page', 'Photo', 4, { attachments: [photo('p2', '누가 보낸 말')] })];
  const HARD = new Set<string>();
  beforeEach(() => { HARD.clear(); vi.mocked(fetchInspiration).mockReset().mockImplementation(async id => ({ id, fitToShow: !HARD.has(id), text: rows.find(one => one.id === id)?.preview ?? '', conversationOrigin: id === 'taken' ? { conversationId: null, messageId: null, authorship: 'adopted' } : null }) as never); });

  /* REPLACES "the photo’s own words first, then what the thought stands on": WAKA puts none before another. */
  it('is theirs alone, the newest first and in no other order', async () => {
    const reader = phraseReader(rows), lines = await reader.ready(9);
    expect(lines.map(({ id }) => id)).toEqual(['new', 'shot', 'old']);
    expect([reader.ended(), reader.photoOf('shot')?.id, reader.photoOf('new')]).toEqual([true, 'p1', null]);
    const asked = vi.mocked(fetchInspiration).mock.calls.map(([id]) => id);
    expect(asked, 'a link’s words, or an agent’s, were opened').not.toEqual(expect.arrayContaining(['link']));
    expect(asked).not.toContain('agent');
  });
  it('has no row for one the server would not have held up, and neither has its photo', async () => {
    HARD.add('shot'); HARD.add('old');
    const reader = phraseReader([...rows, row('sea', 'Photo', 3, { attachments: [photo('p3')] })]);
    expect((await reader.ready(9)).map(({ id }) => id)).toEqual(['new']);
    expect((await reader.photos(9)).map(({ id }) => id)).toEqual(['p3']);
    /* An older server says nothing of it: then no. */
    vi.mocked(fetchInspiration).mockImplementation(async id => ({ id, text: '일단 하자' }) as never);
    expect(await phraseReader(rows).ready(9)).toEqual([]);
  });
  it('is read a few at a time, whole, and one that did not come is passed over', async () => {
    const reader = phraseReader(rows);
    vi.mocked(fetchInspiration).mockRejectedValueOnce(new Error('offline'));
    expect((await reader.ready(1)).map(({ id }) => id)).toEqual(['shot']);
    expect(vi.mocked(fetchInspiration).mock.calls).toHaveLength(3);
  });
  it('has photos of theirs, and no picture that is a page of words', () => {
    expect(ownPhotos(rows)).toEqual([{ id: 'p1', from: 'shot', ms: 5 }]);
  });
  it('is offered only where a line can stand', () => {
    expect(hasPhrase([rows[2]!, rows[3]!, rows[6]!])).toBe(false);
    expect(hasPhrase([rows[0]!])).toBe(true);
  });
});

describe('where they stand', () => {
  const scene: Scene = { W: 360, H: 640, being: { x: 180, y: 324 }, field: { x: 24, y: 44, x2: 336, y2: 592 }, clear: [{ x: 10, y: 160, x2: 350, y2: 262 }, { x: 115, y: 265, x2: 245, y2: 380 }] };
  const says = ['ㅋㅋ 배고파', '아 졸려', '좋아하는 걸 말할 때 자꾸 이유부터 대는 버릇이 있는데, 이유가 없어도 된다', '막차 놓치고 걸은 밤이 제일 좋았다', 'If a light is on, I go in', '일단 하자'];
  const three = (from: number) => [0, 1, 2].map(at => ({ id: `p${at}`, text: says[(from + at * (1 + from % 2)) % says.length]! })).filter((one, at, all) => all.findIndex(other => other.text === one.text) === at);

  it('covers neither WAKA, the bubble nor each other, whole, and the same twice', () => {
    for (let from = 0; from < 6; from += 1) {
      const lines = three(from), placed = arrange(lines, scene, wide);
      expect(placed).toHaveLength(lines.length);
      for (const one of placed) {
        expect(stands(one, scene, placed.filter(other => other !== one)), one.text).toBe(true);
        expect(one.lines.join(' ')).toBe(one.text);
        expect(one.size).toBeGreaterThanOrEqual(13);
      }
      expect(arrange(lines, scene, wide)).toEqual(placed);
    }
  });
  it('let go anywhere, a line stands at the nearest place it may', () => {
    const [one, ...rest] = arrange(three(1), scene, wide);
    for (const [x, y] of [[-90, -90], [180, 300], [500, 700], [40, 200], [rest[0]!.x, rest[0]!.y]] as const) {
      const to = nearest({ ...one!, x, y }, scene, rest)!;
      expect(stands({ ...one!, ...to }, scene, rest, 6), `${x} ${y}`).toBe(true);
    }
  });
  it('gives one more a place among those that stand, and moves none of them', () => {
    const [first, second, third] = three(1), stood = arrange([first!, second!], scene, wide), one = beside(third!, scene, stood, wide)!;
    expect(stands(one, scene, stood)).toBe(true);
    expect(one.lines.join(' ')).toBe(third!.text);
  });
  it('gives the last one up where there is no place for it', () => {
    const low: Scene = { ...scene, H: 440, field: { ...scene.field, y: 384, y2: 430 } };
    expect(arrange(three(0), low, wide).length).toBeLessThan(3);
  });
  it('WAKA holds any line whole, inside the picture, wherever it is let go', () => {
    for (const text of says) {
      const card = cardOf({ text }, wide), at = heldFirst(card);
      expect(card.lines.join(' ')).toBe(text);
      expect(card.w).toBeLessThanOrEqual(WIDE - 24);
      expect(heldWithin(card, at.x, at.y)).toEqual(at);
      const far = heldWithin(card, 999, 999);
      expect(far.x + card.w / 2).toBeLessThanOrEqual(WIDE);
      expect(far.y + card.h).toBeLessThanOrEqual(TALL - 40);
    }
  });
  it('comes up in the middle of the foot, and beside a face that is low in the photo', () => {
    const card = cardOf({ text: '막차' }, wide), face = (from: number, to: number) => { const lit = Array.from({ length: 36 * 64 }, (_, at) => (at % 36 >= from && at % 36 < to && at / 36 > 40 ? (Math.floor(at / 72) + (at % 36 >> 1)) % 2 : 0.4)); return { light: 0.4, busy: (box: Parameters<typeof busyIn>[1]) => busyIn(lit, box) }; };
    expect(heldFirst(card, { light: 0.4, busy: () => 0 }).x).toBe(WIDE / 2);
    expect(heldFirst(card, face(16, 36)).x).toBe(card.w / 2 + 14);
    expect(heldFirst(card, face(0, 20)).x).toBe(WIDE - card.w / 2 - 14);
    expect(heldFirst(card, face(0, 36)).x, 'no calmer corner').toBe(WIDE / 2);
  });
  it('is on a picture as tall as a wide window lets it be, and on all of a phone', () => {
    expect(tallArea({ w: 390, h: 844 }, { x: 20, y: 200, w: 350, h: 300 })).toEqual({ x: 0, y: 0, w: 390, h: 844 });
    const desk = tallArea({ w: 1440, h: 900 }, { x: 500, y: 200, w: 440, h: 400 });
    expect([desk.y, desk.h, desk.w]).toEqual([0, 900, 506]);
  });
});
