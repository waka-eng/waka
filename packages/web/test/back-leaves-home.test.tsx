// @vitest-environment jsdom
/**
 * ANDROID'S BACK (2026-12-29): on home with nothing open it puts the app away;
 * anywhere else it goes back once, whichever surface hears it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (the app's build),
 * `@capacitor/core` (which phone this is) and `@capacitor/app` (the button
 * itself, and putting the app away). The two hooks are the shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const PHONE = vi.hoisted(() => ({ os: 'android', back: new Set<(event: { canGoBack: boolean }) => void>(), away: vi.fn() }));
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: true }));
vi.mock('@capacitor/core', async original => ({ ...await original<object>(), Capacitor: { getPlatform: () => PHONE.os } }));
vi.mock('@capacitor/app', () => ({ App: { minimizeApp: PHONE.away, addListener: async (_name: string, run: (event: { canGoBack: boolean }) => void) => { PHONE.back.add(run); return { remove: async () => { PHONE.back.delete(run); } }; } } }));
import { useNativeBack } from '../src/components/SurfaceHeader';
import { useBackLeavesHome } from '../src/lib/platform/android-back';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const surfaceBack = vi.fn();
function Surface() { useNativeBack(surfaceBack, 'a'); return null; }
function App({ surface = false, sheet = false }) { useBackLeavesHome(); return <>{surface ? <Surface /> : null}{sheet ? <div aria-modal="true" /> : null}</>; }
let host: HTMLDivElement, root: Root;
const show = async (props: { surface?: boolean; sheet?: boolean }) => { await act(async () => root.render(<App {...props} />)); await act(async () => { await vi.waitFor(() => expect(PHONE.back.size).toBe(PHONE.os === 'android' ? props.surface ? 2 : 1 : 0)); }); };
const back = (canGoBack = true) => act(async () => { for (const run of [...PHONE.back]) run({ canGoBack }); });
const went = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
beforeEach(() => { vi.clearAllMocks(); PHONE.back.clear(); PHONE.os = 'android'; window.history.replaceState(null, '', '/'); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

it('leaves the app from home, though there is history behind it, and goes back from anywhere else', async () => {
  await show({}); await back(); expect(PHONE.away).toHaveBeenCalledTimes(1); expect(went).not.toHaveBeenCalled();
  window.history.replaceState(null, '', '/week'); await back(); expect(went).toHaveBeenCalledTimes(1);
  await back(false); expect(PHONE.away, 'stuck on a page opened by a link').toHaveBeenCalledTimes(2);
});
it('an open surface or sheet hears it alone, and home hears it again after', async () => {
  await show({}); await show({ surface: true }); await back(); expect(surfaceBack).toHaveBeenCalledTimes(1); expect(PHONE.away).not.toHaveBeenCalled();
  const escaped = vi.fn(); host.addEventListener('keydown', event => { if (event.key === 'Escape') escaped(); });
  await show({ sheet: true }); await back(); expect(escaped).toHaveBeenCalledTimes(1); expect(PHONE.away).not.toHaveBeenCalled();
  await show({}); await back(); expect(PHONE.away).toHaveBeenCalledTimes(1);
});
it('an iPhone has no such button', async () => { PHONE.os = 'ios'; await show({}); expect(PHONE.back.size).toBe(0); });
