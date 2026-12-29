/**
 * A PAGE THAT COULD NOT LOAD SPEAKS FROM THE MIDDLE, as an empty one does
 * (docs/six-laws.md, Law 3, 2026-12-28), and a screenshot opens large enough
 * to read on a phone.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
const read = (path: string) => readFileSync(resolve(__dirname, "../src", path), "utf8");

it("says a whole page's trouble in the empty page's place", () => {
  for (const [file, key] of [["ConversationsOverlay", "worldChatHistoryFailed"], ["PrinciplesGround", "worldGroundFailed"], ["PrinciplesOverlay", "worldPrinciplesFailed"]] as const) {
    const source = read(`components/${file}.tsx`), at = source.lastIndexOf(`"${key}"`);
    expect(source.slice(source.lastIndexOf("<p ", at), at), file).toContain('className="waka-over-status waka-over-empty" role="alert"');
  }
  expect(read("components/SavesOverlay.tsx")).toContain('`waka-over-status${searching ? "" : " waka-over-empty"}`');
  expect(read("styles/chat.css")).toContain('.waka-over-status[role="alert"]:not(.waka-over-empty)');
});

it("opens a saved picture large on a phone, and lifts the creature for the open form", () => {
  expect(read("styles/claims.css")).toMatch(/\.waka-compose-lead \.jar-tile img,[^}]*data-count="1"[^}]*max-height: var\(--pic-high\);/);
  /* never so tall that the line under it is behind the bar (320x568, 2026-12-29) */
  expect(read("styles/claims.css")).toContain("--pic-high: min(68dvh, 100dvh - 12.75rem);");
  expect(read("styles/claims.css")).toContain(".waka-note-picture .waka-note-picture-open { width: min(100%, max(68dvh * var(--pic-ratio, 1), (68dvh * var(--pic-ratio, 1) - 94%) * 999)); }");
  expect(read("styles/onboarding.css")).toMatch(/\.onb-entry:has\(\.onb-unfold:not\(\[hidden\]\)\) \{ --onb-say-floor:/);
});

it("shows one way in at a time: email open puts Google, Apple and Google's line away, unless the words say to use them", () => {
  const css = read("styles/onboarding.css");
  expect(css).toContain(".onb .onb-ways:has(> .onb-unfold:not([hidden])):not(:has(.login-recover)) > :is(.onb-peb--lit, .onb-peb--apple, .onb-ways-hint:not([data-in-app])) { display: none; }");
});

it("an openable principle says so before it is pressed", () => {
  expect(read("styles/claims.css")).toMatch(/\.waka-held-words::after \{[^}]*content: ""/);
  /* 2026-12-28: a statement on the night with no card; the mark every row that opens has stands at its end */
  expect(read("components/PrinciplesOverlay.tsx")).toMatch(/className="waka-held-open"[\s\S]{0,200}?waka-held-words/);
});

it("says a wrong password under the fields, and offers Google after the words that offer it", () => {
  const css = read("styles/onboarding.css");
  const login = read("pages/Login.tsx");
  expect(css).toContain(".onb .onb-ways:has(.login-recover) > .onb-unfold { order: -1; }");
  /* REPLACES said={formError} (2026-12-29): all of it still, but for "could not connect" where the page above has said it. */
  expect(login).toContain('<FieldTrouble form="login" email={emailError} password={passwordError} said={saidAbove && formError === t(locale, "loginNetworkError") ? null : formError} />');
  expect(login).not.toContain('<div className="form-error"');
  expect(login.indexOf('className="login-recover"')).toBeGreaterThan(login.indexOf('"loginSigningIn"'));
});

it("says an empty search in the middle, with one step", () => {
  expect(read("components/SavesOverlay.tsx")).toMatch(/shown\.length === 0 \? \(\s*<p className="waka-over-status waka-over-empty">\s*(?:\{\/\*[^]*?\*\/\}\s*)?\{search\.time \? formatMessage\([^\n]*"worldTimeEmpty"[^\n]* : say\("worldInspirationsNoHits"\)\}/);
  expect(read("components/ConversationsOverlay.tsx")).toMatch(/waka-over-empty"><span role="status">\{say\("worldChatsNoMatches"\)\}/);
});

it("the chat: a picture alone wears no paper, a second save takes its own line, and words fade into the bar", () => {
  const css = read("styles/chat.css");
  expect(css).toContain(".chat-bubble:has(.chat-attachment-photos):not(:has(.chat-message-text, .chat-attachment-files)) { width: min(100%, 320px); padding: 0; background: none;");
  expect(css).toMatch(/\.chat-used-saves \{[^}]*flex-wrap: wrap/);
  expect(css).toMatch(/\.chat-scroll \{\s*scrollbar-gutter: auto;[^}]*mask-image: linear-gradient\(to top/);
});

it("no stock line asks why something was saved", () => {
  for (const [name, why] of [["ko-KR", /왜 저장했/], ["en-US", /(why|what made) (did )?you saved?/i]] as const) {
    const said = JSON.parse(read(`lib/i18n/messages/${name}.json`)) as Record<string, string>;
    expect(Object.entries(said).filter(([, words]) => why.test(words)).map(([key]) => key)).toEqual([]);
  }
});
