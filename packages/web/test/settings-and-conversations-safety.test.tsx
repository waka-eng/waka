/**
 * WHAT THIS MOCKS, AND WHY (gate G6): Mocks `lib/api/conversations`,
 * `lib/api/sessions`, `lib/api/profiles`, `lib/api/introductions`,
 * `lib/api/auth`, and `lib/api/first-visit` so `ConversationsOverlay`'s
 * synchronous delete lock and `sr-only` search count announcement, plus
 * `SettingsPanel`'s synchronous passkey-remove/session-disconnect locks, can
 * be exercised with controlled deferred promises without a backend.
 */
// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  mockListConversations,
  mockDeleteConversation,
  mockFetchSessions,
  mockRevokeSession,
} = vi.hoisted(() => ({
  mockListConversations: vi.fn(),
  mockDeleteConversation: vi.fn(),
  mockFetchSessions: vi.fn(),
  mockRevokeSession: vi.fn(),
}));

vi.mock("../src/lib/api/conversations", () => ({
  listConversations: mockListConversations,
  deleteConversation: mockDeleteConversation,
}));
vi.mock("../src/lib/api/sessions", () => ({
  fetchSessions: mockFetchSessions,
  revokeSession: mockRevokeSession,
  fetchMcpReads: vi.fn().mockResolvedValue([]),
}));
vi.mock("../src/lib/api/profiles", () => ({
  fetchProfiles: vi.fn().mockResolvedValue([]),
}));
vi.mock("../src/lib/api/introductions", () => ({
  fetchIntroductions: vi.fn().mockResolvedValue({ available: false, consent: { enabled: false, answered: false }, offerConsent: false, introduction: null }),
  setIntroductionConsent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../src/lib/api/auth", () => ({
  changePassword: vi.fn(),
  fetchCurrentViewer: vi.fn().mockResolvedValue({ account: { id: "a1", email: "a@b.test", hasPassword: false }, profile: { id: "p1", name: "Tester", type: "human", preferredLocale: "en-US" } }),
}));
vi.mock("../src/lib/api/first-visit", () => ({
  listPasskeys: vi.fn().mockResolvedValue([]),
  removePasskey: vi.fn(),
}));

import { ConversationsOverlay } from "../src/components/ConversationsOverlay";
import { SettingsPanel } from "../src/components/SettingsPanel";

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("ConversationsOverlay safety and live search announcement", () => {
  it("guards synchronous duplicate delete clicks and announces search hit counts", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let resolveDelete!: () => void;
    mockListConversations.mockResolvedValue({
      conversations: [
        { id: "c-1", title: "Morning note", preview: "First talk", updatedAt: "2027-01-01T10:00:00.000Z" },
      ],
      more: false,
    });
    mockDeleteConversation.mockImplementation(() => new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ConversationsOverlay
          profileId="p-1"
          locale="en-US"
          onOpen={() => undefined}
          onBack={() => undefined}
        />,
      );
    });
    await flush();

    // Open search and type a query -> wait 200ms debounce -> verify sr-only live count
    await act(async () => {
      (container.querySelector(".waka-days-find-open") as HTMLButtonElement).click();
    });
    const input = container.querySelector(".waka-over-search") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Morning");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(250);
    });
    await flush();
    expect(container.querySelector("[data-chat-search-count]")?.textContent).toBe("1 matching conversation");

    // Open row menu, trigger Delete twice synchronously -> only 1 API call
    await act(async () => {
      (container.querySelector(".waka-row-more") as HTMLButtonElement).click();
    });
    const menuDelete = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "Delete");
    expect(menuDelete).toBeDefined();
    await act(async () => {
      menuDelete!.click();
      menuDelete!.click();
    });
    expect(mockDeleteConversation).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveDelete();
    });
    await flush();
    await act(async () => root.unmount());
  });
});

describe("SettingsPanel session disconnect double-submit lock", () => {
  it("ignores synchronous duplicate confirm clicks when disconnecting a device", async () => {
    let resolveRevoke!: () => void;
    mockFetchSessions.mockResolvedValue([
      {
        id: "s-here",
        deviceLabel: "This Mac",
        profile: { id: "p-1", name: "Tester", type: "human" },
        current: true,
        createdAt: "2027-01-01T00:00:00.000Z",
        lastSeenAt: "2027-01-02T00:00:00.000Z",
        expiresAt: "2027-02-01T00:00:00.000Z",
      },
      {
        id: "s-other",
        deviceLabel: "Old Phone",
        profile: { id: "p-1", name: "Tester", type: "human" },
        current: false,
        createdAt: "2027-01-01T00:00:00.000Z",
        lastSeenAt: "2027-01-02T00:00:00.000Z",
        expiresAt: "2027-02-01T00:00:00.000Z",
      },
    ]);
    mockRevokeSession.mockImplementation(() => new Promise<void>((resolve) => { resolveRevoke = resolve; }));

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <SettingsPanel
          locale="en-US"
          email="a@b.test"
          name="Tester"
          onName={() => undefined}
          onLocale={() => undefined}
          nameBusy={false}
          localeBusy={false}
          failed={false}
          onSignOut={() => undefined}
          onDeleteAccount={async () => undefined}
          onClose={() => undefined}
        />,
      );
    });
    await flush();

    // Open Account -> Devices -> Old Phone -> confirm disconnect twice synchronously
    const clickByText = async (label: string) => {
      const btn = [...container.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(label));
      expect(btn, `Expected button containing "${label}"`).toBeDefined();
      await act(async () => { btn!.click(); });
      await flush();
    };
    await clickByText("Account");
    await clickByText("Signed-in devices");
    await act(async () => {
      (container.querySelector('[data-session-id="s-other"]') as HTMLButtonElement).click();
    });
    await flush();

    const confirmBtn = [...container.querySelectorAll<HTMLButtonElement>(".waka-settings-confirm button")]
      .find((b) => !b.classList.contains("waka-settings-cancel"));
    expect(confirmBtn).toBeDefined();
    await act(async () => {
      confirmBtn!.click();
      confirmBtn!.click();
    });
    expect(mockRevokeSession).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRevoke();
    });
    await flush();
    await act(async () => root.unmount());
  });
});
