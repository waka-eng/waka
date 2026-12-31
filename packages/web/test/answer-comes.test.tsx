// @vitest-environment jsdom
/**
 * THE ANSWER COMES IN, AND WHAT THEY SAID STAYS WHERE IT IS (founder, 2026-12-30: "갑자기 답이
 * 갑자기 나타나서 좀 i felt disoriented", "not show the full message from 0 to 1").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` stands in for the server, so an
 * answer arrives when a test says so. `matchMedia` answers whether less motion is asked for,
 * `document.hidden` is whether they are looking, and timers are faked so a wait can be stepped.
 * `helpers/canvas-stub` draws WAKA on a canvas that is not there.
 * jsdom lays nothing out, so where it matters a page of fixed heights is given to
 * `their-words-stay` by hand. Every line is invented.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from '../src/components/ConversationPanel';
import { comesFor, pieces, sayer, standsAtOnce } from '../src/lib/answer-comes';
import { fetchConversation, fetchConversationReply, listConversations, type ApiConversation } from '../src/lib/api/conversations';
import { TheirWordsStay } from '../src/lib/their-words-stay';
import { installCanvasStub } from './helpers/canvas-stub';

vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(), listConversations: vi.fn() }));

const ME = '99999999-9999-4999-8999-999999999999', CHAT = '11111111-1111-4111-8111-111111111111', MINE = '22222222-2222-4222-8222-222222222222', ASK = '44444444-4444-4444-8444-444444444444';
const ANSWER = '저장한 것들을 보면 책보다 아침이 더 자주 나와요. 창문 열고 커피 내리는 것, 하루에 한 줄만 쓰는 것까지요.\n\n- 책은 스무 권만\n- 창문은 동쪽으로';
const SHORT = '책보다 아침이 더 자주 나와요. 창문을 열고 커피를 내리는 얘기가 여러 번 있었어요.';
const NEXT = ['그럼 책방 말고 뭐가 될 수 있을까?'];
type Said = { content: string; nextAsks?: string[] };
const talk = (asked: string, answer?: Said): ApiConversation => ({ id: CHAT, profileId: ME, revision: answer ? 2 : 1, createdAt: '2026-12-30T00:00:00Z', updatedAt: '2026-12-30T00:00:00Z', generationEnabled: true, messages: [
  { id: MINE, profileId: ME, conversationId: CHAT, position: 1, role: 'user', content: asked, createdAt: '2026-12-30T00:00:00Z' },
  ...(answer ? [{ id: '33333333-3333-4333-8333-333333333333', profileId: ME, conversationId: CHAT, position: 2, role: 'assistant', createdAt: '2026-12-30T00:00:05Z', citations: [], ...answer }] : [])] }) as unknown as ApiConversation;
const reply = (phase: 'running' | 'ready') => ({ profileId: ME, conversationId: CHAT, messageId: MINE, requestId: ASK, phase, revision: phase === 'ready' ? 2 : 1, failureCode: null, retryAfter: null, runAfter: null, canRetry: false, generationEnabled: true }) as never;

let host: HTMLElement, root: ReturnType<typeof createRoot>, hidden = false, lessMotion = false;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  installCanvasStub(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); sessionStorage.clear(); hidden = lessMotion = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') && lessMotion, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.mocked(listConversations).mockResolvedValue({ profileId: ME, conversations: [], generationEnabled: true });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); delete (document as { hidden?: boolean }).hidden; delete (document as { visibilityState?: string }).visibilityState; });
const look = async (away: boolean) => { hidden = away; await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); };
const open = (row: ApiConversation) => act(async () => root.render(<ConversationPanel scope={{ accountId: 'account-1', profileId: ME }} id={CHAT} locale="ko-KR" initialConversation={row} onChoose={vi.fn()} onClose={vi.fn()} />));
/** They have said it, and are waiting. */
async function waiting(asked = '내가 좋아하는 게 책인지 아침인지 모르겠어') {
  vi.mocked(fetchConversation).mockResolvedValue(talk(asked)); vi.mocked(fetchConversationReply).mockResolvedValue(reply('running'));
  await open(talk(asked)); await wait(400);
  expect(host.querySelector('.chat-waiting'), 'nothing is waited for').not.toBeNull();
  return async (answer: Said) => { vi.mocked(fetchConversation).mockResolvedValue(talk(asked, answer)); vi.mocked(fetchConversationReply).mockResolvedValue(reply('ready'));
    for (let turn = 0; turn < 60 && !answered(); turn += 1) await wait(100);
    expect(answered(), 'the answer never came').not.toBeNull(); };
}
const answered = () => host.querySelector<HTMLElement>('.chat-message[data-role="assistant"]');
const comes = () => answered()?.hasAttribute('data-comes') ?? false;

describe('the words of an answer', () => {
  it('come a few at a time, never part of one, and are its very text', () => {
    for (const text of [ANSWER, 'Mornings come up more often than books. Open the window, then coffee.', '  앞뒤 빈칸  ', '한마디', '']) {
      expect(pieces(text).join('')).toBe(text);
      for (const piece of pieces(text).slice(1)) expect(piece, `"${piece}" begins inside a word`).toMatch(/^\s/);
    }
  });
  it('begin at once, go on in order, and are all there in about two seconds', () => {
    const voice = sayer(ANSWER), said = voice.say(ANSWER);
    expect(said[0]!.at).toBe(0);
    expect(said.map(piece => piece.at)).toEqual([...said.map(piece => piece.at)].sort((a, b) => a - b));
    expect(said.at(-1)!.at).toBeLessThan(voice.ends);
    const normal = '저장한 것들을 보면 책보다 아침이 더 자주 나와요. '.repeat(5);
    expect(comesFor(normal)).toBeGreaterThanOrEqual(1500); expect(comesFor(normal)).toBeLessThanOrEqual(2500);
    expect(comesFor(ANSWER.repeat(40))).toBeLessThanOrEqual(3600);
  });
  it('are never held back when they are help, when it was hard to say, or when it is one phrase', () => {
    const long = { content: ANSWER, nextAsks: NEXT };
    expect(standsAtOnce(long, '책방 얘기', false)).toBe(false);
    expect(standsAtOnce(long, '책방 얘기', true)).toBe(true);
    expect(standsAtOnce(long, '요즘 너무 힘들어', false)).toBe(true);
    for (const number of ['109', '119', '988', '1577-0199', 'an emergency line']) expect(standsAtOnce({ ...long, content: `${ANSWER} 지금 ${number}` }, '책방 얘기', false), number).toBe(true);
    expect(standsAtOnce({ ...long, content: `${ANSWER} 1090원` }, '책방 얘기', false)).toBe(false);
    expect(standsAtOnce({ content: '저장했어요.' }, '책방 얘기', false)).toBe(true);
  });
  /* REPLACES "nor when there are few" (2026-12-30): two sentences were still nothing, and then all of them. */
  it('of a short answer come a phrase at a time too, only sooner', () => {
    for (const short of [SHORT, '그 얘기는 여기서 못 해요. 책방 얘기는 할 수 있어요.', 'Mornings, mostly. The books came later.']) {
      expect(standsAtOnce({ content: short }, '책방 얘기', false), short).toBe(false);
      expect(sayer(short).say(short).length).toBeGreaterThan(1); expect(comesFor(short)).toBeLessThan(1_300);
    }
  });
});

describe('an answer that was waited for', () => {
  it('is laid out whole at once and said in pieces, then its next questions, and is the same text after', async () => {
    const come = await waiting(); await come({ content: ANSWER, nextAsks: NEXT });
    expect(comes()).toBe(true);
    const node = answered()!, text = node.querySelector('.chat-message-text')!.textContent;
    expect(text).toBe('저장한 것들을 보면 책보다 아침이 더 자주 나와요. 창문 열고 커피 내리는 것, 하루에 한 줄만 쓰는 것까지요.책은 스무 권만창문은 동쪽으로');
    expect(node.querySelectorAll('.chat-piece').length).toBeGreaterThan(4);
    expect(node.querySelector('.chat-writing-gone')?.textContent, 'a blank between the label and the first word').toMatch(/WAKA/);
    expect(host.querySelector('.chat-asks')!.hasAttribute('data-comes')).toBe(true);
    /* A reader hears it once: the words that came in are the words that stay. */
    const words = [...node.querySelectorAll('.chat-piece')]; expect(node.querySelectorAll('.chat-message-text [aria-hidden], .chat-message-text [aria-live]')).toHaveLength(0);
    await wait(6000);
    expect(comes()).toBe(false); expect(answered()).toBe(node); expect([...node.querySelectorAll('.chat-piece')]).toEqual(words);
    expect(node.querySelector('.chat-writing-gone')).toBeNull(); expect(host.querySelector('.chat-asks')!.hasAttribute('data-comes')).toBe(false);
  });
  it('comes in though it is short, and is soon all there', async () => {
    const come = await waiting(); await come({ content: SHORT });
    expect(comes(), 'it stood whole in one frame').toBe(true); expect(answered()!.querySelectorAll('.chat-piece').length).toBeGreaterThan(2);
    await wait(4_000); expect(comes()).toBe(false);
  });
  it('is one WAKA, the same one, from the wait to the end of the answer', async () => {
    const come = await waiting(), body = host.querySelector('.chat-page .waka-companion'); expect(body).not.toBeNull();
    await come({ content: ANSWER });
    expect([...host.querySelectorAll('.chat-page .waka-companion')]).toEqual([body]);
    expect(host.querySelector('.chat-waka')!.getAttribute('data-does')).toBe('says');
    expect(host.querySelectorAll('[data-waka-place]')).toHaveLength(1); expect(host.querySelector('[data-waka-place]')!.closest('.chat-message')).toBe(answered());
    await wait(6000);
    expect([...host.querySelectorAll('.chat-page .waka-companion')]).toEqual([body]); expect(host.querySelector('.chat-waka')!.getAttribute('data-does')).toBe('rests');
  });
  /* REPLACES "on a press" anywhere and "on the first letter they type" (2026-12-31): the rest came in one frame, which was
     the complaint, at a scroll or a reply begun while it was written. A press ON it asks for the rest, softly (`answer-typed`). */
  it('is all there soon after a press on it', async () => {
    const come = await waiting(); await come({ content: ANSWER }); expect(comes()).toBe(true);
    await act(async () => { answered()!.querySelector<HTMLElement>('.chat-bubble')!.click(); });
    await wait(1_000); expect(comes()).toBe(false);
  });
  it('goes on while they type', async () => {
    const come = await waiting(); await come({ content: ANSWER }); expect(comes()).toBe(true);
    await act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, '음'); area.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(comes()).toBe(true);
  });
  it('stands whole when it is help, or follows something hard', async () => {
    const come = await waiting(); await come({ content: `${ANSWER} 혼자 있지 말고 109에 지금 연락해요.` }); expect(comes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull();
  });
  it('stands whole after words that were hard to say', async () => {
    const come = await waiting('요즘 너무 힘들어서 아무것도 못 하겠어'); await come({ content: ANSWER, nextAsks: NEXT }); expect(comes()).toBe(false);
  });
  /* REPLACES "stands whole when they had looked away while it was written": back before it came, they saw all of it land at once. */
  it('is written for somebody who looked away and is back before it comes', async () => {
    const come = await waiting(); await look(true); await look(false); await come({ content: ANSWER }); expect(comes()).toBe(true);
  });
  it('is all there once they look away', async () => {
    const come = await waiting(); await come({ content: ANSWER }); expect(comes()).toBe(true);
    await look(true); expect(comes()).toBe(false);
  });
});
it('when no answer comes WAKA stays where it was listening, the same one', async () => {
  await waiting(); const body = host.querySelector('.chat-page .waka-companion');
  vi.mocked(fetchConversationReply).mockResolvedValue({ ...(reply('running') as object), phase: 'failed', failureCode: 'provider', canRetry: true } as never);
  for (let turn = 0; turn < 60 && host.querySelector('.chat-waiting'); turn += 1) await wait(100);
  expect(host.querySelector('.chat-waiting')).toBeNull();
  expect([...host.querySelectorAll('.chat-page .waka-companion')]).toEqual([body]);
  expect(host.querySelector<HTMLElement>('.chat-waka')!.hidden).toBe(false); expect(host.querySelector('[data-waka-place]')!.closest('.chat-rests')).not.toBeNull();
});
it('an answer opened again stands whole, with nothing to wait for', async () => {
  vi.mocked(fetchConversation).mockResolvedValue(talk('책방 얘기', { content: ANSWER, nextAsks: NEXT })); vi.mocked(fetchConversationReply).mockResolvedValue(reply('ready'));
  await open(talk('책방 얘기', { content: ANSWER, nextAsks: NEXT })); await wait(400);
  expect(comes()).toBe(false); expect(host.querySelector('.chat-piece')).toBeNull();
});

it('what they said on another of their devices is held like what they say here, and its answer comes under it', async () => {
  const first = talk('책방 얘기', { content: '좋아요.' }), pressed = vi.spyOn(TheirWordsStay.prototype, 'pressed');
  vi.mocked(fetchConversation).mockResolvedValue(first); vi.mocked(fetchConversationReply).mockResolvedValue(reply('ready'));
  await open(first); await wait(400); expect(pressed, 'opening a chat is not a press').not.toHaveBeenCalled();
  const more = { ...first, revision: 3, messages: [...first.messages, { ...first.messages[0]!, id: '55555555-5555-4555-8555-555555555555', position: 3, content: '지금 버스 안이야' }] };
  vi.mocked(fetchConversation).mockResolvedValue(more); vi.mocked(fetchConversationReply).mockResolvedValue({ ...(reply('running') as object), messageId: '55555555-5555-4555-8555-555555555555', revision: 3 } as never);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  for (let turn = 0; turn < 60 && !host.textContent!.includes('버스'); turn += 1) await wait(100);
  expect(host.textContent).toContain('지금 버스 안이야'); expect(pressed.mock.calls).toEqual([['지금 버스 안이야']]); pressed.mockRestore();
});

describe('what they said stays where it is', () => {
  /** A page of blocks, each as tall as it says, laid out as `chat.css` lays the thread out. */
  function page(tall: number, blocks: Array<['user' | 'assistant', number]>) {
    const node = document.createElement('div'), thread = document.createElement('div'); node.append(thread); document.body.append(node);
    let scroll = 0; const px = (name: string) => parseFloat(thread.style.getPropertyValue(name)) || 0, heights = new Map<Element, number>();
    const add = (role: 'user' | 'assistant', height: number) => { const block = document.createElement('div'); block.className = 'chat-message'; block.dataset.role = role; heights.set(block, height); thread.append(block); return block; };
    for (const [role, height] of blocks) add(role, height);
    const words = () => [...thread.children].reduce((sum, block) => sum + heights.get(block)!, 0), asks = () => [...node.children].slice(1).reduce((sum, block) => sum + heights.get(block)!, 0);
    const lead = () => thread.style.getPropertyValue('--chat-over') ? px('--chat-over') : Math.max(0, tall - words() - asks()), all = () => lead() + words() + px('--chat-under') + asks();
    const rect = (top: number, height: number) => ({ top, height, bottom: top + height }) as DOMRect;
    Object.defineProperties(node, { clientHeight: { get: () => tall }, scrollHeight: { get: () => Math.max(tall, all()) }, scrollTop: { get: () => scroll, set: (to: number) => { scroll = Math.max(0, Math.min(to, all() - tall)); } } });
    node.getBoundingClientRect = () => rect(0, tall); thread.getBoundingClientRect = () => rect(lead() - scroll, words() + px('--chat-under'));
    const place = (block: Element) => { let top = lead() - scroll; for (const each of thread.children) { if (each === block) break; top += heights.get(each)!; } return top; };
    const wire = (block: HTMLElement) => { block.getBoundingClientRect = () => rect(block.parentElement === thread ? place(block) : lead() - scroll + words() + px('--chat-under'), heights.get(block)!); return block; };
    for (const block of thread.children) wire(block as HTMLElement);
    return { node, thread, add: (role: 'user' | 'assistant', height: number) => wire(add(role, height)), ask: (height: number) => { const block = document.createElement('div'); block.className = 'chat-asks'; heights.set(block, height); node.append(block); return wire(block); },
      resize: (block: Element, height: number) => heights.set(block, height), window: (to: number) => { tall = to; }, top: place, end: () => { scroll = Math.max(0, all() - tall); }, longer: () => all() - tall };
  }
  beforeEach(() => { lessMotion = true; });
  it('the room is made at their press, and the answer, its questions and a picture that loads move nothing', () => {
    const at = page(800, [['user', 50], ['assistant', 300], ['user', 40]]); at.end(); const mine = at.thread.lastElementChild!, stay = new TheirWordsStay(at.node);
    stay.pressed('책방 얘기'); const stood = at.top(mine); expect(stood).toBeLessThan(300);
    const answer = at.add('assistant', 20); stay.settle(); expect(at.top(mine)).toBe(stood);
    at.resize(answer, 180); stay.settle(); expect(at.top(mine)).toBe(stood);
    at.ask(110); stay.settle(); expect(at.top(mine)).toBe(stood);
    at.resize(answer, 420); stay.settle(); expect(at.top(mine)).toBe(stood);
    at.window(500); stay.settle(); expect(at.top(mine)).toBe(stood);
  });
  /* 2026-12-30: one line of WAKA's was cut through its letters at the top, over an empty page. */
  it('keeps what they answered whole over theirs when it is short, and lets a long one go up', () => {
    const first = page(520, [['assistant', 60], ['user', 40]]); first.end(); new TheirWordsStay(first.node).pressed('책방 얘기');
    expect(first.top(first.thread.firstElementChild!), 'the first line was cut').toBeGreaterThanOrEqual(0);
    const at = page(520, [['user', 200], ['assistant', 400], ['user', 60], ['assistant', 60], ['user', 40]]); at.end(); new TheirWordsStay(at.node).pressed('책방 얘기');
    const [said, mine] = [...at.thread.children].slice(-2); expect(at.top(said!), 'under the fade').toBeGreaterThanOrEqual(56); expect(520 - at.top(mine!) - 40).toBeGreaterThanOrEqual(240);
    const long = page(520, [['user', 200], ['assistant', 400], ['user', 40]]); long.end(); new TheirWordsStay(long.node).pressed('책방 얘기');
    expect(long.top(long.thread.lastElementChild!)).toBeLessThan(80);
  });
  it('leaves nothing to scroll to but what there is', () => {
    const at = page(800, [['user', 40]]); const stay = new TheirWordsStay(at.node); stay.pressed('책방 얘기'); expect(at.longer()).toBe(0);
    at.add('assistant', 200); stay.settle(); expect(at.longer()).toBe(0);
  });
  it('stays where they put it, and nothing follows them after', () => {
    const at = page(500, [['user', 50], ['assistant', 900], ['user', 40]]); at.end(); const mine = at.thread.lastElementChild!, stay = new TheirWordsStay(at.node);
    stay.pressed('책방 얘기'); const answer = at.add('assistant', 60); stay.settle();
    at.node.scrollTop -= 200; stay.moved(); const read = at.top(mine);
    at.resize(answer, 900); stay.settle(); expect(at.top(mine)).toBe(read);
  });
  /* 2026-12-31, at 390x664 with less motion asked for: the question under a long answer ended behind the bar. */
  it('with less motion, a long answer is at its end in one step once its last word is out, and not before', async () => {
    const frames = async () => { for (let n = 0; n < 4; n += 1) await new Promise(resolve => window.requestAnimationFrame(resolve)); };
    vi.useRealTimers(); const at = page(520, [['user', 40]]), mine = at.thread.lastElementChild!, stay = new TheirWordsStay(at.node); stay.pressed('책방 얘기'); const stood = at.top(mine);
    at.add('assistant', 370); const ask = at.ask(90); stay.settle(); let said: number | 'end' | null = 410; stay.follow(() => said);
    expect(ask.getBoundingClientRect().bottom, 'nothing to see here').toBeGreaterThan(520); await frames(); expect(at.top(mine), 'it ran after the words').toBe(stood);
    said = 'end'; const seen = new Set<number>(); for (let n = 0; n < 6; n += 1) { await new Promise(resolve => window.requestAnimationFrame(resolve)); seen.add(at.top(mine)); }
    expect(ask.getBoundingClientRect().bottom, 'behind the bar').toBeLessThanOrEqual(520); seen.delete(stood); expect(seen.size, 'more than one step').toBe(1); said = null; await frames(); stay.leave();
  });
  it('and somebody who scrolled meanwhile is not moved', async () => {
    vi.useRealTimers(); const at = page(520, [['user', 200], ['assistant', 500], ['user', 40]]); at.end(); const mine = at.thread.lastElementChild!, stay = new TheirWordsStay(at.node); stay.pressed('책방 얘기');
    at.add('assistant', 480); stay.settle(); stay.follow(() => 'end'); at.node.scrollTop -= 100; stay.moved(); const read = at.top(mine); for (let n = 0; n < 4; n += 1) await new Promise(resolve => window.requestAnimationFrame(resolve)); expect(at.top(mine)).toBe(read); stay.leave();
  });
  it('is held at the same place when a new chat is drawn again under its address', () => {
    const first = page(600, [['user', 40]]); new TheirWordsStay(first.node).pressed('첫 마디'); const stood = first.top(first.thread.lastElementChild!);
    const again = page(600, [['user', 40]]), stay = new TheirWordsStay(again.node);
    expect(stay.resumes('다른 말')).toBe(false); expect(stay.resumes('첫 마디')).toBe(true); expect(again.top(again.thread.lastElementChild!)).toBe(stood);
  });
});
