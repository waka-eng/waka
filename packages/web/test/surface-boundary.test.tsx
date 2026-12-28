// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. No module is replaced — the
 * real `SurfaceBoundary` class renders, throws for real, catches for real,
 * and reads the real `sessionStorage`. There is no router, no auth context
 * and no server here because the boundary takes none of them.
 *
 * `window.location` IS swapped for an object carrying a spy `reload`, which
 * is an environment stub rather than a seam: jsdom refuses to navigate, and
 * whether `reload` was called is the entire thing under test. It is swapped
 * whole because jsdom makes `location.reload` non-configurable on its own. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LOCALE_STORAGE_KEY, t } from "../src/lib/locales";
import { SurfaceBoundary } from "../src/components/SurfaceBoundary";

/**
 * ═══ A STALE CHUNK RELOADS ONCE; A REAL BUG SHOWS THE SCREEN ═══
 *
 * On 2026-10-10 a dev server that had been up for fifty-four days was still
 * serving a dependency hash from before the imports changed. `react-dom.js`
 * 504'd, `Home.tsx` could not be dynamically imported, and the founder got
 * the error screen instead of their world — for a failure whose own fix,
 * reloading, this boundary already knew about and required a button press to
 * perform. Vite's native recovery is to force a reload; catching the
 * rejection replaced a self-healing refresh with a dead end.
 *
 * The header's standing rule is that this must not RETRY on its own, and it
 * still must not: re-mounting a failing chunk spins. Reloading the document
 * is a different act — it changes the inputs, which is the reasoning already
 * written on the retry button. These cases hold the three things that make
 * it safe.
 */
/* jsdom's `location.reload` is not configurable, so the whole object is
   swapped. Everything else on it is carried across, because the boundary
   reads nothing else and a half-built location would fail for the wrong
   reason. */
const trueLocation = window.location;
let reload: ReturnType<typeof vi.fn>;
let host: HTMLDivElement, root: Root;

function Boom({ message }: { message: string }): JSX.Element {
  throw new Error(message);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sessionStorage.clear();
  reload = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { ...trueLocation, reload, assign: trueLocation.assign.bind(trueLocation) },
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  host?.remove();
  localStorage.removeItem(LOCALE_STORAGE_KEY);
  Object.defineProperty(window, "location", { configurable: true, writable: true, value: trueLocation });
  vi.restoreAllMocks();
});

const mount = async (node: JSX.Element) => act(async () => root.render(node));

it("reloads once when the screen's own code could not be fetched", async () => {
  /* THE FOUNDER'S FAILURE, VERBATIM: this is the message Vite produces when
     an optimised dependency 504s underneath a lazy page. */
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Failed to fetch dynamically imported module: http://localhost:5173/src/pages/Home.tsx" />
    </SurfaceBoundary>,
  );
  expect(reload, "a stale chunk still dead-ends instead of reloading").toHaveBeenCalledOnce();
});

it("shows the screen the second time, so it cannot spin", async () => {
  /* THE GUARD, WHICH IS THE WHOLE LICENCE FOR THE BEHAVIOUR ABOVE. The
     header forbids a boundary that retries itself because it spins; this is
     the assertion that it does not. A reload that did not fix the problem
     hands the person the screen and the button. */
  sessionStorage.setItem("waka:surface-reloaded", String(Date.now()));
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Failed to fetch dynamically imported module: /src/pages/Home.tsx" />
    </SurfaceBoundary>,
  );
  expect(reload).not.toHaveBeenCalled();
  expect(host.textContent).toContain("didn’t load");
});

it("does not reload for a bug in the screen's own code", async () => {
  /* RELOADING WOULD REPRODUCE IT. A render error is not a stale file, and
     the person would watch the screen flicker and come back to it — which is
     worse than being told, because it looks like the product is failing to
     start rather than failing at something nameable. */
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Cannot read properties of undefined (reading 'length')" />
    </SurfaceBoundary>,
  );
  expect(reload).not.toHaveBeenCalled();
  expect(host.textContent).toContain("didn’t load");
});

it("keeps a fresh guard through a mount that is only the Suspense fallback", async () => {
  /* THE SPIN first-paint caught. Every lazy page suspends INSIDE this
     boundary, so the boundary mounts before the chunk is even requested. A
     mount that cleared the guard here let the rejection that follows reload
     again, forever, and the screen with its button never appeared. */
  sessionStorage.setItem("waka:surface-reloaded", String(Date.now()));
  await mount(
    <SurfaceBoundary surface="the world">
      <p>loading</p>
    </SurfaceBoundary>,
  );
  expect(sessionStorage.getItem("waka:surface-reloaded")).not.toBeNull();
});

it("clears a guard older than one reload, so the next stale chunk gets its own attempt", async () => {
  sessionStorage.setItem("waka:surface-reloaded", String(Date.now() - 5 * 60_000));
  await mount(
    <SurfaceBoundary surface="the world">
      <p>the world</p>
    </SurfaceBoundary>,
  );
  expect(sessionStorage.getItem("waka:surface-reloaded")).toBeNull();
});

it("reloads again for a stale chunk long after the last reload", async () => {
  sessionStorage.setItem("waka:surface-reloaded", String(Date.now() - 5 * 60_000));
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Failed to fetch dynamically imported module: /assets/Home-x.js" />
    </SurfaceBoundary>,
  );
  expect(reload).toHaveBeenCalledOnce();
});

it("offers a way home as well as a reload, on any page but home", async () => {
  /* A RELOAD REBUILDS A FAILURE THAT LIVES IN THIS PAGE. The screen used to
     offer nothing else, so a page that broke on its own address broke every
     time it was retried. The second way out is a full navigation home. */
  const assign = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { ...trueLocation, pathname: "/days", reload, assign },
  });
  await mount(
    <SurfaceBoundary surface="your days">
      <Boom message="Cannot read properties of undefined (reading 'length')" />
    </SurfaceBoundary>,
  );
  /* THE SHARED HEADER'S "<" (nav system), named Close: it goes to a clean home. */
  const home = host.querySelector<HTMLButtonElement>(".waka-surface-back") ?? undefined;
  expect(home, "the crash screen offers only a reload").toBeDefined();
  await act(async () => home!.click());
  expect(assign).toHaveBeenCalledWith("/");
});

it("does not offer home on home, where it would be the reload again", async () => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { ...trueLocation, pathname: "/", search: "", hash: "", reload, assign: vi.fn() },
  });
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Cannot read properties of undefined (reading 'length')" />
    </SurfaceBoundary>,
  );
  expect(host.querySelector(".waka-surface-back")).toBeNull();
});

it("offers home on '/' with a query, since the query may be what breaks it, and goes to a clean '/'", async () => {
  const assign = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { ...trueLocation, pathname: "/", search: "?open=saves", hash: "", reload, assign },
  });
  await mount(
    <SurfaceBoundary surface="the world">
      <Boom message="Cannot read properties of undefined (reading 'length')" />
    </SurfaceBoundary>,
  );
  /* THE SHARED HEADER'S "<" (nav system), named Close: it goes to a clean home. */
  const home = host.querySelector<HTMLButtonElement>(".waka-surface-back") ?? undefined;
  expect(home, "a home with a query got no way to a clean home").toBeDefined();
  await act(async () => home!.click());
  expect(assign).toHaveBeenCalledWith("/");
});


it("shows Korean recovery copy while keeping crash details in local diagnostics", async () => {
  localStorage.setItem(LOCALE_STORAGE_KEY, "ko-KR");
  await mount(<SurfaceBoundary surface="the door"><Boom message="SYNTHETIC_CRASH_DETAIL" /></SurfaceBoundary>);
  expect(host.textContent).toContain(t("ko-KR", "surfaceUnavailableBody"));
  expect(host.textContent).not.toContain("SYNTHETIC_CRASH_DETAIL");
  expect(console.error).toHaveBeenCalledWith("[waka] the door failed to render", expect.any(Error), expect.any(String));
});

/* REHEARSED IN A HALL WITH NO NETWORK (2026-12-28): a page whose code had not
   been fetched reloaded the document, and the browser's own "no internet"
   page took WAKA's place until someone reloaded it by hand. */
it("with no network it stays on its screen, and reloads by itself once the network is back", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await mount(
    <SurfaceBoundary surface="the week">
      <Boom message="Failed to fetch dynamically imported module: https://waka.example/assets/Week-abc.js" />
    </SurfaceBoundary>,
  );
  expect(reload, "it reloaded with nothing to load from").not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')?.textContent).toBeTruthy();
  /* the one attempt for a stale chunk was not spent on it */
  expect(sessionStorage.getItem("waka:surface-reloaded")).toBeNull();
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(reload).toHaveBeenCalledOnce();
});

it("gone from the page before the network is back, it reloads nothing", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await mount(<SurfaceBoundary surface="the week"><Boom message="Failed to fetch dynamically imported module: x" /></SurfaceBoundary>);
  await mount(<p>another page</p>);
  await act(async () => { window.dispatchEvent(new Event("online")); });
  expect(reload).not.toHaveBeenCalled();
});
