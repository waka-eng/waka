// @vitest-environment jsdom
/**
 * SHARED LISTS — KEY PARITY, BULK PASTE, READER UX, OFFLINE SAVE, PRIVACY & AUTHORING
 * (goal `broadcast-lists`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP seams only:
 *   - `lib/api/inspirations` (`createInspiration`, `addInspirationReflection`)
 *   - `lib/api/cohorts` (`readPlacement`, `placeInCohort`, `takeOutOfCohort`, `getWhoElse`)
 * The real `ListReader`, `BroadcastComposer`, `HomeBar`, `PublicChoice`, `WhoElse`,
 * `broadcast-lists` helpers, `cohort-placement`, `week-outbox`, and `localStorage` run intact.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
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
        inCohort: true,
        whoElse: [{ profileId: "p-3", name: "지훈 Jihun", hue: 210 }],
        reflection: "Hydrated reflection from server",
      },
      saveTimes: 1,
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
    },
  ],
};

let host: HTMLDivElement, root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.clearAllMocks();
  mocks.readPlacement.mockResolvedValue(true);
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

it("ListReader hides One-by-one on <4 items, states privacy rule, saves privately, verifies PublicChoice, fetches WhoElse strictly after placement, and clears reflection draft on Cancel", async () => {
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

  // Privacy rule is stated at the top; 2-item list omits One-by-one toggle
  expect(host.querySelector("[data-privacy-rule]")?.textContent).toContain("Only you see it.");
  expect(host.querySelectorAll("[data-list-item]").length).toBe(2);
  expect(host.querySelector('[data-mode="one"]')).toBeNull();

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
  expect(opts).toEqual({
    requestId: "08e66c8d-162d-5c22-bf3e-4176cf0fba46",
    profile: scope.profileId,
    signal: expect.any(AbortSignal),
  });

  // Tapping Saved › opens the save (never deletes)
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
  expect(mocks.getWhoElse).toHaveBeenCalledWith("insp-saved-1");
  expect(host.querySelector("[data-who-else]")?.textContent).toContain("민수 Minsu");

  // Add a line -> Cancel clears persisted draft
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="add-line"]')!.click();
  });
  const textarea = host.querySelector<HTMLTextAreaElement>(".waka-bl-reflection-field")!;
  await act(async () => {
    setControlValue(textarea, "Temporary draft");
  });
  expect(readListReflectionDraft(scope, "insp-saved-1")?.text).toBe("Temporary draft");
  await act(async () => {
    host.querySelector<HTMLButtonElement>(".waka-bl-reflection-cancel")!.click();
  });
  expect(readListReflectionDraft(scope, "insp-saved-1")).toBeNull();

  // Reopen Add a line and submit
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="add-line"]')!.click();
  });
  const textarea2 = host.querySelector<HTMLTextAreaElement>(".waka-bl-reflection-field")!;
  await act(async () => {
    setControlValue(textarea2, "Matches what we talked about.");
  });
  await act(async () => {
    host.querySelector<HTMLButtonElement>(".waka-bl-reflection-submit")!.click();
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

it("ListReader shows One-by-one on 4+ items with calm end screen and hydrates saved state with zero N+1 requests", async () => {
  await act(async () => {
    root.render(<ListReader scope={scope} list={fourItemList} locale="en-US" onOpenSave={() => undefined} />);
  });
  await flush();

  // Hydrated item 3 renders WhoElse & reflection directly without firing extra readPlacement/getWhoElse requests
  expect(mocks.readPlacement).not.toHaveBeenCalled();
  expect(mocks.getWhoElse).not.toHaveBeenCalled();
  expect(host.textContent).toContain("지훈 Jihun");
  expect(host.textContent).toContain("Hydrated reflection from server");

  // Switch to One by one mode
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-mode="one"]')!.click();
  });
  expect(host.querySelectorAll("[data-list-item]").length).toBe(1);
  expect(host.textContent).toContain("Build something small");

  // Step through all 4 cards to the calm end screen
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="next-item"]')!.click();
    });
  }
  expect(host.querySelector("[data-one-end]")?.textContent).toContain("That’s all for now.");

  // Return to full list
  await act(async () => {
    host.querySelector<HTMLButtonElement>('[data-act="back-to-list"]')!.click();
  });
  expect(host.querySelectorAll("[data-list-item]").length).toBe(4);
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
  expect(host.querySelector("[data-waiting]")).not.toBeNull();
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
  expect(host.querySelector("[data-counts]")?.textContent).toContain("Under 5");
  expect(host.querySelector("[data-counts]")?.textContent).toContain("6");
  expect(host.querySelector("[data-item-savers]")?.textContent).toContain("Under 5");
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
