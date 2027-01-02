// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` supplies synthetic
 * signed-in identities, `lib/api/lists` supplies delayed network responses, and
 * `lib/week-outbox` supplies an empty queue. The real route and review UI run.
 * A layout observer captures each committed DOM before passive effects clear
 * stale state, not just the final view after the new request settles. */
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import type { ApiReaderBroadcastFeedItem } from "../src/lib/api/lists";
const fixture = vi.hoisted(() => ({
  account: "a", profile: "p", feed: [] as ApiReaderBroadcastFeedItem[],
  hold: null as Promise<void> | null, opened: vi.fn(),
}));
vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({ account: { id: fixture.account }, profile: { id: fixture.profile, preferredLocale: "en-US" } }),
  useOptionalAuth: () => null,
}));
vi.mock("../src/lib/api/lists", async original => ({
  ...await original<typeof import("../src/lib/api/lists")>(),
  fetchBroadcastFeed: async () => { const rows = fixture.feed, hold = fixture.hold; if (hold) await hold; return { shared: rows, archived: [] }; },
  markListOpened: async (id: string) => { fixture.opened(id); },
}));
vi.mock("../src/lib/week-outbox", async original => ({
  ...await original<typeof import("../src/lib/week-outbox")>(), listItemsWaiting: () => new Set(),
}));
import BroadcastSitting from "../src/pages/BroadcastSitting";
let host: HTMLDivElement, root: Root;
const card = (id: string): ApiReaderBroadcastFeedItem => ({
  id, groupId: "g", listId: "l", groupName: "Group", listTitle: "List", body: `Private card ${id}`,
  kind: "text", position: 0, secondaryText: null, attribution: null, url: null, revision: 1,
  saveTimes: 0, publishedAt: "", dismissedAt: null, own: false,
});
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  fixture.account = "a"; fixture.profile = "p"; fixture.feed = []; fixture.hold = null;
  fixture.opened.mockClear(); localStorage.clear(); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
it("account changes never commit a frame of the earlier review, even before effects", async () => {
  const frames: string[] = [];
  function Observe({ identity }: { identity: string }) {
    useLayoutEffect(() => { frames.push(host.textContent ?? ""); }, [identity]);
    return null;
  }
  const render = async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={["/lists/waiting"]}><BroadcastSitting /><Observe identity={fixture.account} /></MemoryRouter>));
    await settle();
  };
  fixture.feed = [card("old")]; await render(); expect(host.textContent).toContain("Private card old");
  let release!: () => void;
  fixture.hold = new Promise<void>(resolve => { release = resolve; });
  fixture.feed = [card("new")]; fixture.account = "b"; fixture.profile = "q";
  try {
    await render();
    expect(frames.at(-1)).not.toContain("Private card old");
    expect(host.textContent).not.toContain("Private card old");
  } finally { await act(async () => release()); await settle(); }
  expect(host.textContent).toContain("Private card new");
});
