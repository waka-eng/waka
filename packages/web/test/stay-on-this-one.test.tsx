// @vitest-environment jsdom
/**
 * THE THOUGHT ON SCREEN CHANGES ONLY BY THEIR PRESS (founder, 2026-12-30: "아니 2번째꺼 이거
 * 읽는데 자꾸 1번으로 넘어가ㅡㅡ 그러지마."). Everything that can change behind home's dots
 * is changed here, one by one, under somebody reading the second dot and the last.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): each source is the server's word, so it is given and
 * then changed by hand: `lib/data` (the reading and its next version), `lib/api` (the
 * patterns, the pair, what is said of a save, introductions, the guess),
 * `lib/api/principles`, `lib/season-film`, `lib/last-night`, `lib/notices` and
 * `useBroadcastFeed` of `lib/use-together-door`. `lib/api/top-of-mind` records the one
 * request a face makes. `lib/auth-context` is a signed-in owner, through
 * `helpers/render-home`, and `helpers/canvas-stub` stands in for drawing. Home, its dots
 * and what holds them are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, closeOverlay, dataMockFrom, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { keptOrder } from '../src/lib/stay-on-line';
import { forgetStill, heardStill } from '../src/lib/still-days';
import { reactToLine } from '../src/lib/api/top-of-mind';
import { ApiError } from '../src/lib/api/http';
import { invalidateSourceRequest } from '../src/lib/inspiration-snapshots';

const FACTS = vi.hoisted(() => ({ inspirations: Array.from({ length: 5 }, (_, i) => ({ id: `kept-${i}`, text: `Something ${i}`, daysAgo: i + 1 })) }));
const HAS = vi.hoisted(() => ({ standIns: null as null | Record<string, unknown>, stands: [] as Array<string | undefined>, before: {} as Record<string, unknown[]>, asked: [] as string[], newest: 0, down: false, deleted: [] as string[], version: 1, changed: false, rows: [] as unknown[], claims: [] as unknown[], principles: [] as unknown[], pair: null as unknown, late: null as unknown, says: { phase: 'none' } as unknown, intro: null as unknown,
  film: false, night: null as unknown, notices: false, shared: [] as unknown[] }));
const reading = vi.hoisted(() => () => ({ id: `r${HAS.version}`, version: HAS.version, reason: 'initial', createdMs: Date.now(), supportChanged: HAS.changed, entries: HAS.rows }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  /* As the server does: of the lines that stand in from elsewhere it promises to name one, the one it is asked for by `stands`. */
  loadTopOfMind: async (profile?: string) => { HAS.newest += 1; const now = reading(), { standingId } = await import('../src/lib/lines-read'), id = standingId(profile), named = id && HAS.standIns?.[id]; HAS.stands.push(id);
    return named ? { ...now, entries: (now.entries as Array<{ also?: unknown[] }>).map((one, index) => index ? one : { ...one, also: [named, ...(one.also ?? [])] }) } : now; }, loadTopOfMindVersion: async (id: string) => { HAS.asked.push(id); if (HAS.down) throw new Error('offline');
    return { ...reading(), id, ...(id === `r${HAS.version}` ? {} : { supportChanged: false, entries: HAS.before[id] ?? [] }) }; },
  loadInspiration: async (id: string) => { if (HAS.deleted.includes(id)) throw new ApiError({ status: 404, message: 'gone' }); return { id, preview: id, text: id, attachments: [], updatedMs: 1, capturedMs: 1 }; } }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: async () => null, listClaims: async () => ({ claims: HAS.claims, more: false }), fetchPrinciples: async () => HAS.principles,
  fetchPairToFind: async () => HAS.pair, fetchIntroductions: async () => HAS.intro, fetchUnsaidReaction: async () => HAS.late, fetchSaveReaction: async () => HAS.says, markReactionSaid: async () => undefined }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: async () => ({ principles: HAS.principles, status: { phase: 'ready', eligible: false } }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: vi.fn(async () => { throw Object.assign(new Error('gone'), { status: 404 }); }), reportReactionDay: async () => undefined, reportLineMet: async () => undefined, fetchPastThoughts: async () => ({ thoughts: [], next: null }) }));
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
  Object.assign(HAS, { standIns: null, stands: [], before: {}, asked: [], newest: 0, down: false, deleted: [], version: 1, changed: false, rows: three(), claims: [], principles: [], pair: null, late: null, says: { phase: 'none' }, intro: null, film: false, night: null, notices: false, shared: [] });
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
  'the pair is another': [() => { HAS.pair = pair(1); }, () => { HAS.pair = pair(2); }],
  'the pair is gone': [() => { HAS.pair = pair(1); }, () => { HAS.pair = null; }],
  'last night’s line is gone': [() => { HAS.night = { groupId: 'g', id: 'n1', body: 'You stayed until the lights went.', evening: '2026-10-01' }; }, () => { HAS.night = null; }],
  'the offer to be told is over': [() => { HAS.notices = true; }, () => { HAS.notices = false; }],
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
    HAS.pair = pair(1); await mount(); await settle(12); await press(1);
    lands([row('n', NEW, 0)]);
    await looksAway(31_000); await settle(4);
    expect(says().words, 'the server had not been heard, so this proves nothing').toContain(B);
    await act(async () => heardStill(VIEWER_ID, true)); await settle(4);
    expect(world.container.textContent).not.toContain(B); expect(world.container.textContent).not.toContain(A);
    expect(says().words).toContain(NEW); expect(dots()).toHaveLength(0);
    forgetStill();
  });
  it('their no: 아니야 stays to be taken back while they look at it, and is gone after a page, with the reading unchanged', async () => {
    await mount(); await settle(12); await press(1); await settle(6); /* the faces take no press while they come */
    vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => ({ kind, at: new Date().toISOString(), days: [] }) as never);
    const no = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-feel-one')].find(one => /^(No|Not)/i.test(one.textContent!.trim() || one.getAttribute('aria-label')!))!;
    expect(no, [...world.container.querySelectorAll('.waka-feel-one')].map(one => one.textContent).join()).toBeTruthy();
    await act(async () => no.click()); await settle(8); expect(says().words).toContain(B); expect(vi.mocked(reactToLine), 'the press never took').toHaveBeenCalled();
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
    await opens(1); await settle(6); /* the faces take no press while they come */ vi.mocked(reactToLine).mockImplementation(async (_id, _words, kind) => ({ kind, at: new Date().toISOString(), days: [] }) as never);
    await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-feel-one[data-feel="no"]')!.click()); await settle(6);
    HAS.rows = [row('a', A, 0), row('c', C, 1)]; await check(2);
    expect(sentence()).toBe(B); expect(world.container.querySelector('.waka-felt')).not.toBeNull();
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
    HAS.pair = pair(1); await opens(3); expect(says().words).toContain('Words of own-1');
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
    HAS.pair = pair(1); await mount(); await settle(12); await press(dots().length - 1); const stood = says(); expect(stood.words).toContain('Words of own-1');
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

