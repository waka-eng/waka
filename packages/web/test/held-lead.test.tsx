// @vitest-environment jsdom
/**
 * A NEW LINE: HELD WHILE YOU LOOK, LIT ONCE WHEN YOU MEET IT (founder,
 * 2026-12-26: the person finds out the top of mind changed by "a soft glow,
 * once"; and the standing law, nothing moves unless the user moved it).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The two hooks are mounted in a
 * small stand-in for home's bubble and driven with plain props; the clock is
 * vitest's fake timer and the storage is jsdom's own `localStorage`.
 */
import { act, useMemo } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Entry } from '../src/lib/data';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { homeLines } from '../src/lib/home-lines';
import { keepRead, readBefore, useLineRead } from '../src/lib/lines-read';
import { LEAD_AWAY_MS, LEAD_GLOW_MS, LEAD_OWN_MOVE_MS, lineMark, useHeldReading, useLeadGlow } from '../src/lib/held-lead';

type Line = { id: string; body: string };
const NONE: Line[] = [];
function Bubble({ lead, more = NONE, away = false, moving = false, movedAt, presses = 0, saves = 0 }: { movedAt?: number; presses?: number; saves?: number; lead: Line | null; /** The lines behind it. */ more?: Line[]; away?: boolean; moving?: boolean }) {
  const entries = useMemo(() => lead && [lead, ...more].map((row, sortOrder) => ({ ...row, citedSignals: [], pinned: false, sortOrder } as unknown as Entry)), [lead, more]);
  const { first: shown, behind } = useHeldReading(entries, { moving, movedAt, presses, saves, scope: null });
  const glows = useLeadGlow('profile-1', shown?.body ?? null, !away);
  return <p data-new-line={glows ? '' : undefined} data-behind={behind.map(row => row.body).join(' | ')}>{shown?.body ?? ''}</p>;
}

let host: HTMLDivElement, root: Root;
const line = () => host.querySelector('p')!;
const show = (props: Parameters<typeof Bubble>[0]) => act(async () => root.render(<Bubble {...props} />));
const OLD = { id: 'e1', body: 'You keep choosing places over plans.' };
const NEW = { id: 'e2', body: 'You want the city and the quiet at once.' };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); vi.useFakeTimers();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

const OTHER = { id: 'e3', body: 'A third line.' };
it('never swaps the line: not in a minute, nor for a page opened over it and closed (founder, 2026-12-30)', async () => {
  await show({ lead: OLD });
  await show({ lead: NEW });
  expect(line().textContent, 'the sentence changed under the reader').toBe(OLD.body);
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  await show({ lead: NEW }); await show({ lead: NEW, away: true }); await show({ lead: NEW });
  expect(line().textContent).toBe(OLD.body);
  await show({ lead: NEW, saves: 1 });
  expect(line().textContent, 'a save is their own move').toBe(NEW.body);
});

it('nor for another window in front, however long; a later day come back to opens on what is newest', async () => {
  vi.setSystemTime(new Date(2026, 5, 1, 9));
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  const see = (state: 'hidden' | 'visible') => act(async () => { visibility.mockReturnValue(state); document.dispatchEvent(new Event('visibilitychange')); });
  const awayFor = async (ms: number) => { await see('hidden'); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await see('visible'); };
  try {
    await show({ lead: OLD }); await show({ lead: NEW });
    for (const ms of [5_000, LEAD_AWAY_MS + 1, 2 * 3_600_000]) { await awayFor(ms); await show({ lead: NEW }); expect(line().textContent, `${ms}`).toBe(OLD.body); }
    vi.setSystemTime(new Date(2026, 5, 2, 9)); await show({ lead: NEW });
    expect(line().textContent, 'four in the morning passed under a reader').toBe(OLD.body);
    await awayFor(1_000);
    expect(line().textContent, 'an open tab kept the old line').toBe(NEW.body);
  } finally { visibility.mockRestore(); }
});

/* Review, 2026-12-30: they said no to a pattern, pressed on to another dot, and the reading that no brought took its place. */
it('an own move is over once they press on: what it brings waits behind', async () => {
  const at = Date.now();
  await show({ lead: OLD, moving: true, movedAt: at }); await show({ lead: OLD, moving: true, movedAt: at, presses: 1 });
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  await show({ lead: NEW, moving: true, movedAt: at, presses: 1 }); expect(line().textContent, 'still being read again').toBe(OLD.body);
  await show({ lead: NEW, movedAt: at, presses: 1 }); expect(line().textContent, 'within twenty seconds of the no').toBe(OLD.body);
  await show({ lead: NEW, movedAt: at, presses: 2 }); expect(line().dataset.behind, 'it never came').toContain(NEW.body);
  await show({ lead: OTHER, movedAt: Date.now() + 1, presses: 2 }); expect(line().textContent, 'a new move of theirs shows at once').toBe(OTHER.body);
});

it('shows at once what the person changed themselves, and a first line', async () => {
  await show({ lead: null });
  await show({ lead: OLD });
  expect(line().textContent, 'a first reading waited').toBe(OLD.body);
  /* the same entry in other words is not theirs unless they are changing it */
  await show({ lead: { ...OLD, body: 'In other words.' } });
  expect(line().textContent, 'a rewording changed what they read').toBe(OLD.body);
  await show({ lead: { ...OLD, body: 'In my own words.' }, moving: true });
  expect(line().textContent).toBe('In my own words.');
  /* Not quite: they asked, and the answer lands a moment after the asking ends */
  await show({ lead: { ...OLD, body: 'In my own words.' }, moving: true });
  await show({ lead: NEW });
  expect(line().textContent).toBe(NEW.body);
  /* long after their act, the next line is the background's again and waits */
  await act(async () => { await vi.advanceTimersByTimeAsync(LEAD_OWN_MOVE_MS + 1); });
  await show({ lead: { id: 'e3', body: 'A third line.' } });
  expect(line().textContent).toBe(NEW.body);
});

it('glows once the first time a wording is seen, and never again for it', async () => {
  await show({ lead: OLD });
  expect(line().hasAttribute('data-new-line'), 'a new line did not glow').toBe(true);
  /* the words themselves are not kept on the device, only a mark of them */
  expect(localStorage.getItem('waka:lead-seen:profile-1')).toBe(lineMark(OLD.body));
  expect(JSON.stringify({ ...localStorage })).not.toContain('places over plans');
  await act(async () => { await vi.advanceTimersByTimeAsync(LEAD_GLOW_MS + 1); });
  expect(line().hasAttribute('data-new-line'), 'the glow did not settle').toBe(false);
  /* home is opened again with the same wording, even under a new entry id */
  await act(async () => root.unmount()); root = createRoot(host);
  await show({ lead: { id: 'e9', body: OLD.body } });
  expect(line().hasAttribute('data-new-line'), 'the same line glowed twice').toBe(false);
});

it('keeps the glow for when the line is actually met, and gives a new wording its own', async () => {
  await show({ lead: OLD }); await act(async () => { await vi.advanceTimersByTimeAsync(LEAD_GLOW_MS + 1); });
  /* the new line arrives with a save, while a page is open over home: nothing is lit behind it */
  await show({ lead: NEW, away: true, saves: 1 });
  expect(localStorage.getItem('waka:lead-seen:profile-1')).toBe(lineMark(OLD.body));
  await show({ lead: NEW, saves: 1 });
  expect(line().textContent).toBe(NEW.body);
  expect(line().hasAttribute('data-new-line')).toBe(true);
});

it('is said in light alone, and plays nothing under reduced motion', () => {
  const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/claims.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  expect(css).toMatch(/\.jar-char-bubble\[data-new-line\]\s*\{\s*animation:\s*waka-lead-glow [^;]* 1;\s*\}/);
  const frames = css.slice(css.indexOf('@keyframes waka-lead-glow'), css.indexOf('@media', css.indexOf('@keyframes waka-lead-glow')));
  expect(frames, 'the glow moves or resizes the bubble').not.toMatch(/transform|translate|scale|width|height|content/);
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.jar-char-bubble\[data-new-line\]\s*\{\s*animation:\s*none;\s*\}\s*\}/);
});

/* THE FIRST LINE AND THE DOTS ARE OF ONE READING (2026-12-28; the third time
   two dots said the same thing). Only the first line was held, so the reading
   that landed put the held line's own words behind it as a second one. */
it('holds the lines behind it with it, so a second one never says the first again and none goes while it is read', async () => {
  const rows = () => [line().textContent, line().dataset.behind];
  await show({ lead: OLD, more: [{ id: 'e3', body: 'What would staying cost?' }] });
  const before = rows();
  await show({ lead: NEW, more: [{ id: 'e4', body: OLD.body }, { id: 'e5', body: 'Who would you ask first?' }] });
  expect(rows(), 'a reading that landed changed what stood').toEqual(before);
  /* pressed on: a line behind never becomes the first, and what is new comes behind it */
  await show({ lead: NEW, more: [{ id: 'e4', body: OLD.body }], presses: 1 });
  expect(rows()).toEqual([OLD.body, `What would staying cost? | ${NEW.body}`]);
});
it('a line behind that a newer reading says first stays where it is, with its dot', async () => {
  await show({ lead: OLD, more: [NEW, OTHER] });
  await show({ lead: NEW, more: [OTHER] });
  expect([line().textContent, line().dataset.behind]).toEqual([OLD.body, `${NEW.body} | ${OTHER.body}`]);
  await show({ lead: NEW, more: [OTHER], presses: 1 });
  expect([line().textContent, line().dataset.behind]).toEqual([OLD.body, `${NEW.body} | ${OTHER.body}`]);
});

/* A LATER DAY OPENS ON WHAT THEY HAVE NOT READ (2026-12-28), and the day it is read it stays. */
function Reader({ entries }: { entries: Entry[] }) {
  const { first } = useHeldReading(entries, { moving: false, scope: 'profile-1' });
  useLineRead('profile-1', first?.body ?? null, true, first?.id);
  return <p>{first?.body}</p>;
}
it('stands three days of opening, then a later day opens on the statement not read yet, and keeps it as long', async () => {
  const both = [OLD, NEW].map((row, sortOrder) => ({ ...row, citedSignals: [], pinned: false, sortOrder } as unknown as Entry));
  const open = async () => { await act(async () => root.render(null)); await act(async () => root.render(<Reader entries={both} />)); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); }); return line().textContent; };
  for (const [day, hour] of [[1, 21], [1, 23], [2, 8], [5, 20], [6, 1]] as const) { vi.setSystemTime(new Date(2026, 5, day, hour)); expect(await open(), `${day}, ${hour}:00`).toBe(OLD.body); }
  for (const day of [6, 7, 9]) { vi.setSystemTime(new Date(2026, 5, day, 8)); expect(await open(), `${day}`).toBe(NEW.body); }
  vi.setSystemTime(new Date(2026, 5, 10, 8)); expect(await open(), 'with nothing unread, the reading as it is written').toBe(OLD.body);
  expect(JSON.stringify({ ...localStorage })).not.toContain('places');
});

/* NO SENTENCE FOR A MONTH (2026-12-29). With no new inspiration home said one sentence every day; now each has its three days. */
const ALSO = [{ entryId: 'x1', text: 'You are after a table that keeps people late.' }, { principleId: 'x2', text: 'Finish one thing before you show the next.' }];
const DAYS = Array.from({ length: 21 }, (_, at) => at + 1).map(day => new Date(2026, 5, day, 8));
/** What each day opens on; everything standing behind it is read on that day too, and the app is opened twice. */
async function weeks(entries: Entry[]) {
  const said: string[] = [];
  function Behind({ body }: { body: string }) { useLineRead('profile-1', body); return null; }
  for (const day of DAYS) for (const later of [0, 11]) {
    vi.setSystemTime(new Date(day.getTime() + later * 3_600_000));
    await act(async () => root.render(null)); await act(async () => root.render(<Reader entries={entries} />)); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    const words = line().textContent!;
    if (later) expect(words, 'the second opening of the day chose another').toBe(said.at(-1)); else said.push(words);
    await act(async () => root.render(<>{entries.map(row => <Behind key={row.id} body={row.body} />)}</>)); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  }
  return said;
}
/** Each on three days running. */
const three = (...lines: string[]) => lines.flatMap(one => [one, one, one]);
const reading = (rows: Array<Partial<Entry>>) => rows.map((row, sortOrder) => ({ citedSignals: [], groundSaves: [], pinned: false, ...row, sortOrder }) as unknown as Entry);
it('with one statement in the reading, the days open on what else still holds before any is said again', async () => {
  const said = await weeks(reading([{ ...OLD, also: ALSO }]));
  /* Its own stands behind when it is not first, so it was read the day before, every day. */
  const [a, b] = ALSO.map(row => row.text) as [string, string];
  expect(said).toEqual(three(OLD.body, a, b, a, b, a, b));
});
it('with two statements and nothing else, they take turns though both are read every day', async () => {
  const said = await weeks(reading([OLD, NEW]));
  expect(said).toEqual(three(OLD.body, NEW.body, OLD.body, NEW.body, OLD.body, NEW.body, OLD.body));
});
it('one they pinned opens every day', async () => {
  expect(new Set(await weeks(reading([{ ...OLD, pinned: true, also: ALSO }, NEW])))).toEqual(new Set([OLD.body]));
});
it('an unread line of the reading comes before anything from beyond it, and an older line before a pattern under a question', () => {
  const read = new Map([[OLD.body, '2026-06-01 2026-06-01']]), of = (body: string) => read.get(body) ?? null;
  const asks = { id: 'q', body: 'What if you sang to four people first?', states: { signalId: 's', text: 'I feel most at home in a room with few people.' } };
  expect(homeLines(reading([{ ...OLD, also: ALSO }, asks, NEW]), of).first?.id).toBe(NEW.id);
  const { first, behind } = homeLines(reading([{ ...OLD, also: ALSO }, asks]), of);
  /* REPLACES "a pattern before an older line" (2026-12-30): one from day 3 opened day 12 as if it were a thought. */
  expect([first?.from, first?.id]).toEqual(['earlier', 'x1']);
  expect(homeLines(reading([OLD, asks]), of).first?.id, 'the only other thing there is to say').toBe('s');
  expect(behind.map(row => row.body), 'the line it took the place of is gone').toEqual([OLD.body, asks.body]);
  /* the same thing in the words of the pattern is not another thing to say */
  expect(homeLines(reading([{ ...OLD, also: [{ entryId: 'x3', text: OLD.body }] }]), of).first?.id).toBe(OLD.id);
});
/* WHAT THEY PUT RIGHT AND A LINE NOT READ YET, ON ONE DAY (2026-12-29): their words stand that day, over a pattern
   and an earlier line nobody has said anything of. They wrote them, so they are never unread; but a new reading can land over them before they stood. */
it('their own words stand their three days before an unread line does, from the next day if they left at once, and never keep a reading unread', async () => {
  const words = 'I mind who is there more than the room.', right = { entryId: 'x0', text: words, old: 'You want a small room.' };
  const asks = { id: 'q', body: 'What if you sang to four people first?', states: { signalId: 's', text: 'I feel most at home in a room with few people.' } };
  const open = async (entries: Entry[], stays = 0) => { await act(async () => root.render(null)); await act(async () => root.render(<Reader entries={entries} />)); await act(async () => { await vi.advanceTimersByTimeAsync(stays); }); return line().textContent; };
  for (const entries of [reading([{ ...OLD, also: [right, ...ALSO] }, asks]), reading([{ ...asks, states: right, also: ALSO }])]) {
    localStorage.clear();
    /* the first line was read the day before; they put another right, and leave at once */
    vi.setSystemTime(new Date(2026, 5, 1, 8)); keepRead('profile-1', OLD.body);
    vi.setSystemTime(new Date(2026, 5, 2, 8)); keepRead('profile-1', words);
    expect(await open(entries), 'another line took the place of their words').toBe(words);
    expect(homeLines(entries, readBefore('profile-1', '2026-06-02')).first?.old).toBe(right.old);
    vi.setSystemTime(new Date(2026, 5, 3, 8));
    expect(await open(entries, 3_000), 'their words never had their day').toBe(words);
    for (const day of [4, 5]) { vi.setSystemTime(new Date(2026, 5, day, 8)); expect(await open(entries, 3_000)).toBe(words); }
    vi.setSystemTime(new Date(2026, 5, 6, 8));
    expect([ALSO[0]!.text, asks.states.text], 'their own words were news to them').toContain(await open(entries));
  }
  expect(homeLines(reading([{ ...asks, states: right, also: ALSO }]), readBefore('profile-1', '2026-06-06')).allRead, 'their own words kept the reading unread').toBe(true);
});
it('reads the days kept by the version before this one', async () => {
  localStorage.setItem('waka:lines-read:profile-1', JSON.stringify([[lineMark(OLD.body), '2026-05-20']]));
  expect(readBefore('profile-1', '2026-06-01')(OLD.body)).toMatch(/^2026-05-20/);
});

it('counts a line as read once the window is back for a moment, when it was put away before that', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  const see = (state: 'hidden' | 'visible') => act(async () => { visibility.mockReturnValue(state); document.dispatchEvent(new Event('visibilitychange')); });
  const read = () => localStorage.getItem('waka:lines-read:profile-1');
  try {
    await act(async () => root.render(<Reader entries={[{ ...OLD, pinned: false, sortOrder: 0 } as unknown as Entry]} />));
    await see('hidden'); await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    expect(read(), 'read by nobody').toBeNull();
    await see('visible'); await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(read(), 'the wait never began again').toContain(lineMark(OLD.body));
  } finally { visibility.mockRestore(); }
});
