// @vitest-environment jsdom
/**
 * SHARED TO THE INSTALLED APP, from the app's own folder to `/share` and the home's
 * waiting shares, on the website's own road.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform`, because its other half is a
 * phone: the app's folder is a list here, with what was taken out of it recorded.
 * `lib/auth-context` states who is signed in to `/share`, and whether they pressed Sign out. Left real: `ShareArrival`,
 * the router, `shares-waiting`, `shared-pictures`, and signing out (`draft-eviction`).
 * `indexedDB` is `fake-indexeddb`, a real engine; `Blob` and `File` are Node's, which
 * can be stored in it.
 */
import { act, useState } from 'react';
import { Blob, File } from 'node:buffer';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Share = { id: string; title: string; text: string; url?: string; left?: string; missed?: string; pictures: Array<{ path: string; name: string; type: string }> };
const P = vi.hoisted(() => ({ iphone: false, waits: [] as unknown[], calls: [] as string[], came: null as null | (() => void), broken: false, removes: false, byHand: false, who: null as string | null }));
vi.mock('../src/lib/platform', () => {
  const inbox = {
    take: async () => [...P.waits], done: async (id: string) => { P.calls.push(`done ${id}`); P.waits = P.waits.filter((one) => (one as { id: string }).id !== id); },
    forget: async () => { P.calls.push('forget'); P.waits = []; },
    read: async ({ name, type }: { name: string; type: string }) => { if (P.broken) throw new Error('gone'); return new (globalThis as unknown as { File: typeof File }).File([new Uint8Array([1, 2, 3])], name, { type }); },
    onCame: async (listener: () => void) => { P.came = listener; return () => { P.came = null; }; },
  };
  return { isMobileBuild: true, mobileDiagnosticsEnabled: false, platformServices: async () => ({ shared: { ...inbox, opens: !P.iphone, belongTo: async (who: string) => { P.calls.push(`for ${who}`); }, nobody: async () => { P.calls.push('for nobody'); return P.removes; } } }) };
});
vi.mock('../src/lib/auth-context', async (original) => ({ ...await original<typeof import('../src/lib/auth-context')>(), signedOutByHand: () => P.byHand, useOptionalAuth: () => ({ isLoading: false, account: P.who ? { id: P.who } : null }) }));
import { ShareArrival } from '../src/components/ShareArrival';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { useSharedIn, type WhoIsHere } from '../src/lib/shared-in';
import { holdSharedPictures } from '../src/lib/shared-pictures';
import { takeSharesIn } from '../src/lib/shares-come-in';
import { sharesAtTheDoor } from '../src/lib/shares-waiting';

const ME = { accountId: 'account-1', profileId: 'profile-1' };
const words = (id: string, text: string, more: Partial<Share> = {}): Share => ({ id, title: '', text, pictures: [], ...more });
const picture = (id: string, more: Partial<Share> = {}): Share => ({ id, title: '', text: '', pictures: [{ path: `/kept/${id}/0`, name: 'river.jpg', type: 'image/jpeg' }], ...more });
let root: Root, host: HTMLDivElement, go: (to: string) => void, goWith: (to: string, state: unknown) => void, be: (who: WhoIsHere) => void, seen: string[];
function App({ first }: { first: WhoIsHere }) {
  const [who, setWho] = useState(first), at = useLocation(); be = setWho; const to = useNavigate(); go = to; goWith = (path, state) => to(path, { state });
  seen.push(at.pathname); useSharedIn(who);
  return <Routes><Route path="/share" element={<ShareArrival />} /><Route path="*" element={<output>{at.pathname}{at.search}{at.state ? ` ${JSON.stringify(at.state)}` : ''}</output>} /></Routes>;
}
const settle = () => act(async () => { for (let i = 0; i < 6; i += 1) await new Promise((done) => setTimeout(done, 10)); });
async function open(path = '/', more: Partial<WhoIsHere> = {}) {
  P.who = 'account' in more ? more.account! : 'account-1';
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><App first={{ account: P.who, known: true, cardHeld: false, ...more }} /></MemoryRouter>));
  await settle();
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); Object.assign(P, { iphone: false, waits: [], calls: [], came: null, broken: false, removes: false, byHand: false }); seen = [];
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob); vi.stubGlobal('File', File);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('ANDROID: what opened WAKA goes to /share, then waits on home under them, and leaves the app\'s folder', async () => {
  P.waits = [words('one', 'https://example.test/a', { title: 'A page' })];
  await open(); expect(seen).toContain('/share'); expect(host.textContent).toBe('/'); expect(P.calls).toEqual(['for account-1', 'done one']);
  expect(takeSharesIn(ME)).toMatchObject([{ title: 'A page', text: 'https://example.test/a', via: 'share' }]);
});
it('ANDROID: one that comes while WAKA is open on a talk is carried at once', async () => {
  await open('/chat/a-talk'); expect(seen).not.toContain('/share');
  P.waits = [words('two', 'a line')]; await act(async () => P.came!()); await settle();
  expect(host.textContent).toBe('/'); expect(sharesAtTheDoor()).toHaveLength(1);
});
it('a picture is put where the website\'s waits, under the account, and is theirs once home has it', async () => {
  P.waits = [picture('pic', { text: 'at the river', left: 'many' })]; await open();
  expect(sharesAtTheDoor()).toMatchObject([{ text: 'at the river', pictures: 'pic', account: 'account-1', left: 'many' }]);
  takeSharesIn(ME); await settle();
  expect(await holdSharedPictures('pic', 'somebody-else')).toBeNull();
  const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 60 * 60 * 1000);
  const [kept] = (await holdSharedPictures('pic', ME.profileId))!; later.mockRestore();
  expect(kept).toMatchObject({ type: 'image/jpeg', size: 3 });
});
it('several come in order, the first first', async () => {
  P.waits = [words('a', 'first'), picture('b'), words('c', 'third')]; await open();
  expect(takeSharesIn(ME).map((one) => one.text || one.pictures)).toEqual(['first', 'b', 'third']);
  expect(P.calls).toEqual(['for account-1', 'done a', 'done b', 'done c']);
});
it('nobody signed in: the words wait at the door, and the sign-in page is told to say it of the picture', async () => {
  /* As the phone leaves it: the picture itself was never copied. */
  P.waits = [words('pic', 'at the river', { missed: '1' }), words('a', 'a line')]; await open('/onboarding', { account: null });
  expect(P.calls).toEqual(['for nobody', 'done pic', 'done a']);
  expect(host.textContent).toBe('/login {"from":"/","shareAgain":true}'); expect(sharesAtTheDoor().map((one) => one.text)).toEqual(['at the river', 'a line']); for (const one of sharesAtTheDoor()) expect(one).not.toHaveProperty('missed');
});
it('a chat with somebody else\'s words is refused by the same reader, and nothing of it is kept', async () => {
  P.waits = [words('chat', ['[Kim] [오후 3:01] hello there', '[Lee] [오후 3:02] hello to you', '[Kim] [오후 3:03] see you at the river', '[Lee] [오후 3:04] yes, at six'].join('\n'))];
  await open(); const [said] = takeSharesIn(ME);
  expect(said).toMatchObject({ missed: 'others', text: '' }); expect(takeSharesIn(ME)).toEqual([]);
  expect(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).not.toContain('at six');
});
it('waits for the first questions, for who is here, and for a card in somebody else\'s hands', async () => {
  P.waits = [words('a', 'a line')];
  await open('/onboarding'); expect(P.calls).toEqual(['for account-1']);
  await act(async () => { be({ account: null, known: false, cardHeld: false }); go('/'); }); await settle(); expect(P.calls).toEqual(['for account-1']);
  await act(async () => be({ account: 'account-1', known: true, cardHeld: true })); await settle(); expect(P.calls).toEqual(['for account-1']);
  await act(async () => be({ account: 'account-1', known: true, cardHeld: false })); await settle(); expect(P.calls).toEqual(['for account-1', 'done a']);
});
it('AN IPHONE is told whose shares these are, and asks only on home with nothing open', async () => {
  P.iphone = true; P.waits = [words('a', 'a line')];
  await open('/chat/a-talk'); expect(P.calls).toEqual(['for account-1']); expect(host.textContent).toBe('/chat/a-talk');
  await act(async () => go('/?compose=1')); await settle(); expect(P.calls).toEqual(['for account-1']);
  await act(async () => go('/')); await settle(); expect(P.calls).toEqual(['for account-1', 'done a']); expect(sharesAtTheDoor()).toHaveLength(1);
});
it('AN IPHONE with nobody signed in is told so and asked for nothing', async () => {
  P.iphone = true; P.waits = [words('a', 'a line')]; await open('/', { account: null });
  expect(P.calls).toEqual(['for nobody']); expect(sharesAtTheDoor()).toEqual([]);
  await act(async () => be({ account: 'account-1', known: true, cardHeld: false })); await act(async () => be({ account: null, known: true, cardHeld: false })); await settle(); P.calls = [];
  await act(async () => be({ account: 'account-1', known: true, cardHeld: false })); await settle(); expect(P.calls[0], 'the same person, back again').toBe('for account-1');
});
it('AN IPHONE looks again when they come back to WAKA', async () => {
  P.iphone = true; await open(); P.waits = [words('a', 'a line')];
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); expect(P.calls).toContain('done a');
});
it('a picture that cannot be read is said not to have come, and its words stay', async () => {
  P.broken = true; P.waits = [picture('pic', { text: 'at the river' })]; await open();
  expect(sharesAtTheDoor()).toMatchObject([{ text: 'at the river', missed: 'unknown' }]);
});
it('nobody signed in, words alone: the front door, as on the website, with nothing said of a picture', async () => {
  P.waits = [words('a', 'a line')]; await open('/onboarding', { account: null }); expect(host.textContent).toBe('/'); expect(sharesAtTheDoor()).toMatchObject([{ text: 'a line' }]);
});
it('A SESSION THAT ENDED BY ITSELF, either phone: what was shared under it is gone, and the sign-in page says to share it once more', async () => {
  for (const iphone of [false, true]) {
    Object.assign(P, { iphone, removes: true, calls: [] }); await open('/chat/a-talk', { account: null });
    expect(P.calls).toEqual(['for nobody']); expect(host.textContent, 'a page being read is not left for it').toBe('/chat/a-talk');
    await act(async () => go('/login')); await settle(); expect(host.textContent).toBe('/login {"shareAgain":true}');
    await act(async () => go('/onboarding')); await settle(); expect(host.textContent, 'said once').toBe('/onboarding');
    await act(async () => root.unmount()); root = createRoot(host);
  }
});
it('the way back after signing in is kept when that line is said', async () => {
  P.iphone = true; await open('/chat/a-talk'); P.removes = true;
  await act(async () => { be({ account: null, known: true, cardHeld: false }); goWith('/login', { from: '/chat/a-talk', owner: 'account-1' }); }); await settle();
  expect(host.textContent).toBe('/login {"from":"/chat/a-talk","owner":"account-1","shareAgain":true}');
});
it('ANDROID: nobody\'s own words wait at the door, and the line is still said of what went', async () => {
  P.removes = true; P.waits = [words('a', 'a line')]; await open('/onboarding', { account: null });
  expect(host.textContent).toBe('/login {"from":"/","shareAgain":true}'); expect(sharesAtTheDoor().map((one) => one.text)).toEqual(['a line']);
});
it('after a sign-out they pressed there is nothing to say', async () => {
  P.iphone = true; P.removes = true; P.byHand = true; await open('/login', { account: null }); expect(host.textContent).toBe('/login');
});
it('signing out empties the app\'s folder too', async () => {
  P.waits = [words('a', 'a line')]; await clearUnsentDrafts(ME); expect(P.calls).toEqual(['forget']); expect(P.waits).toEqual([]);
});
