// @vitest-environment jsdom
/**
 * THE THOUGHT ON SCREEN CHANGES ONLY BY THEIR PRESS (founder, 2026-12-30: "아니 2번째꺼 이거
 * 읽는데 자꾸 1번으로 넘어가ㅡㅡ 그러지마."). Everything that can change behind home's dots
 * is changed here, one by one, under somebody reading the second dot and the last.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): each source is the server's word, so it is given and
 * then changed by hand: `lib/data` (the reading and its next version), `lib/api` (the
 * patterns, the pair, what is said of a save, introductions, the guess, whether a save arrived),
 * `lib/api/principles`, `lib/season-film`, `lib/last-night`, `lib/notices` and
 * `useBroadcastFeed` of `lib/use-together-door`. `lib/api/top-of-mind` records the one
 * request a face makes and answers a line rewritten; `lib/api/people` has nobody to show. `lib/auth-context` is a signed-in owner, through
 * `helpers/render-home`, and `helpers/canvas-stub` stands in for drawing. Home, its dots
 * and what holds them are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, closeOverlay, dataMockFrom, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { keptOrder } from '../src/lib/stay-on-line';
import { wayOn } from './helpers/under-waka';
import { keepTyped, lineKey, readTyped, wordsDidNotGo } from '../src/lib/typed-answers';
import { forgetStill, heardStill } from '../src/lib/still-days';
import { reactToLine } from '../src/lib/api/top-of-mind';
import { ApiError } from '../src/lib/api/http';
import en from '../src/lib/i18n/messages/en-US.json';
import { createRoot } from 'react-dom/client';
import { rememberImportAnswer } from '../src/lib/day-one-import-state';
import { useAuthoredSave } from '../src/lib/use-authored-save';
import { invalidateSourceRequest } from '../src/lib/inspiration-snapshots';

const FACTS = vi.hoisted(() => ({ inspirations: Array.from({ length: 5 }, (_, i) => ({ id: `kept-${i}`, text: `Something ${i}`, daysAgo: i + 1 })) }));
const HAS = vi.hoisted(() => ({ reworded: Promise.resolve({}) as Promise<unknown>, guess: null as unknown, answered: Promise.resolve() as Promise<unknown>, verdict: null as Promise<unknown> | null, standIns: null as null | Record<string, unknown>, stands: [] as Array<string | undefined>, before: {} as Record<string, unknown[]>, asked: [] as string[], newest: 0, down: false, delay: 0, deleted: [] as string[], sent: Promise.resolve(null) as Promise<unknown>, version: 1, changed: false, rows: [] as unknown[], claims: [] as unknown[], principles: [] as unknown[], pair: null as unknown, late: null as unknown, says: { phase: 'none' } as unknown, intro: null as unknown,
  film: false, night: null as unknown, notices: false, shared: [] as unknown[] }));
const reading = vi.hoisted(() => () => ({ id: `r${HAS.version}`, version: HAS.version, reason: 'initial', createdMs: Date.now(), supportChanged: HAS.changed, entries: HAS.rows }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  /* As the server does: of the lines that stand in from elsewhere it promises to name one, the one it is asked for by `stands`. */
  loadTopOfMind: async (profile?: string) => { HAS.newest += 1; if (HAS.delay) await new Promise(done => setTimeout(done, HAS.delay)); const now = reading(), { standingId } = await import('../src/lib/lines-read'), id = standingId(profile), named = id && HAS.standIns?.[id]; HAS.stands.push(id);
    return named ? { ...now, entries: (now.entries as Array<{ also?: unknown[] }>).map((one, index) => index ? one : { ...one, also: [named, ...(one.also ?? [])] }) } : now; }, loadTopOfMindVersion: async (id: string) => { HAS.asked.push(id); if (HAS.down) throw new Error('offline');
    return { ...reading(), id, ...(id === `r${HAS.version}` ? {} : { supportChanged: false, entries: HAS.before[id] ?? [] }) }; },
  loadInspiration: async (id: string) => { if (HAS.deleted.includes(id)) throw new ApiError({ status: 404, message: 'gone' }); return { id, preview: id, text: id, attachments: [], updatedMs: 1, capturedMs: 1 }; } }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchInspirationSaveRequest: () => HAS.sent, fetchInspiration: async (id: string) => ({ id, profileId: VIEWER_ID, text: 'A bench by the canal', kind: 'note', source: 'app', visibility: 'private', category: null, createdAt: new Date(Date.now()).toISOString(), updatedAt: new Date(Date.now()).toISOString(), attachments: [], reflections: [] }),
  createFeedback: async () => HAS.verdict ?? {}, fetchHunch: async () => HAS.guess, answerHunch: () => HAS.answered, correctSaveReaction: () => HAS.answered, listClaims: async () => ({ claims: HAS.claims, more: false }), fetchPrinciples: async () => HAS.principles,
  fetchPairToFind: async () => HAS.pair, fetchIntroductions: async () => HAS.intro, fetchUnsaidReaction: async () => HAS.late, fetchSaveReaction: async () => HAS.says, markReactionSaid: async () => undefined }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: async () => ({ principles: HAS.principles, status: { phase: 'ready', eligible: false } }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: vi.fn(async () => { throw Object.assign(new Error('gone'), { status: 404 }); }), reportReactionDay: async () => undefined, reportLineMet: async () => undefined, fetchPastThoughts: async () => ({ thoughts: [], next: null }),
  fetchTopOfMind: async () => reading(), updateTopOfMindEntry: () => HAS.reworded }));
vi.mock('../src/lib/api/people', async original => ({ ...await original<typeof import('../src/lib/api/people')>(), fetchPeople: async () => ({ chats: [], found: [], thoughts: [], finding: { on: false, line: null, lineGone: false, revision: 1, thoughtChanged: false }, seenAs: { colours: [{ key: 'li', name: 'lilac', hue: 270, shade: null }], name: null } }) }));
vi.mock('../src/lib/season-film', async original => ({ ...await original<typeof import('../src/lib/season-film')>(), useSeasonFilmOffer: () => ({ offered: HAS.film, answered: () => undefined }) }));
vi.mock('../src/lib/last-night', async original => ({ ...await original<typeof import('../src/lib/last-night')>(), useLastNight: () => HAS.night }));
vi.mock('../src/lib/notices', async original => ({ ...await original<typeof import('../src/lib/notices')>(), useNoticesOffer: () => HAS.notices }));
vi.mock('../src/lib/use-together-door', async original => ({ ...await original<typeof import('../src/lib/use-together-door')>(),
  useBroadcastFeed: () => ({ shared: HAS.shared, archived: [], settled: true, heard: true, refresh: () => undefined, markSavedLocally: () => undefined, markArchivedLocally: () => undefined }) }));
vi.mock('../src/lib/auth-context', async original => { const session = { status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, type: 'human', name: 'Owner', preferredLocale: 'en-US' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session }; });

const at = '2026-10-01T00:00:00.000Z';
const row = (id: string, body: string, sortOrder: number, more = {}) => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1, ...more });
const A = 'You are after small rooms.', B = 'You trust whoever finishes early.', C = 'Who do you ring first when a day ends early?', NEW = 'You go the long way for a sound.';
const three = () => [row('a', A, 0), row('b', B, 1), row('c', C, 2)];
/** None of them asks, so there is room for what else does. */
const two = () => three().slice(0, 2);
const principle = (id: string, statement: string, more = {}) => ({ id, statement, statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 0, locked: false, heldSince: at, conflictsWithId: null, citedSignals: [], createdAt: at, ...more });
const claim = (id: string, statement: string) => ({ id, statement, statementRevision: '1', status: 'emerging', confidence: 24, evidenceCount: 1, locked: false, unsupported: false, sharedGroupIds: [], lastEvidenceAt: at, createdAt: at, from: [] });
const shared = (id: string, body: string) => ({ id, listId: 'l', listTitle: 'Talk', groupId: 'g', groupName: 'Tuesday group', position: 0, kind: 'text', body, secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: at, dismissedAt: null });
const pair = (n: number) => { const one = (id: string) => ({ id, words: `Words of ${id}`, photoId: null, savedAt: at }), lit = [{ text: 'Words', on: true }];
  return { own: one(`own-${n}`), pair: { save: { ...one(`with-${n}`), lit, ownLit: lit }, why: 'Both are about staying.' }, other: one(`other-${n}`), asks: [] }; };

let world: MountedWorld, later = 0;
/** The mounted world has a clock of its own, which moves by frames: time spent waiting is added to it. */
const mount = async (options: { comesBack?: boolean } = {}) => { world = await mountWorld(FACTS, options); const now = Date.now; later = 0; Date.now = () => now() + later; };
const wait = (ms: number) => act(async () => { later += ms; await vi.advanceTimersByTimeAsync(Math.min(ms, 60_000)); });
const settle = async (turns = 6, ms = 200) => { for (let turn = 0; turn < turns; turn += 1) { await world.step(60); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } };
const dots = () => [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
/** What the bubble says. The word on its corner is what THEY felt, and may come from another device. */
const said = () => { const bubble = world.container.querySelector('.jar-char-bubble')?.cloneNode(true) as Element | undefined; bubble?.querySelector('.waka-felt')?.remove(); return bubble?.textContent ?? null; };
const says = () => ({ dot: dots().findIndex(one => one.getAttribute('aria-current') === 'true'), of: dots().length,
  label: world.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent ?? null, words: said() });
const press = async (dot: number) => { await act(async () => dots()[dot]!.click()); await settle(4); };
const event = async (name: string, on: EventTarget = window) => act(async () => { on.dispatchEvent(new Event(name)); });
const looksAway = async (ms: number) => { const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'), hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  await event('visibilitychange', document); await wait(ms);
  state.mockReturnValue('visible'); hidden.mockReturnValue(false); await event('visibilitychange', document); await event('focus'); await settle(4); };
/** Everything that makes home look again: the clock, a glance at another window, no network for a moment, a page opened and closed. */
const everythingLooksAgain = async () => {
  await settle(2); await event('focus'); await settle(3);
  await wait(35_000); await settle(3);
  await looksAway(4_000); await looksAway(31_000);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); await event('offline'); await settle(3); online.mockReturnValue(true); await event('online'); await settle(3); online.mockRestore();
  await pressHomeBar(world.container, 'Inspirations'); await settle(3); await closeOverlay(world.container); await settle(4);
};
beforeAll(() => { installCanvasStub(); setViewport(1728, 993); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.mocked(reactToLine).mockClear();
  Object.assign(HAS, { guess: null, answered: Promise.resolve(), verdict: null, delay: 0, standIns: null, stands: [], before: {}, asked: [], newest: 0, down: false, deleted: [], version: 1, changed: false, rows: three(), claims: [], principles: [], pair: null, late: null, says: { phase: 'none' }, intro: null, film: false, night: null, notices: false, shared: [] });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
afterEach(() => { world?.unmount(); vi.restoreAllMocks(); vi.useRealTimers(); });
vi.setConfig({ testTimeout: 60_000 });

/** Another reading is written; the one before it still says what it said. */
const lands = (rows: unknown[], version = 2) => { if (version !== HAS.version) HAS.before[`r${HAS.version}`] = HAS.rows; HAS.version = version; HAS.rows = rows; };
/* what stands as home opens, and what the server then says */
const CHANGES: Record<string, readonly [before: () => void, after: () => void]> = {
  'nothing at all': [() => {}, () => {}],
  'the sentence behind is the first of a newer reading': [() => {}, () => lands([row('b2', B, 0), row('c2', C, 1)])],
  'the same reading says it first': [() => {}, () => { HAS.rows = [row('b', B, 0), row('c', C, 1), row('a', A, 2)]; }],
  'they were moved by it on another device': [() => {}, () => { HAS.rows = [row('a', A, 0), row('b', B, 1, { reaction: { kind: 'moved', at: new Date().toISOString(), days: [] } }), row('c', C, 2)]; }],
  'the lines have other ids': [() => {}, () => lands([row('a9', A, 0), row('b9', B, 1), row('c9', C, 2)])],
  'a newer reading says them in other words': [() => {}, () => lands([row('a', `${A} And light.`, 0), row('b', `${B} And light.`, 1), row('c', 'Who else?', 2)])],
  'a reading with none of them': [() => {}, () => lands([row('n', NEW, 0)])],
  'no reading': [() => {}, () => lands([])],
  'what was said of a save is withdrawn': [() => { HAS.late = { inspirationId: 'kept-2', text: 'Something 2', thought: 'A table keeps people late.' }; HAS.says = { phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null }; }, () => { HAS.says = { phase: 'none' }; }],
  'the pattern it asks about is gone': [() => { HAS.claims = [claim('c1', NEW)]; }, () => { HAS.claims = []; }],
  'another pattern is asked about': [() => { HAS.claims = [claim('c1', NEW)]; }, () => { HAS.claims = [claim('c2', 'You keep old tools.')]; }],
  'the principle it asks about is gone': [() => { HAS.principles = [principle('p1', NEW, { proposed: true, heldSince: null })]; }, () => { HAS.principles = []; }],
  'their principle of the day is gone': [() => { HAS.principles = [principle('p2', 'Finish one thing first.')]; }, () => { HAS.principles = []; }],
  'the pair is another': [() => { HAS.rows = two(); HAS.pair = pair(1); }, () => { HAS.pair = pair(2); }],
  'the pair is gone': [() => { HAS.rows = two(); HAS.pair = pair(1); }, () => { HAS.pair = null; }],
  'last night’s line is gone': [() => { HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' }; }, () => { HAS.night = null; }],
  'the offer to be told is over': [() => { HAS.rows = two(); HAS.notices = true; }, () => { HAS.notices = false; }],
  'the film is over': [() => { HAS.film = true; }, () => { HAS.film = false; }],
  'the film comes up': [() => {}, () => { HAS.film = true; }],
  'something comes in for a list': [() => {}, () => { HAS.shared = [shared('s1', 'A quiet hour before the day begins')]; }],
  'something else came in for a list': [() => { HAS.shared = [shared('s1', 'A quiet hour before the day begins')]; }, () => { HAS.shared = [shared('s2', 'Another hour'), ...HAS.shared]; }],
};
describe.each(Object.entries(CHANGES))('%s', (_name, [before, after]) => {
  it.each(['second', 'third', 'last'] as const)('and the %s dot stands, with its words, its label and its place', async which => {
    before(); await mount(); await settle(12);
    expect(says().dot, 'home did not open on its first line').toBe(0); expect(says().words).toContain(A);
    const dot = which === 'second' ? 1 : which === 'third' ? 2 : dots().length - 1;
    await press(dot); const stood = says(); expect(stood.dot).toBe(dot);
    after(); await everythingLooksAgain();
    const now = says();
    expect({ ...now, of: 0 }).toEqual({ ...stood, of: 0 }); expect(now.of, 'a dot went').toBeGreaterThanOrEqual(stood.of);
  });
});

it('and what is new is behind the dots once they press on, with the first still the first', async () => {
  await mount(); await settle(12); await press(1);
  lands([row('b2', B, 0), row('n', NEW, 1)]); await everythingLooksAgain();
  await press(0); expect(says().words).toContain(A);
  const all: string[] = []; for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); all.push(says().words!); }
  expect(all.filter(words => words.includes(B)), 'said twice').toHaveLength(1); expect(all.some(words => words.includes(NEW))).toBe(true);
});

it('a face pressed is for the words that stand, and one the server no longer has ends where it began', async () => {
  await mount(); await settle(12); await press(1);
  lands([row('n', NEW, 0)]); await everythingLooksAgain();
  vi.mocked(reactToLine).mockRejectedValueOnce(new ApiError({ status: 404, message: 'gone' }));
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one')!.click()); await settle(6);
  expect(vi.mocked(reactToLine).mock.calls[0]!.slice(0, 2)).toEqual(['b', B]);
  expect(says()).toMatchObject({ dot: 1 }); expect(says().words).toContain(B);
});

it('a dot that comes in is put behind the one being read', () => {
  expect(keptOrder(['a', 'b', 'c'], ['a', 'new', 'b', 'c'], 'b')).toEqual(['a', 'b', 'new', 'c']);
  expect(keptOrder(['a', 'b', 'c'], ['c', 'b', 'a'], 'a')).toEqual(['a', 'b', 'c']);
  expect(keptOrder(['a', 'b'], ['a', 'b', 'x', 'y'], 'a')).toEqual(['a', 'b', 'x', 'y']);
});

it('with nothing saved there is one line, and no dots', async () => {
  const saved = FACTS.inspirations.splice(0); HAS.rows = [];
  try { await mount(); await settle(12);
    expect(world.container.querySelectorAll('.jar-char-bubble')).toHaveLength(1); expect(dots()).toHaveLength(0);
    await everythingLooksAgain(); expect(dots()).toHaveLength(0);
  } finally { FACTS.inspirations.push(...saved); }
});

describe('held never beats', () => {
  it('a quiet day: what the server says no more is gone, with every dot that asks', async () => {
    HAS.rows = two(); HAS.pair = pair(1); await mount(); await settle(12); expect(dots()).toHaveLength(3); await press(1);
    lands([row('n', NEW, 0)]);
    await looksAway(31_000); await settle(4);
    expect(says().words, 'the server had not been heard, so this proves nothing').toContain(B);
    await act(async () => heardStill(VIEWER_ID, true)); await settle(4);
    expect(world.container.textContent).not.toContain(B); expect(world.container.textContent).not.toContain(A);
    expect(says().words, 'no thought stands in those days').not.toContain(NEW); expect(says().words).toContain('I’m here.'); expect(dots()).toHaveLength(0);
    await act(async () => heardStill(VIEWER_ID, false, Date.now())); await settle(4);
    expect(says().words, 'over, and the newest is first').toContain(NEW); expect(world.container.textContent, 'what was gone came back').not.toContain(B); expect(world.container.textContent).not.toContain(A);
    forgetStill();
  });
  it('their acknowledged no advances, and is gone after a page with the reading unchanged', async () => {
    await mount(); await settle(12); await press(1); await settle(6); /* the faces take no press while they come */
    vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => ({ kind, at: new Date().toISOString(), days: [] }) as never);
    const no = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-feel-one')].find(one => /^(No|Not)/i.test(one.textContent!.trim() || one.getAttribute('aria-label')!))!;
    expect(no, [...world.container.querySelectorAll('.waka-feel-one')].map(one => one.textContent).join()).toBeTruthy();
    await act(async () => no.click()); await settle(8); expect(says().words).not.toContain(B); expect(vi.mocked(reactToLine), 'the press never took').toHaveBeenCalledWith('b', B, 'no', [], expect.anything());
    await pressHomeBar(world.container, 'Inspirations'); await settle(3); await closeOverlay(world.container); await settle(4);
    for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); expect(says().words).not.toContain(B); }
  });
  it('a save they deleted: a line that rested on it goes under their eyes once the server says so', async () => {
    const rests = { groundSaves: [{ inspirationId: 'kept-1', preview: 'Something 1', quote: null, attachments: [], savedAt: at }] };
    HAS.rows = [row('a', A, 0), row('b', B, 1, rests), row('c', C, 2)];
    await mount(); await settle(12); await press(1); expect(says().words).toContain(B);
    HAS.changed = true; lands([row('a', A, 0), row('c', C, 1)], 1);
    await wait(31_000); await event('focus'); await settle(6);
    expect(world.container.textContent).not.toContain(B);
  });
});

/* THE SAME PERSON ON TWO DEVICES (review, 2026-12-30): four of these five failed, two of them because what stands was held. */
describe('what they did on another device', () => {
  const rests = { groundSaves: [{ inspirationId: 'kept-1', preview: 'Something 1', quote: null, attachments: [], savedAt: at }] };
  const sentence = () => world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent ?? '';
  const all = async () => { const out: string[] = []; for (let dot = 0; dot < Math.max(1, dots().length); dot += 1) { if (dots().length) await press(dot); out.push(sentence()); } return out; };
  const check = async (times = 1) => { for (let time = 0; time < times; time += 1) { await wait(31_000); await settle(4); } };
  const opens = async (dot = 1, rows: unknown[] = three()) => { HAS.rows = rows; await mount(); await settle(12); await press(dot); };

  it('아니야: the line goes at the next check, and what they read stays', async () => {
    await opens(1); HAS.rows = [row('b', B, 0), row('c', C, 1)];
    await check(); expect(sentence(), 'what they read went with the one above it').toBe(B); expect(await all()).toEqual([B, C]);
  });
  it('아니야 on the one they read here', async () => {
    await opens(1); HAS.rows = [row('a', A, 0), row('c', C, 1)];
    await check(); expect(await all()).toEqual([A, C]);
  });
  it('a no pressed here is still there to take back after a check that leaves the line out', async () => {
    await opens(1); await settle(6);
    const pending: Array<() => void> = []; vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => {
      if (kind === 'no') await new Promise<void>(resolve => pending.push(resolve));
      return kind ? { kind, at: new Date().toISOString(), days: [] } as never : null;
    });
    await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one[data-feel="no"]')!.click()); await settle(6);
    HAS.rows = [row('a', A, 0), row('c', C, 1)]; await check(2);
    expect(sentence()).toBe(B); const mark = world.container.querySelector<HTMLButtonElement>('.waka-felt'); expect(mark).not.toBeNull();
    await act(async () => mark!.click()); await act(async () => pending.splice(0).forEach(land => land())); await settle(6);
    expect(sentence()).toBe(B); expect(world.container.querySelector('.waka-felt')).toBeNull();
  });
  it('put right: their words stand in its place, on its dot', async () => {
    await opens(1); HAS.rows = [row('a', A, 0), row('b', 'I trust whoever stays late.', 1, { old: B }), row('c', C, 2)];
    await check(); expect(says().dot).toBe(1); expect(sentence()).toContain('I trust whoever stays late.'); 
    const saysOld = [...world.container.querySelectorAll('*')].filter(node => [...node.childNodes].some(one => one.nodeType === 3 && one.textContent!.includes(B)));
    expect(saysOld.map(node => node.className), 'the old words stand crossed out beside theirs, and nowhere else').toEqual(['waka-reading-old']);
  });
  it('put right, and the reading written again since', async () => {
    await opens(1); lands([row('n', NEW, 0)]); HAS.before.r1 = [row('a', A, 0), row('b', 'I trust whoever stays late.', 1, { old: B }), row('c', C, 2)];
    await looksAway(3_600_000); await settle(8); expect(says().dot).toBe(1); expect(sentence()).toContain('I trust whoever stays late.');
  });
  it('deleted, or tender now, while this one was away, and the reading written again: only that line goes', async () => {
    await opens(2, [row('a', A, 0), row('b', B, 1, rests), row('c', C, 2)]); lands([row('n', NEW, 0)]); HAS.before.r1 = [row('a', A, 0), row('c', C, 2)];
    await looksAway(3_600_000); await settle(8); expect(sentence()).toBe(C); expect(world.container.textContent).not.toContain(B);
    expect((await all()).slice(0, 2)).toEqual([A, C]);
  });
  it('the first line taken back, with a newer reading here: the newest stands first and what they read stays', async () => {
    await opens(1); lands([row('n', NEW, 0)]); HAS.before.r1 = [row('b', B, 1), row('c', C, 2)];
    await looksAway(3_600_000); await settle(8); expect(sentence()).toBe(B); expect((await all())[0]).toBe(NEW);
  });
  it('cannot be heard: everything stands', async () => {
    await opens(1); lands([row('n', NEW, 0)]); HAS.before.r1 = []; HAS.down = true;
    await looksAway(3_600_000); await check(2); expect(sentence()).toBe(B); expect((await all()).slice(0, 3)).toEqual([A, B, C]);
  });
  it('asks no more than before: one read each half minute, and one for the earlier reading when a newer one comes', async () => {
    await opens(1); HAS.asked = []; await check(4); const usual = HAS.asked.length;
    lands([row('n', NEW, 0)]); HAS.asked = []; await looksAway(3_600_000); await settle(8); expect(HAS.asked.filter(id => id === 'r1')).toHaveLength(1);
    HAS.asked = []; await check(4); expect(HAS.asked.length).toBeLessThanOrEqual(usual); expect(new Set(HAS.asked)).toEqual(new Set(['r1', 'r2']));
  });
  it('a later day come back to opens on the newest, even where it lands a moment after', async () => {
    await opens(0); lands([row('n', NEW, 0)]); await looksAway(4 * 86_400_000); await settle(10); expect(sentence()).toBe(NEW);
  });
  it('a save deleted there takes the pair it stood in with it', async () => {
    HAS.pair = pair(1); await opens(2, two()); expect(says().words).toContain('Words of own-1');
    HAS.deleted = ['other-1']; HAS.pair = null; await everythingLooksAgain();
    for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); expect(says().words).not.toContain('Words of o'); }
  });
  it('what came in for a list goes when who sent it takes it back, and what came next is a dot of its own', async () => {
    HAS.shared = [shared('s1', 'A quiet hour before the day begins')]; await opens(1); expect(says().words).toContain('A quiet hour');
    HAS.shared = [shared('s2', 'Another hour')]; await everythingLooksAgain(); expect(world.container.textContent).not.toContain('A quiet hour');
    expect(says().words).toContain(A); expect(await all()).toContain('Another hour');
  });

  /* Review, the same day: a stand-in that the newest answer does not name was taken for one taken back. */
  const PATTERN = 'You keep the evening for one person.', EARLIER = 'You finish what others leave.', ASKS = 'Which evening would you keep?';
  const moved = { reaction: { kind: 'moved', at, days: [] } }, states = { states: { signalId: 's1', text: PATTERN, groundSaves: [] } };
  const reads = async (words: string) => { for (let dot = 0; dot < dots().length && !sentence().includes(words); dot += 1) await press(dot); expect(sentence()).toBe(words); return says().dot; };
  const comesBack = async () => { await check(); await looksAway(31_000); await settle(4); await check(); };
  it('a pattern under a question, read behind the first: a newer reading that does not name it leaves it', async () => {
    await opens(0, [row('a', A, 0, moved), row('q', ASKS, 1, states)]); const dot = await reads(PATTERN); expect(dot).toBeGreaterThan(0);
    lands([row('n', NEW, 0), row('q3', 'Which door?', 1)]); await comesBack(); expect([says().dot, sentence()]).toEqual([dot, PATTERN]);
  });
  it('an earlier line, read behind the first: a newer reading that offers others leaves it', async () => {
    await opens(0, [row('a', A, 0, { ...moved, also: [{ entryId: 'e1', text: EARLIER, groundSaves: [] }] }), row('c', C, 1)]); const dot = await reads(EARLIER); expect(dot).toBeGreaterThan(0);
    lands([row('n', NEW, 0, { also: [{ entryId: 'e2', text: 'You lend books twice.', groundSaves: [] }] }), row('q3', 'Which door?', 1)]); await comesBack(); expect([says().dot, sentence()]).toEqual([dot, EARLIER]);
  });
  it('one that stands first is asked for: named, it stays; no more named, it was taken back', async () => {
    HAS.standIns = { s1: { signalId: 's1', text: PATTERN, groundSaves: [] } };
    await opens(0, [row('q', ASKS, 0, states), row('q2', 'Whom would you call?', 1)]); await settle(20); expect(sentence()).toBe(PATTERN);
    lands([row('n', NEW, 0), row('q3', 'Which door?', 1)]); await comesBack(); expect(HAS.stands.at(-1), 'it was not asked for').toBe('s1'); expect(sentence()).toBe(PATTERN);
    HAS.standIns = {}; await comesBack(); expect(world.container.textContent).not.toContain(PATTERN); expect(sentence()).toBe(NEW);
  });
  it('their own words standing first stay, with a newer reading of the same saves here', async () => {
    const OWN = 'I keep it for my brother.';
    await opens(0, [row('q', ASKS, 0, { also: [{ entryId: 'e9', text: OWN, old: 'You keep it for someone.', groundSaves: [] }] }), row('q2', 'Whom would you call?', 1)]); await settle(20); expect(says().words).toContain(OWN);
    lands([row('n', NEW, 0), row('q3', 'Which door?', 1)]); await comesBack(); expect(says().words).toContain(OWN);
  });
  it('one that stands first stays, with a newest answer that has no line to carry it', async () => {
    await opens(0, [row('q', ASKS, 0, states), row('q2', 'Whom would you call?', 1)]); await settle(20); expect(sentence()).toBe(PATTERN);
    lands([]); await comesBack(); expect(sentence()).toBe(PATTERN);
  });
  const behindIt = (saves: unknown[]) => [row('a', A, 0, { ...moved, also: [{ entryId: 'e1', text: EARLIER, groundSaves: saves }] }), row('c', C, 1)];
  const save = (inspirationId: string) => ({ inspirationId, preview: 'Something', quote: null, attachments: [], savedAt: at });
  it('something else under the reading lost its support: the stand-in they read stays', async () => {
    await opens(0, behindIt([save('kept-3')])); await reads(EARLIER); HAS.changed = true; HAS.rows = [row('a', A, 0, moved)];
    await comesBack(); expect(sentence()).toBe(EARLIER);
  });
  it('what the stand-in itself rests on was deleted: it goes', async () => {
    await opens(0, behindIt([save('kept-3')])); await reads(EARLIER); HAS.changed = true; HAS.deleted = ['kept-3']; HAS.rows = [row('a', A, 0, moved)];
    await comesBack(); expect(world.container.textContent).not.toContain(EARLIER);
  });
  it('one that stands first in another language than the newest reading is not named, and stays', async () => {
    HAS.standIns = {}; await opens(0, [row('q', ASKS, 0, states), row('q2', 'Whom would you call?', 1)]); await settle(20); expect(sentence()).toBe(PATTERN);
    lands([row('n', '먼 길로 돌아가며 소리를 듣네요.', 0), row('q3', '어느 문으로 들어갈까요?', 1)]); await comesBack(); expect(HAS.stands.at(-1)).toBe('s1'); expect(sentence()).toBe(PATTERN);
  });
});

/* A few pages have an address of their own, and home is gone while they are open: coming back opened on the first line. */
describe('back from a page that took the place of home (/together, /lists, /days, /card)', () => {
  const back = async (there: () => void = () => undefined) => { world.unmount(); await wait(20_000); there(); await mount({ comesBack: true }); await settle(12); };
  it.each([0, 1, 2])('dot %i is the one that stood, with its words, its label and its place', async dot => {
    await mount(); await settle(12); await press(dot); const stood = says();
    await back(); expect(says()).toEqual(stood);
  });
  it('a newer reading came in between: the same, and what is new comes when they press', async () => {
    await mount(); await settle(12); await press(1); const stood = says(); lands([row('n', NEW, 0), row('m', C, 1)]);
    await back(); expect(says()).toEqual(stood);
    await press(0); expect(says().words).toContain(A); const all: string[] = []; for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); all.push(says().words!); }
    expect(all.join()).toContain(NEW);
  });
  it('the pair they were at', async () => {
    HAS.rows = two(); HAS.pair = pair(1); await mount(); await settle(12); await press(dots().length - 1); const stood = says(); expect(stood.words).toContain('Words of own-1');
    HAS.pair = null; await back(); expect(says()).toEqual(stood);
  });
  it('what was said of a save', async () => {
    HAS.late = { inspirationId: 'kept-2', text: 'Something 2', thought: 'A table keeps people late.' }; HAS.says = { phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null };
    await mount(); await settle(12); let at = 0; while (at < dots().length && !says().words!.includes('A table keeps')) { await press(at); at += 1; } const stood = says(); expect(stood.words).toContain('A table keeps');
    HAS.late = null; await back(); expect(says()).toEqual(stood);
  });
  it('a no is not said again, and nor is what they took back elsewhere', async () => {
    await mount(); await settle(12); await press(1); await settle(6);
    vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => ({ kind, at: new Date().toISOString(), days: [] }) as never);
    await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one[data-feel="no"]')!.click()); await settle(6); expect(vi.mocked(reactToLine)).toHaveBeenCalled();
    HAS.rows = [row('a', A, 0)]; await back(); expect(says().words).toContain(A);
    for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); expect(says().words).not.toContain(B); expect(says().words).not.toContain(C); }
  });
  it('a save made, changed or deleted there opens home anew', async () => {
    await mount(); await settle(12); await press(1); lands([row('n', NEW, 0)]);
    await back(() => invalidateSourceRequest('/api/inspirations/kept-1')); expect(says().words).toContain(NEW);
  });
  it('another day opens home anew', async () => {
    await mount(); await settle(12); await press(1); lands([row('n', NEW, 0)]);
    /* the world mounted again begins its clock again: they left it a day before */ later -= 86_400_000; await back();
    expect(says().words).toContain(NEW);
  });
});

const answers = () => vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => ({ kind, at: new Date(Date.now()).toISOString(), days: [] }) as never);
const to = async (words: string) => { for (let dot = 0; dot < dots().length && !says().words?.includes(words); dot += 1) await press(dot); expect(says().words).toContain(words); };
/** Every sentence seen from the moment they are back; `there`: what happened meanwhile, heard only then. */
const seenAfter = async (ms: number, there: () => void) => { const away = [vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'), vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)] as const;
  await event('visibilitychange', document); await wait(ms); there(); away[0].mockReturnValue('visible'); away[1].mockReturnValue(false);
  await event('visibilitychange', document); await event('focus'); return [...new Set([says().words ?? '', ...await seenIn(60, 100)])]; };
/** Every sentence seen while this passes. */
const seenIn = async (turns: number, ms = 500) => { const seen = new Set<string>(); for (let turn = 0; turn < turns; turn += 1) { await settle(1, ms); seen.add(says().words ?? ''); } return [...seen]; };

/* What the review of 2026-12-30 found: four ways it still changed with no press. */
describe('and not by itself either', () => {
  /* a frame is a second of the clock on the wall here for each fifth of one that a wait takes: these are 0, 2, 5 and 25 seconds */
  it.each([0, 400, 1_000, 5_000])('a later day come back to: one sentence and no second one, with the answer after %i ms', async delay => {
    await mount(); await settle(10); const seen = await seenAfter(2 * 86_400_000, () => { lands([row('n', NEW, 0)]); HAS.delay = delay; });
    expect(seen).toHaveLength(1);
    const all: string[] = []; for (let dot = 0; dot < Math.max(1, dots().length); dot += 1) { if (dots().length) await press(dot); all.push(says().words!); } expect(all.join()).toContain(NEW);
  });
  it('they said no to a pattern and pressed on: the reading that brings waits for a press', async () => {
    HAS.claims = [claim('c9', 'You keep old tools.')]; HAS.rows = [row('a', A, 0), row('b', B, 1)]; await mount(); await settle(10); await to('old tools');
    const no = [...world.container.querySelectorAll('button')].find(one => one.textContent!.includes('Not really'))!; expect(no).toBeTruthy();
    HAS.delay = 2_000; HAS.claims = []; lands([row('n', NEW, 0)]); await act(async () => no.click()); await settle(2);
    await to(B); const seen = await seenIn(60); expect(seen).toHaveLength(1); expect(seen[0]).toContain(B);
  });
  it.each([['their principle of the day is gone', 'one thing first'], ['last night’s line is gone', 'lights went']] as const)('a face is given to it, and then %s: the words stay', async (what, words) => {
    answers(); CHANGES[what]![0](); await mount(); await settle(10); await to(words); await settle(6);
    await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one')!.click()); await settle(5); expect(vi.mocked(reactToLine)).toHaveBeenCalled(); const was = says();
    CHANGES[what]![1](); await everythingLooksAgain(); expect(says().words).toBe(was.words);
  });
  it.each(['a dot is read', 'nothing is said'])('a save that set out before the page was closed is heard to have arrived, and %s', async how => {
    let arrived!: (receipt: unknown) => void, sends!: ReturnType<typeof useAuthoredSave>; HAS.sent = new Promise(done => { arrived = done; });
    const Page = () => { sends = useAuthoredSave({ scope: { accountId: 'owner', profileId: VIEWER_ID }, operation: 'inspiration', onResolved: () => undefined, onRemoved: () => undefined }); return null; };
    const closed = createRoot(document.createElement('div')); await act(async () => closed.render(<Page />));
    await act(async () => { expect(sends.start({ operation: 'inspiration', input: { text: 'A bench by the canal', visibility: 'private' } })).toBe(true); });
    /* the server had taken it, and this device had heard so, when the page went */
    const key = Object.keys(localStorage).find(one => one.includes(':pendingSave:'))!; await act(async () => closed.unmount());
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), acknowledged: { inspirationId: 'own-9', reflectionId: null, processing: null } }));
    if (how === 'nothing is said') HAS.rows = [];
    await mount(); await settle(10); if (how === 'a dot is read') await press(1); const was = says();
    HAS.says = { phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null };
    await act(async () => arrived({ operation: 'inspiration', inspirationId: 'own-9', reflectionId: null, processing: null }));
    if (how !== 'a dot is read') { await settle(1); expect(says().words).toContain('Saved'); return; }
    const seen = await seenIn(20); expect(seen).toEqual([was.words]); expect(dots().length, 'it was never said').toBeGreaterThan(was.of); await to('A table keeps');
  });
  it('a save another tab is sending waits here too: that it waits is not said over what is read', async () => {
    let sends!: ReturnType<typeof useAuthoredSave>; HAS.sent = new Promise(() => undefined);
    await mount(); await settle(10); await press(1); const was = says();
    const Page = () => { sends = useAuthoredSave({ scope: { accountId: 'owner', profileId: VIEWER_ID }, operation: 'inspiration', onResolved: () => undefined, onRemoved: () => undefined }); return null; };
    const tab = createRoot(document.createElement('div')); await act(async () => tab.render(<Page />)); await act(async () => { sends.start({ operation: 'inspiration', input: { text: 'A bench by the canal', visibility: 'private' } }); });
    await event('focus'); expect(await seenIn(20)).toEqual([was.words]); expect(Object.keys(localStorage).some(one => one.includes('utbox') || localStorage.getItem(one)!.includes('A bench by the canal')), 'it waits nowhere, so this proves nothing').toBe(true); await act(async () => tab.unmount());
  });
  it('a pattern comes to be asked about while they read a question of WAKA’s: the question stays, and nothing else asks', async () => {
    await mount(); await settle(10); await to(C); const was = says(); HAS.claims = [claim('c9', 'You keep old tools.')]; await everythingLooksAgain();
    expect(says().words).toBe(was.words); expect(world.container.textContent).not.toContain('old tools');
  });
});
/* What they did is answered late, and they have pressed on by then. */
describe('and not by a late answer to what they did before', () => {
  const after = (ms: number) => new Promise(done => setTimeout(done, ms));
  const button = (words: string) => [...world.container.querySelectorAll('button')].find(one => one.textContent!.includes(words))!;
  it.each(['Yes', 'Not really', 'Not really, and a reading comes of it'])('%s', async how => {
    HAS.claims = [claim('c9', 'You keep old tools.')]; HAS.rows = two(); await mount(); await settle(10); await to('old tools');
    HAS.verdict = after(3_000).then(() => { HAS.claims = []; if (how.includes('comes')) lands([row('n', NEW, 0)]); return {}; });
    await act(async () => button(how.split(',')[0]!).click()); await settle(1); await to(B); const was = says();
    expect(await seenIn(80)).toEqual([was.words]);
  });
  it('what was half typed waits in the bar when its sentence is read late, and a press opens it', async () => {
    keepTyped({ accountId: 'owner', profileId: VIEWER_ID }, 'save:kept-2', { text: 'Half of it' });
    HAS.says = after(6_000).then(() => ({ phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null }));
    await mount(); await settle(8); await press(1); const was = says(); expect(await seenIn(60)).toEqual([was.words]);
    const notice = button(en.worldAnswerKept); expect(notice, 'the words are nowhere').toBeTruthy();
    await act(async () => notice.click()); await settle(4); expect(says().words).toContain('A table keeps people late.');
    expect([...world.container.querySelectorAll<HTMLInputElement>('input, textarea')].map(one => one.value)).toContain('Half of it');
  });
  /* A guess is answered, and a reading comes before it is known that the answer did not go. */
  const GUESS = 'You leave before the end.', field = () => world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field');
  const write = (words: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), words); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
  const send = () => act(async () => world.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  const corrects = async () => { HAS.rows = []; HAS.guess = { id: 'g1', body: GUESS, inspirationIds: ['kept-1'], status: 'pending' }; await mount(); await settle(20); expect(says().words).toContain(GUESS);
    await act(async () => wayOn(world.container)!.click()); await settle(4); await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(4);
    await act(async () => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(one => one.textContent === en.worldReadingNotQuite)!.click()); await settle(4); expect(field()).toBeTruthy(); };
  it('a guess put right that did not go, with a reading come since: what is read stays, the bar says so, and a press gives the words back', async () => {
    await corrects(); let fails!: (reason: Error) => void; HAS.answered = new Promise((_, no) => { fails = no; }); await write('I leave when I am full.'); await send(); await settle(2);
    HAS.rows = [row('n', NEW, 0)]; await everythingLooksAgain(); await act(async () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(10); const was = says(); expect(was.words, 'no reading came, so this proves nothing').toContain(NEW);
    await act(async () => fails(new Error('500'))); expect(await seenIn(20)).toEqual([was.words]);
    const notice = button(en.worldFixedNotSaved); expect(notice, 'it failed in silence').toBeTruthy(); await act(async () => notice.click()); await settle(4);
    expect(says().words).toContain(GUESS); expect(field()?.value).toBe('I leave when I am full.');
    HAS.answered = Promise.resolve(); await send(); await settle(4); expect(says().words).toContain('I leave when I am full.');
  });
  it('one put right, and then another, before either is heard: what is being thought over is at a dot', async () => {
    HAS.late = { inspirationId: 'kept-2', text: 'Something 2', thought: 'A table keeps people late.' }; HAS.says = { phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null };
    HAS.answered = new Promise(() => undefined); await corrects(); await write('I leave when I am full.'); await send(); await settle(2);
    const row = () => [...document.querySelectorAll<HTMLButtonElement>('.waka-over button, .waka-over a')].find(one => one.textContent!.includes('Something 2'));
    await pressHomeBar(world.container, 'Inspirations'); await until(row); await act(async () => row()!.click()); await until(() => document.querySelector('.waka-note-open')); await settle(6);
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-note-bar--saved button')].find(one => one.textContent === en.worldReadingNotQuite)!.click()); await settle(6); expect(field()).toBeTruthy();
    await write('I keep people late.'); await send(); await settle(6); expect(says().words).toContain('I keep people late.');
    expect(dots().length, 'the first is at no dot').toBeGreaterThan(1); await press(1); expect(says().words).toContain(en.worldReadingRethinking.replace('…', '')); expect(says().words).toContain(GUESS);
  });
  /** A page's own code may still be on its way. */
  const until = async (there: () => unknown) => { for (let turn = 0; turn < 40 && !there(); turn += 1) { await vi.importActual('../src/lib/typed-since'); await settle(1); } };
  /* WORDS OUTLIVE THE PRESS (2026-12-31): Edit, Save, home, and only then the server refuses. */
  it.each(['the line itself', 'another'])('a line rewritten that did not go, left and with %s read: it stays, the bar says so, and one press opens the field with the words', async which => {
    const pageField = () => document.querySelector<HTMLTextAreaElement>('.waka-line-page textarea, .waka-over--line textarea'), inMenu = (words: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(one => one.textContent === words)!;
    await mount(); await settle(12); await act(async () => wayOn(world.container)!.click()); await settle(4);
    await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(4); await act(async () => inMenu(en.worldEditWording).click()); await until(pageField);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(pageField(), 'I am after quiet, not small.'); pageField()!.dispatchEvent(new Event('input', { bubbles: true })); });
    let fails!: (reason: Error) => void; HAS.reworded = new Promise((_, no) => { fails = no; });
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-over--line button')].find(one => one.textContent === en.worldSave)!.click()); await settle(2);
    await closeOverlay(world.container); await settle(6); expect(pageField(), 'still on its page').toBeNull();
    if (which === 'another') await press(1); const was = says(); expect(button(en.worldFixedNotSaved)).toBeUndefined();
    await act(async () => fails(new Error('500'))); expect(await seenIn(12)).toEqual([was.words]);
    const notice = button(en.worldFixedNotSaved); expect(notice, 'it failed in silence').toBeTruthy(); await act(async () => notice.click()); await until(pageField);
    expect(pageField()?.value).toBe('I am after quiet, not small.'); expect(button(en.worldFixedNotSaved)).toBeUndefined();
  });
  it.each(['before', 'after'])('a face that did not go %s the words: the bar says the words first, and the words still once the face is sent', async when => {
    const pageField = () => document.querySelector<HTMLTextAreaElement>('.waka-over--line textarea'), inMenu = (words: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(one => one.textContent === words)!;
    const face = async () => { await press(1); await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one')!.click()); await settle(4); await press(0); await settle(70); expect(button(en.feelFailedBehind), 'the face went, so this proves nothing').toBeTruthy(); };
    vi.mocked(reactToLine).mockImplementation(async () => { throw new Error('gone'); });
    HAS.rows = two(); await mount(); await settle(12); if (when === 'before') await face();
    await act(async () => wayOn(world.container)!.click()); await settle(4);
    await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(4); await act(async () => inMenu(en.worldEditWording).click()); await until(pageField);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(pageField(), 'I am after quiet, not small.'); pageField()!.dispatchEvent(new Event('input', { bubbles: true })); });
    let fails!: (reason: Error) => void; HAS.reworded = new Promise((_, no) => { fails = no; });
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-over--line button')].find(one => one.textContent === en.worldSave)!.click()); await settle(2);
    /* Refused as they press back: said on the page they are leaving, and to nobody. */
    if (when === 'before') { await act(async () => fails(new Error('500'))); await settle(2); await closeOverlay(world.container); } else { await closeOverlay(world.container); await settle(6); await act(async () => fails(new Error('500'))); await settle(12); await face().catch(() => undefined); }
    await settle(12); expect(button(en.worldFixedNotSaved), 'the words are behind the face').toBeTruthy(); expect(button(en.feelFailedBehind), 'two things at once').toBeUndefined();
  });
  it.each([['heard:kept-2:a:x', en.worldFixedNotSaved, '.waka-note-open, .jar-inspiration-composer, .waka-over'], ['people:c1', en.worldConversationNotSent, '[data-people-talk]'], [`peopleLine:${lineKey('')}`, en.worldWrittenNotSaved, '.waka-people, .waka-account'], ['peopleLine:x', en.worldFixedNotSaved, '.waka-people, .waka-account']])('%s did not go: a press on the bar leads to where it was typed', async (about, words, there) => {
    const ME = { accountId: 'owner', profileId: VIEWER_ID }; HAS.intro = { offerConsent: false, consent: { enabled: true, answered: true }, introduction: null, people: { offer: false, found: null } };
    await mount(); await settle(12); const was = says(); expect(document.querySelector(there)).toBeNull();
    keepTyped(ME, about, { text: 'My own words' }); await settle(2); expect(button(words), 'said of words only half typed').toBeUndefined();
    await act(async () => wordsDidNotGo(ME, about, 'My own words')); await settle(4); expect(says()).toEqual(was);
    await act(async () => button(words).click()); await until(() => document.querySelector(there)); expect(document.querySelector(there)).not.toBeNull();
  });
  it('what a press leads to is gone: put away, the bar says it no more', async () => {
    const ME = { accountId: 'owner', profileId: VIEWER_ID }, about = 'heard:kept-2:a:x'; HAS.deleted = ['kept-2']; await mount(); await settle(12);
    keepTyped(ME, about, { text: 'My own words' }); await act(async () => wordsDidNotGo(ME, about, 'My own words')); await settle(4);
    const away = button(en.worldFixedNotSaved).parentElement!.querySelector<HTMLButtonElement>('button:not(.waka-home-bar-notice-open)'); expect(away).toBeTruthy(); await act(async () => away!.click()); await settle(2);
    expect(button(en.worldFixedNotSaved)).toBeUndefined(); expect(readTyped(ME, about)?.text).toBe('My own words');
  });
  it('a week-old word of somebody else goes as home opens, with no reading to open on', async () => {
    const key = 'waka.profile:left:long-ago:typedAnswer:reword:x'; localStorage.setItem(key, JSON.stringify({ text: 'Theirs', at: 1 })); HAS.rows = []; await mount(); await settle(4); expect(localStorage.getItem(key)).toBeNull();
  });
  it('words half typed under a guess are not lost to a reading that comes', async () => {
    await corrects(); await write('I leave when'); const was = says(); HAS.rows = [row('n', NEW, 0)]; await everythingLooksAgain(); await settle(10);
    if (field()) { expect(says().words).toBe(was.words); expect(field()!.value).toBe('I leave when'); return; }
    const notice = button(en.worldAnswerKept); expect(notice, 'the words are nowhere').toBeTruthy(); await act(async () => notice.click()); await settle(4); expect(field()?.value).toBe('I leave when');
  });
  const keptUnder = async (about: string, words: string) => { keepTyped({ accountId: 'owner', profileId: VIEWER_ID }, about, { text: words }); HAS.rows = []; HAS.guess = { id: 'g1', body: GUESS, inspirationIds: ['kept-1'], status: 'pending' }; };
  const asks = async () => { await act(async () => wayOn(world.container)!.click()); await settle(4); await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(4);
    await act(async () => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(one => one.textContent === en.worldReadingNotQuite)!.click()); await settle(4); };
  it('words kept for a guess, then sent from its own page, are not offered again', async () => {
    await keptUnder(`guess:${lineKey(GUESS)}`, 'I leave when'); const guess = HAS.guess; HAS.guess = after(9_000).then(() => guess); HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' }; HAS.principles = [principle('p2', 'Finish one thing first.')];
    await mount(); await settle(20); await press(1); await settle(60); expect(button(en.worldAnswerKept), 'they were not kept, so this proves nothing').toBeTruthy();
    for (let dot = 0; !says().words!.includes(GUESS); dot += 1) await press(dot); await asks(); expect(field()?.value).toBe('I leave when'); await write('I leave when I am full.'); await send(); await settle(80);
    expect(button(en.worldAnswerKept)).toBeUndefined();
  });
  it('a guess put right that did not go, brought back from another line: the bubble says what the field answers', async () => {
    HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' }; HAS.principles = [principle('p2', 'Finish one thing first.')];
    await corrects(); let fails!: (reason: Error) => void; HAS.answered = new Promise((_, no) => { fails = no; }); await write('I leave when I am full.'); await send(); await settle(2);
    await press(1); await settle(10); const was = says(); expect(was.words, 'still on the guess, so this proves nothing').not.toContain(GUESS);
    await act(async () => fails(new Error('500'))); await settle(10); expect(says().words).toBe(was.words);
    await act(async () => button(en.worldFixedNotSaved).click()); await settle(6);
    expect(field()?.value).toBe('I leave when I am full.'); expect(says().words, 'the field answers one line and the bubble says another').toContain(GUESS);
  });
  it('what is kept for one is not offered under a field that is answering another', async () => {
    await keptUnder('save:kept-2', 'About the table'); HAS.says = after(6_000).then(() => ({ phase: 'ready', outcome: null, link: null, thought: 'A table keeps people late.', ask: null }));
    await mount(); await settle(60); expect(button(en.worldAnswerKept)).toBeTruthy(); await asks(); await write('About leaving'); expect(button(en.worldAnswerKept)).toBeUndefined();
  });
  it('a guess they are reading stays when a reading comes', async () => {
    HAS.rows = []; HAS.guess = { id: 'g1', body: GUESS, inspirationIds: ['kept-1'], status: 'pending' }; await mount(); await settle(20); const was = says(); expect(was.words).toContain(GUESS);
    HAS.rows = [row('n', NEW, 0)]; await everythingLooksAgain(); expect(says().words).toBe(was.words);
  });
});

/* ONLY BY THEIR PRESS, WHATEVER THE CLOCK DOES. A day of WAKA's begins at four in the morning; it opens when they come
   back to it on a later one and had not been with it for half an hour. */
/* A QUESTION IS NOT TAKEN FROM UNDER THEM (walked, 2026-12-31): a first save, a press of WAKA, "Got screenshots?" with its three
   answers, and a guess with its faces in the same place seconds later, 4 times of 4. */
describe('what stands in the first place with something to press', () => {
  const after = (ms: number) => new Promise(done => setTimeout(done, ms));
  const GUESS = { id: 'g1', body: 'You leave before the end.', inspirationIds: ['kept-1'], status: 'pending' };
  const pressable = () => [...world.container.querySelectorAll<HTMLElement>('.jar-char-bubble button, .waka-under button')].map(one => one.textContent);
  const STANDS: Record<string, readonly [saves: number, before: () => void, words: string]> = {
    'the ask for what they have elsewhere': [1, () => {}, 'Got screenshots'],
    'a pattern': [1, () => { HAS.claims = [claim('c1', 'You keep old tools.')]; }, 'old tools'],
    'a principle': [1, () => { HAS.principles = [principle('p1', 'Three makes one talk.', { proposed: true, heldSince: null })]; }, 'Three makes one talk'],
    'nothing to say, with one easy thing': [4, () => {}, en.worldNothingToSayToday],
  };
  const COMES: Record<string, () => void> = {
    'a guess': () => { HAS.guess = after(9_000).then(() => GUESS); },
    'a reading': () => { setTimeout(() => lands([row('n', NEW, 0)]), 9_000); },
    'a pattern': () => { setTimeout(() => { HAS.claims = [...HAS.claims, claim('c9', 'You come back for the light.')]; }, 9_000); },
    'a principle': () => { setTimeout(() => { HAS.principles = [...HAS.principles, principle('p9', 'Leave one thing undone.', { proposed: true, heldSince: null })]; }, 9_000); },
    'something for a list': () => { setTimeout(() => { HAS.shared = [shared('s1', 'A quiet hour before the day begins')]; }, 9_000); },
    'a film of the evening': () => { setTimeout(() => { HAS.film = true; }, 9_000); },
  };
  it.each(Object.keys(STANDS).flatMap(stands => Object.keys(COMES).map(comes => [stands, comes] as const)))('%s stands until they press, and then there is %s', async (stands, comes) => {
    const [saves, before, words] = STANDS[stands]!, all = FACTS.inspirations.splice(saves);
    if (saves > 1) rememberImportAnswer({ accountId: 'owner', profileId: VIEWER_ID }, 'not_now');
    try {
      HAS.rows = []; before(); COMES[comes]!(); await mount(); await settle(16); const was = says(), under = pressable(); expect(was.words, 'it does not stand, so this proves nothing').toContain(words); expect(under.length).toBeGreaterThan(0);
      for (let turn = 0; turn < 40; turn += 1) { await settle(1, 500); expect(says().words).toBe(was.words); expect(pressable()).toEqual(under); }
      await looksAway(4_000); await looksAway(31_000); await wait(35_000); await settle(4); await pressHomeBar(world.container, 'Inspirations'); await settle(3); await closeOverlay(world.container); await settle(6);
      expect(says().words).toBe(was.words); expect(pressable()).toEqual(under);
      if (comes !== 'a guess' && comes !== 'a reading') return;
      expect(dots(), 'no dot for what waits').toHaveLength(2); await press(1); await settle(4);
      expect(says().words).toContain(comes === 'a guess' ? GUESS.body : NEW); expect(says().dot).toBe(dots().length ? 0 : -1);
    } finally { FACTS.inspirations.push(...all); }
  });
  /* A save read late says these are days for asking nothing more. What stands is still theirs to answer; the days begin when they look away. */
  it.each(['Got screenshots', en.worldNothingToSayToday].flatMap(words => (['later', 'calm'] as const).map(kind => [words, kind] as const)))('“%s” stays when a save is heard late to be one for quiet days (%s)', async (words, kind) => {
    const all = FACTS.inspirations.splice(words === 'Got screenshots' ? 1 : 4); if (words !== 'Got screenshots') rememberImportAnswer({ accountId: 'owner', profileId: VIEWER_ID }, 'not_now');
    try {
      HAS.rows = []; COMES['a guess']!(); await mount(); await settle(60); const was = says(), under = pressable(); expect(was.words).toContain(words);
      await act(async () => heardStill(VIEWER_ID, kind, 1)); await settle(8); expect(says().words).toBe(was.words); expect(pressable()).toEqual(under);
      await looksAway(4_000); await settle(4); expect(says().words).toContain(kind === 'calm' ? 'I’m here.' : words);
    } finally { forgetStill(); FACTS.inspirations.push(...all); }
  });
  it.each(['WAKA', 'Not now'])('a guess that waits is said at a press of %s, and only then', async what => {
    const all = FACTS.inspirations.splice(1);
    try {
      HAS.rows = []; COMES['a guess']!(); await mount(); await settle(60); expect(says().words).toContain('Got screenshots');
      const press_ = what === 'WAKA' ? world.container.querySelector<HTMLButtonElement>('.jar-char-press')! : [...world.container.querySelectorAll<HTMLButtonElement>('.waka-under button')].find(one => one.textContent === what)!;
      await act(async () => press_.click()); await settle(8); expect(says().words).toContain(GUESS.body); expect(says().words).not.toContain('Got screenshots');
    } finally { FACTS.inspirations.push(...all); }
  });
});
describe('by the clock', () => {
  const HOUR = 3_600_000, zone = process.env.TZ;
  afterEach(() => { process.env.TZ = zone; if (zone === undefined) delete process.env.TZ; });
  /** Lets time pass until this o'clock, on a clock on the wall. */
  const until = async (hour: number, minute: number) => { const now = new Date(Date.now()), then = new Date(now); then.setHours(hour, minute, 0, 0); if (then <= now) then.setDate(then.getDate() + 1); await wait(then.getTime() - now.getTime()); await settle(2); };
  const reads = async (dot = 1) => { await press(dot); const was = says(); expect(was.words).toContain([A, B, C][dot]); return was; };

  it('midnight, reading the second, one glance away, back on the first (founder: "아니 2번째꺼 이거 읽는데 자꾸 1번으로 넘어가ㅡㅡ 그러지마.")', async () => {
    await mount(); await settle(10); await until(23, 58); await looksAway(1_000);
    const was = await reads(); await wait(180_000); await looksAway(1_000); await settle(5); expect(says()).toEqual(was);
  });
  it('nothing begins at midnight: read for an hour over it, and then a glance away', async () => {
    await mount(); await settle(10); await until(23, 20); await looksAway(1_000); const was = await reads(); lands([row('n', NEW, 0)]);
    await until(0, 20); await looksAway(1_000); await settle(6); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
  });
  it.each([[23, 59], [0, 1], [3, 59], [4, 1]])('at %i:%i, with a newer reading, a glance away and what was asked gone', async (hour, minute) => {
    HAS.rows = two(); HAS.pair = pair(1); HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' };
    await mount(); await settle(10); await until(hour, minute); await to(B); const was = says();
    lands([row('n', NEW, 0)]); HAS.pair = pair(2); HAS.night = null;
    for (let turn = 0; turn < 3; turn += 1) { await wait(100_000); await looksAway(turn * 20_000 + 1_000); await event('focus'); await settle(4); expect({ ...says(), of: 0 }, `${new Date(Date.now())}`).toEqual({ ...was, of: 0 }); }
  });
  it('at 4:01 they press another dot of those that stood, and it says what it said', async () => {
    await mount(); await settle(10); await reads(0); await press(2); const third = says(); await press(1); await until(3, 59); await press(1); lands([row('n', NEW, 0)]); await looksAway(1_000);
    await wait(120_000); await settle(3); await press(2); expect(says().words).toBe(third.words);
  });
  it('a night on the desk with nothing pressed: it stands until they come back, and then the day opens', async () => {
    await mount(); await settle(10); await until(23, 0); const was = await reads(); lands([row('n', NEW, 0)]);
    for (const [hour, minute] of [[23, 59], [0, 1], [3, 59], [4, 1], [6, 0]] as const) { await until(hour, minute); await event('focus'); await settle(3); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 }); }
    await looksAway(1_000); await settle(8); expect(says().words).toContain(NEW);
  });
  it('asleep for a day: the lid opens on the same words, and the day opens once they have been away', async () => {
    await mount(); await settle(10); const was = await reads(); lands([row('n', NEW, 0)]);
    await wait(24 * HOUR); await event('online'); await event('focus'); await settle(6); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
    await looksAway(24 * HOUR); await settle(8); expect(says().words).toContain(NEW); const next = await seenIn(12); expect(next).toHaveLength(1);
  });
  it.each([['east, into another day', 'Asia/Seoul', 'Pacific/Auckland'], ['west, back into yesterday', 'Asia/Seoul', 'America/Los_Angeles'], ['west and home again', 'Asia/Seoul', 'Pacific/Honolulu']])('a journey %s', async (how, from, there) => {
    process.env.TZ = from; await mount(); await settle(10); await until(how.startsWith('east') ? 2 : 9, 0); const was = await reads(); lands([row('n', NEW, 0)]);
    process.env.TZ = there; await wait(60_000); await looksAway(2_000); await settle(6); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
    if (!how.startsWith('east')) { await looksAway(HOUR); await settle(6); expect({ ...says(), of: 0 }, 'an earlier day is no later day').toEqual({ ...was, of: 0 }); }
    if (how.endsWith('again')) process.env.TZ = from;
    await looksAway(26 * HOUR); await settle(8); expect(says().words).toContain(NEW);
  });
  it('a clock set wrong and right again', async () => {
    await mount(); await settle(10); const was = await reads(); lands([row('n', NEW, 0)]);
    later -= 3 * 24 * HOUR; await looksAway(2_000); await settle(5); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
    later += 3 * 24 * HOUR; await looksAway(2_000); await settle(5); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
  });
  it('a page of its own over four in the morning', async () => {
    /* a world mounted again begins its clock again, where this is four in the morning: they left a minute before */
    process.env.TZ = 'Asia/Dubai'; await mount(); await settle(10); expect(new Date(Date.now()).getHours()).toBe(4); const was = await reads(); lands([row('n', NEW, 0)]);
    later -= 120_000; expect(new Date(Date.now()).getHours()).toBe(3); world.unmount(); await mount({ comesBack: true }); await settle(12); expect({ ...says(), of: 0 }).toEqual({ ...was, of: 0 });
  });
});
