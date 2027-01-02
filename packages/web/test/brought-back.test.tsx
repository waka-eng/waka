// @vitest-environment jsdom
/**
 * ONE OF THEIR OWN, BROUGHT BACK, AS HOME SHOWS IT: the dot it stands on,
 * what a press does and how it is taken back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/brought-back` is the server's word, kept in
 * memory so a press and its failure can be played (which one, when and for whom is the
 * server's: `brought-back.db.test.ts`), and so are the three calls of the week's reading
 * in `lib/api/cohorts`. The two requests a face makes in `lib/api/top-of-mind` are kept to be
 * read (what they do is `line-reactions.db.test.ts`). `lib/api`, `lib/data` and `lib/auth-context` give
 * the synthetic person of `helpers/render-home`, and `helpers/canvas-stub` stands in for
 * drawing. `navigator.share` and the clipboard are the phone's. Home, the bubble and the
 * rules are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';

const WISH = '우리 동네에서도 이런 저녁을 열어 보고 싶다', PAPER = '밤새 종이로 앱 화면을 그렸다', FIRST = '못 만든 첫 작품을 보여 주는 쪽이 부러웠네요.';
const item = (id: string, words: string) => ({ id, words, savedAt: '2027-01-28T12:00:00.000Z', answer: null });
const SERVER = vi.hoisted(() => ({ week: null as unknown, asks: 0, writing: true, back: null as unknown, said: [] as unknown[], shown: [] as unknown[], fails: false }));
vi.mock('../src/lib/api/brought-back', async original => ({ ...await original<typeof import('../src/lib/api/brought-back')>(),
  fetchBroughtBack: async () => SERVER.back,
  reportBroughtShown: async (kind: string, id: string) => { SERVER.shown.push([kind, id]); },
  answerBroughtBack: async (kind: string, id: string, answer: string | null) => { if (SERVER.fails) throw new Error('offline'); SERVER.said.push([kind, id, answer]); } }));
vi.mock('../src/lib/api/cohorts', async original => ({ ...await original<typeof import('../src/lib/api/cohorts')>(),
  askWeekReading: async () => { SERVER.asks += 1; return { outcome: 'asked', reading: null }; }, readAskedWeek: async () => ({ reading: SERVER.week, writing: SERVER.writing }),
  answerWeekReading: async (_: string, id: string, verdict: string, novelty: string | null) => { SERVER.said.push(['week', id, verdict, novelty]); return { ...SERVER.week as object, verdict, novelty }; } }));
const facts = { inspirations: Array.from({ length: 4 }, (_, i) => ({ id: `source-${i}`, text: `Synthetic source ${i}`, daysAgo: i })) };
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(facts) }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<typeof import('../src/lib/auth-context')>(),
  useOptionalAuth: () => ({ status: 'authenticated', account: { id: 'owner', email: 'owner@example.test' }, profile: { id: VIEWER_ID, type: 'human', name: 'Owner', preferredLocale: 'ko-KR' } }) }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(facts),
  loadTopOfMind: async () => ({ id: 'reading-1', version: 1, entries: [{ id: 'entry-1', body: FIRST, type: 'pattern', sortOrder: 0, belief: null, prompt: null, pinned: false, locked: false, citedSignals: [], asks: [], chatId: null, groundSaves: [] }] }) }));

const FELT = vi.hoisted(() => ({ react: vi.fn() }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: FELT.react, reportReactionDay: async () => undefined }));

let world: MountedWorld;
const wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const bubble = () => world.container.querySelector<HTMLElement>('[data-back]');
/* What can be pressed stands under WAKA and never in the bubble (`UnderWaka`). */
const under = () => { expect(bubble()?.querySelector('button') ?? null).toBeNull(); return world.container.querySelector<HTMLElement>('.waka-under-acts')!; };
const press = async (answer: string) => { await act(async () => { under().querySelector<HTMLButtonElement>(`[data-answer="${answer}"]`)!.click(); }); await wait(700); await world.step(40); };
/* Until home has its words, however slow the machine is, and then the seconds a person looks at it. */
const open = async (back: unknown) => { SERVER.back = back; world = await mountWorld(facts);
  for (let turn = 0; turn < 200 && !world.container.querySelector('.jar-char-bubble'); turn += 1) { await wait(200); await new Promise(done => setImmediate(done)); }
  await wait(1_000);
  /* It stands behind the first line and never comes up by itself (founder: opening home is always the first line). */
  expect(bubble()).toBeNull(); expect(SERVER.shown).toEqual([]);
  await act(async () => { world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[1]!.click(); }); await wait(4_000); };
beforeAll(() => { installCanvasStub(); setViewport(390, 664); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }); localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR'); Object.assign(SERVER, { back: null, said: [], shown: [], fails: false, week: null, asks: 0 }); });
afterEach(async () => { await world?.unmount(); vi.useRealTimers(); delete (navigator as { share?: unknown }).share; });

vi.setConfig({ testTimeout: 90_000 });
describe('one of theirs, on home', () => {
  it('stands behind the first line, and is told as seen only once they are at it', async () => {
    await open({ kind: 'quiet', groupId: 'g', items: [item('a', WISH)] });
    expect(bubble()?.textContent).toContain(WISH);
    const dots = [...world.container.querySelectorAll('.jar-char-line-go')];
    expect(dots.findIndex(dot => dot.getAttribute('aria-current') === 'true')).toBe(1);
    expect(SERVER.shown).toEqual([['quiet', 'a']]);
  });
  it('the last evening asks them to pick and shows none of theirs until they ask to see it', async () => {
    await open({ kind: 'evening', groupId: 'g', items: [item('a', WISH), item('b', PAPER)] });
    expect(bubble()!.textContent).toContain('뭘로 할래요'); expect(world.container.textContent).not.toContain(WISH); expect(world.container.textContent).not.toContain(PAPER);
    await press('look'); expect(bubble()!.textContent).toContain(WISH);
    expect(SERVER.shown).toEqual([]); expect(SERVER.said).toEqual([]);
  });
  it('another can be asked for, one is picked, and the pick is taken back', async () => {
    await open({ kind: 'evening', groupId: 'g', items: [item('a', WISH), item('b', PAPER)] });
    await press('look'); await press('passed'); expect(bubble()?.textContent).toContain(PAPER);
    await press('picked'); expect(bubble()?.textContent).toContain('기억해 둘게요');
    await press('change'); expect(under().querySelector('[data-answer="picked"]')).not.toBeNull();
    expect(SERVER.said).toEqual([['evening', 'a', 'passed'], ['evening', 'b', 'picked'], ['evening', 'b', null]]);
  });
  it('sends one person their own words and nothing else, and a closed sheet is no answer', async () => {
    const share = vi.fn(async (_: { text: string }) => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await open({ kind: 'quiet', groupId: 'g', items: [item('a', WISH)] });
    share.mockRejectedValueOnce(new DOMException('closed', 'AbortError'));
    await press('sent'); expect(SERVER.said).toEqual([]);
    await press('sent'); expect(share).toHaveBeenLastCalledWith({ text: WISH });
    expect(SERVER.said).toEqual([['quiet', 'a', 'sent']]);
    expect(bubble()?.textContent).toContain('혼자만 아는 얘기가 아니네요');
  });
  it('on the days home asks for nothing (`still-days`) nothing is brought back, and it is not told as seen', async () => {
    for (const kind of ['quiet', 'stayed']) {
      SERVER.back = { kind, groupId: 'g', items: [item('a', WISH)] }; world = await mountWorld(facts, { still: true });
      await wait(6_000); await world.step(40);
      expect(world.container.querySelectorAll('.jar-char-line-go')).toHaveLength(0); expect(world.container.textContent).not.toContain(WISH); expect(SERVER.shown).toEqual([]);
      await world.unmount();
    }
    world = await mountWorld(facts);
  });
  it('not now: it is gone, with its dot, and home says its first line', async () => {
    await open({ kind: 'quiet', groupId: 'g', items: [item('a', WISH)] });
    await press('passed'); await wait(1_500);
    expect(bubble()).toBeNull();
    expect(world.container.textContent).not.toContain(WISH);
  });
  it('a press that did not arrive is taken off and said, and can be made again', async () => {
    await open({ kind: 'evening', groupId: 'g', items: [item('a', WISH)] });
    await press('look'); SERVER.fails = true; await press('picked');
    expect(bubble()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(under().querySelector('[data-answer="picked"]')).not.toBeNull();
    SERVER.fails = false; await press('picked');
    expect(SERVER.said).toEqual([['evening', 'a', 'picked']]);
  });
});

describe('the week, the first day back', () => {
  const READ = { id: 'w', body: '요즘은 보여 주는 쪽이 궁금한가 봐요.', verdict: null, novelty: null, saves: [] };
  const tap = async (act: string) => { await act_(() => under().querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!.click()); await wait(700); };
  const act_ = (run: () => void) => act(async () => { run(); });
  it('is said once with the three answers its own page has, and an answer can be changed', async () => {
    SERVER.week = READ; await open({ kind: 'week', groupId: 'g', items: [], reading: READ });
    expect(bubble()?.textContent).toContain(READ.body); expect(SERVER.shown).toEqual([['week', null]]);
    await tap('not-me'); expect(under().querySelector('[data-act="not-me"]')!.getAttribute('aria-pressed')).toBe('true');
    await tap('partly'); await tap('new');
    expect(SERVER.said).toEqual([['week', 'w', 'not_true', null], ['week', 'w', 'partly', null], ['week', 'w', 'partly', 'new']]);
  });
  it('with none written it offers, and one is written only by their press', async () => {
    await open({ kind: 'week', groupId: 'g', items: [], reading: null });
    expect(SERVER.asks).toBe(0); expect(bubble()?.textContent, 'which week, and what of it').toContain('프로그램 한 주 동안 저장한 것들을');
    await press('read'); expect(SERVER.asks).toBe(1); expect(under().querySelector('.jar-pick-wait')).not.toBeNull();
    SERVER.week = READ; await wait(3_100); expect(bubble()?.textContent).toContain(READ.body);
  });
  it('says which week it is of: the program, by its name', async () => {
    await open({ kind: 'week', groupId: 'g', program: '겨울 작업실', items: [], reading: null });
    expect(bubble()?.textContent).toContain('겨울 작업실 한 주 동안 저장한 것들을 한 문장으로 정리해 볼까요?');
  });
  it('one that ended with nothing to say is said at once; one still being written is not refused, and comes', async () => {
    await open({ kind: 'week', groupId: 'g', items: [], reading: null });
    await press('read'); await wait(63_000);
    expect(bubble()?.textContent).toBe('아직 정리하고 있어요. 다 되면 여기에 보여 줄게요.');
    SERVER.writing = false; await wait(5_000);
    expect(bubble()?.textContent).toBe('이번에는 딱 맞는 한 문장을 못 찾았어요.');
    expect(under().querySelector('.jar-pick-wait')).toBeNull();
  });
  it('no thanks: it goes and asks nothing', async () => {
    await open({ kind: 'week', groupId: 'g', items: [], reading: null });
    await press('passed'); await wait(1_500); expect(bubble()).toBeNull(); expect(SERVER.asks).toBe(0);
  });
});

describe('which wants stayed', () => {
  const one = { kind: 'stayed', groupId: 'g', items: [item('a', WISH)] };
  it('asks what became of the one they picked; what stayed is said in their own words, and can go to one person', async () => {
    const share = vi.fn(async (_: { text: string }) => undefined); Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await open(one);
    expect(bubble()!.textContent).toContain(WISH);
    expect([...under().querySelectorAll('.jar-char-bubble-act')].map(act => act.textContent)).toEqual(['해 봤어요', '하고 싶어요', '조용해졌어요']);
    await press('still'); expect(bubble()!.textContent).toContain('그 주에서 남은 것'); expect(bubble()!.textContent).toContain(WISH); expect(bubble()!.textContent).not.toMatch(/\d/u);
    await press('send'); expect(share).toHaveBeenCalledWith({ text: WISH });
    expect(SERVER.said).toEqual([['stayed', 'a', 'still']]);
  });
  it('choose again takes the press back, and it is asked again', async () => {
    await open(one);
    await press('gone_quiet'); await press('change'); expect(bubble()!.textContent).toContain('그 뒤로 어떻게 됐어요');
    await press('did'); expect(SERVER.said).toEqual([['stayed', 'a', 'gone_quiet'], ['stayed', 'a', null], ['stayed', 'a', 'did']]);
  });
  it('gone quiet: that is enough, with no blame, the inspiration stays, and something new is one press away', async () => {
    await open(one); await press('gone_quiet');
    expect(bubble()!.textContent).toContain('충분했어요'); expect(bubble()!.textContent).toContain('메모는 그대로 있어요'); expect(under().querySelector('[data-answer="new"]')).not.toBeNull();
  });
  it('two taps in a moment answer one, and do not press what comes up under them', async () => {
    const share = vi.fn(async (_: { text: string }) => undefined); Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await open(one);
    await act(async () => { under().querySelector<HTMLButtonElement>('[data-answer="did"]')!.click(); });
    await act(async () => { under().querySelector<HTMLButtonElement>('.jar-char-bubble-act')!.click(); }); await wait(700);
    expect(SERVER.said).toEqual([['stayed', 'a', 'did']]); expect(share).not.toHaveBeenCalled();
  });
  it('one that never gave them anything to do is not asked about: it stands as a memo of theirs, with a memo’s faces', async () => {
    FELT.react.mockImplementation(async (_id: string, _line: string, kind: string) => ({ kind, at: new Date(Date.now()).toISOString(), days: [], to: 'memory' }));
    await open({ kind: 'stayed', groupId: 'g', items: [item('a', PAPER)] });
    expect(bubble()!.textContent).toContain(PAPER); expect(bubble()!.textContent).toContain('지난 영감 · 지금도 와닿나요?'); expect(bubble()!.textContent).not.toContain('어떻게 됐어요');
    expect(under().querySelectorAll('button')).toHaveLength(1); expect(under().textContent).toContain('내 생각 추가'); expect(SERVER.shown, 'counted as asked').toEqual([]);
    const faces = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-feel-one')]; expect(faces.map(face => face.getAttribute('aria-label'))).toEqual(['아직 와닿아요', '이젠 아니에요']);
    await wait(1_000); await world.step(40); await act(async () => faces[0]!.click()); await wait(700);
    expect(FELT.react).toHaveBeenLastCalledWith('a', 'save:a', 'moved', expect.anything(), 'memory'); expect(world.container.textContent).not.toContain('며칠 더 곁에 둘게요.'); expect(SERVER.said).toEqual([]);
  });
  it('is the only thing WAKA is saying, whatever else is waiting to be asked', async () => {
    await open(one); expect(world.container.querySelectorAll('.jar-char-bubble')).toHaveLength(1);
  });
  it('one they pressed before, of somebody in no program (off), has the same three, and says nothing of a week', async () => {
    await open({ kind: 'alone', groupId: null, items: [item('a', WISH)] });
    expect(bubble()!.textContent).toContain('전에 이걸 골랐죠'); expect(bubble()!.textContent).not.toContain('그 주');
    await press('still'); expect(bubble()!.textContent).toContain('아직 여기 있네요'); expect(under().textContent).toContain('한 사람에게 보내기');
  });
});
