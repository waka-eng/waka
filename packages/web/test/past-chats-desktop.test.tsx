// @vitest-environment jsdom
/**
 * THE PAST CHATS, ON A DESKTOP WITH A MOUSE (founder, 2026-12-27, on
 * dev.waka.im in a desktop browser): "새 대화도 버튼 좀 쓸데없이 큰 듯",
 * "삭제 위치도 좀 이상하고", and of the app that morning "이거 말고도 좀 이상한
 * 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인 이쁘게 좀 고쳐봐".
 *
 * The pass of the night before (2026-12-26, "ONE ROW") judged this list at
 * phone width only and never with a mouse. Each case holds one thing that
 * was wrong with one (docs/six-laws.md, Laws 1, 4, 5 and 7, this date):
 *   - Delete is never on the card that opens the chat: it is in the row's ⋯;
 *   - the foot is the way out and home's round door, not a pill of words;
 *   - no group's label says the page's title again: older chats are under
 *     their month, the saves sheet's own word;
 *   - search is a glyph until it is asked for, on this list and the sheet;
 *   - the thread's line ends at its last light.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations`
 * (`listConversations`, `deleteConversation`), because the list reads the
 * server and this file is about what a row offers a mouse and a keyboard.
 * The stylesheets and the catalogues are read as shipped. jsdom lays nothing
 * out; the boxes were measured in Chromium at 1440x900 with a mouse and at
 * 390x760 and 496x578 with touch, in Korean and English.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ConversationsOverlay } from "../src/components/ConversationsOverlay";
import { deleteConversation, listConversations } from "../src/lib/api/conversations";
import { monthWords } from "../src/lib/words";

vi.mock("../src/lib/api/conversations", () => ({ listConversations: vi.fn(), deleteConversation: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
const read = (path: string): string => readFileSync(resolve(SRC, path), "utf8");
const bare = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");
const claims = bare(read("styles/claims.css"));
const DAY = 86_400_000;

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

const chat = (id: string, ago: number, preview = id) => ({ id, profileId: "p", revision: 1, updatedAt: new Date(Date.now() - ago * DAY).toISOString(), preview });
async function show(rows: unknown[], props: { locale?: "en-US" | "ko-KR"; title?: string; onOpen?: (id: string | null) => void; onBack?: () => void } = {}) {
  vi.mocked(listConversations).mockResolvedValue({ conversations: rows } as never);
  await act(async () => root.render(<ConversationsOverlay locale={props.locale ?? "en-US"} profileId="p" title={props.title ?? "Past chats"}
    onBack={props.onBack ?? (() => undefined)} onOpen={props.onOpen ?? (() => undefined)} />));
  await act(async () => undefined);
}
const mouse = (type: string): Event => {
  const event = new MouseEvent(type, { bubbles: true, clientX: 200, clientY: 10 });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "mouse" } });
  return event;
};

it("with a mouse, Delete is never on the card that opens the chat: it is in the row's own ⋯", async () => {
  const open = vi.fn();
  await show([chat("a", 0, "First"), chat("b", 0.01, "Second")], { onOpen: open });
  const rows = [...host.querySelectorAll<HTMLLIElement>(".waka-rail-item")];
  expect(rows).toHaveLength(2);
  /* At rest no destructive word is anywhere on the list. */
  expect([...host.querySelectorAll("button")].filter((node) => node.textContent?.trim() === "Delete")).toHaveLength(0);
  for (const row of rows) {
    /* A row is its card, then its ⋯: the keyboard's next stop after the row. */
    expect([...row.querySelectorAll("button")].map((node) => node.className)).toEqual(["waka-list-row waka-thread-row", "jar-note-actions-trigger waka-row-more"]);
    const more = row.querySelector<HTMLButtonElement>(".waka-row-more")!;
    expect(more.getAttribute("aria-haspopup")).toBe("menu");
    expect(more.getAttribute("aria-label")).toBe("More");
    expect(more.closest(".waka-thread-row"), "the ⋯ is inside the button that opens the chat").toBeNull();
  }
  /* Holding the mouse down on a card is not a gesture: nothing is reached. */
  vi.useFakeTimers();
  try {
    await act(async () => { rows[0]!.querySelector(".waka-list-row")!.dispatchEvent(mouse("pointerdown")); await vi.advanceTimersByTimeAsync(800); });
  } finally { vi.useRealTimers(); }
  expect(rows[0]!.hasAttribute("data-reached")).toBe(false);
  /* The ⋯ opens the row's menu and not the chat; Delete is a row of it. */
  await act(async () => rows[1]!.querySelector<HTMLButtonElement>(".waka-row-more")!.click());
  expect(open).not.toHaveBeenCalled();
  const item = rows[1]!.querySelector<HTMLButtonElement>('[role="menu"] > [role="menuitem"]')!;
  expect(item.textContent).toBe("Delete");
  expect(document.activeElement, "the menu did not take the keyboard").toBe(item);
  expect(rows[0]!.querySelector('[role="menu"]'), "another row's menu opened").toBeNull();
  /* Escape puts it away and gives the ⋯ the keyboard back; nothing is erased. */
  await act(async () => { item.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
  expect(rows[1]!.querySelector('[role="menu"]')).toBeNull();
  expect(document.activeElement).toBe(rows[1]!.querySelector(".waka-row-more"));
  expect(deleteConversation).not.toHaveBeenCalled();
  /* One press on the word erases, with no question (2026-11-26 stands). */
  vi.mocked(deleteConversation).mockResolvedValueOnce(undefined as never);
  await act(async () => rows[1]!.querySelector<HTMLButtonElement>(".waka-row-more")!.click());
  await act(async () => rows[1]!.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click());
  expect(deleteConversation).toHaveBeenCalledWith("p", "b");
  expect(host.textContent).not.toContain("Second");
  /* and the keyboard is on the chat that is left, not on nothing */
  expect(document.activeElement).toBe(rows[0]!.querySelector(".waka-list-row"));
});

it("the ⋯ takes no room from the row, shows under a pointer or the keyboard, and takes no unseen press", () => {
  expect(claims).toMatch(/\.waka-rail-item > \.waka-list-row,\s*\.waka-rail-item > \.waka-row-acts \{ grid-area: 1 \/ 1; \}/);
  expect(claims).toMatch(/\.waka-rail-item > \.waka-row-acts > \.waka-row-more \{[^}]*opacity: 0;/);
  expect(claims).toMatch(/\.waka-rail-item:is\(:hover, :focus-within, \[data-reached\]\) > \.waka-row-acts > \.waka-row-more \{ opacity: 1; \}/);
  expect(claims).toMatch(/@media \(hover: none\) \{\s*\.waka-rail-item:not\(:focus-within, \[data-reached\]\) > \.waka-row-acts > \.waka-row-more \{ pointer-events: none; \}/);
  /* The word that lay over the card's corner, and took a press unseen, is gone. */
  expect(claims).not.toContain(".waka-rail-del");
  expect(read("components/ConversationsOverlay.tsx")).not.toContain("waka-rail-del");
});

it("the foot is the way out and then home's round door, each named", async () => {
  const open = vi.fn(), back = vi.fn();
  await show([chat("a", 0)], { onOpen: open, onBack: back });
  const foot = [...host.querySelectorAll<HTMLButtonElement>(".chat-bar.chat-list-bar button")];
  expect(foot.map((node) => node.className)).toEqual(["waka-back chat-back-now", "chat-list-new waka-home-bar-round"]);
  expect(bare(read("styles/chat.css")), "a bare mark stood across from a round door").toMatch(/\.chat-bar\.chat-list-bar > \.chat-back-now[^{]*\{[^}]*width: var\(--bar-height\);[^}]*border-radius: 50%; background: var\(--waka-raised\)/);
  expect(foot[1]!.getAttribute("aria-label")).toBe("New chat");
  expect(foot[1]!.textContent, "the door is a pill of words again").toBe("");
  expect(foot[1]!.querySelector('[data-home-action-icon="bubble"]'), "it is not home's Chat glyph").not.toBeNull();
  await act(async () => foot[1]!.click());
  expect(open).toHaveBeenCalledWith(null);
  await act(async () => foot[0]!.click());
  expect(back).toHaveBeenCalledTimes(1);
});

it("no group's label says the page's title again: an older chat is under its month, as a save is", async () => {
  const now = Date.now();
  for (const locale of ["ko-KR", "en-US"] as const) {
    const title = JSON.parse(read(`lib/i18n/messages/${locale}.json`)).worldPastChats as string;
    await show([chat("a", 0), chat("b", 1), chat("c", 45), chat("d", 46), chat("e", 400)], { locale, title });
    const labels = [...host.querySelectorAll(".waka-days-date, .waka-days-month-mark")].map((node) => node.textContent);
    expect(labels, `${locale}: a label restates the title`).not.toContain(title);
    expect(host.querySelector("h2")?.textContent).toBe(title);
    /* The saves sheet's own word for a month, said once where the month begins. */
    const marks = [...host.querySelectorAll(".waka-days-month-mark")].map((node) => node.textContent);
    expect(marks).toContain(monthWords(now - 400 * DAY, now, locale));
    expect(new Set(marks).size).toBe(marks.length);
    /* This month is not named: the title is over it. */
    expect(marks).not.toContain(monthWords(now, now, locale));
    expect(read(`lib/i18n/messages/${locale}.json`), "the one bucket for everything older is back").not.toContain("worldChatsOlder");
  }
});

it("search is a glyph at the end of the title's line until it is asked for, and absent with nothing to find", async () => {
  await show([]);
  expect(host.querySelector(".waka-days-find-open, .waka-over-search"), "search over an empty list").toBeNull();
  expect(host.querySelector("h2.chat-list-title")?.textContent).toBe("Past chats");
  await act(async () => root.render(<></>));
  await show([chat("a", 0)]);
  const head = host.querySelector(".chat-list-head")!;
  expect(head.querySelector(".waka-over-search"), "the field stands open before it is asked for").toBeNull();
  const glyph = head.querySelector<HTMLButtonElement>(".waka-days-find-open")!;
  expect(glyph.getAttribute("aria-label")).toBe("Search chats");
  await act(async () => glyph.click());
  expect(document.activeElement).toBe(head.querySelector(".waka-over-search"));
  /* The title is still the page's heading for a reader while the field has its line. */
  expect(host.querySelector("h2.chat-list-title")?.textContent).toBe("Past chats");
  /* THE SAVES SHEET FOLLOWS THE SAME RULE ON A DESK (it already did on a phone). */
  /* Trash no longer holds a field at all (audit TRASH-01, 2026-12-27, replacing "Trash keeps its field"). */
  expect(read("components/SavesOverlay.tsx")).toMatch(/const findOpen = !shelfOn && \(finding \|\| Boolean\(query\)\);/);
});

it("the thread's line runs from one day's light to the next, so it ends at the last light", () => {
  expect(claims, "one line the height of the thread, running on past its last row").not.toMatch(/\.waka-days-thread::before/);
  expect(claims).toMatch(/\.waka-days-day:not\(:last-child\)::before \{[^}]*bottom: calc\(-1 \* var\(--thread-light, var\(--sp-14\)\)\);/);
});

/* 2026-12-28, the second look: "오후 11:54 ght". The lead was eighty characters
   and the tail stood beside the hour. The row says the opening whole and the
   style sheet cuts it; beside the hour there is nothing. */
it("a long opening is one lead the style sheet clamps: no tail of it stands beside the hour", async () => {
  const long = "what should I read next based on my saves? be specific, I have ~2 hrs on the flight and want one thing only";
  await show([chat("long", 0, long)]);
  const row = host!.querySelector(".waka-rail-item")!;
  expect(row.querySelector(".waka-list-lead")!.textContent).toBe(long);
  expect(row.querySelector(".waka-list-rest"), "a tail of the opening is beside the hour").toBeNull();
  expect(row.querySelector(".waka-list-meta")!.textContent).toBe(row.querySelector(".waka-list-date")!.textContent);
  expect(claims).toMatch(/\.waka-list-lead\.waka-thread-words\s*\{[^}]*line-clamp:\s*3/);
});
