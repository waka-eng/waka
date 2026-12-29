// @vitest-environment jsdom
/**
 * SIGNING OUT WHILE "MAKE IT PRIVATE" WAITS (2026-12-29). With a network it is
 * tried once more, briefly, and nobody is asked anything. Where others can
 * still see it, one sentence says so and they go on or stay. Nothing else
 * that waits is a reason to stand in the way of leaving.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/cohorts` alone, the calls a
 * kept press sends, so "no network" and "slow" can be said. The queue, its
 * storage and the notice are real.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ up: true, hangs: false, out: [] as string[] }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => {
  const go = async (id: string) => { if (net.hangs) await new Promise(() => undefined); if (!net.up) throw new TypeError('Failed to fetch'); net.out.push(id); return {}; };
  return { ...await importOriginal<typeof import('../src/lib/api/cohorts')>(), takeOutOfCohort: go, placeInCohort: go, sayNoToPod: () => go('pod'), takePrincipleOutOfCohort: (_g: string, id: string) => go(id) };
});
import { useLeaving } from '../src/components/StillPublic';
import { placeSaveInCohort, takeSaveOutOfCohort } from '../src/lib/cohort-placement';

const scope = { accountId: 'a', profileId: 'p' };
let host: HTMLDivElement, root: Root, left: number, leave: () => void;
function Page({ locale }: { locale: 'ko-KR' | 'en-US' }) { const leaving = useLeaving(scope, locale); leave = () => leaving.leave(() => { left += 1; }); return leaving.asking; }
const settle = async (ms = 0) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
const draw = async (locale: 'ko-KR' | 'en-US' = 'ko-KR') => { await act(async () => root.render(createElement(Page, { locale }))); };
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); Object.assign(net, { up: true, hangs: false, out: [] }); left = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('leaves at once, and says nothing, when nothing waits or what waits is not yet public', async () => {
  await draw(); await act(async () => leave());
  expect(left).toBe(1);
  net.up = false; await placeSaveInCohort(scope, 's-1', 'c', null);
  await act(async () => leave());
  expect(left).toBe(2); expect(host.textContent).toBe('');
});
it('tries once more before the session ends, and asks nothing when it goes', async () => {
  net.up = false; await takeSaveOutOfCohort(scope, 's-1', 'c'); net.up = true;
  await draw(); await act(async () => leave()); await settle();
  expect(net.out).toEqual(['s-1']); expect(left).toBe(1); expect(host.textContent).toBe('');
});
it('says what stays public, once, and they stay or go on', async () => {
  net.up = false; await takeSaveOutOfCohort(scope, 's-1', 'c');
  await draw(); await act(async () => leave()); await settle();
  expect(left).toBe(0);
  expect(host.querySelector('p')!.textContent).toBe('비공개로 바꾼 것 중에 아직 공개인 게 있어요. 지금 로그아웃하면 그대로 공개로 남아요.');
  await act(async () => host.querySelector<HTMLElement>('[data-act="stay"]')!.click());
  expect(host.textContent).toBe(''); expect(left).toBe(0);
  await act(async () => leave()); await settle(); await draw('en-US');
  expect(host.querySelector('p')!.textContent).toBe('Something you made private is still public. If you sign out now, it stays public.');
  await act(async () => host.querySelector<HTMLElement>('[data-act="sign-out"]')!.click());
  expect(left).toBe(1);
});
it('a network that never answers does not hold them', async () => {
  net.up = false; await takeSaveOutOfCohort(scope, 's-1', 'c'); net.hangs = true;
  await draw(); await act(async () => leave()); await settle(2300);
  expect(host.querySelector('[data-act="sign-out"]')).not.toBeNull();
});
