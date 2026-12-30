// @vitest-environment jsdom
/** A PHOTO THE SERVER OF THE RELEASE BEFORE KEPT WITHOUT ITS TALK FINDS ITS PAGE BY ITSELF
 * (2026-12-30, `lib/talk-owed.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The network (`fetch`): one server that is the old one and
 * then the new one, and keeps one save per request id, as the real one does; `lib/auth-context`,
 * for who is signed in. Timers are fake so minutes can pass. The save, the resend, what waits on
 * the device and the sender are the real ones. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ account: { id: 'account-a' }, profile: { id: 'profile-a' } }) }));
import { WeekOutboxFlush } from '../src/components/WeekOutboxFlush';
import { createInspiration } from '../src/lib/api';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { talksOwed } from '../src/lib/talk-owed';
import { enqueueWeekSaves, weekOutboxWaiting } from '../src/lib/week-outbox';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let root: Root, server: 'old' | 'new' | 'down' | 'gone', posts: number, loseNext: boolean, here: string, fails: string;
let strangers = 404;
/** request id → the talk it stands with, null where it was kept without. */
const kept = new Map<string, string | null>();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); localStorage.clear(); kept.clear(); server = 'old'; posts = 0; loseNext = false; here = 'account-a'; fails = '';
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (server === 'down') throw new TypeError('Failed to fetch');
    const made = (id: string) => ({ id: `made-${id}`, profileId: 'profile-a', text: 'x' });
    if (url.endsWith('/auth/me')) return Response.json({ account: { id: here }, profile: { id: `profile-of-${here}` } });
    if (init.method !== 'POST') {
      const id = url.split('?')[0]!.split('/').at(-1)!;
      if (url.includes('/save-requests/')) return kept.has(id) ? Response.json({ saveRequest: { operation: 'inspiration', requestId: id, inspirationId: `made-${id}`, reflectionId: null, processing: { profileId: 'profile-a', inspirationId: `made-${id}` } } }) : Response.json({ error: 'none', code: 'save_not_found' }, { status: 404 });
      return Response.json({ inspiration: made(id.replace('made-', '')) });
    }
    posts += 1;
    const body = JSON.parse(String(init.body)) as { fromMoment?: string }, id = (init.headers as Record<string, string>)['Idempotency-Key']!;
    if (here !== 'account-a') return Response.json({ error: 'Profile not found' }, { status: strangers });
    if (fails === id) return Response.json({ error: 'broken' }, { status: 500 });
    if (server === 'gone') return Response.json({ error: 'removed', code: 'saved_item_removed' }, { status: 410 });
    if (server === 'old' && body.fromMoment) return Response.json({ error: 'Invalid capture payload', details: { body: ['Unrecognized key: "fromMoment"'] } }, { status: 400 });
    kept.set(id, body.fromMoment ?? kept.get(id) ?? null);
    if (loseNext) { loseNext = false; server = 'down'; throw new TypeError('Failed to fetch'); }
    return Response.json({ inspiration: made(id), ...(body.fromMoment ? { knowsTalks: true } : {}) });
  }));
  root = createRoot(document.createElement('div'));
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); vi.useRealTimers(); });
const pass = async (ms: number) => { for (let left = ms; left >= 0; left -= 1_000) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(left, 1_000)); }); };
const open = async () => { await act(async () => root.render(<WeekOutboxFlush />)); await pass(0); };
const take = () => act(async () => { await enqueueWeekSaves(scope, [{ text: '첫차 사진', media: [], fromMoment: 'talk-1' }], null); });

it('kept by the old server, tied once the new one answers, and then asked for no more', async () => {
  await open(); await take(); await pass(60_000);
  expect([...kept.values()], 'it was not kept').toEqual([null]);
  expect(weekOutboxWaiting(scope), 'it is said to wait, and it is saved').toBe(0);
  expect(talksOwed(scope)).toBe(true);
  server = 'down'; await pass(200_000);
  server = 'new'; await pass(301_000);
  expect([...kept.values()]).toEqual(['talk-1']);
  expect(talksOwed(scope)).toBe(false);
  const before = posts; await pass(600_000);
  expect(posts).toBe(before);
});
it('the page is closed in between', async () => {
  await open(); await take(); await pass(5_000);
  await act(async () => root.unmount()); server = 'new';
  root = createRoot(document.createElement('div')); await open();
  expect([...kept.values()]).toEqual(['talk-1']);
});
it('so is one whose answer was lost', async () => {
  await open(); loseNext = true; await take(); await pass(10_000);
  expect(kept.size).toBe(1);
  server = 'new'; await pass(301_000);
  expect([...kept.values()]).toEqual(['talk-1']); expect(talksOwed(scope)).toBe(false);
});
it('one they have deleted since is let go, and signing out leaves nothing of it', async () => {
  await open(); await take(); await pass(5_000); expect(talksOwed(scope)).toBe(true);
  server = 'gone'; await pass(301_000); expect(talksOwed(scope)).toBe(false);
  server = 'old'; await take(); await pass(5_000); expect(talksOwed(scope)).toBe(true);
  const gone = clearUnsentDrafts(scope); await pass(10_000); await gone; expect(talksOwed(scope)).toBe(false);
});
it.each([403, 404])('somebody else signed in from another tab (%s): it waits for the one it is of', async (status) => {
  strangers = status;
  await open(); await take(); await pass(5_000); expect(talksOwed(scope)).toBe(true);
  here = 'account-b'; server = 'new'; const before = posts; await pass(301_000);
  expect(posts, 'it was never asked for').toBeGreaterThan(before);
  expect(talksOwed(scope), 'the other person’s answer was taken for theirs').toBe(true);
  here = 'account-a'; await pass(301_000);
  expect([...kept.values()]).toEqual(['talk-1']); expect(talksOwed(scope)).toBe(false);
});
it('one the server keeps failing on holds back none behind it, and is still asked for', async () => {
  await open(); await take(); await pass(5_000); await take(); await pass(5_000);
  const [first, second] = [...kept.keys()] as [string, string];
  fails = first; server = 'new'; await pass(301_000);
  expect(kept.get(second)).toBe('talk-1'); expect(kept.get(first)).toBeNull(); expect(talksOwed(scope)).toBe(true);
  fails = ''; await pass(301_000);
  expect(kept.get(first)).toBe('talk-1'); expect(talksOwed(scope)).toBe(false);
});
it('after two days their words are off the device, whoever’s they are, and a newer one stays', async () => {
  const mine = 'waka.profile:account-a:profile-a:talksOwed', other = 'waka.profile:account-b:profile-b:talksOwed', day = 86_400_000;
  const row = (requestId: string, days: number) => ({ requestId, input: { text: `words of ${requestId}`, fromMoment: 'talk-1' }, at: Date.now() - days * day });
  localStorage.setItem(mine, JSON.stringify([row('old', 3), row('new', 1)])); localStorage.setItem(other, JSON.stringify([row('theirs', 3)]));
  await open();
  expect(localStorage.getItem(other)).toBeNull();
  expect(localStorage.getItem(mine)).not.toContain('words of old'); expect(localStorage.getItem(mine)).toContain('words of new');
});
it('today’s server owes nothing', async () => {
  server = 'new'; await open(); await take(); await pass(5_000);
  await act(async () => { await createInspiration({ text: 'a line' }, { profile: 'profile-a', requestId: 'plain' }); });
  expect(posts).toBe(2); expect(talksOwed(scope)).toBe(false);
});
