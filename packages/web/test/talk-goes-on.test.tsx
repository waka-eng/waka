// @vitest-environment jsdom
/**
 * THE NEXT DAY, THE END AND THE WAIT OF A TALK (2026-12-29). With nothing fresh to
 * bring, home's Chat asks about the last talk and quotes nothing; "ㅇㅇ" has no 저장
 * beside it; while an answer comes WAKA stands by what they just said.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, `lib/api/principles`, `lib/data` and
 * `lib/api/conversations` stand in for the server (one saved thing, no line, one
 * earlier talk), `lib/auth-context` signs a person in, and `helpers/render-home` with
 * `helpers/canvas-stub` mount the real home over a stubbed canvas, as every home suite
 * does. Timers are faked so home can be stepped, and
 * `matchMedia` answers as a phone does. Every line is invented.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { forgetStill, heardStill } from '../src/lib/still-days';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { forgetChatStands, noteChatStands } from '../src/lib/chat-stands';
import { createConversation, fetchConversation, fetchConversationReply, fetchLastTalk, listConversations, prepareConversationOpening, type ApiConversation } from '../src/lib/api/conversations';
import { talkedWhen } from '../src/lib/last-talk';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: '00000000-0000-4000-8000-0000000000a1', profileId: 'viewer', text: 'Whoever leaves last turns off the lights', createdAt: '2026-12-20T00:00:00.000Z' }] as never[], groups: [] as never[] }));
const GUESS = vi.hoisted(() => ({ now: null as { id: string; body: string; inspirationIds: string[]; status: 'pending'; asks: string[] } | null }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []), fetchHunch: vi.fn(async () => GUESS.now) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), fetchLastTalk: vi.fn(), prepareConversationOpening: vi.fn(async () => { throw new Error('not here'); }), listConversations: vi.fn(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(), createConversation: vi.fn() }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const CHAT = '11111111-1111-4111-8111-111111111111', DAY = 86_400_000;
const SAID = 'Maybe I should talk to the one who fixed the tables';
const talk = (words: string, onlyAnswer = false, answered = true): ApiConversation => ({ id: CHAT, profileId: VIEWER_ID, revision: answered ? 2 : 1, createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z', generationEnabled: true,
  messages: [{ id: '22222222-2222-4222-8222-222222222222', profileId: VIEWER_ID, conversationId: CHAT, position: 1, role: 'user', content: words, createdAt: '2026-12-28T00:00:00Z', ...(onlyAnswer ? { onlyAnswer: true } : {}) },
    ...(answered ? [{ id: '33333333-3333-4333-8333-333333333333', profileId: VIEWER_ID, conversationId: CHAT, position: 2, role: 'assistant', content: 'The moment you ask, they stop being nobody.', createdAt: '2026-12-28T00:00:05Z' }] : [])] }) as ApiConversation;
let world: MountedWorld | undefined, here = '', go: ReturnType<typeof useNavigate>;
function Here() { go = useNavigate(); here = useLocation().pathname; return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { Object.defineProperty(window, 'matchMedia', { configurable: true, value: phone }); localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(listConversations).mockResolvedValue({ profileId: VIEWER_ID, conversations: [], generationEnabled: true });
  vi.mocked(fetchConversation).mockResolvedValue(talk(SAID));
  vi.mocked(fetchConversationReply).mockResolvedValue({ profileId: VIEWER_ID, conversationId: CHAT, messageId: null, requestId: null, phase: 'idle', revision: 2, failureCode: null, retryAfter: null, runAfter: null, canRetry: false, generationEnabled: true } as never);
  vi.mocked(fetchLastTalk).mockReset(); });
afterEach(() => { Object.defineProperty(window, 'matchMedia', { configurable: true, value: wide }); world?.unmount(); world = undefined; vi.useRealTimers(); forgetChatStands(); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** A phone, as the page asks it. */
const wide = window.matchMedia;
const phone = (query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false });
/** `ago`: how many days before the page's own clock they last said something. */
async function arrive(ago: number | null, talked = true) {
  vi.mocked(fetchLastTalk).mockImplementation(async () => ago === null ? null : { id: CHAT, at: new Date(Date.now() - ago * DAY).toISOString() });
  world = await mountWorld(FACTS, { routerTools: <Here /> });
  for (let turn = 0; turn < 12; turn += 1) { await world.step(10); await wait(200); }
  await act(async () => { noteChatStands(VIEWER_ID, talked); }); await wait(900);
}
const chat = async () => { await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!.click()); await wait(400); };
const says = () => world!.container.querySelector('.chat-creature .chat-gone-line')?.textContent ?? null;
const ways = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.chat-creature .jar-char-bubble-act')];

it('asks to go on with the last talk, says nothing that was in it, and opens that very chat', async () => {
  await arrive(1);
  await chat();
  expect(says()).toBe('Pick up where we left off yesterday?');
  expect(world!.container.querySelector('.waka-over--talk')!.textContent).not.toContain('tables');
  expect(ways().map(way => way.textContent)).toEqual(['Pick it up', 'New chat']);
  expect(world!.container.querySelector('.chat-page textarea'), 'the field waits for an answer').not.toBeNull();
  expect(document.activeElement, 'on a phone the keyboard came up over what WAKA asks').not.toBe(world!.container.querySelector('.chat-page textarea'));
  await act(async () => ways()[0]!.click()); await wait(400);
  expect(here).toBe('/chat/' + CHAT);
  expect(world!.container.querySelector('.chat-messages')!.textContent).toContain(SAID);
  expect(world!.container.querySelector<HTMLTextAreaElement>('.chat-page textarea')!.disabled).toBe(false);
});

it('something new is today’s chat, and it is not asked again this visit', async () => {
  await arrive(4);
  await chat();
  expect(says()).toBe('Pick up where we left off last time?');
  await act(async () => ways()[1]!.click()); await wait(400);
  expect(ways()).toHaveLength(0);
  expect(here).toBe('/chat/new');
});

it('is not asked that day and the next after they wrote of not going on (`still-days`)', async () => {
  onTestFinished(forgetStill);
  await arrive(1); await act(async () => { heardStill(VIEWER_ID, true); }); await chat();
  expect(says()).toBeNull(); expect(ways()).toHaveLength(0); expect(here).toBe('/chat/new');
  expect(world!.container.querySelector('.chat-creature .waka-companion'), 'WAKA is not there').not.toBeNull();
});

it('asks nothing when the server names no talk: a hard one is left where it is', async () => {
  await arrive(null);
  await chat();
  expect(ways()).toHaveLength(0);
  expect(says(), 'after a hard talk WAKA says that it has nothing to say').toBeNull();
});

it('with something saved, no thought yet and no talk before, says so and hands it over', async () => {
  await arrive(null, false);
  expect(fetchLastTalk, 'it asked for a talk that is known not to be there').not.toHaveBeenCalled();
  await chat();
  expect(says()).toBe('I haven’t found anything to say yet. Would you start?');
  expect(ways()).toHaveLength(0);
});

it('after a death or an illness they saved it opens silent: "nothing to say yet, would you start?" was cold there', async () => {
  onTestFinished(forgetStill);
  await arrive(null, false); await act(async () => { heardStill(VIEWER_ID, 'later'); }); await chat();
  expect(says()).toBeNull(); expect(ways()).toHaveLength(0); expect(here).toBe('/chat/new');
});

it('and after that week, with nothing else saved, it says hello and asks nothing', async () => {
  onTestFinished(forgetStill);
  await arrive(null, false); await act(async () => { heardStill(VIEWER_ID, 'hello'); }); await chat();
  expect(says()).toBe('Hi there.'); expect(ways()).toHaveLength(0); expect(here).toBe('/chat/new');
});

it('a new chat opens on the guess home says, also with no question under it', async () => {
  GUESS.now = { id: 'h1', body: 'You notice who stays to the end.', inspirationIds: [], status: 'pending', asks: [] };
  onTestFinished(() => { GUESS.now = null; });
  await arrive(null, false);
  expect(world!.container.querySelector('.jar-char-bubble')?.textContent).toContain('You notice who stays to the end.');
  await chat();
  expect(JSON.stringify(vi.mocked(prepareConversationOpening).mock.calls), 'home said a guess and the chat was silent').toContain('You notice who stays to the end.');
});

it('is today, yesterday or before by the day it is for them, which begins at four', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).toISOString(), now = (day: number, hour: number) => new Date(2026, 11, day, hour, 0).getTime();
  expect(talkedWhen(at(29, 23), now(30, 1)), 'the same evening').toBe('today');
  expect(talkedWhen(at(29, 23), now(30, 9))).toBe('yesterday');
  expect(talkedWhen(at(27, 12), now(30, 9))).toBe('before');
});

async function panel(row: ApiConversation) {
  vi.mocked(fetchConversation).mockResolvedValue(row);
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host);
  await act(async () => root.render(<ConversationPanel scope={{ accountId: 'account-1', profileId: VIEWER_ID }} id={CHAT} locale="ko-KR" initialConversation={row} onChoose={vi.fn()} onClose={vi.fn()} />)); await wait(0); await wait(0);
  return { host, gone: async () => { await act(async () => root.unmount()); host.remove(); } };
}
it('no 저장 stands beside what is only an answer, and it stands beside what has something in it', async () => {
  const only = await panel(talk('그냥 잘래', true));
  expect(only.host.querySelector('.chat-keep-words')).toBeNull(); await only.gone();
  /* The one before it keeps its own: a talk that ended is still saved from. */
  const row = talk('표 고친 애한테 말 걸어 볼까'), last = talk('그냥 잘래', true).messages[0]!;
  const ended = await panel({ ...row, revision: 3, messages: [...row.messages, { ...last, id: '55555555-5555-4555-8555-555555555555', position: 3 }] });
  expect(ended.host.querySelectorAll('.chat-keep-words')).toHaveLength(1);
  expect(ended.host.querySelector('.chat-keep-words')!.closest('.chat-message')!.textContent).toContain('말 걸어 볼까'); await ended.gone();
  const more = await panel(talk('표 고친 애한테 말 걸어 볼까'));
  expect(more.host.querySelector('.chat-keep-words')?.textContent).toBe('저장'); await more.gone();
});

it('while the answer comes WAKA leans in by what they said, one WAKA and no lights', async () => {
  vi.mocked(fetchConversationReply).mockResolvedValue({ profileId: VIEWER_ID, conversationId: CHAT, messageId: '22222222-2222-4222-8222-222222222222', requestId: '44444444-4444-4444-8444-444444444444', phase: 'running', revision: 1, failureCode: null, retryAfter: null, runAfter: null, canRetry: false, generationEnabled: true } as never);
  const { host, gone } = await panel(talk(SAID, false, false)); await wait(300);
  /* 2026-12-30: one body for the whole thread (`ChatWaka.tsx`), and the last place kept for it is here. */
  expect(host.querySelectorAll('.chat-page .waka-companion')).toHaveLength(1);
  expect(host.querySelector('.chat-waka')?.getAttribute('data-does')).toBe('listens');
  expect([...host.querySelectorAll('[data-waka-place]')].at(-1)?.closest('.chat-waiting')).not.toBeNull();
  expect(host.querySelector('.chat-waiting .chat-thinking-dots')).toBeNull();
  await gone();
});

/* 2026-12-30: after an answer it had gone back up to its first line, out of sight. */
it('WAKA stands by the newest of its own words, once', async () => {
  const row = talk('표 고친 애한테 말 걸어 볼까'), mine = row.messages[0]!;
  const say = (id: number, position: number, role: 'user' | 'assistant', content: string) => ({ ...mine, id: `${id}`.repeat(8) + '-5555-4555-8555-555555555555', position, role, content });
  const { host, gone } = await panel({ ...row, revision: 5, messages: [mine, say(5, 2, 'assistant', '왜 그 애예요?'), say(6, 3, 'user', '표를 고쳤으니까'), say(7, 4, 'assistant', '그럼 표부터 물어봐요.')] });
  expect(host.querySelectorAll('.chat-page .waka-companion')).toHaveLength(1);
  const by = [...host.querySelectorAll('[data-waka-place]')];
  expect(by).toHaveLength(1);
  expect(by[0]!.closest('.chat-message')?.textContent).toContain('그럼 표부터 물어봐요.');
  await gone();
});

/* 2026-12-31: opened again from the row it was made with, it showed the first two messages and nothing said since. */
it('a chat made on this visit, left for home and opened again, has all that was said in it', async () => {
  await arrive(null); await chat(); let made = CHAT, first = '';
  const row = (more = false): ApiConversation => { const one = talk(SAID), all = [{ ...one.messages[0]!, id: first }, one.messages[1]!, ...(more ? [{ ...one.messages[0]!, id: '44444444-4444-4444-8444-444444444444', position: 3, content: 'Later words' }, { ...one.messages[1]!, id: '55555555-5555-4555-8555-555555555555', position: 4, content: 'A later answer' }] : [])];
    return { ...one, id: made, revision: all.length, messages: all.map(message => ({ ...message, conversationId: made })) } as ApiConversation; };
  vi.mocked(createConversation).mockImplementation(async (_profile, id, _signal, _principle, said) => { made = id; first = said!.id!; return row(); });
  const area = world!.container.querySelector<HTMLTextAreaElement>('.chat-page textarea')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, SAID); area.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.chat-send')!.click()); await wait(1_500); expect(here).toBe('/chat/' + made);
  vi.mocked(fetchConversation).mockImplementation(async () => row(true));
  await act(async () => go('/')); await wait(1_500); expect(world!.container.querySelector('.chat-messages')).toBeNull();
  await act(async () => go('/chat/' + made)); await wait(1_500);
  expect(world!.container.querySelector('.chat-messages')!.textContent).toContain('A later answer');
});
