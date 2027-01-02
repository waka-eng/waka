// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` supply the
 * world's layers (`helpers/render-home`'s fixtures), `lib/auth-context` the
 * session, and `lib/api/conversations` one committed conversation, listed and
 * readable, plus a server-resolved opening projection (SQL proofs run in API tests). `helpers/render-home` and `helpers/canvas-stub` replace canvas,
 * viewport and clock; the real world, Past chats and the chat page render, and
 * React Router history runs.
 * `lib/api/principles` gives the principles, and `lib/api/top-of-mind` takes the face they press.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 *
 * A CHAT'S "<" CLOSES IT, AND SO DOES PAST CHATS', home both times, however
 * the two were reached from each other (founder, 2026-11-12). */
import { wayOn } from './helpers/under-waka';
import { act } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { prepareConversationOpening,createConversation, fetchConversation, listConversations, type ApiConversation } from '../src/lib/api/conversations';
import { ApiError } from '../src/lib/api/http';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'loaded', text: 'Current inspiration', daysAgo: 1 }] }));
const HAS = vi.hoisted(() => ({ rows: null as null | unknown[], principles: [] as unknown[], reaction: null as unknown }));
/* A reading on home, so the creature's bubble carries the next question to press. */
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'tom', version: 1, reason: 'initial', createdMs: 0, entries: HAS.rows ?? [{ id: '55555555-5555-4555-8555-555555555555', type: 'hypothesis', body: 'You guard your quiet hours.',
    belief: null, prompt: null, locked: false, pinned: true, dismissed: false, sortOrder: 0, createdMs: 0, citedSignals: [], reaction: HAS.reaction, asks: ['When did I last keep one?'] }] }) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: async () => HAS.principles }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: async () => ({ principles: HAS.principles, status: { phase: 'ready', eligible: false } }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportReactionDay: async () => undefined, reportLineMet: async () => undefined,
  reactToLine: vi.fn(async (_id: string, _words: string, kind: string) => ({ kind, at: new Date(Date.now()).toISOString(), days: [] })) }));
vi.mock('../src/lib/api/conversations', async (original) => ({
  ...await original<typeof import('../src/lib/api/conversations')>(), fetchConversation: vi.fn(), listConversations: vi.fn(), createConversation: vi.fn(),prepareConversationOpening:vi.fn(),
}));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const CHAT = '22222222-2222-4222-8222-222222222222';
let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>;
let go: ReturnType<typeof useNavigate>;
function RouterTools() { location = useLocation(); go = useNavigate(); return null; }
const open = () => new URLSearchParams(location.search).get('open');
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); Object.assign(HAS, { rows: null, principles: [], reaction: null });
  vi.mocked(prepareConversationOpening).mockResolvedValue({available:true,provenance:'application',ask:'You guard your quiet hours.',sources:[],binding:{version:1,locale:'en-US',kind:'source',source:{kind:'top_of_mind_entry',id:'55555555-5555-4555-8555-555555555555',hash:'synthetic-current-proof'},why:false,supports:[],hash:'1'.repeat(64)}});
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const row: ApiConversation = { id: CHAT, profileId: VIEWER_ID, revision: 1, generationEnabled: true, createdAt: '2026-10-15T00:00:00Z', updatedAt: '2026-10-15T00:00:00Z',
    messages: [{ id: '33333333-3333-4333-8333-333333333333', profileId: VIEWER_ID, conversationId: CHAT, position: 1, role: 'user', content: 'An earlier chat', createdAt: '2026-10-15T00:00:00Z' }] };
  vi.mocked(listConversations).mockImplementation(async (profile) => ({ profileId: profile, generationEnabled: true,
    /* Two, so a chat open from the list still has another to go to (a chat
       with no other offers no Past chats). */
    conversations: [{ id: CHAT, profileId: profile, revision: 1, updatedAt: '2026-10-15T00:00:00Z', preview: 'An earlier chat' },
      { id: '44444444-4444-4444-8444-444444444444', profileId: profile, revision: 1, updatedAt: '2026-10-14T00:00:00Z', preview: 'Another chat' }] } as Awaited<ReturnType<typeof listConversations>>));
  vi.mocked(fetchConversation).mockImplementation(async (_profile, id) => structuredClone(id === CHAT ? row : { ...row, id }));
  vi.mocked(createConversation).mockImplementation(async (profile, id) => ({ ...structuredClone(row), id, profileId: profile }));
});
afterEach(() => { world?.unmount(); world = undefined; vi.clearAllMocks(); vi.useRealTimers(); });
async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
/* THE WAY OUT OF A CHAT OR THE LIST (2026-11-30): "Back to now" in its bar,
   never a corner. */
const back = () => world!.container.querySelector<HTMLButtonElement>('.chat-back-now');
const backName = () => back()?.textContent?.trim();

/* BACK IS ALWAYS HOME (founder, 2026-11-12): "if the user clicked on new
   chat, past chat, and then new chat, past chat ... regardless how many
   times you do that the back button should always go back to home." A chat
   opened from Past chats, and Past chats opened from a chat, both close
   home; neither is a "Back" to the other. */
it('closes home from a chat and from Past chats, however many times they were swapped', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  for (let round = 0; round < 2; round += 1) {
    await act(async () => world!.container.querySelector<HTMLButtonElement>('.chat-past')!.click()); await settle();
    expect(open()).toBe('conversations');
    expect(backName(), 'Past chats from a chat does not go back to now').toBe('Back');
    expect(world!.container.querySelector('.waka-surface-back'), 'a corner came back').toBeNull();
    const earlier = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-list-row')].find(b => b.textContent?.includes('An earlier chat'));
    expect(earlier, 'Past chats lists no earlier chat').toBeTruthy();
    await act(async () => earlier!.click()); await settle();
    expect(location.pathname).toBe(`/chat/${CHAT}`);
    expect(backName(), 'a chat from Past chats does not go back to now').toBe('Back');
  }
  await act(async () => back()!.click()); await settle();
  expect(location.pathname, 'Back to now left the chat up').not.toContain('/chat/');
  expect(open(), 'Back to now went somewhere other than home').toBeNull();
});

/* WHAT YOU CHAT ABOUT COMES FROM WAKA'S SIDE (founder, 2026-11-12): the
   read's "Chat about this" opens a chat with WAKA saying the read (in its
   own bubble while the chat is empty, 2026-11-30); nothing is sent as you, and no chat is made until you
   reply. */
it('opens a read\'s chat on WAKA saying it, not on you sending it', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  /* 2026-12-28: the next question is on the read's own page, one row away. */
  await act(async () => wayOn(world!.container)!.click()); await settle();
  const talk = document.querySelector<HTMLButtonElement>('.waka-over--line .waka-line-ask[data-invites="chat"]');
  expect(talk?.textContent, 'the page of the read has no next question').toBe('When did I last keep one?');
  await act(async () => talk!.click()); await settle();
  expect(location.pathname).toBe('/chat/new');
  /* It is WAKA's first turn, whole, not a bubble the top of the screen cuts
     (founder, 2026-12-26); nothing on your side. */
  /* REPLACED 2026-12-26 (same day, later: "chat about this from top of mind
     leads to this which feels like extremely ugly and poor ux"; "WAKA asks
     one sharp question"). The read is what the chat is ABOUT, so it stands
     whole at the top as the subject, and WAKA's turn is its question. */
  expect(world.container.querySelector('.chat-lead .chat-lead-line')?.textContent, 'the read does not stand at the top').toContain('You guard your quiet hours.');
  /* REPLACED, founder, 2026-12-28: the act under the read is the person's next
     question, so pressing it says that question, once, from your side; the
     read itself is still WAKA's. */
  const mine = [...world.container.querySelectorAll('.chat-message[data-role="user"]')].map(row => row.textContent ?? '');
  expect(mine.filter(words => words.includes('When did I last keep one?'))).toHaveLength(1); expect(mine.join(' '), 'the read came from your side').not.toContain('You guard your quiet hours.');
});

/* AN EMPTY CHAT, IN ONE PRESS (founder, 2026-12-29, of WAKA's line over three
   questions: "how to clear this convo"). The address was /chat/new before and
   after, so what is held is the page itself. */
const ENTRY = '55555555-5555-4555-8555-555555555555', LINE = 'You guard your quiet hours.';
const chat = () => world!.container.querySelector<HTMLElement>('.chat-page')!;
const empties = () => chat().querySelector<HTMLButtonElement>('[data-empties]');
const writeIn = async (words: string) => { const field = chat().querySelector('textarea')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); }); await settle(); };
const startEmpty = async () => { await act(async () => empties()!.click()); await settle(); };

it('puts WAKA\'s line away for an empty chat, and what is written there is not an answer to it', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  expect(chat().querySelectorAll('.chat-ask')).toHaveLength(1);
  /* The one line there is: "Another one" has nothing left, and this still stands. */
  expect([...chat().querySelectorAll('.chat-lead-another')].map(row => row.textContent)).toEqual(['Start empty']);
  await startEmpty();
  expect(location.pathname).toBe('/chat/new');
  expect(chat().textContent, 'the line is still here').not.toContain(LINE);
  expect(chat().querySelector('.chat-ask'), 'its questions stayed without it').toBeNull();
  expect(chat().querySelector('.chat-creature[data-empty]')).not.toBeNull(); expect(empties()).toBeNull();
  expect(document.activeElement, 'the press leaves the keyboard nowhere').toBe(chat().querySelector('textarea'));
  await writeIn('Something of my own');
  await act(async () => chat().querySelector<HTMLButtonElement>('.chat-send, [aria-label="Send"]')!.click()); await settle();
  expect(createConversation).toHaveBeenCalledTimes(1);
  const sent = JSON.stringify(vi.mocked(createConversation).mock.calls[0]);
  expect(sent).toContain('Something of my own'); expect(sent, 'it was sent as an answer to the line').not.toContain(ENTRY); expect(sent).not.toContain(LINE);
});

it('goes home from the empty chat, and the next new chat begins on a line again', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle(); await startEmpty();
  await act(async () => go(-1)); await settle();
  expect(location.pathname, 'the browser went back to a page that looks the same').toBe('/');
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('.chat-lead-line')?.textContent).toBe(LINE);
});

it('loses no words: gone while some stand, and an empty chat does not open on words left somewhere else', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  await writeIn('Half an answer'); expect(empties(), 'one press from putting their words away').toBeNull();
  await writeIn(''); expect(empties()).not.toBeNull();
  /* words left in another new chat, about something else */
  const base = Object.keys(localStorage).find(key => key.includes(':draft:'))!, at = base.lastIndexOf('conversation:') + 'conversation:'.length;
  const key = `${base.slice(0, at)}new:77777777-7777-4777-8777-777777777777:draft:88888888-8888-4888-8888-888888888888`;
  const raw = JSON.stringify({ id: '88888888-8888-4888-8888-888888888888', writer: '88888888-8888-4888-8888-888888888888', updatedAt: Date.now(), content: 'Left elsewhere', revision: 0, pending: false });
  localStorage.setItem(key, raw);
  await startEmpty();
  expect(chat().querySelector('textarea')!.value, 'empty is not empty').toBe('');
  expect(localStorage.getItem(key), 'words left elsewhere were thrown away').toBe(raw);
});

/* A RELOAD (2026-12-30): the address says only that the chat is new, and WAKA stood with no words. */
it('gives a new chat its opening back when the page is loaded again, and an empty one stays empty', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  const again = async () => { const at = location.pathname + location.search; world!.unmount(); world = await mountWorld(FACTS, { initialEntries: [at], routerTools: <RouterTools /> }); await settle(); };
  await again();
  expect(chat().querySelector('.chat-lead-line')?.textContent, 'WAKA stood there with no words').toBe(LINE);
  expect(chat().querySelectorAll('.chat-ask')).toHaveLength(1);
  expect(createConversation, 'a reload sent something').not.toHaveBeenCalled();
  await startEmpty(); await again();
  expect(chat().textContent, 'what they put away came back').not.toContain(LINE);
  await act(async () => back()!.click()); await settle();
  expect(Object.keys(sessionStorage).filter(key => key.endsWith(':chatOpener')), 'it outlived the chat').toEqual([]);
});

/* NOT ON WHAT THEY SAID NO TO (review, 2026-12-30): Chat opened on the line they had just pressed 🙅 at. */
describe('what they said no to', () => {
  const ENTRY_ROW = (id: string, body: string, sortOrder: number, more = {}) => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], createdMs: 0, asks: ['What of it?'], ...more });
  const OTHER = 'You trust whoever finishes early.', KEPT = 'Finish one thing first.', PRINCIPLE = '66666666-6666-4666-8666-666666666666';
  const principle = (more = {}) => ({ id: PRINCIPLE, statement: KEPT, statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 0, locked: false, heldSince: '2026-10-01T00:00:00.000Z', conflictsWithId: null, citedSignals: [], asks: ['What is first?'], createdAt: '2026-10-01T00:00:00.000Z', ...more });
  const says = () => chat().querySelector('.chat-lead-line')?.textContent ?? null;
  const opens = async () => { world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle(); await settle(); };
  const again = async () => { const at = location.pathname + location.search; world!.unmount(); world = await mountWorld(FACTS, { initialEntries: [at], routerTools: <RouterTools /> }); await settle(); };
  const answersWith = (words: string) => vi.mocked(prepareConversationOpening).mockImplementation(async (_profile, asked) => { const { text, source } = asked as { text: string; source: { kind: 'principle' | 'top_of_mind_entry'; id: string } };
    return { available: true, provenance: 'application', ask: text || words, sources: [], binding: { version: 1, locale: 'en-US', kind: 'source', source: { kind: source.kind, id: source.id, hash: 'x' }, why: false, supports: [], hash: 'a'.repeat(64) } }; });
  const refuses = () => vi.mocked(prepareConversationOpening).mockRejectedValue(new ApiError({ status: 409, code: 'conversation_opening_unavailable', message: 'gone' }));

  it.each([['no', OTHER], [null, LINE]] as const)('a face of %s at the first line, and Chat opens on %s', async (face, words) => {
    HAS.rows = [ENTRY_ROW(ENTRY, LINE, 0), ENTRY_ROW('77777777-7777-4777-8777-777777777777', OTHER, 1)]; answersWith(LINE); await opens();
    if (face) { await act(async () => world!.container.querySelector<HTMLButtonElement>(`.waka-feel-one[data-feel="${face}"]`)!.click()); await settle(); }
    await pressHomeBar(world!.container, 'Chat'); await settle(); expect(says()).toBe(words);
  });
  it.each(['held', 'contested'])('a principle that is %s', async state => {
    HAS.rows = []; HAS.principles = [principle({ state })]; answersWith(KEPT); await opens();
    await pressHomeBar(world!.container, 'Chat'); await settle(); expect(chat().textContent!.includes(KEPT)).toBe(state === 'held');
  });

  it.each(['they said no to it on another device', 'the server says it no more'])('loaded again after %s: it is not shown for a moment, and the chat is empty', async how => {
    HAS.rows = [ENTRY_ROW(ENTRY, LINE, 0)]; answersWith(LINE); await opens(); await pressHomeBar(world!.container, 'Chat'); await settle(); expect(says()).toBe(LINE);
    if (how.startsWith('they')) HAS.rows = []; let answer!: (error: Error) => void;
    vi.mocked(prepareConversationOpening).mockImplementation(() => new Promise((_, no) => { answer = no; }));
    await again(); expect(chat().textContent, 'it stood there before anyone was asked').not.toContain(LINE); expect(chat().querySelector('.chat-ask')).toBeNull();
    await act(async () => answer(new ApiError({ status: 409, code: 'conversation_opening_unavailable', message: 'gone' }))); await settle();
    expect(chat().textContent).not.toContain(LINE); expect(chat().textContent, 'they are told of a change they made').not.toContain('That has changed'); expect(chat().querySelector('.chat-creature[data-empty]')).not.toBeNull();
    refuses(); await again(); expect(chat().textContent).not.toContain(LINE);
  });
  it('loaded again after a no the server had not heard of when it was asked', async () => {
    HAS.rows = [ENTRY_ROW(ENTRY, LINE, 0)]; answersWith(LINE); await opens(); await pressHomeBar(world!.container, 'Chat'); await settle(); expect(says()).toBe(LINE);
    HAS.reaction = { kind: 'no', at: new Date(Date.now()).toISOString(), days: [] }; HAS.rows = [ENTRY_ROW(ENTRY, LINE, 0, { reaction: HAS.reaction })];
    await again(); await settle(); expect(chat().textContent).not.toContain(LINE);
  });
  it('loaded again on a principle: shown while it is held, and not once it is in dispute', async () => {
    HAS.rows = []; HAS.principles = [principle()]; answersWith(KEPT); await opens(); await pressHomeBar(world!.container, 'Chat'); await settle(); expect(chat().textContent).toContain(KEPT);
    await again(); await settle(); expect(chat().textContent).toContain(KEPT);
    HAS.principles = [principle({ state: 'contested' })]; await again(); await settle(); expect(chat().textContent).not.toContain(KEPT);
  });
  it('words they had begun are not lost with it, and then it is said', async () => {
    HAS.rows = [ENTRY_ROW(ENTRY, LINE, 0)]; answersWith(LINE); await opens(); await pressHomeBar(world!.container, 'Chat'); await settle(); await writeIn('Half an answer');
    refuses(); await again(); await settle(); expect(chat().querySelector('textarea')!.value).toBe('Half an answer'); expect(chat().textContent).not.toContain(LINE); expect(chat().textContent, 'nothing said why the line was gone').toContain('That has changed');
  });
});

it('explicit New chat from history starts blank without losing the chat draft left before it', async () => {
  const scope = { accountId: 'account-1', profileId: VIEWER_ID };
  const { storeConversationDraft, readConversationDrafts } = await import('../src/lib/conversation-drafts');
  const previous = { id: crypto.randomUUID(), writer: crypto.randomUUID(), updatedAt: Date.now(), revision: 0, pending: false, content: 'My unfinished earlier chat' };
  storeConversationDraft(scope, 'new:general', previous);
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('textarea')?.value).toBe(previous.content);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.chat-past')!.click()); await settle();
  expect(open()).toBe('conversations');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.chat-list-new')!.click()); await settle();
  expect(chat().querySelector('textarea')?.value).toBe('');
  expect(readConversationDrafts(scope, 'new:general')[0]?.value).toEqual(previous);
  await writeIn('A genuinely different conversation');
  expect(readConversationDrafts(scope, 'new:general')[0]?.value).toEqual(previous);
  await act(async () => back()!.click()); await settle();
  expect(location.pathname).toBe('/');
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('textarea')?.value).toBe('A genuinely different conversation');
  expect(readConversationDrafts(scope, 'new:general')[0]?.value).toEqual(previous);
  expect(createConversation).not.toHaveBeenCalled();
});


it('Start empty also keeps an older plain draft when dismissing a suggested thought', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(chat().querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  const scope = { accountId: 'account-1', profileId: VIEWER_ID };
  const { storeConversationDraft, readConversationDrafts } = await import('../src/lib/conversation-drafts');
  const previous = { id: crypto.randomUUID(), writer: crypto.randomUUID(), updatedAt: Date.now(), revision: 0, pending: false, content: 'Previously unfinished' };
  storeConversationDraft(scope, 'new:general', previous);
  await startEmpty();
  expect(chat().querySelector('textarea')?.value).toBe('');
  await writeIn('Something unrelated');
  expect(readConversationDrafts(scope, 'new:general')[0]?.value).toEqual(previous);
  expect(createConversation).not.toHaveBeenCalled();
});
