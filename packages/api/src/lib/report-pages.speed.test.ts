/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Invented text, plain functions.
 *
 * A report is made on the thread that answers everybody. Before this, 400
 * inspirations of 1,500 letters held it for seconds. The bound below is some ten
 * times what it takes on a busy machine, and far under what it took: it fails when
 * a rule walks a text once for each letter in it, and not when a machine is slow.
 */
import { describe, expect, it } from 'vitest';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';
import { filmOf } from './report-film.js';
import { hardStretch, otherTitles, ownPieces, readable, REPORT_LETTERS_IN_ALL, REPORT_LETTERS_READ, settleReport, untouchable, type ReportSave } from './report-pages.js';
import { quotedSpans } from './top-of-mind-quality.js';

const SAID = ['오늘은 도서관 창가에서 책을 읽었다', '비 오는 날 옥상', '언젠가 책방 열고 싶다', '왜 이렇게 조용한지 모르겠네', 'i keep thinking about the old pool', '그래서 그냥 걸었다', '빵집 앞 의자'];
const long = (size: number, from: number) => { let text = ''; for (let i = from; text.length < size; i += 1) text += `${SAID[i % 7]} ${String.fromCodePoint(0xac00 + (i * 37) % 11172)}${i % 3 ? '. ' : ', '}`; return text.slice(0, size); };
const save = (text: string, at = 0, more: Partial<ReportSave> = {}): ReportSave => ({ id: `s${at}`, savedAt: new Date(1.79e12 - at * 3.6e6), text, ...more });
/** Everything one press asks for. */
const press = (saves: readonly ReportSave[]) => { const from = performance.now(); settleReport({ draft: null, saves, name: '서이', season: 'winter' }); otherTitles(saves, '', []); filmOf(saves, { season: 'winter' }); hardStretch(saves, new Date()); return performance.now() - from; };
const BOUND_MS = 3_000;

describe('how long a report holds the thread', () => {
  it('is short for 400 inspirations of 1,500 letters', () => {
    expect(press(Array.from({ length: 400 }, (_, at) => save(long(1_500, at), at)))).toBeLessThan(BOUND_MS);
  });
  it('is short for text made to be slow, at the longest anybody can save and at 100,000 letters', () => {
    const hostile = ['ㅋ', ' ', '\n ', '가', 'a', '.', '…', '“', '"“', '「', ')', '언젠가 책방 열고 싶다. ', '언젠가 책방 열고 싶다? 면 ', '면 ', '여행 가 ', '우리 ', 'one day i want to learn ', 'www.a ', '좋다 https://a.b ', '@가', '가이 ', 'with ', '<', '- ', '😀'];
    for (const piece of hostile) for (const size of [MAX_TEXT_CHARS, 100_000]) {
      const text = `${piece.repeat(Math.ceil(size / piece.length)).slice(0, size - 1)}a`;
      const took = press([save(text), save('비 오는 날 옥상', 1, { answers: [text] }), save(text, 2, { arrivedVia: 'share' })]);
      expect(took, `${JSON.stringify(piece)} x ${size}`).toBeLessThan(BOUND_MS);
    }
  });
});

describe('how much of it is read', () => {
  it('cuts lines from the start, up to the end of a sentence, never from half of one', () => {
    const [read] = ownPieces(save(long(5_000, 0)));
    expect(read!.length).toBeLessThanOrEqual(REPORT_LETTERS_READ); expect(read!.length).toBeGreaterThan(REPORT_LETTERS_READ / 2); expect(read).toMatch(/[.]$/u);
    expect(ownPieces(save('가'.repeat(5_000)))).toEqual([]);
  });
  it('still sees grief past where lines are cut from, and trusts nothing it cannot see the end of', () => {
    expect(untouchable(save(long(5_000, 0)))).toBe(false);
    expect(untouchable(save(`${long(5_000, 0)} 할아버지 장례식 끝나고 먹은 국수`))).toBe(true);
    expect(untouchable(save(long(MAX_TEXT_CHARS + 1, 0)))).toBe(true);
  });
  it('reads the newest first and stops, answers and photo descriptions counted', () => {
    const half = 'a'.repeat(REPORT_LETTERS_IN_ALL / 2);
    expect(readable([save(half, 0), save('', 1, { answers: [half] }), save('b', 2), save('', 3)]).map(one => one.id)).toEqual(['s0', 's1']);
    expect(readable([save('a', 0), save('b', 1)])).toHaveLength(2);
  });
  it('finds what stands in quote marks, as before, without going over the text for each mark', () => {
    const old = (text: string) => [...text.matchAll(/"([^"]+)"|“([^”]+)”|‘([^’]+)’|「([^」]+)」|『([^』]+)』/gu)].map(found => (found.slice(1).find(Boolean) ?? '').trim()).filter(Boolean);
    const marks = ['"', '“', '”', '‘', '’', '「', '」', '『', '』', '가', ' ', 'b'];
    let seed = 7; const next = () => (seed = (seed * 48271) % 2147483647);
    for (let i = 0; i < 4_000; i += 1) { const text = Array.from({ length: next() % 14 }, () => marks[next() % marks.length]).join(''); expect(quotedSpans(text), text).toEqual(old(text)); }
  });
});
