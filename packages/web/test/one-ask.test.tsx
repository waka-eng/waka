// @vitest-environment jsdom
/**
 * HOME NEVER ASKS TWO THINGS AT ONCE: who sees what on each dot (2026-12-30).
 *
 * Each question was given its own rule for when it stands, so a new one stood beside the
 * others until somebody filmed both. The table below is home as a whole: what is waiting,
 * and every dot in order. A row may hold one question at most, and a feature that brings
 * a new one adds its rows here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): what is waiting is the server's word, so it is given
 * by `lib/data` (the reading), `lib/api` (the guess, the patterns, a pair, somebody to agree
 * to), `lib/api/principles` and `lib/api/brought-back`; `lib/season-film`, `lib/home-screen` and `lib/notices`
 * say whether their offers stand, and `useBroadcastFeed` of `lib/use-together-door` what came in for a list. `lib/auth-context` is a signed-in owner, through
 * `helpers/render-home`, and `helpers/canvas-stub` stands in for drawing. Whether WAKA rests
 * is told to the shipped `lib/resting`. Home, its dots and every rule are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import en from '../src/lib/i18n/messages/en-US.json';
import { heardResting } from '../src/lib/resting';

const FACTS = vi.hoisted(() => ({ inspirations: Array.from({ length: 8 }, (_, i) => ({ id: `kept-${i}`, text: `Something ${i}`, daysAgo: i + 1 })) }));
const HAS = vi.hoisted(() => ({ entries: [] as unknown[], hunch: null as unknown, claims: [] as unknown[], principles: [] as unknown[], back: null as unknown, pair: null as unknown, intro: null as unknown, shared: [] as unknown[], late: null as unknown, says: { phase: 'none' } as unknown, film: false, notices: false, homeScreen: null as 'steps' | null }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: HAS.entries }) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: async () => HAS.hunch, listClaims: async () => ({ claims: HAS.claims, more: false }), fetchPrinciples: async () => HAS.principles,
  fetchPairToFind: async () => HAS.pair, fetchIntroductions: async () => HAS.intro, fetchUnsaidReaction: async () => HAS.late, fetchSaveReaction: async () => HAS.says, markReactionSaid: async () => undefined }));
vi.mock('../src/lib/use-together-door', async original => ({ ...await original<typeof import('../src/lib/use-together-door')>(),
  useBroadcastFeed: () => ({ shared: HAS.shared, archived: [], settled: true, heard: true, refresh: () => undefined, markSavedLocally: () => undefined }) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: async () => ({ principles: HAS.principles, status: { phase: 'ready', eligible: false } }) }));
vi.mock('../src/lib/api/brought-back', async original => ({ ...await original<typeof import('../src/lib/api/brought-back')>(),
  fetchBroughtBack: async () => HAS.back, reportBroughtShown: async () => undefined }));
vi.mock('../src/lib/season-film', async original => ({ ...await original<typeof import('../src/lib/season-film')>(), useSeasonFilmOffer: () => ({ offered: HAS.film, answered: () => undefined }) }));
vi.mock('../src/lib/notices', async original => ({ ...await original<typeof import('../src/lib/notices')>(), useNoticesOffer: () => HAS.notices }));
vi.mock('../src/lib/home-screen', async original => ({ ...await original<typeof import('../src/lib/home-screen')>(), useHomeScreenOffer: () => HAS.homeScreen }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<typeof import('../src/lib/auth-context')>(),
  useOptionalAuth: () => ({ status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, type: 'human', name: 'Owner', preferredLocale: 'en-US' } }) }));

const SAID = { list: 'A quiet hour before the day begins.', save: 'A table keeps people late.', reading: 'You are after small rooms.', guess: 'You keep places with one other person in them.', pattern: 'You go the long way for a sound.', principle: 'Three is where a dinner turns into one talk.', month: 'A bench by the canal.', question: 'Who do you ring first when a day ends early?' };
const at = '2026-10-01T00:00:00.000Z';
const WAITS = {
  reading: () => { HAS.entries = [{ id: 'e1', type: 'pattern', body: SAID.reading, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 }]; },
  /* a line of the reading that is itself a question */
  question: () => { HAS.entries = [...HAS.entries, { ...HAS.entries[0] as object, id: 'e2', body: SAID.question, sortOrder: 1 }]; },
  'question alone': () => { WAITS.reading(); HAS.entries = [{ ...HAS.entries[0] as object, body: SAID.question }]; },
  guess: () => { HAS.hunch = { id: 'h1', body: SAID.guess, inspirationIds: ['kept-1'], status: 'pending', asks: [], chatId: null }; },
  pattern: () => { HAS.claims = [{ id: 'c1', statement: SAID.pattern, statementRevision: '1', status: 'emerging', confidence: 24, evidenceCount: 1, locked: false, unsupported: false, sharedGroupIds: [], lastEvidenceAt: at, createdAt: at, from: [] }]; },
  principle: () => { HAS.principles = [{ id: 'p1', statement: SAID.principle, statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 0, locked: false, heldSince: null, conflictsWithId: null, citedSignals: [], createdAt: at, proposed: true }]; },
  month: () => { HAS.back = { kind: 'stayed', groupId: 'g', items: [{ id: 'kept-3', words: SAID.month, savedAt: at, answer: null }] }; },
  week: () => { HAS.back = { kind: 'week', groupId: 'g', items: [], reading: null }; },
  'week read': () => { HAS.back = { kind: 'week', groupId: 'g', items: [], reading: { id: 'w1', body: 'You kept what people said late.', verdict: null, novelty: null } }; },
  consent: () => { HAS.intro = { available: true, consent: { enabled: false, answered: false }, offerConsent: true, introduction: null }; },
  pair: () => { const one = (id: string, words: string) => ({ id, words, photoId: null, savedAt: at }), lit = [{ text: 'Something', on: true }];
    HAS.pair = { own: one('kept-0', 'Something 0'), pair: { save: { ...one('kept-1', 'Something 1'), lit, ownLit: lit }, why: 'Both are about staying.' }, other: one('kept-2', 'Something 2'), asks: [] }; },
  /* yesterday's save, and what WAKA said of it: the guess of the day is that same sentence */
  'guess of a save': () => { WAITS.guess(); WAITS['said of a save'](); HAS.says = { phase: 'ready', outcome: null, link: null, thought: SAID.guess, ask: null }; HAS.late = { inspirationId: 'kept-2', text: 'Something 2', thought: SAID.guess }; },
  'said of a save': () => { HAS.late = { inspirationId: 'kept-2', text: 'Something 2', thought: SAID.save }; HAS.says = { phase: 'ready', outcome: null, link: null, thought: SAID.save, ask: null }; },
  list: () => { HAS.shared = [{ id: 's1', listId: 'l', listTitle: 'Talk', groupId: 'g', groupName: 'Tuesday group', position: 0, kind: 'text', body: SAID.list, secondaryText: null, attribution: null, url: null, revision: 1, saveTimes: 0, publishedAt: at, dismissedAt: null }]; },
  film: () => { HAS.film = true; },
  notices: () => { HAS.notices = true; },
  'home screen': () => { HAS.homeScreen = 'steps'; },
  resting: () => heardResting(VIEWER_ID, true),
  'quiet 48 h': () => undefined,
} as const;
type Waits = keyof typeof WAITS;

/** What a dot says, by its words. One that ends in "?" waits for an answer. */
const NAMES: readonly (readonly [string, string])[] = [
  [SAID.reading, 'reading'], [SAID.question, 'question?'], [SAID.guess, 'guess'], [SAID.save, 'said of a save'], [SAID.list, 'list'], [SAID.pattern, 'pattern?'], [SAID.principle, 'principle?'], [SAID.month, 'month?'],
  [en.backWeekHomeAsk, 'week?'], ['You kept what people said late.', 'week read?'], [en.pairAsk, 'pair?'], [en.noticesTell, 'notices?'], [en.homeScreenGives, 'home screen?'], [en.filmOffer, 'film?'], [en.wakaRests, 'rests'], [en.topOfMindNotYet, 'too soon'], [en.worldNothingToSayToday, 'nothing today'],
];
let world: MountedWorld | undefined;
const settle = async (turns = 8) => { for (let turn = 0; turn < turns; turn += 1) { await world!.step(60); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); await new Promise(done => setImmediate(done)); } };
const line = (words: string) => words.replace(/\s+/g, ' ');
const says = () => { const all = line([...world!.container.querySelectorAll('.jar-char-bubble')].map(one => one.textContent).join(' '));
  return NAMES.find(([words]) => all.includes(line(words)))?.[1] ?? (all.includes(en.kindAsks) ? `asks? ${all}` : all); };
const everyDot = async (waits: readonly Waits[]) => {
  for (const one of waits) WAITS[one]();
  /* who is at the door is a piece of its own; a slow machine brings it after the dots are counted */
  if (waits.includes('consent')) await import('../src/components/IntroductionVisit');
  world = await mountWorld(FACTS, { still: waits.includes('quiet 48 h') }); await settle(14);
  const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
  if (!dots().length) return [says()];
  const seen: string[] = [];
  for (let turn = 0; turn < dots().length; turn += 1) { await act(async () => dots()[turn]!.click()); await settle(5); seen.push(says()); }
  return seen;
};
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Object.assign(HAS, { entries: [], hunch: null, claims: [], principles: [], back: null, pair: null, intro: null, shared: [], late: null, says: { phase: 'none' }, film: false, notices: false, homeScreen: null }); heardResting(VIEWER_ID, false);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; heardResting(VIEWER_ID, false); vi.useRealTimers(); });
vi.setConfig({ testTimeout: 90_000 });

/* waiting → every dot, in order */
const TABLE: readonly (readonly [readonly Waits[], readonly string[]])[] = [
  [[], ['nothing today']],
  [['pattern'], ['pattern?']],
  [['principle'], ['principle?']],
  [['month'], ['month?']],
  [['pattern', 'month'], ['month?']],
  [['principle', 'month'], ['month?']],
  [['principle', 'pattern'], ['principle?']],
  [['guess', 'pattern'], ['guess', 'pattern?']],
  [['guess', 'principle'], ['guess', 'principle?']],
  [['guess', 'principle', 'notices'], ['guess', 'principle?']],
  [['guess', 'pattern', 'month'], ['guess', 'month?']],
  [['guess', 'principle', 'pattern', 'month'], ['guess', 'month?']],
  [['reading', 'pattern'], ['reading', 'pattern?']],
  [['reading', 'principle'], ['reading', 'principle?']],
  [['reading', 'principle', 'pattern'], ['reading', 'principle?']],
  [['reading', 'month'], ['reading', 'month?']],
  [['reading', 'principle', 'pattern', 'month'], ['reading', 'month?']],
  [['resting'], ['rests']],
  [['resting', 'pattern'], ['pattern?']],
  [['resting', 'pattern', 'month'], ['rests', 'month?']],
  [['resting', 'principle', 'month'], ['rests', 'month?']],
  [['resting', 'reading', 'principle', 'month'], ['reading', 'month?']],
  [['week'], ['week?']],
  [['resting', 'week'], ['rests']],
  [['resting', 'week', 'pattern'], ['pattern?']],
  [['resting', 'week read'], ['rests', 'week read?']],
  [['quiet 48 h', 'guess', 'principle', 'pattern', 'month'], ['I’m here.']],
  [['quiet 48 h', 'reading', 'principle', 'pattern', 'month'], ['I’m here.']],
  [['reading', 'pair'], ['reading', 'pair?']],
  [['reading', 'month', 'pair'], ['reading', 'month?']],
  [['reading', 'month', 'notices'], ['reading', 'month?']],
  /* an offer asks too */
  [['reading', 'notices'], ['reading', 'notices?']],
  [['reading', 'pattern', 'notices'], ['reading', 'pattern?']],
  [['reading', 'principle', 'notices'], ['reading', 'principle?']],
  [['reading', 'home screen'], ['reading', 'home screen?']],
  [['reading', 'home screen', 'notices'], ['reading', 'home screen?']],
  [['reading', 'pattern', 'home screen'], ['reading', 'pattern?']],
  [['reading', 'film', 'pattern', 'notices'], ['reading', 'film?']],
  [['pattern', 'notices'], ['pattern?']],
  [['principle', 'notices'], ['principle?']],
  [['guess', 'pattern', 'notices'], ['guess', 'pattern?']],
  /* the pair is a question too, and waits for the others */
  [['reading', 'pattern', 'pair'], ['reading', 'pattern?']],
  [['reading', 'principle', 'pair'], ['reading', 'principle?']],
  [['reading', 'pair', 'notices'], ['reading', 'pair?']],
  [['reading', 'pair', 'home screen'], ['reading', 'pair?']],
  [['reading', 'film', 'pair'], ['reading', 'film?']],
  [['guess', 'pattern', 'pair'], ['guess', 'pattern?']],
  [['pattern', 'pair'], ['pattern?']],
  [['pair'], ['nothing today', 'pair?']],
  /* a reading of questions alone: none of them is first */
  [['question alone'], ['too soon', 'question?']],
  [['question alone', 'pattern'], ['too soon', 'pattern?']],
  [['question alone', 'principle', 'month'], ['too soon', 'month?']],
  [['question alone', 'pair', 'notices'], ['too soon', 'question?']],
  /* a line behind that asks is one of the asks */
  [['reading', 'question'], ['reading', 'question?']],
  [['reading', 'question', 'pattern'], ['reading', 'pattern?']],
  [['reading', 'question', 'principle', 'notices'], ['reading', 'principle?']],
  [['reading', 'question', 'film'], ['reading', 'film?']],
  [['reading', 'question', 'month'], ['reading', 'month?']],
  [['reading', 'question', 'pair'], ['reading', 'question?']],
  [['reading', 'question', 'notices'], ['reading', 'question?']],
  [['reading', 'question', 'home screen'], ['reading', 'question?']],
];
/* THE FIRST ONE IS THEIR OWN (founder, 2026-12-30: "the first one should always say top of mind"). */
const OWN_FIRST: typeof TABLE = [
  [['reading', 'list'], ['reading', 'list']],
  [['guess', 'list'], ['guess', 'list']],
  [['guess of a save', 'list'], ['guess', 'list']],
  [['said of a save', 'list'], ['said of a save', 'list']],
  [['said of a save'], ['said of a save']],
  [['said of a save', 'pattern'], ['said of a save', 'pattern?']],
  [['said of a save', 'principle'], ['said of a save', 'principle?']],
  [['said of a save', 'principle', 'notices'], ['said of a save', 'principle?']],
  [['said of a save', 'notices'], ['said of a save', 'notices?']],
  [['said of a save', 'month'], ['said of a save', 'month?']],
  [['said of a save', 'resting'], ['said of a save', 'rests']],
  [['pattern', 'list'], ['pattern?', 'list']],
  [['list'], ['list']],
  [['guess of a save', 'list', 'month'], ['guess', 'list', 'month?']],
];
it.each(OWN_FIRST.map(([waits, dots]) => [waits.join(' + '), waits, dots] as const))('what came in from others is behind their own: %s', async (_, waits, dots) => { expect(await everyDot(waits)).toEqual(dots); });
it('that there is nothing to say stays while it is read; what came in meanwhile is a dot, and takes the place at their press', async () => {
  expect(await everyDot([])).toEqual(['nothing today']); await settle(20);
  WAITS.list(); await world!.rerender(); await settle(4); expect(says(), 'it went from under them').toBe('nothing today');
  const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')]; expect(dots()).toHaveLength(2);
  await act(async () => dots()[1]!.click()); await settle(5); expect(says()).toBe('list'); expect(dots().length).toBeLessThan(2);
});
describe('what is waiting, and what each dot says', () => {
  it.each(TABLE.map(([waits, dots]) => [waits.join(' + ') || 'nothing', waits, dots] as const))('%s', async (_, waits, dots) => {
    expect(dots.filter(one => one.includes('?')).length, 'the table itself holds two questions').toBeLessThan(2);
    expect(await everyDot(waits)).toEqual(dots);
  });
  it('somebody to agree to waits for what is brought back, and comes when nothing is', async () => {
    const both = await everyDot(['reading', 'consent', 'month']); expect(both).toEqual(['reading', 'month?']);
    world!.unmount(); HAS.back = null;
    const alone = await everyDot(['reading', 'consent', 'pattern']); expect(alone).toHaveLength(2); expect(alone[1]).toMatch(/^asks\?/);
    world!.unmount(); HAS.entries = []; HAS.claims = [];
    const guessed = await everyDot(['guess', 'consent']); expect(guessed).toHaveLength(2); expect(guessed[0]).toBe('guess');
  });
  it('the film of the evening goes before that evening’s own', async () => {
    const seen = await everyDot(['reading', 'film', 'month']); expect(seen).toEqual(['reading', 'film?']);
  });
});
