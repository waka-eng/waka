// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `DeviceOrientationEvent`, which this browser does not
 * have: once with no question, once with one in front (an iPhone, and newer browsers on
 * Android, which tell without it), and once not at all.
 */
import { afterEach, expect, it, vi } from "vitest";
import { liesNow, tiltOf, watchFlat } from "../src/lib/lies-flat";

afterEach(() => vi.unstubAllGlobals());
const holds = (beta: number | null, gamma: number | null) => window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta, gamma }));

it("knows level from held, whichever way it leans, and face down is not lying to be read", () => {
  expect([tiltOf(0, 0), tiltOf(60, 0), tiltOf(0, -60), tiltOf(180, 0)].map(Math.round)).toEqual([0, 60, 60, 180]);
  expect([liesNow(null, 5), liesNow(true, 60), liesNow(true, 30), liesNow(false, 30)]).toEqual([true, false, true, false]);
});
it("says it when it changes and not for each shake, and stops", () => {
  vi.stubGlobal("DeviceOrientationEvent", class {});
  const says = vi.fn(), end = watchFlat(says)!;
  holds(null, null); for (const beta of [70, 65, 30, 10, 12, 30, 35, 55]) holds(beta, 0);
  expect(says.mock.calls.flat()).toEqual([false, true, false]);
  end(); holds(0, 0); expect(says).toHaveBeenCalledTimes(3);
});
it("listens where the browser has a question too, and never asks it: newer ones on Android have it and tell anyway", () => {
  const ask = vi.fn();
  vi.stubGlobal("DeviceOrientationEvent", class { static requestPermission = ask; });
  const says = vi.fn(), end = watchFlat(says);
  for (const beta of [70, 5]) holds(beta, 0);
  expect(says.mock.calls.flat()).toEqual([false, true]); expect(ask).not.toHaveBeenCalled(); end();
});
it("says nothing where the phone tells nothing: an iPhone nobody asked, and a computer", () => {
  const ask = vi.fn(), says = vi.fn();
  vi.stubGlobal("DeviceOrientationEvent", class { static requestPermission = ask; });
  const end = watchFlat(says); holds(null, null); end();
  vi.stubGlobal("DeviceOrientationEvent", undefined); watchFlat(says)();
  expect([says.mock.calls.length, ask.mock.calls.length]).toEqual([0, 0]);
});
