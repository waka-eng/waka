/* "isnt this new chat button too big lol" (founder, 2026-12-09): on a desk the
   chats list's New chat pill stretched to the chat field's width, a 545px
   slab holding two words. It hugs its words and stands centred in the bar's
   middle column, so its centre stays the creature's.

   WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the stylesheet as
   shipped; jsdom lays nothing out, so the rule is the thing to hold. The
   rendered width was measured in Chromium when the fix was made. */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CHAT = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/chat.css"), "utf8");
const rulesFor = (selector: string) =>
  [...CHAT.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1]!.includes(selector)).map(m => m[2]!).join(";");

describe("the chats list's New chat", () => {
  it("hugs its words, centred, instead of filling the bar", () => {
    const pill = rulesFor(".chat-list-bar > .chat-pill[data-note-bar]") + rulesFor(".chat-list-bar > .waka-note-bar.chat-pill[data-note-bar]");
    expect(pill).toMatch(/justify-self:\s*center/);
    expect(pill).toMatch(/width:\s*max-content/);
    const press = rulesFor(".chat-list-bar > .chat-pill[data-note-bar] .waka-note-bar-row > .chat-pebble");
    expect(press).toMatch(/flex:\s*none/);
    expect(press).not.toMatch(/flex:\s*1/);
    /* The note bar pulls its last press 12px past its edge; here that set the
       words 6px off the pill's centre. */
    expect(press).toMatch(/margin:\s*0/);
  });
});
