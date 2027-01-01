// @vitest-environment jsdom
/** THE QUESTION ABOUT AI, AND THEIR ANSWER, AS THE PAGE HOLDS THEM (`lib/ai-yes.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (jsdom is no phone), `lib/platform/api-origin`,
 * `VITE_API_URL` and `VITE_ASK_AI` (no build says where the server is, or that it asks) and `fetch` (no server: this one keeps an
 * answer as ours does, and says what arrived). The door every request leaves by, the question and its page run as shipped. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import english from '../src/lib/i18n/messages/en-US.json';

const phone = vi.hoisted(() => ({ is: true }));
vi.mock('../src/lib/platform', () => ({ get isMobileBuild() { return phone.is; }, mobileDiagnosticsEnabled: false,
  platformServices: async () => ({ credentials: { get: async () => null, set: async () => undefined, remove: async () => undefined } }) }));
vi.mock('../src/lib/platform/api-origin', () => ({ checkedNativeApiOrigin: () => 'https://waka.test' }));

let ahead = 0; /* the server's clock, against this device's */
let host: HTMLDivElement, root: Root, arrived: string[], pressed: boolean, off: boolean, down: boolean, gone: boolean;
let server: { asks: boolean; answer: 'yes' | 'no' | null; at: string | null; now?: string };
async function app(asks: '1' | '', mobile = true) {
  phone.is = mobile; vi.stubEnv('VITE_ASK_AI', asks); vi.stubEnv('VITE_API_URL', 'https://waka.test'); vi.resetModules();
  const [{ apiFetch }, ai, { AiAskWhenAsked }, me] = await Promise.all([import('../src/lib/api/transport'), import('../src/lib/ai-yes'), import('../src/components/AiAskWhenAsked'), import('../src/lib/api/ai-answer')]);
  await import('../src/components/AiAsk');
  (await import('../src/lib/i18n')).holdLanguage('en-US', english); // the app holds them before it draws
  await act(async () => root.render(<MemoryRouter><AiAskWhenAsked /></MemoryRouter>));
  const send = (path: string, method = 'POST') => { let end = 'waiting'; const sent = apiFetch(`https://waka.test/api${path}`, { method, ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}' }) }).then(() => { end = 'gone'; }, (why: Error) => { end = why.name; }); return { sent, end: () => end }; };
  /** Somebody opens the app, signed in: what `GET /auth/me` says of them. */
  const opens = async (account = 'a') => { ai.forgetAi({ accountId: account, profileId: `11111111-1111-4111-8111-11111111111${account}` }); ai.noteAi(await me.fetchAiStanding(ai.appAsks)); arrived = []; };
  return { ai, send, opens };
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 40)); });
const answer = async (which: 'yes' | 'no') => { await act(async () => host.querySelector<HTMLButtonElement>(`[data-ai="${which}"]`)!.click()); await settle(); };
const asking = () => host.querySelector('[role="dialog"]') !== null;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); localStorage.clear(); ahead = 0; arrived = []; pressed = true; off = down = gone = false;
  server = { asks: false, answer: null, at: null };
  Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ isActive: pressed }) });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const how = init?.method ?? 'GET', path = String(url).replace('https://waka.test/api', ''); arrived.push(`${how} ${path}`);
    if (down && path.startsWith('/auth/me')) return Response.json({ error: 'down' }, { status: 503 });
    if (gone && path.startsWith('/auth/me/ai-answer')) return Response.json({ error: 'Not found' }, { status: 404 });
    if (path.startsWith('/auth/me/ai-answer')) { server = { asks: true, answer: JSON.parse(String(init!.body)).answer, at: '2026-12-31T00:00:00.000Z' }; return Response.json({ ai: server }); }
    if (path.startsWith('/auth/me')) { if (path.includes('asks=ai')) server.asks = true; return Response.json(off ? {} : { ai: { ...server, now: new Date(Date.now() + ahead).toISOString() } }); }
    return Response.json({});
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); Reflect.deleteProperty(navigator, 'userActivation'); });

it('a save goes at once with the question beside it, and is asked about once', async () => {
  const { send, opens } = await app('1'); await opens();
  const one = send('/inspirations'), two = send('/conversations'); await settle();
  expect([arrived.sort(), asking(), one.end(), two.end()]).toEqual([['POST /conversations', 'POST /inspirations'], true, 'gone', 'gone']);
  for (const name of ['OpenAI', 'Google', 'Anthropic', 'OpenRouter']) expect(host.textContent).toContain(name);
  await answer('yes'); expect([server.answer, asking()]).toEqual(['yes', false]);
  await send('/inspirations').sent; await settle(); expect(asking()).toBe(false);
});
it('a no is an answer: nothing asks again by itself, and a save goes as before', async () => {
  const { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle(); await answer('no'); expect(server.answer).toBe('no');
  for (let press = 0; press < 3; press += 1) { await send('/inspirations').sent; await settle(); expect(asking()).toBe(false); }
  await opens(); await send('/conversations').sent; await settle(); expect(asking(), 'the next day neither').toBe(false);
});
it('only what gives AI something to read asks', async () => {
  const { send, opens } = await app('1'); await opens();
  for (const [path, how] of [['/auth/login', 'POST'], ['/auth/me', 'DELETE'], ['/inspirations?q=rain', 'GET'], ['/inspirations/1', 'DELETE'], ['/inspirations/deleted/1/restore', 'POST'], ['/groups/join', 'POST'], ['/groups/join/abc/decline', 'POST'], ['/groups/g/leave', 'POST'],
    ['/introductions/consent', 'POST'], ['/introductions/x/end', 'POST'], ['/introductions/x/dismiss', 'POST'], ['/conversations/c/replies/r/stop', 'POST'], ['/people/finding', 'PUT'], ['/people/found/f/answer', 'POST'], ['/people/chats/c/muted', 'PUT']] as const) { await send(path, how).sent; await settle(); expect(asking(), path).toBe(false); }
  expect(arrived).toHaveLength(15);
});
it('what the app sends by itself goes and asks nobody', async () => {
  pressed = false; const { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle(); expect([arrived, asking()]).toEqual([['POST /inspirations'], false]);
});
it('a voice to be written out at once waits for the answer, and is not sent after a no', async () => {
  const { send, opens } = await app('1'); await opens(); const said = send('/audio/transcribe'); await settle(); expect([arrived, asking()]).toEqual([[], true]);
  await answer('no'); expect([said.end(), arrived]).toEqual(['AiNotAgreed', [expect.stringMatching(/^PUT .auth.me.ai-answer/)]]);
  const again = send('/audio/transcribe'); await settle(); expect([again.end(), asking()]).toEqual(['AiNotAgreed', false]);
});
it('just signed in, the server hears that this app asks before anything of theirs leaves it', async () => {
  const { send } = await app('1'), one = send('/inspirations'); await one.sent; await settle();
  expect([arrived, asking()]).toEqual([['GET /auth/me?asks=ai', 'POST /inspirations'], true]);
  down = true; const next = await app('1'); arrived = []; const lost = next.send('/inspirations'); await settle(); expect([lost.end(), arrived.filter((one) => one.startsWith('POST'))]).toEqual(['ApiError', []]);
});
it('the answer of one is not the answer of whoever signs in next', async () => {
  server.answer = 'yes'; const { send, opens, ai } = await app('1'); await opens(); expect(ai.needsAiYes()).toBe(false);
  server = { asks: false, answer: null, at: null }; ai.forgetAi(); await send('/inspirations').sent; await settle(); expect([ai.needsAiYes(), asking()]).toEqual([true, true]);
});
it('what was read before the answer does not undo it', async () => {
  const { ai, opens } = await app('1'); await opens(); const before = { ...server }; const said = ai.sayAi('no'); ai.noteAi({ ...before }); await said; expect(ai.needsAiYes()).toBe(true);
  await ai.sayAi('yes'); ai.noteAi(before); expect(ai.needsAiYes()).toBe(false);
});
it('a no that did not get there goes again by itself, and is never asked for again', async () => {
  let { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle(); down = true; await answer('no');
  expect([asking(), server.answer]).toEqual([false, null]);
  await send('/inspirations').sent; await settle(); expect(asking()).toBe(false);
  await (await import('../src/lib/draft-eviction')).clearUnsentDrafts({ accountId: 'a', profileId: '11111111-1111-4111-8111-11111111111a' }); // and signed out
  down = false; ({ send, opens } = await app('1')); // the app is closed and opened again
  await opens(); await send('/inspirations').sent; await settle(); expect([asking(), server.answer]).toEqual([false, 'no']);
  expect(localStorage.length).toBe(0);
});
it('it goes when the network is back, too', async () => {
  const { ai, opens } = await app('1'); await opens(); down = true; await ai.sayAi('no').catch(() => undefined); down = false;
  window.dispatchEvent(new Event('online')); await settle(); expect(server.answer).toBe('no'); expect(localStorage.length).toBe(0);
});
it('a no on its way is not sent for somebody else, nor over a newer answer', async () => {
  const { ai, opens } = await app('1'); await opens('a'); down = true; await ai.sayAi('no').catch(() => undefined); down = false;
  await opens('b'); await settle(); expect([server.answer, ai.needsAiYes()]).toEqual([null, true]);
  server = { asks: true, answer: 'yes', at: '2027-01-01T00:00:00.000Z' }; await opens('a'); await settle(); expect([server.answer, ai.needsAiYes(), localStorage.length]).toEqual(['yes', false, 0]);
});
it('a yes after a no that waits is the answer; a no over a yes goes on trying', async () => {
  const { ai, opens } = await app('1'); await opens(); down = true; await ai.sayAi('no').catch(() => undefined); down = false; await ai.sayAi('yes'); window.dispatchEvent(new Event('online')); await settle(); expect([server.answer, ai.needsAiYes()]).toEqual(['yes', false]);
  down = true; await ai.sayAi('no').catch(() => undefined); expect(ai.needsAiYes(), 'the server still sends').toBe(false); down = false; await opens(); await settle(); expect([server.answer, ai.needsAiYes()]).toEqual(['no', true]);
});
it('a yes that did not get there is kept too: it goes at the next start, ahead of what they save, and nobody is asked again', async () => {
  let { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle(); down = true; await answer('yes'); expect([asking(), server.answer]).toEqual([false, null]);
  arrived = []; const lost = send('/inspirations'); await settle(); expect([lost.end() === 'gone', arrived.some((one) => one.startsWith('POST'))], 'not before the answer').toEqual([false, false]);
  down = false; ({ send, opens } = await app('1')); await opens(); await send('/inspirations').sent; await settle(); expect([asking(), server.answer, localStorage.length]).toEqual([false, 'yes', 0]);
});
it('a yes that is refused says so and stands', async () => {
  const { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle(); gone = true; await answer('yes');
  expect([asking(), host.querySelector('[role="alert"]')?.textContent, localStorage.length]).toEqual([true, english.aiAskNotKept, 0]);
});
it('the web asks whoever is asked elsewhere, and nobody else', async () => {
  const { send, opens } = await app('', false); await opens(); await send('/inspirations').sent; await settle(); expect([arrived, asking()]).toEqual([['POST /inspirations'], false]);
  server.asks = true; await opens(); await send('/inspirations').sent; await settle(); expect(asking()).toBe(true);
});
it('with the server’s switch off nobody is asked, whatever the app', async () => {
  off = true; for (const [asks, mobile] of [['1', true], ['', true], ['', false]] as const) { const { send, opens } = await app(asks, mobile); await opens(); await send('/inspirations').sent; await settle(); expect([arrived, asking()]).toEqual([['POST /inspirations'], false]); }
});
it('an answer pressed by one is never sent as whoever signs in while it is on its way', async () => {
  const { ai, opens } = await app('1'); await opens(); const said = ai.sayAi('yes').catch((why: Error) => why.name); ai.forgetAi(); await said; await settle();
  expect([arrived, server.answer]).toEqual([[], null]);
});
it('what one pressed while the question stood is not sent as whoever is here when it closes', async () => {
  const { send, opens, ai } = await app('1'); await opens(); const said = send('/audio/transcribe'); await settle(); expect(asking()).toBe(true);
  ai.forgetAi(); await answer('yes'); expect([said.end() === 'gone', arrived.filter((one) => one.startsWith('POST'))]).toEqual([false, []]);
});
it('a no that did not get there is told before anything else of theirs goes', async () => {
  const { send, opens } = await app('1'); await opens(); await send('/inspirations').sent; await settle();
  server = { asks: true, answer: 'yes', at: '2026-12-31T00:00:00.000Z' }; /* on their other phone */
  down = true; await answer('no'); expect([asking(), server.answer]).toEqual([false, 'yes']);
  arrived = []; const lost = send('/inspirations'); await settle(); expect([lost.end() === 'gone', arrived.some((one) => one.startsWith('POST'))]).toEqual([false, false]);
  down = false; arrived = []; await send('/inspirations').sent; await settle(); expect([arrived, server.answer]).toEqual([[expect.stringMatching(/^PUT .auth.me.ai-answer/), 'POST /inspirations'], 'no']);
});
it('until it is known whether they said yes, the phone does not write their voice out by itself', async () => {
  const { ai, opens } = await app('1'); expect(ai.mayBeHeard()).toBe(false); await opens(); expect(ai.mayBeHeard()).toBe(false); await ai.sayAi('yes'); expect(ai.mayBeHeard()).toBe(true);
  off = true; const next = await app('1'); await next.opens(); expect(next.ai.mayBeHeard()).toBe(true); expect((await app('', false)).ai.mayBeHeard()).toBe(true);
});
it('a no that is refused costs nobody their save', async () => {
  const { ai, send, opens } = await app('1'); await opens(); down = true; await ai.sayAi('no').catch(() => undefined); down = false; gone = true;
  arrived = []; const one = send('/inspirations'); await settle(); expect([one.end(), arrived]).toEqual(['gone', [expect.stringMatching(/^PUT .auth.me.ai-answer/), 'POST /inspirations']]);
  arrived = []; await send('/inspirations').sent; expect(arrived).toEqual(['POST /inspirations']);
});
it('a no over a yes stays a no where this device’s clock is behind the server’s', async () => {
  server = { asks: true, answer: 'yes', at: '2099-01-01T00:00:00.000Z' };
  let { ai, opens } = await app('1'); await opens(); down = true; await ai.sayAi('no').catch(() => undefined); expect(ai.answerWaits()).toBe('no');
  down = false; ({ ai, opens } = await app('1')); await opens(); await settle(); expect([server.answer, ai.answerWaits()]).toEqual(['no', null]);
});
it('an older yes of their other phone does not win over a later no, however far behind this device’s clock is; a later one does', async () => {
  const { ai, opens } = await app('1'); await opens(); ahead = 3_600_000;
  const ago = (minutes: number) => new Date(Date.now() + ahead - minutes * 60_000).toISOString();
  server = { asks: true, answer: 'yes', at: ago(5) }; down = true; await ai.sayAi('no').catch(() => undefined); down = false;
  await opens(); await settle(); expect(server.answer).toBe('no');
  server = { asks: true, answer: 'no', at: ago(5) }; await opens(); down = true; await ai.sayAi('no').catch(() => undefined); down = false;
  await new Promise((done) => setTimeout(done, 20)); server = { asks: true, answer: 'yes', at: ago(0) };
  await opens(); await settle(); expect([server.answer, localStorage.length]).toEqual(['yes', 0]);
});
it('a server that does not say its clock never undoes a no', async () => {
  const { ai, opens } = await app('1'); await opens(); down = true; await ai.sayAi('no').catch(() => undefined); down = false;
  ai.noteAi({ asks: true, answer: 'yes', at: '2099-01-01T00:00:00.000Z' }); await settle(); expect(server.answer).toBe('no');
});
