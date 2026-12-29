// @vitest-environment jsdom
/**
 * THE COHORT'S WEEK (goal `the-week-comes-home`; rebuilt 2026-12-28), pressed
 * end to end. One page and no tabs: the creature says the readings one at a
 * time, the cohort stands under it, and the bar at the foot is home's own,
 * its left circle the way back. Each of the bar's doors hands its press to
 * home and goes there, where the one note screen is. During a talk that
 * talk is open with its note in it. Leaving the cohort is on the page.
 * Anyone outside a cohort is sent home; a phone opened in a dead hall keeps
 * the last seat it saw, and on wifi that never answers a seen seat opens at
 * once.
 *
 * 2026-12-28 (docs/six-laws.md, Law 2 "home is home for everyone" and Law 5
 * "one bar", "no tabs", "the reading is one line at a time"). This file
 * pinned the page those rulings replace: "three places and nothing else:
 * Save, Back to you, Cohort" (tabs), the page's own composer (its field,
 * library, camera, paste, voice, its "In the cohort" toggle, its offline
 * outbox), the caret landing in the talk's note, what a save became drawn
 * here, and the light on a tab. Saving and its cohort choice are now held
 * where they happen: `home-cohort-door.test.tsx` and
 * `cohort-placement.test.ts`; the readings by `week-said.test.tsx`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: in `lib/api/cohorts` the
 * cohort list, the schedule, the readings, the cohort place's people,
 * saves and a talk's after, and leaving; in `lib/api/notes` the talk note's read and write.
 * Membership, the seat, the hand-over to home and moment-by-the-clock are
 * the real modules. The session (`useAuth` in `lib/auth-context`) is
 * injected. A cohort request that never answers stands for venue wifi.
 * Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const NOW = Date.parse('2027-01-24T10:30:00+09:00');
const net = vi.hoisted(() => ({ up: true, cohorts: [] as Array<{ id: string; name: string; timezone: string }>, placed: [] as unknown[], who: [] as unknown[], left: [] as string[], schedules: 0, moments: null as null | Array<Record<string, unknown>> }));
const talk = vi.hoisted(() => ({ note: null as unknown, mine: [] as unknown[] }));
const after = vi.hoisted(() => ({ tonight: null as null | { id: string; evening: string; body: string; saves: never[]; verdict: null; novelty: null }, asks: 0 }));
/* A fresh profile per test, so membership asked once per profile is asked again. */
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({
  account: { id: 'account-a' }, profile: { id: `profile-${(globalThis as { run?: number }).run ?? 0}`, name: '지민 Jimin', preferredLocale: 'ko-KR' },
}) }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { if ((net as { cohortsSlow?: boolean }).cohortsSlow) return new Promise<never>(() => {}); if ((net as { cohortsDown?: boolean }).cohortsDown) throw new TypeError('Failed to fetch'); return net.cohorts; },
  listCohortMoments: async () => { net.schedules += 1; return net.moments ?? [
    { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
    { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
  ]; },
  getWhoElse: async () => net.who,
  readWeekReading: async () => null,
  askWeekReading: async () => { after.asks += 1; return { outcome: 'too_few', reading: null }; },
  readTonightLine: async () => after.tonight,
  listCohortPeople: async () => [{ profileId: 'p-a', name: '지민 Jimin', hue: 10, organizer: false, me: true }, { profileId: 'p-b', name: '학생 B', hue: 200, organizer: true, me: false }],
  leaveCohort: async (id: string) => { net.left.push(id); },
  listCohortSaves: async () => [],
  readCohortAfter: async () => ({ ended: true, mine: talk.mine, others: [] }),
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    net.placed.push([inspirationId, groupId, momentId]);
  },
}));

vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => talk.note,
  writeMomentNote: async (_momentId: string, { text }: { text: string }) => ({ id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] }),
}));


import Week from '../src/pages/Week';
import { takeHandedToHome } from '../src/lib/bar-handoff';
import { seatSeen } from '../src/lib/cohort-membership';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as { run?: number }).run = ((globalThis as { run?: number }).run ?? 0) + 1;
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear(); takeHandedToHome();
  Object.assign(net, { up: true, cohorts: [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }], placed: [], who: [], left: [], schedules: 0, moments: null });
  Object.assign(after, { tonight: null, asks: 0 }); Object.assign(talk, { note: null, mine: [] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

const settle = async (n = 30) => { for (let i = 0; i < n; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const open = async () => {
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/week']}><Routes><Route path="/week" element={<Week />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>,
  ));
  await settle();
};
const $ = <T extends Element>(selector: string) => host.querySelector<T>(selector);
const click = async (selector: string) => { await act(async () => $<HTMLButtonElement>(selector)!.click()); await settle(4); };
const write = async (words: string) => {
  const field = $<HTMLTextAreaElement>('[data-note] textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const scope = () => ({ accountId: 'account-a', profileId: `profile-${(globalThis as { run?: number }).run}` });

it('ONE PAGE, NO TABS: what the creature says, the cohort under it, and home\'s bar; no composer of its own', async () => {
  await open();
  expect(host.querySelector('[data-place], [role="tab"], [role="tablist"]')).toBeNull();
  expect($('[data-week-said]')).not.toBeNull();
  expect($('[data-cohort-place]')).not.toBeNull();
  /* during a talk the talk is first and WAKA stands in it, after the note (2026-12-28); the bar last */
  const order = [...host.querySelectorAll('[data-week-said], [data-cohort-place], .waka-home-bar')].map((el) => (el as HTMLElement).dataset.weekSaid !== undefined ? 'said' : (el as HTMLElement).dataset.cohortPlace !== undefined ? 'cohort' : 'bar');
  expect(order).toEqual(['cohort', 'said', 'bar']);
  /* its own composer is gone: no field to save from, no Save, no camera */
  expect(host.querySelector('.waka-phone-week-field, [data-act="save"], input[capture]')).toBeNull();
  /* the one bar: the pill and its doors, and the left circle is the way back */
  expect(host.querySelectorAll('.waka-home-bar').length).toBe(1);
  expect($('.waka-home-bar .waka-home-bar-field')?.textContent).toBe('영감 저장');
  expect($('.waka-home-bar [data-back="close"]')?.getAttribute('aria-label')).toBe('돌아가기');
  /* nothing on the page counts anything about people */
  expect($('[data-people]')?.textContent ?? '').not.toMatch(/\d/);
});

it('the way back is the same press every page has, and Escape; both go home', async () => {
  await open();
  await click('[data-back="close"]');
  expect(host.textContent).toBe('home');
  expect(takeHandedToHome(), 'going back is not a save').toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); }); await settle(4);
  expect(host.textContent).toBe('home');
});

it('the bar\'s doors open home\'s note screen: the press is handed to home, once', async () => {
  await open();
  await click('.waka-home-bar-field');
  expect(host.textContent).toBe('home');
  expect(takeHandedToHome()).toEqual({ kind: 'write' });
  expect(takeHandedToHome(), 'taken once').toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  /* a picture chosen at the bar goes with it */
  const input = $<HTMLInputElement>('.waka-home-bar input[type="file"]')!;
  const file = new File([new Uint8Array([1, 2, 3])], '칠판 board.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); }); await settle(4);
  expect(host.textContent).toBe('home');
  const handed = takeHandedToHome();
  expect(handed?.kind).toBe('photos');
  expect(handed?.kind === 'photos' ? handed.files.map((one) => one.name) : []).toEqual(['칠판 board.png']);
});

it('during a talk that talk is open, with its note and the cohort choice off; before any talk, none', async () => {
  await open();
  expect($('[data-opened]')?.getAttribute('data-moment')).toBe('m-1');
  expect($('[data-opened] [data-note] textarea')?.getAttribute('placeholder')).toBe('들은 말을 적어 보세요');
  /* 2026-12-28: with nothing written the act names what it saves, the
     moment, and there is no line to put in the cohort. Once there are words
     both are the line's, side by side. */
  expect($('[data-act="mark"]')?.textContent).toBe('이 순간 저장');
  expect($('[data-act="in-cohort"]')).toBeNull();
  /* the page takes no caret for itself (2026-12-28): nothing is under the keyboard on arrival */
  expect(document.activeElement).toBe(document.body);
  await write('작은 팀이 더 빨리 배운다');
  expect($('[data-act="mark"]')?.textContent).toBe('이 줄 저장');
  expect($('[data-act="mark"]')?.nextElementSibling?.getAttribute('data-act')).toBe('in-cohort');
  expect($('[data-act="in-cohort"]')?.textContent).toBe('비공개');
  await act(async () => root.unmount()); root = createRoot(host);
  (globalThis as { run?: number }).run! += 1;
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T08:00:00+09:00'));
  await open();
  expect($('[data-note]')).toBeNull();
  /* nothing to write in: what WAKA says is first */
  expect($('[data-cohort-place]')?.firstElementChild?.hasAttribute('data-week-said')).toBe(true);
});

it('the cohort choice in a talk\'s note is one line\'s: saving that line puts it back to off', async () => {
  await open();
  await write('small teams learn faster');
  const pressed = () => $('[data-moment="m-1"] [data-act="in-cohort"]')?.textContent;
  await click('[data-moment="m-1"] [data-act="in-cohort"]');
  /* the first time, it says who public is and asks; nothing changes until the yes */
  expect([pressed(), $('[data-public-ask] p')?.textContent]).toEqual(['비공개', '공개하면 같은 프로그램 사람들과 운영진이 내 이름과 함께 봐요. 그 밖에는 아무도 못 봐요.']);
  await click('[data-act="public-yes"]');
  expect(pressed()).toBe('공개');
  await click('[data-moment="m-1"] [data-act="mark"]'); await settle();
  expect(pressed()).toBe('비공개');
});

/* 2026-12-28 (Law 4): a saved line was lit in the note and printed again
   under "what you marked". */
it('a line lit in the note is not said again under it, unless there is something to add to it', async () => {
  const line = 'constraints 제약은 모양이다', other = '저녁에 판단한다';
  talk.note = { id: 'note-1', momentId: 'm-1', text: `${line}\n${other}`, updatedAt: '', marks: [{ inspirationId: 's-1', lineStart: 0, lineEnd: 0, markedAt: '' }, { inspirationId: 's-2', lineStart: 1, lineEnd: 1, markedAt: '' }] };
  talk.mine = [{ inspirationId: 's-1', text: line, alsoBy: [] }, { inspirationId: 's-2', text: other, quote: 'judgment comes from the evening', quoteKo: null, alsoBy: [] }];
  await open();
  expect([...host.querySelectorAll('[data-lit] li')].map((one) => one.textContent)).toEqual([line, other]);
  expect([...host.querySelectorAll('[data-mine] .waka-cohort-save-words')].map((one) => one.textContent)).toEqual([other]);
});

/* 2026-12-29: "이 줄 저장" stood under a line that was already saved. */
it('a saved line is not offered again, nor who sees it, until the caret is on another one', async () => {
  const saved = '제약은 모양이다', other = '저녁에 판단한다';
  talk.note = { id: 'note-1', momentId: 'm-1', text: `${saved}\n${other}`, updatedAt: '', marks: [{ inspirationId: 's-1', lineStart: 0, lineEnd: 0, markedAt: '' }] };
  await open();
  const field = $<HTMLTextAreaElement>('[data-note] textarea')!, act_ = () => $<HTMLButtonElement>('[data-act="mark"]')!;
  const caret = async (at: number) => { await act(async () => { field.focus(); field.setSelectionRange(at, at); document.dispatchEvent(new Event('selectionchange')); field.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); }); };
  await caret(2);
  expect([act_().textContent, act_().getAttribute('aria-disabled'), $('[data-act="in-cohort"]')]).toEqual(['저장했어요', 'true', null]);
  await caret(saved.length + 3);
  expect([act_().textContent, act_().getAttribute('aria-disabled')]).toEqual(['이 줄 저장', null]);
  expect($('[data-act="in-cohort"]')).not.toBeNull();
  /* changed, it is another line */
  await write(`${saved}!\n${other}`); await caret(2);
  expect(act_().textContent).toBe('이 줄 저장');
});

it('leaving the cohort is on this page: two presses, and the seat is forgotten', async () => {
  await open();
  expect(seatSeen(scope())?.id).toBe('cohort-1');
  expect($('[data-act="leave"]')?.textContent).toBe('프로그램 나가기');
  await click('[data-act="leave"]');
  expect(net.left).toEqual([]);
  await click('[data-act="leave"]'); await settle();
  expect(net.left).toEqual(['cohort-1']);
  expect(seatSeen(scope())).toBeNull();
  expect(host.textContent).toBe('home');
});

it('outside a cohort the page is not there: home', async () => {
  net.cohorts = [];
  await open();
  expect(host.textContent).toBe('home');
});

it('opened with no network, the last seat this phone saw is used; it is never sent home for it', async () => {
  await open();
  expect($('[data-week]')).not.toBeNull();
  await act(async () => root.unmount());
  root = createRoot(host);
  (net as { cohortsDown?: boolean }).cohortsDown = true;
  try {
    await open();
    expect($('[data-week]')).not.toBeNull();
    expect(host.textContent).not.toBe('home');
  } finally { (net as { cohortsDown?: boolean }).cohortsDown = false; }
});

it('on wifi that never answers, a seat this phone has seen opens at once (audit finding 14)', async () => {
  await open();
  await act(async () => root.unmount());
  root = createRoot(host);
  (net as { cohortsSlow?: boolean }).cohortsSlow = true;
  try {
    await open();
    expect($('[data-week]')).not.toBeNull();
  } finally { (net as { cohortsSlow?: boolean }).cohortsSlow = false; }
});

it("this evening's line is what the creature says first; the press that asks for the week is a dot away", async () => {
  after.tonight = { id: 't-1', evening: '2027-01-24', body: '오늘은 small teams 쪽에 두 번 멈췄어요', saves: [], verdict: null, novelty: null };
  await open();
  expect($('[data-tonight] [data-said-line]')?.textContent).toBe('오늘은 small teams 쪽에 두 번 멈췄어요');
  expect(host.querySelectorAll('[data-said-line]').length).toBe(1);
  expect($('[data-act="read-week"]')).toBeNull();
  await click('[data-line="ask"]');
  expect($('[data-act="read-week"]')).not.toBeNull();
});

/* ONE PRESS IN, ONE PRESS BACK (2026-12-28): the saves under a line opened
   nothing here, though the same card opens everywhere else. A press opens the
   save, and the step back is this page, on the line it was pressed on. */
it('a save under a line opens, and its one way back is this page on that line', async () => {
  after.tonight = { id: 't-1', evening: '2027-01-24', body: '오늘은 small teams 쪽에 두 번 멈췄어요', saves: [{ id: 'save-1', text: '작게 시작하고 매일 고친다', talk: null }], verdict: null, novelty: null };
  let here = '', over: unknown, go: (delta: number) => void = () => {};
  const Probe = () => { const location = useLocation(), navigate = useNavigate(); go = navigate; here = location.pathname + location.search; over = (location.state as { wakaView?: { noteOver?: string } } | null)?.wakaView?.noteOver; return null; };
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/week']}><Probe /><Routes><Route path="/week" element={<Week />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>,
  ));
  await settle();
  await click('.waka-week-says [data-act="from"]');
  expect(here).toBe('/week');
  /* the page has no ground of its own, so the week under it is not drawn (it showed through, 2026-12-28) */
  expect(document.querySelector('body > .waka-page > .waka-over--line'), 'not where the sheet hides the week for it').not.toBeNull();
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-over--line [data-ground-save="save-1"]')!.click()); await settle();
  expect(here).toBe('/?open=saves&note=save-1');
  expect(over, 'the save forgot where it was pressed').toBe('/week');
  await act(async () => go(-1)); await settle();
  /* the page it was pressed on, and then the week, on that line */
  expect(here).toBe('/week');
  expect(document.querySelector('.waka-over--line .waka-line-said')?.textContent).toBe('오늘은 small teams 쪽에 두 번 멈췄어요');
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-over--line .waka-back')!.click()); await settle();
  expect(document.querySelector('.waka-over--line')).toBeNull();
  expect(here).toBe('/week');
  expect($('[data-week-said="tonight"]')).not.toBeNull();
});

it('a talk taken off the schedule stands for whoever wrote in it, says so, and is never the talk that is on', async () => {
  net.moments = [
    { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00', removed: true },
    { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T09:00:00+09:00', endsAt: '2027-01-24T09:30:00+09:00' },
  ];
  talk.note = { id: 'note-1', momentId: 'm-1', text: '적어 둔 words', updatedAt: '', marks: [] };
  await open();
  expect(host.querySelector<HTMLElement>('[data-opened]')?.dataset.moment).toBe('m-2');
  const row = host.querySelector<HTMLElement>('[data-talks] [data-moment="m-1"] button')!;
  expect(row.textContent).toContain('일정에서 빠진 강연이에요.');
  await act(async () => row.click()); await settle();
  expect(host.querySelector('[data-opened] [data-off]')?.textContent).toBe('일정에서 빠진 강연이에요.');
  expect(host.querySelector<HTMLTextAreaElement>('[data-opened] textarea')?.value).toBe('적어 둔 words');
  expect(host.querySelector('[data-talk-empty]')).toBeNull();
});

/* THE SCHEDULE IS READ AGAIN (2026-12-29). */
const FIRST = { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' };
const SECOND = { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' };
const opened = () => host.querySelector<HTMLElement>('[data-opened]')?.dataset.moment;
const rows = () => [...host.querySelectorAll<HTMLElement>('[data-talks] [data-moment]')].map((el) => el.dataset.moment);
it('come back to, the page has the schedule as it is now; with nothing changed it asks once and draws nothing', async () => {
  await open(); expect([opened(), rows(), net.schedules]).toEqual(['m-1', ['m-2'], 1]);
  net.moments = [{ ...FIRST, startsAt: '2027-01-24T08:00:00+09:00', endsAt: '2027-01-24T10:10:00+09:00' }, { ...SECOND, startsAt: '2027-01-24T10:10:00+09:00' }, { ...SECOND, id: 'm-3', title: '새 talk', startsAt: '2027-01-24T15:00:00+09:00', endsAt: '2027-01-24T16:00:00+09:00' }];
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  expect(net.schedules).toBe(2);
  expect([opened(), rows()], 'the talk that is on now by the new times').toEqual(['m-2', ['m-1', 'm-3']]);
  const drawn = host.querySelector('[data-talks]');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  expect(net.schedules).toBe(3); expect(host.querySelector('[data-talks]')).toBe(drawn);
});
it('nothing moves under a finger: a change that arrives after they touched the page waits for their next turn', async () => {
  await open(); net.moments = [FIRST, SECOND, { ...SECOND, id: 'm-0', title: '새 talk', startsAt: '2027-01-24T12:00:00+09:00', endsAt: '2027-01-24T12:30:00+09:00' }];
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pointerdown')); }); await settle();
  expect([net.schedules, rows()]).toEqual([2, ['m-2']]);
  await act(async () => host.querySelector<HTMLElement>('[data-talks] [data-moment="m-2"] button')!.click()); await settle();
  expect([opened(), rows()], 'opening a talk is their turn').toEqual(['m-2', ['m-1', 'm-0']]);
});
it('the network coming back reads it too', async () => {
  await open(); net.schedules = 0;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(net.schedules).toBe(1);
});
