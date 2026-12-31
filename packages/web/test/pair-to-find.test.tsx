// @vitest-environment jsdom
/** WHICH ONE DOES THIS GO WITH? (founder, 2026-12-28; `components/PairToFind`).
 *
 * The last of what WAKA says at home, when the server has a pair: one of the
 * person's saves and two earlier ones, one of them joined to it. Held here:
 * where it may stand and where never, that both answers are met the same way
 * with nothing scored, that it is kept while they are home and not offered
 * again on this device, one a day, what the keyboard and a screen reader
 * are given, and that a friend can be asked only once it is found.
 *
 * REPLACES 2026-12-28, earlier (founder, of the pair found, under the bubble:
 * "디자인이 이상해"): the pair, its light, the next question and the friend all
 * stood at the bubble once it was found. The bubble says the answer and has one
 * row; the two, the question and the friend are on the page it opens.
 *
 * And (first-week audit, 2026-12-28) that what WAKA says of the two can be
 * called wrong, by the path every other line has.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (three saves, one reading), `lib/api` (`correctSaveReaction`, the one
 * write of that answer; `fetchSaveReaction`, where the line it answers is read again; `fetchPairToFind` and `fetchBeside`, the
 * server's answers, and the verbs a mounted world asks for on boot),
 * `lib/api/top-of-mind` (`fetchPastThoughts`: none, but where a test gives some),
 * `lib/auth-context` (a signed-in owner), `components/ConversationPanel`
 * (a stand-in recording what home hands the chat), and `helpers/canvas-stub`
 * (the canvas and the viewport) and the clock; `lib/motion`'s
 * `prefersStillness` is answered yes in one test, and
 * `lib/pair-card`'s drawing is a blank picture in one (jsdom has no canvas). The home, its lines and the hook that keeps the pair are real.
 * All words are invented.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import * as motion from '../src/lib/motion';
import { correctSaveReaction, fetchBeside, fetchPairToFind, fetchSaveReaction, fetchUnsaidReaction, type PairToFind } from '../src/lib/api';
import { dayKey } from '../src/lib/archive-days';
import { fetchPastThoughts } from '../src/lib/api/top-of-mind';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
import * as pairCard from '../src/lib/pair-card';
import { pairSides, readPlayed, usePairToFind } from '../src/lib/pair-to-find';
import { keepTyped, readTyped } from '../src/lib/typed-answers';

const FACTS = vi.hoisted(() => ({ inspirations: [1, 2, 3].map(n => ({ id: `kept-${n}`, text: `Something ${n}`, daysAgo: n })) }));
const CHAT = vi.hoisted(() => ({ opener: null as unknown }));
vi.mock('../src/lib/data', async original => ({
  ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'tension', body: 'What WAKA says first.', belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder: 0, citedSignals: [], createdMs: Date.now(), asks: [] }] }),
}));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPairToFind: vi.fn(), fetchBeside: vi.fn(async () => ({ own: null, beside: [] })), fetchUnsaidReaction: vi.fn(async () => null), correctSaveReaction: vi.fn(async () => undefined),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })),
}));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), fetchPastThoughts: vi.fn(async () => ({ thoughts: [], next: null })) }));
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: (props: Record<string, unknown>) => { CHAT.opener = props; return null; } }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OWN = 'The potter sits alone by the kiln.', OLD = 'The baker lights the oven alone.', OTHER = 'Someone came up with a question.', WHY = 'Both keep a fire on alone.', ASK = 'When do I keep my own fire on?';
const lit = (of: string) => [{ start: of.indexOf('alone'), end: of.indexOf('alone') + 5, text: 'alone' }];
const PAIR: PairToFind = {
  own: { id: id(1), words: OWN, photoId: null, savedAt: '2026-12-10T00:00:00Z' },
  pair: { save: { id: id(2), words: OLD, photoId: null, savedAt: '2026-11-10T00:00:00Z', lit: lit(OLD), ownLit: lit(OWN) }, why: WHY },
  other: { id: id(3), words: OTHER, photoId: null, savedAt: '2026-11-20T00:00:00Z' }, asks: [ASK],
};
const SCOPE = { accountId: 'account-1', profileId: VIEWER_ID };

let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); CHAT.opener = null; vi.mocked(fetchPairToFind).mockReset().mockResolvedValue(PAIR); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const $ = <E extends HTMLElement = HTMLElement>(query: string) => world.container.querySelector<E>(query);
const says = () => $('.jar-char-bubble .jar-char-bubble-reading')?.textContent?.trim() ?? null;
const dots = () => [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const choices = () => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-pair-pick button')];
const row = () => $<HTMLElement>('.jar-char-bubble-door') ?? $('.jar-char-bubble [data-opens]');
/** Found, the two stand together on their own page (2026-12-28; they stood under the bubble). */
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
const together = () => [...page()!.querySelectorAll<HTMLElement>('.waka-line-from')].map(one => one.dataset.groundSave);
async function openPage() { await act(async () => { row()!.click(); }); await settle(); }
async function toDot(at: number) { await act(async () => { dots().at(at)!.click(); }); await settle(); }
async function open() { world = await mountWorld(FACTS); await settle(); await toDot(-1); }
async function press(card: string) { await act(async () => { choices().find(one => one.dataset.groundSave === card)!.click(); }); await settle(); }

it('is the last of what is said, never the first, and asked for the person themselves', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(says()).toBe('What WAKA says first.');
  expect(dots()).toHaveLength(2);
  expect($('.waka-pair-pick'), 'it was asked without being gone to').toBeNull();
  await toDot(-1);
  expect(says()).toBe(en.pairAsk);
  expect(dots().at(-1)!.getAttribute('aria-current')).toBe('true');
  const [day, played, scope] = vi.mocked(fetchPairToFind).mock.calls[0]!;
  expect([day, played, scope]).toEqual([dayKey(Date.now()), [], { profile: VIEWER_ID }]);
});

it('has no dot when there is no pair, or when the asking fails', async () => {
  vi.mocked(fetchPairToFind).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(dots()).toHaveLength(0);
  world.unmount();
  vi.mocked(fetchPairToFind).mockRejectedValue(new Error('offline'));
  world = await mountWorld(FACTS); await settle();
  expect(dots()).toHaveLength(0);
  expect(says()).toBe('What WAKA says first.');
});

/* Nothing in the app stands on an agent's wall any more (its links land on
   the person's own home), so what is held is that the asking is theirs only. */
it('is asked and shown on the person\'s own wall only', () => {
  const home = readFileSync(resolve(process.cwd(), 'src/pages/Home.tsx'), 'utf8');
  expect(home).toMatch(/usePairToFind\(storageScope,\s*phase === 'ready' && atWall\.kind === 'self' && /);
  expect(home).toMatch(/const pairGame = stays\.one\('pair', stillDays \|\| atWall\.kind !== 'self' \? null : pairNow,/);
});

/* 2026-12-28, REPLACES "stands down when one is": the line about a save is a dot
   that stands until they press on, so the pair is a later dot and is never said over it. */
it('is a later dot while a save is being answered, and takes nothing\'s place', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'late', text: 'A saved thing', thought: 'A thought about it.' });
  world = await mountWorld(FACTS); await settle(4);
  expect(says(), 'home opened on something other than its first line').toBe('What WAKA says first.');
  await act(async () => dots()[1]!.click()); await settle(8);
  expect(says()).toBe('A thought about it.');
  await settle(220);
  expect(says(), 'it left by itself').toBe('A thought about it.');
  expect(dots()).toHaveLength(3);
  await act(async () => dots()[0]!.click()); await settle(8);
  expect(says()).toBe('What WAKA says first.');
});

it('is gone with a save that is deleted', () => {
  let held: ReturnType<typeof usePairToFind> | undefined;
  const Hold = () => { held = usePairToFind(SCOPE, true, true); return null; };
  const root = createRoot(document.createElement('div'));
  return (async () => {
    await act(async () => { root.render(createElement(Hold)); }); await act(async () => {});
    expect(held!.game?.pair).toEqual(PAIR);
    await act(async () => { held!.gone(id(9)); });
    expect(held!.game).not.toBeNull();
    await act(async () => { held!.gone(id(3)); });
    expect(held!.game).toBeNull();
    await act(async () => { root.unmount(); });
  })();
});

it('shows the one save as itself and the two as buttons, with nothing lit and no day to pick by', async () => {
  await open();
  expect($('.waka-pair-own')!.tagName).toBe('SPAN');
  expect($('.waka-pair-own')!.textContent).toBe(OWN);
  expect(choices().map(one => one.textContent).sort()).toEqual([OLD, OTHER].sort());
  expect(choices().every(one => one.type === 'button' && !one.disabled)).toBe(true);
  expect($('.waka-pair-pick .waka-lit'), 'the words they share were lit before the pick').toBeNull();
  expect($('.waka-pair-pick .waka-line-save-day')).toBeNull();
  expect([...world.container.querySelectorAll('.jar-char-bubble [data-ground-save]')], 'a third card').toHaveLength(2);
  const named = $('.waka-pair-pick[role="group"]')!.getAttribute('aria-labelledby')!;
  expect(document.getElementById(named)!.textContent).toBe(en.pairAsk);
});

it.each([['the one WAKA had', id(2), en.pairSame], ['the other one', id(3), en.pairMine]])('meets %s with a line of its own and why, and one row to the two together', async (_, picked, line) => {
  await open();
  const status = $('.waka-pair-says')!;
  /* 2026-12-29: home's one region says it (`BubbleHeard`); this element is only where it is read from */
  const heard = document.querySelector('[data-heard][role="status"]')!;
  expect(heard).not.toBeNull();
  await press(picked);
  expect($('.waka-pair-says'), 'the words were drawn as a new element').toBe(status);
  expect(document.querySelector('[data-heard][role="status"]'), 'the region that is announced was replaced, so nothing would be').toBe(heard);
  expect(says()).toBe(`${line} ${WHY}`);
  expect(choices()).toHaveLength(0);
  expect($('.jar-char-bubble [data-ground-save], .waka-pair-own'), 'a card stood in or under what was said').toBeNull();
  expect([...world.container.querySelectorAll<HTMLElement>('.jar-char-bubble-door, .waka-under .jar-char-bubble-act')].map(one => one.title)).toEqual([en.worldLineTogether]);
  /* What was said of the two can be felt, as anything WAKA says can (2026-12-30). */
  expect(world.container.querySelectorAll('.waka-feel-one')).toHaveLength(3);
  expect(document.activeElement, 'the keyboard was left nowhere').toBe(row());
  await openPage();
  expect(together()).toEqual([id(2), id(1)]);
  expect([...page()!.querySelectorAll('.waka-lit')].map(one => one.textContent)).toEqual(['alone', 'alone']);
  expect(page()!.querySelectorAll('.waka-line-from')).toHaveLength(2);
  expect(page()!.querySelector('.waka-line-said')?.textContent).toBe(WHY);
});

it('answers the press with light under the finger while the other goes, and hears one press only', async () => {
  await open();
  const other = choices().find(one => one.dataset.groundSave === id(3))!, joined = choices().find(one => one.dataset.groundSave === id(2))!;
  await act(async () => { other.click(); joined.click(); });
  expect(other.className).toContain('waka-pair-picked');
  expect(other.className, 'the one they pressed left under their finger').not.toContain('waka-pair-goes');
  expect(joined.className).toContain('waka-pair-goes');
  expect(joined.className, 'the second press was heard').not.toContain('waka-pair-picked');
  await settle();
  expect(says()).toContain(en.pairMine);
});

it('with less motion, the answer is there at once', async () => {
  const less = vi.spyOn(motion, 'prefersStillness').mockReturnValue(true);
  try {
    await open();
    await act(async () => { choices()[0]!.click(); });
    expect(says()).toContain(WHY);
    expect(choices()).toHaveLength(0);
  } finally { less.mockRestore(); }
});

it('keeps what was picked while they are home, still when they come back to it, and does not take it from them', async () => {
  await open(); await settle(80);
  expect(says(), 'it was taken away while they were thinking').toBe(en.pairAsk);
  await press(id(3));
  await toDot(0);
  expect(says()).toBe('What WAKA says first.');
  await toDot(-1);
  expect(says()).toBe(`${en.pairMine} ${WHY}`);
  expect(choices(), 'it was asked again').toHaveLength(0);
  expect(document.activeElement, 'coming back to it took the keyboard from the dot').not.toBe(row());
});

it('goes back to the first line when pressed beside, or on Escape, with nothing said about it', async () => {
  await open();
  await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await settle();
  expect(says()).toBe('What WAKA says first.');
  await toDot(-1);
  await act(async () => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); }); await settle();
  expect(says()).toBe('What WAKA says first.');
  expect(dots()).toHaveLength(2);
  expect(readPlayed(SCOPE).ids, 'leaving it was kept as something').toEqual([]);
});

it('is not offered again on this device: not that day, and that pair never', async () => {
  await open(); await press(id(2));
  expect(readPlayed(SCOPE)).toEqual({ day: dayKey(Date.now()), ids: [id(1)] });
  expect(localStorage.length && Object.values({ ...localStorage }).join(), 'which one was picked was kept').not.toContain(id(2));
  world.unmount();
  vi.mocked(fetchPairToFind).mockClear();
  world = await mountWorld(FACTS); await settle();
  expect(dots()).toHaveLength(0);
  expect(fetchPairToFind).not.toHaveBeenCalled();
  world.unmount();
  const key = Object.keys({ ...localStorage }).find(one => one.endsWith(':pairs-found'))!;
  localStorage.setItem(key, JSON.stringify({ day: '2026-01-01', ids: [id(1)] }));
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchPairToFind).mock.calls[0]![1]).toEqual([id(1)]);
});

it('ends on their own next question, which opens a chat on what was said', async () => {
  await open(); await press(id(2));
  await openPage();
  const ask = page()!.querySelector<HTMLButtonElement>('.waka-line-ask')!;
  expect(ask.textContent).toBe(ASK);
  await act(async () => { ask.click(); }); await settle();
  expect(JSON.stringify(CHAT.opener)).toContain(WHY);
  expect(window.location.search + JSON.stringify(CHAT.opener)).toContain(ASK);
});

it('offers no chat when no question was stored for the line', async () => {
  vi.mocked(fetchPairToFind).mockResolvedValue({ ...PAIR, asks: null });
  await open(); await press(id(2));
  await openPage();
  expect([...page()!.querySelectorAll('.waka-line-asks button')].map(one => one.textContent)).toEqual([en.pairAskFriend]);
  expect(document.querySelector('[data-invites="chat"]:is(.jar-char-bubble-act, .waka-line-ask)')).toBeNull();
});

it('lets them ask a friend about the two once they are found, whichever they picked, and comes back to where it was', async () => {
  const card = vi.spyOn(pairCard, 'renderPairCard').mockResolvedValue(new Blob(['card'], { type: 'image/png' }));
  Object.assign(URL, { createObjectURL: () => 'blob:card', revokeObjectURL: () => undefined });
  try {
    await open();
    expect(world.container.textContent, 'it was offered before there was anything to ask about').not.toContain(en.pairAskFriend);
    await press(id(3));
    await openPage();
    const acts = [...page()!.querySelectorAll<HTMLButtonElement>('.waka-line-asks button')];
    expect(acts.map(one => one.textContent), 'a friend stood before their own question').toEqual([ASK, en.pairAskFriend]);
    expect(acts[1]!.className, 'the friend is as loud as the question').toBe('waka-line-aside');
    acts[1]!.focus();
    await act(async () => { acts[1]!.click(); }); await settle();
    const sheet = $('[role="dialog"].jar-thing-share')!;
    expect(sheet.getAttribute('aria-label')).toBe(en.pairAskFriend);
    expect(card.mock.calls[0]![0].sides.map(side => side.words)).toEqual([OWN, OLD]);
    expect(sheet.innerHTML, 'the answer was shown on the way to being asked').not.toContain(WHY);
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
    expect($('[role="dialog"].jar-thing-share')).toBeNull();
    expect(page(), 'Escape on the sheet put the page away too').not.toBeNull();
    expect(document.activeElement?.textContent).toBe(en.pairAskFriend);
    await act(async () => { page()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
    expect(page()).toBeNull();
    expect(says(), 'it did not come back to where it was').toBe(`${en.pairMine} ${WHY}`);
  } finally { card.mockRestore(); }
});

/* "다른 메모 옆에 놓기" (founder, 2026-12-29). */
it('puts another of theirs beside this one, each a page of its own, and Back goes through them one at a time to home', async () => {
  const other = (n: number, why: string, asks: string[] | null) => ({ id: id(n), why, asks, save: { id: id(n), words: `Another evening ${n}`, photoId: null, savedAt: '2026-12-01T09:00:00Z' } });
  vi.mocked(fetchBeside).mockResolvedValue({ own: { words: OWN }, beside: [
    { id: PAIR.own.id, why: WHY, asks: [ASK], save: PAIR.pair.save }, other(41, 'Both keep one lamp on.', null), other(42, 'Neither is asleep yet.', ['Who else is up?'])] });
  await open(); await press(id(2)); await openPage();
  const labels = () => [...page()!.querySelectorAll('.waka-line-asks button')].map(one => one.textContent), said = () => page()!.querySelector('.waka-line-said')!.textContent;
  const go = async (query: string) => { await act(async () => { page()!.querySelector<HTMLButtonElement>(query)!.click(); }); await settle(); await act(async () => { await vi.advanceTimersByTimeAsync(480); }); };
  const theirs = () => [...page()!.querySelectorAll<HTMLElement>('.waka-line-froms [data-ground-save]')].map(node => node.dataset.groundSave);
  expect(vi.mocked(fetchBeside).mock.calls[0]![0]).toBe(PAIR.own.id);
  expect(labels()).toEqual([en.worldLineBeside, en.pairAskFriend]);
  await go('[data-beside]');
  expect([said(), theirs(), labels()]).toEqual(['Both keep one lamp on.', [id(41), PAIR.own.id], [en.worldLineBeside, en.pairAskFriend]]);
  await go('[data-beside]');
  expect([said(), theirs(), labels()], 'with no other left the question is the row').toEqual(['Neither is asleep yet.', [id(42), PAIR.own.id], ['Who else is up?', en.pairAskFriend]]);
  await go('.waka-back'); expect(said()).toBe('Both keep one lamp on.');
  await go('.waka-back'); expect([said(), labels()[0]]).toEqual([WHY, en.worldLineBeside]);
  await act(async () => { page()!.querySelector<HTMLButtonElement>('.waka-back')!.click(); }); await settle();
  expect(page()).toBeNull();
});

it('a line, what was thought before it, then two beside each other: each "<" is one step, and no page has two rows', async () => {
  const thought = (id: string, text: string, at: string, live = false) => ({ id, text, at, live, follows: false, movedBy: [], groundSaves: [] });
  vi.mocked(fetchPastThoughts).mockResolvedValue({ thoughts: [thought('entry', 'What WAKA says first.', '2026-12-20T00:00:00Z', true), thought('old', 'What was thought before.', '2026-12-01T00:00:00Z')], next: null } as never);
  vi.mocked(fetchBeside).mockResolvedValue({ own: { words: OWN }, beside: [
    { id: id(41), why: 'Both keep one lamp on.', asks: null, save: { id: id(41), words: 'Another evening', photoId: null, savedAt: '2026-12-01T09:00:00Z' } }] } as never);
  world = await mountWorld(FACTS); await settle();
  const seen: string[] = [];
  /* The two ways of past thoughts are one control, back and on (2026-12-31), not rows that ask. */
  const where = () => { const at = page(); if (at) seen.push(String(at.querySelectorAll('.waka-line-ask:not(.waka-past-ways > *)').length)); return !at ? 'home' : at.dataset.wayOut === 'past' ? 'past' : at.querySelector('.waka-line-said')!.textContent; };
  const go = async (query: string) => { await act(async () => { page()!.querySelector<HTMLElement>(query)!.click(); }); await settle(); await act(async () => { await vi.advanceTimersByTimeAsync(480); }); return where(); };
  const aside = () => page()!.querySelector('.waka-line-aside')?.textContent;
  await openPage(); expect(where()).toBe('What WAKA says first.');
  expect(await go('.waka-line-aside')).toBe('past');
  await go('.waka-past-ways > :first-child');
  expect(await go('[data-thought="old"]')).toBe('What was thought before.');
  expect(aside(), 'a door back into the page they came from').toBeUndefined();
  expect(await go('.waka-back')).toBe('past');
  await go('.waka-past-ways > :last-child');
  expect(await go('[data-thought="entry"]')).toBe('What WAKA says first.');
  expect(aside()).toBeUndefined();
  expect(await go('.waka-back')).toBe('past');
  expect(await go('.waka-back')).toBe('What WAKA says first.');
  expect(aside(), 'the way to what was before went once it had been used').toBe(en.pastOpens);
  expect(await go('.waka-back')).toBe('home');
  await toDot(-1); await press(id(2)); await openPage(); expect(where()).toBe(WHY);
  expect(await go('[data-beside]')).toBe('Both keep one lamp on.');
  expect(await go('.waka-back')).toBe(WHY);
  expect(await go('.waka-back')).toBe('home');
  expect(seen.every(rows => Number(rows) <= 1), seen.join()).toBe(true);
});

it('puts the joined one on a side of its own: the same each time, and either', () => {
  const sides = Array.from({ length: 40 }, (_, n) => pairSides({ ...PAIR, own: { ...PAIR.own, id: id(100 + n) } })[0].id === id(2));
  expect(sides).toEqual(Array.from({ length: 40 }, (_, n) => pairSides({ ...PAIR, own: { ...PAIR.own, id: id(100 + n) } })[0].id === id(2)));
  const left = sides.filter(Boolean).length;
  expect(left).toBeGreaterThan(10); expect(left).toBeLessThan(30);
});

it('scores nobody, in either language', () => {
  const lines = [en, ko].flatMap(words => [words.pairAsk, words.pairSame, words.pairMine, words.pairAskFriend, words.pairCardAsks]);
  expect(lines.every(Boolean)).toBe(true);
  for (const line of lines) expect(line).not.toMatch(/wrong|right|correct|score|again|\d|틀렸|맞았|정답|점|다시/iu);
});

/* THE CREATURE IS CLEAR OF WHAT IS UNDER THE BUBBLE, OR OUT OF SIGHT, NEVER
   HALF (lead, 2026-12-28). MOVED from `home-line-alone.test.tsx`: the two to
   pick between are the one thing home still draws there. jsdom lays nothing
   out, so the bubble's height is given: what is held is where the world puts
   the creature for it. */
it.each([
  ['a short one leaves it where it is', 40, 'same'],
  ['a tall one moves it down, wholly clear', 420, 'down'],
  ['one that leaves no room above the bar sends it out of sight, and the tail with it', 700, 'out'],
] as const)('%s', async (_, height, goes) => {
  setViewport(390, 844);
  const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('jar-char-bubble-body') ? height : 0; });
  try {
    world = await mountWorld(FACTS); await settle();
    const jar = $('.jar')!, px = (name: string) => parseFloat(jar.style.getPropertyValue(name)), rest = px('--jar-char-mid');
    /* the bar, where a 844px phone draws it (the canvas stub gives every box the whole page) */
    $('.waka-home-bar')!.getBoundingClientRect = () => new DOMRect(0, 752, 390, 64);
    await toDot(-1);
    const bubble = $('.jar-char-bubble:has(.waka-pair-pick)')!, mid = px('--jar-char-mid'), head = mid - px('--jar-char') / 2;
    expect(bubble.hasAttribute('data-over')).toBe(goes === 'out');
    if (goes === 'same') expect(mid).toBe(rest);
    if (goes === 'down') { expect(head).toBeGreaterThanOrEqual(height + 12); expect(mid + px('--jar-char') / 2).toBeLessThan(844); }
    if (goes === 'out') expect(head).toBeGreaterThan(844);
    await press(id(2));
    expect([px('--jar-char-mid'), bubble.hasAttribute('data-over')], 'picked, it did not come back').toEqual([rest, false]);
  } finally { tall.mockRestore(); setViewport(1280, 900); }
});

/** The two are found, their page is open, and "Not quite" is pressed there. */
async function notQuite(first = () => {}) {
  await open(); first(); await press(id(2)); await openPage();
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click());
  const act1 = [...document.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(one => one.textContent === en.worldReadingNotQuite);
  expect(act1, 'what was said of the two could not be called wrong').toBeTruthy();
  await act(async () => act1!.click()); await settle();
}
async function answer(words: string) {
  const field = $<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => $<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
}

it('can be called wrong: their words stand where the line was, until they go on, and the old line is not said again', async () => {
  await notQuite();
  expect(says(), 'the line they are answering is not there to be looked at').toBe(WHY);
  await answer('Neither of them is alone.');
  expect(vi.mocked(correctSaveReaction)).toHaveBeenLastCalledWith(id(1), WHY, 'Neither of them is alone.', { profile: VIEWER_ID });
  expect($('.jar-char-bubble del')?.textContent).toBe(WHY);
  expect(says()).toBe('Neither of them is alone.');
  expect($('.jar-char-bubble')!.textContent, 'it promised to rethink, and nothing is being rethought').not.toContain(en.worldReadingRethinking);
  expect(row(), 'a row stood under an answer that needs none').toBeNull();
  /* They go on: the line it said first, and no dot goes back to the old one. */
  await act(async () => { $<HTMLButtonElement>('.jar-char-press')!.click(); }); await settle();
  expect(says()).toBe('What WAKA says first.');
  expect($('.jar-char-bubble del')).toBeNull();
  expect(dots()).toHaveLength(0);
});

it('gives their words back when they did not go', async () => {
  vi.mocked(correctSaveReaction).mockRejectedValueOnce(new Error('no'));
  await notQuite(); await answer('Neither of them is alone.');
  expect($<HTMLInputElement>('.waka-home-bar-answer-field')?.value).toBe('Neither of them is alone.');
  expect($('.jar-char-bubble del')).toBeNull();
});

it('pressed again over words left half typed, it gives them back and does not say that they were not sent', async () => {
  const field = () => $<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await notQuite(() => keepTyped({ accountId: 'account-1', profileId: VIEWER_ID }, `pair:${id(1)}`, { text: 'Neither of' }));
  expect(field().value).toBe('Neither of'); expect(world.container.textContent).not.toContain(en.worldFixedNotSavedHere);
});

it('says so when they had gone on before it failed, leaves what they read, and gives them back at a press', async () => {
  let fail!: (reason: Error) => void; const slow = () => new Promise<never>((_, reject) => { fail = reject; });
  vi.mocked(correctSaveReaction).mockImplementationOnce(slow as never);
  await notQuite(); await answer('Neither of them is alone.');
  await act(async () => { $<HTMLButtonElement>('.jar-char-press')!.click(); }); await settle();
  expect(says()).toBe('What WAKA says first.');
  await act(async () => fail(new Error('500'))); await settle();
  expect(world.container.textContent, 'their words were on the device and home said nothing').toContain(en.worldFixedNotSaved);
  expect(says(), 'what they read changed by itself').toBe('What WAKA says first.'); expect($('.waka-home-bar-answer-field')).toBeNull();
  await act(async () => $<HTMLButtonElement>('.waka-home-bar-notice-open')!.click()); await settle();
  expect($<HTMLInputElement>('.waka-home-bar-answer-field')?.value).toBe('Neither of them is alone.'); expect(says()).toBe(WHY);
  expect($('.waka-home-bar-notice')!.textContent, 'it asks to be pressed and cannot be').toBe(en.worldFixedNotSavedHere); expect($('.waka-home-bar-notice-open')).toBeNull();
  await act(async () => $<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  expect(vi.mocked(correctSaveReaction)).toHaveBeenLastCalledWith(id(1), WHY, 'Neither of them is alone.', { profile: VIEWER_ID });
});

/* WHAT WAS HALF TYPED COMES BACK HERE TOO (first-week audit, 2026-12-28): the
   phone closed the app on it. Each page's words are its own. */
const field = () => $<HTMLInputElement>('.waka-home-bar-answer-field');
async function type(words: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), words); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
}
async function again() { world.unmount(); world = await mountWorld(FACTS); await settle(); }
const link = { save: PAIR.pair.save, why: WHY };

it('keeps what was half typed about the two, and home opens on it with the line it answers, until it is sent', async () => {
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', thought: 'A thought of its own.', link } as never);
  await notQuite(); await type('Neither of th');
  expect(readTyped(SCOPE, `pair:${id(1)}`)?.text).toBe('Neither of th');
  expect(JSON.stringify({ ...localStorage }), 'the sentence itself was left on the device').not.toContain('A thought of its own.');
  await again();
  expect([says(), field()?.value], 'the words were gone, or stood under another line').toEqual([WHY, 'Neither of th']);
  expect(document.activeElement, 'a keyboard came up unasked').not.toBe(field());
  await answer('Neither of them is alone.');
  expect(vi.mocked(correctSaveReaction)).toHaveBeenLastCalledWith(id(1), WHY, 'Neither of them is alone.', { profile: VIEWER_ID });
  await again();
  expect(field(), 'sent, and still in the field').toBeNull();
});

/* REPLACES the same case for words under an inspiration's drawing: no drawing
   says anything now (2026-12-29), and nothing half typed is left asking about one. */
it('an inspiration\'s own page keeps its own, and "<" puts them away', async () => {
  const of = 'save', line = 'A thought of its own.';
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', thought: line, link } as never);
  keepTyped(SCOPE, `drawn:${id(1)}`, { text: 'Under a drawing' }); keepTyped(SCOPE, `${of}:${id(1)}`, { text: 'It is not th' });
  world = await mountWorld(FACTS); await settle();
  expect([says(), field()?.value]).toEqual([line, 'It is not th']);
  await type('It is not the oven'); expect(readTyped(SCOPE, `${of}:${id(1)}`)?.text).toBe('It is not the oven');
  await act(async () => $<HTMLButtonElement>('.waka-home-bar-answer-back')!.click()); await settle();
  expect([says(), field(), readTyped(SCOPE, `${of}:${id(1)}`)]).toEqual(['What WAKA says first.', null, null]);
  await again(); expect(field()).toBeNull();
});

it('with the line gone or already put right, home opens as it does and the words go; not read, they wait', async () => {
  const about = `pair:${id(1)}`;
  for (const now of [{ phase: 'none' }, { phase: 'ready', link: { ...link, why: 'Neither is alone.' }, old: WHY }]) {
    vi.mocked(fetchSaveReaction).mockResolvedValue(now as never); keepTyped(SCOPE, about, { text: 'It is' });
    world = await mountWorld(FACTS); await settle();
    expect([says(), field(), readTyped(SCOPE, about)]).toEqual(['What WAKA says first.', null, null]);
    world.unmount();
  }
  vi.mocked(fetchSaveReaction).mockRejectedValue(new Error('no')); keepTyped(SCOPE, about, { text: 'It is' });
  await notQuite();
  expect(field()?.value, 'pressed again, it began empty').toBe('It is');
});
