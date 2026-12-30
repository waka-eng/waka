// @vitest-environment jsdom
/**
 * "SAVE" OPENS THE NOTEPAD, AND THE BAR IS NEVER A FIELD (founder,
 * 2026-12-27, on the pill that grew into a field under their press: "이거
 * 커지기 보다 그냥 노트 화면 열던게 나았던거 같음", rather than this
 * growing, it was better when it just opened the note screen).
 *
 * This file held the 2026-12-26 rulings "a thought is typed in the bar" and
 * "one box for save and chat" (a trailing question mark sent the words to a
 * chat). Both are WITHDRAWN; the ruling they replaced stands again ("i want
 * save to open up a notepad", #463; "make this bar shorter so it doesn't
 * feel like a text [field] like chat", 2026-11-10; "NOT AUTO-DETECTED from
 * a trailing ?"). What is held here now:
 *   - the pill's words are a button in both languages; a press opens the
 *     notepad with the caret in it, and the bar never holds a field;
 *   - a question typed in the notepad is SAVED, and never starts a chat;
 *   - after the notepad's Save the person is back on home, and home answers
 *     ("Saved", with "Chat about this" one press away);
 *   - the round Chat rules of 2026-12-26, which were not about typing:
 *     not drawn with nothing saved and no chat, and the pill on the centre
 *     line in every state.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): for the bar alone nothing but the
 * hands Home gives `HomeBar`. For the mounted page: `lib/data` (the three
 * layers, the seam `helpers/render-home` names), `lib/api`'s save and the
 * reads a mounted world makes on boot, `lib/api/principles` and
 * `lib/api/conversations` (more of those reads, and the chat "Chat about
 * this" opens), `lib/auth-context` (a signed-in owner, so the save has a
 * scope), `indexedDB` (fake-indexeddb, the draft store) and the canvas
 * (`helpers/canvas-stub`) — the world outside the page. The page, the
 * notepad, the draft store and the save pipeline are the shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, homeBarShape, openWritingPage, type MountedWorld } from './helpers/render-home';
import { HomeBar } from '../src/components/HomeBar';
import { createInspiration } from '../src/lib/api';
import { createConversation, prepareConversationOpening } from '../src/lib/api/conversations';
import { IDBFactory } from 'fake-indexeddb';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
const TALK = vi.hoisted(() => ({ row: null as unknown }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app',
    visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  fetchPrinciples: vi.fn(async () => []),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })),
  fetchCloseSaves: vi.fn(async () => []),
  fetchUnsaidReaction: vi.fn(async () => null),
  markReactionSaid: vi.fn(async () => {}),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'typing-owner', email: 'typing@example.test' },
    profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: true })),
  createConversation: vi.fn(async (profileId: string, id: string, _signal?: AbortSignal, _principle?: string, first?: { id: string; content: string }) => {
    TALK.row = { id, profileId, revision: 1, generationEnabled: true, createdAt: '2026-12-26T00:00:00Z', updatedAt: '2026-12-26T00:00:00Z',
      messages: [{ id: first!.id, profileId, conversationId: id, position: 1, role: 'user', content: first!.content, createdAt: '2026-12-26T00:00:00Z' }] };
    return structuredClone(TALK.row);
  }),
  /* The chat asks the server to bind what it opens on; it is given the save back. */
  prepareConversationOpening: vi.fn(async (_profile: string, input: { text?: string; source?: { kind: string; id: string } }) => ({ available: true, provenance: 'application', sources: [],
    binding: { version: 1, locale: 'en-US', kind: 'source', source: { ...input.source, hash: 'synthetic-proof' }, why: false, supports: [], hash: '1'.repeat(64) } })),
  fetchConversation: vi.fn(async () => { if (!TALK.row) throw new Error('no conversation to read'); return structuredClone(TALK.row); }),
  fetchConversationReply: vi.fn(async (profileId: string, conversationId: string) => ({ profileId, conversationId, revision: 1,
    messageId: (TALK.row as { messages: Array<{ id: string }> }).messages[0]!.id, requestId: '11111111-1111-4111-8111-111111111111', phase: 'pending', canRetry: false,
    retryAfter: null, runAfter: null, failureCode: null, generationEnabled: true })) }));

beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });

const write = async (field: HTMLTextAreaElement, words: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});

describe('the bar alone', () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
  const doors = { onWrite: vi.fn(), onPhotos: () => undefined, onSay: () => undefined, canSay: true };
  const draw = (locale: 'en-US' | 'ko-KR' = 'en-US') =>
    act(async () => root.render(<HomeBar locale={locale} save={doors} onChat={() => undefined} pull={{ onOpen: () => undefined }} />));
  const door = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-pill button.waka-home-bar-field')!;
  const noField = () => host.querySelector('.waka-home-bar textarea, .waka-home-bar input:not([type="file"]), .waka-home-bar [contenteditable]');

  it('draws the words as a button, named in both languages, and never as a field', async () => {
    await draw();
    expect(door().tagName).toBe('BUTTON');
    expect(door().getAttribute('aria-label')).toBe('New inspiration');
    expect(door().textContent!.trim()).toBe('Save');
    expect(noField(), 'the bar holds a field').toBeNull();
    expect([...host.querySelectorAll('.waka-home-bar-pill button')].map(node => node.getAttribute('aria-label')))
      .toEqual(['New inspiration', 'Save a screenshot', 'Save your voice']);
    await draw('ko-KR');
    expect(door().getAttribute('aria-label')).toBe('영감 저장');
    expect(door().textContent!.trim()).toBe('영감 저장');
    expect(noField(), 'the Korean bar holds a field').toBeNull();
  });

  it('asks for the notepad on a press, and stays the size it was: no field, no Save arrow, no mark that it is being written in', async () => {
    doors.onWrite.mockClear();
    await draw();
    await act(async () => door().focus());
    expect(noField(), 'focus turned the words into a field').toBeNull();
    expect(doors.onWrite, 'focus alone opened the notepad').not.toHaveBeenCalled();
    await act(async () => door().click());
    expect(doors.onWrite).toHaveBeenCalledTimes(1);
    expect(noField(), 'the press turned the words into a field').toBeNull();
    const bar = host.querySelector<HTMLElement>('.waka-home-bar')!;
    expect(bar.hasAttribute('data-writing') || bar.hasAttribute('data-typing') || bar.hasAttribute('data-keyboard'), 'the bar is marked as written in').toBe(false);
    expect(host.querySelector('.waka-home-bar-send, [data-turn], [data-to]'), 'the bar draws a send of its own').toBeNull();
  });

  /* The sheet has no rule left that could grow the pill or make it a field. */
  it('has no style for a pill that is typed in', async () => {
    const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/\.waka-home-bar-type|\.waka-home-bar-send|\.waka-home-bar\[data-(writing|typing|keyboard)\]/);
  });

  /* NOTHING SAVED, NOTHING TO CHAT ABOUT (founder, 2026-12-26: "Every single
     text and design component must earn its place"). Home hands the bar no
     `onChat` then: the circle gives up its place, as Saves does at none, and
     the pill stands alone on the centre line. Since 2026-12-27 nothing typed
     starts a chat either: a brand-new person saves first. */
  it('draws no round Chat where there is nothing to chat about', async () => {
    const round = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
    await act(async () => root.render(<HomeBar locale="en-US" save={doors} />));
    expect(round().hasAttribute('data-nothing')).toBe(true);
    expect(round().disabled, 'an unseen Chat could still be pressed').toBe(true);
    expect(round().getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.waka-home-bar-saves')!.hasAttribute('data-none')).toBe(true);
    /* with something saved it is back, in its place */
    await draw();
    expect(round().hasAttribute('data-nothing')).toBe(false);
    expect(round().disabled).toBe(false);
    /* gone from the row on every size, so the pill is centred alone and the first save moves nothing */
    const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.waka-home-bar-chat\[data-nothing\] \{ display: none; \}/);
  });

  /* ONE RULE FOR EVERY STATE: THE PILL IS ON THE CENTRE LINE (2026-12-26).
     Nothing saved and no chat: both circles give up their place. Nothing
     saved and a chat that stands: Chat is drawn, so Saves holds its place
     unseen. With saves: both drawn, as before. */
  it('holds the Saves place unseen while Chat is drawn alone, so the pill never leaves the centre line', async () => {
    const saves = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!;
    const round = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
    await act(async () => root.render(<HomeBar locale="en-US" save={doors} onChat={() => undefined} />));
    expect(round().hasAttribute('data-nothing')).toBe(false);
    expect(saves().hasAttribute('data-none')).toBe(true);
    expect(saves().hasAttribute('data-held')).toBe(true);
    expect(saves().disabled).toBe(true);
    expect(saves().getAttribute('aria-hidden')).toBe('true');
    /* neither: nothing held */
    await act(async () => root.render(<HomeBar locale="en-US" save={doors} />));
    expect(saves().hasAttribute('data-held')).toBe(false);
    /* with saves: unchanged, both drawn and pressable */
    await draw();
    expect(saves().hasAttribute('data-none')).toBe(false);
    expect(saves().hasAttribute('data-held')).toBe(false);
    expect(saves().disabled).toBe(false);
    expect(round().disabled).toBe(false);
    const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.waka-home-bar-saves\[data-none\]\[data-held\] \{ display: flex; visibility: hidden; \}/);
  });
});

describe('on home', () => {
  let world: MountedWorld | undefined;
  let address = '';
  function Address() { address = useLocation().search; return null; }
  beforeEach(() => { vi.mocked(createInspiration).mockClear(); vi.mocked(createConversation).mockClear(); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
  afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
  async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
  const notepad = () => world!.container.querySelector('.jar-inspiration-composer');
  const page = () => world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  const barField = () => world!.container.querySelector('.waka-home-bar textarea, .waka-home-bar input:not([type="file"])');
  const saveInNote = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-inspiration-composer button')].find(node => node.textContent?.trim() === 'Save')!;
  const bubble = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-of, .jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');
  const chatPage = () => world!.container.querySelector('.waka-over--talk');

  it('opens the notepad on a press of "Save", with the caret in it, and home\'s bar never becomes a field', async () => {
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    expect(homeBarShape(world.container)).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
    expect(barField(), 'home\'s bar holds a field at rest').toBeNull();
    expect(notepad(), 'the notepad is up before any press').toBeNull();
    await openWritingPage(world.container); await settle();
    expect(notepad(), 'the press did not open the notepad').not.toBeNull();
    expect(address).toContain('compose=1');
    expect(document.activeElement, 'the caret is not in the notepad').toBe(page());
    expect(barField(), 'the press made home\'s bar a field').toBeNull();
    expect(world.container.querySelector('.waka-home-bar')!.hasAttribute('data-writing'), 'the bar grew').toBe(false);
  });

  it('saves from the notepad, lands back on home, and home answers the save', async () => {
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    await openWritingPage(world.container); await settle();
    await write(page(), 'Glued the chair myself.\nIt held.'); await settle();
    await act(async () => saveInNote().click()); await settle();
    expect(createInspiration).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createInspiration).mock.calls[0]![0]).toEqual({ text: 'Glued the chair myself.\nIt held.', kind: 'note', source: 'app' });
    expect(vi.mocked(createInspiration).mock.calls[0]![1]).toMatchObject({ profile: 'profile-viewer', requestId: expect.any(String) });
    expect(notepad(), 'the notepad stayed up after the save').toBeNull();
    expect(address).not.toContain('compose=1');
    /* one of a person's first three: it is said to be in, in `SaidBack`'s words */
    expect(bubble()).toContain('I’ll put it in here.');
    expect(barField(), 'the save left a field in home\'s bar').toBeNull();
  });

  /* An empty quote lit Save, and saved a ">" (2026-12-29). */
  it('takes an empty quote and a link not yet written for nothing, alone and at the end of words', async () => {
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    await openWritingPage(world.container); await settle();
    await write(page(), 'It held.\nhttps://'); await settle();
    expect(saveInNote().disabled).toBe(false);
    await act(async () => saveInNote().click()); await settle();
    expect(vi.mocked(createInspiration).mock.calls[0]![0]).toMatchObject({ text: 'It held.' });
    expect(notepad(), 'the page stayed up, holding what was not saved').toBeNull();
    await openWritingPage(world.container); await settle();
    for (const started of ['> ', 'https://', '\n> \nhttps://']) {
      await write(page(), started); await settle();
      expect(saveInNote().disabled, `Save is lit over ${JSON.stringify(started)}`).toBe(true);
      await write(page(), ''); await settle();
    }
  });

  /* "ONE BOX" IS WITHDRAWN (2026-12-27): nothing typed is read for a
     question mark, in either width. A question written in the notepad is a
     save like any other; the chat about it is one press from where it lands. */
  it('saves a question typed in the notepad and starts no chat; "Saved" stands alone (founder, 2026-12-28)', async () => {
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    await openWritingPage(world.container); await settle();
    await write(page(), 'What would this look like if it were easy？'); await settle();
    await act(async () => saveInNote().click()); await settle();
    expect(createInspiration).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createInspiration).mock.calls[0]![0]).toMatchObject({ text: 'What would this look like if it were easy？' });
    expect(createConversation, 'a question mark started a chat').not.toHaveBeenCalled();
    expect(chatPage(), 'a question mark opened a chat').toBeNull();
    expect(world.container.querySelector('.jar-char-bubble-act[data-invites="chat"]'), 'a chat was offered under a bare "Saved"').toBeNull();
  });

  it('keeps a draft in the notepad across a reload, and shows none of it in home\'s bar', async () => {
    world = await mountWorld(FACTS); await settle();
    await openWritingPage(world.container); await settle();
    await write(page(), 'half a thought'); await settle(100, 12);
    world.unmount();
    world = await mountWorld(FACTS); await settle();
    expect(barField(), 'the draft came back as a field in the bar').toBeNull();
    expect(world.container.querySelector('.waka-home-bar')!.textContent, 'the draft is printed in the bar').not.toContain('half a thought');
    await openWritingPage(world.container); await settle();
    expect(page().value).toBe('half a thought');
    expect(createInspiration).not.toHaveBeenCalled();
  });
});
