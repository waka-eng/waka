// @vitest-environment jsdom
/**
 * EVERYTHING HOME SAYS HAS ITS NAME AND THE FIVE FACES (founder, 2026-12-30: "if something is not a top of
 * mind, still label this as like what type of thing it is and still let them react to it with the emojis").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (saves and the reading each
 * case is about) and `lib/api` (what a mounted home asks for); `lib/api/top-of-mind`, for the requests a press
 * makes; `lib/api/inspirations`, for the one memo a chat reads whole; `lib/last-night`'s hook (the line of an
 * evening, which needs a program); `components/ConversationPanel` (a stand-in that records what it is handed);
 * `lib/auth-context` (a signed-in owner, in each language) and the canvas (`helpers/canvas-stub`). What each
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA. What each
 * press changes is the server's (`react-to-everything.db.test.ts`).
 */
import { HELD_OUT_FOR } from '../src/lib/line-does';
import { act } from 'react';
import { actName, underWaka } from './helpers/under-waka';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { fetchHunch, fetchPrinciples, fetchUnsaidReaction, listClaims } from '../src/lib/api';
import { leftPrinciple, reactToLine } from '../src/lib/api/top-of-mind';
import { feltSave, type LineReaction } from '../src/lib/line-reactions';
import type { ApiNear } from '../src/lib/felt-near';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'table', text: 'A small table by the window.', daysAgo: 0 }, { id: 'bench', text: 'A bench by the canal.', daysAgo: 30 }, { id: 'stove', text: 'A stove that takes an hour.', daysAgo: 60 }] }));
const STATE = vi.hoisted(() => ({ locale: 'en-US', lead: true, more: {} as object, night: null as null | object, opener: null as null | Record<string, unknown> }));
const reading = vi.hoisted(() => () => STATE.lead ? ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: false, entries: [{ id: 'lead', type: 'pattern', body: 'You are after rooms small enough to hear one person.', belief: null, prompt: null,
    locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 }], ...STATE.more }) : null);
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => reading(), loadTopOfMindVersion: async (id: string) => ({ ...reading()!, id }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: vi.fn(async () => undefined), markAskedSaid: vi.fn(async () => undefined),
  reportReactionDay: vi.fn(async () => undefined), reactToLine: vi.fn(), leftPrinciple: vi.fn(async () => true) }));
vi.mock('../src/lib/api/inspirations', async original => ({ ...await original<typeof import('../src/lib/api/inspirations')>(), fetchInspiration: vi.fn(async (id: string) => ({ id, text: FACTS.inspirations.find(row => row.id === id)!.text, attachments: [] })) }));
vi.mock('../src/lib/last-night', async original => ({ ...await original<typeof import('../src/lib/last-night')>(), useLastNight: () => STATE.night }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: vi.fn(async () => []),
  fetchHunch: vi.fn(async () => null), listClaims: vi.fn(async () => ({ claims: [], more: false })), fetchUnsaidReaction: vi.fn(async () => null), fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })) }));
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: { opener?: Record<string, unknown> }) => { STATE.opener = props.opener ?? null; return null; } }));
vi.mock('../src/lib/auth-context', async original => {
  const session = () => ({ status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: STATE.locale }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: session, useAuth: session };
});

const THOUGHT = 'Small tables keep people longer.', ASKED = 'It was the bench, all along.', NIGHT = 'You chose the small rooms today.', OWN = 'Choose the small room first.';
const JUNE = new Date(new Date().getFullYear(), 5, 12, 12).toISOString();
const bench = { id: 'bench', words: 'A bench by the canal.', photoId: null, savedAt: JUNE };
const PRINCIPLE = { id: 'own', statement: OWN, type: 'maxim', state: 'held', origin: 'declared', rank: 0, locked: true, heldSince: JUNE, conflictsWithId: null, createdAt: JUNE, citedSignals: [] };
const felt = (kind: LineReaction['kind'], daysAgo = 1): LineReaction => ({ kind, at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), days: [] });
const near = (of: ApiNear['near'], id: string, text: string, from?: string): ApiNear => ({ near: of, id, text, reaction: felt('moved'), saves: [bench], from });

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1'); vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  Object.assign(STATE, { locale: 'en-US', lead: true, more: {}, night: null, opener: null });
  vi.mocked(fetchPrinciples).mockResolvedValue([]); vi.mocked(fetchUnsaidReaction).mockResolvedValue(null); vi.mocked(fetchHunch).mockResolvedValue(null); vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false } as never);
  vi.mocked(leftPrinciple).mockClear(); vi.mocked(reactToLine).mockReset().mockImplementation(async (_id, _line, kind) => kind && { kind, at: new Date(Date.now()).toISOString(), days: [] });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 10) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } }
const all = <E extends HTMLElement = HTMLElement>(query: string) => [...document.querySelectorAll<E>(query)];
const label = () => all('.jar-char-bubble .jar-char-bubble-of')[0]?.textContent ?? null, words = () => all('.jar-char-bubble')[0]?.textContent ?? '';
const five = () => all<HTMLButtonElement>('.waka-feel-one'), corner = () => all<HTMLButtonElement>('.jar-char-bubble .waka-felt')[0], lit = () => corner()?.dataset.felt ?? null, says = () => all('.waka-feel-says')[0]?.textContent ?? '';
const click = async (node: HTMLElement | undefined) => { expect(node).toBeTruthy(); await act(async () => node!.click()); await settle(6); };
/** Pressed: one of the faces, or, once it is on the corner, that one, which takes it back. */
const feel = (kind: string) => click(lit() === kind ? corner() : five().find(one => one.dataset.feel === kind));
const dots = () => all<HTMLButtonElement>('.jar-char-line-go');
const hold = () => { let land!: (result: LineReaction | null) => void; vi.mocked(reactToLine).mockImplementationOnce(() => new Promise(resolve => { land = resolve; }));
  return async (kind: LineReaction['kind']) => { await act(async () => land(felt(kind))); await settle(6); }; };
/** The dot that says these words. */
const goTo = async (text: string) => { for (let at = 0; at < Math.max(1, dots().length); at += 1) { if (words().includes(text)) return; if (dots()[at]) await click(dots()[at]); } expect(words()).toContain(text); };
const open = async (locale: 'en-US' | 'ko-KR' = 'en-US') => { STATE.locale = locale; world = await mountWorld(FACTS); await settle(); };

const KINDS = {
  thought: { to: 'any', set: () => vi.mocked(fetchUnsaidReaction).mockResolvedValue({ inspirationId: 'table', text: FACTS.inspirations[0]!.text, thought: THOUGHT } as never), shows: THOUGHT, id: 'table', line: THOUGHT, name: { 'en-US': 'From what you saved', 'ko-KR': '저장한 걸 보고 든 생각' } },
  memo: { to: 'memory', set: () => vi.mocked(fetchUnsaidReaction).mockResolvedValue({ inspirationId: 'table', text: FACTS.inspirations[0]!.text, link: { save: bench, why: null } } as never), shows: bench.words, id: 'bench', line: feltSave('bench'), name: { 'en-US': 'One from before', 'ko-KR': '떠오른 지난 메모' } },
  principle: { to: 'me', set: () => vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE] as never), shows: OWN, id: 'own', line: OWN, name: { 'en-US': 'My principle', 'ko-KR': '내 원칙' } },
  asked: { to: 'any', set: () => { STATE.more = { questionReports: true, asked: { id: 'question', askedAt: JUNE, question: 'Which seat would you miss?', sentence: ASKED, save: bench, span: 'bench', next: null } }; }, shows: ASKED, id: 'question', line: ASKED, name: { 'en-US': 'Asked in June', 'ko-KR': '6월에 물어본 것' } },
  night: { to: 'today', set: () => { STATE.night = { groupId: 'c1', id: 'night', body: NIGHT, evening: '2026-12-29' }; }, shows: NIGHT, id: 'night', line: NIGHT, name: { 'en-US': 'Last night', 'ko-KR': '어젯밤' } },
} as const;
type Kind = keyof typeof KINDS;
const EACH = Object.keys(KINDS) as Kind[];

describe.each(['en-US', 'ko-KR'] as const)('every kind home says (%s)', locale => {
  it.each(EACH)('%s: its name, the faces that answer it, and a press that is sent for that very thing and shown', async kind => {
    const one = KINDS[kind]; one.set(); await open(locale); await goTo(one.shows);
    expect(label()).toBe(one.name[locale]); expect(five().map(face => face.dataset.feel)).toEqual(HELD_OUT_FOR[one.to]); expect(lit()).toBeNull();
    const face = HELD_OUT_FOR[one.to][0]!; const land = hold(); await feel(face);
    expect(reactToLine).toHaveBeenLastCalledWith(one.id, one.line, face, expect.anything(), one.to); expect(lit()).toBe(face); expect(says()).toBe(''); expect(words(), 'it moved while pending').toContain(one.shows);
    await feel(face); await land(face);
    expect(reactToLine).toHaveBeenLastCalledWith(one.id, one.line, null, [], undefined); expect(lit()).toBeNull(); expect(says()).toBe('');
  });
});

describe('what WAKA says it will do is so of that kind', () => {
  const SAYS: Array<[Kind, string, string, string]> = [
    ['night', 'me', 'I’ll remember this about you.', '기억해 둘게요.'],
    ['thought', 'no', 'I won’t say this again.', '이 말은 다시 안 할게요.'],
    ['memo', 'no', 'I won’t bring this up here again.', '이 얘기는 여기서 다시 안 할게요.'],
    ['principle', 'me', 'It stays one of your principles.', '내 원칙으로 계속 둘게요.'],
    ['principle', 'no', 'It’s off your principles unless you press again.', '다시 누를 때까지 내 원칙에서 빼 둘게요.'],
  ];
  it.each(SAYS)('%s, %s: no redundant receipt; the actual reaction is recorded', async (kind, face) => {
    for (const locale of ['en-US', 'ko-KR'] as const) { const one = KINDS[kind]; one.set(); await open(locale); await goTo(one.shows); await feel(face);
      expect(says()).toBe(''); expect(reactToLine).toHaveBeenLastCalledWith(one.id, one.line, face, expect.anything(), one.to); world!.unmount(); world = undefined;
    }
  });
  it.each(['thought'] as const)('%s that gives something to do: "I’ll try" offers one small thing, and only a press of it begins the chat on that thing', async () => {
    const say = 'Try one small table outside.'; vi.mocked(fetchUnsaidReaction).mockResolvedValue({ inspirationId: 'table', text: FACTS.inspirations[0]!.text, thought: say } as never); await open(); await goTo(say); await feel('try'); expect(STATE.opener).toBeNull(); await goTo(say);
    const row = underWaka().find(node => actName(node) === 'Pick one thing for today'); expect(row, underWaka().map(actName).join(', ')).toBeTruthy();
    await click(row);
    expect(STATE.opener).toMatchObject({ say: expect.stringContaining('one small thing'), selection: { source: { kind: 'inspiration', id: 'table' } } });
  });
});

describe('a principle they said no to', () => {
  it('is acted on when they have left it and not before; pressed again there, never', async () => {
    KINDS.principle.set(); await open(); await goTo(OWN);
    const land = hold(); await feel('no'); expect(leftPrinciple).not.toHaveBeenCalled(); expect(words()).toContain(OWN);
    await feel('no'); await land('no'); await click(dots()[0]); expect(leftPrinciple, 'pending no taken back before acknowledgement').not.toHaveBeenCalled();
    await goTo(OWN); await feel('no'); await settle(6);
    expect(words()).not.toContain(OWN); expect(leftPrinciple).toHaveBeenCalledTimes(1); expect(leftPrinciple).toHaveBeenCalledWith('own');
  });
  it('stays under the press for as long as they look at it, whatever they press on the face', async () => {
    KINDS.principle.set(); await open(); await goTo(OWN); const land = hold(); await feel('no');
    await settle(35); expect(words(), 'it went before acknowledgement').toContain(OWN); expect(leftPrinciple).not.toHaveBeenCalled();
    await feel('no'); await land('no'); await settle(35); expect(words(), 'undo must prevent movement').toContain(OWN); expect(leftPrinciple).not.toHaveBeenCalled();
  });
  it('left with the page closed, it is acted on the next time home is opened, and is not said', async () => {
    KINDS.principle.set(); STATE.more = { felt: { told: [{ text: OWN, reaction: felt('no') }], near: [] } }; await open();
    expect(leftPrinciple).toHaveBeenCalledWith('own'); expect(dots()).toHaveLength(0);
  });
});

/* THE THOUGHT ON SCREEN CHANGES ONLY BY THEIR PRESS (`stay-on-this-one`), for what came to home in the same days. */
describe('what they are reading stands while home looks again', () => {
  const event = async (name: string, on: EventTarget = window) => act(async () => { on.dispatchEvent(new Event(name)); });
  const looksAgain = async () => {
    await act(async () => { await vi.advanceTimersByTimeAsync(35_000); });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); await event('visibilitychange', document);
    await world!.step(2_000); await act(async () => { await vi.advanceTimersByTimeAsync(35_000); });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible'); await event('visibilitychange', document); await event('focus'); await settle(4);
    const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); await event('offline'); await settle(3); expect(words(), 'offline').toContain(reads); net.mockReturnValue(true); await event('online'); await settle(4);
  };
  let reads = '';
  /* A save made on another device: home hears of it when it is come back to, and asks for a guess again. */
  const savedElsewhere = () => FACTS.inspirations.unshift({ id: 'elsewhere', text: 'A stool under the stairs.', daysAgo: 0 });
  afterEach(() => { FACTS.inspirations.splice(0, FACTS.inspirations.length, ...FACTS.inspirations.filter(row => row.id !== 'elsewhere')); });
  const pressWaka = () => click(all('.jar-char-press')[0]);
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
  it('one a face keeps near, when the server has it no more, and it is gone once they press on', async () => {
    reads = 'You stay for the last song.'; STATE.more = { felt: { told: [], near: [near('thought', 'song', reads)] } };
    await open(); await goTo(reads); STATE.more = { id: 'reading-2', version: 2, felt: { told: [], near: [] } };
    await looksAgain(); expect(words()).toContain(reads); expect(lit()).toBe('moved');
    await click(dots()[0]); expect(document.body.textContent).not.toContain(reads); expect(dots()).toHaveLength(0);
  });
  it('a guess, when a newer one is written', async () => {
    reads = 'You kept the voice, not the words.'; STATE.lead = false; const guess = (id: string, body: string) => ({ id, body, inspirationIds: ['table'], status: 'pending' as const });
    vi.mocked(fetchHunch).mockResolvedValue({ ...guess('g1', reads), newest: 'g1', others: [] } as never); await open(); expect(words()).toContain(reads);
    vi.mocked(fetchHunch).mockResolvedValue({ ...guess('g2', 'You leave by the long road.'), newest: 'g2', others: [guess('g1', reads)] } as never); const asked = vi.mocked(fetchHunch).mock.calls.length; savedElsewhere();
    await looksAgain(); expect(words()).toContain(reads); expect(vi.mocked(fetchHunch).mock.calls.length, 'it never asked again').toBeGreaterThan(asked);
  });
  it('what is asked first, when a guess comes in, and when a reading does', async () => {
    reads = 'You sit where the door is.'; STATE.lead = false;
    vi.mocked(listClaims).mockResolvedValue({ claims: [{ id: 'c1', statement: reads, statementRevision: '1', status: 'emerging', confidence: 24, evidenceCount: 1, locked: false, unsupported: false, sharedGroupIds: [], lastEvidenceAt: JUNE, createdAt: JUNE, from: [] }], more: false } as never);
    await open(); expect(words()).toContain(reads); const name = label();
    vi.mocked(fetchHunch).mockResolvedValue({ id: 'g1', body: 'You kept the voice.', inspirationIds: ['table'], status: 'pending', newest: 'g1', others: [] } as never);
    savedElsewhere(); const asked = vi.mocked(fetchHunch).mock.calls.length;
    await looksAgain(); expect(words()).toContain(reads); expect(label()).toBe(name); expect(vi.mocked(fetchHunch).mock.calls.length, 'it never asked again').toBeGreaterThan(asked);
    STATE.lead = true; await looksAgain(); expect(words()).toContain(reads); expect(label()).toBe(name);
    await pressWaka(); await goTo('rooms small enough');
  });
});

/* A quick thumb: a "no" pressed as one thought gives way to the next said "never again" to the wrong one (2026-12-30). */
describe.each([['with motion', false], ['with reduced motion', true]] as const)('while one thought gives way to the next, %s', (_name, still) => {
  const LEAD = 'You are after room', proto = Element.prototype as unknown as { animate?: () => void };
  const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const had = proto.animate;
  beforeEach(() => { proto.animate = had ?? (() => undefined);
    if (still) vi.spyOn(window, 'matchMedia').mockImplementation(((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as never); });
  afterEach(() => { if (had) proto.animate = had; else delete proto.animate; });
  /** A thumb on whatever face stands there: down, and up. */
  const thumb = async (node: HTMLElement | undefined) => act(async () => { node?.dispatchEvent(new Event('pointerdown', { bubbles: true })); node?.click(); });
  it.each([['on', 0, 1], ['back', 1, 0]] as const)('going %s, no face takes a press until the next has come in, and then it is of that one', async (_way, from, to) => {
    KINDS.thought.set(); await open(); const says = [LEAD, THOUGHT];
    if (from) await click(dots()[from]); expect(words()).toContain(says[from]!);
    let at = 0; await act(async () => dots()[to]!.click());
    expect(words(), 'it did not leave slowly, so nothing is shown here').toContain(says[from]!);
    for (const ms of [50, 150, 250, 350, 450, 550, 700, 850]) { await wait(ms - at); at = ms; await thumb(five().find(one => one.dataset.feel === 'no')); }
    expect(reactToLine, 'a face was filed during the change').not.toHaveBeenCalled(); expect(words(), 'the press called the old one back').toContain(says[to]!); expect(lit()).toBeNull();
    await settle(4); expect(reactToLine, 'one was kept back and filed later').not.toHaveBeenCalled(); expect(five()).toHaveLength(3);
    await feel('no'); expect(reactToLine).toHaveBeenCalledTimes(1); expect(vi.mocked(reactToLine).mock.calls[0]!.slice(1, 3)).toEqual([expect.stringContaining(says[to]!), 'no']);
  });
  it('a face on the corner is not taken back as its thought leaves', async () => {
    KINDS.thought.set(); await open(); const land = hold(); await feel('moved'); vi.mocked(reactToLine).mockClear();
    await act(async () => dots()[1]!.click());
    for (const ms of [50, 100, 100]) { await wait(ms); expect(corner(), 'it went before its bubble did').toBeDefined(); await thumb(corner()); }
    await settle(4); await land('moved'); expect(reactToLine).not.toHaveBeenCalled(); expect(words()).toContain(THOUGHT); expect(lit()).toBeNull();
    await click(dots()[0]); expect(lit(), 'it is there when they come back').toBe('moved');
  });
});

describe('on another day', () => {
  it('what a face keeps near is behind the first line, under its own name, with the face on its corner', async () => {
    const rows = [near('thought', 'table', THOUGHT), near('save', 'bench', feltSave('bench')), near('asked', 'question', ASKED, JUNE), near('night', 'night', NIGHT, '2026-06-12')];
    STATE.more = { felt: { told: rows.map(row => ({ text: row.text, reaction: row.reaction })), near: rows } }; await open();
    expect(label()).toBe('Top of Mind'); expect(dots()).toHaveLength(5);
    const met: string[] = []; for (let at = 1; at < 5; at += 1) { await click(dots()[at]); met.push(label()!); expect(lit()).toBe('moved'); }
    expect(met[0]).toBe('From what you saved'); expect(met[1]).toMatch(/^Past inspiration · Still resonates\?/); expect(met[2]).toBe('Asked in June'); expect(met[3]).toMatch(/Jun/); expect(met[3]).not.toBe('Last night');
  });
  it('before there is a reading, it comes with the guess', async () => {
    STATE.lead = false; const row = near('thought', 'table', THOUGHT);
    vi.mocked(fetchHunch).mockImplementation(async options => { options?.onFelt?.({ told: [{ text: THOUGHT, reaction: row.reaction }], near: [row] }); return { id: 'guess', body: 'You like a room that is nearly full.', inspirationIds: ['table'], status: 'pending' }; });
    await open(); expect(words()).toContain('nearly full'); await goTo(THOUGHT); expect(label()).toBe('From what you saved'); expect(lit()).toBe('moved');
  });
  it.each(EACH)('%s: one they said no to is not said', async kind => {
    KINDS[kind].set(); STATE.more = { ...STATE.more, felt: { told: [{ text: KINDS[kind].line, reaction: felt('no') }], near: [] } }; await open();
    const met = [words()]; for (let at = 1; at < dots().length; at += 1) { await click(dots()[at]); met.push(words()); }
    expect(met.join('\n')).not.toContain(KINDS[kind].shows);
  });
});
