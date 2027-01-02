/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing — no module is mocked. Supplies
 * an in-memory `BroadcastAuthorApi` prop and stubs `navigator.clipboard.writeText`
 * so `BroadcastComposer`'s synchronous double-submit lock and unmount copy-timer
 * cleanup are verified deterministically without a backend or clipboard prompt.
 */
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BroadcastComposer } from "../src/components/BroadcastComposer";
import type { ApiAuthoredBroadcastList, BroadcastAuthorApi } from "../src/lib/api/lists";

function sampleList(status: "draft" | "published" = "published"): ApiAuthoredBroadcastList {
  return {
    id: "list-1",
    audience: "cohort",
    groupId: "group-1",
    groupMomentId: null,
    momentTitle: null,
    title: "Evening notes",
    intro: null,
    status,
    revision: 1,
    publishedAt: status === "published" ? "2027-01-01T00:00:00.000Z" : null,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    counts: { openers: 0, savers: 0 },
    items: [
      {
        id: "item-1",
        position: 0,
        kind: "text",
        body: "Keep one clear thought.",
        secondaryText: null,
        attribution: null,
        url: null,
        savers: 0,
      },
    ],
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("BroadcastComposer safety and leak cleanup", () => {
  it("clears the copy-link timeout cleanly when unmounted before it fires", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const clearSpy = vi.spyOn(window, "clearTimeout");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    const api: BroadcastAuthorApi = {
      list: vi.fn().mockResolvedValue([sampleList("published")]),
      create: vi.fn(),
      update: vi.fn(),
      publish: vi.fn(),
      archive: vi.fn(),
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <BroadcastComposer locale="en-US" api={api} targetLabel="Alpha" />
        </MemoryRouter>,
      );
    });

    const copyBtn = container.querySelector('[data-act="copy-list-link"]') as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    expect(container.querySelector("[data-broadcast-copied]")).not.toBeNull();

    const clearsBeforeUnmount = clearSpy.mock.calls.length;
    await act(async () => {
      root.unmount();
    });
    expect(clearSpy.mock.calls.length).toBeGreaterThan(clearsBeforeUnmount);
  });

  it("locks duplicate synchronous clicks on publish confirm and marks aria-busy", async () => {
    let resolvePublish!: () => void;
    const api: BroadcastAuthorApi = {
      list: vi.fn().mockResolvedValue([sampleList("draft")]),
      create: vi.fn(),
      update: vi.fn(),
      publish: vi.fn(() => new Promise<ApiAuthoredBroadcastList>((resolve) => {
        resolvePublish = () => resolve(sampleList("published"));
      })),
      archive: vi.fn(),
    };

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <BroadcastComposer locale="en-US" api={api} targetLabel="Alpha" />
        </MemoryRouter>,
      );
    });

    await act(async () => {
      (container.querySelector('[data-act="publish-list"]') as HTMLButtonElement).click();
    });

    const confirmBtn = container.querySelector('[data-act="confirm-publish"]') as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
      confirmBtn.click();
    });

    expect(api.publish).toHaveBeenCalledTimes(1);
    expect(confirmBtn.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolvePublish();
    });
    await act(async () => root.unmount());
  });
});
