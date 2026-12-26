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
 * WHAT THIS MOCKS, AND WHY (gate G6): for the bar alone, `matchMedia` (jsdom
 * has no screen, and the bar asks it whether this is a phone, as the chat
 * does) and `visualViewport` (jsdom has no keyboard to shorten it);
 * `HomeBar` is rendered with the hands Home gives it. For the mounted page:
 * `lib/data` (the three layers, the seam `helpers/render-home` names),
 * `lib/api`'s save and the reads a mounted world makes on boot,
 * `lib/api/principles` and `lib/api/conversations` (more of those reads),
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
import { IDBFactory } from 'fake-indexeddb';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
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
  listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));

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
    expect(field().getAttribute('aria-label')).toBe('생각 남기기');
    expect(field().placeholder).toBe('남기기');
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
    expect(send()?.getAttribute('aria-label')).toBe('남기기');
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
});
