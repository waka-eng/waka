// @vitest-environment jsdom
/**
 * WHAT WAKA SAYS ABOUT THE WEEK, ONE LINE AT A TIME (2026-12-28; before it
 * "Back to you", goal `the-week-comes-home`, task E3; plan F2). One bubble
 * over the creature holds one line: this evening's, or the week's reading,
 * or the press that asks for a reading ("Read my week"). A line is drawn
 * alone, with its answers in the bubble's foot and the saves it rests on
 * behind one press there: Yes / Partly / Not me and, after a Yes or a Partly, known or new.
 * The answer is kept on the server (one per line): reopening shows the one
 * they gave in ink, and a second press replaces it. Not me asks nothing
 * more. Too few saves says so; a newer reading can be asked for after new
 * saves. Two lines are stepped between with the dots; they are never both
 * drawn.
 *
 * 2026-12-28 (docs/six-laws.md, Law 5, "the reading is one line at a
 * time"): this file held `BackToYou`, which drew what the last save became,
 * who else, tonight's line and the week's reading down one stream. Those
 * expectations are replaced here; what the last save became is home's own
 * after-save answer and is held by home's tests.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `readAskedWeek`,
 * `readWeekOffer`, `askWeekReading`, `answerWeekReading`, `readTonightLine`,
 * and `answerTonightLine` in `lib/api/cohorts` (a small in-memory server).
 * The creature and the bubble are the real ones. Words mix Korean and
 * English.
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Reading = { id: string; body: string; writtenAt: string; saves: Array<{ id: string; text: string }>; verdict: string | null; novelty: string | null; newer: boolean };
const server = vi.hoisted(() => ({ reading: null as Reading | null, tonight: null as (Omit<Reading, 'writtenAt' | 'newer'> & { evening: string }) | null, outcome: 'asked', queued: false, writing: undefined as undefined | boolean, enough: true, offers: 0, readHold: null as null | Promise<void>, asks: 0, down: null as null | Error, answers: [] as Array<[string, string, string | null]> }));
const written = (): Reading => ({ id: 'w-1', body: '이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요', writtenAt: '2027-01-25T12:00:00Z',
  saves: [{ id: 's-1', text: '밭마다 센서를 달아 당도계 숫자를 모으고 싶다', talk: '작은 팀 small teams' }, { id: 's-2', text: 'a yield forecast must be simple enough for a farmer', talk: null }],
  verdict: null, novelty: null, newer: false });
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  /* The queue's job: the reading lands on the first read after the ask. */
  readAskedWeek: async () => { if (server.readHold) await server.readHold; if (server.queued) { server.queued = false; server.reading = written(); } return { reading: server.reading, writing: server.writing }; },
  askWeekReading: async () => {
    server.asks += 1;
    if (server.outcome === 'offline') throw new TypeError('Failed to fetch');
    if (server.outcome === 'asked') server.queued = true;
    return { outcome: server.outcome, reading: server.reading };
  },
  readWeekOffer: async () => { server.offers += 1; return server.enough; },
  readTonightLine: async () => server.tonight,
  answerTonightLine: async (_cohort: string, id: string, verdict: string, novelty: string | null) => {
    if (server.down) throw server.down;
    server.answers.push([id, verdict, novelty]);
    server.tonight = { ...server.tonight!, verdict, novelty };
    return server.tonight;
  },
  answerWeekReading: async (_cohort: string, id: string, verdict: string, novelty: string | null) => {
    if (server.down) throw server.down;
    server.answers.push([id, verdict, novelty]);
    server.reading = { ...server.reading!, verdict, novelty: verdict === 'not_true' ? null : novelty };
    return server.reading;
  },
}));
import { WeekSaid } from '../src/components/WeekSaid';
import { ApiError } from '../src/lib/api/http';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); server.down = null; server.reading = null; server.tonight = null; server.outcome = 'asked'; server.queued = false; server.writing = undefined; server.enough = true; server.asks = 0; server.answers = []; server.offers = 0; server.readHold = null;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await Promise.resolve(); }); };
/** The week page holds which page is open in its address's state; here a state does. */
const Said = () => { const [from, setFrom] = useState(false); return <WeekSaid profileId={scope.profileId} locale="ko-KR" cohortId="c-1" from={from} onFrom={() => setFrom(true)} onBack={() => setFrom(false)} />; };
const open = async () => { await act(async () => root.render(<Said />)); await settle(); };
const press = async (name: string) => { await act(async () => host.querySelector<HTMLButtonElement>(`[data-act="${name}"]`)!.click()); await settle(); };
/* The week reading is written by the queue: the page looks again after a pause. */
const wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const line = () => host.querySelector('[data-reading] [data-said-line]')?.textContent;
const from = async () => { await act(async () => host.querySelector<HTMLButtonElement>('.waka-week-says .jar-char-bubble-door, [data-tonight] .jar-char-bubble-door')!.click()); await settle(); };
/* The bubble never holds them: they are on the line's own page (`LinePage`). */
const cards = () => { expect(host.querySelector('[data-ground-save]'), 'an inspiration was drawn on the week page').toBeNull(); return [...document.querySelectorAll('.waka-over--line [data-ground-save] .jar-char-bubble-close-to-words')].map((one) => one.textContent); };
const leave = async () => { await act(async () => document.querySelector<HTMLButtonElement>('.waka-over--line .waka-back')!.click()); await settle(); };

it('nothing is written until asked; the week read on request, with its saves as cards; Yes, then known or new', async () => {
  await open();
  expect(line()).toBeUndefined();
  expect(server.asks).toBe(0);
  expect(host.querySelector('[data-act="read-week"]')?.textContent).toBe('이번 주를 한 문장으로 정리하기');
  /* one thing to say: no dots to step between */
  expect(host.querySelector('[data-line]')).toBeNull();
  await press('read-week');
  /* while it reads: the three lights, the words for a screen reader only, and nothing to press twice */
  expect(host.querySelector('[data-reading-now] .chat-thinking-dots')).not.toBeNull();
  expect(host.querySelector('[data-reading-now] .sr-only')?.textContent).toBe('이번 주를 정리하고 있어요…');
  expect(host.querySelector('[data-act="read-week"]')).toBeNull();
  await wait(3_100); await settle();
  expect(host.querySelector('[data-reading-now]')).toBeNull();
  expect(host.querySelector('.waka-week-arriving')).not.toBeNull();
  expect(server.asks).toBe(1);
  expect(line()).toBe('이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요');
  /* 2026-12-28 ("뭔지 모르겠는데 좀 이상함"): no card and no visible label in the
     bubble; what it came from is behind its label (2026-12-30) */
  expect(cards()).toEqual([]); expect(host.querySelector('.waka-week-says .jar-char-bubble-of')?.textContent, 'its kind is not said').toBe('내 이번 주');
  expect(host.querySelectorAll('.waka-week-says button:not(.jar-char-bubble-door)'), 'an answer stands in the bubble').toHaveLength(0);
  await from();
  expect(document.querySelector('.waka-line-page .jar-char-bubble-of')?.textContent, 'the bubble lost its kind on its own page').toBe('내 이번 주');
  expect(cards()).toEqual(['밭마다 센서를 달아 당도계 숫자를 모으고 싶다', 'a yield forecast must be simple enough for a farmer']);
  await leave(); expect(cards()).toEqual([]);
  /* the answers stand under WAKA (2026-12-30), and the bubble holds none of them: the yes in full light, the others quiet */
  expect(host.querySelectorAll('.waka-week-says button:not(.jar-char-bubble-door)')).toHaveLength(0);
  const foot = host.querySelector('.waka-under-flow .jar-char-bubble-acts')!;
  expect([...foot.querySelectorAll<HTMLButtonElement>('button[data-act]')].map((b) => [b.dataset.act, b.className.includes('--quiet')])).toEqual([['yes', false], ['partly', true], ['not-me', true]]);
  expect(host.querySelector('[data-act="knew"]')).toBeNull();
  await press('yes');
  expect(server.answers).toEqual([['w-1', 'true', null]]);
  /* the second step stands where the three stood: one row of answers, never two */
  expect([...host.querySelectorAll('.waka-under-flow .jar-char-bubble-acts')].filter(row => row.querySelector('[data-act="knew"], [data-act="yes"]')).length).toBe(1);
  expect(host.querySelector('[data-act="yes"]')).toBeNull();
  expect(host.querySelector('[data-act="knew"]')?.textContent).toBe('알던 거예요');
  await press('new');
  expect(server.answers.at(-1)).toEqual(['w-1', 'true', 'new']);

  /* reopening shows the answer they gave: it lives on the server */
  await act(async () => root.unmount());
  root = createRoot(host);
  await open();
  expect(host.querySelector('.waka-week-arriving')).toBeNull();
  expect(line()).toBe('이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요');
  expect(host.querySelector('[data-act="yes"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(server.asks).toBe(1);
});

it('Not me asks nothing more, and replaces an earlier answer; newer saves offer another reading behind the dots', async () => {
  server.reading = { ...written(), verdict: 'partly', novelty: 'knew', newer: true };
  await open();
  expect(host.querySelector('[data-act="partly"]')?.getAttribute('aria-pressed')).toBe('true');
  await press('not-me');
  expect(server.answers).toEqual([['w-1', 'not_true', null]]);
  expect(host.querySelector('[data-act="knew"]')).toBeNull();
  /* the reading stands; asking again is the other line */
  expect(host.querySelector('[data-act="read-again"]')).toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>('[data-line="ask"]')!.click()); await settle();
  expect(host.querySelector('[data-act="read-again"]')?.textContent).toBe('새로 저장한 것까지 다시 정리하기');
  expect(line()).toBeUndefined();
});

it('too few saves this week says so, and draws no reading', async () => {
  server.outcome = 'too_few';
  await open();
  await press('read-week');
  expect(line()).toBeUndefined();
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('저장한 게 조금 모이면 이번 주를 한 문장으로 정리해 줄게요.');
});

it("ONE LINE AT A TIME: tonight's line stands first and alone, answered on its own; the week's is a dot away", async () => {
  server.tonight = { id: 't-1', evening: '2027-01-20', body: '오늘 두 번이나 작은 팀 쪽에 멈췄어요', saves: [{ id: 's-1', text: '작은 팀으로 시작한다', talk: null }], verdict: null, novelty: null };
  server.reading = written();
  await open();
  expect(host.querySelector('[data-tonight] [data-said-line]')?.textContent).toBe('오늘 두 번이나 작은 팀 쪽에 멈췄어요');
  expect(cards()).toEqual([]);
  await from();
  expect(cards()).toEqual(['작은 팀으로 시작한다']);
  await leave();
  /* one sentence drawn, one bubble, one row of answers */
  expect(host.querySelectorAll('[data-said-line]').length).toBe(1);
  expect(host.querySelectorAll('.jar-char-bubble-body').length).toBe(1);
  expect(line()).toBeUndefined();
  expect([...host.querySelectorAll<HTMLElement>('[data-line]')].map((dot) => dot.dataset.line)).toEqual(['tonight', 'week']);
  await press('yes'); await press('new');
  expect(server.answers).toEqual([['t-1', 'true', null], ['t-1', 'true', 'new']]);
  await act(async () => host.querySelector<HTMLButtonElement>('[data-line="week"]')!.click()); await settle();
  expect(host.querySelectorAll('[data-said-line]').length).toBe(1);
  expect(host.querySelector('[data-tonight]')).toBeNull();
  expect(line()).toBe('이번 주 저장은 당도계와 yield forecast 쪽으로 돌아와요');
  /* never a count of anything */
  expect(host.querySelector('.waka-week-says')!.textContent).not.toMatch(/\d/);
});

/* REHEARSED AS FIVE PEOPLE (2026-12-28): joining lands here, and with nothing
   saved the first words were an offer to read a week, which a press refused. */
it('offers no reading while there are too few saves to write one', async () => {
  server.enough = false;
  await act(async () => root.render(<WeekSaid profileId={scope.profileId} locale="ko-KR" cohortId="c-1" />));
  await settle();
  expect(host.querySelector('[data-act="read-week"]')).toBeNull();
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('저장한 게 조금 모이면 이번 주를 한 문장으로 정리해 줄게요.');
  expect(server.asks).toBe(0);
});

/* Rehearsed with no network (2026-12-28): the press did nothing that could be seen. */
it('a press that reaches nobody says so, and can be pressed again', async () => {
  server.outcome = 'offline';
  await open();
  await press('read-week');
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('지금은 정리할 수 없어요. 조금 뒤에 다시 눌러 주세요.');
  expect(host.querySelector('[data-act="read-week"]')).not.toBeNull();
});

/* A SLOW PHONE (2026-12-28): the second question waited for the first. */
it('whether there is enough to read is asked with the reading, not after it, and it says when it knows', async () => {
  let release!: () => void, knew = 0; server.readHold = new Promise<void>((done) => { release = done; });
  await act(async () => root.render(<WeekSaid cohortId="c-1" profileId={scope.profileId} locale="ko-KR" onKnown={() => { knew += 1; }} />)); await settle();
  expect(server.offers).toBe(1); expect(knew).toBe(0);
  await act(async () => { release(); }); await settle();
  expect(server.offers).toBe(1); expect(knew).toBe(1);
});

/* A press that went nowhere looked like a press that did nothing (2026-12-29). */
it('an answer the network ate is said and goes by itself, the last one given, once; one refused asks to be pressed', async () => {
  server.reading = written(); await open();
  server.down = new TypeError('Failed to fetch');
  await press('yes'); await press('not-me');
  expect(host.querySelector('[data-answer-waits]')?.textContent).toBe('아직 못 보냈어요. 이 화면을 열어 두면 알아서 보낼게요.' /* REPLACES '…알아서 다시 보낼게요.': only this page holds it (2026-12-29) */);
  server.down = null;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.answers).toEqual([['w-1', 'not_true', null]]);
  expect(host.querySelector('[data-answer-waits]')).toBeNull();
  expect(host.querySelector('[data-act="not-me"]')?.getAttribute('aria-pressed')).toBe('true');
  server.down = new ApiError({ status: 404, message: 'gone' });
  await press('yes');
  expect(host.querySelector('[data-answer-waits]')?.textContent).toBe('반영하지 못했어요. 다시 눌러 주세요.');
  server.down = null;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.answers).toHaveLength(1);
});

it('tonight\'s line and the week\'s reading each keep their own answer: a second press does not take the first one\'s place (2026-12-29)', async () => {
  server.tonight = { id: 't-1', evening: '2027-01-20', body: '오늘 두 번이나 작은 팀 쪽에 멈췄어요', saves: [{ id: 's-1', text: '작은 팀으로 시작한다', talk: null }], verdict: null, novelty: null };
  server.reading = written(); await open();
  server.down = new TypeError('Failed to fetch');
  await press('yes'); await act(async () => host.querySelector<HTMLElement>('[data-line="week"]')!.click());
  expect(host.querySelector('[data-answer-waits]'), 'tonight\'s trouble was said of the week').toBeNull();
  await press('not-me');
  server.down = null;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect([server.tonight?.verdict, server.reading?.verdict]).toEqual(['true', 'not_true']);
});

it('a reading that took longer than the minute comes by itself; one never asked for is not looked for (2026-12-29)', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const tick = async (ms: number) => { for (let at = 0; at < ms; at += 1_000) await act(async () => { await vi.advanceTimersByTimeAsync(1_000); }); };
  try {
    server.outcome = 'unavailable'; await open(); await press('read-week');
    expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('지금은 정리할 수 없어요. 조금 뒤에 다시 눌러 주세요.');
    server.reading = written(); await tick(30_000); expect(line(), 'it was not asked for').toBeUndefined();
    server.reading = null; server.outcome = 'asked'; await press('read-week'); server.queued = false;
    /* REPLACES "지금은 정리할 수 없어요" for one still being written (January 10 walked, 2026-12-30). */
    await tick(62_000); expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('아직 정리하고 있어요. 다 되면 여기에 보여 줄게요.');
    expect(host.querySelector('[data-act="read-week"]'), 'asked already').toBeNull();
    server.reading = written(); await tick(70_000); expect(line()).toContain('이번 주 저장은');
  } finally { vi.useRealTimers(); }
});

/* January 10 walked (2026-12-30): the writer had ended after two seconds, and the page said "cannot" a minute later. */
it('a writer that ended with nothing to say is heard at the next look, in one sentence, and can be asked again', async () => {
  await open(); await press('read-week'); server.queued = false; server.writing = true;
  await wait(3_100); await settle();
  expect(host.querySelector('[data-reading-now]'), 'still being written').not.toBeNull();
  server.writing = false; await wait(3_100); await settle();
  expect(host.querySelector('[data-reading-now]')).toBeNull();
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('이번에는 딱 맞는 한 문장을 못 찾았어요.');
  expect(host.querySelector('[data-act="read-week"]')).not.toBeNull();
}, 15_000);

it('one they asked for before they left the page is still on its way when they come back', async () => {
  server.writing = true; await open();
  expect(host.querySelector('[data-reading-wait]')?.textContent).toBe('아직 정리하고 있어요. 다 되면 여기에 보여 줄게요.');
  server.writing = false; server.reading = written(); await wait(4_100); await settle();
  expect(line()).toContain('이번 주 저장은');
}, 15_000);
