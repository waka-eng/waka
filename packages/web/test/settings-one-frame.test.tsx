// @vitest-environment jsdom
/**
 * EVERY PAGE IN SETTINGS IS THE ONE FRAME, AND EVERY ROW LEADS SOMEWHERE
 * THAT CAN BE FINISHED (founder, 2026-12-28: "Some of these are dead ends,
 * such as like bring from a different app. Also, like after I click on the
 * first section, like my name and email, the next page, it's not consistent.
 * Like this one changes size, so it feels weird").
 *
 * The pages are found by pressing, not listed, so a page added tomorrow is
 * walked too. The heights themselves are measured in a browser (six-laws,
 * Law 5).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, answers
 * every read Settings makes from a table in this file, so the real pages run
 * with no server. `matchMedia` says whether the pointer is a finger, which
 * jsdom has no answer for and the Developer page asks.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SettingsPanel, type SettingsPanelProps } from "../src/components/SettingsPanel";

let host: HTMLDivElement;
let root: Root;
let touch: boolean;
let hasPassword: boolean;
let deleted: unknown[];
/** Trash by page, by the place it is asked from. */
let later: Record<string, unknown>;
let calls: Array<{ path: string; method: string }>;
const SAVE = { id: "gone", text: "A line let go of", kind: "note", hadPhoto: false, attachmentCount: 0, keptAt: "2026-12-01T00:00:00Z", deletedAt: "2026-12-20T00:00:00Z", goneAt: "2027-01-19T00:00:00Z" };
const closed = vi.fn(), saveOne = vi.fn(), changed = vi.fn();
const base: SettingsPanelProps = {
  locale: "ko-KR", email: "someone@example.test", name: "Someone", onName: () => undefined, onLocale: () => undefined,
  nameBusy: false, localeBusy: false, failed: false, onSignOut: () => undefined, onDeleteAccount: async () => undefined, onClose: closed,
  activeProfileId: "p", onArchiveChanged: changed, onSaveOne: saveOne,
  bringIn: { state: "idle", trouble: [], onPhotos: () => undefined, onFiles: () => undefined, onSingle: async () => undefined, onSaves: () => undefined },
};
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  touch = true; hasPassword = true; deleted = [SAVE]; later = {}; calls = [];
  closed.mockClear(); saveOne.mockClear(); changed.mockClear();
  localStorage.setItem("waka.ui.locale", "ko-KR");
  host = document.createElement("div"); host.className = "waka-account"; document.body.append(host); root = createRoot(host);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: touch && query.includes("coarse"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input), method = init?.method ?? "GET";
    calls.push({ path, method });
    if (path.endsWith("/auth/me")) return Response.json({ account: { id: "a", email: "someone@example.test", isAdmin: false, hasPassword }, profile: { id: "p", accountId: "a", type: "human", name: "Someone" } });
    if (path.endsWith("/auth/passkeys")) return Response.json({ passkeys: [{ id: "k1", synced: true, createdAt: "2026-12-01T00:00:00Z" }] });
    if (path.includes("/introductions")) return Response.json({ available: true, consent: { enabled: false, answered: true }, offerConsent: false, introduction: null });
    if (path.includes("/inspirations/deleted") && method === "GET") {
      const page = later[new URL(path, "https://x.test").searchParams.get("cursor") ?? ""];
      if (page === "down") return Response.json({ error: "down" }, { status: 503 });
      return Response.json(page ?? { deleted });
    }
    if (path.endsWith("/sessions")) return Response.json({ sessions: [["here", true], ["other", false]].map(([id, current]) => ({ id, deviceLabel: id, current, profile: { id: "p", name: "n", type: "human" }, createdAt: "2026-12-01T00:00:00Z", lastSeenAt: "2026-12-01T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z" })) });
    if (path.endsWith("/profiles")) return Response.json({ profiles: [{ id: "p", accountId: "a", type: "human", name: "Someone" }] });
    if (path.endsWith("/keeper-keys")) return Response.json({ keys: [] });
    if (path.endsWith("/oauth/grants")) return Response.json({ grants: [] });
    if (path.includes("/mcp-reads")) return Response.json({ reads: [] });
    return Response.json({ inspiration: { id: "gone" }, ok: true });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); localStorage.clear(); });

const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(done => setTimeout(done, 0)); }); };
const press = async (selector: string) => { await act(async () => host.querySelector<HTMLButtonElement>(selector)!.click()); await settle(); };
const doors = () => [...host.querySelectorAll<HTMLElement>("button[data-settings-target]")].map(node => node.dataset.settingsTarget!);
/** The legal text is its own chunk. */
const legal = async () => {
  await vi.waitFor(async () => { await settle(); if (!host.querySelector(".waka-legal-inline")) throw new Error("the text has not loaded"); }, { timeout: 20_000 });
  return host.querySelector(".waka-legal-inline")!;
};
async function start(props: Partial<SettingsPanelProps> = {}) {
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<SettingsPanel {...base} {...props} />)); await settle();
}
/** Visits every page Settings can reach, from the first one down. */
async function walk(visit: (path: string[]) => void, props: Partial<SettingsPanelProps> = {}) {
  const queue: string[][] = [[]], seen = new Set<string>();
  while (queue.length) {
    const path = queue.shift()!;
    await start(props);
    for (const door of path) await press(`button[data-settings-target="${door}"]`);
    if (path.at(-1) === "terms" || path.at(-1) === "privacy") await legal();
    for (const door of doors()) if (!seen.has(door)) { seen.add(door); queue.push([...path, door]); }
    visit(path);
  }
  return seen;
}

it.each(["ko-KR", "en-US"] as const)("every page is the one frame, in %s", async (locale) => {
  const seen = await walk((path) => {
    const at = path.join(" / ") || "the first page";
    const frames = host.querySelectorAll("[data-settings-frame]");
    expect(frames.length, `${at} is not in the one frame`).toBe(1);
    expect([...frames[0]!.children].map(node => node.className), `${at} has other parts`)
      .toEqual(["waka-surface-head", "waka-settings-line", "waka-settings-content"]);
    expect(host.querySelectorAll("h2.waka-surface-title").length, `${at} has not one title`).toBe(1);
    expect(host.querySelector("h2")!.textContent!.trim(), `${at} has no title`).not.toBe("");
    expect(host.querySelectorAll(".waka-surface-foot .waka-bar-line > .waka-surface-back:only-child").length, `${at} has not one way back`).toBe(1);
    const first = host.querySelector(".waka-settings-content")!.firstElementChild!;
    expect(first.querySelector(".waka-settings-list, .waka-connect-tools"), `${at} begins with something that is not the card`).not.toBeNull();
  }, { locale });
  expect([...seen].sort()).toEqual(["account", "bring", "danger", "data", "developer", "info", "intro", "password", "privacy", "sessions", "terms", "trash"]);
}, 60_000);

it("the frame's lines are fixed heights, so the first card begins at one place, and every row is one height", () => {
  const claims = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8");
  const rule = (selector: string) => { const at = claims.indexOf(`\n${selector} {`); expect(at, selector).toBeGreaterThan(-1); return claims.slice(at, claims.indexOf("}", at)); };
  /* 2026-12-29: 2.75rem is 44 and 1.25rem is 20 at the browser's own text size; larger text gets taller lines, and a long address a second one */
  expect(rule(".waka-account .waka-settings-frame > .waka-surface-head:is(.waka-surface-head, #waka-surface-head)")).toMatch(/[^-]height: max\(var\(--sp-44\), 2\.75rem\); min-height: 0;/);
  expect(rule(".waka-settings-line")).toMatch(/\smin-height: 1\.25rem/);
  for (const row of [".waka-settings-row", ".waka-connect-tool-head", ".waka-account .waka-settings-block .waka-settings-list > .waka-settings-field"]) expect(rule(row), row).toMatch(/min-height: var\(--sp-48\)/);
});

it.each([["a phone", true], ["a computer", false]] as const)("every row leads somewhere with an act on it, on %s", async (_where, finger) => {
  touch = finger;
  await walk((path) => {
    if (!path.length) return;
    const at = path.join(" / ");
    if (at === "terms" || at === "privacy") {
      /* These are to be read, whole, and their way to the governing text is an act in place. */
      expect(host.querySelector(".waka-legal-inline")!.textContent!.length, at).toBeGreaterThan(1_000);
      expect(host.querySelector("[data-translation-note] a"), at).not.toBeNull();
      return;
    }
    expect(host.querySelectorAll(".waka-settings-content :is(button, input, textarea, select)").length, `${at} has nothing on it to do`).toBeGreaterThan(0);
  });
}, 60_000);

it("nothing is drawn after the page is: what Account needs is asked for when Settings opens", async () => {
  await start();
  const before = calls.length;
  await act(async () => host.querySelector<HTMLButtonElement>('button[data-settings-target="account"]')!.click());
  expect(host.querySelector("[data-passkey]"), "the passkey comes in later and moves the rows").not.toBeNull();
  await settle();
  expect(calls.length, "opening Account asked the server for something").toBe(before);
});

it("an account with no password is not offered a change of one, and an empty Trash is not a press", async () => {
  hasPassword = false; deleted = [];
  await start();
  expect(doors()).not.toContain("trash");
  expect(host.querySelector('[data-settings-empty="trash"]')?.textContent).toBe("휴지통비어 있어요");
  await press('button[data-settings-target="account"]');
  expect(doors()).toEqual(["sessions", "intro", "danger"]);
});

it("Trash gives a thing back, and deletes for good only after asking", async () => {
  await start(); await press('button[data-settings-target="trash"]');
  await press("[data-trash-row]"); await press("[data-trash-forget]");
  const writes = () => calls.filter(call => call.method !== "GET").length;
  expect(writes(), "deleted for good on one press").toBe(0);
  expect(host.querySelector(".waka-settings-confirm")!.textContent).toBe("완전히 삭제할까요?취소삭제");
  const asked = host.querySelector("[data-trash-row]")!;
  expect(asked.textContent!.trim(), "what it would delete stays over the question").not.toBe("");
  expect(asked.compareDocumentPosition(host.querySelector(".waka-settings-confirm")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await press(".waka-settings-confirm .waka-settings-cancel");
  await press("[data-trash-restore]");
  expect(writes()).toBe(1);
  expect(changed).toHaveBeenCalledOnce();
  expect(host.querySelector("[data-trash-row]")).toBeNull();
});

it("a phone shows everyday mobile-ready tools and never hands a terminal-only step it cannot finish", async () => {
  await start(); await press('button[data-settings-target="developer"]');
  const phoneTools = [...host.querySelectorAll(".waka-connect-tool")].map((node) => node.getAttribute("aria-label"));
  expect(phoneTools).toEqual(["Claude", "ChatGPT"]);
  expect(host.textContent).toContain("컴퓨터에서 연결해요");
  touch = false;
  await start(); await press('button[data-settings-target="developer"]');
  const desktopTools = [...host.querySelectorAll(".waka-connect-tool")].map((node) => node.getAttribute("aria-label"));
  expect(desktopTools).toEqual(["Claude", "ChatGPT", "Claude Code", "Cursor", "Codex", "다른 도구", "브라우저 버튼"]);
});

it("the English text and the other document open in place, and Back returns the way it came", async () => {
  await start(); await press('button[data-settings-target="terms"]');
  await legal();
  await act(async () => host.querySelector<HTMLAnchorElement>("[data-translation-note] a")!.click());
  expect((await legal()).getAttribute("lang")).toBe("en");
  await press(".waka-surface-back");
  expect((await legal()).getAttribute("lang")).toBe("ko");
  await act(async () => host.querySelector<HTMLAnchorElement>('.waka-legal-inline a[href="/legal/privacy"]')!.click());
  await legal();
  expect(host.querySelector("h2")?.textContent).toBe("개인정보 처리방침");
  await press(".waka-surface-back");
  expect(host.querySelector("h2")?.textContent).toBe("이용약관");
  await legal();
  expect(document.activeElement).toBe(host.querySelector('.waka-legal-inline a[href="/legal/privacy"]'));
  await press(".waka-surface-back");
  expect(document.activeElement).toBe(host.querySelector('[data-settings-target="terms"]'));
  expect(closed).not.toHaveBeenCalled();
});

it("How WAKA works ends in doing it", async () => {
  await start(); await press('button[data-settings-target="info"]');
  await press("[data-settings-commit]");
  expect(closed).toHaveBeenCalledOnce();
  expect(saveOne).toHaveBeenCalledOnce();
});

/* Trash showed two hundred and said nothing of the rest (review, 2026-12-29). */
it("Trash goes on: the row at its end brings the next page, says when it could not, and is gone at the end", async () => {
  const one = (id: string) => ({ ...SAVE, id, text: `line ${id}` });
  later = { "": { deleted: [one("1"), one("2")], nextCursor: "p2" }, p2: "down" };
  await start(); await press('button[data-settings-target="trash"]');
  const rows = () => [...host.querySelectorAll<HTMLElement>("[data-trash-row]")].map((node) => node.dataset.trashRow);
  const more = () => host.querySelector("[data-trash-more]")?.textContent;
  expect([rows(), more()]).toEqual([["1", "2"], "더 보기"]);
  await press("[data-trash-more]");
  expect([rows(), host.querySelector("[role=alert]")?.textContent]).toEqual([["1", "2"], "삭제한 메모를 불러오지 못했어요."]);
  later.p2 = { deleted: [one("2"), one("3")] };
  await press("[data-trash-more]");
  expect([rows(), more(), host.querySelector("[role=alert]")]).toEqual([["1", "2", "3"], undefined, null]);
});
it("emptied down to nothing while there is more behind it, Trash is not called empty: the rest comes", async () => {
  later = { "": { deleted: [SAVE], nextCursor: "p2" }, p2: { deleted: [{ ...SAVE, id: "older", text: "an older line" }] } };
  await start(); await press('button[data-settings-target="trash"]');
  await press('[data-trash-row="gone"]'); await press("[data-trash-restore]");
  expect(host.querySelector('[data-trash-row="older"]')).not.toBeNull();
  expect(host.textContent).not.toContain("비어 있어요");
});

it("starts new pages at the top and restores the previous scroll and pressed row at each Back", async () => {
  let escape: (() => void) | null = null;
  await start({ onBackHandler: handler => { escape = handler; } });
  host.scrollTop = 160;
  await press('[data-settings-target="account"]');
  expect(host.scrollTop).toBe(0);
  host.scrollTop = 85;
  await press('[data-settings-target="sessions"]');
  expect(host.scrollTop).toBe(0);
  await act(async () => { (escape as (() => void) | null)?.(); });
  expect(host.scrollTop).toBe(85);
  expect(document.activeElement).toBe(host.querySelector('[data-settings-target="sessions"]'));
  await act(async () => { (escape as (() => void) | null)?.(); });
  expect(host.scrollTop).toBe(160);
  expect(document.activeElement).toBe(host.querySelector('[data-settings-target="account"]'));
  expect(closed).not.toHaveBeenCalled();
  await act(async () => { (escape as (() => void) | null)?.(); });
  expect(closed).toHaveBeenCalledOnce();
});

it("returns from the original legal text to the precise translation citation, then to Settings", async () => {
  await start(); host.scrollTop = 102;
  await press('[data-settings-target="terms"]'); await legal();
  const link = host.querySelector<HTMLAnchorElement>('[data-translation-note] a')!;
  host.scrollTop = 41;
  await act(async () => link.click()); await legal();
  expect(host.scrollTop).toBe(0);
  await press('.waka-surface-back'); await legal();
  expect(host.scrollTop).toBe(41);
  expect(document.activeElement).toBe(host.querySelector('[data-translation-note] a'));
  await press('.waka-surface-back');
  expect(host.scrollTop).toBe(102);
  expect(document.activeElement).toBe(host.querySelector('[data-settings-target="terms"]'));
});
