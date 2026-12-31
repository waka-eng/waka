// @vitest-environment jsdom
/** NOTHING GOES TO AN AI COMPANY BEFORE A YES, in the installed app that asks (`lib/ai-yes.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (jsdom is no phone), `lib/platform/api-origin`
 * and `VITE_ASK_AI` (no build says where the server is, or that it asks) and `fetch` (no server: it says what
 * arrived). The door every request leaves by, the question and its page run as shipped. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import english from '../src/lib/i18n/messages/en-US.json';

vi.mock('../src/lib/platform', () => ({ isMobileBuild: true, mobileDiagnosticsEnabled: false,
  platformServices: async () => ({ credentials: { get: async () => null, set: async () => undefined, remove: async () => undefined } }) }));
vi.mock('../src/lib/platform/api-origin', () => ({ checkedNativeApiOrigin: () => 'https://waka.test' }));

let host: HTMLDivElement, root: Root, arrived: string[], pressed: boolean;
async function app(asks: '1' | '') {
  vi.stubEnv('VITE_ASK_AI', asks); vi.resetModules();
  const [{ apiFetch }, ai, { AiAsk }] = await Promise.all([import('../src/lib/api/transport'), import('../src/lib/ai-yes'), import('../src/components/AiAsk')]);
  (await import('../src/lib/i18n')).holdLanguage('en-US', english); // the app holds them before it draws
  await act(async () => root.render(<MemoryRouter><AiAsk /></MemoryRouter>));
  const send = (path: string, method = 'POST') => { let end = 'waiting'; const sent = apiFetch(`https://waka.test/api${path}`, { method, ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}' }) }).then(() => { end = 'gone'; }, (why: Error) => { end = why.name; }); return { sent, end: () => end }; };
  return { ai, send };
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 30)); });
const answer = async (which: 'yes' | 'no') => { await act(async () => host.querySelector<HTMLButtonElement>(`[data-ai="${which}"]`)!.click()); await settle(); };
const asking = () => host.querySelector('[role="dialog"]') !== null;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); localStorage.clear(); arrived = []; pressed = true;
  Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ isActive: pressed }) });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => { arrived.push(`${init?.method ?? 'GET'} ${String(url).replace('https://waka.test/api', '')}`); return Response.json({}); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); Reflect.deleteProperty(navigator, 'userActivation'); });

it('a save waits for the answer, goes with a yes, and is not asked about twice', async () => {
  const { send } = await app('1'), one = send('/inspirations'), two = send('/conversations'); await settle();
  expect([arrived, asking(), one.end()]).toEqual([[], true, 'waiting']);
  for (const name of ['OpenAI', 'Google', 'Anthropic', 'OpenRouter']) expect(host.textContent).toContain(name);
  await answer('yes'); await Promise.all([one.sent, two.sent]);
  expect([arrived.sort(), asking()]).toEqual([['POST /conversations', 'POST /inspirations'], false]);
  await send('/inspirations').sent; expect(asking()).toBe(false);
});
it('a no sends nothing, is held as a phone without a connection is, and the next press asks again', async () => {
  const { send } = await app('1'), one = send('/inspirations'); await settle(); await answer('no');
  expect([arrived, one.end()]).toEqual([[], 'AiNotAgreed']);
  const again = send('/inspirations'); await settle(); expect(asking()).toBe(true); await answer('yes'); await again.sent; expect(arrived).toEqual(['POST /inspirations']);
});
it('what still works after a no', async () => {
  const { send } = await app('1');
  for (const [path, how] of [['/auth/login', 'POST'], ['/auth/me', 'DELETE'], ['/inspirations', 'GET'], ['/inspirations/1', 'DELETE'], ['/inspirations/deleted/1/restore', 'POST'], ['/groups/join', 'POST'], ['/groups/g/meetings/m/answer', 'PUT'], ['/people/chats/c/report', 'POST']] as const) await send(path, how).sent;
  expect(arrived).toHaveLength(8); expect(asking()).toBe(false);
});
it('what the app would send by itself is held, and stops nobody', async () => {
  pressed = false; const { send } = await app('1'), one = send('/top-of-mind/refresh'), found = send('/inspirations?q=rain', 'GET'); await settle();
  expect([arrived, asking(), one.end(), found.end()]).toEqual([[], false, 'AiNotAgreed', 'AiNotAgreed']);
});
it('a yes is over once it is taken back', async () => {
  const { send, ai } = await app('1'); ai.answerAi(true); await send('/inspirations').sent; ai.answerAi(false); pressed = false;
  const one = send('/inspirations'); await settle(); expect(one.end()).toBe('AiNotAgreed'); expect(arrived).toHaveLength(1);
});
it('a build that does not ask is as it was', async () => { const { send } = await app(''); await send('/inspirations').sent; expect(arrived).toEqual(['POST /inspirations']); expect(asking()).toBe(false); });
