// @vitest-environment jsdom
/**
 * WHICH WAY THE SEASONS RUN, WORKED OUT HERE AND SENT ALONE (founder,
 * 2026-12-06: store only a season zone, never the time zone).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/http`'s `requestVoid`, the
 * one HTTP call, recorded so the test can read exactly what would leave the
 * device. The device's clock rules are passed in rather than faked globally.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('../src/lib/api/http', async (original) => ({
  ...await original<typeof import('../src/lib/api/http')>(),
  requestVoid: async (...args: unknown[]) => { sent.calls.push(args); },
}));

import { reportSeasonZone, seasonZoneHere } from '../src/lib/season-zone';

/** Minutes behind UTC in January and July, as `getTimezoneOffset` reports. */
const clocks = (january: number, july: number) => (at: Date) => (at.getMonth() === 0 ? january : july);

beforeEach(() => { sent.calls = []; localStorage.clear(); });

it('reads the hemisphere from daylight saving, and the name only when there is none', () => {
  expect(seasonZoneHere('America/New_York', clocks(300, 240))).toBe('north');
  expect(seasonZoneHere('Australia/Sydney', clocks(-660, -600))).toBe('south');
  expect(seasonZoneHere('Asia/Seoul', clocks(-540, -540))).toBe('north');
  expect(seasonZoneHere('Australia/Brisbane', clocks(-600, -600))).toBe('south');
  expect(seasonZoneHere('America/Sao_Paulo', clocks(180, 180))).toBe('south');
  expect(seasonZoneHere('Asia/Singapore', clocks(-480, -480))).toBe('none');
  expect(seasonZoneHere('America/Bogota', clocks(300, 300))).toBe('none');
});

it('sends the zone word alone, once per zone, and again when it changes', async () => {
  await reportSeasonZone('profile-1', 'north');
  await reportSeasonZone('profile-1', 'north');
  expect(sent.calls).toHaveLength(1);
  expect(sent.calls[0]![1]).toBe('PATCH');
  expect(sent.calls[0]![2], 'nothing but the zone leaves the device').toEqual({ seasonZone: 'north' });
  expect(JSON.stringify(sent.calls), 'a time zone left the device').not.toMatch(/timeZone|Asia\/|America\/|Europe\/|Australia\//);
  await reportSeasonZone('profile-1', 'south');
  expect(sent.calls.map(call => call[2])).toEqual([{ seasonZone: 'north' }, { seasonZone: 'south' }]);
});
