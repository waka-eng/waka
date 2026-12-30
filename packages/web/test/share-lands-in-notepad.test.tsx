// @vitest-environment jsdom
/**
 * A SHARE FROM OUTSIDE IS OFFERED, NOT TAKEN.
 *
 * `/share` can be opened by any page on the web with words of its choosing,
 * so what it hands the home must never touch the person's notepad — whose
 * draft is kept on this device — without a press. It arrives in the
 * creature's bubble with a short preview: "Add words" puts it in the notepad
 * (after anything already written there), "Not this" drops it, and only Save
 * keeps it — or "Just save it", the same save in one press, offered only
 * while the notepad is empty.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` via
 * `dataMockFrom` / `apiMockFrom` — the seams Home reads through — and
 * `createInspiration`, recorded, so a save on arrival would show, with the
 * save's recovery read (`fetchInspirationSaveRequest`) answering that no such
 * save exists yet, as it does for a fresh one, and
 * `fetchProfiles`, so an agent's wall can be stood on.
 * `lib/auth-context` states the owner. `helpers/canvas-stub` and
 * `helpers/render-home` replace drawing and time.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, underWaka } from './helpers/under-waka';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { SHARED_KEY } from '../src/components/ShareArrival';
import { SHARES_MOST } from '../src/lib/shares-waiting';

const FACTS = vi.hoisted(() => ({ inspirations: [] as Array<{ id: string; text: string; daysAgo: number }> }));
const created = vi.hoisted(() => ({ calls: [] as unknown[] }));
const AGENTS = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => { const real = await original<typeof import('../src/lib/api')>(); return { ...real, ...apiMockFrom(FACTS),
  /* A fresh save is one the server has not seen: its recovery read answers so. */
  fetchInspirationSaveRequest: async () => { throw new real.ApiError({ status: 404, code: 'save_not_found', message: 'no such save' }); },
  createInspiration: async (input: unknown) => { created.calls.push(input); throw new Error('not in this test'); },
  fetchProfiles: async () => AGENTS.rows }; });
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); created.calls = []; AGENTS.rows = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); vi.useRealTimers(); });
async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
function share(text: string, url = '') {
  sessionStorage.setItem(SHARED_KEY, JSON.stringify({ title: '', text, url, via: 'share', at: Date.now() }));
}

/* 2026-12-28: with nothing saved there is nothing of theirs it could connect
   to, so the offer says what is true of a first one. */
const FIRST_OFFER = 'Save it and I’ll look for a thought in it.';
const bubbleText = () => world.container.querySelector('.jar-char-bubble')?.textContent ?? '';
const field = () => world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text');
/* THE PAGE, READ BACK AS ITS ONE TEXT (2026-11-30): the first line is the
   title's field, and a url on a line of its own is drawn as a link card. */
const page = () => [...world.container.querySelectorAll('.waka-compose-page textarea, .waka-compose-page .waka-compose-link-url')]
  .map(node => node instanceof HTMLTextAreaElement ? node.value : node.textContent ?? '').filter(Boolean).join('\n');
async function press(label: string) {
  const button = [...world.container.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent?.trim() === label);
  expect(button, `no control named ${label}`).toBeTruthy();
  await act(async () => { button!.click(); });
  await settle();
}

it('says it will look for something of theirs only when there is something of theirs', async () => {
  const had = FACTS.inspirations;
  FACTS.inspirations = [{ id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 }] as never;
  try {
    share('a line someone sent me', 'https://example.com/post');
    world = await mountWorld(FACTS); await settle();
    expect(bubbleText()).toContain('Save it and I’ll look for something of yours it connects to.');
  } finally { FACTS.inspirations = had; }
});

it('offers the share in the bubble and leaves the notepad alone until asked', async () => {
  share('a line someone sent me', 'https://example.com/post');
  world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain(FIRST_OFFER);
  expect(bubbleText()).toContain('a line someone sent me');
  expect(field(), 'the notepad opened with the share before any press').toBeNull();
  expect(sessionStorage.getItem(SHARED_KEY), 'the share was left to be taken twice').toBeNull();
  expect(created.calls).toEqual([]);
  await press('Add words');
  expect(field()!.value).toBe('a line someone sent me');
  expect(page()).toBe('a line someone sent me\nhttps://example.com/post');
  expect(created.calls, 'the share was saved without a press').toEqual([]);
});

it('keeps the share in one press on Just save it, with the words it came with', async () => {
  share('a line someone sent me', 'https://example.com/post');
  world = await mountWorld(FACTS); await settle();
  expect(created.calls).toEqual([]);
  await press('Just save it');
  expect(created.calls, 'one press asked for exactly one save').toHaveLength(1);
  expect(JSON.stringify(created.calls[0])).toContain('a line someone sent me');
  expect(JSON.stringify(created.calls[0])).toContain('https://example.com/post');
  expect(created.calls[0], 'the door it came through is counted').toMatchObject({ arrivedVia: 'share' });
});

it('names the site a shared page is from, and does not repeat an address already quoted', async () => {
  share('a line someone sent me', 'https://www.example.com/post');
  world = await mountWorld(FACTS); await settle();
  const site = () => world.container.querySelector('.jar-char-bubble .waka-share-site')?.textContent ?? null;
  expect(site(), 'Just save it keeps the page too, so the offer says which').toBe('example.com');
  await press('Not this'); /* it stands until it is answered (2026-12-29) */
  await act(async () => world.unmount());
  share('https://example.com/post');
  world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain('https://example.com/post');
  expect(site(), 'the address said twice').toBeNull();
});

it('offers no one-press save while the notepad holds words of its own', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/?compose=1'] }); await settle();
  const typed = field()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(typed, 'half a thought');
    typed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  world.unmount();
  share('words from someone else');
  world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain(FIRST_OFFER);
  expect(bubbleText(), 'a save that would fold the share into half a thought').not.toContain('Just save it');
  expect(created.calls).toEqual([]);
});

it('drops the share on Not this, and the draft never sees it', async () => {
  share('words from a page I did not choose');
  world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain(FIRST_OFFER);
  await press('Not this');
  expect(bubbleText()).not.toContain('words from a page');
  expect(field()).toBeNull();
  expect(JSON.stringify({ ...localStorage })).not.toContain('words from a page');
});

it('puts the share after what is already in the notepad, not over it', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/?compose=1'] }); await settle();
  const typed = field()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(typed, 'half a thought');
    typed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  world.unmount();
  share('https://example.com/later');
  world = await mountWorld(FACTS); await settle();
  await press('Add words');
  /* The words and the blank line the share put under them are one field
     (no line is a title: founder, 2026-12-27); the link is its card. */
  expect(field()?.value).toBe('half a thought\n');
  expect(world.container.querySelector('.waka-compose-link-url')?.textContent).toBe('https://example.com/later');
});

it('ignores a share left behind long ago', async () => {
  sessionStorage.setItem(SHARED_KEY, JSON.stringify({ title: '', text: 'stale', url: '', via: 'share', at: Date.now() - 60 * 60 * 1000 }));
  world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).not.toContain('stale');
  expect(field()?.value ?? '').not.toContain('stale');
});

it('offers a waiting share on human Home after a retired profile link, without putting it in a draft', async () => {
  share('words for my memory');
  world = await mountWorld(FACTS, { initialEntries: ['/w/agent-noah'] }); await settle();
  expect(bubbleText()).toContain('words for my memory');
  expect(field()?.value ?? '').not.toContain('words for my memory');
  expect([...world.container.querySelectorAll('button')].some(node => node.textContent?.trim() === 'Add words')).toBe(true);
});

/* WHAT WAS SHARED STAYS UNTIL IT IS SAVED OR PUT AWAY (2026-12-29). */
const onDevice = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
const again = async () => { await act(async () => world.unmount()); world = await mountWorld(FACTS); await settle(); };
it('a share not yet answered is offered again after a reload, and never again once it is put away', async () => {
  share('first shared line'); world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain('first shared line');
  await again(); expect(bubbleText()).toContain('first shared line');
  await press('Not this'); expect(onDevice()).not.toContain('first shared line');
  await again(); expect(bubbleText()).not.toContain('first shared line');
});
it('two shares both stand, one after the other, the first first', async () => {
  share('first shared line'); world = await mountWorld(FACTS); await settle();
  await act(async () => world.unmount()); /* the share menu navigates the installed window */
  share('second shared line'); world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain('first shared line'); expect(bubbleText()).not.toContain('second shared line');
  expect(bubbleText(), 'what was shared just now is not lost, and it says so').toContain('There’s more you shared. I’ll ask about it next.');
  await press('Not this');
  expect(bubbleText()).toContain('second shared line'); expect(bubbleText()).not.toContain('There’s more');
  await press('Add words'); expect(field()!.value).toBe('second shared line');
  await again(); expect(bubbleText()).not.toContain('shared line');
});
it('the same thing shared twice is asked once; what is answered in another tab is not asked here', async () => {
  share('one line'); world = await mountWorld(FACTS); await settle();
  await act(async () => world.unmount()); share('one line'); world = await mountWorld(FACTS); await settle();
  const key = Object.keys(localStorage).find((name) => name.endsWith(':sharedIn'))!;
  expect(JSON.parse(localStorage.getItem(key)!)).toHaveLength(1);
  localStorage.removeItem(key);
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key })); }); await settle();
  expect(bubbleText()).not.toContain('one line');
});
it('a page that keeps opening the share address pushes nothing out', async () => {
  sessionStorage.setItem(SHARED_KEY, JSON.stringify(Array.from({ length: SHARES_MOST + 3 }, (_, n) => ({ title: '', text: `line ${n}.`, url: '', via: 'share', at: Date.now() }))));
  world = await mountWorld(FACTS); await settle();
  const rows = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((name) => name.endsWith(':sharedIn'))!)!) as Array<{ text: string }>;
  expect(rows.map((row) => row.text)).toEqual(Array.from({ length: SHARES_MOST }, (_, n) => `line ${n}.`));
  expect(bubbleText()).toContain('line 0.');
});

/* A CHAT WITH SOMEBODY ELSE'S WORDS IS NOT TAKEN (2026-12-29), by the import's own reader. */
const controls = () => underWaka(world.container).map(actName);
const TWO = '한봄 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, 도윤 : 잠이 안 와\n2026년 3월 1일 오후 3:06, 한봄 : 국이 맑더라';
it('a chat with somebody else in it is refused kindly, never offered or put on the device, and the import is one press away', async () => {
  share(TWO); world = await mountWorld(FACTS); await settle();
  expect(bubbleText()).toContain('A chat with someone else’s words in it stays out. Your chat with yourself is fine.');
  expect(controls()).toEqual(['Bring in from other apps', 'Close']);
  expect(onDevice() + document.body.textContent).not.toMatch(/도윤|잠이 안 와/u);
  await press('Bring in from other apps');
  expect(document.querySelector('[data-bring="files"]'), 'the page that says what may come in').not.toBeNull();
  expect(bubbleText()).not.toContain('stays out');
  expect(created.calls).toEqual([]);
});
it('a chat only one person wrote in is shown note by note and asked about first, as the import does', async () => {
  share('한봄 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, 한봄 : 국이 맑더라\n2026년 3월 2일 오후 3:06, 한봄 : 우산을 두고 왔다');
  world = await mountWorld(FACTS); await settle();
  expect(controls()).toEqual(['Save separately', 'Not this']);
  expect(bubbleText(), 'known by the newest thing said, not by a date').toContain('“우산을 두고 왔다”');
  await press('Save separately');
  const sheet = document.querySelector('.waka-bring')!;
  expect(sheet.textContent).toContain('Did you write all of these?');
  expect(sheet.querySelector('[data-bring-save]'), 'no save before they say so').toBeNull();
  expect(created.calls).toEqual([]);
});
it('a note that quotes one line of a chat is offered as any note is', async () => {
  share('엄마가 보낸 말이 계속 생각난다.\n[엄마] [오후 3:05] 밥은 먹었니\n이런 말이 제일 어렵다.');
  world = await mountWorld(FACTS); await settle();
  expect(controls()).toEqual(['Just save it', 'Add words', 'Not this']);
});
