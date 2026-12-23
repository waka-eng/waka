// @vitest-environment jsdom
/**
 * A SAVE MADE WITH NO NETWORK ARRIVES BY ITSELF (goal `the-week-comes-home`,
 * task E1): the network is cut, two saves are made (one in the cohort under
 * a moment), nothing is lost or reordered, and when the network returns the
 * same calls send them with the same request ids, so a retry keeps one save.
 * A placement that fails after its save landed is retried against that save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `indexedDB` is `fake-indexeddb`, the
 * browser storage engine in Node; the real draft store runs on it, in its web
 * format (`lib/platform` says "not the native build"). The two HTTP calls,
 * `createInspiration` in `lib/api` and `placeInCohort` in `lib/api/cohorts`,
 * are swapped, because "the network is cut" is what they answer; media
 * upload is not exercised here (no media). Words mix Korean and English.
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: false, created: [] as Array<{ text: string; requestId: string }>, placed: [] as Array<[string, string, string | null]>, placeUp: true }));
vi.mock('../src/lib/platform', () => ({ isMobileBuild: false }));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  createInspiration: async (input: { text: string }, options: { requestId: string }) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    const prior = net.created.find((row) => row.requestId === options.requestId);
    if (!prior) net.created.push({ text: input.text, requestId: options.requestId });
    return { id: `save-${options.requestId.slice(0, 8)}`, text: input.text };
  },
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (!net.up || !net.placeUp) throw new TypeError('Failed to fetch');
    net.placed.push([inspirationId, groupId, momentId]);
  },
}));

import { enqueueWeekSave, flushWeekOutbox, weekOutboxWaiting } from '../src/lib/week-outbox';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  Object.assign(net, { up: false, created: [], placed: [], placeUp: true });
});
afterEach(() => vi.unstubAllGlobals());

it('keeps saves made offline and sends them, in order, once the network returns', async () => {
  await enqueueWeekSave(scope, { text: '첫 talk: small teams learn faster than big company', media: [], placement: { groupId: 'cohort-1', momentId: 'moment-1' } });
  await enqueueWeekSave(scope, { text: 'Private thought, 나만 볼 것', media: [], placement: null });
  await expect(flushWeekOutbox(scope)).rejects.toThrow('Failed to fetch');
  await expect(flushWeekOutbox(scope)).rejects.toThrow('Failed to fetch');
  expect(weekOutboxWaiting(scope)).toBe(2);
  expect(net.created).toEqual([]);

  net.up = true;
  const landed = await flushWeekOutbox(scope);
  expect(landed.map((row) => row.text)).toEqual(['첫 talk: small teams learn faster than big company', 'Private thought, 나만 볼 것']);
  expect(net.created.map((row) => row.text)).toEqual(landed.map((row) => row.text));
  expect(net.placed).toEqual([[landed[0]!.id, 'cohort-1', 'moment-1']]);
  expect(weekOutboxWaiting(scope)).toBe(0);
  /* nothing is sent twice */
  expect(await flushWeekOutbox(scope)).toEqual([]);
  expect(net.created).toHaveLength(2);
});

it('a placement that fails after the save landed is retried against that save, never a second save', async () => {
  net.up = true; net.placeUp = false;
  await enqueueWeekSave(scope, { text: 'In the cohort, 같이 보기', media: [], placement: { groupId: 'cohort-1', momentId: null } });
  await expect(flushWeekOutbox(scope)).rejects.toThrow('Failed to fetch');
  expect(net.created).toHaveLength(1);
  expect(weekOutboxWaiting(scope)).toBe(1);
  net.placeUp = true;
  await flushWeekOutbox(scope);
  expect(net.created).toHaveLength(1);
  expect(net.placed).toEqual([[`save-${net.created[0]!.requestId.slice(0, 8)}`, 'cohort-1', null]]);
  expect(weekOutboxWaiting(scope)).toBe(0);
});

it('another profile on the same device sees none of it', async () => {
  await enqueueWeekSave(scope, { text: '내 것 mine', media: [], placement: null });
  expect(weekOutboxWaiting({ accountId: 'account-b', profileId: 'profile-b' })).toBe(0);
});

it('one press: pictures with no words are a save each; with words, one save holds six and the rest stand alone', async () => {
  const { splitWeekPress } = await import('../src/lib/week-outbox');
  const pictures = Array.from({ length: 10 }, (_, i) => ({ id: `p-${i}`, type: 'image' as const, name: `화면 ${i}.png`, blob: new Blob(['x']) }));
  expect(splitWeekPress('', pictures).map((one) => [one.text, one.media.map((m) => m.id)])).toEqual(pictures.map((p) => ['', [p.id]]));
  const worded = splitWeekPress('작은 팀 small teams', pictures);
  expect(worded.map((one) => one.media.length)).toEqual([6, 1, 1, 1, 1]);
  expect(worded[0]!.text).toBe('작은 팀 small teams');
  expect(splitWeekPress('words only 글만', [])).toEqual([{ text: 'words only 글만', media: [] }]);
});
