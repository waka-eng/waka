// @vitest-environment jsdom
/**
 * A SAVE MADE WITH NO NETWORK ARRIVES BY ITSELF (goal `the-week-comes-home`,
 * task E1): the network is cut, two saves are made (one in the cohort under
 * a moment), nothing is lost or reordered, and when the network returns the
 * same calls send them with the same request ids, so a retry keeps one save.
 * A placement that fails after its save landed waits for that save (`cohort-placement`, real here).
 * A refusal the network will not change never blocks the queue: a refused
 * placement leaves the save private, a refused save goes back to being an
 * ordinary draft. A queued draft is never adopted by a composer.
 *
 * Since 2026-12-28 every save from home's note waits here too, so the rest of
 * the promise is held here: a lost answer is settled by asking, one stuck or
 * refused save stops nothing behind it, words wait where files cannot be
 * stored, a device that keeps nothing says so, and signing out loses nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `indexedDB` is `fake-indexeddb`, the
 * browser storage engine in Node; the real draft store runs on it, in its web
 * format (`lib/platform` says "not the native build"). The HTTP calls of
 * `lib/api` (`createInspiration`, the two reads that ask whether a save
 * arrived, and the upload's two steps) and `placeInCohort` in
 * `lib/api/cohorts` are one small server that keeps one save per request id,
 * as the real one does, because "the network is cut", "the answer was lost"
 * and "refused" are what they answer (`ApiError` from `lib/api/http` is the
 * real class). `Blob` is Node's, which this storage engine can clone. Words mix Korean and English.
 * A link typed on the week goes up as a link attachment, as on Home, so the
 * page is fetched and read (audit 2026-12-23 finding 8).
 */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: false, bodies: [] as Array<{ text: string; kind?: string; attachments?: unknown[] }>, created: [] as Array<{ text: string; requestId: string }>, placed: [] as Array<[string, string, string | null]>, placeUp: true, placeHangs: false, refuseCreate: '', refusePlace: false,
  loseAnswers: 0, busyFor: '', asked: 0, posts: 0, uploads: [] as string[], presigns: 0, uploadsUp: true, bucketEmpty: false, signedOut: false, removed: false }));
vi.mock('../src/lib/platform', () => ({ isMobileBuild: false }));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  createInspiration: async (input: { text: string; attachments?: Array<{ key?: string }> }, options: { requestId: string; signal?: AbortSignal }) => {
    if (!net.up || options.signal?.aborted) throw new TypeError('Failed to fetch');
    const { ApiError } = await import('../src/lib/api/http');
    net.posts += 1;
    if (net.signedOut) throw new ApiError({ status: 401, message: 'signed out' });
    if (net.refuseCreate && input.text.includes(net.refuseCreate)) throw new ApiError({ status: 400, message: 'refused' });
    if (net.busyFor && input.text.includes(net.busyFor)) throw new ApiError({ status: 503, message: 'busy' });
    if (net.bucketEmpty && input.attachments?.some((item) => item.key === 'object-1')) throw new ApiError({ status: 404, code: 'attachment_upload_missing', message: 'gone' });
    net.bodies.push(input);
    const prior = net.created.find((row) => row.requestId === options.requestId);
    if (!prior) net.created.push({ text: input.text, requestId: options.requestId });
    if (net.loseAnswers > 0) { net.loseAnswers -= 1; throw new ApiError({ status: 0, message: 'the answer was lost' }); }
    return { id: `save-${options.requestId.slice(0, 8)}`, text: input.text };
  },
  fetchInspirationSaveRequest: async (requestId: string) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    const { ApiError } = await import('../src/lib/api/http');
    net.asked += 1;
    if (net.removed) throw new ApiError({ status: 410, code: 'saved_item_removed', message: 'removed' });
    if (!net.created.some((row) => row.requestId === requestId)) throw new ApiError({ status: 404, code: 'save_not_found', message: 'no' });
    return { inspirationId: `save-${requestId.slice(0, 8)}` };
  },
  fetchInspiration: async (id: string) => ({ id, text: net.created.find((row) => id === `save-${row.requestId.slice(0, 8)}`)!.text }),
  presignAttachment: async () => {
    net.presigns += 1;
    const { ApiError } = await import('../src/lib/api/http');
    if (!net.up || !net.uploadsUp) throw new ApiError({ status: 0, message: 'no answer' });
    return { key: `object-${net.uploads.length + 1}`, uploadUrl: 'https://bucket.test', headers: {} };
  },
  uploadToPresignedUrl: async () => { net.uploads.push('up'); },
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (net.placeHangs) await new Promise(() => undefined);
    if (!net.up || !net.placeUp) throw new TypeError('Failed to fetch');
    if (net.refusePlace) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 404, message: 'Cohort not found' }); }
    net.placed.push([inspirationId, groupId, momentId]);
  },
  takeOutOfCohort: async () => { if (!net.up || !net.placeUp) throw new TypeError('Failed to fetch'); },
}));

import { cohortPlacementsWaiting, flushCohortPlacements, takeSaveOutOfCohort } from '../src/lib/cohort-placement';
import { Blob } from 'node:buffer';
import { clearInspirationDrafts, loadInspirationDraft } from '../src/lib/inspiration-draft-store';
import { enqueueWeekSaves, flushWeekOutbox, forgetWaitingSaves, refusedSave, reopenRefused, watchOutbox, weekOutboxWaiting } from '../src/lib/week-outbox';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('Blob', Blob);
  localStorage.clear();
  Object.assign(net, { up: false, bodies: [], created: [], placed: [], placeUp: true, placeHangs: false, refuseCreate: '', refusePlace: false,
    loseAnswers: 0, busyFor: '', asked: 0, posts: 0, uploads: [], presigns: 0, uploadsUp: true, bucketEmpty: false, signedOut: false, removed: false });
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

/* REPLACES "it stays in this line and is retried against that save" (2026-12-29):
   where a save stands in the cohort waits in one place, by save, so an older
   "public" held here can never go after a later "private". */
it('a photo and a voice note taken from a talk’s page keep the talk while they wait', async () => {
  await enqueueWeekSaves(scope, [{ text: '말로 저장', media: [], fromMoment: 'moment-1' },
    { text: '', media: [{ id: 'one', type: 'image', name: 'one.png', blob: new Blob(['x'], { type: 'image/png' }) as never }], fromMoment: 'moment-1' }], null);
  net.up = true;
  await flushWeekOutbox(scope);
  expect(net.bodies.map((body) => (body as { fromMoment?: string }).fromMoment)).toEqual(['moment-1', 'moment-1']);
  expect(net.placed, 'it was made public').toEqual([]);
});

it('a placement that fails after the save landed waits for that save, never a second save; made private meanwhile, it never goes in', async () => {
  net.up = true; net.placeUp = false;
  await enqueueWeekSaves(scope, [{ text: 'In the cohort, 같이 보기', media: [] }], { groupId: 'cohort-1', momentId: null });
  await enqueueWeekSaves(scope, [{ text: '마음이 바뀌었어요 changed my mind', media: [] }], { groupId: 'cohort-1', momentId: null });
  await flushWeekOutbox(scope);
  expect(net.created).toHaveLength(2);
  expect([weekOutboxWaiting(scope), cohortPlacementsWaiting(scope)]).toEqual([0, 2]);
  const [first, second] = net.created.map((one) => `save-${one.requestId.slice(0, 8)}`);
  await takeSaveOutOfCohort(scope, second!, 'cohort-1');
  net.placeUp = true;
  await flushWeekOutbox(scope); await flushCohortPlacements(scope);
  expect(net.created).toHaveLength(2);
  expect(net.placed).toEqual([[first, 'cohort-1', null]]);
  expect(cohortPlacementsWaiting(scope)).toBe(0);
});

it('a placement nobody answers does not hold back the save behind it (2026-12-29)', async () => {
  net.up = true; net.placeHangs = true;
  await enqueueWeekSaves(scope, [{ text: '답이 없는 자리 no answer', media: [] }], { groupId: 'cohort-1', momentId: null });
  await enqueueWeekSaves(scope, [{ text: '그 뒤 after it', media: [] }], null);
  await flushWeekOutbox(scope);
  expect(net.created).toHaveLength(2);
  expect([weekOutboxWaiting(scope), cohortPlacementsWaiting(scope)]).toEqual([0, 1]);
});

it('another profile on the same device sees none of it', async () => {
  await enqueueWeekSaves(scope, [{ text: '내 것 mine', media: [] }], null);
  expect(weekOutboxWaiting({ accountId: 'account-b', profileId: 'profile-b' })).toBe(0);
});

it('a refusal does not block the queue: a refused placement keeps the save private, a refused save goes back to the composer', async () => {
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
  /* it is kept and marked, not slipped into the next note; opened, it is an ordinary draft */
  expect(await loadInspirationDraft(scope)).toBeNull();
  expect(await reopenRefused(scope, refusedSave(scope)!)).toBe('거절 refused words');
  expect((await loadInspirationDraft(scope))?.text).toBe('거절 refused words');
  expect(refusedSave(scope)).toBeNull();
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

const picture = (id: string) => ({ id, type: 'image' as const, name: `${id}.png`, blob: new Blob([id], { type: 'image/png' }) as unknown as globalThis.Blob });

it('words written beside a picture are heard as they wait, with nothing sent', async () => {
  const { outboxHelp } = await import('../src/lib/outbox-help');
  await enqueueWeekSaves(scope, [{ text: '오늘 본 창문', media: [picture('one')] }], null); expect(outboxHelp(scope)).toBeNull();
  await enqueueWeekSaves(scope, [{ text: '나 진짜 죽고 싶어', media: [picture('two')] }], null); expect(outboxHelp(scope)).toBe('any');
});

it('an answer lost after the server kept the save is settled by asking: one save, sent once', async () => {
  net.up = true; net.loseAnswers = 1;
  await enqueueWeekSaves(scope, [{ text: '응답이 사라진 저장, a lost answer', media: [] }], null);
  await enqueueWeekSaves(scope, [{ text: '그다음 next', media: [] }], null);
  await expect(flushWeekOutbox(scope)).rejects.toThrow('the answer was lost');
  expect(weekOutboxWaiting(scope)).toBe(2);
  const landed = await flushWeekOutbox(scope);
  expect(landed.map((row) => row.text)).toEqual(['응답이 사라진 저장, a lost answer', '그다음 next']);
  expect(net.created).toHaveLength(2);
  expect(net.posts).toBe(2); /* the first was asked about, never posted again */
  expect(net.asked).toBe(1);
});

it('a save deleted elsewhere while it waited for its answer is let go, not made again', async () => {
  net.up = true; net.loseAnswers = 1;
  await enqueueWeekSaves(scope, [{ text: '지운 것 deleted', media: [] }], null);
  await expect(flushWeekOutbox(scope)).rejects.toThrow();
  net.removed = true;
  expect(await flushWeekOutbox(scope)).toEqual([]);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect(net.posts).toBe(1);
});

it('a picture this wifi cannot carry, and a save the server keeps failing on, are stepped past and still wait', async () => {
  net.up = true; net.uploadsUp = false; net.busyFor = '바쁜 busy';
  await enqueueWeekSaves(scope, [{ text: '', media: [picture('heavy')] }], null);
  await enqueueWeekSaves(scope, [{ text: '바쁜 busy one', media: [] }], null);
  await enqueueWeekSaves(scope, [{ text: '가벼운 글 light words', media: [] }], null);
  for (let i = 0; i < 6; i += 1) await flushWeekOutbox(scope).catch(() => undefined);
  expect(net.created.map((row) => row.text)).toEqual(['가벼운 글 light words']);
  expect(weekOutboxWaiting(scope)).toBe(2);
  /* and they never stand in front of what is written next */
  await enqueueWeekSaves(scope, [{ text: '새 글 newer words', media: [] }], null);
  const presigned = net.presigns; let before = -1;
  const stop = watchOutbox((one) => { if (one.kind === 'landed') before = net.presigns; });
  await flushWeekOutbox(scope).catch(() => undefined); stop();
  expect([net.created.at(-1)!.text, before]).toEqual(['새 글 newer words', presigned]);
  net.uploadsUp = true; net.busyFor = '';
  await flushWeekOutbox(scope);
  expect(net.created.map((row) => row.text)).toEqual(['가벼운 글 light words', '새 글 newer words', '', '바쁜 busy one']);
  expect(net.uploads).toHaveLength(1);
});

it('a session that ran out is not a refusal: everything waits for the sign-in', async () => {
  net.up = true; net.signedOut = true;
  await enqueueWeekSaves(scope, [{ text: '하나 one', media: [] }], null);
  await expect(flushWeekOutbox(scope)).rejects.toThrow();
  expect([weekOutboxWaiting(scope), refusedSave(scope)]).toEqual([1, null]);
  net.signedOut = false;
  expect(await flushWeekOutbox(scope)).toHaveLength(1);
});

it('signing out keeps what was pressed, pictures too; deleting the account does not', async () => {
  await enqueueWeekSaves(scope, [{ text: '', media: [picture('mine')] }], null);
  await clearInspirationDrafts(scope); /* what signing out runs */
  net.up = true;
  expect(await flushWeekOutbox(scope)).toHaveLength(1);
  expect(net.uploads).toHaveLength(1);
  net.up = false;
  await enqueueWeekSaves(scope, [{ text: '', media: [picture('gone')] }], null);
  await forgetWaitingSaves(scope);
  expect(weekOutboxWaiting(scope)).toBe(0);
});

it('another person signing in stops the send, and nothing of the first is refused or lost for it', async () => {
  net.up = true;
  await enqueueWeekSaves(scope, [{ text: '첫 사람 first person', media: [] }], null);
  const leaving = new AbortController(); leaving.abort(new Error('signed out'));
  await expect(flushWeekOutbox(scope, leaving.signal)).rejects.toThrow('signed out');
  expect([net.posts, weekOutboxWaiting(scope), refusedSave(scope)]).toEqual([0, 1, null]);
});

it('words wait where files cannot be stored; a picture there is refused before the note lets go of it', async () => {
  vi.stubGlobal('indexedDB', undefined);
  await enqueueWeekSaves(scope, [{ text: '글만 words only', media: [] }], null);
  await expect(enqueueWeekSaves(scope, [{ text: '', media: [picture('nowhere')] }], null)).rejects.toThrow();
  expect(weekOutboxWaiting(scope)).toBe(1);
  net.up = true;
  expect(await flushWeekOutbox(scope)).toHaveLength(1);
});

it('a full device says so: the press throws, and nothing waits that is not there', async () => {
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await expect(enqueueWeekSaves(scope, [{ text: '못 담은 글', media: [] }], null)).rejects.toThrow('full');
  full.mockRestore();
  expect(weekOutboxWaiting(scope)).toBe(0);
});

it('an upload the bucket no longer has goes up again from the bytes on the device', async () => {
  net.up = true; net.bucketEmpty = true;
  const news: string[] = []; const stop = watchOutbox((one) => { news.push(one.kind); });
  await enqueueWeekSaves(scope, [{ text: '사진과 글 both', media: [picture('again')] }], null);
  await expect(flushWeekOutbox(scope)).rejects.toThrow('gone');
  await flushWeekOutbox(scope); stop();
  expect(net.uploads).toHaveLength(2);
  expect(net.created).toHaveLength(1);
  expect(net.bodies.at(-1)!.attachments).toMatchObject([{ type: 'image', key: 'object-2' }]);
  expect(news.filter((kind) => kind === 'landed' || kind === 'rested')).toEqual(['landed', 'rested']);
});

/* ═══ MANY BROUGHT IN AT ONCE (2026-12-29) ═══ */
it('many brought in: the network goes half way, each arrives once and in order, and only the last speaks', async () => {
  const { enqueueBrought, flushWeekOutbox, watchOutbox, weekOutboxWaiting } = await import('../src/lib/week-outbox');
  const news: string[] = [];
  const stop = watchOutbox((now) => { if (now.kind === 'landed' || now.kind === 'rested') news.push(`${now.kind} ${now.among}`); if (now.kind === 'landed' && net.created.length === 2) net.up = false; });
  net.up = true;
  await enqueueBrought(scope, ['하나', '둘', '셋', '넷']);
  expect(weekOutboxWaiting(scope)).toBe(4); expect(weekOutboxWaiting(scope, true), 'they stand in nobody’s way').toBe(0);
  await expect(flushWeekOutbox(scope)).rejects.toThrow();
  expect(news).toEqual(['landed behind', 'landed behind', 'rested behind']);
  net.up = true; await flushWeekOutbox(scope); stop();
  expect(net.created.map((row) => row.text)).toEqual(['하나', '둘', '셋', '넷']);
  expect(net.bodies.map((body) => (body as { oneOfMany?: true }).oneOfMany ?? false)).toEqual([true, true, true, false]);
  expect(news.slice(3)).toEqual(['landed behind', 'landed last', 'rested last']);
  expect(net.placed).toEqual([]);
});
it('what they write meanwhile goes before the old notes', async () => {
  const { enqueueBrought, enqueueWeekSaves, flushWeekOutbox } = await import('../src/lib/week-outbox');
  await enqueueBrought(scope, ['옛 메모', '더 옛 메모']);
  await enqueueWeekSaves(scope, [{ text: '방금 쓴 것', media: [] }], null);
  net.up = true; await flushWeekOutbox(scope);
  expect(net.created.map((row) => row.text)).toEqual(['방금 쓴 것', '옛 메모', '더 옛 메모']);
});
/* The line of what waits is in the app's first file: the lists beside it were 55 KB on every page (2026-12-31). */
it('what every page has does not bring the lists of hard words with it', async () => {
  const { readFileSync } = await import('node:fs'), { resolve } = await import('node:path');
  for (const file of ['lib/week-outbox.ts', 'components/WeekOutboxFlush.tsx', 'lib/talk-notes.ts', 'lib/note-edit-drafts.ts']) expect(readFileSync(resolve(__dirname, '../src', file), 'utf8'), file).not.toMatch(/from ['"][^'"]*(?:help-heard|outbox-help|hard-words|weary-words|answer-typed)['"]/);
});
