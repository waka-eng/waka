// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` supply the
 * world's layers (`helpers/render-home`'s fixtures), `lib/auth-context` the
 * session, and `lib/api/conversations` returns committed records the way
 * `chat-first-send.test.tsx` does — a created conversation echoing the first
 * message, a reply still pending. `helpers/render-home` and
 * `helpers/canvas-stub` replace canvas/viewport/clock/randomness, but the
 * real world simulation runs. The real world, the real dock and the real
 * `ConversationPanel` render; React Router history runs. No server, provider
 * or account data is used. Appearance is not claimed. */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, barShape, chatField, homeBarShape, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createConversation, fetchConversation, fetchConversationReply, listConversations, type ApiConversation } from '../src/lib/api/conversations';

/**
 * ═══ A CHAT'S BAR IS ITS DOOR, ITS TOOLS AND ITS CLOSE (2026-10-16) ═══
 *
 * Founder, 2026-10-16: "bar becomes All chats │ dictate · ＋ │ Close. The
 * dictate button and ＋ move OUT of the chat box INTO the bar's middle group
 * (the box keeps the text field and Send)." So the bar lends the panel an
 * empty group (`CHAT_TOOLS_SLOT`) and the panel portals its mic and its ＋
 * into it; the field and Send stay on the page. The 2026-10-15 ruling below
 * still holds for the field — the composer did not come back into the bar.
 *
 * The chat-in-the-bar composer was tried and reverted the same day. Founder:
 * "lets just make the bottom be All chats | close and bring back the chat box
 * that used to be there." So on a chat the bar is exactly All chats │ Close —
 * no field, no mic, no Send in it — and the page writes through its own
 * footer composer again, the one the standalone panel always had. What is
 * held here: the bar's exact shape, that the page has its one field with its
 * invitation, that typing there and pressing the page's Send really sends,
 * and that the bar's two words go where they say.
 */
const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'loaded', text: 'Current inspiration', daysAgo: 1 }], groups: [] }));
const committed = vi.hoisted(() => ({ row: null as ApiConversation | null }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS) }));
vi.mock('../src/lib/api/conversations', async (original) => ({
  ...await original<typeof import('../src/lib/api/conversations')>(),
  createConversation: vi.fn(), fetchConversation: vi.fn(), fetchConversationReply: vi.fn(), listConversations: vi.fn(),
}));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>;
function RouterTools() { location = useLocation(); return null; }
const open = () => new URLSearchParams(location.search).get('open');

beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); committed.row = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  /* One earlier chat, so a chat has somewhere for Past chats to go; a first
     chat has none (see "offers no Past chats on a first chat"). */
  vi.mocked(listConversations).mockImplementation(async (profile) => ({ profileId: profile, conversations: [{ id: 'earlier', profileId: profile, revision: 1, preview: 'An earlier chat', updatedAt: '2026-11-01T00:00:00Z' } as never], generationEnabled: true }));
  vi.mocked(createConversation).mockImplementation(async (profile, id, _signal, _principle, first) => {
    committed.row = { id, profileId: profile, revision: 1, generationEnabled: true, createdAt: '2026-10-15T00:00:00Z', updatedAt: '2026-10-15T00:00:00Z',
      messages: [{ id: first!.id, profileId: profile, conversationId: id, position: 1, role: 'user', content: first!.content, createdAt: '2026-10-15T00:00:00Z' }] };
    return structuredClone(committed.row);
  });
  vi.mocked(fetchConversation).mockImplementation(async () => {
    if (!committed.row) throw new Error('no conversation to read');
    return structuredClone(committed.row);
  });
  vi.mocked(fetchConversationReply).mockImplementation(async (profile, id) => ({ profileId: profile, conversationId: id, revision: 1,
    messageId: committed.row!.messages[0]!.id, requestId: '11111111-1111-4111-8111-111111111111', phase: 'pending', canRetry: false,
    retryAfter: null, runAfter: null, failureCode: null, generationEnabled: true }));
});
afterEach(() => { world?.unmount(); world = undefined; vi.clearAllMocks(); vi.useRealTimers(); });

async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
const row = (name: string) => [...world!.container.querySelectorAll<HTMLButtonElement>('.waka-dock .waka-dock-item, .waka-surface-back, .waka-home-bar button, .chat-list-new')]
  .find((node) => node.textContent?.trim() === name);

/** A new chat, opened the way a person opens one: the bar's Chat on Now. */
async function aNewChat(): Promise<void> {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  /* The round Chat beside the home bar's pill (design E1) opens a new chat. */
  expect(homeBarShape(world.container), 'Now offers no Chat beside the bar').toContain('Chat');
  await pressHomeBar(world.container, 'Chat'); await settle();
  expect(location.pathname, 'Chat on Now did not open a new chat').toBe('/chat/new');
  await chatField(world.container);
}

/** The chat's note bar, in the order a person meets it: tools, the way out, then the act. */
const noteBarShape = () => [...world!.container.querySelectorAll<HTMLElement>('footer.chat-composer [data-note-bar="1"] .waka-note-bar-row button')]
  .map(node => node.getAttribute('aria-label') ?? node.textContent?.trim());
/** A chat's way out (2026-11-30): "Back to now" in its own bar. */
const backToNow = () => world!.container.querySelector<HTMLButtonElement>('footer.chat-composer .chat-bar .chat-back-now');
/** The chats list's way out: "Back to now" in its own bar at the foot. */
const listBackToNow = () => world!.container.querySelector<HTMLButtonElement>('.waka-over--chats .chat-list-bar .chat-back-now');

describe('a chat writes in one input pill, and leaves by "Back" on its row', () => {
  /* Founder, 2026-11-08: "make this bottom for chatting feel EXACTLY like
     [the notepad's note bar]. use the same code so it looks identical" —
     and, 2026-11-30: "improve this chat experience to match the aesthetics
     of saving the inspiration ... I also don't like how the close of the
     chat is on the top left when most actions are usually in the center or
     towards the bottom. Fix that." */
  it('offers no Past chats on a first chat (founder, 2026-11-10)', async () => {
    vi.mocked(listConversations).mockImplementation(async (profile) => ({ profileId: profile, conversations: [], generationEnabled: true }));
    await aNewChat(); await settle();
    expect(world!.container.querySelector('.chat-past'), 'a first chat offers Past chats').toBeNull();
  });

  /* ═══ ONE INPUT PILL ON HOME'S BAR LINE (founder, 2026-11-30: "Horrible and
     unconventional chatting experience") ═══ Back, a quiet word, then the
     pill: the words, then photo and file, then the send arrow. */
  it('gives a chat one input pill on the bar line: Back, then the words, photo and file, and the send arrow, and no dock', async () => {
    await aNewChat();
    const row = world!.container.querySelector('footer.chat-composer > .chat-bar');
    expect(row, 'the chat has no bar row').toBeTruthy();
    expect([...row!.children].map(node => node.className.split(' ')[0]), 'the row is not Back, then the pill').toEqual(['waka-back', 'waka-note-bar']);
    const bar = row!.querySelector('[data-note-bar="1"].chat-pill')!;
    expect(bar.querySelector('.waka-note-bar-field .chat-input-label textarea'), 'the words are not inside the pill').toBeTruthy();
    expect(world!.container.querySelector('.chat-paper'), 'the separate paper came back').toBeNull();
    const parts = [...bar.querySelector('.waka-note-bar-row')!.children].map(node => node.className);
    expect(parts, 'the pill does not end in its tools and then the arrow').toEqual(['waka-note-bar-tools', expect.stringContaining('chat-send')]);
    expect(noteBarShape()).toEqual(['Add photo', 'Add file', 'Send']);
    /* NO CORNER: no header, no X, nothing in the top corners. */
    expect(world!.container.querySelector('.waka-over--talk .waka-surface-head, .waka-over--talk .waka-surface-back'), 'a header came back over the chat').toBeNull();
    expect(world!.container.querySelectorAll('.chat-page textarea'), 'more than one message field').toHaveLength(1);
    expect(world!.container.querySelector('nav.waka-dock'), 'a dock stands under the chat').toBeNull();
    expect(bar!.querySelector('[aria-haspopup="menu"]'), 'a ＋ menu came back').toBeNull();
    expect(world!.container.querySelector('header.jar-chat-top, .jar-chat-see-all'), 'the All chats header came back above the chat').toBeNull();
  });

  it('offers the mic in the note bar where the browser can listen', async () => {
    class StubRecognition { start(): void {} stop(): void {} abort(): void {} }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = StubRecognition;
    try {
      await aNewChat();
      expect(world!.container.querySelector('footer.chat-composer [data-note-bar="1"] button.waka-dock-tool.chat-dictate'), 'the bar has no mic').toBeTruthy();
      /* The save page's order: Photos, Voice, File. */
      expect(noteBarShape()).toEqual(['Add photo', 'Your voice', 'Add file', 'Send']);
    } finally {
      delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    }
  });

  /* FOCUS FOLLOWS THE LISTENING VIEW, ON A PHONE TOO (review, 2026-11-09):
     the mic is gone while listening, so Done holds focus; after, the mic has
     it again (a phone's field does not autofocus, so nothing else will). */
  it('hands focus to Done while listening and back to the mic after, on a phone', async () => {
    class StubRecognition { onend: (() => void) | null = null; start(): void {} stop(): void { this.onend?.(); } abort(): void {} }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = StubRecognition;
    const wide = window.matchMedia;
    const phone = (query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false });
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: phone });
    try {
      await aNewChat();
      const mic = () => world!.container.querySelector<HTMLButtonElement>('button.chat-dictate')!;
      await act(async () => { mic().focus(); mic().click(); }); await settle();
      const done = world!.container.querySelector<HTMLButtonElement>('.waka-listening-done');
      expect(document.activeElement, 'focus fell out of the listening view').toBe(done);
      await act(async () => done!.click()); await settle();
      expect(document.activeElement, 'focus did not come back to the mic').toBe(mic());
    } finally {
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: wide });
      delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    }
  });

  it('sends what is typed when Send is pressed, and Send is the arrow that lights', async () => {
    await aNewChat();
    const field = await chatField(world!.container);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'What has changed in how I think?');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const send = world!.container.querySelector<HTMLButtonElement>('footer.chat-composer button.chat-send');
    /* A send arrow (2026-11-30), named Send, lit once there are words. */
    expect(send?.getAttribute('aria-label'), 'Send is not named Send').toBe('Send');
    expect(send?.querySelector('svg'), 'Send is not an arrow').toBeTruthy();
    expect(send?.hasAttribute('data-ready'), 'the arrow does not light with words in the field').toBe(true);
    expect(send!.classList.contains('waka-note-bar-action'), 'Send is not the bar\'s quiet act').toBe(true);
    expect(send!.disabled, 'Send is dim with words in the field').toBe(false);
    await act(async () => send!.click()); await settle();
    expect(createConversation, 'pressing Send sent nothing').toHaveBeenCalledOnce();
    expect(vi.mocked(createConversation).mock.calls[0]![4]).toMatchObject({ content: 'What has changed in how I think?' });
    expect(world!.container.querySelector('.chat-message[data-role="user"]')?.textContent).toContain('What has changed in how I think?');
    expect(location.pathname, 'the chat did not take its id once it was created').toMatch(/^\/chat\/(?!new$)/);
    expect((await chatField(world!.container)).value, 'the field kept what was sent').toBe('');
  });

  it('closes the chat by Back to now and opens the chats list by Past chats, under the creature', async () => {
    await aNewChat();
    expect(backToNow()?.textContent?.trim(), 'the chat has no Back to now in its bar').toBe('Back');
    await act(async () => backToNow()!.click()); await settle();
    expect(location.pathname, 'Back to now left the chat up').not.toContain('/chat/');
    expect(open(), 'Back to now on a chat went somewhere other than home').toBeNull();
    expect(homeBarShape(world!.container), 'home is not back to the home bar').toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
    expect(world!.container.querySelector('.chat-composer'), 'the chat\'s composer outlived the chat').toBeNull();

    await pressHomeBar(world!.container, 'Chat'); await settle();
    /* 2026-12-26: Past chats is one quiet mark in the chat's corner, named
       for a screen reader, no longer a word under the creature. */
    const past = world!.container.querySelector<HTMLButtonElement>('.chat-main > .chat-past');
    expect(past?.getAttribute('aria-label'), 'a chat offers no Past chats').toBe('Past chats');
    await act(async () => past!.click()); await settle();
    expect(location.pathname, 'Past chats left the chat up').not.toContain('/chat/');
    expect(open(), 'Past chats did not open the chats list').toBe('conversations');
    /* No fade from the chat, and no chat composer on the list (founder,
       2026-11-12: "don't show the chat box when looking at past chat"). Its
       Back to now goes home, however many times the two were swapped. */
    const list = world!.container.querySelector<HTMLElement>('.waka-over[data-jar-surface]')!;
    expect(list.getAttribute('data-motion'), 'Past chats faded in from a chat').toBeNull();
    expect(list.querySelector('textarea, .chat-paper, .chat-composer'), 'a chat composer stands on Past chats').toBeNull();
    /* Its bar is the chat's bar (`ChatBar`): Back to now and New chat, no tools. */
    /* New chat is home's round Chat at the end of the bar's line (founder,
       2026-12-27: "새 대화도 버튼 좀 쓸데없이 큰 듯"): a glyph, named by its label. */
    expect([...list.querySelectorAll<HTMLButtonElement>('.chat-bar button')].map(b => b.getAttribute('aria-label') ?? b.textContent?.trim())).toEqual(['Back', 'New chat']);
    expect(list.querySelector('.waka-surface-back'), 'the list kept a corner X').toBeNull();
    await act(async () => listBackToNow()!.click()); await settle();
    expect(open(), 'Past chats\' Back to now did not go home').toBeNull();
    expect(location.pathname).not.toContain('/chat/');
  });

  /* ESCAPE IS BACK TO NOW, and focus starts in the words on a desk. */
  it('closes the chat by Escape, the same as Back to now, and starts with the words focused on a desk', async () => {
    await aNewChat();
    expect(document.activeElement, 'the words are not focused on a desk').toBe(await chatField(world!.container));
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
    expect(location.pathname, 'Escape left the chat up').not.toContain('/chat/');
    expect(open(), 'Escape went somewhere other than home').toBeNull();
  });

  it('keeps a principle-started draft, and goes home from Past chats', async () => {
    const principleId='11111111-1111-4111-8111-111111111111';
    world=await mountWorld(FACTS,{initialEntries:[`/chat/new?principle=${principleId}`],routerTools:<RouterTools/>});await settle();
    const field=await chatField(world.container);
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field,'Keep this question with its starting point.');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await act(async()=>world!.container.querySelector<HTMLButtonElement>('.chat-past')!.click());await settle();
    expect(open()).toBe('conversations');
    await act(async()=>listBackToNow()!.click());await settle();
    expect(open(),'Past chats\' Back to now did not go home').toBeNull();
    /* The draft is kept: the same principle's chat opens on it again. */
    world.unmount();world=await mountWorld(FACTS,{initialEntries:[`/chat/new?principle=${principleId}`],routerTools:<RouterTools/>});await settle();
    expect((await chatField(world.container)).value).toBe('Keep this question with its starting point.');
  });

  /* THE HOME BAR'S PILL (2026-11-09): "Save an inspiration…" is words alone,
     the picture and the mic are glyphs alone, decorative and hidden, so each
     is named by its whole act (and titled with it, for a pointer). The two outer
     places are their word and no glyph (2026-12-30). */
  /* A BUTTON AGAIN (founder, 2026-12-27: "이거 커지기 보다 그냥 노트 화면
     열던게 나았던거 같음"). For one day the words were a field; the pill's
     words are the door to the notepad, and never an input. */
  it('reads Saves, then "Save" with a hidden picture and mic glyph, then the word Chat', async () => {
    world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
    expect(homeBarShape(world!.container)).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
    const named = (name: string) => [...world!.container.querySelectorAll<HTMLButtonElement>('.waka-home-bar-row button')]
      .find(node => (node.getAttribute('aria-label') || node.textContent?.trim()) === name);
    /* The visible words begin with the name, so speech input by the
       visible words still lands. */
    const thought = named('New inspiration');
    expect(thought, 'no home bar button reads New inspiration').toBeTruthy();
    expect(thought!.textContent!.trim(), 'the pill reads more than its one word').toBe('Save');
    expect(thought!.querySelector('svg'), 'New inspiration carries a glyph').toBeNull();
    expect(world!.container.querySelector('.waka-home-bar-row textarea, .waka-home-bar-row input:not([type="file"])'), 'home\'s bar holds a field').toBeNull();
    for (const name of ['Inspirations', 'Chat']) { expect(named(name)!.textContent, `${name} is not said`).toBe(name); expect(named(name)!.querySelector('svg'), `${name} is drawn as well`).toBeNull(); }
    for (const [name, kind] of [['Save a screenshot', 'photo'], ['Save your voice', 'record']] as const) {
      const button = named(name);
      expect(button, `no home bar button reads ${name}`).toBeTruthy();
      const glyphs = button!.querySelectorAll('svg');
      expect(glyphs.length, `${name} carries no single glyph`).toBe(1);
      const glyph = glyphs[0]!;
      expect(glyph.getAttribute('data-home-action-icon')).toBe(kind);
      expect(glyph.getAttribute('aria-hidden')).toBe('true');
      expect(button!.textContent!.trim(), `${name} shows words beside its glyph`).toBe('');
      expect(button!.getAttribute('title'), `${name} has no tooltip`).toBe(name);
    }
    await pressHomeBar(world!.container, 'Chat'); await settle();
    expect(world!.container.querySelector('.chat-past')?.getAttribute('aria-label')).toBe('Past chats');
  });
});
