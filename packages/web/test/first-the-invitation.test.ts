// @vitest-environment jsdom
/** THE INVITATION GOES IN FRONT OF WHAT IT DOES NOT NEED (2026-12-30, `lib/front-door.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing of ours. The clock is turned by hand,
 * and what the document's line of script leaves on `window` is set here (a build makes it). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const faces = vi.fn();
beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); faces.mockClear(); window.__wakaInvited = { sheets: [], door: '/d.css', faces }; });
afterEach(() => { vi.useRealTimers(); delete window.__wakaInvited; });
const start = async (coming: Promise<unknown>) => {
  const door = await import('../src/lib/front-door'), rest = vi.fn();
  door.firstTheInvitation(coming); void door.pageIsHere().then(rest);
  await vi.advanceTimersByTimeAsync(5_000);
  return { ...door, rest };
};
it('holds the sheet and the typeface until it says something', async () => {
  const { invitationDrawn, rest } = await start(Promise.resolve());
  expect(rest).not.toHaveBeenCalled(); expect(faces).not.toHaveBeenCalled();
  invitationDrawn(); await vi.advanceTimersByTimeAsync(0);
  expect(rest).toHaveBeenCalledTimes(1); expect(faces).toHaveBeenCalledTimes(1);
});
it('and never for good: not when its page cannot be had, nor when it stays silent', async () => {
  expect((await start(Promise.reject(new Error('gone')))).rest).toHaveBeenCalledTimes(1);
  vi.resetModules();
  const { rest } = await start(Promise.resolve());
  await vi.advanceTimersByTimeAsync(10_000);
  expect(rest).toHaveBeenCalledTimes(1);
});
