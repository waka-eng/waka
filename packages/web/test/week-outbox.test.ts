// @vitest-environment jsdom
/**
 * A SAVE MADE WITH NO NETWORK ARRIVES BY ITSELF (goal `the-week-comes-home`,
 * task E1): the network is cut, two saves are made (one in the cohort under
 * a moment), nothing is lost or reordered, and when the network returns the
 * same calls send them with the same request ids, so a retry keeps one save.
 * A placement that fails after its save landed is retried against that save.
 * A refusal the network will not change never blocks the queue: a refused
 * placement leaves the save private, a refused save goes back to being an
 * ordinary draft. A queued draft is never adopted by a composer.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `indexedDB` is `fake-indexeddb`, the
 * browser storage engine in Node; the real draft store runs on it, in its web
 * format (`lib/platform` says "not the native build"). The two HTTP calls,
 * `createInspiration` in `lib/api` and `placeInCohort` in `lib/api/cohorts`,
 * are swapped, because "the network is cut" and "refused" are what they
 * answer (`ApiError` from `lib/api/http` is the real class); media
 * upload is not exercised here (no media). Words mix Korean and English.
 * A link typed on the week goes up as a link attachment, as on Home, so the
 * page is fetched and read (audit 2026-12-23 finding 8).
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: false, bodies: [] as Array<{ text: string; kind?: string; attachments?: unknown[] }>, created: [] as Array<{ text: string; requestId: string }>, placed: [] as Array<[string, string, string | null]>, placeUp: true, refuseCreate: '', refusePlace: false }));
vi.mock('../src/lib/platform', () => ({ isMobileBuild: false }));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  createInspiration: async (input: { text: string }, options: { requestId: string }) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    if (net.refuseCreate && input.text.includes(net.refuseCreate)) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 400, message: 'refused' }); }
    net.bodies.push(input);
    const prior = net.created.find((row) => row.requestId === options.requestId);
    if (!prior) net.created.push({ text: input.text, requestId: options.requestId });
    return { id: `save-${options.requestId.slice(0, 8)}`, text: input.text };
  },
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (!net.up || !net.placeUp) throw new TypeError('Failed to fetch');
    if (net.refusePlace) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 404, message: 'Cohort not found' }); }
    net.placed.push([inspirationId, groupId, momentId]);
  },
}));

import { enqueueWeekSaves, flushWeekOutbox, weekOutboxWaiting } from '../src/lib/week-outbox';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  Object.assign(net, { up: false, bodies: [], created: [], placed: [], placeUp: true, refuseCreate: '', refusePlace: false });
});
afterEach(() => vi.unstubAllGlobals());

it('keeps saves made offline and sends them, in order, once the network returns', async () => {
  await enqueueWeekSaves(scope, [{ text: '첫 talk: small teams learn faster than big company', media: [] }], { groupId: 'cohort-1', momentId: 'moment-1' });
  await enqueueWeekSaves(scope, [{ text: 'Private thought, 나만 볼 것', media: [] }], null);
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
  await enqueueWeekSaves(scope, [{ text: 'In the cohort, 같이 보기', media: [] }], { groupId: 'cohort-1', momentId: null });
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
  await enqueueWeekSaves(scope, [{ text: '내 것 mine', media: [] }], null);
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

it('a refusal does not block the queue: a refused placement keeps the save private, a refused save goes back to the composer', async () => {
  const { loadInspirationDraft } = await import('../src/lib/inspiration-draft-store');
  net.up = true; net.refusePlace = true; net.refuseCreate = '거절 refused';
  await enqueueWeekSaves(scope, [{ text: '떠난 기수 left the cohort', media: [] }], { groupId: 'cohort-1', momentId: null });
  await enqueueWeekSaves(scope, [{ text: '거절 refused words', media: [] }], null);
  await enqueueWeekSaves(scope, [{ text: '그 뒤 after it', media: [] }], null);
  /* while queued, the composer's "newest draft" is none of them */
  expect(await loadInspirationDraft(scope)).toBeNull();
  const landed = await flushWeekOutbox(scope);
  expect(landed.map((row) => row.text)).toEqual(['떠난 기수 left the cohort', '그 뒤 after it']);
  expect(net.placed).toEqual([]);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect((await loadInspirationDraft(scope))?.text).toBe('거절 refused words');
});

it('a link typed on the week goes up as a link, so its page is read; words without one carry none', async () => {
  net.up = true;
  await enqueueWeekSaves(scope, [{ text: '이 글 좋다 https://example.org/yield-forecast?from=talk. small farms', media: [] }], { groupId: 'cohort-1', momentId: 'moment-1' });
  await enqueueWeekSaves(scope, [{ text: '링크 없는 메모, no link', media: [] }], null);
  await flushWeekOutbox(scope);
  expect(net.bodies[0]).toMatchObject({ kind: 'mixed', attachments: [{ type: 'link', url: 'https://example.org/yield-forecast?from=talk' }] });
  expect(net.bodies[1]).toMatchObject({ kind: 'note' });
  expect(net.bodies[1]!.attachments).toBeUndefined();
});
