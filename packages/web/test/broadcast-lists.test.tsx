// @vitest-environment jsdom
/**
 * SHARED LISTS — KEY PARITY, BULK PASTE, READER UX, OFFLINE SAVE & PRIVACY
 * (goal `broadcast-lists`, Phase 4).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP seams only:
 *   - `lib/api/inspirations` (`createInspiration`, `addInspirationReflection`)
 *   - `lib/api/cohorts` (`readPlacement`, `placeInCohort`, `takeOutOfCohort`, `getWhoElse`)
 * The real `ListReader`, `HomeBar`, `PublicChoice`, `WhoElse`, `broadcast-lists`
 * helpers, `cohort-placement`, `week-outbox`, and `localStorage` run intact.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api/http";
import type { ApiReaderBroadcastListDetail } from "../src/lib/api/lists";

const mocks = vi.hoisted(() => ({
  createInspiration: vi.fn(),
  addInspirationReflection: vi.fn(),
  readPlacement: vi.fn(async () => false),
  placeInCohort: vi.fn(async () => undefined),
  takeOutOfCohort: vi.fn(async () => undefined),
  getWhoElse: vi.fn(async () => [{ profileId: "p-2", name: "민수 Minsu", hue: 140 }]),
}));

vi.mock("../src/lib/api/inspirations", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/inspirations")>(),
  createInspiration: (...args: unknown[]) => mocks.createInspiration(...args),
  addInspirationReflection: (...args: unknown[]) => mocks.addInspirationReflection(...args),
}));

vi.mock("../src/lib/api/cohorts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
  readPlacement: (...args: unknown[]) => mocks.readPlacement(...args),
  placeInCohort: (...args: unknown[]) => mocks.placeInCohort(...args),
  takeOutOfCohort: (...args: unknown[]) => mocks.takeOutOfCohort(...args),
  getWhoElse: (...args: unknown[]) => mocks.getWhoElse(...args),
}));

import { BroadcastComposer } from "../src/components/BroadcastComposer";
import { HomeBar } from "../src/components/HomeBar";
import { ListReader } from "../src/components/ListReader";
import type { ApiAuthoredBroadcastList, BroadcastAuthorApi } from "../src/lib/api/lists";
import {
  buildListItemSavePayload,
  formatListItemSaveText,
  LIST_REFLECTION_QUESTION,
  listSaveRequestId,
  parseBulkPaste,
  readListReflectionDraft,
} from "../src/lib/broadcast-lists";
import { weekOutboxWaiting } from "../src/lib/week-outbox";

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
    },
  ],
};

let host: HTMLDivElement, root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.clearAllMocks();
  mocks.readPlacement.mockResolvedValue(false);
  mocks.placeInCohort.mockResolvedValue(undefined);
  mocks.takeOutOfCohort.mockResolvedValue(undefined);
  mocks.getWhoElse.mockResolvedValue([{ profileId: "p-2", name: "민수 Minsu", hue: 140 }]);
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

it("parseBulkPaste splits on CRLF blank lines, turns pure http(s) URLs into links, and drops no words", () => {
  const parsed = parseBulkPaste(
    "First line\r\nsecond line of same block\r\n\r\nhttps://waka.im/notes/one\r\n\r\n  한글 문장도 그대로  ",
  );
  expect(parsed).toEqual([
    { kind: "text", body: "First line\nsecond line of same block", url: null },
    { kind: "link", body: "waka.im/notes/one", url: "https://waka.im/notes/one" },
    { kind: "text", body: "한글 문장도 그대로", url: null },
  ]);
});

it("ListReader supports List & One-by-one modes, private 1-tap save, Open on tap, PublicChoice, WhoElse only after placement, and Add a line", async () => {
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

  const opened: string[] = [];
  await act(async () => {
    root.render(<ListReader scope={scope} list={cohortList} locale="en-US" onOpenSave={(id) => opened.push(id)} />);
  });
  await flush();

  // Default is Scannable List: both items visible
  expect(host.querySelectorAll("[data-list-item]").length).toBe(2);

  // Switch to One by one mode
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-mode="one"]')!.click();
  });
  expect(host.querySelectorAll("[data-list-item]").length).toBe(1);
  expect(host.textContent).toContain("Build something small");

  // Step forward & back
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="next-item"]')!.click();
  });
  expect(host.textContent).toContain("Small sharp tools");
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="prev-item"]')!.click();
  });

  // Before saving, no PublicChoice or WhoElse is shown
  expect(host.querySelector("[data-post-save]")).toBeNull();
  expect(mocks.getWhoElse).not.toHaveBeenCalled();

  // 1-tap Save
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-item"]')!.click();
  });
  await flush();

  expect(mocks.createInspiration).toHaveBeenCalledTimes(1);
  const [payload, opts] = mocks.createInspiration.mock.calls[0]!;
  expect(payload.arrivedVia).toBe("list");
  expect(payload.fromList).toEqual({ itemId: "11111111-2222-3333-4444-555555555555", revision: 1, times: 1 });
  expect(opts).toEqual({ requestId: "08e66c8d-162d-5c22-bf3e-4176cf0fba46", profile: scope.profileId });

  // Tapping Open / saved card opens the save (never deletes)
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="open-saved"]')!.click();
  });
  expect(opened).toEqual(["insp-saved-1"]);

  // Still private: WhoElse has NOT been queried
  expect(mocks.getWhoElse).not.toHaveBeenCalled();
  expect(host.querySelector("[data-who-else]")).toBeNull();

  // Toggle Public (first time asks confirmation naming the cohort)
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="in-cohort"]')!.click();
  });
  expect(host.textContent).toContain("SNUTI 2027");
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="public-yes"]')!.click();
  });
  await flush();

  expect(mocks.placeInCohort).toHaveBeenCalledWith("insp-saved-1", "cohort-1", "moment-1");
  expect(mocks.getWhoElse).toHaveBeenCalledWith("insp-saved-1", expect.any(AbortSignal));
  expect(host.querySelector("[data-who-else]")?.textContent).toContain("민수 Minsu");

  // Add a line (reflection)
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="add-line"]')!.click();
  });
  const textarea = host.querySelector<HTMLTextAreaElement>(".waka-list-reflection-field")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(textarea, "Matches what we talked about.");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(readListReflectionDraft(scope, "insp-saved-1")?.text).toBe("Matches what we talked about.");

  await act(async () => {
    host.querySelector<HTMLButtonElement>(".waka-list-reflection-submit")!.click();
  });
  await flush();

  expect(mocks.addInspirationReflection).toHaveBeenCalledWith(
    "insp-saved-1",
    { question: LIST_REFLECTION_QUESTION, answer: "Matches what we talked about." },
    expect.objectContaining({ profile: scope.profileId, requestId: expect.any(String) }),
  );
  expect(readListReflectionDraft(scope, "insp-saved-1")).toBeNull();
  expect(host.textContent).toContain("Matches what we talked about.");
});

it("queues offline list saves in week-outbox and keeps post-save cohort controls hidden while unsent", async () => {
  mocks.createInspiration.mockRejectedValue(new ApiError({ status: 0, message: "Offline" }));

  await act(async () => {
    root.render(<ListReader scope={scope} list={cohortList} locale="en-US" onOpenSave={() => undefined} />);
  });
  await flush();

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-item"]')!.click();
  });
  await flush();

  expect(weekOutboxWaiting(scope)).toBe(1);
  expect(host.querySelector("[data-post-save]")).toBeNull();
  expect(host.textContent).toContain("Saved on this device");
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

it("BroadcastComposer supports Bulk Paste preview, draft creation, publish, take down, and held-back (< 5) counts", async () => {
  let stored: ApiAuthoredBroadcastList[] = [];
  const api: BroadcastAuthorApi = {
    list: vi.fn(async () => stored),
    create: vi.fn(async (input) => {
      const made: ApiAuthoredBroadcastList = {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        audience: "everyone",
        groupId: null,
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
          savers: 0,
        })),
      };
      stored = [made];
      return made;
    }),
    update: vi.fn(async (_id, input) => {
      stored[0] = { ...stored[0]!, title: input.title, revision: stored[0]!.revision + 1 };
      return stored[0]!;
    }),
    publish: vi.fn(async () => {
      stored[0] = {
        ...stored[0]!,
        status: "published",
        revision: stored[0]!.revision + 1,
        publishedAt: "2026-12-29T01:05:00.000Z",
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

  await act(async () => {
    root.render(<BroadcastComposer locale="en-US" api={api} />);
  });
  await flush();

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="new-broadcast"]')!.click();
  });

  const titleInput = host.querySelector<HTMLInputElement>('[aria-label="Title"]')!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(titleInput, "January notes");
    titleInput.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // Bulk paste two items (one text, one link) with live preview before adding
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="toggle-bulk"]')!.click();
  });
  const bulkArea = host.querySelector<HTMLTextAreaElement>("[data-bulk-paste] textarea")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(bulkArea, "A sharp line to remember.\r\n\r\nhttps://waka.im/story");
    bulkArea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(host.querySelectorAll("[data-bulk-preview] li").length).toBe(2);

  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="apply-bulk"]')!.click();
  });
  expect(host.querySelectorAll("[data-draft-item]").length).toBe(2);

  // Save draft then publish
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="save-publish"]')!.click();
  });
  await flush();

  expect(api.create).toHaveBeenCalledTimes(1);
  expect(api.publish).toHaveBeenCalledWith("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 1);
  expect(host.querySelector("[data-counts]")?.textContent).toContain("Under 5");
  expect(host.querySelector("[data-counts]")?.textContent).toContain("6");

  // Take down
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="take-down-list"]')!.click();
  });
  await flush();
  expect(api.archive).toHaveBeenCalledWith("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 2);
  expect(host.querySelector('[data-authored-list]')?.getAttribute("data-status")).toBe("archived");
});
