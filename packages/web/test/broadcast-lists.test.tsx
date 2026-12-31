// @vitest-environment jsdom
/**
 * SHARED LISTS — KEY PARITY, BULK PASTE, READER UX, OFFLINE SAVE, PRIVACY & AUTHORING
 * (goal `broadcast-lists`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP seams only:
 *   - `lib/api/inspirations` (`createInspiration`, `addInspirationReflection`)
 *   - `lib/api/inspiration-save-requests` (`fetchInspirationSaveRequest`)
 *   - `lib/api/lists` (`dismissBroadcastItem`)
 * The real `ListReader`, `BroadcastComposer`, `HomeBar`, `broadcast-lists`
 * helpers, `save-list-item`, `week-outbox`, and `localStorage` run intact.
 */
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api/http";
import type { ApiReaderBroadcastListDetail } from "../src/lib/api/lists";

const mocks = vi.hoisted(() => ({
  createInspiration: vi.fn(),
  addInspirationReflection: vi.fn(),
  fetchInspirationSaveRequest: vi.fn(),
  dismissBroadcastItem: vi.fn(async () => undefined),
}));

vi.mock("../src/lib/api/inspirations", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/inspirations")>(),
  createInspiration: (...args: unknown[]) => mocks.createInspiration(...args),
  addInspirationReflection: (...args: unknown[]) => mocks.addInspirationReflection(...args),
}));

vi.mock("../src/lib/api/inspiration-save-requests", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/inspiration-save-requests")>(),
  fetchInspirationSaveRequest: (...args: unknown[]) => mocks.fetchInspirationSaveRequest(...args),
}));

vi.mock("../src/lib/api/lists", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/lists")>(),
  dismissBroadcastItem: (...args: unknown[]) => mocks.dismissBroadcastItem(...args),
}));

import { BroadcastComposer } from "../src/components/BroadcastComposer";
import { HomeBar } from "../src/components/HomeBar";
import { ListReader, type BroadcastReviewCard } from "../src/components/ListReader";
import type { ApiAuthoredBroadcastList, BroadcastAuthorApi } from "../src/lib/api/lists";
import {
  buildListItemSavePayload,
  formatListItemSaveText,
  LIST_REFLECTION_QUESTION,
  listSaveRequestId,
  parseBulkPaste,
} from "../src/lib/broadcast-lists";
import { enqueueWeekSaves, flushWeekOutbox, listItemsWaiting, reopenRefused, weekOutboxWaiting } from "../src/lib/week-outbox";

function toCards(list: ApiReaderBroadcastListDetail): BroadcastReviewCard[] {
  return list.items
    .filter((item) => !item.saved && !item.dismissedAt)
    .map((item) => ({
      id: item.id,
      listId: list.id,
      groupName: list.groupName || "",
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText,
      attribution: item.attribution,
      url: item.url,
      revision: item.revision,
      saveTimes: item.saveTimes,
      dismissedAt: item.dismissedAt,
    }));
}

const scope = { accountId: "acc-1", profileId: "prof-1" };

const cohortList: ApiReaderBroadcastListDetail = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  audience: "cohort",
  groupId: "cohort-1",
  groupName: "SNUTI 2027",
  groupMomentId: "moment-1",
  momentTitle: "Building small",
  title: "Opening quotes",
  intro: "Three lines from tonight.",
  revision: 1,
  publishedAt: "2026-12-29T01:00:00.000Z",
  preview: "Build something small before spending more.",
  itemCount: 2,
  isNew: true,
  cueEligible: true,
  openedAt: null,
  items: [
    {
      id: "11111111-2222-3333-4444-555555555555",
      position: 0,
      kind: "text",
      body: "Build something small before spending more.",
      secondaryText: "Start with one real user.",
      attribution: "Speaker A",
      url: null,
      revision: 1,
      saved: null,
      saveTimes: 0,
      dismissedAt: null,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      position: 1,
      kind: "link",
      body: "Small sharp tools",
      secondaryText: null,
      attribution: null,
      url: "https://example.org/tools",
      revision: 1,
      saved: null,
      saveTimes: 0,
      dismissedAt: null,
    },
  ],
};

const fourItemList: ApiReaderBroadcastListDetail = {
  ...cohortList,
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  itemCount: 4,
  items: [
    ...cohortList.items,
    {
      id: "33333333-3333-4333-8333-333333333333",
      position: 2,
      kind: "text",
      body: "Ask a sharper question before opening a deck.",
      secondaryText: null,
      attribution: "Speaker B",
      url: null,
      revision: 1,
      saved: {
        inspirationId: "insp-pre-saved",
        itemRevision: 1,
        times: 1,
        savedAt: "2026-12-29T02:00:00.000Z",
        inCohort: false,
        whoElse: [],
        reflection: null,
      },
      saveTimes: 1,
      dismissedAt: null,
    },
    {
      id: "44444444-4444-4444-8444-444444444444",
      position: 3,
      kind: "text",
      body: "Keep what stays with you after the room empties.",
      secondaryText: null,
      attribution: null,
      url: null,
      revision: 1,
      saved: null,
      saveTimes: 0,
      dismissedAt: null,
    },
  ],
};

let host: HTMLDivElement, root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.clearAllMocks();
  mocks.dismissBroadcastItem.mockResolvedValue(undefined);
  mocks.fetchInspirationSaveRequest.mockRejectedValue(
    new ApiError({ status: 404, code: "save_not_found", message: "Not found" }),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }
};

function setControlValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

it("matches the API deterministic listSaveRequestId vector and produces locale-independent save payloads", async () => {
  const vector = await listSaveRequestId("11111111-2222-3333-4444-555555555555", 1, 1);
  expect(vector).toBe("08e66c8d-162d-5c22-bf3e-4176cf0fba46");

  const text = formatListItemSaveText(cohortList.items[0]!);
  expect(text).toBe("Build something small before spending more.\n\nStart with one real user.\n\nSpeaker A");

  const linkPayload = buildListItemSavePayload(cohortList.items[1]!, 1);
  expect(linkPayload).toEqual({
    text: "Small sharp tools",
    kind: "link",
    source: "app",
    arrivedVia: "list",
    attachments: [{ type: "link", url: "https://example.org/tools" }],
    fromList: { itemId: "22222222-2222-4222-8222-222222222222", revision: 1, times: 1 },
  });
  expect("visibility" in linkPayload).toBe(false);
});

it("parseBulkPaste splits CRLF blocks, bulleted lists, lifts trailing speaker lines, and recognizes bare links", () => {
  const parsed = parseBulkPaste(
    "First line\r\n--Speaker One\r\n\r\n- Bullet alpha\r\n- Bullet beta\r\n\r\nhttps://waka.im/notes/one\r\n\r\nwaka.im/story\r\n\r\n  한글 문장도 그대로  ",
  );
  expect(parsed).toEqual([
    { kind: "text", body: "First line", url: null, attribution: "Speaker One" },
    { kind: "text", body: "Bullet alpha", url: null, attribution: null },
    { kind: "text", body: "Bullet beta", url: null, attribution: null },
    { kind: "link", body: "waka.im/notes/one", url: "https://waka.im/notes/one", attribution: null },
    { kind: "link", body: "waka.im/story", url: "https://waka.im/story", attribution: null },
    { kind: "text", body: "한글 문장도 그대로", url: null, attribution: null },
  ]);
});

it("ListReader opens straight in One-by-one with only Save, Add a thought, and Pass — saving promotes and advances, passing archives and advances", async () => {
  mocks.createInspiration.mockResolvedValue({
    id: "insp-saved-1",
    profileId: scope.profileId,
    text: formatListItemSaveText(cohortList.items[0]!),
    kind: "note",
    source: "app",
    visibility: "private",
    createdAt: "2026-12-29T02:00:00.000Z",
    updatedAt: "2026-12-29T02:00:00.000Z",
    attachments: [],
    reflections: [],
  });
  mocks.addInspirationReflection.mockResolvedValue({
    id: "refl-1",
    inspirationId: "insp-saved-1",
    question: LIST_REFLECTION_QUESTION,
    answer: "Matches what we talked about.",
    skipped: false,
    createdAt: "2026-12-29T02:01:00.000Z",
  });

  const onDone = vi.fn();
  await act(async () => {
    root.render(<ListReader scope={scope} cards={toCards(cohortList)} locale="en-US" onDone={onDone} />);
  });
  await flush();

  // Always one-by-one: shows 1 card, cohort name, and ONLY Save / Add a thought / Pass
  expect(host.querySelectorAll("[data-list-item]").length).toBe(1);
  expect(host.querySelector('[data-mode="list"]')).toBeNull();
  expect(host.querySelector(".waka-bl-kicker")?.textContent).toBe("SNUTI 2027");
  expect([...host.querySelectorAll("[data-solo-acts] button")].map((b) => b.getAttribute("data-act"))).toEqual([
    "save-item",
    "add-note",
    "pass-item",
  ]);

  // Expand optional thought and save item 1 with a thought -> advances to item 2
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="add-note"]')!.click();
  });
  const textarea = host.querySelector<HTMLTextAreaElement>(".waka-bl-reflection-field")!;
  await act(async () => {
    setControlValue(textarea, "Matches what we talked about.");
  });
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-with-note"]')!.click();
  });
  await flush();

  expect(mocks.createInspiration).toHaveBeenCalledTimes(1);
  const [payload, opts] = mocks.createInspiration.mock.calls[0]!;
  expect(payload.arrivedVia).toBe("list");
  expect(payload.fromList).toEqual({ itemId: "11111111-2222-3333-4444-555555555555", revision: 1, times: 1 });
  expect(opts).toEqual({
    requestId: "08e66c8d-162d-5c22-bf3e-4176cf0fba46",
    profile: scope.profileId,
    signal: expect.any(AbortSignal),
  });
  expect(mocks.addInspirationReflection).toHaveBeenCalledWith(
    "insp-saved-1",
    { question: LIST_REFLECTION_QUESTION, answer: "Matches what we talked about." },
    expect.objectContaining({ profile: scope.profileId, requestId: expect.any(String) }),
  );

  // Advanced automatically to item 2 ("Small sharp tools")
  expect(host.textContent).toContain("Small sharp tools");

  // Pass item 2 -> calls dismissBroadcastItem and lands on calm end screen
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();

  expect(mocks.dismissBroadcastItem).toHaveBeenCalledWith("22222222-2222-4222-8222-222222222222");
  expect(host.querySelector("[data-one-end]")?.textContent).toContain("All caught up.");
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="done-review"]')!.click();
  });
  expect(onDone).toHaveBeenCalledTimes(1);
});

it("ListReader has the way to somebody once a thought that says so is saved, with no network too, and it stays for the next card", async () => {
  mocks.createInspiration.mockRejectedValueOnce(new ApiError({ status: 0, message: "Offline" }));
  await act(async () => { root.render(<ListReader scope={scope} cards={toCards(cohortList)} locale="en-US" />); }); await flush();
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="add-note"]')!.click(); });
  setControlValue(host.querySelector<HTMLTextAreaElement>(".waka-bl-reflection-field")!, "I want to die");
  expect(host.querySelector("[data-help-here]")).toBeNull();
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="save-with-note"]')!.click(); }); await flush();
  expect(host.querySelector("[data-help-here]")?.textContent).toBe("See who you can call");
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-act="save-item"]')!.click(); }); await flush();
  expect(host.querySelector("[data-help-here]")).not.toBeNull();
});

it("ListReader wraps to earlier undecided cards when starting on the last card", async () => {
  await act(async () => {
    root.render(
      <ListReader
        scope={scope}
        cards={toCards(fourItemList)}
        locale="en-US"
        initialItemId="44444444-4444-4444-8444-444444444444"
      />,
    );
  });
  await flush();

  // Only the 3 unsaved items are in the queue (item 3 is already saved), starting on item 4
  expect(host.querySelectorAll(".waka-bl-dot").length).toBe(3);
  expect(host.textContent).toContain("Keep what stays with you after the room empties.");

  // Passing item 4 MUST wrap to item 1 (never jump straight to All caught up!)
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();
  expect(host.querySelector("[data-one-end]")).toBeNull();
  expect(host.textContent).toContain("Build something small before spending more.");
});

it("ListReader walks multiple broadcasts in one sitting, updates kicker & scoped dots, calls onReach once per list, skips 404 pass, and appends mid-sitting arrivals", async () => {
  const listAId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const listBId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const listCId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const cards: BroadcastReviewCard[] = [
    {
      id: "a-1",
      listId: listAId,
      groupName: "SNU Alpha",
      kind: "text",
      body: "Alpha card 1",
      secondaryText: null,
      attribution: null,
      url: null,
      revision: 1,
      saveTimes: 0,
      dismissedAt: null,
    },
    {
      id: "a-2",
      listId: listAId,
      groupName: "SNU Alpha",
      kind: "text",
      body: "Alpha card 2",
      secondaryText: null,
      attribution: null,
      url: null,
      revision: 1,
      saveTimes: 0,
      dismissedAt: null,
    },
    {
      id: "b-1",
      listId: listBId,
      groupName: "SNU Beta",
      kind: "text",
      body: "Beta card 1",
      secondaryText: null,
      attribution: null,
      url: null,
      revision: 1,
      saveTimes: 0,
      dismissedAt: null,
    },
  ];
  const arrivedMidSitting: BroadcastReviewCard[] = [
    {
      id: "c-1",
      listId: listCId,
      groupName: "SNU Gamma",
      kind: "text",
      body: "Mid-sitting arrival",
      secondaryText: null,
      attribution: null,
      url: null,
      revision: 1,
      saveTimes: 0,
      dismissedAt: null,
    },
  ];
  const onReach = vi.fn();
  const onEmpty = vi.fn().mockResolvedValueOnce(arrivedMidSitting).mockResolvedValueOnce([]);

  await act(async () => {
    root.render(<ListReader scope={scope} cards={cards} locale="en-US" onReach={onReach} onEmpty={onEmpty} />);
  });
  await flush();

  // Broadcast A: 2 dots (scoped to Broadcast A only, NOT 3), kicker = SNU Alpha, onReach called only for A
  expect(host.querySelector(".waka-bl-kicker")?.textContent).toBe("SNU Alpha");
  expect(host.querySelectorAll(".waka-bl-dot").length).toBe(2);
  expect(onReach).toHaveBeenCalledTimes(1);
  expect(onReach).toHaveBeenCalledWith(listAId);

  // Pass a-1 normally, then simulate a-2 taken down mid-review (404) -> both advance cleanly into Broadcast B!
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();
  expect(host.textContent).toContain("Alpha card 2");

  mocks.dismissBroadcastItem.mockRejectedValueOnce(new ApiError({ status: 404, message: "Gone" }));
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();

  // Crossed into Broadcast B: kicker updates to SNU Beta, onReach fires once for B
  expect(host.querySelector(".waka-bl-kicker")?.textContent).toBe("SNU Beta");
  expect(host.textContent).toContain("Beta card 1");
  expect(onReach).toHaveBeenCalledTimes(2);
  expect(onReach).toHaveBeenNthCalledWith(2, listBId);

  // Finish Broadcast B -> onEmpty fetches mid-sitting arrival from Gamma before showing All caught up!
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();
  expect(onEmpty).toHaveBeenCalledTimes(1);
  expect(host.querySelector("[data-one-end]")).toBeNull();
  expect(host.querySelector(".waka-bl-kicker")?.textContent).toBe("SNU Gamma");
  expect(host.textContent).toContain("Mid-sitting arrival");
  expect(onReach).toHaveBeenNthCalledWith(3, listCId);

  // Decide Gamma -> now truly All caught up!
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="pass-item"]')!.click();
  });
  await flush();
  expect(host.querySelector("[data-one-end]")?.textContent).toContain("All caught up.");
});

it("queues offline list saves WITH optional thought in week-outbox, advances immediately, and delivers thought after unmount", async () => {
  mocks.createInspiration.mockRejectedValueOnce(new ApiError({ status: 0, message: "Offline" }));

  await act(async () => {
    root.render(<ListReader scope={scope} cards={toCards(cohortList)} locale="en-US" />);
  });
  await flush();

  // Write an optional thought while offline -> save hands over to outbox and advances to card 2!
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="add-note"]')!.click();
  });
  setControlValue(host.querySelector<HTMLTextAreaElement>(".waka-bl-reflection-field")!, "Remember this after the week.");
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-with-note"]')!.click();
  });
  await flush();

  expect(weekOutboxWaiting(scope)).toBe(1);
  expect(listItemsWaiting(scope).has("11111111-2222-3333-4444-555555555555")).toBe(true);
  expect(host.querySelector("[data-waiting]")).not.toBeNull();
  expect(host.textContent).toContain("Small sharp tools");

  // Unmount ListReader completely, then come back online and flush outbox -> both save AND thought deliver!
  await act(async () => { root.unmount(); });
  root = createRoot(host);
  mocks.createInspiration.mockResolvedValueOnce({
    id: "insp-offline-1",
    profileId: scope.profileId,
    text: formatListItemSaveText(cohortList.items[0]!),
    kind: "note",
    source: "app",
    visibility: "private",
    createdAt: "2026-12-29T02:00:00.000Z",
    updatedAt: "2026-12-29T02:00:00.000Z",
    attachments: [],
    reflections: [],
  });
  mocks.addInspirationReflection.mockResolvedValueOnce({
    id: "refl-offline-1",
    inspirationId: "insp-offline-1",
    question: LIST_REFLECTION_QUESTION,
    answer: "Remember this after the week.",
    skipped: false,
    createdAt: "2026-12-29T02:01:00.000Z",
  });

  await flushWeekOutbox(scope);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect(mocks.addInspirationReflection).toHaveBeenCalledWith(
    "insp-offline-1",
    { question: LIST_REFLECTION_QUESTION, answer: "Remember this after the week." },
    expect.objectContaining({ profile: scope.profileId, requestId: expect.any(String) }),
  );
});

it("drops a queued thought whose parent save was deleted (404) so ordinary saves queued behind it still land, and preserves thought on reopenRefused", async () => {
  // Queue entry 1: save already landed, thought still waiting; entry 2: ordinary save right behind it
  await enqueueWeekSaves(
    scope,
    [
      {
        text: "Broadcast quote",
        media: [],
        arrivedVia: "list",
        inspirationId: "deleted-insp-1",
        sent: { requestId: "req-thought-1", input: { text: "Broadcast quote", kind: "note", source: "app", arrivedVia: "list" } },
        thought: { question: LIST_REFLECTION_QUESTION, answer: "My own note", requestId: "req-refl-1" },
      },
      {
        text: "Ordinary save behind it",
        media: [],
        arrivedVia: "app",
      },
    ],
    null,
  );
  mocks.addInspirationReflection.mockRejectedValueOnce(
    new ApiError({ status: 404, code: "inspiration_not_found", message: "Not found" }),
  );
  mocks.createInspiration.mockResolvedValueOnce({
    id: "insp-behind-1",
    profileId: scope.profileId,
    text: "Ordinary save behind it",
    kind: "note",
    source: "app",
    visibility: "private",
    createdAt: "2026-12-29T02:00:00.000Z",
    updatedAt: "2026-12-29T02:00:00.000Z",
    attachments: [],
    reflections: [],
  });

  const landed = await flushWeekOutbox(scope);
  expect(weekOutboxWaiting(scope)).toBe(0);
  expect(landed.map((i) => i.id)).toEqual(["insp-behind-1"]);
  expect(mocks.createInspiration).toHaveBeenCalledTimes(1);

  // Refused save with a thought preserves the person's own words when reopened
  await enqueueWeekSaves(
    scope,
    [
      {
        text: "Refused quote",
        media: [],
        arrivedVia: "list",
        refused: true,
        sent: { requestId: "req-refused-1", input: { text: "Refused quote", kind: "note", source: "app", arrivedVia: "list" } },
        thought: { question: LIST_REFLECTION_QUESTION, answer: "Keep my reflection too.", requestId: "req-refl-2" },
      },
    ],
    null,
  );
  const reopened = await reopenRefused(scope, "req-refused-1");
  expect(reopened).toContain("Refused quote");
  expect(reopened).toContain("Keep my reflection too.");
});

it("ListReader shows loading lights while checking onEmpty, handles StrictMode, and refuses to say All caught up when check fails", async () => {
  const rejectors: Array<(err: Error) => void> = [];
  let retryReady = false;
  const onEmpty = vi.fn<() => Promise<BroadcastReviewCard[]>>(() => {
    if (retryReady) return Promise.resolve([]);
    return new Promise((_res, rej) => { rejectors.push(rej); });
  });

  await act(async () => {
    root.render(
      <StrictMode>
        <ListReader scope={scope} cards={[]} locale="en-US" onEmpty={onEmpty} />
      </StrictMode>,
    );
  });
  await flush();

  // While pending under StrictMode, shows the three lights (not blank, not All caught up)
  expect(host.querySelector("[data-checking-more] .chat-thinking-dots")).not.toBeNull();
  expect(host.querySelector("[data-one-end]")).toBeNull();

  // If the check fails -> shows honest retry state, NEVER "All caught up."
  retryReady = true;
  await act(async () => {
    for (const rej of rejectors) rej(new Error("Offline"));
  });
  await flush();
  expect(host.querySelector("[data-check-failed]")).not.toBeNull();
  expect(host.textContent).not.toContain("All caught up.");

  // Retry succeeds with empty -> now shows "All caught up."
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="retry-check"]')!.click();
  });
  await flush();
  expect(host.querySelector("[data-one-end]")?.textContent).toContain("All caught up.");
});

it("HomeBar linked notice triggers onOpen on text click and onDismiss on × click", async () => {
  const onOpen = vi.fn();
  const onDismiss = vi.fn();
  await act(async () => {
    root.render(
      <HomeBar
        locale="en-US"
        notice={{ text: "New list: Opening quotes", onOpen, onDismiss }}
      />,
    );
  });

  await act(async () => {
    host.querySelector<HTMLButtonElement>(".waka-home-bar-notice-open")!.click();
  });
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledTimes(0);

  await act(async () => {
    host.querySelector<HTMLButtonElement>(".waka-home-bar-notice-dismiss")!.click();
  });
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("BroadcastComposer supports paste-first auto-merge, publish confirmation, Open list, per-item savers, 2-tap Take down, Put back, and 409 conflict overwrite", async () => {
  let stored: ApiAuthoredBroadcastList[] = [];
  let failNextUpdateWithConflict = false;
  const api: BroadcastAuthorApi = {
    list: vi.fn(async () => stored),
    create: vi.fn(async (input) => {
      const made: ApiAuthoredBroadcastList = {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        audience: "cohort",
        groupId: "cohort-1",
        groupMomentId: input.groupMomentId ?? null,
        momentTitle: null,
        title: input.title,
        intro: input.intro ?? null,
        status: "draft",
        sourceKind: "manual",
        revision: 1,
        publishedAt: null,
        archivedAt: null,
        createdAt: "2026-12-29T01:00:00.000Z",
        updatedAt: "2026-12-29T01:00:00.000Z",
        counts: { openers: 0, savers: 0 },
        items: (input.items ?? []).map((item, i) => ({
          id: `item-${i}`,
          position: i,
          kind: item.kind,
          body: item.body,
          secondaryText: item.secondaryText ?? null,
          attribution: item.attribution ?? null,
          url: item.url ?? null,
          revision: 1,
          savers: i === 0 ? null : 6,
        })),
      };
      stored = [made];
      return made;
    }),
    update: vi.fn(async (_id, input) => {
      if (failNextUpdateWithConflict) {
        failNextUpdateWithConflict = false;
        stored[0] = { ...stored[0]!, title: "Remote title", revision: stored[0]!.revision + 1 };
        throw new ApiError({ status: 409, message: "Conflict" });
      }
      stored[0] = { ...stored[0]!, title: input.title, revision: stored[0]!.revision + 1 };
      return stored[0]!;
    }),
    publish: vi.fn(async () => {
      stored[0] = {
        ...stored[0]!,
        status: "published",
        revision: stored[0]!.revision + 1,
        publishedAt: "2026-12-29T01:05:00.000Z",
        archivedAt: null,
        counts: { openers: null, savers: 6 },
      };
      return stored[0]!;
    }),
    archive: vi.fn(async () => {
      stored[0] = {
        ...stored[0]!,
        status: "archived",
        revision: stored[0]!.revision + 1,
        archivedAt: "2026-12-29T01:10:00.000Z",
      };
      return stored[0]!;
    }),
  };

  const copiedTo: Array<{ target: string; title: string }> = [];
  await act(async () => {
    root.render(
      <MemoryRouter>
        <BroadcastComposer
          locale="en-US"
          api={api}
          targetLabel="SNUTI 2027"
          peopleCount={24}
          canOpen={false}
          storageId="test-cohort"
          copyTargets={[{ id: "cohort-2", name: "Founders Winter" }]}
          onCopyToCohort={async (target, list) => { copiedTo.push({ target, title: list.title }); }}
        />
      </MemoryRouter>,
    );
  });
  await flush();

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="new-broadcast"]')!.click();
  });

  // Paste box is open immediately on New list
  const titleInput = host.querySelector<HTMLInputElement>('[aria-label="Title"]')!;
  const bulkArea = host.querySelector<HTMLTextAreaElement>("[data-bulk-paste] textarea")!;
  await act(async () => {
    setControlValue(titleInput, "January notes");
    setControlValue(bulkArea, "A sharp line to remember.\r\n--Speaker X\r\n\r\nwaka.im/story");
  });
  expect(host.querySelectorAll("[data-bulk-preview] li").length).toBe(2);

  // Publish directly WITHOUT clicking "Add these" — auto-merges pasted items & asks confirmation naming SNUTI 2027 + people count
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-publish"]')!.click();
  });
  expect(host.querySelector("[data-publish-confirm]")?.textContent).toContain("2 lines");
  expect(host.querySelector("[data-publish-confirm]")?.textContent).toContain("SNUTI 2027");
  expect(host.querySelector("[data-publish-confirm]")?.textContent).toContain("24 people");

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="confirm-publish"]')!.click();
  });
  await flush();

  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.publish).toHaveBeenCalledWith("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 1);
  expect(host.querySelector("[data-counts]")?.textContent).toContain("Held back");
  expect(host.querySelector("[data-counts]")?.textContent).toContain("6");
  // Per-line counts start collapsed behind "Saves by line"
  expect(host.querySelector("[data-item-savers]")).toBeNull();
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="toggle-item-savers"]')!.click();
  });
  expect(host.querySelector("[data-item-savers]")?.textContent).toContain("Held back");
  // Unseated admin (`canOpen={false}`) does NOT get a broken Open list link
  expect(host.querySelector('[data-act="open-list"]')).toBeNull();

  // Copy to another program
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="copy-to-program"]')!.click();
  });
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-copy-target="cohort-2"]')!.click();
  });
  await flush();
  expect(copiedTo).toEqual([{ target: "cohort-2", title: "January notes" }]);

  // Edit and hit 409 conflict -> Save mine over it retries with latest revision
  failNextUpdateWithConflict = true;
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="edit-list"]')!.click();
  });
  const editTitle = host.querySelector<HTMLInputElement>('[aria-label="Title"]')!;
  await act(async () => {
    setControlValue(editTitle, "My local title");
  });
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-draft"]')!.click();
  });
  await flush();
  expect(host.querySelector("[data-broadcast-conflict]")).not.toBeNull();
  // Local words stayed intact
  expect(host.querySelector<HTMLInputElement>('[aria-label="Title"]')?.value).toBe("My local title");

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="conflict-overwrite"]')!.click();
  });
  await flush();
  expect(api.update).toHaveBeenLastCalledWith(
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expect.objectContaining({ expectedRevision: 3, title: "My local title" }),
  );

  // Two-tap Take down
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="take-down-list"]')!.click();
  });
  expect(api.archive).not.toHaveBeenCalled();
  expect(host.querySelector("[data-takedown-confirm]")).not.toBeNull();

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="confirm-take-down"]')!.click();
  });
  await flush();
  expect(api.archive).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-authored-list]')?.getAttribute("data-status")).toBe("archived");

  // Put back re-publishes the archived list
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="put-back-list"]')!.click();
  });
  await flush();
  expect(host.querySelector('[data-authored-list]')?.getAttribute("data-status")).toBe("published");
});
