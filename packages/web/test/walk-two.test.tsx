// @vitest-environment jsdom
/**
 * THE SECOND WHOLE-FLOW WALK, 2026-12-26.
 *
 * Founder: "Every single text and design component must earn its place so we
 * strip out anything not absolutely necessary. Placement should also optimize
 * for simplicity and beauty and consistent across entire experience."
 *
 * Each test holds one thing that walk made one, where the first walk had
 * counted several (docs/six-laws.md, Laws 4 and 5, entries of this date).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations`
 * (`listConversations`, `deleteConversation`), because the past-chats list
 * reads the server and this test is about what a row prints and what a pull
 * shows. Everything else is the stylesheets and sources read as text.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ArchiveDays } from "../src/components/ArchiveDays";
import { ConversationsOverlay } from "../src/components/ConversationsOverlay";
import { listConversations } from "../src/lib/api/conversations";

vi.mock("../src/lib/api/conversations", () => ({ listConversations: vi.fn(), deleteConversation: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
const read = (path: string): string => readFileSync(resolve(SRC, path), "utf8");
const bare = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");
const system = bare(read("styles/system.css"));
const claims = bare(read("styles/claims.css"));
const chat = bare(read("styles/chat.css"));
const material = bare(read("styles/material.css"));
const chrome = bare(read("styles/chrome.css"));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.resetAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("the ring that commits what a pill holds is one token, wherever a pill is", () => {
  expect(system).toMatch(/--act-ring: inset 0 0 0 1px var\(--compose-edge\), 0 0 22px var\(--compose-glow\);/);
  expect(system).toMatch(/--act-off: 0\.5;/);
  for (const [name, css] of [["claims.css", claims], ["chat.css", chat]] as const) {
    expect(css.match(/0 0 22px var\(--compose-glow\)/g) ?? [], `${name} draws the ring by hand again`).toEqual([]);
    expect(css, `${name} never wears the ring`).toContain("box-shadow: var(--act-ring);");
  }
  /* An opened save's Save, the compose page's Save, chat's send. Home's bar
     had a send of its own for one day (2026-12-26, "typing in the bar");
     the founder withdrew that ruling on 2026-12-27 ("그냥 노트 화면 열던게
     나았던거 같음"), the bar opens the notepad again and has nothing to
     commit, so the count is two here and not three. */
  expect((claims.match(/box-shadow: var\(--act-ring\);/g) ?? []).length).toBeGreaterThanOrEqual(2);
  expect(chat).toMatch(/\.chat-pebble\[data-ready\] \{[^}]*box-shadow: var\(--act-ring\);/);
});

it("what is read is one size and one weight: a chat, a save, a principle, a page", () => {
  expect(system).toMatch(/--t-read: var\(--bubble-text\);/);
  expect(system).toMatch(/--w-read: 400;/);
  expect(system).toMatch(/--t-chat: var\(--t-read\);/);
  /* REPLACED for the chat on a laptop alone (founder, 2026-12-30, of the chat at 1728 wide: "text size
     maybe too big...?"): one step down there, and the field with it. A phone and a tablet keep the one size. */
  expect(system).toMatch(/@media \(pointer: fine\) and \(min-width: 740px\) \{ :root \{ --t-chat: var\(--t-body\); \} \}/);
  expect(chat).toMatch(/@media \(pointer: fine\) and \(min-width: 740px\) \{\s*\.chat-page \.chat-pill\[data-note-bar\] textarea \{ font-size: var\(--t-body\); \}/);
  expect(system).toMatch(/--t-page-body: var\(--t-read\);/);
  expect(material).toMatch(/\.waka-held-words \{[^}]*font-size: var\(--t-read\);[^}]*font-weight: var\(--w-read\)/);
});

it("a surface drawn outside the app's root still wears the app's faces", () => {
  /* THE THIRD WALK (2026-12-26) FIXED THE ROOT: `body` named Pretendard
     alone (chrome.css), and this test held a rule that named the week page
     and each sheet one by one. The body wears the token now, so no root
     needs naming, and the list of roots is gone. */
  const faces = [...chrome.matchAll(/(?:^|\n)body \{([^}]*)\}/g)].map((rule) => rule[1]!.match(/font-family:\s*([^;]+);/)?.[1]).filter(Boolean);
  expect(faces, "chrome.css's body names a face other than the token").toEqual(["var(--waka-face)"]);
  expect(claims, "a root is patched one by one again").not.toMatch(/:where\([^)]*\) \{ font-family: var\(--waka-face\); \}/);
  /* ONE TYPEFACE (founder, 2026-12-27: "simple design is best design … apple
     style"): the one face `lib/face.ts` names. */
  expect(read("lib/face.ts")).toMatch(/FACE_NAME = "Pretendard Variable"/);
});

it("settings, account and developer are one list: no page builds its own fields", () => {
  const panel = read("components/SettingsPanel.tsx");
  const fields = panel.match(/className="waka-account-field[^"]*"/g) ?? [];
  /* Three password fields since 2026-12-28: the name is the page's title,
     the address its quiet line and the language a row that is its own picker. */
  expect(fields.length).toBe(3);
  for (const field of fields) expect(field, "a field outside the list's row").toMatch(/waka-settings-(field|fact)/);
  expect(claims).toMatch(/background: var\(--list-group-fill\)/);
  expect(system).toMatch(/--list-group-fill:/);
});

it("trouble is one line where the content would have begun, and its retry is 44px to a thumb", () => {
  expect(claims).toMatch(/\.waka-over-status\[role="alert"\] \{ text-align: start; \}/);
  const retry = claims.match(/:is\(\.waka-over-status, \.chat-notice\) > button::after \{([^}]*)\}/);
  expect(retry, "the inline retry lost its hit area").not.toBeNull();
  expect(retry![1]).toMatch(/height: var\(--sp-44\)/);
  for (const file of ["components/PrinciplesOverlay.tsx", "components/PrinciplesGround.tsx", "components/ConversationsOverlay.tsx"]) {
    expect(read(file), `${file} boxes its retry again`).not.toContain("waka-over-retry");
  }
});

/* REPOINTED 2026-12-27 (founder, on a desktop with a mouse: "삭제 위치도 좀
   이상하고"). What this case holds is unchanged: a past chat does not print
   Delete on every row, and a pull or a hold reaches one row's. What is
   reached is the row's own menu now, with Delete in it, where it was the
   word laid over the card's corner (`test/past-chats-desktop.test.tsx` holds
   the placement, for a mouse and a keyboard). */
it("a past chat does not print Delete on every row; a pull or a hold opens one row's menu", async () => {
  vi.mocked(listConversations).mockResolvedValue({ conversations: [
    { id: "a", profileId: "p", revision: 1, updatedAt: "2026-10-23T12:00:00Z", preview: "First" },
    { id: "b", profileId: "p", revision: 1, updatedAt: "2026-10-23T11:00:00Z", preview: "Second" },
  ] } as never);
  const open = vi.fn();
  await act(async () => root.render(<ConversationsOverlay locale="en-US" profileId="p" title="Chats" onClose={() => undefined} onOpen={open} />));
  await act(async () => undefined);
  const rows = [...host.querySelectorAll<HTMLLIElement>(".waka-rail-item")];
  expect(rows).toHaveLength(2);
  expect(rows.filter((row) => row.hasAttribute("data-reached"))).toHaveLength(0);
  expect(host.textContent, "Delete is printed on a row at rest").not.toContain("Delete");
  /* The ⋯ is in the row for a keyboard and a screen reader; where nothing
     hovers it is unseen and takes no press until its row is reached. */
  /* 2026-12-28 REPLACES "unseen and unpressable where nothing hovers": the ⋯ is always drawn (`past-chats-desktop.test.tsx`). */
  expect(claims, "the word laid over the card is back").not.toContain(".waka-rail-del");

  const pointer = (type: string, x: number): Event => {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 10 });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "touch" } });
    return event;
  };
  const card = rows[0]!.querySelector<HTMLButtonElement>(".waka-list-row")!;
  await act(async () => { card.dispatchEvent(pointer("pointerdown", 200)); card.dispatchEvent(pointer("pointermove", 160)); card.dispatchEvent(pointer("pointerup", 160)); });
  expect(rows[0]!.hasAttribute("data-reached"), "a pull left did not open the row's menu").toBe(true);
  expect(rows[0]!.querySelector('[role="menu"] [role="menuitem"]')?.textContent).toBe("Delete");
  expect(rows[1]!.hasAttribute("data-reached")).toBe(false);
  /* The press that ends the pull opens nothing, and the next one only puts the menu away. */
  await act(async () => card.click());
  expect(open).not.toHaveBeenCalled();
  expect(rows[0]!.hasAttribute("data-reached")).toBe(true);
  await act(async () => { card.dispatchEvent(pointer("pointerdown", 200)); card.dispatchEvent(pointer("pointerup", 200)); card.click(); });
  expect(rows[0]!.hasAttribute("data-reached")).toBe(false);
  expect(open).not.toHaveBeenCalled();
  /* A later press is its own press (the list matches a press to the menu it
     closed by when they happened, 80ms apart at most). */
  await new Promise((done) => setTimeout(done, 120));
  await act(async () => { card.dispatchEvent(pointer("pointerdown", 200)); card.dispatchEvent(pointer("pointerup", 200)); card.click(); });
  expect(open).toHaveBeenCalledWith("a");
});

/* ═══ ONE ROW (founder, 2026-12-26) ═══ "Every single text and design
   component must earn its place ... consistent across entire experience."
   A row of the past chats and a row of the saves sheet were two components
   under two sets of rules; they are one day of one thread, and one card.
   Measured in Chromium at 390x760 in both languages (docs/six-laws.md, Law
   5, this date); held here by what each list renders and what the sheet
   says once. */
it("a past chat and a save are the same row in the same thread", async () => {
  vi.mocked(listConversations).mockResolvedValue({ conversations: [
    { id: "a", profileId: "p", revision: 1, updatedAt: new Date().toISOString(), preview: "First" },
  ] } as never);
  await act(async () => root.render(<ConversationsOverlay locale="en-US" profileId="p" title="Chats" onClose={() => undefined} onOpen={() => undefined} />));
  await act(async () => undefined);
  const shape = (within: Element) => {
    const day = within.querySelector(".waka-days-thread > .waka-days-day, .waka-days-thread .waka-days-day")!;
    expect(day, "no day of a thread").not.toBeNull();
    return {
      parts: [...day.children].map((part) => part.className.split(" ")[0]),
      row: [...day.querySelector(".waka-days-saves > li > button")!.classList].filter((name) => /^waka-(list|thread)-row$/.test(name)),
      words: [...day.querySelector(".waka-list-lead")!.classList].filter((name) => /^waka-(list-lead|thread-words)$/.test(name)),
    };
  };
  const chats = shape(host);
  await act(async () => root.render(<ArchiveDays locale="en-US" now={Date.now()} onOpen={() => undefined}
    rows={[{ id: "s", preview: "A save", createdAt: Date.now(), attachments: [] } as never]} />));
  const saves = shape(host);
  expect(chats).toEqual(saves);
  expect(chats).toEqual({ parts: ["waka-days-date", "waka-days-knot", "waka-days-saves"], row: ["waka-list-row", "waka-thread-row"], words: ["waka-list-lead", "waka-thread-words"] });

  /* The card and its words are said once, for both, from the save card's tokens. */
  const card = claims.match(/\n\.waka-list-row\.waka-thread-row \{([^}]*)\}/)?.[1] ?? "";
  for (const said of ["padding: var(--save-card-pad)", "border-radius: var(--save-card-r)", "background: var(--save-card-fill)"]) expect(card).toContain(said);
  expect(claims).toMatch(/\.waka-list-row\.waka-thread-row:is\(:hover, :focus-visible, :active\) \{ background: var\(--save-card-fill-lit\); \}/);
  expect(claims).toMatch(/\n\.waka-list-lead\.waka-thread-words \{[^}]*line-clamp: 3;[^}]*line-height: 1\.55;/);
  /* Neither list restates what the one row says. */
  for (const own of [".waka-days-card .waka-list-row.waka-days-save", ".waka-days-card .waka-list-lead.waka-days-words", ".waka-rail-item > .waka-list-row"]) {
    for (const rule of claims.matchAll(new RegExp(`${own.replace(/[.>]/g, "\\$&")}(?:,[^{]*)? \\{([^}]*)\\}`, "g"))) {
      expect(rule[1], `${own} restates the row`).not.toMatch(/(?:^|[;\s])(?:padding|border-radius|background|font-size|line-height|color)\s*:/);
    }
  }
});

it("the catalogue has one English noun for what a person saved: an inspiration", async () => {
  /* "rather than keep, say save inspiration for the button" (founder, Law 1).
     The verb is Save; the thing is an inspiration. Twenty-five rows had
     called the thing "a save" beside fifty that called it an inspiration. */
  const en = (await import("../src/lib/i18n/messages/en-US.json")).default as Record<string, string>;
  const ko = (await import("../src/lib/i18n/messages/ko-KR.json")).default as Record<string, string>;
  const noun = /\bsaves\b|\b(a|the|this|that|each|one|your|my|these|those|no|every|new|few) save\b/i;
  expect(Object.entries(en).filter(([key, value]) => noun.test(value) && key !== "worldGroundNoneAgent").map(([key]) => key)).toEqual([]);
  /* Korean's noun is 메모; 저장 is what the button does. */
  expect(Object.entries(ko).filter(([, value]) => /저장(들|이 있|도 빼)|기수 저장|둔 저장/.test(value)).map(([key]) => key)).toEqual([]);
});
