// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` supply the
 * world's layers (`helpers/render-home`'s fixtures), `lib/auth-context` the
 * session, and `lib/api/conversations` one committed conversation.
 * `helpers/render-home` and `helpers/canvas-stub` replace canvas, viewport and
 * clock; `navigator.clipboard` supplies the imported sample after Paste. The
 * real world, its pages and sheets render, React Router history runs, and
 * the rest reads `src` as text.
 *
 * THE NAVIGATION SYSTEM, LOCKED (2026-11-09). Founder: "still inconsistencies
 * like some parts just use < but some are < back and like certain headers and
 * things appear in certain places vs disappear in certain". The audit found
 * 52 such places; this suite is what keeps them from coming back:
 *
 *   - every page and sheet draws the ONE shared header: one left "<" named
 *     Back or Close, no word beside it, at most one right-hand item;
 *   - Escape on every page does exactly what its "<" does;
 *   - the corners (Me / My agent, i, settings) stand on home only, and the
 *     home bar on home only. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createConversation, fetchConversation, listConversations, type ApiConversation } from '../src/lib/api/conversations';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'A thought I kept', daysAgo: 1 }] }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS) }));
vi.mock('../src/lib/api/conversations', async (original) => ({
  ...await original<typeof import('../src/lib/api/conversations')>(), fetchConversation: vi.fn(), listConversations: vi.fn(), createConversation: vi.fn(),
}));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../src');
const CHAT = '22222222-2222-4222-8222-222222222222';
let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>;
let go: ReturnType<typeof useNavigate>;
function RouterTools() { location = useLocation(); go = useNavigate(); return null; }
const where = () => {
  const query = new URLSearchParams(location.search);
  query.delete('t');
  return `${location.pathname}?${[...query].sort().map(([key, value]) => `${key}=${value}`).join('&')}`;
};
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const row: ApiConversation = { id: CHAT, profileId: VIEWER_ID, revision: 1, generationEnabled: true, createdAt: '2026-10-15T00:00:00Z', updatedAt: '2026-10-15T00:00:00Z',
    messages: [{ id: '33333333-3333-4333-8333-333333333333', profileId: VIEWER_ID, conversationId: CHAT, position: 1, role: 'user', content: 'An earlier chat', createdAt: '2026-10-15T00:00:00Z' }] };
  vi.mocked(listConversations).mockImplementation(async (profile) => ({ profileId: profile, generationEnabled: true,
    conversations: [{ id: CHAT, profileId: profile, revision: 1, updatedAt: '2026-10-15T00:00:00Z', preview: 'An earlier chat' }] } as Awaited<ReturnType<typeof listConversations>>));
  vi.mocked(fetchConversation).mockImplementation(async (_profile, id) => structuredClone(id === CHAT ? row : { ...row, id }));
  vi.mocked(createConversation).mockImplementation(async (profile, id) => ({ ...structuredClone(row), id, profileId: profile }));
});
afterEach(() => { world?.unmount(); world = undefined; vi.clearAllMocks(); vi.useRealTimers(); });
async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}

const c = () => world!.container;
/** Headers on screen: not inside something hidden or inert. */
const headers = () => [...c().querySelectorAll<HTMLElement>('.waka-surface-head')]
  .filter(node => !node.closest('[hidden], [aria-hidden="true"], [inert]'));
/* A chat and the chats list have no header since 2026-11-30: their way out
   is "Back to now" in the bar at their foot. A saved note's is "Back" in its
   bar, as on the writing page (founder, 2026-11-30). */
const barBack = () => c().querySelector<HTMLButtonElement>('.chat-back-now, .waka-note-row > .waka-compose-back');
const topBack = () => headers().at(-1)?.querySelector<HTMLButtonElement>('.waka-surface-back') ?? barBack();
async function openSavedNote() {
  world = await mountWorld(FACTS, { initialEntries: ['/?open=saves'], routerTools: <RouterTools /> }); await settle();
  await act(async () => c().querySelector<HTMLButtonElement>('.waka-list-row')!.click()); await settle();
}
async function openChatFromPastChats() {
  world = await mountWorld(FACTS, { initialEntries: ['/?open=conversations'], routerTools: <RouterTools /> }); await settle();
  const row = [...c().querySelectorAll<HTMLButtonElement>('.waka-list-row')].find(b => b.textContent?.includes('An earlier chat'))!;
  await act(async () => row.click()); await settle();
}
async function openPastChatsFromAChat() {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  await pressHomeBar(c(), 'Chat'); await settle();
  await act(async () => c().querySelector<HTMLButtonElement>('.chat-past')!.click()); await settle();
}
async function openAt(address: string) {
  world = await mountWorld(FACTS, { initialEntries: [address], routerTools: <RouterTools /> }); await settle();
}

/* EVERY PAGE AND SHEET. The table that asked each for the one header is
   empty since 2026-11-30: the days card, a chat, the chats list, the writing
   page and a saved note each leave by a word at their foot, held in their
   own describes below. Principles' way home is the shared "<" on its own
   strip (founder, 2026-11-26); it is tested in home-navigation. */
describe('every page and sheet draws the one header', () => {
  it('home has no header, and is the one place the corners and the home bar stand', async () => {
    await openAt('/');
    expect(headers(), 'a header stands on home').toHaveLength(0);
    expect(c().querySelector('.waka-corners'), 'the corners left home').not.toBeNull();
    expect(c().querySelector('.waka-home-bar'), 'the home bar left home').not.toBeNull();
  });

  it('keeps Past chats under a chat\'s creature, and no word top right on the notepad or the list', async () => {
    await openAt('/chat/new');
    /* 2026-12-26: one quiet mark in the chat's corner, named for a screen
       reader; no longer a word under the creature (replaces 2026-11-30). */
    expect(c().querySelector('.chat-main > .chat-past')?.getAttribute('aria-label')).toBe('Past chats');
    world!.unmount();
    await openAt('/?open=saves');
    /* 2026-12-28, the second look: the saves draw the one header now, for
       its "<" on the bar's line (the grabber is gone). What this held still
       holds: no title of its own over the month, and no word top right. */
    expect(headers(), 'the days card draws the one header').toHaveLength(1);
    expect(headers()[0]!.querySelector('.waka-surface-title:not(.sr-only)'), 'a title stands over the month').toBeNull();
    expect(headers()[0]!.querySelector('.waka-surface-right')?.textContent, 'a top right word').toBe('');
  });
});

/* NO CORNERS ON A CHAT OR THE CHATS LIST (founder, 2026-11-30: "most
   actions are usually in the center or towards the bottom"): no header, and
   one way out, "Back to now", in the floating bar at the foot. */
const CHAT_SURFACES: Array<[string, () => Promise<void>, RegExp | null]> = [
  ['Past chats', () => openAt('/?open=conversations'), /^Past chats$/],
  ['a new chat', () => openAt('/chat/new'), null],
  ['a chat from Past chats', openChatFromPastChats, null],
  ['Past chats from a chat', openPastChatsFromAChat, /^Past chats$/],
];
describe('a chat and the chats list leave by Back to now at their foot', () => {
  it.each(CHAT_SURFACES)('%s', async (what, open, title) => {
    await open();
    expect(headers(), `${what}: a header came back`).toHaveLength(0);
    expect(c().querySelector('.waka-surface-back'), `${what}: a corner X came back`).toBeNull();
    const ways = c().querySelectorAll<HTMLButtonElement>('.chat-back-now');
    expect(ways, `${what}: not exactly one Back to now`).toHaveLength(1);
    expect(ways[0]!.textContent, `${what}: the way out does not say Back`).toBe('Back');
    expect(c().querySelector('.waka-page-back, .waka-stream-home, .waka-page-aside, .waka-sheet-back'), `${what}: an old way back came back`).toBeNull();
    expect(c().querySelector('.waka-corners'), `${what}: the corners stand over a surface that is not home`).toBeNull();
    /* Home's bar steps back under the page (founder, 2026-11-30: one bar line),
       its contents faded and out of reach; never a second live bar. */
    expect(c().querySelector('.waka-home-bar:not(.waka-home-bar--away), .waka-home-bar:not([inert])'), `${what}: the home bar stands live on a page`).toBeNull();
    if (title) expect(c().querySelector('.chat-list-title')?.textContent, `${what}: the title`).toMatch(title);
  });
});

/* ═══ THE WRITING PAGE: NOTHING IN THE CORNERS, LATER IN THE BAR (founder,
   2026-11-30) ═══ It has no shared header; its one way out is "Later", just
   before Save, and Escape goes exactly where Later goes. */
describe('the writing page', () => {
  it('has no header, and leaves by Later in its bar, as Escape does', async () => {
    await openAt('/?compose=1');
    expect(c().querySelector('.jar-inspiration-composer .waka-surface-head'), 'a header stands over the writing page').toBeNull();
    const later = c().querySelector<HTMLButtonElement>('.jar-inspiration-composer .waka-compose-row > .waka-compose-back');
    expect(later?.textContent, 'Later is not in the bar').toBe('Back');
    expect(later!.parentElement!.firstElementChild, 'Back is not first on the bar\'s row').toBe(later);
    expect(later!.parentElement!.querySelector('.waka-note-bar .waka-dock-save'), 'Save is not in the pill beside Back').not.toBeNull();
    await act(async () => later!.click()); await settle();
    const byLater = where();
    world!.unmount(); world = undefined;
    await openAt('/?compose=1');
    const field = c().querySelector<HTMLElement>('.jar-inspiration-composer textarea')!;
    await act(async () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))); await settle();
    expect(where(), 'Escape went somewhere Later does not').toBe(byLater);
  });
});

/* ═══ A SAVED NOTE IS THE WRITING PAGE (founder, 2026-11-30: a saved
   inspiration "should match" the save page) ═══ No header: when it is
   stands quiet above the words, and Back, the ⋯ and Save are in its bar,
   in that order. Escape lands where Back does, held below. */
describe('a saved note', () => {
  it('has no header, says when it is above the words, and leaves by Back in its bar', async () => {
    await openSavedNote();
    expect(headers(), 'a header stands over a saved note').toHaveLength(0);
    expect(c().querySelector('.waka-note-day')?.textContent, 'when it is').toMatch(/^[A-Z][a-z]{2} \d+, \d+:\d\d [AP]M$/);
    const back = c().querySelector<HTMLButtonElement>('.waka-note-row > .waka-compose-back');
    expect(back?.textContent, 'Back is not in the bar').toBe('Back');
    /* the row (2026-12-06): Back first on the bar's line, then the pill
       with the tools (the ⋯ last among them) and Save at its end */
    expect(back!.parentElement!.firstElementChild, 'Back is not first on the bar\'s row').toBe(back);
    /* Save joins it with the first change (2026-12-28). */
    expect(back!.parentElement!.querySelector('.waka-note-bar--saved .waka-dock-save'), 'a dim Save on a save opened to read').toBeNull();
    expect(c().querySelector('.waka-note-bar--saved .waka-note-bar-tools .jar-note-actions-trigger'), 'the ⋯ is not among the tools').not.toBeNull();
    expect(c().querySelector('.waka-page-back, .waka-stream-home, .waka-page-aside, .waka-sheet-back'), 'an old way back came back').toBeNull();
    expect(c().querySelector('.waka-corners'), 'the corners stand over a saved note').toBeNull();
    expect(c().querySelector('.waka-home-bar'), 'the home bar stands on a saved note').toBeNull();
  });
});

/* ESCAPE IS THE "<": the same surface opened twice, left once by each, must
   land in the same place. */
describe('Escape goes exactly where the "<" goes', () => {
  const CASES: Array<[string, () => Promise<void>]> = [
    ['a saved note (to its list)', openSavedNote],
    ['a chat opened from Past chats (home)', openChatFromPastChats],
    ['Past chats opened from a chat (home)', openPastChatsFromAChat],
  ];
  it.each(CASES)('%s', async (what, open) => {
    await open();
    await act(async () => topBack()!.click()); await settle();
    const byGlyph = where();
    const sheetByGlyph = Boolean(c().querySelector('.waka-stream'));
    world!.unmount(); world = undefined;
    await open();
    const top: HTMLElement = headers().at(-1) ?? barBack()!;
    const target = document.activeElement && top.closest('[data-jar-surface]')?.contains(document.activeElement)
      ? document.activeElement : top.closest('[data-jar-surface]') ?? top;
    await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))); await settle();
    expect(where(), `${what}: Escape went somewhere the "<" does not`).toBe(byGlyph);
    expect(Boolean(c().querySelector('.waka-stream')), `${what}: Escape and the "<" disagree about the sheet`).toBe(sheetByGlyph);
  });
});

/* THE DAYS CARD (founder, 2026-11-30: "not a bottom-up drawer but a modal",
   and no X in a corner). No header: its way out is "Back" at its foot (one
   word for leaving, founder 2026-11-30), and Escape and the dimmed home go
   exactly where that word goes. */
describe('the days card leaves by "Back", and Escape and the dim agree', () => {
  const ways: Array<[string, () => Promise<void>]> = [
    ['Escape', async () => {
      const card = c().querySelector<HTMLElement>('.waka-days-card')!;
      const target = card.contains(document.activeElement) ? document.activeElement! : card;
      await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
    }],
    ['the dimmed home', async () => { await act(async () => c().querySelector<HTMLButtonElement>('.waka-days-scrim')!.click()); }],
  ];
  it.each(ways)('%s lands where "Back" does', async (_what, leave) => {
    await openAt('/?open=saves');
    /* 2026-12-28: one header, for the "<" (it was none, and a grabber). */
    expect(headers(), 'the days card draws the one header').toHaveLength(1);
    expect(c().querySelector('.waka-days-card')?.getAttribute('role')).toBe('dialog');
    const now = c().querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!;
    expect(now.textContent).toBe('Back');
    await act(async () => now.click()); await settle();
    const byWord = where();
    expect(c().querySelector('.waka-days-card'), '"Back" did not close the card').toBeNull();
    world!.unmount(); world = undefined;
    await openAt('/?open=saves');
    await leave(); await settle();
    expect(c().querySelector('.waka-days-card')).toBeNull();
    expect(where()).toBe(byWord);
  });
});

/* WHAT WILL COME IN (`BringNotes`, 2026-12-29) covers Settings and hangs from
   the body. No header: its way out is the shared Back in its foot bar. */
describe('what will come in leaves by Back at its foot, and Escape agrees', () => {
  const PASTED = '- Walk home the long way\n- Ask why the river sounds louder at night\n- Write the first line badly';
  const page = () => document.querySelector<HTMLElement>('.waka-bring');
  const field = () => document.querySelector<HTMLTextAreaElement>('.waka-account textarea');
  const press = async (selector: string) => { await act(async () => document.querySelector<HTMLButtonElement>(selector)!.click()); await settle(); };
  async function openBring() {
    await openAt('/');
    await press('button[aria-label="Settings"]'); await press('[data-settings-target="bring"]');
    // The clipboard is read only on the user's Paste press, which opens the same review.
    const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:async()=>PASTED}});
    try { await press('[data-bring="paste"]'); }
    finally { if(clipboard)Object.defineProperty(navigator,'clipboard',clipboard);else Reflect.deleteProperty(navigator,'clipboard'); }
    expect(page(), 'the page did not open').not.toBeNull();
  }
  it('Escape lands where the shared Back does, with the words still there', async () => {
    await openBring();
    expect(page()!.querySelector('.waka-surface-head'), 'a header stands over it').toBeNull();
    const ways = page()!.querySelectorAll<HTMLButtonElement>('.waka-bring-foot > .chat-back-now');
    expect(ways, 'not exactly one Back in its foot bar').toHaveLength(1);
    expect(ways[0]!.textContent).toBe('Back');
    await act(async () => ways[0]!.click()); await settle();
    expect(page(), 'Back did not close it').toBeNull();
    const byBack = [where(), field()?.value];
    expect(byBack[1], 'Back lost the words, or the page under it').toBe(PASTED);
    world!.unmount(); world = undefined;
    await openBring();
    const target = page()!.contains(document.activeElement) ? document.activeElement! : page()!;
    await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))); await settle();
    expect(page(), 'Escape did not close it').toBeNull();
    expect([where(), field()?.value], 'Escape went somewhere Back does not').toEqual(byBack);
  });
});

/* THE PLACES THAT NEVER RENDERED IN A BROWSER-LESS WORLD, held in the source. */
describe('the source keeps one system', () => {
  function files(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) files(path, out);
      else if (/\.(tsx?|css)$/.test(name)) out.push(path);
    }
    return out;
  }
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

  it('has no second way back left anywhere', () => {
    const offenders = files(SRC).filter(path => /<PageBack\b|<SheetBack\b|waka-page-back|waka-sheet-back|waka-stream-home|waka-page-aside|belowCorners|glyphOnly/
      .test(code(readFileSync(path, 'utf8'))));
    expect(offenders.map(path => path.slice(SRC.length + 1))).toEqual([]);
  });

  it('gives every surface the shared header (the orb panel on the ground excepted)', () => {
    const missing = files(SRC).filter(path => path.endsWith('.tsx')).flatMap(path => {
      const text = code(readFileSync(path, 'utf8'));
      const surfaces = (text.match(/<DialogSurface\b/g) ?? []).length;
      if (!surfaces) return [];
      /* A chats list's way out is "Back to now" in its foot bar (`ChatBar`,
         2026-11-30), which stands in for the header it no longer has.
         `SettingsFrame` always draws the shared header (Trash, 2026-12-28). */
      const heads = (text.match(/<SurfaceHeader\b|<NotePage\b|<ChatBar\b|<SettingsFrame\b/g) ?? []).length;
      /* Home's third surface is `jar-panel`, the orb panel on the ground:
         furniture with its own step carets, released by Escape (audit S14).
         And the chat's surface: its "Back to now" is in `ConversationPanel`'s
         own bar, which the surface renders (2026-11-30). */
      const exempt = path.endsWith('pages/Home.tsx') ? 2
        /* The writing page has no header (founder, 2026-11-30: "make
           [Later] part of the action bar at the bottom"); its way out is
           Later in its bar, held below. */
        : path.endsWith('components/InspirationComposer.tsx') ? 1
        /* Principles' way home is the star at its left edge, mirroring
           home's star at the right (founder, 2026-11-19). */
        : path.endsWith('components/PrinciplesOverlay.tsx') ? 1
        /* What will come in: its way out is the shared Back in its foot
           bar, like `ChatBar`'s (2026-12-29), held below. */
        : path.endsWith('components/BringNotes.tsx') ? 1
        /* Home as a picture: a header would be in the picture, so its way
           back stands in the bar's own place (2026-12-29), held below. */
        : path.endsWith('components/HomePicture.tsx') ? 1 : 0;
      return heads >= surfaces - exempt ? [] : [path.slice(SRC.length + 1)];
    });
    expect(missing).toEqual([]);
  });

  it('gives home as a picture its way back in the bar, where home\'s own bar stood', () => {
    const picture = code(readFileSync(join(SRC, 'components/HomePicture.tsx'), 'utf8'));
    expect(picture).toMatch(/waka-home-bar-back" aria-label=\{say\("worldBack"\)\} onClick=\{back\}/);
    /* REPLACES `onClose` alone: from the picture with their words, back is the plain one first (2026-12-29). */
    expect(picture).toMatch(/const back = \(\) => \{ if \(dressing\) \{[^}]*\} else onClose\(\); \}/);
  });

  it('reads the corners off one boolean, and that boolean means home', () => {
    const home = code(readFileSync(join(SRC, 'pages/Home.tsx'), 'utf8'));
    expect(home).toMatch(/const homeChromeShown = atNowView && !reviewing && !panelOpen/);
    expect(home.match(/hidden=\{!homeChromeShown\}/g), 'a corner cluster has its own hide list again').toHaveLength(2);
  });

  it('never fills a control in a bar, focused or not', () => {
    const css = code(readFileSync(join(SRC, 'styles/claims.css'), 'utf8'));
    const ring = /\.waka-home-bar button:focus-visible, \.waka-note-bar button:focus-visible[^{]*\{([^}]*)\}/.exec(css);
    expect(ring, 'the bars lost their thin focus ring').not.toBeNull();
    expect(ring![1]).toMatch(/background:\s*none/);
    expect(ring![1]).toMatch(/box-shadow:\s*0 0 0 1px/);
  });
});
