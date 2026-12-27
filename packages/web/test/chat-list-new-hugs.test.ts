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
   1000; 390x760: 16 to 60 and 310 to 374). */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const CHAT = readFileSync(resolve(SRC, "styles/chat.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const LIST = readFileSync(resolve(SRC, "components/ConversationsOverlay.tsx"), "utf8");
const rulesFor = (selector: string) =>
  [...CHAT.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1]!.includes(selector)).map(m => m[2]!).join(";");

describe("the chats list's New chat", () => {
  it("is home's round door at the end of the bar's line, not a pill at its centre", () => {
    /* the same door home has: its class, its glyph, named by its label */
    expect(LIST).toMatch(/className="chat-list-new waka-home-bar-round" aria-label=\{say\("worldConversationNew"\)\} title=\{say\("worldConversationNew"\)\}/);
    expect(LIST).toMatch(/<HomeActionIcon kind="bubble" \/><\/button>\} \/>/);
    const pill = rulesFor(".chat-bar.chat-list-bar > .waka-note-bar.chat-pill[data-note-bar]");
    expect(pill).toMatch(/justify-self:\s*end/);
    expect(pill, "it is centred in the bar again").not.toMatch(/justify-self:\s*center/);
    /* the bar's own height, round; no second material around the circle */
    expect(pill).toMatch(/width:\s*var\(--bar-height\)/);
    expect(pill).toMatch(/background:\s*none;\s*box-shadow:\s*none/);
    expect(CHAT, "the pill of two words is back").not.toMatch(/\.chat-list-bar[^{]*\.chat-pebble/);
  });
  it("shares the bar's width with the title and the rows, so they share edges", () => {
    expect(CHAT).toMatch(/\.waka-page > \.waka-over\.waka-over--chats \{ width: min\(calc\(var\(--bar-width\) \+ 2 \* var\(--waka-column-pad\)\), 100%\); \}/);
  });
});
