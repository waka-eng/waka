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
import { FeelFaces } from '../src/components/LineReactions';
import { ANSWERS, answeredBy, saidAs } from '../src/lib/line-answers';
import { meansToDo } from '../src/lib/line-asks';
import { ANSWERED, HELD_OUT_FOR } from '../src/lib/line-does';
import { bodyAnswers } from '../src/lib/body-answer';
import { onWakaFeels } from '../src/lib/waka-feels';
import type { Entry } from '../src/lib/data';
import { AGAIN_MS, useFeltHere, useReactionDay } from '../src/lib/felt-here';
import { useHeldReading } from '../src/lib/held-lead';
import { ApiError } from '../src/lib/api/http';
import { homeLines } from '../src/lib/home-lines';
import type { HomeVisit } from '../src/lib/home-visit';
import { LINE_REACTIONS, MOVED_DAYS, THINK_DAYS, type LineReaction, type LineReactionKind } from '../src/lib/line-reactions';
import { useLineRead } from '../src/lib/lines-read';
import { openingDay } from '../src/lib/opening-day';
import { keepUnsent, unsentFelt } from '../src/lib/felt-unsent';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import type { ProfileStorageScope } from '../src/lib/profile-storage';

const API = vi.hoisted(() => ({ react: vi.fn(), day: vi.fn() }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reactToLine: API.react, reportReactionDay: API.day }));

const ME = '00000000-0000-4000-8000-000000000001';
type Row = Partial<Entry> & { id: string; body: string };
const reading = (...rows: Row[]) => rows.map((row, sortOrder) => ({ citedSignals: [], groundSaves: [], pinned: false, ...row, sortOrder }) as unknown as Entry);
const A = { id: 'e1', body: 'You cook best when somebody is late.' }, B = { id: 'e2', body: 'The market opens before you are ready to choose.' }, C = { id: 'e3', body: 'Rain makes you ring people.' };
const felt = (kind: LineReactionKind, at: Date, days: string[] = []): LineReaction => ({ kind, at: at.toISOString(), days });
/** An earlier line as the server goes on sending it. */
const was = (row: Row, reaction?: LineReaction) => ({ entryId: row.id, text: row.body, groundSaves: [], reaction });

let host: HTMLDivElement, root: Root, said: { first: string; behind: string[]; felt: LineReactionKind | null }, press: (kind: LineReactionKind | null) => Promise<boolean> | undefined, lost: string[];
function Home({ entries, away = false }: { entries: Entry[]; /** WAKA is closed: what comes after is opened anew. */ away?: boolean }) {
  return away ? null : <Opened entries={entries} />;
}
function Opened({ entries, visit, device, owner = ME }: { entries: Entry[] | null; visit?: HomeVisit; device?: ProfileStorageScope; owner?: string }) {
  const here = useFeltHere(owner, entries, body => lost.push(body), undefined, visit, device);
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
const wait = async (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); lost = []; vi.useFakeTimers();
  API.react.mockReset().mockImplementation(async (_id: string, _line: string, kind: LineReactionKind | null, days: string[]) => kind && felt(kind, new Date(), days)); API.day.mockReset().mockResolvedValue(undefined);
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

describe('acknowledging the latest press', () => {
  const DEVICE = { accountId: 'a1', profileId: ME };
  const showOwner = async (device: ProfileStorageScope) => act(async () => root.render(<Opened entries={reading(A, B)} device={device} />));
  it('reports accepted only when the exact latest press lands', async () => {
    let finish!: (row: LineReaction | null) => void;
    API.react.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await showOwner(DEVICE);
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await act(async () => { first = press('moved')!; await vi.advanceTimersByTimeAsync(0); });
    expect(said.felt).toBe('moved');
    await act(async () => { second = press(null)!; });
    await act(async () => { finish(felt('moved', new Date())); await vi.advanceTimersByTimeAsync(0); });
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(API.react.mock.calls.map(call => call[2])).toEqual(['moved', null]);
    expect(said.felt).toBeNull();
  });
  it('an explicit rejection never acknowledges the intended reaction', async () => {
    API.react.mockRejectedValue(new ApiError({ status: 409, code: 'changed', message: 'changed' }));
    await showOwner(DEVICE);
    let sent!: Promise<boolean>;
    await act(async () => { sent = press('moved')!; await vi.advanceTimersByTimeAsync(0); });
    await expect(sent).resolves.toBe(false);
    expect(lost).toEqual([A.body]); expect(said.felt).toBeNull();
  });
  it('same profile-shaped key in another account cannot receive an old acknowledgement or retry', async () => {
    let finish!: (row: LineReaction | null) => void;
    API.react.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await showOwner(DEVICE); let old!: Promise<boolean>;
    await act(async () => { old = press('moved')!; await vi.advanceTimersByTimeAsync(0); });
    await showOwner({ ...DEVICE, accountId: 'a2' });
    expect(said.felt).toBeNull();
    await act(async () => { finish(felt('moved', new Date())); await vi.advanceTimersByTimeAsync(0); });
    await expect(old).resolves.toBe(false); expect(said.felt).toBeNull();
    expect(API.react).toHaveBeenCalledTimes(1); expect(lost).toEqual([]);
  });
  it('a queued old-account press is never sent after switching', async () => {
    let finish!: (row: LineReaction | null) => void;
    API.react.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await showOwner(DEVICE); let old!: Promise<boolean>, queued!: Promise<boolean>;
    await act(async () => { old = press('moved')!; await vi.advanceTimersByTimeAsync(0); queued = press('no')!; });
    await showOwner({ ...DEVICE, accountId: 'a2' }); await act(async () => { finish(felt('moved', new Date())); await vi.advanceTimersByTimeAsync(0); });
    await expect(old).resolves.toBe(false); await expect(queued).resolves.toBe(false);
    expect(API.react).toHaveBeenCalledTimes(1); expect(said.felt).toBeNull();
  });
});

describe('the press', () => {
  it('is shown at once, sent with the words in front of them, and moves nothing', async () => {
    let answer!: (row: LineReaction) => void; API.react.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    await open(1, reading(A, B));
    await feel('think');
    expect(said).toMatchObject({ first: A.body, felt: 'think' });
    expect(API.react).toHaveBeenCalledWith(A.id, A.body, 'think', [], undefined);
    await act(async () => answer(felt('think', new Date())));
    expect(said).toMatchObject({ first: A.body, felt: 'think' });
  });
  it('that did not arrive is taken off again, and said', async () => {
    API.react.mockRejectedValue(new Error('offline'));
    await open(1, reading({ ...A, reaction: felt('try', new Date(2026, 4, 30)) }));
    await feel('moved');
    /* 2026-12-30: it stands while it is sent again by itself, and only then is it said. */
    expect(said.felt).toBe('moved'); expect(lost).toEqual([]);
    await wait(AGAIN_MS[0] + AGAIN_MS[1]);
    expect(API.react).toHaveBeenCalledTimes(3); expect(said.felt, 'what stood before it').toBe('try'); expect(lost).toEqual([A.body]);
  });
  it('that did not arrive once arrives by itself, and nothing is said', async () => {
    API.react.mockRejectedValueOnce(new Error('down')); await open(1, reading(A)); await feel('moved'); await wait(AGAIN_MS[0]);
    expect(API.react.mock.calls.map(call => call.slice(0, 3))).toEqual([[A.id, A.body, 'moved'], [A.id, A.body, 'moved']]); expect(said.felt).toBe('moved'); expect(lost).toEqual([]);
    await wait(60_000); expect(API.react).toHaveBeenCalledTimes(2);
  });
  it('that the server will not have is not sent again', async () => {
    API.react.mockRejectedValue(new ApiError({ status: 400, code: 'bad', message: 'no' })); await open(1, reading(A)); await feel('moved');
    expect(API.react).toHaveBeenCalledTimes(1); expect(lost).toEqual([A.body]);
  });
  it('with no network waits for it, and another press does not wait behind it', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    API.react.mockRejectedValue(new Error('offline')); await open(1, reading(A)); await feel('moved'); await wait(120_000);
    expect(API.react).toHaveBeenCalledTimes(1); expect(said.felt).toBe('moved');
    await feel('no'); expect(API.react.mock.calls.map(call => call[2])).toEqual(['moved', 'no']);
    online.mockReturnValue(true); API.react.mockImplementation(async (_id: string, _line: string, kind: LineReactionKind) => felt(kind, new Date()));
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0); });
    expect(API.react.mock.calls.map(call => call[2])).toEqual(['moved', 'no', 'no']); expect(said.felt).toBe('no'); expect(lost).toEqual([]);
    online.mockRestore();
  });
  it('still on its way when home was left is sent by the home that opens', async () => {
    const visit: HomeVisit = new Map(); API.react.mockRejectedValue(new Error('down'));
    await act(async () => root.render(<Opened entries={reading(A)} visit={visit} />)); await feel('moved');
    await act(async () => root.render(null));
    API.react.mockClear(); API.react.mockImplementation(async (_id: string, _line: string, kind: LineReactionKind) => felt(kind, new Date()));
    await act(async () => { root.render(<Opened entries={reading(A)} visit={visit} />); await vi.advanceTimersByTimeAsync(0); }); await wait(60_000);
    expect(API.react.mock.calls.map(call => call.slice(0, 3))).toEqual([[A.id, A.body, 'moved']]); expect(said.felt).toBe('moved'); expect(lost).toEqual([]);
  });
  describe('WAKA closed before it went', () => {
    const DEVICE = { accountId: 'a1', profileId: ME };
    /** The page is gone, and nothing of it is heard again: a new one is opened with what the server says now. */
    const closed = async () => { await act(async () => root.render(null)); API.react.mockReset(); API.react.mockImplementation(async (_id: string, _line: string, kind: LineReactionKind | null) => kind && felt(kind, new Date())); };
    const reopened = async (entries: Entry[] | null, device: ProfileStorageScope = DEVICE) => { await act(async () => { root.render(<Opened key={Math.random()} entries={entries} device={device} />); await vi.advanceTimersByTimeAsync(0); }); await wait(60_000); };
    const sent = () => API.react.mock.calls.map(call => call.slice(0, 3));
    const left = async (kind: LineReactionKind | null, row: Row = A) => { at(1); API.react.mockRejectedValue(new Error('no network')); await act(async () => root.render(<Opened entries={reading(row)} device={DEVICE} />)); await feel(kind); await closed(); at(2); };

    it('is sent when home is opened next, once, and is what they see', async () => {
      await left('moved'); expect(unsentFelt(DEVICE)).toMatchObject([{ id: A.id, body: A.body, kind: 'moved' }]);
      await reopened(null); expect(sent(), 'sent before the reading said what they answered since').toEqual([]);
      await reopened(reading(A)); expect(sent()).toEqual([[A.id, A.body, 'moved']]); expect(said.felt).toBe('moved'); expect(lost).toEqual([]);
      await reopened(reading(A)); expect(sent()).toHaveLength(1); expect(unsentFelt(DEVICE)).toEqual([]);
    });
    it('is one: the last press at that line', async () => {
      at(1); API.react.mockRejectedValue(new Error('no network')); await act(async () => root.render(<Opened entries={reading(A)} device={DEVICE} />)); await feel('moved'); await feel('no'); await closed(); at(2);
      await reopened(reading(A)); expect(sent()).toEqual([[A.id, A.body, 'no']]);
    });
    it('gives way to what they answered on another device since, and to what they took back there', async () => {
      await left('moved'); await reopened(reading({ ...A, reaction: felt('no', new Date()) })); expect(sent()).toEqual([]); expect(said.felt).toBe('no'); expect(unsentFelt(DEVICE)).toEqual([]);
      await left('moved', { ...A, reaction: felt('me', new Date(2026, 4, 1)) }); await reopened(reading(A)); expect(sent()).toEqual([]); expect(said.felt).toBeNull();
    });
    it('says nothing of a line that was refused or deleted since, and keeps nothing for it', async () => {
      await left('moved'); API.react.mockRejectedValue(new ApiError({ status: 404, message: 'gone' })); await reopened(reading(B));
      expect(API.react).toHaveBeenCalledTimes(1); expect(lost).toEqual([]); expect(unsentFelt(DEVICE)).toEqual([]);
    });
    it('that still does not go is said to be lost, as any is', async () => {
      await left('moved'); API.react.mockRejectedValue(new Error('down')); await reopened(reading(A));
      expect(lost).toEqual([A.body]); expect(said.felt).toBeNull(); expect(unsentFelt(DEVICE)).toEqual([]);
    });
    it('is nobody else\'s, goes with signing out, and not after a week', async () => {
      await left('moved'); await reopened(reading(A), { accountId: 'a2', profileId: ME }); expect(sent()).toEqual([]);
      vi.setSystemTime(new Date(2026, 5, 9)); expect(unsentFelt(DEVICE)).toEqual([]); at(2); expect(unsentFelt(DEVICE)).toHaveLength(1);
      void clearUnsentDrafts(DEVICE); await reopened(reading(A)); expect(sent()).toEqual([]);
    });
    it('says how long ago it was pressed, so a no given since, which no reading holds, is not turned over by it', async () => {
      await left('moved'); await reopened(reading(B)); const { ago } = API.react.mock.calls[0]![5] as { ago: number };
      expect(ago).toBeGreaterThan(86_000_000); expect(ago).toBeLessThan(87_000_000);
      API.react.mockClear(); await feel('think'); expect(API.react.mock.calls[0], 'one pressed now says nothing of it').toHaveLength(5);
    });
    it('is not given up for the press before it, which arrived late', async () => {
      at(1); API.react.mockImplementation(() => new Promise(() => undefined)); await act(async () => root.render(<Opened entries={reading(A)} device={DEVICE} />));
      await feel('moved'); await wait(1_000); await feel('no'); await closed(); /* nothing of the closed page runs on */ vi.clearAllTimers(); const landed = felt('moved', new Date(Date.now() + 3_000)); at(2);
      await reopened(reading({ ...A, reaction: landed })); expect(sent()).toEqual([[A.id, A.body, 'no']]); expect(API.react.mock.calls[0]![5]).toMatchObject({ over: 'moved' });
    });
    it('in another tab, a later press at the same words is still there once the first has gone', async () => {
      at(1); let answer!: (row: LineReaction) => void; API.react.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
      await act(async () => root.render(<Opened entries={reading(A)} device={DEVICE} />)); await feel('moved');
      keepUnsent(DEVICE, A.body, { id: A.id, kind: 'no', at: Date.now() + 5_000 });
      await act(async () => { answer(felt('moved', new Date())); await vi.advanceTimersByTimeAsync(0); }); expect(unsentFelt(DEVICE)).toMatchObject([{ kind: 'no' }]);
    });
    it('pressed just as the session ended, it waits for the same person to sign in, and goes once; nobody is told it was lost', async () => {
      at(1); API.react.mockRejectedValue(new ApiError({ status: 401, message: 'signed out' })); await act(async () => root.render(<Opened entries={reading(A)} device={DEVICE} />)); await feel('moved'); await wait(60_000);
      expect(sent(), 'asked again of a session that is over').toHaveLength(1); expect(lost).toEqual([]); expect(said.felt).toBe('moved'); expect(unsentFelt(DEVICE)).toMatchObject([{ body: A.body, kind: 'moved' }]);
      await closed(); at(2);
      const other = '00000000-0000-4000-8000-000000000002'; await act(async () => root.render(<Opened key="other" owner={other} entries={reading(A)} device={{ accountId: 'a2', profileId: other }} />)); await wait(60_000);
      expect(sent(), 'somebody else sent it').toEqual([]); expect(said.felt).toBeNull(); expect(unsentFelt(DEVICE)).toHaveLength(1);
      await reopened(reading(A)); expect(sent()).toEqual([[A.id, A.body, 'moved']]); expect(API.react.mock.calls[0]![5]).toHaveProperty('ago'); expect(said.felt).toBe('moved');
      await reopened(reading(A)); expect(sent()).toHaveLength(1); expect(unsentFelt(DEVICE)).toEqual([]);
    });
    it('signed in again with home still there, the next reading takes it, once', async () => {
      at(1); API.react.mockRejectedValueOnce(new ApiError({ status: 401, message: 'signed out' })); const one = reading(A), next = reading(A);
      const page = (entries: Entry[]) => act(async () => { root.render(<Opened entries={entries} device={DEVICE} />); await vi.advanceTimersByTimeAsync(0); });
      await page(one); await feel('moved'); await page(one); expect(sent()).toHaveLength(1);
      await page(next); await page(next); await wait(60_000); expect(sent()).toHaveLength(2); expect(said.felt).toBe('moved'); expect(unsentFelt(DEVICE)).toEqual([]);
    });
    it('sent again after a wait with no network, it says how long ago it was pressed', async () => {
      at(1); API.react.mockRejectedValueOnce(new Error('down')); await act(async () => root.render(<Opened entries={reading(A)} device={DEVICE} />)); await feel('moved'); await wait(AGAIN_MS[0]);
      expect(API.react.mock.calls[0]).toHaveLength(5); expect(API.react.mock.calls[1]![5]).toMatchObject({ ago: AGAIN_MS[0] });
    });
    it('a week later its words are gone from the device too', async () => {
      await left('moved'); at(9); await reopened(reading(A)); expect(sent()).toEqual([]);
      expect(Object.values({ ...localStorage }).join(' ')).not.toContain('somebody is late');
      /* and those of somebody whose session ended here, who never came back */
      at(1); await left('moved'); at(9); const other = '00000000-0000-4000-8000-000000000002'; await act(async () => root.render(<Opened key="other" owner={other} entries={reading(B)} device={{ accountId: 'a2', profileId: other }} />));
      expect(Object.values({ ...localStorage }).join(' ')).not.toContain('somebody is late');
    });
  });
  it('a line being written that moment is asked again', async () => {
    API.react.mockRejectedValueOnce(new ApiError({ status: 409, code: 'line_busy', message: 'busy' })).mockImplementation(async (_id: string, _line: string, kind: LineReactionKind) => felt(kind, new Date()));
    await open(1, reading(A)); await feel('moved'); await wait(5_000); expect(API.react).toHaveBeenCalledTimes(2); expect(lost).toEqual([]); expect(said.felt).toBe('moved');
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
  it('the ones that answer this sentence, in one group, each named, and one press gives which', async () => {
    const onFeel = vi.fn(); await act(async () => root.render(<FeelFaces of="A." to="idea" locale="ko-KR" onFeel={onFeel} />)); await comeIn();
    const held = [...host.querySelectorAll('button')];
    expect(host.querySelector('[role=group]')!.getAttribute('aria-label')).toBe('이 생각에 반응하기');
    expect(held.map(node => node.getAttribute('aria-label'))).toEqual(['오 그러네', '글쎄', '아닌데']);
    expect(held.map(node => node.querySelector('.waka-face')!.getAttribute('data-face')), 'WAKA\'s own faces, and no emoji').toEqual(['oh', 'think', 'no']);
    expect(host.textContent).toBe('오 그러네글쎄아닌데');
    held[0]!.click(); expect(onFeel, 'agreeing with an idea was given as "that is me"').toHaveBeenCalledWith('moved');
  });
  it('one felt before today stands at the corner with no others; pressed there it is taken back; offline neither can be pressed', async () => {
    const onFeel = vi.fn(); const draw = (felt: 'moved' | null, unheard = false) => act(async () => root.render(<><div><span className="jar-char-bubble-body">A.</span></div><div className="waka-under"><FeelFaces of="A." to="any" felt={felt} locale="en-US" unheard={unheard} onFeel={onFeel} /></div></>));
    const buttons = () => [...host.querySelectorAll('button')];
    await draw('moved'); await comeIn();
    expect(buttons().map(node => [node.className, node.closest('.jar-char-bubble-body') !== null, node.getAttribute('aria-label')])).toEqual([['waka-felt', true, expect.stringContaining('Love it')]]);
    buttons()[0]!.click(); expect(onFeel).toHaveBeenLastCalledWith(null);
    await draw('moved', true); expect(buttons().every(node => node.disabled)).toBe(true);
    await draw(null); expect(buttons()).toHaveLength(3);
    await draw(null, true); expect(buttons().every(node => node.disabled)).toBe(true);
  });
  /* "it feels so static and not feel like this reaction is tied to this specific … thought" (founder, 2026-12-30) */
  it('they go back in before the next thought’s come out, and go when nothing said can be felt', async () => {
    vi.useFakeTimers();
    try {
      const draw = (of: string | null) => act(async () => root.render(<FeelFaces of={of} to="me" locale="en-US" onFeel={() => undefined} />));
      const faces = () => [...host.querySelectorAll<HTMLButtonElement>('.waka-feel-one')], leaving = () => host.querySelector<HTMLElement>('.waka-feel')?.dataset.in !== undefined;
      await draw('A.'); const first = faces()[0]; expect(first).toBeDefined(); expect(leaving()).toBe(false);
      await draw('B.'); expect(faces()[0], 'swapped without going in').toBe(first); expect(leaving()).toBe(true); expect(first!.disabled, 'a press would be of the thought that left').toBe(true);
      await act(async () => vi.advanceTimersByTime(300)); expect(faces()).toHaveLength(3); expect(faces()[0]).not.toBe(first); expect(leaving()).toBe(false);
      await draw(null); expect(leaving()).toBe(true); await act(async () => vi.advanceTimersByTime(300)); expect(faces()).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });
  it('the body answers each at the press, and is what was pressed', () => {
    const felt: string[] = [], away = onWakaFeels(feeling => felt.push(feeling));
    LINE_REACTIONS.forEach(kind => bodyAnswers(kind)); away();
    expect(Object.fromEntries(LINE_REACTIONS.map((kind, at) => [kind, felt[at]]))).toEqual({ moved: 'moved', me: 'me', try: 'try', think: 'think', no: 'no' });
  });
  it('the plain picture of home holds none of them', () => {
    expect(readFileSync(resolve(import.meta.dirname, '../src/styles/claims.css'), 'utf8')).toContain('.jar[data-picture] :is(.waka-under, .waka-felt) { opacity: 0; visibility: hidden;');
  });
});

/* "i think the reactions should change depending on the thing though" (founder, 2026-12-30) */
describe('what is held out is what somebody would say back', () => {
  const words = (to: keyof typeof ANSWERS) => ANSWERS[to].map(one => one.kind);
  it('each kind of sentence has its own, two or three, and a question has its answer and no faces', () => {
    for (const to of ANSWERED) expect(words(to), to).toEqual([...HELD_OUT_FOR[to]]);
    expect(ANSWERS.ask).toEqual([]);
    for (const to of ANSWERED.filter(one => one !== 'ask')) { expect(words(to).length).toBeGreaterThan(1); expect(words(to).length).toBeLessThan(4); expect(words(to), 'no way to say no').toContain('no'); }
  });
  it('agreeing with a thought is never a yes about the person', () => {
    for (const to of ['idea', 'any', 'todo', 'memory'] as const) expect(words(to), to).not.toContain('me');
    expect(saidAs('moved', 'idea')).toMatchObject({ face: 'oh', word: 'feelOhTrue' });
  });
  it('one pressed before there were kinds keeps its word and its face', () => {
    expect(LINE_REACTIONS.map(kind => [saidAs(kind).face, saidAs(kind).word])).toEqual([['moved', 'feelMoved'], ['me', 'feelMe'], ['try', 'feelTry'], ['think', 'feelThink'], ['no', 'feelNo']]);
    expect(saidAs('moved', null).word).toBe('feelMoved');
  });
  it('a statement nobody named, or named oddly, is never guessed', () => {
    const lines = ['고친 자리가 보이는 물건을 고르는 편이에요.', '작은 서점은 책보다 의자를 먼저 들이는 게 나을지도 몰라요. 오래 앉은 사람이 책을 고르니까요.', '잘 만든 사과는 이유보다 먼저 도착해요.', 'You keep the ones that were mended.', 'A small sign is for the people who already came.'];
    for (const line of lines) for (const does of [undefined, null, '', 'ME', 'love', 'ask']) expect(answeredBy(line, 'line', does), `${line} ${does}`).toBe('any');
    expect(answeredBy(lines[0]!, 'line', 'me')).toBe('me'); expect(answeredBy(lines[1]!, 'thought', 'idea')).toBe('idea');
  });
  it('how it ends is stronger than what it was called', () => {
    for (const does of ['me', 'idea', undefined]) { expect(answeredBy('마지막까지 남은 사람은 뭘 보고 있었어요?', 'line', does)).toBe('ask'); expect(answeredBy('그 노래를 한 명한테만 먼저 들려주면 어때요?', 'line', does)).toBe('todo'); expect(answeredBy('오늘 한 정거장만 먼저 내려 봐요.', 'line', does)).toBe('todo'); }
  });
  it('"did you try it?" is asked only of what they meant to do; unsure is no', () => {
    for (const saved of ['언젠가 동네 극장에서 혼자 영화를 보고 와야지. 내일 가 봐야지', '작은 전시를 열어 보고 싶다', '할머니한테 요리 배우고 싶어', '이번엔 손으로 써 볼까?', '친구들이랑 새벽 시장 가기', 'I want to learn to bind a book.', 'Let’s cook for the whole floor.']) expect(meansToDo(saved), saved).toBe(true);
    for (const saved of ['빈 의자', '글쓰기', '비 오는 날 이야기', '엄마가 보고 싶다', '우리 동네에도 이런 저녁이 있으면 좋겠다', '밤새 종이로 앱 화면을 그렸다', '사과를 먹는 남자', '사라지고 싶다', 'Stay close to the work.', 'I want to be alone.', 'The bench was still warm.', '']) expect(meansToDo(saved), saved).toBe(false);
  });
  it('what the thing is settles a memo, a principle, a pattern and an evening', () => {
    expect([answeredBy('save:1', 'save'), answeredBy('먼저 해 보고 권한다.', 'principle'), answeredBy('작은 방을 선호한다.', 'pattern'), answeredBy('어제는 전부 먹는 얘기였네요.', 'night')]).toEqual(['memory', 'me', 'me', 'today']);
  });
});
