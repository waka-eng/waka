// @vitest-environment jsdom
/**
 * THE FIRST BUBBLE IS ALWAYS THE TOP OF MIND (founder, 2026-12-29: "I feel like the
 * first one should always say top of mind and then show the top of mind").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (three
 * saves and the reading each case is about) and `lib/api` (the verbs a mounted world
 * asks for, the save just made and what WAKA says of it, and the one report a press
 * makes); `lib/api/top-of-mind`'s "this line was seen" and `lib/api/principles`' read;
 * `lib/week-outbox`'s news that a waiting save landed; `lib/auth-context` (a signed-in
 * owner, in each language) and the canvas (`helpers/canvas-stub`). The choice, the
 * page, the dots and the bubble are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { wayOn } from './helpers/under-waka';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createFeedback, fetchSaveReaction, fetchUnsaidReaction, listClaims, markReactionSaid } from '../src/lib/api';
import { reportLineMet } from '../src/lib/api/top-of-mind';
import type { Entry } from '../src/lib/data';
import { t } from '../src/lib/locales';
import { openingDay } from '../src/lib/opening-day';
import { lineMark } from '../src/lib/line-mark';
import { homeLines } from '../src/lib/home-lines';
import { asksOrOffers } from '../src/lib/line-asks';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'choir', text: 'The small choir sounded better than the big one.', daysAgo: 1 },
  { id: 'kitchen', text: 'Cooked for three and nobody left until midnight.', daysAgo: 9 },
  { id: 'bench', text: 'A bench by the canal, one other person on it.', daysAgo: 30 },
] }));
const STATE = vi.hoisted(() => ({ locale: 'en-US', entries: [] as unknown[], principles: [] as unknown[], introductions: null as unknown, outbox: null as null | ((news: unknown) => void), wait: null as Promise<never> | null, asked: 0 }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMindVersion: async () => STATE.wait ?? { id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: true, entries: STATE.entries },
  loadTopOfMind: async () => { STATE.asked += 1; return STATE.wait ?? ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: true, entries: STATE.entries }); } }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: STATE.principles, status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/week-outbox', async original => ({ ...await original<typeof import('../src/lib/week-outbox')>(), watchOutbox: (tell: (news: unknown) => void) => { STATE.outbox = tell; return () => {}; } }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchIntroductions: vi.fn(async () => STATE.introductions),
  fetchHunch: vi.fn(async () => null), createFeedback: vi.fn(async () => ({ id: 'f' })), fetchPrinciples: vi.fn(async () => STATE.principles), listClaims: vi.fn(async () => ({ claims: [], more: false })),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })), fetchUnsaidReaction: vi.fn(async () => null), markReactionSaid: vi.fn(async () => undefined),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  createInspiration: vi.fn(async (input: { text: string }) => made('new-save', input.text)) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = () => ({ status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: STATE.locale }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: session, useAuth: session };
});
const made = (id: string, text: string) => ({ id, profileId: 'profile-viewer', text, kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

/** One language's reading: two that ask, one that states, and the pattern under the first. */
const SAYS = {
  'en-US': { label: 'Top of Mind', ask: 'What if you sang to four people first?', offer: 'Try setting the table before you ask who is free.', states: 'You are after rooms small enough to hear one person.',
    pattern: 'I feel most at home in a room with few people.', plain: 'It’s too soon to say it in one line. I’m still reading.', kept: 'A small table keeps people late.', other: 'Three is where a dinner turns into one talk.' },
  'ko-KR': { label: '요즘 드는 생각', ask: '네 명 앞에서 먼저 불러 보면 어때요?', offer: '누가 오는지 묻기 전에 상부터 차려 봐요.', states: '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.',
    pattern: '사람이 적은 방이 제일 편하다고 생각해요.', plain: '아직 한마디로 말하기는 일러요. 더 읽어 보고 있어요.', kept: '작은 식탁은 사람을 늦게까지 붙잡아 둬요.', other: '셋이면 저녁이 대화 하나로 모여요.' },
} as const;
type Locale = keyof typeof SAYS;
const PRINCIPLE = { id: 'p1', statement: '', statementRevision: '1', type: 'maxim', state: 'held', origin: 'declared', rank: 0, locked: true, heldSince: '2026-12-26T00:00:00Z', conflictsWithId: null, citedSignals: [], createdAt: '2026-12-26T00:00:00Z' };
const cite = (id: string, statement: string, more = {}) => ({ id, statement, answered: false, locked: false, contested: false, ...more });
const ground = (id: string, preview: string) => ({ inspirationId: id, preview, quote: null, attachments: [], savedAt: '2026-12-20T10:00:00.000Z' });
const entry = (id: string, body: string, sortOrder: number, more = {}): Entry => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1, ...more }) as Entry;
const states = (locale: Locale) => ({ states: { signalId: 'signal-room', text: SAYS[locale].pattern, groundSaves: [ground('bench', 'A bench by the canal, one other person on it.')] }, citedSignals: [cite('signal-room', SAYS[locale].pattern)] });

let world: MountedWorld | undefined, seen: { mockReturnValue: (state: 'hidden' | 'visible') => unknown };
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); STATE.principles = []; STATE.introductions = null; STATE.wait = null; STATE.asked = 0; seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  for (const mock of [createFeedback, reportLineMet, markReactionSaid]) vi.mocked(mock).mockClear();
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null); vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 8, ms = 100) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const open = async (locale: Locale, entries: Entry[]) => { Object.assign(STATE, { locale, entries }); world = await mountWorld(FACTS); await settle(); };
const label = () => world!.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent ?? null;
const words = () => world!.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent ?? null;
const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const at = () => dots().findIndex(one => one.getAttribute('aria-current') === 'true');
const press = async (dot: number) => { await act(async () => dots()[dot]!.click()); await settle(); };
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
/** Home stands on its first dot, which is named and says exactly this. */
const first = (locale: Locale, says: string) => { expect([at() <= 0, label(), words()]).toEqual([true, SAYS[locale].label, says]); };
async function save(locale: Locale) {
  await pressHomeBar(world!.container, locale === 'ko-KR' ? '영감 저장' : 'New inspiration'); await settle(3);
  const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Four of us and one lamp.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle(3); await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
}

/** Every line says what kind it is, by what its own words do (founder, 2026-12-30). */
const SAYS_KIND = { 'en-US': { ask: 'A question for you', offer: 'Something to try', kept: 'From what you saved' }, 'ko-KR': { ask: '생각해 볼 질문', offer: '한번 해 볼 것', kept: '저장한 걸 보고 든 생각' } } as const;
describe.each<Locale>(['en-US', 'ko-KR'])('the first dot is named, and states (%s)', locale => {
  const S = SAYS[locale];
  const questions = (more = {}) => [entry('ask', S.ask, 0, more), entry('offer', S.offer, 1)];

  /* The founder, 2026-12-30, of one in the old form behind the first: what they disliked first they dislike second. */
  it('a line said the old way is not shown behind the first, never rises to first, and keeps the first place it has', async () => {
    await open(locale, [entry('states', S.states, 0), entry('old', S.kept, 1, { notBehind: true }), entry('ask', S.ask, 2)]);
    first(locale, S.states); expect(dots()).toHaveLength(2); await press(1); expect(words()).toBe(S.ask);
    const old = entry('old', S.kept, 1, { notBehind: true }), state = entry('states', S.states, 0), read = (body: string) => body === S.states ? '2026-12-01' : null;
    expect(homeLines([state, old], read)).toMatchObject({ first: { body: S.states }, behind: [], allRead: true });
    expect(homeLines([{ ...old, notBehind: undefined }, state], read).first!.body, 'any other takes its turn').toBe(S.kept);
    /* The first of the reading, whatever its form, and the one that already stands on this device. */
    expect(homeLines([{ ...old, sortOrder: 0 }, { ...state, sortOrder: 1 }])).toMatchObject({ first: { body: S.kept }, behind: [{ body: S.states }] });
    expect(homeLines([old]).first!.body).toBe(S.kept);
    expect(homeLines([state, old], read, row => row.id === 'old').first!.body).toBe(S.kept);
  });
  it('with only questions, it is the pattern the first was written from, and each question is a dot behind it', async () => {
    await open(locale, questions(states(locale)));
    first(locale, S.pattern); expect(dots()).toHaveLength(3);
    /* The Korean one holds something out ("…면 어때요?"), and is called that (2026-12-30). */
    await press(1); expect([label(), words()]).toEqual([locale === 'ko-KR' ? SAYS_KIND[locale].offer : SAYS_KIND[locale].ask, S.ask]);
    await press(2); expect([label(), words()]).toEqual([SAYS_KIND[locale].offer, S.offer]);
  });
  it('with only questions and no pattern that can be said, it says so plainly, and leads nowhere', async () => {
    await open(locale, questions({ states: null }));
    first(locale, S.plain); expect(dots()).toHaveLength(3);
    expect(wayOn(world!.container)).toBeNull();
    await settle(30); expect(vi.mocked(reportLineMet), 'words that are not a line of theirs were reported as one').not.toHaveBeenCalled();
  });
  it('with nothing under the questions either, it is a line of an earlier reading, or a principle they said yes to', async () => {
    await open(locale, questions({ states: { entryId: 'old-line', text: S.states, groundSaves: [ground('bench', 'A bench by the canal, one other person on it.')] } }));
    first(locale, S.states); expect(dots()).toHaveLength(3);
    world!.unmount(); STATE.principles = [{ ...PRINCIPLE, statement: S.other }];
    await open(locale, questions({ states: { principleId: 'p1', text: S.other, groundSaves: [] } }));
    /* Theirs, so it has their name for it and not WAKA's (2026-12-30). */
    expect([at() <= 0, label(), words()]).toEqual([true, locale === 'ko-KR' ? '내 원칙' : 'My principle', S.other]); expect(dots(), 'the principle is said twice').toHaveLength(3);
  });
  it('a question they pinned is the first of those behind, never the first', async () => {
    await open(locale, [entry('ask', S.ask, 1, { pinned: true, ...states(locale) }), entry('states', S.states, 0)]);
    first(locale, S.states); await press(1); expect(words()).toBe(S.ask);
    world!.unmount(); await open(locale, [entry('offer', S.offer, 0), entry('ask', S.ask, 1, { pinned: true, ...states(locale) })]);
    first(locale, S.pattern); await press(1); expect(words()).toBe(S.ask);
  });
  it('after a save, what WAKA says of it is on screen, and its dot is behind', async () => {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: S.kept, ask: null });
    await open(locale, [entry('states', S.states, 0), entry('ask', S.ask, 1)]);
    await save(locale); await settle(8, 400);
    expect([at(), label(), words()]).toEqual([1, SAYS_KIND[locale].kept, S.kept]);
    await settle(60, 500); expect(words(), 'it went by itself').toBe(S.kept);
    await press(0); first(locale, S.states);
    await press(1); expect(words()).toBe(S.kept);
  });
  it('a waiting save that lands by itself leaves the first line standing', async () => {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: S.other, ask: null });
    vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'bench', text: 'A bench.', link: null, thought: S.kept, ask: null, before: true });
    await open(locale, [entry('states', S.states, 0), entry('ask', S.ask, 1)]);
    first(locale, S.states);
    for (const news of [{ kind: 'landed', made: made('was-waiting', 'Waited.') }, { kind: 'rested', newest: made('was-waiting', 'Waited.') }]) { await act(async () => STATE.outbox!({ scope: { accountId: 'account-1', profileId: VIEWER_ID }, ...news })); await settle(); }
    await settle(20, 400);
    first(locale, S.states);
    await press(1); expect(words()).toBe(S.kept);
    await press(3); expect(words()).toBe(S.other);
  });
  it.each([['the next day', { before: true }], ['the same day', {}]])('%s opens on it, with what they have not seen as the next dot', async (_when, more) => {
    vi.mocked(fetchUnsaidReaction).mockResolvedValue({ inspirationId: 'bench', text: 'A bench.', link: null, thought: S.kept, ask: null, ...more });
    await open(locale, [entry('states', S.states, 0), entry('ask', S.ask, 1)]);
    first(locale, S.states); expect(vi.mocked(markReactionSaid)).not.toHaveBeenCalled();
    await press(1); expect([label(), words()]).toEqual([SAYS_KIND[locale].kept, S.kept]);
    expect(vi.mocked(markReactionSaid)).toHaveBeenCalledTimes(1);
  });
  it('somebody to meet waits behind it, and the first is one press back', async () => {
    STATE.introductions = { available: true, consent: { enabled: true, answered: true }, introduction: { id: 'i1', stage: 'visit' } };
    await open(locale, [entry('states', S.states, 0)]);
    /* the visit is a piece of its own, and it may be the last of them to land: until it does, nobody is there to have a dot */
    await vi.waitFor(async () => { await settle(1); expect(dots()).toHaveLength(2); }, { timeout: 20_000 });
    first(locale, S.states); expect(dots()).toHaveLength(2); expect(world!.container.querySelector('.waka-intro-guest')).toBeNull();
    await vi.waitFor(async () => { await settle(1); await press(1); expect(world!.container.querySelector('.waka-intro-guest')).not.toBeNull(); }, { timeout: 20_000 }); expect(label()).toBeNull(); expect(words()).not.toBe(S.states);
    expect(world!.container.querySelector('.waka-intro-guest'), 'nobody is there').not.toBeNull();
    await press(0); first(locale, S.states);
  });
  it('a sentence that asks "is this you?" waits behind it', async () => {
    STATE.principles = [{ ...PRINCIPLE, origin: 'minted', locked: false, heldSince: null, statement: S.other, proposed: true }];
    await open(locale, [entry('states', S.states, 0)]);
    first(locale, S.states); expect(dots()).toHaveLength(2);
    await press(1); expect(words()).toBe(S.other);
    await settle(20, 500); expect(words(), 'a question left by itself').toBe(S.other);
  });
});

it('opens the pattern on a page of its own, and "Not quite" corrects the pattern, not the question', async () => {
  await open('en-US', [entry('ask', SAYS['en-US'].ask, 0, states('en-US'))]);
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect(page()!.querySelector('.waka-line-said')?.textContent).toBe(SAYS['en-US'].pattern);
  expect([...page()!.querySelectorAll('[data-ground-save]')].map(one => one.getAttribute('data-ground-save')), 'it stood on the saves of the question').toEqual(['bench']);
  await act(async () => page()!.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(2);
  const items = [...page()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  expect(items.map(one => one.textContent), 'something is offered that acts on nothing').toEqual(['Not quite']);
  await act(async () => items[0]!.click()); await settle();
  const field = world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'With people I know.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  expect(vi.mocked(createFeedback)).toHaveBeenCalledWith({ targetType: 'signal', targetId: 'signal-room', value: 'partly', correctionText: 'With people I know.' });
  expect(vi.mocked(reportLineMet), 'a pattern was reported as a line of the reading').not.toHaveBeenCalled();
});

it('opens an earlier line on its own saves, and "Not quite" is of that line', async () => {
  const S = SAYS['en-US'];
  await open('en-US', [entry('ask', S.ask, 0, { states: { entryId: 'old-line', text: S.states, groundSaves: [ground('bench', 'A bench by the canal, one other person on it.')] } })]);
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect([page()!.querySelector('.waka-line-said')?.textContent, [...page()!.querySelectorAll('[data-ground-save]')].map(one => one.getAttribute('data-ground-save'))]).toEqual([S.states, ['bench']]);
  await act(async () => page()!.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(2);
  const items = [...page()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  expect(items.map(one => one.textContent), 'something is offered that acts on nothing').toEqual(['Not quite']);
  await act(async () => items[0]!.click()); await settle();
  const field = world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Any room, with friends.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  expect(vi.mocked(createFeedback)).toHaveBeenCalledWith({ targetType: 'top_of_mind_entry', targetId: 'old-line', value: 'partly', correctionText: 'Any room, with friends.' });
});

/* The second one put right took the first one's place, and the first was at no dot (walked, 2026-12-31). */
it('two that it thinks about again keep their own two places', async () => {
  const S = SAYS['en-US'], two = (one: object, other: object) => [entry('ask', S.ask, 0, { states: { entryId: 'one', text: S.states, groundSaves: [ground('bench', 'A bench.')], ...one } }), entry('ask-2', 'Who would you ask to sing first?', 1, { states: { entryId: 'other', text: S.other, groundSaves: [ground('kitchen', 'Cooked for three.')], ...other } })];
  await open('en-US', two({}, { reaction: { kind: 'moved', at: new Date(Date.now()).toISOString(), days: [] } }));
  const correct = async (dot: number, closer: string) => {
    await press(dot); const name = world!.container.querySelector('.jar-char-bubble-of')!.textContent; expect(name).toBeTruthy(); await act(async () => wayOn(world!.container)!.click()); await settle();
    await act(async () => page()!.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(2);
    await act(async () => [...page()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(one => one.textContent === 'Not quite')!.click()); await settle();
    expect(world!.container.querySelector('.jar-char-bubble-of')?.textContent, 'the line lost its name while it was corrected').toBe(name);
    const field = world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, closer); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  };
  const crossed = () => world!.container.querySelector('.jar-char-bubble .waka-reading-old')?.textContent ?? null, bubble = () => world!.container.querySelector('.jar-char-bubble')!.textContent;
  const [first, second] = [words()!, S.states === words() ? S.other : S.states]; let behind = 1; for (; behind < dots().length; behind += 1) { await press(behind); if (words() === second) break; }
  expect(words()).toBe(second); const many = dots().length;
  await correct(0, 'Closer to the first.'); expect([crossed(), dots().length, at()]).toEqual([first, many, 0]);
  await correct(behind, 'Closer to the second.');
  expect([crossed(), dots().length, at()], 'what they had just put right was somewhere else').toEqual([second, many, behind]); expect(bubble()).toContain('Rethinking');
  await press(0); expect(crossed(), 'the first they put right was nowhere').toBe(first); expect(bubble()).toContain('Rethinking');
  await press(behind); expect(crossed()).toBe(second);
  /* A reading that lands meanwhile and says neither takes neither place. */
  STATE.wait = Promise.resolve({ id: 'newer', version: 2, reason: 'regenerated', createdMs: Date.now(), lineReports: true, entries: [] }) as unknown as typeof STATE.wait;
  const asked = STATE.asked; for (let i = 0; i < 6; i += 1) await settle(); expect(STATE.asked, 'the newer one was never heard').toBeGreaterThan(asked);
  await press(0); expect(crossed(), 'the first went with a reading that does not say it').toBe(first);
  await press(behind); expect(crossed(), 'the second went with it').toBe(second); expect(bubble()).toContain('Rethinking');
});

/* The principle had come first and was being said; then the reading came and said it in the first place too (2026-12-30). */
it('says a principle once, when it was there before the reading that says it', async () => {
  const S = SAYS['en-US'], entries = [entry('ask', S.ask, 0, { states: { principleId: 'p1', text: S.other, groundSaves: [] } })];
  let come = (_: unknown) => undefined as void;
  STATE.principles = [{ ...PRINCIPLE, statement: S.other }]; STATE.wait = new Promise(done => { come = done as typeof come; });
  await open('en-US', []); await settle(20);
  await act(async () => { come({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: true, entries }); }); await settle(20);
  expect([at(), label(), words()]).toEqual([0, 'My principle', S.other]); expect(dots(), 'the same sentence has two dots').toHaveLength(2);
});
it('opens a principle said first as the principle it is', async () => {
  const S = SAYS['en-US'];
  STATE.principles = [{ ...PRINCIPLE, statement: S.other }];
  await open('en-US', [entry('ask', S.ask, 0, { states: { principleId: 'p1', text: S.other, groundSaves: [] } })]);
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect(page()!.querySelector('.waka-line-said')?.textContent).toBe(S.other);
  await act(async () => page()!.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle(2);
  const items = [...page()!.querySelectorAll('[role="menuitem"]')].map(one => one.textContent);
  expect(items).toContain('Edit'); expect(items, 'it is corrected as a line of the reading').not.toContain('Not quite');
});

it('does not ask about the pattern it is saying', async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [{ id: 'signal-room', statement: SAYS['en-US'].pattern, status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-12-01T00:00:00Z' }], more: false } as never);
  await open('en-US', [entry('ask', SAYS['en-US'].ask, 0, states('en-US'))]);
  expect(dots(), 'the same words stand on two dots').toHaveLength(2);
});

it('what WAKA said of a save in the very words of the first line is not a second dot, and is told as said', async () => {
  const S = SAYS['en-US'];
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'bench', text: 'A bench.', link: null, thought: S.states, ask: null, before: true });
  await open('en-US', [entry('states', S.states, 0), entry('ask', S.ask, 1)]);
  first('en-US', S.states); expect(dots()).toHaveLength(2);
  expect(vi.mocked(markReactionSaid)).toHaveBeenCalledTimes(1);
});

/* ═══ THE WALK'S FAULTS (2026-12-29) ═══ */
const claim = (id: string, statement: string) => ({ id, statement, status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-12-01T00:00:00Z' });
const waiting = (...claims: unknown[]) => vi.mocked(listClaims).mockResolvedValue({ claims, more: false } as never);
const answerWith = (value: string) => act(async () => world!.container.querySelector<HTMLButtonElement>(`.waka-under [data-answer="${value}"]`)!.click());

it.each([['the first line', 0], ['a line behind it', 1]])('does not ask about a pattern %s says in as good as its own words', async (_where, at) => {
  const line = '한 사람 목소리가 들릴 만큼 작은 자리를 찾아요.', other = SAYS['ko-KR'].other;
  waiting(claim('elsewhere', '한 사람 목소리가 들릴 만큼 작은 자리를 찾는다.'));
  await open('ko-KR', at ? [entry('b', other, 0), entry('a', line, 1)] : [entry('a', line, 0), entry('b', other, 1)]);
  expect(dots(), 'the same sentence stands on two dots, and one of them doubts it').toHaveLength(2);
});

/* Seen on the walk of five days: they answered another card, a new line came, and the pattern that had been their
   top of mind that morning was asked about, "Does this feel right?". */
it('does not ask, later in the day, about the pattern that stood first that morning; the next day it may', async () => {
  const S = SAYS['ko-KR'], key = `waka:lines-first:${VIEWER_ID}`, mark = (day: string) => localStorage.setItem(key, JSON.stringify([[lineMark(S.pattern), day]]));
  waiting(claim('signal-room', S.pattern));
  mark(openingDay(Date.now())); await open('ko-KR', [entry('b', S.other, 0)]); expect(dots()).toHaveLength(0); world!.unmount();
  mark(openingDay(Date.now() - 86_400_000)); await open('ko-KR', [entry('b', S.other, 0)]); expect(dots()).toHaveLength(2);
});

it('what they said no to is not said again, not even before the reading is read again', async () => {
  const S = SAYS['ko-KR'], said = '작은 방에서 부르는 노래가 제일 편해요.';
  waiting(claim('signal-room', S.pattern));
  /* The pattern is asked while the second question rests on it, and nothing on home says it. */
  const rows = [entry('ask', S.ask, 0, { states: { signalId: 'other', text: said, groundSaves: [] }, citedSignals: [cite('other', said)] }), entry('offer', S.offer, 1, states('ko-KR'))];
  await open('ko-KR', rows); first('ko-KR', said);
  await press(3); expect(world!.container.querySelector('.jar-char-bubble')!.textContent).toContain(S.pattern);
  /* The no goes, and the next read of the reading never answers. The first line is one they read before today. */
  STATE.wait = new Promise(() => undefined); const heard: string[] = [];
  waiting();
  await answerWith('no');
  await settle(3); /* the card goes */
  for (let turn = 0; turn < 60; turn += 1) { await settle(1, 400); heard.push(words() ?? ''); }
  expect(dots().length, 'home never came back').toBeGreaterThan(1);
  expect(vi.mocked(createFeedback)).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'signal', targetId: 'signal-room', value: 'not_true' }));
  expect(STATE.asked, 'the reading was not asked for again').toBeGreaterThan(1);
  for (let dot = 0; dot < dots().length; dot += 1) { await press(dot); heard.push(words() ?? ''); }
  expect(heard).toContain(said); expect(heard, heard.join('/')).not.toContain(S.pattern);
});

it('says its goodbye after the last one it asks, though another waits behind words home is saying', async () => {
  const S = SAYS['en-US']; waiting(claim('asked', 'I keep dinners short.'), claim('said', S.states));
  await open('en-US', [entry('states', S.states, 0)]); await press(1);
  await answerWith('no'); await settle(5);
  expect(world!.container.querySelector('.jar-char-bubble')!.textContent).toContain(t('en-US', 'worldSittingNo'));
});

it('their words stand first, over the pattern or the earlier line they put right, and stay so when home is opened again', async () => {
  const S = SAYS['en-US'];
  for (const from of [{ signalId: 'signal-room' }, { entryId: 'old-line' }]) {
    await open('en-US', [entry('ask', S.ask, 0, { states: { ...from, text: 'With people I know.', old: S.pattern, groundSaves: [ground('bench', 'A bench by the canal, one other person on it.')] } })]);
    first('en-US', 'With people I know.');
    expect(world!.container.querySelector('.jar-char-bubble del')?.textContent).toBe(S.pattern);
    await act(async () => wayOn(world!.container)!.click()); await settle();
    expect([page()!.querySelector('.waka-line-said')?.textContent, page()!.querySelector('del')?.textContent]).toEqual(['With people I know.', S.pattern]);
    expect(page()!.querySelector('.waka-line-more'), 'something is offered that acts on nothing').toBeNull(); expect(page()!.querySelector('.waka-line-share')).not.toBeNull();
    world!.unmount();
  }
});

describe('whatever the reading holds', () => {
  const A = SAYS['en-US'], K = SAYS['ko-KR'];
  const bodies = [A.ask, A.offer, A.states, K.ask, K.offer, K.states, 'Who else keeps one?', '셋이 모이면 뭐가 달라질까요?', 'Maybe the quiet is the work.'];
  const patterns = [A.pattern, K.pattern, 'Who do I sing for?', 'Prefers small rooms', '작은 방을 선호한다.', '작은 방이 편하다고 생각합니다.', '작은 방에서 rehearsal 하는 게 편해요.', 'The user likes small rooms and I agree.', `I ${'really '.repeat(40)}like rooms.`, '네 명 앞에서 먼저 불러 보고 싶어요.'];
  /* Small and repeatable: the same thousand readings every run. */
  let seed = 7; const roll = (under: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % under; };

  it('the first line never asks, is never a question named otherwise, and loses none of them', () => {
    const kinds = new Set<string>();
    for (let turn = 0; turn < 1_000; turn += 1) {
      const rows = Array.from({ length: 1 + roll(3) }, (_, index) => { const cited = Array.from({ length: roll(3) }, (__, n) => cite(`s${index}${n}`, patterns[roll(patterns.length)]!, { contested: roll(5) === 0, answered: roll(4) === 0, locked: roll(6) === 0 }));
        return entry(`e${index}`, bodies[roll(bodies.length)]!, roll(4), { pinned: roll(5) === 0, citedSignals: cited, belief: roll(2) ? cited[0]?.statement ?? null : null,
          ...(roll(3) === 0 ? { states: roll(2) ? { signalId: 'served', text: patterns[roll(patterns.length)]! } : null } : {}) }); });
      const seenBefore = roll(3) === 0, { first: one, behind } = homeLines(rows, seenBefore ? () => true : undefined), told = JSON.stringify(rows);
      expect(one, told).not.toBeNull();
      expect(asksOrOffers(one!.body), told).toBe(false);
      expect(behind.map(row => row.body), told).not.toContain(one!.body);
      kinds.add(one!.from ?? 'line');
      if (one!.from) { expect(rows.every(row => asksOrOffers(row.body)), `a line that states was passed over: ${told}`).toBe(true);
        expect(new Set(behind.map(row => row.body)), told).toEqual(new Set(rows.map(row => row.body))); }
      if (one!.from === 'signal' && one!.id !== 'served') { const under = rows.flatMap(row => row.citedSignals).find(row => row.id === one!.id)!;
        expect([under.statement, under.contested, under.answered && !under.locked], told).toEqual([one!.body, false, false]); }
    }
    expect([...kinds].sort(), 'the readings made here never reached one of the cases').toEqual(['line', 'nothing', 'signal']);
  });
  it.each(patterns.slice(2).map(text => [text]))('does not say %s to them', text => {
    for (const body of [A.ask, K.ask]) expect(homeLines([entry('ask', body, 0, { belief: text, citedSignals: [cite('s', text)] })]).first!.from, body).toBe('nothing');
  });
  it('takes the belief stored with the question before another pattern, and only one it cites', () => {
    const rows = (belief: string | null) => [entry('ask', A.ask, 0, { belief, citedSignals: [cite('one', 'I keep dinners short.'), cite('two', A.pattern)] })];
    expect(homeLines(rows(null)).first!.id).toBe('one');
    expect(homeLines(rows(A.pattern)).first!.id).toBe('two');
    expect(homeLines(rows('I have never cooked.')).first!.body, 'words with nothing under them were said').toBe('I keep dinners short.');
  });
});

/* Found on a walk of a month (2026-12-29): a dot pressed as the line before it ran out of its
   six seconds, and the first line came up for a moment before the one that was pressed. */
it('a dot pressed long after the one before it brings up its own line, never the first in between, and stays', async () => {
  const proto = Element.prototype as unknown as { animate?: unknown }, had = proto.animate; proto.animate = () => undefined;
  try {
    const says = SAYS['ko-KR'];
    await open('ko-KR', [entry('a', says.states, 0), entry('b', says.other, 1), entry('c', says.kept, 2)]);
    expect(dots()).toHaveLength(3);
    const wait = async (ms: number) => { for (let gone = 0; gone < ms; gone += 20) await act(async () => { await vi.advanceTimersByTimeAsync(20); }); };
    await act(async () => dots()[1]!.click()); await wait(520); expect(at()).toBe(1);
    await wait(5700); expect(at()).toBe(1);
    await act(async () => dots()[2]!.click());
    const seenAt = new Set<number>(); for (let gone = 0; gone < 1000; gone += 20) { await wait(20); seenAt.add(at()); }
    expect([...seenAt]).toEqual([1, 2]);
    await wait(6200); expect(at(), 'it went back by itself (founder, 2026-12-30: only their press turns it)').toBe(2);
  } finally { if (had) proto.animate = had; else delete proto.animate; }
});
