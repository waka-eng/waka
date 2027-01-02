/**
 * WHAT THIS MOCKS, AND WHY (gate G6): Mocks `lib/api/lists` (`setAdminJoinLink`)
 * and `lib/api/cohorts` (`readMeetingTotals`, `suggestMeetings`) with controlled
 * deferred promises so synchronous double-click locking and `aria-busy` state
 * on `JoinLink` and `ConsoleMeetings` can be asserted without a live backend.
 */
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const { mockSetAdminJoinLink, mockReadMeetingTotals, mockSuggestMeetings } = vi.hoisted(() => ({
  mockSetAdminJoinLink: vi.fn(),
  mockReadMeetingTotals: vi.fn(),
  mockSuggestMeetings: vi.fn(),
}));

vi.mock("../src/lib/api/lists", () => ({
  setAdminJoinLink: mockSetAdminJoinLink,
}));
vi.mock("../src/lib/api/cohorts", () => ({
  readMeetingTotals: mockReadMeetingTotals,
  suggestMeetings: mockSuggestMeetings,
}));

import { ConsoleMeetings } from "../src/components/console/ConsoleMeetings";
import { JoinLink } from "../src/components/console/JoinLink";

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("console synchronous double-submit guards", () => {
  it("JoinLink guards duplicate close-link clicks and sets aria-busy", async () => {
    let resolveLink!: (open: boolean) => void;
    mockSetAdminJoinLink.mockImplementation(
      () => new Promise<boolean>((resolve) => { resolveLink = resolve; }),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <JoinLink cohortId="g-1" joinCode="ABC123" joinOpen closes locale="en-US" />,
      );
    });

    const btn = container.querySelector('[data-act="close-link"]') as HTMLButtonElement;
    await act(async () => {
      btn.click();
      btn.click();
    });

    expect(mockSetAdminJoinLink).toHaveBeenCalledTimes(1);
    expect(btn.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolveLink(false);
    });
    await flush();
    await act(async () => root.unmount());
  });

  it("ConsoleMeetings guards duplicate confirm-suggest clicks and keeps aria-busy visible", async () => {
    let resolveSuggest!: () => void;
    mockReadMeetingTotals.mockResolvedValue({ suggested: 0, answered: 0, mutual: 0, people: 4 });
    mockSuggestMeetings.mockImplementation(
      () => new Promise((resolve) => {
        resolveSuggest = () => resolve({ suggested: 2, totals: { suggested: 2, answered: 0, mutual: 0, people: 4 } });
      }),
    );

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <ConsoleMeetings cohortId="g-1" programName="Alpha" locale="en-US" onBack={() => undefined} />
        </MemoryRouter>,
      );
    });
    await flush();

    await act(async () => {
      (container.querySelector('[data-act="suggest-meetings"]') as HTMLButtonElement).click();
    });

    const confirmBtn = container.querySelector('[data-act="confirm-suggest-meetings"]') as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
      confirmBtn.click();
    });

    expect(mockSuggestMeetings).toHaveBeenCalledTimes(1);
    expect(confirmBtn.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      resolveSuggest();
    });
    await flush();
    await act(async () => root.unmount());
  });
});
