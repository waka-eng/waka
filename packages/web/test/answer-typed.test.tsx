// @vitest-environment jsdom
/**
 * AN ANSWER IS WRITTEN FOR WHOEVER ASKED IT AND IS LOOKING, WHATEVER WAY IT COMES (founder, 2026-12-30: "not show the full
 * message from 0 to 1"; 2026-12-31: "still doesnt reply with typing and shows everything at once so response feels sudden").
 * The second time it was one way in that nobody had tried: an answer written ahead comes with the press's own response, and
 * a new chat is drawn again under its address. So here is every way there is, each through the page as home draws it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` stands in for the server, so an answer comes when a test says
 * so: with the press, before the first look, late, or asked for again. `matchMedia` answers whether less motion is asked
 * for, `document.hidden` is whether they are looking, timers are faked so a wait can be stepped, and `helpers/canvas-stub`
 * draws WAKA on a canvas that is not there. Every line is invented.
 */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { askedHere, sentences, words, writer, writtenFor } from '../src/lib/answer-typed';
import { createConversation, fetchConversation, fetchConversationReply, listConversations, openConversationWithQuestion, prepareConversationOpening, requestConversationReply, saveConversationMessage, type ApiConversation } from '../src/lib/api/conversations';
import { TheirWordsStay } from '../src/lib/their-words-stay';
import { installCanvasStub } from './helpers/canvas-stub';

vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), createConversation: vi.fn(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(),
  listConversations: vi.fn(), openConversationWithQuestion: vi.fn(), prepareConversationOpening: vi.fn(), requestConversationReply: vi.fn(), saveConversationMessage: vi.fn() }));

const ME = '99999999-9999-4999-8999-999999999999', LINE = '끝나기 직전의 장면을 자주 적어 두는 것 같아요.', ASK = '왜 하필 끝나기 직전이야?', NEXT = '그걸 어디에 쓸 수 있을까?';
const ANSWER = '세 번 다 문이 닫히기 직전에 적은 거예요. 가게 불이 꺼질 때, 막차가 떠날 때, 책방이 셔터를 내릴 때요.\n끝나는 걸 아쉬워하는 것보다, 끝나기 직전에만 보이는 걸 좋아하는 쪽에 가까워 보여요.';
const CHAT = '11111111-1111-4111-8111-111111111111';
type Turn = { role: 'user' | 'assistant'; content: string; id?: string; nextAsks?: string[] };
let turns: Turn[] = [], at = CHAT, phase = 'ready', still = false;
const chat = () => ({ id: at, profileId: ME, revision: turns.length, createdAt: '2026-12-31T00:00:00Z', updatedAt: '2026-12-31T00:00:00Z', generationEnabled: true, ...(still ? { still } : {}),
  messages: turns.map((turn, index) => ({ profileId: ME, conversationId: at, position: index + 1, createdAt: '2026-12-31T00:00:00Z', citations: [], ...turn, id: turn.id ?? `${index}3333333-3333-4333-8333-333333333333` })) }) as unknown as ApiConversation;
const state = () => ({ profileId: ME, conversationId: at, messageId: chat().messages.filter(one => one.role === 'user').at(-1)?.id ?? null, requestId: '44444444-4444-4444-8444-444444444444', phase, revision: turns.length, failureCode: phase === 'failed' ? 'refused' : null, retryAfter: null, runAfter: null, canRetry: phase === 'failed', tries: 2, generationEnabled: true }) as never;
const answers = (content = ANSWER) => { turns.push({ role: 'assistant', content, nextAsks: [NEXT] }); phase = 'ready'; };

let host: HTMLElement, root: ReturnType<typeof createRoot>, hidden = false, lessMotion = false;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  installCanvasStub(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); askedHere.forget(); hidden = lessMotion = still = false; turns = []; at = CHAT; phase = 'ready';
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') && lessMotion, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.mocked(listConversations).mockResolvedValue({ profileId: ME, conversations: [], generationEnabled: true });
  vi.mocked(prepareConversationOpening).mockResolvedValue({ binding: { version: 1, locale: 'ko-KR', hash: 'a'.repeat(64), kind: 'source', source: { kind: 'top_of_mind_entry', id: 'e1', hash: 'h' }, why: true, supports: [] }, available: true, provenance: 'application', ask: LINE, sources: [] } as never);
  vi.mocked(fetchConversation).mockImplementation(async () => chat()); vi.mocked(fetchConversationReply).mockImplementation(async () => state());
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); delete (document as { hidden?: boolean }).hidden; delete (document as { visibilityState?: string }).visibilityState; });
const look = async (away: boolean) => { hidden = away; await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); };

/** The page as home draws it: a new chat is drawn again, under another key, when it gets its address. */
function Home({ first = null, opener, held }: { first?: string | null; opener?: object; /** home was drawn anew and holds it already */ held?: ApiConversation }) {
  const [id, setId] = useState(first), [row, setRow] = useState<ApiConversation | undefined>(held);
  return <ConversationPanel key={id ?? 'new'} scope={{ accountId: 'account-1', profileId: ME }} id={id} locale="ko-KR" initialConversation={row && row.id === id ? row : undefined} onCreated={setRow} onChoose={setId} onClose={() => undefined}
    opener={opener as never} />;
}
const onLine = (extra: object = {}) => ({ selection: { locale: 'ko-KR', text: LINE, source: { kind: 'top_of_mind_entry', id: 'e1', why: true } }, ask: LINE, turn: true, asks: [ASK, NEXT], ...extra });
const opens = async (props: Parameters<typeof Home>[0]) => { await act(async () => root.render(<Home {...props} />)); await wait(50); };
/** The first message makes the chat; `ahead`: its answer was written before it was asked. */
const makes = (ahead: string | null) => vi.mocked(createConversation).mockImplementation(async (_profile, id, _signal, _principle, first) => { at = id; turns = [{ role: 'user', id: first!.id!, content: first!.content }]; if (ahead) answers(ahead); else phase = 'running'; return chat(); });
const answered = () => host.querySelectorAll<HTMLElement>('.chat-message[data-role="assistant"]:not([data-provenance])').item(host.querySelectorAll('.chat-message[data-role="assistant"]:not([data-provenance])').length - 1);
const writes = () => answered()?.hasAttribute('data-comes') ?? false;
const comesIn = async () => { for (let turn = 0; turn < 80 && !answered(); turn += 1) await wait(100); expect(answered(), 'the answer never came').toBeTruthy(); };
const presses = async (what: Element | null) => act(async () => { what!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); (what as HTMLElement).click(); });
const types = async (text: string) => act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text); area.dispatchEvent(new Event('input', { bubbles: true })); });

/** Each is somebody who asked here and is looking. */
const WAYS: Record<string, () => Promise<void>> = {
  'a suggestion under a line, whose answer was written ahead': async () => { makes(ANSWER); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); },
  'a suggestion pressed on home, whose answer was written ahead': async () => { makes(ANSWER); await opens({ opener: onLine({ say: ASK }) }); },
  'a suggestion, and WAKA writes it now': async () => { makes(null); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); await wait(3_000); expect(host.querySelector('.chat-waiting')).not.toBeNull(); answers(); },
  'a new chat whose answer is there at the first look': async () => { makes(null); vi.mocked(fetchConversationReply).mockImplementation(async () => { if (phase === 'running') answers(); return state(); }); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); },
  'their own words in a chat that stands, answered in the same response': async () => { turns = [{ role: 'user', content: '책방 얘기' }, { role: 'assistant', content: '좋아요.' }]; await opens({ first: CHAT }); await wait(400);
    vi.mocked(saveConversationMessage).mockImplementation(async (_profile, _id, input) => { turns.push({ role: 'user', id: input.id, content: input.content }); answers(); return chat(); });
    await types('셔터 소리도 적었어'); await act(async () => host.querySelector<HTMLButtonElement>('.chat-send')!.click()); },
  'asked for again after it failed, and written by the time that is heard': async () => { turns = [{ role: 'user', content: '책방 얘기' }]; phase = 'failed'; await opens({ first: CHAT }); await wait(400);
    vi.mocked(requestConversationReply).mockImplementation(async () => { answers(); return state(); });
    const again = [...host.querySelectorAll('button')].find(one => /다시/.test(one.textContent!)); expect(again, 'nothing to press').toBeTruthy(); await presses(again!); },
  'they looked away while it was written, and are back before it is here': async () => { turns = [{ role: 'user', content: '책방 얘기' }]; phase = 'running'; await opens({ first: CHAT }); await wait(1_500); await look(true); await wait(4_000); answers(); await look(false); },
  'a question of WAKA’s that they opened the chat for': async () => { vi.mocked(openConversationWithQuestion).mockImplementation(async (_profile, id) => { at = id; turns = [{ role: 'assistant', content: ANSWER }]; return chat(); });
    vi.mocked(prepareConversationOpening).mockResolvedValue({ binding: { version: 1, locale: 'ko-KR', hash: 'b'.repeat(64), kind: 'source', source: { kind: 'inspiration', id: 's1', hash: 'h' }, why: false, supports: [] }, available: true, provenance: 'application', quote: '막차가 떠났다', sources: [] } as never);
    await opens({ opener: { selection: { locale: 'ko-KR', text: '막차가 떠났다', source: { kind: 'inspiration', id: 's1' } }, quote: '막차가 떠났다', inspirationId: 's1' } }); },
};
describe.each(Object.keys(WAYS))('%s', way => {
  it('is written a word at a time, on the page as it stands, and only once', async () => {
    await WAYS[way]!(); await comesIn();
    expect(writes(), 'all of it stood there in one frame').toBe(true); expect(answered().querySelectorAll('.chat-piece').length).toBeGreaterThan(20);
    const node = answered(), text = node.querySelector('.chat-message-text')!.textContent; expect(text).toBe(ANSWER);
    await wait(2_000); expect(writes(), 'it was cut short').toBe(true); await wait(6_000);
    expect(writes()).toBe(false); expect(answered()).toBe(node); expect(node.querySelector('.chat-message-text')!.textContent).toBe(text);
    await act(async () => { window.dispatchEvent(new Event('focus')); }); await wait(1_000); expect(writes(), 'it was written twice').toBe(false);
  });
});
describe('what stands whole', () => {
  it('a chat opened later, answered already', async () => { turns = [{ role: 'user', content: '책방 얘기' }]; answers(); await opens({ first: CHAT }); await wait(400); expect(answered().textContent).toContain('세 번 다'); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull(); });
  it('and one they left while it was written, opened again', async () => {
    turns = [{ role: 'user', content: '책방 얘기' }]; phase = 'running'; await opens({ first: CHAT }); await wait(1_500); await act(async () => root.render(null)); await wait(3_000); answers(); await opens({ first: CHAT }); await wait(400);
    expect(answered().textContent).toContain('세 번 다'); expect(writes()).toBe(false);
  });
  it.each([['help', `${ANSWER} 혼자 있지 말고 109에 지금 연락해요.`, false], ['an answer in a hard time', ANSWER, true]] as const)('%s, written ahead or not', async (_, content, hard) => { still = hard; makes(content); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); await comesIn(); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull(); });
  it.each([['help', '책방 얘기', `${ANSWER} 혼자 있지 말고 109에 지금 연락해요.`], ['what answers hard words', '요즘 너무 힘들어서 아무것도 못 하겠어', ANSWER]] as const)('%s, that comes with the first message’s own response on the page drawn again', async (_, mine, content) => {
    makes(content); await opens({ opener: onLine() }); await types(mine); await act(async () => host.querySelector<HTMLButtonElement>('.chat-send')!.click()); await comesIn();
    expect(createConversation).toHaveBeenCalledTimes(1); expect(answered().textContent).toContain('세 번 다'); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull(); expect(host.querySelector('.chat-asks')?.hasAttribute('data-comes') ?? false).toBe(false);
  });
  it.each([['heard to its end', 8_000], ['left in the middle of it', 1_500]] as const)('an offered answer opened again later, %s', async (_, heard) => {
    makes(ANSWER); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); await comesIn(); expect(writes()).toBe(true); await wait(heard);
    await act(async () => root.render(null)); await wait(2_000); await opens({ first: at }); await wait(400); expect(answered().textContent).toContain('세 번 다'); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull();
  });
  /* 2026-12-31: a pressed question was not counted as theirs, and one that holds a loss was answered a word at a time. */
  describe('what answers hard words, whoever wrote them', () => {
    const HARD = '장례식 날에도 적었어?';
    it('not an everyday word in a question of WAKA’s, then or two turns on', async () => {
      const SMALL = '실패한 날에도 적었어?'; makes(ANSWER); await opens({ opener: onLine({ asks: [SMALL] }) }); await presses(host.querySelector('.chat-ask')); await comesIn(); expect(writes()).toBe(true); await wait(20_000);
      vi.mocked(saveConversationMessage).mockImplementation(async (_profile, _id, input) => { turns.push({ role: 'user', id: input.id, content: input.content }); answers('막차가 떠날 때도 그랬어요. 가게 불이 꺼질 때도요.'); return chat(); });
      await types('셔터 소리도 적었어'); await act(async () => host.querySelector<HTMLButtonElement>('.chat-send')!.click()); for (let turn = 0; turn < 80 && !answered().textContent!.includes('막차가'); turn += 1) await wait(100); expect(writes()).toBe(true);
    });
    it('their own', async () => { turns = [{ role: 'user', content: '요즘 너무 힘들어서 아무것도 못 하겠어' }]; phase = 'running'; await opens({ first: CHAT }); await wait(1_500); answers(); await comesIn(); expect(writes()).toBe(false); });
    it.each([['written ahead', ANSWER], ['written now', null]] as const)('a question under a line, pressed, %s', async (_, ahead) => {
      makes(ahead); await opens({ opener: onLine({ asks: [HARD, NEXT] }) }); await presses(host.querySelector('.chat-ask')); if (!ahead) { await wait(3_000); answers(); } await comesIn(); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull();
    });
    it('one pressed on home', async () => { makes(ANSWER); await opens({ opener: onLine({ asks: [NEXT], say: HARD }) }); await comesIn(); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull(); });
    it('one under an answer, in a chat that stands', async () => {
      turns = [{ role: 'user', content: '책방 얘기' }, { role: 'assistant', content: '좋아요.', nextAsks: [HARD] }]; await opens({ first: CHAT }); await wait(400);
      vi.mocked(saveConversationMessage).mockImplementation(async (_profile, _id, input) => { turns.push({ role: 'user', id: input.id, content: input.content }); answers(); return chat(); });
      await presses(host.querySelector('.chat-ask')); for (let turn = 0; turn < 80 && !answered().textContent!.includes('세 번 다'); turn += 1) await wait(100);
      expect(answered().textContent).toContain('세 번 다'); expect(turns.at(-2)!.content).toBe(HARD); expect(writes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull();
    });
  });
  it('help, on a page drawn again twice in a row, is still said aloud', async () => {
    const help = `${ANSWER} 혼자 있지 말고 109에 지금 연락해요.`; makes(help); await opens({ opener: onLine() }); await types('책방 얘기'); await act(async () => host.querySelector<HTMLButtonElement>('.chat-send')!.click()); await comesIn(); expect(host.querySelector('[data-aloud]')!.textContent).toBe('');
    await act(async () => root.render(<Home key="anew" first={at} held={chat()} />)); expect(answered()).toBeTruthy(); await wait(300); expect(host.querySelector('[data-aloud]')!.textContent).toBe(help); await wait(4_000); expect(host.querySelector('[data-aloud]')!.textContent).toBe(''); expect(askedHere.waits(at)).toBe(false);
  });
  /* 2026-12-31: a page drawn again with help in it told a screen reader nothing, and what they had said jumped. */
  it.each([['help', '책방 얘기', `${ANSWER} 혼자 있지 말고 109에 지금 연락해요.`], ['what answers hard words', '요즘 너무 힘들어서 아무것도 못 하겠어', ANSWER]] as const)('%s, on the page drawn again with it: said aloud once, and what they said stays where it was', async (_, mine, content) => {
    const goesOn = vi.spyOn(TheirWordsStay.prototype, 'resumes'); makes(content); await opens({ opener: onLine() }); await types(mine); await act(async () => host.querySelector<HTMLButtonElement>('.chat-send')!.click()); await comesIn();
    const aloud = () => host.querySelector('[data-aloud]')!.textContent; let said = 0, before = aloud(); if (before) said += 1;
    for (let turn = 0; turn < 60; turn += 1) { await wait(100); const now = aloud(); if (now && now !== before) { said += 1; expect(now).toBe(content); } before = now; }
    expect(said, 'how often it was said').toBe(1); expect(aloud()).toBe(''); expect(goesOn.mock.calls, 'their words were not held').toContainEqual([mine]); expect(askedHere.waits(at), 'still waited for').toBe(false);
    goesOn.mockClear(); await act(async () => root.render(null)); await opens({ first: at }); for (let turn = 0; turn < 10; turn += 1) { await wait(100); expect(aloud()).toBe(''); } expect(answered()).toBeTruthy(); expect(goesOn).not.toHaveBeenCalled(); goesOn.mockRestore();
  });
});
describe('while it is written', () => {
  const begins = async () => { makes(ANSWER); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); await comesIn(); await wait(700); expect(writes()).toBe(true); };
  const last = () => parseInt([...answered().querySelectorAll<HTMLElement>('.chat-piece')].at(-1)!.style.getPropertyValue('--at'), 10);
  it('a press beside it, a scroll, a word chosen in it and a letter typed leave it be', async () => {
    await begins(); const whole = last(); await presses(host.querySelector('.chat-scroll')); await presses(host.querySelector('.chat-message[data-role="user"]')); await act(async () => { host.querySelector('.chat-scroll')!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 40 })); }); await types('음');
    const chosen = vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection); await presses(answered().querySelector('.chat-bubble')); chosen.mockRestore();
    expect(writes()).toBe(true); expect(last()).toBe(whole);
  });
  it('a press on it brings the rest in one breath, and what comes after it', async () => {
    await begins(); const words_ = [...answered().querySelectorAll('.chat-piece')]; await presses(answered().querySelector('.chat-bubble')); expect(last()).toBeLessThan(1_500); expect(writes(), 'in one frame').toBe(true);
    expect([...answered().querySelectorAll('.chat-piece')]).toEqual(words_); expect(parseInt(host.querySelector<HTMLElement>('.chat-asks')!.style.getPropertyValue('--ends'), 10)).toBeLessThan(1_500); await wait(1_600); expect(writes()).toBe(false);
  });
  it('and it is heard meanwhile that this is a hard time: all of it stands at once', async () => {
    await begins(); still = true; await act(async () => { window.dispatchEvent(new Event('focus')); }); await wait(50); expect(writes()).toBe(false); expect(host.querySelector('.chat-asks')?.hasAttribute('data-comes') ?? false).toBe(false); expect(answered().textContent).toContain('세 번 다');
  });
  it('what they said is held where it was, on the page drawn again with the answer in it, and not where a chat is opened later', async () => {
    const goesOn = vi.spyOn(TheirWordsStay.prototype, 'resumes'); await begins(); expect(goesOn.mock.calls).toContainEqual([ASK]); await wait(8_000); await act(async () => root.render(null)); await wait(3_000); goesOn.mockClear(); await opens({ first: CHAT }); await wait(400); expect(answered()).toBeTruthy(); expect(goesOn).not.toHaveBeenCalled(); goesOn.mockRestore();
  });
  it('is one stop to a reader, and is said aloud once where the page was drawn with it', async () => {
    makes(ANSWER); await opens({ opener: onLine() }); await presses(host.querySelector('.chat-ask')); await comesIn(); await wait(300);
    expect([...answered().querySelectorAll('.chat-message-text p > *')].map(one => one.getAttribute('role'))).toEqual(['text']); const said = host.querySelector('[data-aloud]')!; expect(said.textContent).toBe(ANSWER); expect(said.getAttribute('role')).toBe('status'); await wait(3_500); expect(said.textContent).toBe('');
  });
  it('what to ask next, and where it is from, wait for its last word', async () => { await begins(); const asks = host.querySelector<HTMLElement>('.chat-asks')!; expect(asks.hasAttribute('data-comes')).toBe(true); expect(parseInt(asks.style.getPropertyValue('--ends'), 10)).toBeGreaterThan(last()); });
  it('with less motion asked for it is still not one frame: a sentence at a time', async () => { lessMotion = true; await begins(); const parts = [...answered().querySelectorAll('.chat-piece')].map(one => one.textContent!.trim()); expect(parts).toEqual(sentences(ANSWER).map(one => one.trim())); expect(parts).toHaveLength(3); });
});
describe('its pace', () => {
  it('is that of talking: about 60 to 80 ms a letter at first, quicker as it goes on, six seconds at the most', () => {
    const line = ANSWER.replace(/\n/g, ' '), said = writer(line).write(line), letters = (upTo: number) => said.slice(0, upTo).map(one => one.text).join('').replace(/\s/g, '').length;
    expect(said[0]!.at).toBe(0); expect(said[4]!.at / letters(4)).toBeGreaterThanOrEqual(55); expect(said[4]!.at / letters(4)).toBeLessThanOrEqual(85);
    expect(writtenFor(ANSWER)).toBeGreaterThan(3_000); expect(writtenFor(ANSWER)).toBeLessThan(5_000); expect(writtenFor(ANSWER.repeat(30))).toBe(6_000); expect(writtenFor('네, 여기 있어요.')).toBeLessThan(900);
    expect(said.at(-1)!.at).toBeLessThan(writtenFor(line)); expect(said.map(one => one.at)).toEqual([...said.map(one => one.at)].sort((a, b) => a - b));
  });
  it('and its parts are its very text, never part of one word', () => { for (const text of [ANSWER, 'Mornings come up more often. Open the window, then coffee.', '  앞뒤 빈칸  ', '한마디', '']) { expect(words(text).join('')).toBe(text); expect(sentences(text).join('')).toBe(text); for (const part of words(text).slice(1)) expect(part).toMatch(/^\s/); } });
});
