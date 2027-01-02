// @vitest-environment jsdom
/**
 * SETTINGS IS A PAGE IN THE BAR'S COLUMN, AND EVERY PAGE UNDER IT IS THE ONE
 * LIST (desktop audit, 2026-12-27, findings SET-01 to SET-05, SET-07, SET-08).
 *
 * The walk's P0: "Settings is a 414px box in the top-right corner while its
 * Back sits 780px away at the bottom-left, on every settings page." And under
 * it "five layouts under one menu, and three button looks that exist nowhere
 * else": an outlined pill, a grey filled pill, a boxed Try again, 12px grey
 * words, a timestamp to the minute on every device, the browser's own
 * validation bubble.
 *
 * Geometry is measured in a browser (the walk's pictures); what is held here
 * is what makes the geometry true and what a person presses.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, answers
 * the sessions, passkeys and password routes from a table in this file, so
 * the real panel, its real clients and the real message catalogues run with
 * no server. `lib/api/introductions` is replaced to answer "not offered",
 * so the overview's read of the switch never reaches `fetch` and the row it
 * would add stays out of the lists counted here. Nothing else is replaced.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConnectPanel, SettingsPanel, deviceUsed, type SettingsPanelProps } from "../src/components/SettingsPanel";

vi.mock("../src/lib/api/introductions", () => ({
  fetchIntroductions: vi.fn(async () => ({ available: false, consent: { enabled: false, answered: false }, offerConsent: false, introduction: null })),
  setIntroductionConsent: vi.fn(async () => undefined),
}));

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const read = (path: string) => readFileSync(resolve(SRC, path), "utf8");
const claims = read("styles/claims.css");
/** The declarations of the rule whose selector is exactly this. */
function rule(selector: string): string {
  const at = claims.indexOf(`\n${selector} {`);
  if (at < 0) throw new Error(`no rule for ${selector}`);
  return claims.slice(at, claims.indexOf("}", at));
}

describe("the page (SET-01)", () => {
  it("covers the window on the night's own ground, so home is not read under it", () => {
    const page = rule(".waka-account");
    expect(page).toMatch(/position:\s*fixed/);
    expect(page).toMatch(/inset:\s*0/);
    expect(page).toMatch(/background:\s*var\(--bg\)/);
    expect(page, "the card's measure is back").not.toMatch(/26rem|max-width|max-height|border-radius/);
  });
  it("stands in the bar's column on the bar's centre line, placed from the window", () => {
    const column = rule(".waka-account > *");
    expect(column).toMatch(/width:\s*var\(--bar-width\)/);
    expect(column).toMatch(/margin-inline-start:\s*calc\(\(100vw - var\(--bar-width\)\) \/ 2\)/);
    /* the way out is the same component on the same line as every page's */
    expect(rule(".waka-bar-line")).toMatch(/width:\s*min\(var\(--bar-width\), 100%\)/);
    /* 2026-12-28: one frame draws it for every page (`SettingsFrame`); the panel had two of its own. */
    expect(read("components/SettingsFrame.tsx").match(/<SurfaceHeader /g)?.length).toBe(1);
    expect(read("components/SettingsPanel.tsx")).not.toContain("<SurfaceHeader");
  });
  it("says its title as the first line at the column's left edge, as the saves say a month", () => {
    const title = rule(".waka-account .waka-surface-title:is(.waka-surface-title, #waka-surface-head)");
    expect(title).toMatch(/text-align:\s*start/);
    expect(title).toMatch(/color:\s*var\(--ink\)/);
    const size = /font-size:\s*([^;]+);/.exec(title)![1];
    expect(rule(".waka-days-month-name"), "the two titles are two sizes").toContain(`font-size: ${size};`);
  });
  it("has no press-away scrim a page would cover, no card variants, and its foot can stand on a ground", () => {
    const menu = read("components/Menu.tsx");
    expect(menu).not.toMatch(/className="waka-menu-scrim"/);
    expect(claims).not.toMatch(/\n\.waka-menu-scrim \{/);
    expect(menu).not.toMatch(/waka-account--/);
    expect(claims).not.toMatch(/\.waka-account--/);
    expect(menu.match(/className="waka-account" data-held-scroller=""/g)?.length, "a page whose rows run under the way back").toBe(2);
    /* 3 until 2026-12-28: Developer was a second card of the corner's, and is a page of Settings' own frame now. */
  });
});

describe("one list, the five looks (SET-02)", () => {
  it("no page draws an outlined pill, a grey pill, a boxed retry or the old device rows", () => {
    const gone = /waka-settings-erase|waka-connect-button|waka-session-(?!command)|waka-settings-quiet|waka-settings-introductions/;
    for (const file of ["SettingsPanel.tsx", "ConnectTools.tsx", "McpCopyBlock.tsx", "HowItWorksPanel.tsx", "Menu.tsx"]) {
      expect(read(`components/${file}`), file).not.toMatch(gone);
    }
    const rules = claims.split("\n").filter((line) => /^[.:@a-z]/.test(line) && gone.test(line));
    expect(rules).toEqual([]);
  });
  it("in a tool's row and a copy block every act is the word in full ink", () => {
    for (const file of ["ConnectTools.tsx", "McpCopyBlock.tsx"]) {
      const buttons = read(`components/${file}`).match(/<button type="button" className="[^"]*"/g) ?? [];
      expect(buttons.length, file).toBeGreaterThan(0);
      for (const button of buttons) expect(button, file).toMatch(/waka-over-clear|waka-connect-tool-head/);
    }
    expect(rule(".waka-account .waka-over-clear")).toMatch(/background:\s*none[\s\S]*color:\s*var\(--ink\)/);
  });
  it("at most three type sizes are named for the settings pages' own words", () => {
    const family = [...claims.matchAll(/(?:^|\n)(\.waka-(?:account|settings|connect|about)[^{}]*)\{([^}]*)\}/g)].filter((hit) => /font-size/.test(hit[2]!));
    expect(family.length).toBeGreaterThan(10);
    /* the title's one size, the row's (`--t-body`; a field's `--t-input` is the same step, floored for iOS), and the small step */
    const sizes = new Set(family.flatMap((hit) => [.../font-size:\s*([^;]+);/g[Symbol.matchAll](hit[2]!)].map((size) => size[1]!.trim())));
    expect([...sizes].sort()).toEqual(["clamp(1.125rem, 1.5vw, 1.25rem)", "var(--t-body)", "var(--t-input)", "var(--t-ui)"]);
  });
});

/* ── the panel itself ── */
let host: HTMLDivElement;
let root: Root;
let calls: Array<{ path: string; method: string }>;
let fail: string | null;
const NOW = new Date("2026-12-27T12:00:00").getTime();
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const base: SettingsPanelProps = {
  locale: "en-US", email: "someone@example.test", name: "Someone", onName: () => undefined, onLocale: () => undefined,
  nameBusy: false, localeBusy: false, failed: false, onSignOut: () => undefined, onDeleteAccount: async () => undefined, onClose: () => undefined,
};
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  calls = []; fail = null;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input), method = init?.method ?? "GET";
    calls.push({ path, method });
    if (fail && path.includes(fail)) return Response.json({ error: "no" }, { status: 500 });
    if (path.endsWith("/sessions")) return Response.json({ sessions: [
      ["here", "This laptop", true, 0], ["phone", "Phone", false, 0], ["tablet", null, false, 3], ["old", "Old desktop", false, 40],
    ].map(([id, deviceLabel, current, days]) => ({ id, deviceLabel, current, profile: { id: "p", name: "n", type: "human" }, createdAt: ago(300), lastSeenAt: ago(days as number), expiresAt: "2099-01-01T00:00:00Z" })) });
    if (path.endsWith("/profiles")) return Response.json({ profiles: [{ id: "p", accountId: "a", type: "human", name: "Someone" }] });
    if (path.endsWith("/keeper-keys")) return Response.json({ keys: [] });
    if (path.endsWith("/oauth/grants")) return Response.json({ grants: [] });
    if (path.includes("/mcp-reads")) return Response.json({ reads: [] });
    if (path.endsWith("/auth/passkeys")) return Response.json({ passkeys: [{ id: "k1", synced: true, createdAt: ago(1) }, { id: "k2", synced: false, createdAt: ago(1) }] });
    return Response.json({ ok: true });
  }));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove(); vi.unstubAllGlobals(); vi.useRealTimers();
});
async function openTo(locale: "en-US" | "ko-KR", ...targets: string[]): Promise<void> {
  await act(async () => root.render(<SettingsPanel {...base} locale={locale} />));
  for (const target of targets) await act(async () => host.querySelector<HTMLButtonElement>(`button[data-settings-target="${target}"]`)!.click());
  await act(async () => { await Promise.resolve(); });
}

describe("the password page (SET-03)", () => {
  it("never hands an empty press to the browser: no native validation, and the act is dim until both fields hold something", async () => {
    await openTo("ko-KR", "account", "password");
    const form = host.querySelector("form")!;
    expect(form.noValidate).toBe(true);
    expect(form.querySelectorAll("[required], [minlength]").length).toBe(0);
    const submit = form.querySelector<HTMLButtonElement>("button[type='submit']")!;
    expect(submit.parentElement!.lastElementChild, "the act is not the group's last row").toBe(submit);
    expect(submit.className).toBe("waka-settings-row");
    expect(submit.disabled).toBe(true);
    await act(async () => form.requestSubmit());
    expect(calls.some((call) => call.path.includes("password")), "an empty form was sent").toBe(false);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    const type = async (field: HTMLInputElement, value: string) => act(async () => { set.call(field, value); field.dispatchEvent(new Event("input", { bubbles: true })); });
    const [current, next] = [...form.querySelectorAll<HTMLInputElement>("input[type='password']")];
    await type(current!, "one");
    expect(submit.disabled, "ready with one field").toBe(true);
    await type(next!, "two");
    expect(submit.disabled).toBe(false);
  });
  it("says what the server refused in the page's one trouble line, in the reader's language", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("password")
      ? Response.json({ error: "no", code: "incorrect_current_password" }, { status: 400 }) : Response.json({ passkeys: [] }));
    await openTo("ko-KR", "account", "password");
    const form = host.querySelector("form")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { for (const field of form.querySelectorAll<HTMLInputElement>("input")) { set.call(field, "something"); field.dispatchEvent(new Event("input", { bubbles: true })); } });
    await act(async () => form.requestSubmit());
    const alerts = [...host.querySelectorAll('[role="alert"]')];
    expect(alerts.map((node) => [node.className, node.textContent])).toEqual([["waka-account-failed", "현재 비밀번호가 맞지 않아요."]]);
  });
});

/* 2026-12-28 (founder: "it's not consistent"): a device is one line with its
   state at its end, and the row itself asks. It was two lines with a word
   that acted at the end, and the word was "Disconnect" where the question it
   asked said "Sign out". */
describe("signed-in devices (SET-04)", () => {
  it("a device's last use is one of three states, by calendar day", () => {
    const at = (iso: string) => new Date(iso).getTime();
    expect(deviceUsed(at("2026-12-27T00:05:00"), at("2026-12-27T23:50:00"))).toBe("profileConnectionUsedToday");
    expect(deviceUsed(at("2026-12-26T23:59:00"), at("2026-12-27T00:01:00"))).toBe("profileConnectionUsedThisWeek");
    expect(deviceUsed(at("2026-12-21T09:00:00"), at("2026-12-27T09:00:00"))).toBe("profileConnectionUsedThisWeek");
    expect(deviceUsed(at("2026-12-20T09:00:00"), at("2026-12-27T09:00:00"))).toBe("profileConnectionUsedAWhileAgo");
    expect(deviceUsed(at("2027-01-01T09:00:00"), at("2026-12-27T09:00:00")), "a clock ahead of ours").toBe("profileConnectionUsedToday");
  });
  it.each([
    ["en-US", ["PhoneUsed today", "Another deviceUsed this week", "Old desktopNot used in a while"], "Sign out everywhere else"],
    ["ko-KR", ["Phone오늘 썼어요", "다른 기기이번 주에 썼어요", "Old desktop한동안 안 썼어요"], "다른 기기에서 모두 로그아웃"],
  ] as const)("in %s the rows are one group, say states and no numeral, and the page's act is the last row", async (locale, rows, last) => {
    await openTo(locale, "account", "sessions");
    expect(host.querySelectorAll(".waka-settings-block > .waka-settings-list").length).toBe(1);
    const list = host.querySelector(".waka-settings-list")!;
    expect([...list.querySelectorAll("[data-session]")].map((row) => row.textContent)).toEqual(rows);
    expect(list.textContent, "a numeral is printed").not.toMatch(/\d/);
    expect(list.lastElementChild!.textContent).toBe(last);
    expect(list.lastElementChild!.className).toBe("waka-settings-row");
    expect([...host.querySelectorAll("button")].some((b) => /Refresh|새로고침/.test(b.textContent ?? ""))).toBe(false);
  });
  it("asks in the row's own place, Cancel beside the act, and Cancel puts the row back", async () => {
    await openTo("en-US", "account", "sessions");
    await act(async () => host.querySelector<HTMLButtonElement>('[data-session-id="phone"]')!.click());
    const pair = [...host.querySelectorAll<HTMLButtonElement>(".waka-settings-confirm .waka-settings-pair > button")];
    expect(pair.map((b) => b.textContent)).toEqual(["Cancel", "Sign out"]);
    expect(host.querySelectorAll("[data-session]").length).toBe(2);
    await act(async () => pair[0]!.click());
    expect(host.querySelectorAll("[data-session]").length).toBe(3);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });
});

describe("passkeys (SET-05)", () => {
  it.each([["en-US", ["Passkey in your keychain", "Passkey on one device"], ["Cancel", "Remove"]], ["ko-KR", ["키체인에 있는 패스키", "한 기기에만 있는 패스키"], ["취소", "삭제"]]] as const)(
    /* 2026-12-28: it asks first. Remove stood at the row's end and took a way
       into the account on one press, with no question. */
    "in %s each is one row of Account's list, and pressing it asks before anything is removed", async (locale, rows, acts) => {
      await openTo(locale, "account");
      /* Delete account stands apart, in the second. */
      expect(host.querySelectorAll(".waka-settings-list").length).toBe(2);
      const keys = [...host.querySelectorAll<HTMLElement>(".waka-settings-list > [data-passkey]")];
      expect(keys.map((row) => row.textContent)).toEqual(rows);
      for (const row of keys) expect([row.tagName, row.className]).toEqual(["BUTTON", "waka-settings-row"]);
      await act(async () => keys[0]!.click());
      expect(calls.some((call) => call.method === "DELETE"), "removed on one press").toBe(false);
      const pair = [...host.querySelectorAll<HTMLButtonElement>(".waka-settings-confirm .waka-settings-pair > button")];
      expect(pair.map((b) => b.textContent)).toEqual(acts);
      await act(async () => pair[1]!.click());
      expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual(["/api/auth/passkeys/k1"]);
      expect(host.querySelectorAll("[data-passkey]").length).toBe(1);
    });
});

describe("trouble (SET-02)", () => {
  it("Developer that cannot load says so in one line, Try again a word inside it", async () => {
    fail = "/profiles";
    await act(async () => root.render(<ConnectPanel locale="en-US" onClose={() => undefined} />));
    await act(async () => { await Promise.resolve(); });
    const alert = host.querySelector('[role="alert"]')!;
    expect(alert.tagName).toBe("P");
    expect(alert.querySelector("button")?.className).toBe("waka-over-clear");
    expect(host.querySelectorAll("button:not(.waka-surface-back):not(.waka-connect-tool-head)").length, "a second button under the line").toBe(1);
    fail = null;
    await act(async () => alert.querySelector("button")!.click());
    await act(async () => { await Promise.resolve(); });
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("leaving (SET-07)", () => {
  it("Sign out goes to the sign-in door, and the session ends as home leaves the screen", () => {
    const home = read("pages/Home.tsx");
    /* REPLACES the same line without `leaving.leave`: something taken back that others still see is said first (2026-12-29) */
    expect(home).toMatch(/onSignOut=\{auth \? \(\) => leaving\.leave\(\(\) => \{ signOutAsHomeLeaves\.current = true; navigate\("\/login", \{ replace: true \}\); \}\) : undefined\}/);
    expect(home).toMatch(/useEffect\(\(\) => \(\) => \{ if \(signOutAsHomeLeaves\.current\) void authAtLeave\.current\?\.logout\(\)\.catch\(\(\) => backStillIn\.current\(\)\); \}, \[\]\);/);
    /* one that fails brings them back to home, whose bar says so (2026-12-30) */
    expect(home).toMatch(/backStillIn\.current = \(\) => navigate\('\/', \{ replace: true \}\);/);
  });
});
