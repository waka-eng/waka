// @vitest-environment jsdom
/**
 * YOUR WEEK, IN ONE LINE (insight goal, phase 5, 2026-11-26).
 *
 * The creature offers the week as its own line, the one after the reading
 * (never in the reading's place: 2026-11-29, the first load of a week opened
 * on the offer and only a reload brought the reading back); See it opens a
 * card with the line and the week it covers; Share sends the line alone.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (one save, and a reading when a case sets one), `lib/api` (the verbs a mounted world
 * asks for on boot, and `fetchWeeklyLine`, the server's answer for the
 * week), `lib/auth-context` (a signed-in owner) and the canvas
 * (`helpers/canvas-stub`, plus a stand-in `toBlob` and object URL, which
 * jsdom does not make). The page, the offer, the drawn card, the sheet and
 * the share path are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { fetchWeeklyLine } from '../src/lib/api';
import { weekCardLocale, weekRange } from '../src/components/WeeklyCard';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'one', text: 'Walked home the long way.', daysAgo: 1 }] }));
const READ = vi.hoisted(() => ({ body: null as string | null }));
const WEEK = { week: { from: '2026-11-20T12:00:00.000Z', to: '2026-11-26T12:00:00.000Z' }, line: 'Making the next step small enough to take.', saveIds: ['one', 'two'] };
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async (profile?: string) => READ.body === null ? null : { id: 'reading-1', profileId: profile ?? 'profile-viewer', version: 1, reason: 'regenerated', createdMs: Date.now(),
    entries: [{ id: 'entry-one', type: 'hypothesis', body: READ.body, belief: null, prompt: null, locked: false, pinned: true, dismissed: false, sortOrder: 0, citedSignals: [], createdMs: Date.now() }] } }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchWeeklyLine: vi.fn(async () => null) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined;
beforeAll(() => {
  installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  /* jsdom draws nothing and makes no files: the card's canvas hands back a
     stand-in PNG, and an object URL stands for it. */
  HTMLCanvasElement.prototype.toBlob = function toBlob(done: BlobCallback) { done(new Blob(['png'], { type: 'image/png' })); };
  URL.createObjectURL = () => 'blob:week'; URL.revokeObjectURL = () => undefined;
});
beforeEach(() => { READ.body = null; localStorage.clear(); vi.mocked(fetchWeeklyLine).mockReset().mockResolvedValue(null); });
afterEach(() => { world?.unmount(); world = undefined; document.querySelector('.waka-week')?.remove(); });
async function settle() { for (let turn = 0; turn < 8; turn += 1) { await world!.step(50); await act(async () => { await Promise.resolve(); }); } }
const bubbles = () => [...world!.container.querySelectorAll('.jar-char-bubble')].map(node => node.textContent ?? '');
const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const READING = 'You keep taking the long way home.';
/** Steps the creature to the line a dot names, through its dissolve. */
async function toLine(index: number) {
  await act(async () => dots()[index]!.click());
  for (let turn = 0; turn < 4; turn += 1) { await world!.step(40); await act(async () => { await Promise.resolve(); }); }
}
const weekOffer = () => [...world!.container.querySelectorAll<HTMLElement>('.jar-char-bubble')].find(node => node.textContent?.includes('Your week, in one line.'));

it('opens on the reading, and the week is the next line, never in its place', async () => {
  READ.body = READING;
  vi.mocked(fetchWeeklyLine).mockResolvedValue(WEEK);
  world = await mountWorld(FACTS); await settle();
  expect(bubbles().some(text => text.includes(READING)), 'the reading was not the first line').toBe(true);
  expect(weekOffer(), 'the week took the reading\'s place on load').toBeUndefined();
  /* One more dot while there is a week to offer, right after the reading's. */
  const withWeek = dots().length;
  expect(dots()[0]!.getAttribute('aria-current')).toBe('true');
  await toLine(1);
  expect(weekOffer(), 'the week is not the line after the reading').toBeTruthy();
  expect(bubbles().some(text => text.includes(READING)), 'the reading stayed beside the week').toBe(false);
  world.unmount();
  /* Seen once, it is made once: the next load of the same week has no week line. */
  world = await mountWorld(FACTS); await settle();
  expect(bubbles().some(text => text.includes(READING))).toBe(true);
  expect(dots().length, 'the week was offered again after it was seen').toBe(withWeek - 1);
});

it('keeps the week up until the person moves on, then the reading comes back', async () => {
  READ.body = READING;
  vi.mocked(fetchWeeklyLine).mockResolvedValue(WEEK);
  world = await mountWorld(FACTS); await settle();
  const timers = vi.spyOn(window, 'setTimeout');
  try {
    await toLine(1);
    expect(weekOffer()).toBeTruthy();
    /* No return timer is armed for the week (the other lines keep theirs). */
    expect(timers.mock.calls.some(([, ms]) => ms === 6000), 'the week is put back on a timer').toBe(false);
  } finally { timers.mockRestore(); }
  /* A press on the bubble itself is not a way away. */
  await act(async () => weekOffer()!.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  expect(weekOffer(), 'a press on the week put it away').toBeTruthy();
  /* A press anywhere else puts the reading back. */
  await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
  await settle();
  expect(weekOffer(), 'a press away left the week up').toBeUndefined();
  expect(bubbles().some(text => text.includes(READING))).toBe(true);
});

it('keeps a week nobody stepped to for the next load of that week', async () => {
  READ.body = READING;
  vi.mocked(fetchWeeklyLine).mockResolvedValue(WEEK);
  world = await mountWorld(FACTS); await settle();
  const withWeek = dots().length;
  world.unmount();
  world = await mountWorld(FACTS); await settle();
  expect(dots().length, 'an unseen week was spent by a load').toBe(withWeek);
  await toLine(1);
  expect(weekOffer()).toBeTruthy();
});

it('offers the week once, opens it as a card, and shares the line alone', async () => {
  vi.mocked(fetchWeeklyLine).mockResolvedValue(WEEK);
  world = await mountWorld(FACTS); await settle();
  await toLine(1);
  const offer = weekOffer();
  expect(offer, 'the creature did not offer the week').toBeTruthy();
  await act(async () => offer!.querySelector<HTMLButtonElement>('.jar-char-bubble-act')!.click()); await settle();
  /* The picture's words, in order: the label, the line, the week's dates and
     the mark; nothing of the saves. 2026-12-26 (founder: "Every single text
     and design component must earn its place so we strip out anything not
     absolutely necessary"): "From your inspirations" and "My week ·" went,
     replacing "the first principle's reveal, exactly" (2026-11-26) for
     those two lines. */
  const picture = document.querySelector<HTMLElement>('.waka-week .waka-week-picture');
  expect(picture, 'the week has no picture').not.toBeNull();
  expect([...picture!.querySelectorAll('.waka-reveal-words > *')].map(node => node.textContent)).toEqual([
    'This week you came back to', WEEK.line, weekRange(WEEK.week.from, WEEK.week.to, 'en-US', 'long'), 'WAKA']);
  expect(picture!.querySelector('button'), 'a button is inside the picture').toBeNull();
  expect(picture!.querySelector('.waka-week-being canvas, .waka-week-being .waka-companion'), 'the creature is not in the picture').not.toBeNull();
  expect(document.querySelector('.waka-week')?.textContent, 'a save\'s words came with the card').not.toContain('Walked home the long way.');
  /* Share is the one word under it, and it sends that image. With no share
     sheet and no clipboard here, the image is saved instead, and it says so. */
  const share = document.querySelector<HTMLButtonElement>('.waka-week-share')!;
  expect(share.disabled).toBe(false);
  await act(async () => share.click()); await settle();
  expect(document.querySelector('.waka-week-notice')?.textContent).toBeTruthy();
  /* Escape puts it down. */
  await act(async () => document.querySelector('.waka-week')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.querySelector('.waka-week')).toBeNull();
  world.unmount();
  /* Once a week: the same week, mounted again, offers nothing. */
  world = await mountWorld(FACTS); await settle();
  expect(bubbles().some(text => text.includes('Your week, in one line.')), 'the week was offered twice').toBe(false);
});

it('offers nothing when the week has nothing true to say', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchWeeklyLine)).toHaveBeenCalled();
  expect(bubbles().some(text => text.includes('Your week, in one line.'))).toBe(false);
  /* and no dot for it: the reading, then the lines there always are */
  for (let index = 1; index < dots().length; index += 1) {
    await toLine(index);
    expect(weekOffer(), `line ${index + 1} offered a week with nothing to say`).toBeUndefined();
  }
});

it('says a week across a month, and in Korean its own way', () => {
  expect(weekRange('2026-11-20T12:00:00Z', '2026-11-26T12:00:00Z', 'en-US')).toBe('Nov 20 to 26');
  expect(weekRange('2026-11-28T12:00:00Z', '2026-12-04T12:00:00Z', 'en-US')).toBe('Nov 28 to Dec 4');
  expect(weekRange('2026-11-20T12:00:00Z', '2026-11-26T12:00:00Z', 'ko-KR')).toBe('11월 20일부터 26일까지');
  expect(weekRange('2026-11-20T12:00:00Z', '2026-11-26T12:00:00Z', 'en-US', 'long')).toBe('November 20 to 26');
});

/* Founder, 2026-12-26, of a Korean card holding an English line: the card
   speaks the language its line is written in, never the menus'. */
it('speaks the language of its line, whatever the menus are in', () => {
  expect(weekCardLocale('Making the next step small enough to take.', 'ko-KR')).toBe('en-US');
  expect(weekCardLocale('다음 걸음을 디딜 만큼 작게 만들기.', 'en-US')).toBe('ko-KR');
  expect(weekCardLocale('API를 얇게 만드는 일.', 'en-US'), 'a Korean line that names something in Latin letters').toBe('ko-KR');
  expect(weekCardLocale('…', 'ko-KR'), 'a line in neither keeps the menus\' language').toBe('ko-KR');
});

/* 2026-12-27 (audit SHARE-01): a long line steps down, 28 then 22 then the
   reading size, so the creature under it is never pushed off the picture.
   One function for the sheet and the file. */
it('steps the line down by its length, counting a Korean letter as wider than a Latin one', async () => {
  const { weekLineSize } = await import('../src/lib/week-artifact');
  expect(weekLineSize('Making the next step small enough to take.')).toMatchObject({ step: 'large', px: 28 });
  expect(weekLineSize('아무도 못 건드리는 저녁을 바라면서, 그런 저녁이 없던 사람들을 계속 담아 두네요.')).toMatchObject({ step: 'mid', px: 22 });
  expect(weekLineSize('일이 끝난 뒤의 조용한 저녁을 계속 바란다고 적으면서도, 정작 마음이 가는 사람들은 새벽까지 답장을 하던 사람들이에요. 쉬고 싶은 것과 누군가에게 꼭 필요한 사람이고 싶은 것 사이에서요.')).toMatchObject({ step: 'small', px: 17 });
  expect(weekLineSize('You keep saving people who protect a quiet evening, and then answering mail until two in the morning.').step).toBe('mid');
});
