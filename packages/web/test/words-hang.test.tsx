// @vitest-environment jsdom
/** A LANGUAGE FILE THAT HANGS OR FAILS NEVER LEAVES A BLANK PAGE (2026-12-30,
 * `lib/stand-up.tsx`, `lib/i18n/words.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the two catalogues, `lib/i18n/messages/en-US.json` and
 * `lib/i18n/messages/ko-KR.json`, as files that hang, fail or come late, which no test can ask of
 * a disk; `lib/api` (`createInspiration`, `fetchInspirationSaveRequest`), as the server a
 * waiting save goes to; `lib/auth-context`, for whose it is. Only the clock's timers are
 * fake. The real outbox and the real sender run. */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), createInspiration: vi.fn(async (input: { text: string }, owner?: { requestId?: string }) => ({ id: owner!.requestId!, text: input.text })), fetchInspirationSaveRequest: vi.fn(async () => { throw Object.assign(new Error('none'), { status: 404, code: 'save_not_found' }); }) }));
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({ account: { id: 'account-a' }, profile: { id: 'profile-a' } }) }));

const actual = async (locale: 'en-US' | 'ko-KR') => ({ default: (await vi.importActual<{ default: Record<string, string> }>(`../src/lib/i18n/messages/${locale}.json`)).default });
/** Read once, before any clock is fake: no test waits for the disk. */
const whole = { 'en-US': await actual('en-US'), 'ko-KR': await actual('ko-KR') }, real = async (locale: 'en-US' | 'ko-KR') => whole[locale];
const hangs = () => new Promise<unknown>(() => undefined), fails = async (): Promise<unknown> => { throw new Error('gone'); };
/** Said anew in each test: what a file once gave is remembered through `resetModules`. */
const asked = new Set<string>();
const files = (ko: () => Promise<unknown>, en: () => Promise<unknown>) => {
  vi.doMock('../src/lib/i18n/messages/ko-KR.json', (() => { asked.add('ko'); return ko(); }) as never);
  vi.doMock('../src/lib/i18n/messages/en-US.json', (() => { asked.add('en'); return en(); }) as never);
};
vi.setConfig({ testTimeout: 40_000 });
let at: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetModules(); asked.clear(); localStorage.clear(); localStorage.setItem('waka.ui.locale', 'ko-KR');
  at = document.createElement('div'); document.body.append(at);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { at.remove(); vi.useRealTimers(); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
/** A file is read from the disk, which no fake clock can hurry. */
const until = async (is: () => boolean) => { for (const end = Date.now() + 15_000; Date.now() < end && !is();) await act(async () => { await new Promise((next) => setImmediate(next)); await vi.advanceTimersByTimeAsync(0); }); expect(is()).toBe(true); };

it('one that hangs is waited for so long, then WAKA stands in the other, and what waited is sent', async () => {
  files(hangs, () => real('en-US'));
  const { standUp } = await import('../src/lib/stand-up'), { t } = await import('../src/lib/i18n');
  const { WeekOutboxFlush } = await import('../src/components/WeekOutboxFlush'), { createInspiration } = await import('../src/lib/api');
  const { enqueueWeekSaves, weekOutboxWaiting } = await import('../src/lib/week-outbox'), scope = { accountId: 'account-a', profileId: 'profile-a' };
  await enqueueWeekSaves(scope, [{ text: 'kept on the bus', media: [] }], null);
  void standUp(at, () => <><p>{t('ko-KR', 'signOut')}</p><WeekOutboxFlush /></>);
  await until(() => asked.has('ko'));
  await pass(7_900);
  expect(at.textContent).toBe('');
  expect(createInspiration).not.toHaveBeenCalled();
  await pass(200);
  await until(() => at.textContent === 'Sign out');
  await until(() => weekOutboxWaiting(scope) === 0);
  expect(createInspiration).toHaveBeenCalledTimes(1);
});
it('one that hangs keeps nobody from being let in', async () => {
  files(hangs, () => real('en-US'));
  const { inTheirWords } = await import('../src/lib/i18n/words'), viewer = { profile: { preferredLocale: 'ko-KR' } }, let_in = vi.fn();
  void inTheirWords(Promise.resolve(viewer)).then(let_in);
  await until(() => asked.has('ko'));
  await pass(7_900);
  expect(let_in).not.toHaveBeenCalled();
  await pass(200);
  await until(() => let_in.mock.calls.length > 0);
  expect(let_in).toHaveBeenCalledWith(viewer);
  /* And it is not waited for a second time, by a press on the hello or by the next answer. */
  const { bringWords, canStandIn, wordsFor } = await import('../src/lib/i18n/words'), again = vi.fn();
  await bringWords('en-US');
  expect(canStandIn('ko-KR')).toBe(true);
  void wordsFor('ko-KR').then(again); await act(async () => { await Promise.resolve(); });
  expect(again).toHaveBeenCalled();
});
it('with neither there is a line in both and a press, not a blank page', async () => {
  files(fails, fails);
  const { standUp } = await import('../src/lib/stand-up'), app = vi.fn(() => <p>app</p>);
  void standUp(at, app);
  await until(() => at.querySelector('[role="alert"]') !== null);
  const said = [...at.querySelectorAll('p[lang]')].map((one) => [one.getAttribute('lang'), one.textContent]);
  expect(said).toEqual([['ko-KR', (await real('ko-KR')).default.notReached], ['en-US', (await real('en-US')).default.notReached]]);
  expect(at.querySelector('button')!.textContent).toBe(`${(await real('ko-KR')).default.worldRetry} · ${(await real('en-US')).default.worldRetry}`);
  const reload = vi.fn(), was = window.location;
  Object.defineProperty(window, 'location', { configurable: true, value: { ...was, reload } });
  await act(async () => { at.querySelector('button')!.click(); });
  Object.defineProperty(window, 'location', { configurable: true, value: was });
  expect(reload).toHaveBeenCalledTimes(1);
  expect(app).not.toHaveBeenCalled();
});
it('both hanging, the line is there too, and goes when a language lands after all', async () => {
  let land: () => void = () => undefined;
  files(() => new Promise((done) => { land = () => { void real('ko-KR').then(done); }; }), hangs);
  const { standUp } = await import('../src/lib/stand-up');
  void standUp(at, () => <p>app</p>);
  await until(() => asked.has('ko'));
  await pass(8_100); await until(() => asked.has('en'));
  await pass(3_100);
  expect(at.querySelector('[role="alert"]')).not.toBeNull();
  land();
  await until(() => at.textContent === 'app');
});
