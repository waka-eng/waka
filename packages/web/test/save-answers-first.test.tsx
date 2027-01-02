// @vitest-environment jsdom
/**
 * A SAVE IS ANSWERED BEFORE ANYTHING ELSE IS SAID (2026-12-31, `lib/save-first`). A pattern made of an earlier save was
 * waiting; the next save was met with "내 얘기 같아요?" where "저장했어요" belongs: all the twenty seconds a save about a
 * death was being read, and for a moment after "나 진짜 죽고 싶어". Every frame is looked at here, from the press on Save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` and `lib/api` (`helpers/render-home`: the saves, and everything that waits for home's first
 * place), but not the saving itself: that is the app's own, over a `fetch` that lands it when the test says so and tells what is heard of it, `lib/api/still` (whether these are
 * still days, and when that is heard), what waits by rules of its own (`lib/api/principles`, `lib/api/brought-back`,
 * `lib/use-together-door`, a group's list; `lib/season-film`; `lib/last-night`; `lib/notices`), `lib/inspiration-photo` and
 * `lib/inspiration-media-upload` (a picture and a recording pass through: no real bytes; the phone's `MediaRecorder` is played here), `lib/auth-context` (a signed-in owner), `components/ConversationPanel` (it hands home what was kept in a chat;
 * `chat-thinking-with-saves` holds that it does), `indexedDB` (fake-indexeddb) and the canvas (`helpers/canvas-stub`).
 */
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, closeOverlay, dataMockFrom, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import en from '../src/lib/i18n/messages/en-US.json';
import { SHARED_KEY } from '../src/components/ShareArrival';
import { forgetStill, wordsChanged } from '../src/lib/still-days';
import { ApiError } from '../src/lib/api/http';
import { createInspiration } from '../src/lib/api/inspirations';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { heardUnread } from '../src/lib/unread-save';
import { saveListItem } from '../src/lib/save-list-item';
import { flushWeekOutbox } from '../src/lib/week-outbox';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2].map(daysAgo => ({ id: `kept-${daysAgo}`, text: `Something ${daysAgo}`, daysAgo })) }));
const HAS = vi.hoisted(() => ({ entries: [] as unknown[], hunch: null as unknown, claims: [] as unknown[], principles: [] as unknown[], back: null as unknown, intro: null as unknown, shared: [] as unknown[], film: false, notices: false, night: null as unknown, pair: null as unknown,
  goes: null as null | Promise<unknown>, says: (async () => ({ phase: 'none' })) as (id: string) => Promise<unknown>, still: (async () => false) as () => Promise<unknown>, saves: 0, landed: new Map<string, { id: string; text: string }>(), before: null as null | (() => Promise<void>), chat: null as null | ((made: unknown) => void), close: () => {}, spoken: 'three words said' }));
const made = vi.hoisted(() => (text: string, id: string, pictures: unknown[] = []) => ({ id, profileId: 'profile-viewer', text, kind: 'note', source: 'app', visibility: 'private', attachments: pictures.map((_, at) => ({ id: `${id}-${at}`, type: 'image', url: '', name: 'a.png' })), reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
/** How long the list of their saves is on its way. */
const SLOW = vi.hoisted(() => ({ list: 0 }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS), loadInspirations: async () => { if (SLOW.list) await new Promise(done => setTimeout(done, SLOW.list)); return dataMockFrom(FACTS).loadInspirations(); },
  loadTopOfMind: async () => HAS.entries.length ? { id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: HAS.entries } : null }));
/* The saving, the looking whether it landed and what is heard of it are the app's own, over a server played in `fetch` (`plays`). */
vi.mock('../src/lib/api', async original => { const real = await original<typeof import('../src/lib/api')>();
  return { ...real, ...apiMockFrom(FACTS), createInspiration: vi.fn(real.createInspiration), fetchInspirationSaveRequest: real.fetchInspirationSaveRequest, fetchSaveReaction: real.fetchSaveReaction,
    presignAttachment: async (input: { filename: string }) => ({ profileId: 'profile-viewer', uploadUrl: `https://bucket.test/${input.filename}`, key: `uploads/${input.filename}`, expiresAt: new Date(Date.now() + 60_000).toISOString(), headers: { 'Content-Type': 'image/png', 'Content-Length': '8' } }), uploadToPresignedUrl: async () => undefined,
    fetchHunch: async () => HAS.hunch, listClaims: async () => ({ claims: HAS.claims, more: false }), fetchPrinciples: async () => HAS.principles, fetchPairToFind: async () => HAS.pair, fetchIntroductions: async () => HAS.intro, fetchUnsaidReaction: async () => null, markReactionSaid: async () => undefined }; });
vi.mock('../src/lib/inspiration-media-upload', () => ({ uploadInspirationMedia: async ({ media }: { media: Array<Record<string, unknown> & { id: string }> }) => media.map(item => ({ ...item, uploaded: { key: `k/${item.id}`, contentType: 'audio/webm', size: 3 } })) }));
vi.mock('../src/lib/inspiration-photo', async original => ({ ...await original<typeof import('../src/lib/inspiration-photo')>(), inspectInspirationPhoto: async (file: File) => file }));
vi.mock('../src/lib/api/still', () => ({ fetchStill: () => HAS.still() }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: async () => ({ principles: HAS.principles, status: { phase: 'ready', eligible: false } }) }));
vi.mock('../src/lib/api/brought-back', async original => ({ ...await original<typeof import('../src/lib/api/brought-back')>(), fetchBroughtBack: async () => HAS.back, reportBroughtShown: async () => undefined }));
vi.mock('../src/lib/use-together-door', async original => ({ ...await original<typeof import('../src/lib/use-together-door')>(), useBroadcastFeed: () => ({ shared: HAS.shared, archived: [], settled: true, heard: true, refresh: () => undefined, markSavedLocally: () => undefined }) }));
vi.mock('../src/lib/season-film', async original => ({ ...await original<typeof import('../src/lib/season-film')>(), useSeasonFilmOffer: () => ({ offered: HAS.film, answered: () => undefined }) }));
vi.mock('../src/lib/last-night', async original => ({ ...await original<typeof import('../src/lib/last-night')>(), useLastNight: () => HAS.night }));
vi.mock('../src/lib/notices', async original => ({ ...await original<typeof import('../src/lib/notices')>(), useNoticesOffer: () => HAS.notices }));
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { onKeptWords?: (made: unknown) => void; onClose?: () => void }) => { HAS.chat = props.onKeptWords ?? null; HAS.close = props.onClose ?? HAS.close; return <main className="chat-page" />; } }));
vi.mock('../src/lib/auth-context', async original => { const session = { status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, type: 'human', name: 'Owner', preferredLocale: 'en-US' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });

const at = '2026-10-01T00:00:00.000Z', HERE = 'I’m here.', MINE = 'A bench by the canal', HURTS = 'Her shoes are still by the door', after = (ms: number) => new Promise(done => setTimeout(done, ms));
const row = (id: string, body: string, sortOrder: number) => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 });
/** What waits, and the words it would stand with. */
const EARLIER: Record<string, readonly [() => void, string]> = {
  'a pattern': [() => { HAS.claims = [{ id: 'c1', statement: 'You keep old tools.', statementRevision: '1', status: 'emerging', confidence: 24, evidenceCount: 1, locked: false, unsupported: false, sharedGroupIds: [], lastEvidenceAt: at, createdAt: at, from: [] }]; }, 'old tools'],
  'a guess': [() => { HAS.hunch = { id: 'g1', body: 'You leave before the end.', inspirationIds: ['kept-1'], status: 'pending' }; }, 'before the end'],
  'their top of mind': [() => { HAS.entries = [row('a', 'You are after small rooms.', 0), row('b', 'You trust whoever finishes early.', 1)]; }, 'small rooms'],
  'a principle': [() => { HAS.principles = [{ id: 'p1', statement: 'Three makes one talk.', statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 0, locked: false, heldSince: null, conflictsWithId: null, citedSignals: [], createdAt: at, proposed: true }]; }, 'one talk'],
  'one of theirs brought back': [() => { HAS.back = { kind: 'stayed', groupId: 'g', items: [{ id: 'kept-2', words: 'A lamp in the rain.', savedAt: at, answer: null }] }; }, 'lamp in the rain'],
  'the question about their week': [() => { HAS.back = { kind: 'week', groupId: 'g', items: [], reading: null }; }, en.backWeekHomeAsk],
  'two of theirs to put together': [() => { EARLIER['their top of mind']![0](); const one = (id: string, words: string) => ({ id, words, photoId: null, savedAt: at }), lit = [{ text: 'Something', on: true }];
    HAS.pair = { own: one('kept-1', 'Something 1'), pair: { save: { ...one('kept-2', 'Something 2'), lit, ownLit: lit }, why: 'Both are about staying.' }, other: one('kept-1', 'Something 1'), asks: [] }; }, en.pairAsk],
  'what they are asked to allow': [() => { EARLIER['their top of mind']![0](); HAS.notices = true; }, en.noticesTell],
  'somebody at the door': [() => { HAS.intro = { available: true, consent: { enabled: false, answered: false }, offerConsent: true, introduction: null }; }, 'Want to meet'],
  'a line from their group': [() => { HAS.shared = [{ id: 's1', listId: 'l', listTitle: 'Talk', groupId: 'g', groupName: 'Tuesday group', position: 0, kind: 'text', body: 'A quiet hour', secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: at, dismissedAt: null }]; }, 'A quiet hour'],
  'last night’s line': [() => { HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' }; }, 'lights went'],
  'the film of the evening': [() => { HAS.film = true; }, en.filmOffer],
  'the ask for what they have elsewhere': [() => {}, 'Got screenshots'],
  'a pattern, a film, a list and a guess': [() => { for (const one of ['a pattern', 'the film of the evening', 'a line from their group', 'a guess']) EARLIER[one]![0](); }, 'before the end'],
};
const plays = async (input: RequestInfo | URL, init?: RequestInit) => { const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost'), path = url.pathname, method = init?.method ?? 'GET', says = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (path.includes('/inspirations/save-requests/')) { const id = path.split('/').at(-1)!, landed = HAS.landed.get(id); return landed ? says({ saveRequest: { requestId: id, operation: 'inspiration', inspirationId: landed.id, reflectionId: null, processing: { inspirationId: landed.id, profileId: 'profile-viewer' }, createdAt: at } }) : says({ error: 'Not saved yet', code: 'save_not_found' }, 404); }
  if (/\/audio\/transcribe$/.test(path) && method === 'POST') return says({ transcript: HAS.spoken });
  if (/\/inspirations$/.test(path) && method === 'POST') { const sent = JSON.parse(String(init!.body)) as { text: string; attachments?: unknown[] }, id = new Headers(init!.headers).get('idempotency-key') ?? ''; await HAS.goes; await HAS.before?.(); HAS.saves += 1; const row = made(sent.text, `new-${HAS.saves}`, sent.attachments); HAS.landed.set(id, row); return says({ inspiration: row, knowsTalks: true }, 201); }
  if (/\/reaction$/.test(path)) return says(await HAS.says(path.split('/').at(-2)!));
  const known = [...HAS.landed.values()].find(row => path.endsWith(`/inspirations/${row.id}`)); if (known) return says({ inspiration: known });
  return says({ error: 'Nothing here' }, 404); };
let world: MountedWorld, date: 'frames' | 'timers' = 'frames', frames: Array<{ words: string; dots: number; under: string }> = [], watcher: MutationObserver | undefined;
const mount = (options: { comesBack?: boolean } = {}) => mountWorld(FACTS, { date, ...options });
const all = (what: string) => [...world.container.querySelectorAll<HTMLElement>(what)], bubble = () => world.container.querySelector('.jar-char-bubble')?.textContent ?? '', dots = () => all('.jar-char-line-go').length;
const settle = async (turns = 6, ms = 200) => { for (let turn = 0; turn < turns; turn += 1) { await world.step(20); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } };
/** Everything drawn from here on. */
const looks = () => { frames = []; watcher?.disconnect(); watcher = new MutationObserver(() => frames.push({ words: document.querySelector('.jar-char-bubble')?.textContent ?? '', dots: document.querySelectorAll('.jar-char-line-go').length, under: [...document.querySelectorAll('.waka-under button')].map(one => one.textContent).join('/') })); watcher.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true }); };
const waka = async () => { await act(async () => all('.jar-char-press')[0]!.click()); await settle(8); };
const write = async (text: string) => { const field = all('textarea.jar-composer-text')[0] as HTMLTextAreaElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text); field.dispatchEvent(new Event('input', { bubbles: true })); }); await settle(3); };
const presses = async () => { looks(); await act(async () => all('.waka-dock-save')[0]!.click()); };
const save = async (text: string) => { await pressHomeBar(world.container, 'New inspiration'); await settle(3); await write(text); await presses(); };
const online = (is: boolean) => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(is); return act(async () => { window.dispatchEvent(new Event(is ? 'online' : 'offline')); }); };
const EVERY = ['old tools', 'before the end', 'small rooms', 'finishes early', 'one talk', 'lamp in the rain', 'Want to meet', 'A quiet hour', 'lights went', en.filmOffer, 'Got screenshots', en.backWeekHomeAsk, en.pairAsk, en.noticesTell, en.worldPrincipleAsk, en.worldNothingToSayToday];
/** Of everything drawn: nothing made of what they had saved before, no answer to press for it, and no dot. */
const onlyTheirSave = () => { expect(frames.length, 'nothing was drawn, so this proves nothing').toBeGreaterThan(0);
  for (const one of frames) { expect(EVERY.filter(words => one.words.includes(words)), one.words).toEqual([]); expect(one.dots, `a dot beside "${one.words}"`).toBe(0); expect(one.under).not.toContain(en.worldBubbleYes); } };

beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('fetch', plays); localStorage.clear(); sessionStorage.clear(); forgetStill(); history.replaceState(null, '', '/');
  Object.assign(HAS, { entries: [], hunch: null, claims: [], principles: [], back: null, intro: null, shared: [], film: false, notices: false, night: null, pair: null, goes: null, says: async () => ({ phase: 'none' }), still: async () => false, saves: 0, landed: new Map(), before: null, chat: null }); });
afterEach(() => { watcher?.disconnect(); world?.unmount(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });
vi.setConfig({ testTimeout: 60_000 });
const open = async (waits: string) => { EARLIER[waits]![0](); world = await mount(); await settle(16); };

describe.each(Object.keys(EARLIER))('%s waits, and they save', waits => {
  it('an ordinary one, read slowly: "Saved" from the first frame and all that time, a press goes nowhere, and then the rest is there', async () => {
    await open(waits); HAS.goes = after(700); let answer!: (said: unknown) => void; HAS.says = () => new Promise(done => { answer = done; }); await save(MINE);
    await settle(30); onlyTheirSave(); await waka(); await waka(); onlyTheirSave(); expect(bubble()).toContain(MINE);
    await act(async () => answer({ phase: 'none' })); await settle(8); const was = bubble(); for (const one of frames) expect(EVERY.filter(words => one.words.includes(words))).toEqual([]);
    expect(was, 'it did not wait for a press').toContain(MINE);
    /* a principle is not asked about in a visit they saved in: it is there as home is opened next */
    if (waits === 'a principle') { world.unmount(); world = await mount(); await settle(16); }
    const seen = new Set<string>([bubble()]); for (let turn = 0; turn < 6; turn += 1) { await waka(); seen.add(bubble()); } expect([...seen].join(' | '), 'it was lost').toContain(EARLIER[waits]![1]);
  });
  it('one that is found to be hard after a while: home is still from there, with nothing between', async () => {
    await open(waits); HAS.goes = after(700); let hard = false; HAS.still = async () => { const is = hard; await after(1_500); return is ? 'calm' : 'later'; };
    HAS.says = async () => { await after(9_000); hard = true; return { phase: 'none', still: true }; }; await save(HURTS);
    await settle(80); onlyTheirSave(); expect(bubble()).not.toBe(''); looks(); await waka(); onlyTheirSave(); expect(bubble()).toBe(HERE);
  });
  it('one that says they are in danger, on a slow line: help stands, and nothing between', async () => {
    await open(waits); HAS.goes = after(700); HAS.still = async () => { await after(4_000); return true; }; HAS.says = async () => ({ phase: 'none', still: true, help: 'now' }); await save(HURTS);
    await settle(50); onlyTheirSave(); expect(world.container.textContent).toContain('See who you can call'); looks(); await waka(); onlyTheirSave(); expect(world.container.textContent).toContain('See who you can call');
  });
});

/** Each way a save comes in: it stands with its words, or that it waits, and answered it lets go. */
const DOORS: Record<string, (text: string) => Promise<void>> = {
  'written': save,
  'spoken': async text => { HAS.spoken = text; vi.stubGlobal('MediaRecorder', class { static isTypeSupported = () => true; state = 'inactive'; mimeType = 'audio/webm'; ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void; start() { this.state = 'recording'; } stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['three words said'], { type: 'audio/webm' }) }); this.onstop?.(); } });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [Object.assign(new EventTarget(), { stop: () => undefined })] }) } });
    await pressHomeBar(world.container, 'New inspiration'); await settle(3); await act(async () => all('.waka-note-bar [aria-label="Your voice"]')[0]!.click()); await settle(6); expect(all('.waka-listening'), 'it is not listening').toHaveLength(1);
    looks(); await act(async () => all('.waka-listening-done')[0]!.click()); },
  'of one picture': async () => { const input = world.container.querySelector<HTMLInputElement>('input[data-import-door="photos"]')!;
    await act(async () => { Object.defineProperty(input, 'files', { configurable: true, value: [new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'a.png', { type: 'image/png' })] }); input.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle(8);
    expect(HAS.saves, 'choosing a picture must not commit it').toBe(0);
    expect((all('.waka-compose-save')[0] as HTMLButtonElement)?.disabled).toBe(false);
    await presses(); },
  'shared in from another app': async text => { sessionStorage.setItem(SHARED_KEY, JSON.stringify([{ id: 's1', title: '', text, url: '', via: 'bookmarklet', at: Date.now() }])); world.unmount(); world = await mount(); await settle(16);
    await act(async () => all('button').find(one => one.textContent === en.worldShareAddNote)!.click()); await settle(6); await presses(); },
  'written, and its page closed while it is sent': async text => { HAS.goes = after(4_000); await save(text); await settle(2); await closeOverlay(world.container); },
  'written after another that has no answer yet': async text => { await save('The first of two'); await settle(10); onlyTheirSave(); await save(text); },
  'kept from a chat': async text => { await act(async () => all('.waka-home-bar-chat')[0]!.click()); await settle(6); expect(HAS.chat).not.toBeNull(); const kept = createInspiration({ text }, { profile: VIEWER_ID, requestId: crypto.randomUUID() }).then(one => HAS.chat!(one)); await settle(8); await act(async () => { await kept; }); await settle(2); looks(); await act(async () => HAS.close()); },
  'sent later, from where it waited': async text => { await online(false); await save(text); await settle(10); onlyTheirSave(); expect(bubble()).not.toBe(''); looks(); await online(true); await act(async () => { await flushWeekOutbox({ accountId: 'owner', profileId: VIEWER_ID }); }); },
};
describe.each(Object.keys(DOORS))('a save %s', door => {
  it.each(['a pattern', 'a pattern, a film, a list and a guess'])('%s waits until it is answered', async waits => {
    await open(waits); HAS.says = () => new Promise(() => undefined); await DOORS[door]!(MINE); await settle(door === 'of one picture' ? 260 : 40); onlyTheirSave(); expect(bubble()).toMatch(/Saved|saved|bench|Sending|send|Bringing|Photo|picture/); await waka(); onlyTheirSave();
  });
  /* The network comes back, and home is asked about 20 ms before what waited lands: its no was taken for that save, and the first
     press brought the guess in place of the way to somebody (2026-12-31). A save's own answer was the only other to ask, and it was "too soon". */
  it.each(['was heard', 'was on its way'])('that says they are in danger, and a no %s as it landed: nothing earlier comes, not at a press either', async no => {
    await open('a pattern'); const danger = () => [...HAS.landed.values()].some(row => row.text !== 'The first of two');
    HAS.still = async () => { const is = danger(); if (!is && no === 'was on its way') await after(1_500); return is; }; HAS.says = async id => id === [...HAS.landed.values()].find(row => row.text !== 'The first of two')?.id ? { phase: 'none', still: true, help: 'now' } : { phase: 'none' };
    HAS.before = async () => { wordsChanged(); for (let turn = 0; turn < 9; turn += 1) await null; };
    await DOORS[door]!(HURTS); await settle(door === 'of one picture' ? 320 : 60); onlyTheirSave(); expect(world.container.textContent).toContain('See who you can call'); looks(); await waka(); onlyTheirSave(); expect(world.container.textContent).toContain('See who you can call'); await waka(); onlyTheirSave();
  });
  it('and found to be hard, home is still with nothing between', async () => {
    await open('a pattern'); let hard = false; HAS.still = async () => { const is = hard; await after(1_000); return is ? 'calm' : 'later'; }; HAS.says = async () => { await after(7_000); hard = true; return { phase: 'none', still: true }; };
    await DOORS[door]!(HURTS); await settle(door === 'of one picture' ? 320 : door.startsWith('written after') ? 100 : 80); onlyTheirSave(); expect(bubble()).not.toBe(''); looks(); await waka(); onlyTheirSave(); expect(bubble()).toBe(HERE);
  });
});
it('one that waits for the network says so, and a press goes past it; one whose words hurt stays', async () => {
  await open('a pattern'); await online(false); await save(MINE); await settle(10); onlyTheirSave(); await waka(); expect(bubble()).toContain('old tools');
  await save('I want to die'); await settle(10); onlyTheirSave(); await waka(); onlyTheirSave(); expect(bubble()).not.toBe('');
});
it('whether it was hard cannot be heard: it stays with their save, and is asked again at a press', async () => {
  await open('a pattern'); let down = false, asked = 0; HAS.says = async () => { down = true; return { phase: 'none', still: true }; }; HAS.still = async () => { asked += 1; if (down) throw new Error('no answer'); return 'later'; };
  await save(HURTS); await settle(30); onlyTheirSave(); const was = asked; HAS.still = async () => { asked += 1; return 'calm'; }; await waka(); await settle(6); expect(asked).toBeGreaterThan(was); await waka(); onlyTheirSave(); expect(bubble()).toBe(HERE);
});
/* The two of the same day together: `danger-pages` closes the page, and what waited behind their save is not what home stands on then. */
it.each([['at once', 0], ['after a while', 6_000]] as const)('danger heard %s with the page of a thought open, after a save: home stands on being here, and no thought that waited', async (_, takes) => {
  await open('their top of mind'); await save(MINE); await settle(20); for (let turn = 0; turn < 4 && !bubble().includes('small rooms'); turn += 1) await waka();
  await act(async () => all('.jar-char-bubble-door')[0]!.click()); await settle(6); const page = () => document.querySelectorAll('.waka-over--line').length; expect(page(), 'the page did not open').toBe(1);
  HAS.still = async () => { if (takes) await after(takes); return true; }; await act(async () => { wordsChanged(); }); await settle(takes ? 45 : 6);
  expect(page()).toBe(0); expect(bubble()).toBe(HERE); expect(dots()).toBe(0); looks(); await waka(); await waka(); onlyTheirSave(); expect(bubble()).toBe(HERE); expect(world.container.textContent).toContain('See who you can call');
});

it('four in a row that are never answered hold home no longer than one', async () => {
  const lasts: number[] = [];
  for (const many of [1, 4]) { await open('their top of mind'); HAS.says = async () => ({ phase: 'pending' }); for (let one = 0; one < many; one += 1) { await save(`${MINE} ${one}`); await settle(8); }
    /* The mounted world's own clock moves by frames: a second waited is a second on it too. */
    onlyTheirSave(); const clock = Date.now; let seconds = 0, later = 0; Date.now = () => clock() + later;
    try { for (; !dots() && seconds < 400; seconds += 1) { const from = Date.now(); await settle(1, 1_000); later += Math.max(0, 1_000 - (Date.now() - from)); } } finally { Date.now = clock; }
    lasts.push(seconds); world.unmount(); }
  expect(lasts[0]!, 'one was not waited for').toBeGreaterThan(30); expect(lasts[1]!, `${lasts} seconds`).toBeLessThan(lasts[0]! * 1.3);
});

/** Home loaded again: nothing is left but what the device keeps, and the server. */
const again = async (turns = 16) => { world.unmount(); forgetStill(); looks(); world = await mount(); await settle(turns); };
const NEW = { id: 'new-1', text: MINE, daysAgo: 0 };
/* Home is opened more than once here and its minute counts, so the date goes by the timers: by frames it begins again at each mount. */
const byTimers = () => { date = 'timers'; vi.setSystemTime(1_786_924_800_000); FACTS.inspirations = FACTS.inspirations.filter(row => row.id.startsWith('kept-')); };
const byFrames = () => { date = 'frames'; SLOW.list = 0; FACTS.inspirations = FACTS.inspirations.filter(row => row.id.startsWith('kept-')); };
describe.each(['a pattern', 'their top of mind', 'a pattern, a film, a list and a guess'])('%s waits, and home is opened while their save is being read', waits => {
  beforeEach(byTimers); afterEach(byFrames);
  /* The server, for a save made `ago`, read after `takes`, by a clock of its own: the world's goes by its frames. */
  const server = (ago: number, takes: number, hard: boolean, slow = 100) => { let gone = ago; setInterval(() => { gone += 100; }, 100); const read = () => gone >= takes;
    HAS.still = async () => { const asked = Date.now(), left = 60_000 - gone, is = read(); await after(slow); heardUnread(VIEWER_ID, !is && left > 0 ? { id: NEW.id, for: left } : null, asked); return is ? hard ? 'calm' : false : 'later'; };
    HAS.says = async () => read() ? hard ? { phase: 'none', still: true } : { phase: 'none' } : { phase: 'pending', candidates: [] }; };
  it('loaded again on this device: their save from the first frame, a press goes nowhere, and then the rest', async () => {
    await open(waits); server(0, 20_000, false); await save(MINE); await settle(20); FACTS.inspirations.push(NEW); await again(30);
    onlyTheirSave(); expect(bubble()).toMatch(/Saved|bench/); await waka(); onlyTheirSave(); await settle(60);
    const seen = new Set<string>(); for (let turn = 0; turn < 6; turn += 1) { await waka(); seen.add(bubble()); } expect([...seen].join(' | ')).toContain(EARLIER[waits]![1]);
  });
  it('loaded again, and the save is found to be hard: home is still, with nothing between', async () => {
    await open(waits); server(0, 15_000, true, 1_000); await save(HURTS); await settle(20); FACTS.inspirations.push({ ...NEW, text: HURTS }); await again(90); onlyTheirSave(); await waka(); onlyTheirSave(); expect(bubble()).toBe(HERE);
  });
  it.each([['in the list', true], ['not in the list yet', false]] as const)('opened on another device, the save %s: from the server’s answer on', async (_, listed) => {
    EARLIER[waits]![0](); server(5_000, 25_000, true); if (listed) FACTS.inspirations.push({ ...NEW, text: HURTS }); world = await mount(); await settle(4); looks(); await settle(120); onlyTheirSave(); await waka(); expect(bubble()).toBe(HERE); onlyTheirSave();
  });
  it('whose reader never answers: no longer than its minute', async () => {
    EARLIER[waits]![0](); server(30_000, 1e9, false); FACTS.inspirations.push(NEW); world = await mount(); await settle(4); looks(); await settle(60); onlyTheirSave(); await settle(170); await waka(); await waka(); expect(dots() + EVERY.filter(words => bubble().includes(words)).length).toBeGreaterThan(0);
  });
  it('an ordinary opening is as it was: the same words from the same frame', async () => {
    EARLIER[waits]![0](); looks(); world = await mount(); await settle(16); expect(frames.some(one => one.words.includes('Saved'))).toBe(false); expect(EVERY.some(words => bubble().includes(words))).toBe(true);
  });
  it('added from a list of their group’s, away from home', async () => {
    await open(waits); server(0, 15_000, true); world.unmount(); await saveListItem({ scope: { accountId: 'owner', profileId: VIEWER_ID }, item: { id: '11111111-1111-4111-8111-111111111111', kind: 'text', body: HURTS, revision: 1, saveTimes: 0 } });
    looks(); world = await mount(); await settle(90); onlyTheirSave(); await waka(); expect(bubble()).toBe(HERE); onlyTheirSave();
  });
});

/* Found in review (2026-12-31): two saves and a reload, or a list opened and left again, held home for three minutes and more. */
describe('a save holds home for its own minute, however often home is opened', () => {
  beforeEach(byTimers); afterEach(byFrames);
  const MINUTE = 60_000, scope = { accountId: 'owner', profileId: VIEWER_ID }, never = async () => ({ phase: 'pending', candidates: [] });
  const mark = () => { const key = Object.keys(localStorage).find(one => one.endsWith('save:unread')); return key ? localStorage.getItem(key) : null; };
  const holds = () => /Saved|bench|first of/.test(bubble()) && !dots() && !EVERY.some(words => bubble().includes(words));
  const letGo = async (most: number) => { for (let second = 0; second < most && holds(); second += 1) await settle(1, 1_000); return Date.now(); };
  /** What the server says of the save made at `from`, by the same clock. */
  const says = (from: number, slow = 100) => async () => { const asked = Date.now(), left = MINUTE - (asked - from); await after(slow); heardUnread(VIEWER_ID, left > 0 ? { id: NEW.id, for: left } : null, asked); return left > 0 ? 'later' : false; };
  const saved = async () => { await open('their top of mind'); HAS.says = never; await save(MINE); await settle(5); FACTS.inspirations.push(NEW); return Date.now(); };

  it('the second of two is answered and the first never: the first is marked for what is left of its own minute', async () => {
    await open('their top of mind'); let answer!: (said: unknown) => void; HAS.says = id => id === 'new-2' ? new Promise(done => { answer = done; }) : never();
    await save('The first of two'); await settle(3); const first = Date.now(); await settle(150); await save(MINE); await settle(20); const second = Date.now(); await act(async () => answer({ phase: 'none' })); await settle(10);
    expect(second - first, 'the second came too late to prove anything').toBeLessThan(MINUTE);
    const kept = mark(); if (kept) expect(Number(kept.split(' ')[0]) - first).toBeLessThanOrEqual(MINUTE + 500);
    FACTS.inspirations.push({ id: 'new-1', text: 'The first of two', daysAgo: 0 }, { id: 'new-2', text: MINE, daysAgo: 0 }); HAS.still = says(0, 3_000);
    await again(4); expect(await letGo(120) - first).toBeLessThan(MINUTE + 5_000);
  });
  it.each([['loaded again', false], ['left and come back to', true]] as const)('never answered, and home %s every fifteen seconds: let go after its minute, and not before', async (_, stays) => {
    const from = await saved(); HAS.still = says(from); let end = 0;
    for (let round = 0; round < 12 && !end; round += 1) { if (stays) { world.unmount(); world = await mount({ comesBack: true }); await settle(4); } else await again(4);
      for (let second = 0; second < 15 && !end; second += 1) { await settle(1, 1_000); if (!holds()) end = Date.now(); } }
    expect(end, 'it was never let go').toBeGreaterThan(0); expect(end - from).toBeGreaterThan(MINUTE - 5_000); expect(end - from).toBeLessThan(MINUTE + 15_000);
  });
  it.each([100, 1_500])('a server that knows nothing of this yet, answering in %s ms: their save from the first frame, for its minute at the most', async slow => {
    const from = await saved(); HAS.still = async () => { const asked = Date.now(); await after(slow); heardUnread(VIEWER_ID, null, asked); return false; };
    await again(1); expect(bubble()).toMatch(/Saved|bench/); await settle(30); onlyTheirSave();
    /* The device looks for its answer by itself. */
    expect(await letGo(120) - from).toBeLessThan(MINUTE + 5_000);
  });
  it('deleted on another device meanwhile: let go once the server has said so', async () => {
    const from = await saved(); FACTS.inspirations.pop(); HAS.says = async () => { throw new Error('404'); }; HAS.still = async () => { const asked = Date.now(); await after(1_500); heardUnread(VIEWER_ID, null, asked); return false; };
    await again(1); expect(await letGo(30) - from).toBeLessThan(20_000);
  });
  it('the clock put back while it waits: no longer than a minute from then', async () => {
    await saved(); await settle(20); vi.setSystemTime(Date.now() - 50_000); const from = Date.now(); HAS.still = () => new Promise(() => undefined); await again(4); expect(holds()).toBe(true); expect(await letGo(150) - from).toBeLessThan(MINUTE + 10_000);
  });
  it('the list comes after the server’s answer: still their save, with nothing earlier before it', async () => {
    const from = await saved(); HAS.still = says(from, 300); SLOW.list = 1_500; await again(1); await settle(30); onlyTheirSave(); expect(bubble()).toMatch(/Saved|bench/);
  });
  it('added from a list, and signed out before it landed: nothing is marked; signed in again, the next one is', async () => {
    const item = (at: number) => ({ id: `11111111-1111-4111-8111-11111111111${at}`, kind: 'text' as const, body: MINE, revision: 1, saveTimes: 0 }); await open('their top of mind'); world.unmount();
    HAS.goes = after(1_000); const going = saveListItem({ scope, item: item(1) }); await vi.advanceTimersByTimeAsync(200); void clearUnsentDrafts(scope); await vi.advanceTimersByTimeAsync(2_000); expect((await going).kind).toBe('landed'); expect(mark()).toBeNull();
    HAS.goes = null; const next = saveListItem({ scope, item: item(2) }); await vi.advanceTimersByTimeAsync(500); await next; expect(mark()).toMatch(/ new-2$/);
  });
});

/* HELP NEVER WAITS (2026-12-31): said with no network, "나 진짜 죽고 싶어" stood under "인터넷 연결을 기다리는 중이에요" and no way to anybody. */
describe('what this device hears in their words, at home', () => {
  const DANGER = '나 진짜 죽고 싶어', WAY = en.thereRow, ways = () => all('button').filter(one => one.textContent === WAY).length;
  let most = 0, least = 9, count: MutationObserver | undefined;
  /** From now on: never two, and never none. */
  const holds = () => { most = least = ways(); count?.disconnect(); count = new MutationObserver(() => { const now = ways(); most = Math.max(most, now); least = Math.min(least, now); }); count.observe(world.container, { childList: true, subtree: true, characterData: true }); };
  const held = () => { expect({ most, least }).toEqual({ most: 1, least: 1 }); };
  afterEach(() => count?.disconnect());
  const flush = () => act(async () => { await flushWeekOutbox({ accountId: 'owner', profileId: 'profile-viewer' }); });
  it('with no network: the way to somebody at once, still there as home is opened again, and the one button once it is in and the server says no; then a press goes on', async () => {
    await open('a pattern'); await online(false); await save(DANGER); await settle(3); expect(bubble()).toContain(en.weekWaiting.slice(0, 12)); expect(ways()).toBe(1);
    holds(); await waka(); await waka(); held(); world.unmount(); world = await mountWorld(FACTS); await settle(16); expect(bubble()).toContain(en.weekWaiting.slice(0, 12)); expect(ways(), 'it was gone as home was opened again').toBe(1);
    holds(); HAS.says = async () => ({ phase: 'none' }); await online(true); await flush(); await settle(40); held(); expect(HAS.saves).toBe(1); expect(bubble()).toContain(en.worldSavedAfterWait.slice(0, 5)); expect(bubble()).not.toContain(DANGER);
    await waka(); await waka(); expect(ways(), 'a no is a no once they press on').toBe(0); expect(bubble()).toContain('old tools');
  });
  it('and the server says yes, days of being here begin: one button all the way', async () => {
    await open('a pattern'); await online(false); await save(DANGER); await settle(3); holds(); const danger = () => HAS.landed.size > 0; HAS.still = async () => danger(); HAS.says = async () => ({ phase: 'none', still: true, help: 'any' });
    await online(true); await flush(); await settle(40); held(); await waka(); await waka(); held(); onlyTheirSave();
  });
  it('a server that does not take it: in a second, not in twenty', async () => {
    await open('a pattern'); HAS.goes = after(20_000); await save(DANGER); await settle(5); expect(ways()).toBe(1); expect(all('textarea.jar-composer-text')).toHaveLength(0); holds(); await settle(120); held(); expect(HAS.saves).toBe(1);
  });
  it('a server that takes it and does not answer: under "Saved" from the first', async () => {
    await open('a pattern'); HAS.says = () => new Promise(() => undefined); await save(DANGER); for (let turn = 0; turn < 40 && !bubble().includes(en.worldBubbleKept); turn += 1) await settle(1, 50); expect(bubble()).toContain(en.worldBubbleKept); expect(ways()).toBe(1); holds(); await settle(40); held();
  });
  it('a line of WAKA’s for it, from a server that heard nothing, is not put over it', async () => {
    await open('a pattern'); HAS.says = async () => { await after(3_000); return { phase: 'ready', thought: 'A line about it.' }; }; await save(DANGER); await settle(6); holds(); await settle(40); held(); expect(bubble()).not.toContain('A line about it.');
  });
  it('another of theirs saved behind it with no network does not take it away', async () => {
    await open('a pattern'); await online(false); await save(DANGER); await settle(6); await save(MINE); await settle(6); expect(ways()).toBe(1); holds(); await online(true); await flush(); await settle(40); expect(HAS.saves).toBe(2); held();
  });
  it('an ordinary one is as it was: it waits, and offers nothing', async () => {
    await open('a pattern'); await online(false); await save(MINE); await settle(10); expect(bubble()).toContain(en.weekWaiting.slice(0, 12)); expect(ways()).toBe(0); await online(true); await flush(); await settle(40); expect(ways()).toBe(0);
  });
  /* The two together (2026-12-31): a save known again after a reload, and what is heard in it. */
  describe('and home is loaded again within its minute', () => {
    beforeEach(byTimers); afterEach(byFrames);
    const reading = (help: 'now' | 'any' | null, takes: number) => { const from = Date.now(), read = () => Date.now() - from > takes;
      HAS.says = async () => read() ? help ? { phase: 'none', still: true, help } : { phase: 'none' } : { phase: 'pending', candidates: [] };
      return (is: boolean) => { HAS.still = async () => { const asked = Date.now(), left = 60_000 - (asked - from); await after(1_500); heardUnread(VIEWER_ID, !read() && left > 0 ? { id: NEW.id, for: left } : null, asked); return is ? true : 'later'; }; }; };
    it.each([['is slow to say what it is', false], ['says that these are days of being here', true]] as const)('danger, and the server %s: the one way to somebody from the first of their words, all the way, and nothing earlier', async (_, still) => {
      await open('their top of mind'); reading('any', 20_000)(still); await save(DANGER); await settle(8); FACTS.inspirations.push({ ...NEW, text: DANGER }); await again(12);
      expect(ways()).toBe(1); holds(); await settle(50); held(); onlyTheirSave(); await settle(70); held(); if (still) { await waka(); held(); onlyTheirSave(); }
    });
    it('no network by then: the same', async () => {
      await open('their top of mind'); reading('any', 1e9)(true); await online(false); await save(DANGER); await settle(8); expect(ways()).toBe(1); await again(16); expect(ways()).toBe(1); onlyTheirSave(); holds(); await settle(40); held();
    });
    it.each([100, 1_500])('pills over a cold, answered, and loaded again while it is new (%s ms): the way to somebody is there again, and after its minute it is not', async slow => {
      const COLD = '감기약 한 통 다 먹었어'; await open('their top of mind'); HAS.says = async () => ({ phase: 'none', still: true, help: 'now' }); await save(COLD); await settle(12); expect(ways()).toBe(1); FACTS.inspirations.push({ ...NEW, text: COLD });
      HAS.still = async () => { const asked = Date.now(); await after(slow); heardUnread(VIEWER_ID, null, asked); return 'later'; };
      await again(20); expect(ways()).toBe(1); vi.setSystemTime(Date.now() + 61_000); await again(20); expect(ways()).toBe(0); expect(bubble()).toContain('small rooms');
    });
    it('pills over a cold: the way to somebody stands, and then a press brings their thoughts', async () => {
      const COLD = '감기약 한 통 다 먹었어'; await open('their top of mind'); reading('now', 3_000)(false); await save(COLD); await settle(8); expect(ways()).toBe(1); holds(); FACTS.inspirations.push({ ...NEW, text: COLD }); await settle(30); held();
      const seen = new Set<string>(); for (let turn = 0; turn < 5; turn += 1) { await waka(); seen.add(bubble()); } expect([...seen].join(' | ')).toContain('small rooms');
    });
  });
  it('an ordinary save right behind it, both still being read: the way to somebody is not taken away', async () => {
    await open('a pattern'); HAS.says = async () => ({ phase: 'pending', candidates: [] }); HAS.still = async () => HAS.landed.size > 0; await save(DANGER); await settle(12); expect(ways()).toBe(1); await save(MINE); await settle(12); expect(ways()).toBe(1); holds(); await settle(60); held(); onlyTheirSave();
  });
});
