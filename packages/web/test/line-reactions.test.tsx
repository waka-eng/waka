// @vitest-environment jsdom
/**
 * ONE PRESS AT A THOUGHT, ON HOME (founder, 2026-12-29: "user should be able to react to
 * these top of minds"; "i want them to be able to react via emoji somehow"; "so reacting
 * is so easy"). What each does to the line's place, that the same press takes it all
 * back, and that two devices agree.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the two requests a press makes
 * (`lib/api/top-of-mind`), so a slow, a lost and an overtaken one can be held here. The
 * rest is home's own hooks round plain readings and the real five; a second device is
 * the same reading over an empty `localStorage`. What the server does with a press is
 * `packages/api/src/lib/line-reactions.db.test.ts`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeelFive } from '../src/components/LineReactions';
import { bodyAnswers } from '../src/lib/body-answer';
import { onWakaFeels } from '../src/lib/waka-feels';
import type { Entry } from '../src/lib/data';
import { useFeltHere, useReactionDay } from '../src/lib/felt-here';
import { useHeldReading } from '../src/lib/held-lead';
import { homeLines } from '../src/lib/home-lines';
import { LINE_REACTIONS, MOVED_DAYS, THINK_DAYS, type LineReaction, type LineReactionKind } from '../src/lib/line-reactions';
import { useLineRead } from '../src/lib/lines-read';
import { openingDay } from '../src/lib/opening-day';

const API = vi.hoisted(() => ({ react: vi.fn(), day: vi.fn() }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: API.react, reportReactionDay: API.day }));

const ME = '00000000-0000-4000-8000-000000000001';
type Row = Partial<Entry> & { id: string; body: string };
const reading = (...rows: Row[]) => rows.map((row, sortOrder) => ({ citedSignals: [], groundSaves: [], pinned: false, ...row, sortOrder }) as unknown as Entry);
const A = { id: 'e1', body: 'You cook best when somebody is late.' }, B = { id: 'e2', body: 'The market opens before you are ready to choose.' }, C = { id: 'e3', body: 'Rain makes you ring people.' };
const felt = (kind: LineReactionKind, at: Date, days: string[] = []): LineReaction => ({ kind, at: at.toISOString(), days });
/** An earlier line as the server goes on sending it. */
const was = (row: Row, reaction?: LineReaction) => ({ entryId: row.id, text: row.body, groundSaves: [], reaction });

let host: HTMLDivElement, root: Root, said: { first: string; behind: string[]; felt: LineReactionKind | null }, press: (kind: LineReactionKind | null) => void, lost: string[];
function Home({ entries, away = false }: { entries: Entry[]; /** WAKA is closed: what comes after is opened anew. */ away?: boolean }) {
  return away ? null : <Opened entries={entries} />;
}
function Opened({ entries }: { entries: Entry[] }) {
  const here = useFeltHere(ME, entries, body => lost.push(body));
  const { first, behind } = useHeldReading(here.entries(entries), { moving: false, scope: ME });
  const now = first && here.of(first.body, first.reaction);
  useLineRead(ME, first?.body ?? null, true, first?.id);
  useReactionDay(first?.id ?? null, now ?? null);
  press = kind => here.give(first!, kind);
  said = { first: first?.body ?? '', behind: behind.map(row => row.body), felt: now?.kind ?? null };
  return null;
}
const show = async (entries: Entry[], away = false) => act(async () => root.render(<Home entries={entries} away={away} />));
const at = (day: number, hour = 9) => vi.setSystemTime(new Date(2026, 5, day, hour));
/** Home is opened on this day and looked at for a moment. */
const open = async (day: number, entries: Entry[], hour?: number) => {
  at(day, hour); await act(async () => root.render(null)); await show(entries);
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  return said.first;
};
const feel = async (kind: LineReactionKind | null) => act(async () => { press(kind); await vi.advanceTimersByTimeAsync(0); });
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); lost = []; vi.useFakeTimers();
  API.react.mockReset().mockImplementation(async (_id: string, _line: string, kind: LineReactionKind | null, days: string[]) => kind && felt(kind, new Date(), days)); API.day.mockReset().mockResolvedValue(undefined);
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

describe('the press', () => {
  it('is shown at once, sent with the words in front of them, and moves nothing', async () => {
    let answer!: (row: LineReaction) => void; API.react.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    await open(1, reading(A, B));
    await feel('think');
    expect(said).toMatchObject({ first: A.body, felt: 'think' });
    expect(API.react).toHaveBeenCalledWith(A.id, A.body, 'think', []);
    await act(async () => answer(felt('think', new Date())));
    expect(said).toMatchObject({ first: A.body, felt: 'think' });
  });
  it('that did not arrive is taken off again, and said', async () => {
    API.react.mockRejectedValue(new Error('offline'));
    await open(1, reading({ ...A, reaction: felt('try', new Date(2026, 4, 30)) }));
    await feel('moved');
    expect(said.felt, 'what stood before it').toBe('try'); expect(lost).toEqual([A.body]);
  });
  it('pressed again before the answer is back, only the last is sent after it', async () => {
    const answers: Array<() => void> = []; API.react.mockImplementation((_id, _line, kind) => new Promise(resolve => { answers.push(() => resolve(kind && felt(kind, new Date()))); }));
    await open(1, reading(A));
    await feel('moved'); await feel(null); await feel('me'); await feel('no');
    await act(async () => answers[0]!()); await act(async () => answers[1]!());
    expect(API.react.mock.calls.map(call => call[2])).toEqual(['moved', 'no']); expect(said.felt).toBe('no');
  });
  it('given on another device since is the one shown', async () => {
    await open(1, reading(A)); await feel('moved');
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    await show(reading({ ...A, reaction: felt('try', new Date()) }));
    expect(said.felt).toBe('try');
  });
});

it('🔥 holds its place that day over a newer reading, and no longer; nothing is counted (2026-12-30)', async () => {
  await open(1, reading(A)); await feel('try');
  const given = felt('try', new Date(2026, 5, 1, 9)), next = reading({ ...B, also: [was(A, given)] });
  /* on another phone, which has counted no days of its own */
  localStorage.clear(); expect(await open(1, next, 20)).toBe(A.body);
  localStorage.clear(); expect(await open(2, next)).toBe(B.body);
  expect(API.day).not.toHaveBeenCalled();
});

describe('💓 stays longer', () => {
  const newer = (reaction?: LineReaction) => reading({ ...B, also: [was(A, reaction)] });
  const days = (count: number) => Array.from({ length: count }, (_, day) => openingDay(new Date(2026, 5, day + 1, 9).getTime()));
  it('the days it already stood go with the press, and each day after is told once', async () => {
    await open(1, reading(A)); await open(2, reading(A)); await feel('moved');
    expect(API.react.mock.lastCall![3]).toEqual(days(2));
    expect(API.day).not.toHaveBeenCalled();
    await open(3, newer(felt('moved', new Date(2026, 5, 2, 9), days(2))));
    expect(said.first).toBe(A.body); expect(API.day.mock.calls).toEqual([[A.id, days(3)[2]]]);
  });
  it('stands six days of being opened on a device that never had it, all of the sixth, and then gives its place', async () => {
    for (let day = 1; day <= MOVED_DAYS; day += 1) expect(await open(day, newer(felt('moved', new Date(2026, 5, 1), days(day - 1)))), `day ${day}`).toBe(A.body);
    expect(await open(MOVED_DAYS, newer(felt('moved', new Date(2026, 5, 1), days(MOVED_DAYS))), 20), 'the last evening').toBe(A.body);
    expect(await open(MOVED_DAYS + 1, newer(felt('moved', new Date(2026, 5, 1), days(MOVED_DAYS))))).toBe(B.body);
  });
  it('taken back, it has the three days every line has', async () => {
    for (const day of [1, 2, 3]) await open(day, newer(felt('moved', new Date(2026, 5, 1), days(day - 1))));
    expect(await open(4, newer())).toBe(B.body);
  });
});

describe('🤔 comes back once', () => {
  const given = new Date(2026, 5, 1, 9), rests = (days: string[] = []) => ({ ...A, reaction: felt('think', given, days) });
  it('gives its place once WAKA is opened anew, and is not a dot behind either', async () => {
    await open(1, reading(A, B)); await feel('think');
    await show(reading(rests(), B)); expect(said.first, 'it went under a reader').toBe(A.body);
    await open(1, reading(rests(), B)); expect(said).toMatchObject({ first: B.body, behind: [] });
  });
  it('taken back, it stands where it stood', async () => {
    await open(1, reading(A, B)); await feel('think'); await feel(null);
    await show(reading(A, B), true); await show(reading(A, B));
    expect(said.first).toBe(A.body);
  });
  it('stands one day after a week, when nothing stands and nothing is unread, and never again', async () => {
    const due = 1 + THINK_DAYS, on = (day: number) => openingDay(new Date(2026, 5, day, 9).getTime());
    for (const day of [2, 3, 4]) expect(await open(day, reading(rests(), B)), `day ${day}`).toBe(B.body);
    expect(await open(due, reading(rests(), B, C)), 'over one they have not read').toBe(C.body);
    localStorage.removeItem(`waka:line-stands:${ME}`);
    expect(await open(due + 1, reading(rests(), B))).toBe(A.body);
    expect(API.day.mock.lastCall).toEqual([A.id, on(due + 1)]);
    expect(await open(due + 1, reading(rests([on(due + 1)]), B), 20), 'the same evening').toBe(A.body);
    expect(await open(due + 2, reading(rests([on(due + 1)]), B))).toBe(B.body);
  });
  it('is still said when it is all there is', async () => { expect(await open(1, reading(rests()))).toBe(A.body); });
});

it('a line they pinned gives its place to no reaction', () => {
  expect(homeLines(reading({ ...B, pinned: true }, { ...A, reaction: felt('moved', new Date()) }), undefined, () => false, openingDay()).first?.body).toBe(B.body);
});

describe('what is pressed', () => {
  /** The next thought is there: until then no face takes a press. */
  const comeIn = () => act(async () => { await vi.advanceTimersByTimeAsync(620); });
  it('five buttons in one group, each named, and one press gives which', async () => {
    const onFeel = vi.fn(); await act(async () => root.render(<FeelFive locale="ko-KR" words onFeel={onFeel} />)); await comeIn();
    const five = [...host.querySelectorAll('button')];
    expect(host.querySelector('[role=group]')!.getAttribute('aria-label')).toBe('이 생각에 반응하기');
    expect(five.map(node => node.getAttribute('aria-label'))).toEqual(['설레', '나잖아', '해볼래', '글쎄', '아니야']);
    expect(five.map(node => node.querySelector('.waka-face')!.getAttribute('data-face')), 'WAKA\'s own faces, and no emoji').toEqual([...LINE_REACTIONS]);
    expect(host.textContent).toBe('설레나잖아해볼래글쎄아니야');
    five[2]!.click(); expect(onFeel).toHaveBeenCalledWith('try');
  });
  it('one felt before today stands at the corner with no five; pressed there it is taken back; offline neither can be pressed', async () => {
    const onFeel = vi.fn(); const draw = (felt: 'moved' | null, unheard = false) => act(async () => root.render(<><div><span className="jar-char-bubble-body">A.</span></div><div className="waka-under"><FeelFive of="A." felt={felt} locale="en-US" words unheard={unheard} onFeel={onFeel} /></div></>));
    const buttons = () => [...host.querySelectorAll('button')];
    await draw('moved'); await comeIn();
    expect(buttons().map(node => [node.className, node.closest('.jar-char-bubble-body') !== null, node.getAttribute('aria-label')])).toEqual([['waka-felt', true, expect.stringContaining('Love it')]]);
    buttons()[0]!.click(); expect(onFeel).toHaveBeenLastCalledWith(null);
    await draw('moved', true); expect(buttons().every(node => node.disabled)).toBe(true);
    await draw(null); expect(buttons()).toHaveLength(5);
    await draw(null, true); expect(buttons().every(node => node.disabled)).toBe(true);
  });
  /* "it feels so static and not feel like this reaction is tied to this specific … thought" (founder, 2026-12-30) */
  it('the five go back in before the next thought’s come out, and go when nothing said can be felt', async () => {
    vi.useFakeTimers();
    try {
      const draw = (of: string | null) => act(async () => root.render(<FeelFive of={of} locale="en-US" onFeel={() => undefined} />));
      const five = () => [...host.querySelectorAll<HTMLButtonElement>('.waka-feel-one')], leaving = () => host.querySelector<HTMLElement>('.waka-feel')?.dataset.in !== undefined;
      await draw('A.'); const first = five()[0]; expect(first).toBeDefined(); expect(leaving()).toBe(false);
      await draw('B.'); expect(five()[0], 'swapped without going in').toBe(first); expect(leaving()).toBe(true); expect(first!.disabled, 'a press would be of the thought that left').toBe(true);
      await act(async () => vi.advanceTimersByTime(300)); expect(five()).toHaveLength(5); expect(five()[0]).not.toBe(first); expect(leaving()).toBe(false);
      await draw(null); expect(leaving()).toBe(true); await act(async () => vi.advanceTimersByTime(300)); expect(five()).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
  it('the body answers each at the press, as it answers the yes, the later or the no it equals', () => {
    const felt: string[] = [], away = onWakaFeels(feeling => felt.push(feeling));
    LINE_REACTIONS.forEach(bodyAnswers); away();
    expect(Object.fromEntries(LINE_REACTIONS.map((kind, at) => [kind, felt[at]]))).toEqual({ moved: 'yes', me: 'yes', try: 'yes', think: 'later', no: 'no' });
  });
  it('the plain picture of home holds none of them', () => {
    expect(readFileSync(resolve(import.meta.dirname, '../src/styles/claims.css'), 'utf8')).toContain('.jar[data-picture] :is(.waka-under, .waka-felt) { opacity: 0; visibility: hidden;');
  });
});
