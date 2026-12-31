// @vitest-environment jsdom
/**
 * Admin Push Notification Studio (`/admin/push`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/admin-push` (the network wire to
 * `/api/admin/push`) and `lib/api/admin-analytics` (the left rail's live system
 * pulse). All form state, presets, live lock-screen preview, confirmation step,
 * self-test flow, and history rendering are the real shipped components.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiAdminPushOverview } from "../src/lib/api/admin-push";

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  preview: vi.fn(),
  send: vi.fn(),
  selfTest: vi.fn(),
}));

vi.mock("../src/lib/api/admin-push", () => ({
  fetchAdminPushOverview: mocks.overview,
  previewAdminPushAudience: mocks.preview,
  sendAdminPush: mocks.send,
  sendAdminSelfTestPush: mocks.selfTest,
}));

vi.mock("../src/lib/api/admin-analytics", () => ({
  fetchAdminAnalyticsStatus: vi.fn().mockResolvedValue(null),
}));

import { AdminPush } from "../src/components/admin/AdminPush";
import { fetchAdminAnalyticsStatus } from "../src/lib/api/admin-analytics";
import { ApiError } from "../src/lib/api/http";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const GROUP_1 = "11111111-1111-4111-8111-111111111111";
const MOMENT_1 = "22222222-2222-4222-8222-222222222222";

const SAMPLE_OVERVIEW: ApiAdminPushOverview = {
  delivery: {
    ios: { configured: true, sandbox: false, bundleId: "im.waka.app" },
    android: { configured: false },
  },
  cohortsOn: true,
  totals: { totalDevices: 18, iosDevices: 12, androidDevices: 6, reachablePeople: 16 },
  myDevices: { total: 1, ios: 1, android: 0 },
  cohorts: [
    {
      id: GROUP_1,
      name: "SNUTI 2027",
      timezone: "America/Los_Angeles",
      people: 30,
      reachablePeople: 16,
      totalDevices: 18,
      iosDevices: 12,
      androidDevices: 6,
      talks: [
        {
          id: MOMENT_1,
          title: "Google Office Visit",
          speaker: "Jane Park",
          startsAt: "2027-01-12T18:00:00Z",
          endsAt: "2027-01-12T19:30:00Z",
        },
      ],
    },
  ],
  recent: [],
};

let host: HTMLDivElement;
let root: Root;

async function renderPush(locale: "en-US" | "ko-KR" = "en-US") {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/admin/push"]}>
        <AdminPush locale={locale} />
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.overview.mockResolvedValue(SAMPLE_OVERVIEW);
  mocks.preview.mockResolvedValue({
    targetedProfiles: 16,
    targetedDevices: 18,
    iosDevices: 12,
    androidDevices: 6,
    tooFew: false,
    notSentNow: 6,
    nobodyNow: false,
  });
  mocks.send.mockResolvedValue({
    duplicate: false,
    send: {
      id: "33333333-3333-4333-8333-333333333333",
      requestId: "44444444-4444-4444-8444-444444444444",
      audience: "cohorts",
      groupIds: [GROUP_1],
      cohortNames: ["SNUTI 2027"],
      groupMomentId: MOMENT_1,
      momentTitle: "Google Office Visit",
      title: "Google Office Visit starts soon",
      body: "Save any thought or question that catches your ear during the session.",
      deepLinkPath: `/together/c/${GROUP_1}/t/${MOMENT_1}`,
      targetedProfiles: 16,
      targetedDevices: 18,
      state: "sent",
      notSentNow: 6,
      createdAt: "2027-01-12T17:45:00Z",
    },
  });
  mocks.selfTest.mockResolvedValue({
    targetedDevices: 1,
    deliveredDevices: 1,
    failedDevices: 0,
    prunedDevices: 0,
  });

  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("AdminPush studio", () => {
  it("renders delivery readiness, pre-selects a single program, applies talk preset, confirms, and records send", async () => {
    await renderPush("en-US");

    expect(host.querySelector('[data-platform-status="ios"]')?.textContent).toContain("Apple APNs ready");
    expect(host.querySelector('[data-platform-status="android"]')?.textContent).toContain("Android FCM needs setup");
    expect(host.querySelector('[data-push-total-devices]')?.textContent).toContain("18 phones");

    // Link talk + apply "Talk starting soon" preset
    const talkSelect = host.querySelector<HTMLSelectElement>("#push-moment-select")!;
    await act(async () => {
      setValue(talkSelect, MOMENT_1);
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-push-preset="talk"]')!.click();
    });

    // Lock screen preview reflects live title, body, and talk deep link
    const previewCard = host.querySelector("[data-push-preview]")!;
    expect(previewCard.textContent).toContain("Google Office Visit starts soon");
    expect(previewCard.textContent).toContain(`/together/c/${GROUP_1}/t/${MOMENT_1}`);

    // Review opens inline confirmation; sendAdminPush is NOT called yet
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="review-send-push"]')!.click();
    });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(host.querySelector("[data-push-confirm]")).not.toBeNull();

    // Confirm dispatches push and prepends to recent history
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="confirm-send-push"]')!.click();
    });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0]![0]).toMatchObject({
      audience: "cohorts",
      groupIds: [GROUP_1],
      groupMomentId: MOMENT_1,
      deepLinkPath: `/together/c/${GROUP_1}/t/${MOMENT_1}`,
    });
    expect(mocks.send.mock.calls[0]![0], "nobody can turn the night off").not.toHaveProperty("respectQuietHours");
    expect(host.querySelector('input[type="checkbox"]:not([data-push-cohort] input)')).toBeNull();
    const sent = host.querySelector("[data-push-sent-banner]")!.textContent;
    expect(sent, "how many phones took it is the rest of who is let alone").not.toMatch(/\d+ of \d+/); expect(sent).toContain("Sent."); expect(sent).toContain("hour unknown: 6");
    expect(host.querySelector('[data-push-history-item="33333333-3333-4333-8333-333333333333"]')).not.toBeNull();
  });

  it("supports safe self-test notification without triggering cohort send", async () => {
    await renderPush("en-US");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-act="self-test-push"]')!.click();
    });
    expect(mocks.selfTest).toHaveBeenCalledTimes(1);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(host.querySelector("[data-push-test-ok]")?.textContent).toContain("1 of 1");
  });

  it("shows setup banner when neither APNs nor FCM credentials are configured", async () => {
    mocks.overview.mockResolvedValueOnce({
      ...SAMPLE_OVERVIEW,
      delivery: {
        ios: { configured: false, sandbox: false, bundleId: "im.waka.app" },
        android: { configured: false },
      },
    });
    await renderPush("ko-KR");
    expect(host.querySelector("[data-push-setup-banner]")).not.toBeNull();
  });

  it("closes cleanly on 403 / 404", async () => {
    mocks.overview.mockRejectedValueOnce(new ApiError({ status: 403, message: "Forbidden" }));
    await renderPush("en-US");
    expect(host.textContent).toContain("Only admins can open this.");
  });

  const write = async () => { await act(async () => { host.querySelector<HTMLButtonElement>('[data-push-preset="reflect"]')!.click(); }); };
  const press = async (act_: string) => { await act(async () => { host.querySelector<HTMLButtonElement>(`[data-act="${act_}"]`)!.click(); }); };

  it("says that a small number is held back, and never which", async () => {
    const { send } = await mocks.send();
    mocks.preview.mockResolvedValue({ tooFew: false, targetedProfiles: 16, targetedDevices: 18, iosDevices: null, androidDevices: null, notSentNow: null, nobodyNow: false });
    mocks.overview.mockResolvedValue({ ...SAMPLE_OVERVIEW, totals: { totalDevices: 18, iosDevices: null, androidDevices: null, reachablePeople: 16 }, recent: [{ ...send, notSentNow: null }] });
    await renderPush("ko-KR");
    expect(host.querySelector("[data-push-reach-line]")?.textContent).toContain("밤이거나 시간을 모르는 사람: 비공개");
    expect(host.querySelector("[data-push-history-item]")?.textContent).toContain("비공개");
    expect(host.querySelector("[data-push-history-item]")?.textContent).toContain("알림을 보냈어요");
    expect(host.textContent, "a word where a number was to stand").not.toMatch(/null|NaN|비공개[대명]/);
  });

  it("gives no number where a small program is among those chosen, and still sends", async () => {
    mocks.preview.mockResolvedValue({ tooFew: false, targetedProfiles: null, targetedDevices: null, iosDevices: null, androidDevices: null, notSentNow: null, nobodyNow: false });
    mocks.overview.mockResolvedValue({ ...SAMPLE_OVERVIEW, totals: { totalDevices: null, iosDevices: null, androidDevices: null, reachablePeople: null } });
    await renderPush("ko-KR"); await write(); await press("review-send-push");
    expect(host.querySelector("[data-push-reach-line]")?.textContent).toBe("대상: 고른 프로그램에서 알림을 켠 사람");
    expect(host.querySelector("[data-push-confirm]")?.textContent).toContain("지금 보낼까요?");
    expect(host.querySelector("[data-push-confirm]")?.textContent).not.toMatch(/\d/);
    expect(host.querySelector("[data-push-total-devices]"), "the whole, less the large one").toBeNull();
    expect(host.querySelector<HTMLButtonElement>('[data-act="confirm-send-push"]')!.disabled).toBe(false);
  });

  it("the box in the rail is never green and empty: nothing before it is known, and why when it is not", async () => {
    await renderPush("ko-KR");
    expect(host.querySelector('[data-admin-status="waiting"]')).not.toBeNull(); expect(host.querySelector('[data-admin-status="ok"]')).toBeNull();
    vi.mocked(fetchAdminAnalyticsStatus).mockRejectedValueOnce(new TypeError("no way through")); await act(async () => root.unmount()); root = createRoot(host);
    await renderPush("ko-KR");
    expect(host.querySelector('[data-admin-status="failed"]')?.textContent).toBe("상태를 불러오지 못했어요.");
  });

  it("does not offer to send to fewer than five", async () => {
    mocks.preview.mockResolvedValue({ tooFew: true, targetedProfiles: null, targetedDevices: null, iosDevices: null, androidDevices: null, notSentNow: null, nobodyNow: false });
    await renderPush("ko-KR"); await write();
    expect(host.querySelector("[data-push-reach-line]")?.textContent).toContain("다섯 명");
    expect(host.querySelector<HTMLButtonElement>('[data-act="review-send-push"]')!.disabled).toBe(true);
  });

  it("pressed again after no answer it is the same request, and other words are another", async () => {
    const { send } = await mocks.send(); mocks.send.mockClear();
    mocks.send.mockRejectedValueOnce(new TypeError("no way through")).mockRejectedValueOnce(new TypeError("no way through")).mockResolvedValue({ duplicate: true, send: { ...send, state: "unfinished", targetedDevices: null, notSentNow: null } });
    await renderPush("ko-KR"); await write();
    await press("review-send-push"); await press("confirm-send-push"); await press("confirm-send-push");
    await act(async () => { setValue(host.querySelector<HTMLInputElement>("#push-title-input")!, "다른 말"); });
    await press("review-send-push"); await press("confirm-send-push");
    const ids = mocks.send.mock.calls.map(([what]) => (what as { requestId: string }).requestId);
    expect(ids[1]).toBe(ids[0]); expect(ids[2]).not.toBe(ids[0]);
    expect(host.querySelector("[data-push-sent-banner]")?.textContent).toContain("알 수 없어요");
  });

  it("does not offer to send when it is night for everybody", async () => {
    mocks.preview.mockResolvedValue({ tooFew: false, targetedProfiles: 16, targetedDevices: 18, iosDevices: 12, androidDevices: 6, notSentNow: 16, nobodyNow: true });
    await renderPush("ko-KR"); await write();
    expect(host.querySelector("[data-push-reach-line]")?.textContent).toContain("아무에게도 가지 않아요");
    expect(host.querySelector<HTMLButtonElement>('[data-act="review-send-push"]')!.disabled).toBe(true);
  });

  it("says why in the reader's language, and that pressing again is safe", async () => {
    mocks.send.mockRejectedValueOnce(new ApiError({ status: 503, message: "Push delivery credentials are not configured for ios.", code: "platform_unconfigured" })).mockRejectedValueOnce(new ApiError({ status: 500, message: "Internal server error" }));
    await renderPush("ko-KR"); await write(); await press("review-send-push");
    for (const why of ["키가 연결되지 않았어요", "두 번 가지는 않아요"]) {
      await press("confirm-send-push");
      expect(host.querySelector("[data-push-error]")?.textContent).toContain(why);
    }
  });

  it("clears stale reach preview and disables send when reach preview fails", async () => {
    await renderPush("en-US");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-push-preset="list"]')!.click();
    });
    expect(host.querySelector<HTMLButtonElement>('[data-act="review-send-push"]')!.disabled).toBe(false);

    mocks.preview.mockRejectedValueOnce(new ApiError({ status: 500, message: "Boom" }));
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-audience-mode="all"]')!.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.querySelector("[data-push-reach-line]")?.textContent).not.toContain("16 phones");
    expect(host.querySelector<HTMLButtonElement>('[data-act="review-send-push"]')!.disabled).toBe(true);
  });
});
