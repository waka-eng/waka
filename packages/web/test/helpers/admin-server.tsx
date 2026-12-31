/**
 * THE ADMIN'S SERVER, FOR TESTS THAT RUN THE REAL SCREENS AND THE REAL REQUESTS.
 *
 * `admin-console.test.tsx` answers in place of the functions that send a
 * request, so nothing there would notice one sent to the wrong address or with
 * the wrong words. Here only `fetch` is replaced. AN ADDRESS THE API DOES NOT
 * SERVE IS A FAILURE: every request is looked up in the API's own route files,
 * and one that is not there, or that a test did not expect, is reported by
 * `strays()`, which each file asserts is empty.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { vi } from "vitest";

import type { ApiAdminCohort } from "../../src/lib/api/lists";
import AdminHub from "../../src/pages/AdminHub";
import CohortConsole from "../../src/pages/CohortConsole";

const ROUTE_FILES = {
  "/api/admin/cohorts": "admin-cohorts",
  "/api/admin/cohorts/broadcast": "admin-broadcast-extract",
  "/api/admin/users": "admin-users",
  "/api/admin/analytics": "admin-analytics",
  "/api/admin/people-reports": "admin-people-reports",
  "/api/groups": "cohorts",
} as const;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROUTES = join(HERE, "../../../api/src/routes");
/** The app's own table of admin pages (`main.tsx`), so a page here is a page there. */
const PAGES = [...readFileSync(join(HERE, "../../src/main.tsx"), "utf8").matchAll(/<Route path="(\/(?:admin|cohort-console)[^"]*)".*?<(AdminHub|CohortConsole)(?: view="([a-z-]+)")? \/>/g)]
  .map(([, path, page, view]) => ({ path: path!, page: page!, view }));
/** Every address the API serves an admin, as its own files write them. */
export const SERVED = Object.entries(ROUTE_FILES).flatMap(([prefix, file]) =>
  [...readFileSync(join(ROUTES, `${file}.ts`), "utf8").matchAll(/routes\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)]
    .map(([, method, path]) => ({ method: method!.toUpperCase(), path: `${prefix}${path === "/" ? "" : path}` })));
export const served = (method: string, path: string): boolean =>
  SERVED.some((one) => one.method === method && new RegExp(`^${one.path.replace(/:[A-Za-z]+/g, "[^/]+")}$`).test(path));

export interface Sent { method: string; path: string; query: URLSearchParams; body: unknown }
export type Answer = { status?: number; body?: unknown } | "offline" | Promise<{ status?: number; body?: unknown } | "offline">;
type Answerer = Answer | ((sent: Sent) => Answer);

export const no = (status: number, code?: string): Answer => ({ status, body: { error: "refused", ...(code ? { code } : {}) } });

export function adminServer() {
  const sent: Sent[] = [];
  const stray: string[] = [];
  const answers = new Map<string, Answerer>();
  vi.stubGlobal("fetch", async (url: string | URL | Request, init: RequestInit = {}) => {
    const at = new URL(url instanceof Request ? url.url : String(url), "http://localhost");
    const one: Sent = { method: (init.method ?? "GET").toUpperCase(), path: at.pathname, query: at.searchParams, body: init.body ? JSON.parse(String(init.body)) : undefined };
    const name = `${one.method} ${one.path}`;
    if (!served(one.method, one.path)) stray.push(`${name}: the API has no such address`);
    const answer = answers.get(name);
    if (answer === undefined) stray.push(`${name}: no answer was given for it`);
    sent.push(one);
    const said = await (typeof answer === "function" ? answer(one) : answer);
    if (said === "offline") throw new TypeError("Failed to fetch");
    const status = said?.status ?? (answer === undefined ? 500 : 200);
    return new Response(status === 204 ? null : JSON.stringify(said?.body ?? {}), { status, headers: { "content-type": "application/json" } });
  });
  return {
    sent,
    /** Requests that went where they should not. Empty in a test that is right. */
    strays: () => stray,
    answer(name: string, how: Answerer) { answers.set(name, how); },
    to: (name: string) => sent.filter((one) => `${one.method} ${one.path}` === name),
  };
}

export const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const program = (n: number, over: Partial<ApiAdminCohort> = {}): ApiAdminCohort =>
  ({ id: id(n), name: `Program ${n}`, timezone: "Asia/Seoul", joinCode: `JOINCOD${n}`, joinOpen: true, people: 5, seated: true, runs: true, drafts: 0, talks: [], ...over } as ApiAdminCohort);

/** What the numbers page is given when nothing about the numbers matters. */
export const quietNumbers = (programs: { state: "ok"; rows: [] } | { state: "off" } = { state: "ok", rows: [] }) => ({
  asOf: "2027-01-20T03:00:00.000Z", days: { from: "2027-01-13", to: "2027-01-19" },
  running: { state: "failed" }, journey: { state: "failed" }, totals: { state: "failed" }, sharedLists: programs.state === "off" ? { state: "off" } : { state: "failed" }, programs,
});

export const flush = () => act(async () => { for (let turn = 0; turn < 12; turn++) await new Promise((done) => setTimeout(done, 0)); });

export function adminScreen() {
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  let where = "";
  let state: unknown = null;
  const Where = () => { const at = useLocation(); where = at.pathname + at.search; state = at.state; return null; };
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => {
    const found = host.querySelector<T>(selector);
    if (!found) throw new Error(`Not on the page: ${selector}\n${host.textContent?.slice(0, 400)}`);
    return found;
  };
  let opened = 0;
  return {
    host, find,
    where: () => where, state: () => state,
    text: () => host.textContent ?? "",
    has: (selector: string) => host.querySelector(selector) !== null,
    all: (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)],
    async open(path: string) {
      await act(async () => root.render(
        <MemoryRouter key={++opened} initialEntries={[path]}>
          <Where />
          <Routes>
            {PAGES.map(({ path, page, view }) => (
              <Route key={path} path={path} element={page === "AdminHub" ? <AdminHub view={view as never} /> : <CohortConsole view={view as never} />} />
            ))}
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>));
      // Wait for React.lazy admin sub-views inside AdminHub's Suspense boundary to load.
      for (let wait = 0; wait < 1000 && host.querySelector('.waka-companion'); wait++) {
        await act(async () => { await new Promise((done) => setTimeout(done, 10)); });
      }
      await flush();
    },
    async press(target: string | HTMLElement, how: MouseEventInit = {}) {
      const element = typeof target === "string" ? find(target) : target;
      if ((element as HTMLButtonElement).disabled) throw new Error(`It cannot be pressed: ${typeof target === "string" ? target : element.textContent}`);
      await act(async () => { element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...how })); });
      await flush();
    },
    /** A button known only by its words. */
    async say(words: string) {
      const button = [...host.querySelectorAll<HTMLElement>("button, a")].find((one) => one.textContent?.trim() === words);
      if (!button) throw new Error(`No button says "${words}"\n${host.textContent?.slice(0, 400)}`);
      await this.press(button);
    },
    async type(target: string | HTMLElement, value: string) {
      const element = (typeof target === "string" ? find(target) : target) as HTMLInputElement;
      const kind = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : element instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(element, value);
        element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      });
      await flush();
    },
    close() { act(() => root.unmount()); host.remove(); },
  };
}
