/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Invented people, plain functions. */
import { describe, expect, it } from 'vitest';

import { REPORT_PEOPLE } from '../../test/fixtures/report-people.js';
import { hardStretch, type ReportSave } from './report-lines.js';

const now = new Date('2026-12-29T12:00:00Z');
const save = (id: string, daysAgo: number, text: string): ReportSave => ({ id, savedAt: new Date(now.getTime() - daysAgo * 86_400_000), text });
const plain = (count: number) => Array.from({ length: count }, (_, i) => save(`p${i}`, i + 1, '반죽은 재촉하면 티가 난다'));

describe('a hard stretch', () => {
  it('is two hard days or more, and a quarter of what they saved lately', () => {
    const hard = [save('a', 9, '병원 복도 의자는 왜 다 초록색일까'), save('b', 28, '요즘 잠이 안 와서 새벽에 식빵 굽는다')];
    expect(hardStretch([...hard, ...plain(3)], now)).toBe(true);
    expect(hardStretch([hard[0]!, ...plain(3)], now)).toBe(false);
    expect(hardStretch([...hard, ...plain(20)], now)).toBe(false);
  });
  it('is only the one of the nine who had one', () => {
    const at = new Date('2026-12-29T12:00:00Z');
    expect(REPORT_PEOPLE.filter(one => hardStretch(one.saves, at)).map(one => one.key)).toEqual(['eunsu']);
  });
  it('is over when it is long ago, and is nothing with nothing saved', () => {
    expect(hardStretch([save('a', 60, '병원 복도 의자는 왜 다 초록색일까'), save('b', 70, '할아버지 장례식 끝나고 먹은 국수'), ...plain(2)], now)).toBe(false);
    expect(hardStretch([], now)).toBe(false);
  });
});
