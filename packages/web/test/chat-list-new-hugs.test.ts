/* "새 대화도 버튼 좀 쓸데없이 큰 듯" (founder, 2026-12-27, on a desktop).
   REPLACES what this file held since 2026-12-09 ("isnt this new chat button
   too big lol"): that New chat is a pill that hugs its two words, centred in
   the bar. Fitted to its words it was still 118 by 74 alone at the centre,
   with the "<" 240px to its left. It is home's round Chat now, at the end of
   the bar's line. The file keeps its name so its history stays findable.

   WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the stylesheet and
   the component as shipped; jsdom lays nothing out, so the rule is the thing
   to hold. The rendered boxes were measured in Chromium when the fix was
   made (1440x900: "<" 440 to 484, the door 936 to 1000, the rows 572 to
   1000; 390x760: 16 to 60 and 310 to 374).
   2026-12-30: its words filled the circle edge to edge, so it is a pill with
   10px beside them, and search is placed from the same width. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const CHAT = readFileSync(resolve(SRC, "styles/chat.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const CLAIMS = readFileSync(resolve(SRC, "styles/claims.css"), "utf8");
const LIST = readFileSync(resolve(SRC, "components/ConversationsOverlay.tsx"), "utf8");
const rulesFor = (selector: string) =>
  [...CHAT.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1]!.includes(selector)).map(m => m[2]!).join(";");

describe("the chats list's New chat", () => {
  it("is home's door at the end of the bar's line, with room beside its words", () => {
    /* the same door home has: its class, and its words in it (2026-12-30) */
    expect(LIST).toMatch(/className="chat-list-new waka-home-bar-round"\n/);
    expect(LIST).toMatch(/<span>\{say\("worldConversationNew"\)\}<\/span><\/button>\} \/>/);
    const pill = rulesFor(".chat-bar.chat-list-bar > .waka-note-bar.chat-pill[data-note-bar]");
    expect(pill).toMatch(/justify-self:\s*end/);
    expect(pill, "it is centred in the bar again").not.toMatch(/justify-self:\s*center/);
    /* as wide as its words and 10px each side; no second material around it */
    expect(pill).toMatch(/width:\s*var\(--new-chat\)/);
    expect(rulesFor(".waka-over--chats").match(/--new-chat: max\(var\(--bar-height\), [\d.]+ \* var\(--new-chat-word\) \+ var\(--sp-20\)\)/g), "a language has no room beside the words").toHaveLength(2);
    expect(CLAIMS, "search is not placed from the pill's width, so one lies on the other").toMatch(/--find-end: calc\(var\(--find-side\) \+ var\(--new-chat\) \+ var\(--sp-8\)\)/);
    expect(pill).toMatch(/background:\s*none;\s*box-shadow:\s*none/);
    expect(CHAT, "the pill of two words is back").not.toMatch(/\.chat-list-bar[^{]*\.chat-pebble/);
  });
  it("shares the bar's width with the title and the rows, so they share edges", () => {
    expect(CHAT).toMatch(/\.waka-page > \.waka-over\.waka-over--chats \{ width: min\(calc\(var\(--bar-width\) \+ 2 \* var\(--waka-column-pad\)\), 100%\); \}/);
  });
});
