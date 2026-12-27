// @vitest-environment jsdom
/**
 * A THOUGHT IS TYPED ON HOME (founder, 2026-12-26: "i feel like we're not
 * simplifying and making it the most frictionless experience possible
 * enough"). The home bar's words were a button that opened a separate
 * notepad; they are a field now. The caret goes in where you are, the arrow
 * that saves is drawn only once there are words, and it is the notepad's own
 * Save: the same call, the same draft (so the words outlive a reload), the
 * same answer from home afterwards.
 *
 * AND IT IS THE ONE BOX FOR SAVE AND CHAT (founder, 2026-12-26: "one box,
 * save by default; a question mark or an open chat sends to chat"). Words
 * are saved; words that end in a question mark start a chat with them as
 * the first message. The ring's glyph says which before the press, the bare
 * glyph beside it turns it over, a chat that did not start leaves the words
 * in the field, and a save is one press from a chat about it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): for the bar alone, `matchMedia` (jsdom
 * has no screen, and the bar asks it whether this is a phone, as the chat
 * does) and `visualViewport` (jsdom has no keyboard to shorten it);
 * `HomeBar` is rendered with the hands Home gives it. For the mounted page:
 * `lib/data` (the three layers, the seam `helpers/render-home` names),
 * `lib/api`'s save and the reads a mounted world makes on boot,
 * `lib/api/principles` and `lib/api/conversations` (more of those reads,
 * and the chat a question starts: a created conversation echoing the first
 * message with its reply pending, as `chat-bar.test.tsx` returns it),
 * `lib/auth-context` (a signed-in owner, so the save has a scope),
 * `indexedDB` (fake-indexeddb, the draft store) and the canvas
 * (`helpers/canvas-stub`) — the world outside the page. The page, the draft
 * store and the save pipeline are the shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, homeBarShape, type MountedWorld } from './helpers/render-home';
import { HomeBar, type HomeBarTyping } from '../src/components/HomeBar';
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
  fetchTheWeather: vi.fn(async () => ({ told: null, antechamber: [], days: [] })),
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
const key = (field: HTMLElement, init: KeyboardEventInit) => act(async () => { field.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });
/** A phone or a desk, by the one question the bar asks (the chat's own). */
const standOn = (phone: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && /max-width:\s*760px/.test(query), media: query,
  addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));

describe('the bar alone', () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
  const doors = { onWrite: vi.fn(), onPhotos: () => undefined, onSay: () => undefined, canSay: true };
  const draw = (type: HomeBarTyping | undefined, locale: 'en-US' | 'ko-KR' = 'en-US') =>
    act(async () => root.render(<HomeBar locale={locale} save={{ ...doors, type }} onChat={() => undefined} pull={{ onOpen: () => undefined }} />));
  const typing = (over: Partial<HomeBarTyping> = {}): HomeBarTyping => ({ text: '', onText: vi.fn(), onSend: vi.fn(), canSend: true, ready: true, ...over });
  const field = () => host.querySelector<HTMLTextAreaElement>('.waka-home-bar-pill textarea')!;
  const send = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-send');

  it('is a real field, named in both languages, showing the pill\'s one word', async () => {
    await draw(typing());
    expect(field().tagName).toBe('TEXTAREA');
    expect(field().getAttribute('aria-label')).toBe('Save an inspiration');
    expect(field().placeholder).toBe('Save');
    expect(host.querySelector('button.waka-home-bar-field'), 'the door to the notepad is still drawn beside the field').toBeNull();
    await draw(typing(), 'ko-KR');
    expect(field().getAttribute('aria-label')).toBe('메모 저장하기');
    expect(field().placeholder).toBe('저장하기');
  });

  it('draws no Save over an empty field, or over spaces alone', async () => {
    await draw(typing());
    expect(send()).toBeNull();
    await draw(typing({ text: '   \n ' }));
    expect(send()).toBeNull();
  });

  it('draws Save once there are words, named in both languages, after the picture and the mic', async () => {
    const type = typing({ text: 'a thought' });
    await draw(type);
    expect(send()?.getAttribute('aria-label')).toBe('Save');
    expect([...host.querySelectorAll('.waka-home-bar-pill button')].map(node => node.getAttribute('aria-label')))
      .toEqual(['Save a screenshot', 'Save your voice', 'Save']);
    await act(async () => send()!.click());
    expect(type.onSend).toHaveBeenCalledTimes(1);
    await draw(typing({ text: '생각' }), 'ko-KR');
    expect(send()?.getAttribute('aria-label')).toBe('저장');
  });

  it('hands each keystroke to the draft', async () => {
    const type = typing();
    await draw(type);
    await write(field(), 'first words');
    expect(type.onText).toHaveBeenCalledWith('first words');
  });

  it('shows Save dim and does nothing on a press while the notepad\'s rule says no', async () => {
    const type = typing({ text: 'a thought', canSend: false });
    await draw(type);
    expect(send()!.disabled).toBe(true);
    await act(async () => send()!.click());
    standOn(false);
    await key(field(), { key: 'Enter' });
    expect(type.onSend).not.toHaveBeenCalled();
  });

  it('on a phone Enter is a new line, and Save is the arrow', async () => {
    standOn(true);
    const type = typing({ text: 'a thought' });
    await draw(type);
    const pressed = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => { field().dispatchEvent(pressed); });
    expect(pressed.defaultPrevented, 'Enter was taken from the field').toBe(false);
    expect(type.onSend).not.toHaveBeenCalled();
    expect(field().getAttribute('enterkeyhint')).toBe('enter');
  });

  it('on a desk Enter saves and Shift+Enter is a line, as in a chat; a word still being composed is not sent', async () => {
    standOn(false);
    const type = typing({ text: 'a thought' });
    await draw(type);
    await key(field(), { key: 'Enter', shiftKey: true });
    await key(field(), { key: 'Enter', isComposing: true });
    await key(field(), { key: 'Enter', keyCode: 229 });
    expect(type.onSend).not.toHaveBeenCalled();
    await key(field(), { key: 'Enter' });
    expect(type.onSend).toHaveBeenCalledTimes(1);
  });

  it('takes the row while the caret is in it or words wait, and hugs its word otherwise', async () => {
    await draw(typing());
    const bar = host.querySelector<HTMLElement>('.waka-home-bar')!;
    expect(bar.hasAttribute('data-writing')).toBe(false);
    await act(async () => field().focus());
    expect(bar.hasAttribute('data-writing')).toBe(true);
    expect(bar.hasAttribute('data-typing')).toBe(true);
    await act(async () => field().blur());
    expect(bar.hasAttribute('data-writing')).toBe(false);
    await draw(typing({ text: 'a draft' }));
    expect(bar.hasAttribute('data-writing')).toBe(true);
    expect(bar.hasAttribute('data-typing'), 'the circles stepped out with no caret in the field').toBe(false);
  });

  it('lets go of the caret when the save lands on a phone, so home answers in full view', async () => {
    standOn(true);
    const type = typing({ text: 'a thought' });
    await draw(type);
    await act(async () => field().focus());
    await act(async () => send()!.click());
    expect(document.activeElement, 'the caret left before the save landed').toBe(field());
    await draw(typing({ text: '' }));
    expect(document.activeElement).not.toBe(field());
  });

  /* iOS keeps the layout as tall as it was and only the visual viewport
     loses the keyboard's height (`keyboard-up.test.ts` holds the rule). */
  it('stands over the keys while its field has the caret, and goes back when the keys go', async () => {
    const listeners = new Map<string, () => void>();
    const viewport = { height: 844, offsetTop: 0, scale: 1, addEventListener: (name: string, heard: () => void) => { listeners.set(name, heard); }, removeEventListener: () => undefined };
    vi.stubGlobal('visualViewport', viewport);
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
    await draw(typing());
    const bar = host.querySelector<HTMLElement>('.waka-home-bar')!;
    expect(bar.dataset.keyboard).toBeUndefined();
    await act(async () => field().focus());
    viewport.height = 508; viewport.offsetTop = 12;
    await act(async () => listeners.get('resize')!());
    expect(bar.dataset.keyboard).toBe('1');
    expect(bar.style.getPropertyValue('--bar-keys'), 'the bar was not told where the keys begin').toBe('520px');
    viewport.height = 844; viewport.offsetTop = 0;
    await act(async () => listeners.get('resize')!());
    expect(bar.dataset.keyboard).toBeUndefined();
    expect(bar.style.getPropertyValue('--bar-keys')).toBe('');
  });

  it('takes a pasted picture to the picture door, and leaves pasted words alone', async () => {
    const onPhotos = vi.fn();
    await act(async () => root.render(<HomeBar locale="en-US" save={{ ...doors, onPhotos, type: typing() }} onChat={() => undefined} />));
    const paste = (files: File[]) => { const event = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(event, 'clipboardData', { value: { files } }); return event; };
    const words = paste([]);
    await act(async () => { field().dispatchEvent(words); });
    expect(words.defaultPrevented).toBe(false);
    const shot = new File(['x'], 'shot.png', { type: 'image/png' });
    await act(async () => { field().dispatchEvent(paste([shot])); });
    expect(onPhotos).toHaveBeenCalledWith([shot]);
  });

  it('says over the bar why a press did not save', async () => {
    await draw(typing({ text: 'a thought', problem: 'Still uploading' }));
    expect(host.querySelector('.waka-home-bar [role="alert"]')?.textContent).toBe('Still uploading');
  });

  /* ═══ ONE BOX (founder, 2026-12-26) ═══ */
  const turn = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-pill [data-turn]');
  /** Draws the bar and puts the caret in its field, as a person typing has it. */
  const drawTyping = async (type: HomeBarTyping, locale: 'en-US' | 'ko-KR' = 'en-US') => { await draw(type, locale); await act(async () => field().focus()); };
  const glyph = (button: Element | null) => button?.querySelector('svg')?.getAttribute('data-home-action-icon');
  const both = (over: Partial<HomeBarTyping> = {}) => typing({ onChat: vi.fn(), canChat: true, ...over });

  it('shows the arrow for a thought and the chat glyph for a question, and sends each where its glyph says', async () => {
    const thought = both({ text: 'a thought' });
    await draw(thought);
    expect(send()!.dataset.to).toBe('save');
    expect(glyph(send())).toBe('send');
    expect(send()!.getAttribute('aria-label')).toBe('Save');
    await act(async () => send()!.click());
    expect(thought.onSend).toHaveBeenCalledTimes(1);
    expect(thought.onChat).not.toHaveBeenCalled();

    const question = both({ text: 'what do I keep coming back to?' });
    await draw(question);
    expect(send()!.dataset.to).toBe('chat');
    expect(glyph(send())).toBe('bubble');
    expect(send()!.getAttribute('aria-label')).toBe('Send to chat');
    await act(async () => send()!.click());
    expect(question.onChat).toHaveBeenCalledTimes(1);
    expect(question.onSend, 'a question was saved as well').not.toHaveBeenCalled();
    await draw(both({ text: '요즘 내가 자꾸 돌아가는 생각이 뭘까?' }), 'ko-KR');
    expect(send()!.getAttribute('aria-label')).toBe('대화로 보내기');
  });

  it('keeps the other of the two beside the ring, and one press turns them over, either way', async () => {
    const thought = both({ text: 'a thought' });
    await drawTyping(thought);
    expect(glyph(turn())).toBe('bubble');
    expect(turn()!.getAttribute('aria-label')).toBe('Chat instead');
    /* Where the mic stands when the caret is elsewhere; the picture keeps its place. */
    expect([...host.querySelectorAll('.waka-home-bar-pill button')].map(node => node.getAttribute('aria-label')))
      .toEqual(['Save a screenshot', 'Chat instead', 'Save']);
    await act(async () => turn()!.click());
    expect(thought.onSend, 'turning it over sent it').not.toHaveBeenCalled();
    expect(thought.onChat, 'turning it over sent it').not.toHaveBeenCalled();
    expect(glyph(send())).toBe('bubble');
    expect(glyph(turn())).toBe('send');
    expect(turn()!.getAttribute('aria-label')).toBe('Save instead');
    await act(async () => send()!.click());
    expect(thought.onChat).toHaveBeenCalledTimes(1);
    expect(thought.onSend).not.toHaveBeenCalled();

    const question = both({ text: 'why does this stay with me?' });
    await drawTyping(both({ text: '' }));
    await drawTyping(question);
    expect(glyph(send()), 'the last choice outlived the words it was made for').toBe('bubble');
    await act(async () => turn()!.click());
    expect(glyph(send())).toBe('send');
    await act(async () => send()!.click());
    expect(question.onSend, 'a question turned to a save was not saved').toHaveBeenCalledTimes(1);
    expect(question.onChat).not.toHaveBeenCalled();
    await drawTyping(both({ text: '왜?' }), 'ko-KR');
    await drawTyping(both({ text: '' }), 'ko-KR');
    await drawTyping(both({ text: '생각' }), 'ko-KR');
    expect(turn()!.getAttribute('aria-label')).toBe('대화로 바꾸기');
    await act(async () => turn()!.click());
    expect(turn()!.getAttribute('aria-label')).toBe('저장으로 바꾸기');
  });

  it('never stands two ringed chat glyphs side by side: the round Chat steps out while the ring holds its glyph', async () => {
    const round = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
    await drawTyping(both({ text: 'a thought' }));
    expect(round().hasAttribute('data-none')).toBe(false);
    expect(round().disabled).toBe(false);
    await drawTyping(both({ text: 'a question?' }));
    expect(round().hasAttribute('data-none')).toBe(true);
    expect(round().disabled, 'an unseen Chat could still be pressed').toBe(true);
    expect(round().getAttribute('aria-hidden')).toBe('true');
    await act(async () => turn()!.click());
    expect(round().hasAttribute('data-none'), 'the round Chat stayed away after the words were turned to a save').toBe(false);
  });

  /* NOTHING SAVED, NOTHING TO CHAT ABOUT (founder, 2026-12-26: "Every single
     text and design component must earn its place"). Home hands the bar no
     `onChat` then: the circle gives up its place, as Saves does at none, and
     the pill stands alone on the centre line. The ONE BOX rule is untouched:
     a question typed in the pill still goes to a chat. */
  it('draws no round Chat where there is nothing to chat about, and a typed question still goes to a chat', async () => {
    const round = () => host.querySelector<HTMLButtonElement>('.waka-home-bar-chat')!;
    const question = both({ text: 'What do I want?' });
    await act(async () => root.render(<HomeBar locale="en-US" save={{ ...doors, type: question }} />));
    expect(round().hasAttribute('data-nothing')).toBe(true);
    expect(round().disabled, 'an unseen Chat could still be pressed').toBe(true);
    expect(round().getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.waka-home-bar-saves')!.hasAttribute('data-none')).toBe(true);
    await act(async () => field().focus());
    expect(send()!.dataset.to).toBe('chat');
    await act(async () => send()!.click());
    expect(question.onChat).toHaveBeenCalledTimes(1);
    expect(question.onSend).not.toHaveBeenCalled();
    /* with something saved it is back, in its place */
    await draw(both({ text: '' }));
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
    await act(async () => root.render(<HomeBar locale="en-US" save={{ ...doors, type: both({ text: '' }) }} onChat={() => undefined} />));
    expect(round().hasAttribute('data-nothing')).toBe(false);
    expect(saves().hasAttribute('data-none')).toBe(true);
    expect(saves().hasAttribute('data-held')).toBe(true);
    expect(saves().disabled).toBe(true);
    expect(saves().getAttribute('aria-hidden')).toBe('true');
    /* neither: nothing held */
    await act(async () => root.render(<HomeBar locale="en-US" save={{ ...doors, type: both({ text: '' }) }} />));
    expect(saves().hasAttribute('data-held')).toBe(false);
    /* with saves: unchanged, both drawn and pressable */
    await act(async () => root.render(<HomeBar locale="en-US" save={{ ...doors, type: both({ text: '' }) }} onChat={() => undefined} pull={{ onOpen: () => undefined }} />));
    expect(saves().hasAttribute('data-none')).toBe(false);
    expect(saves().hasAttribute('data-held')).toBe(false);
    expect(saves().disabled).toBe(false);
    expect(round().disabled).toBe(false);
    const { readFileSync } = await import('node:fs'); const { dirname, resolve } = await import('node:path'); const { fileURLToPath } = await import('node:url');
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.waka-home-bar-saves\[data-none\]\[data-held\] \{ display: flex; visibility: hidden; \}/);
  });

  it('holds the choice while the words change, and forgets it when the field is empty', async () => {
    await drawTyping(both({ text: 'is this a save?' }));
    await act(async () => turn()!.click());
    await drawTyping(both({ text: 'is this a save? yes?' }));
    expect(send()!.dataset.to).toBe('save');
    await drawTyping(both({ text: '' }));
    await drawTyping(both({ text: 'and this?' }));
    expect(send()!.dataset.to).toBe('chat');
  });

  it('sends by Enter on a desk where the glyph says', async () => {
    standOn(false);
    const question = both({ text: 'what now?' });
    await draw(question);
    await key(field(), { key: 'Enter' });
    expect(question.onChat).toHaveBeenCalledTimes(1);
    expect(question.onSend).not.toHaveBeenCalled();
  });

  it('shows the chat glyph dim and starts nothing while a chat cannot be started', async () => {
    const question = both({ text: 'what now?', canChat: false });
    await draw(question);
    expect(send()!.disabled).toBe(true);
    await act(async () => send()!.click());
    expect(question.onChat).not.toHaveBeenCalled();
    expect(question.onSend, 'a question that could not be asked was saved').not.toHaveBeenCalled();
  });

  it('only saves, with the mic in its place, where no chat can be started from the bar', async () => {
    const type = typing({ text: 'is this me?' });
    await draw(type);
    expect(turn()).toBeNull();
    expect(glyph(send())).toBe('send');
    await act(async () => send()!.click());
    expect(type.onSend).toHaveBeenCalledTimes(1);
  });

  it('draws no second glyph over an empty field: the picture and the mic, as at rest', async () => {
    await drawTyping(both());
    expect(turn()).toBeNull();
    expect([...host.querySelectorAll('.waka-home-bar-pill button')].map(node => node.getAttribute('aria-label'))).toEqual(['Save a screenshot', 'Save your voice']);
  });

  /* Founder, 2026-11-09: Your voice from home starts a fresh note whatever
     draft waits (`the-microphone-in-the-note.test.tsx`), so the mic is only
     away while the caret is in the field. */
  it('gives the mic its place back when the caret leaves, with the ring still showing where the waiting words go', async () => {
    await drawTyping(both({ text: 'what now?' }));
    expect(turn()).not.toBeNull();
    await act(async () => field().blur());
    expect(turn()).toBeNull();
    expect([...host.querySelectorAll('.waka-home-bar-pill button')].map(node => node.getAttribute('aria-label'))).toEqual(['Save a screenshot', 'Save your voice', 'Send to chat']);
    expect(glyph(send())).toBe('bubble');
  });

  it('keeps the words a door to the notepad where they cannot be typed in place', async () => {
    await draw(undefined);
    expect(host.querySelector('.waka-home-bar-pill textarea')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('button.waka-home-bar-field')!.click());
    expect(doors.onWrite).toHaveBeenCalledTimes(1);
  });
});

describe('on home', () => {
  let world: MountedWorld | undefined;
  let address = '';
  function Address() { address = useLocation().search; return null; }
  beforeEach(() => { vi.mocked(createInspiration).mockClear(); vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
  afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
  async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
  const field = () => world!.container.querySelector<HTMLTextAreaElement>('.waka-home-bar-pill textarea')!;
  const send = () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-send');
  const bubble = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-of, .jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');

  it('saves what was typed in the bar by the notepad\'s own call, clears the field, and never opens the notepad', async () => {
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    expect(send(), 'Save is drawn over an empty field').toBeNull();
    await write(field(), 'Glued the chair myself.\nIt held.'); await settle();
    expect(world.container.querySelector('.jar-inspiration-composer'), 'typing opened the notepad').toBeNull();
    expect(address).not.toContain('compose=1');
    expect(homeBarShape(world.container)).toEqual(['Inspirations', 'Save an inspiration', 'Save a screenshot', 'Save your voice', 'Save', 'Chat']);
    await act(async () => send()!.click()); await settle();
    /* The same request the notepad's Save makes for words alone. */
    expect(createInspiration).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createInspiration).mock.calls[0]![0]).toEqual({ text: 'Glued the chair myself.\nIt held.', kind: 'note', source: 'app' });
    expect(vi.mocked(createInspiration).mock.calls[0]![1]).toMatchObject({ profile: 'profile-viewer', requestId: expect.any(String) });
    expect(field().value, 'the words stayed in the field after the save landed').toBe('');
    expect(send(), 'Save stayed over the emptied field').toBeNull();
    expect(world.container.querySelector('.jar-inspiration-composer'), 'saving opened the notepad').toBeNull();
    expect(address).not.toContain('compose=1');
    /* Home answers as it does after the notepad's save. */
    expect(bubble()).toContain('Saved');
  });

  it('keeps a thought typed in the bar across a reload, as the notepad keeps its draft', async () => {
    world = await mountWorld(FACTS); await settle();
    await write(field(), 'half a thought'); await settle(100, 12);
    world.unmount();
    world = await mountWorld(FACTS); await settle();
    expect(field().value).toBe('half a thought');
    expect(send(), 'the draft came back without its Save').not.toBeNull();
    expect(createInspiration).not.toHaveBeenCalled();
  });

  it('leaves the words in the field when the save does not land, to be sent again', async () => {
    const { ApiError } = await import('../src/lib/api/http');
    vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 503, message: 'unavailable' }));
    world = await mountWorld(FACTS); await settle();
    await write(field(), 'still mine'); await settle();
    await act(async () => send()!.click()); await settle();
    expect(createInspiration).toHaveBeenCalledTimes(1);
    expect(field().value).toBe('still mine');
    /* The notepad's own notice, with its Retry, is what home already draws. */
    const retry = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-source-status button')].find(node => node.textContent === 'Try again');
    expect(retry, 'no way to send it again').toBeTruthy();
    await act(async () => retry!.click()); await settle();
    expect(createInspiration).toHaveBeenCalledTimes(2);
    expect(field().value).toBe('');
  });

  /* ═══ ONE BOX (founder, 2026-12-26) ═══ */
  const chatPage = () => world!.container.querySelector('.waka-over--talk');
  const said = () => [...world!.container.querySelectorAll('.waka-over--talk .chat-message[data-role="user"] .chat-bubble')].map(node => node.textContent?.trim());

  it('starts a chat with a typed question as the first message, saves nothing, and empties the field', async () => {
    vi.mocked(createConversation).mockClear();
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    /* with a save, the round Chat is there (it is absent only with nothing saved, 2026-12-26) */
    expect(world.container.querySelector('.waka-home-bar-chat')!.hasAttribute('data-nothing')).toBe(false);
    await write(field(), 'What do I keep coming back to?'); await settle();
    expect(send()!.dataset.to).toBe('chat');
    await act(async () => send()!.click()); await settle();
    expect(createInspiration, 'the question was saved').not.toHaveBeenCalled();
    expect(createConversation).toHaveBeenCalledTimes(1);
    const call = vi.mocked(createConversation).mock.calls[0]!;
    expect(call[0]).toBe('profile-viewer');
    expect(call[4]).toMatchObject({ content: 'What do I keep coming back to?', requestReply: true });
    expect(chatPage(), 'no chat opened').not.toBeNull();
    expect(said()).toEqual(['What do I keep coming back to?']);
    /* Back home the field is empty: the words went to the chat, once. */
    world.unmount();
    world = await mountWorld(FACTS); await settle();
    expect(field().value).toBe('');
  });

  it('leaves a question in the field when the chat does not start, says so over the bar, and starts it on the next press', async () => {
    vi.mocked(createConversation).mockClear();
    vi.mocked(createConversation).mockRejectedValueOnce(new Error('unreachable'));
    world = await mountWorld(FACTS); await settle();
    await write(field(), 'Is this me?'); await settle();
    await act(async () => send()!.click()); await settle();
    expect(chatPage(), 'a chat opened that was never made').toBeNull();
    expect(field().value).toBe('Is this me?');
    expect(world.container.querySelector('.waka-home-bar [role="alert"]')?.textContent).toBe('Couldn’t start a chat. Your words are still here.');
    expect(createInspiration).not.toHaveBeenCalled();
    await act(async () => send()!.click()); await settle();
    expect(createConversation).toHaveBeenCalledTimes(2);
    expect(said()).toEqual(['Is this me?']);
  });

  it('saves a question the person turned to a save, and offers a chat about it in one press from where it landed', async () => {
    vi.mocked(createConversation).mockClear();
    world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
    await write(field(), 'What would this look like if it were easy?'); await settle();
    await act(async () => field().focus());
    await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-pill [data-turn]')!.click());
    expect(send()!.dataset.to).toBe('save');
    await act(async () => send()!.click()); await settle();
    expect(createInspiration).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createInspiration).mock.calls[0]![0]).toMatchObject({ text: 'What would this look like if it were easy?' });
    expect(createConversation).not.toHaveBeenCalled();
    /* ONE PRESS FROM THE SAVE TO A CHAT ABOUT IT: the bubble that said
       "Saved" carries it; the save stays, and is what the chat is about. */
    const talk = [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-act')].find(node => node.textContent?.trim() === 'Chat about this');
    expect(talk, 'the saved line offers no chat about it').toBeTruthy();
    await act(async () => talk!.click()); await settle();
    expect(chatPage(), 'no chat opened about the save').not.toBeNull();
    expect(vi.mocked(prepareConversationOpening).mock.calls.at(-1)![1], 'the chat is not about the save')
      .toMatchObject({ text: 'What would this look like if it were easy?', source: { kind: 'inspiration', id: 'new-save' } });
    /* How the chat draws the save on top is `conversation-panel.test.tsx`'s. */
    expect(createInspiration, 'opening the chat saved it again').toHaveBeenCalledTimes(1);
  });
});
