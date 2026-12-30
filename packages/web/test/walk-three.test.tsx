// @vitest-environment jsdom
/**
 * THE THIRD WHOLE-FLOW WALK, 2026-12-26.
 *
 * Founder: "Every single text and design component must earn its place so we
 * strip out anything not absolutely necessary. Placement should also optimize
 * for simplicity and beauty and consistent across entire experience."
 *
 * The first two walks left a list under "where else to look"; this holds
 * what the third closed (docs/six-laws.md, Laws 4, 5, 6 and 7, entries of
 * this date headed "the third whole-flow walk").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (`fetchCurrentViewer`, so the
 * AuthProvider settles signed out without a network, and
 * `fetchSignupAdmission`, which the sign-up form asks before it enables its
 * button), `components/GoogleSignIn` and `components/AppleSignIn` (each
 * leaves the page; the test reads the class it was handed) and
 * `components/Companion` (a canvas character jsdom cannot draw). The real
 * Login page, its forms and the skeleton run. Everything else is the
 * stylesheets and sources read as text.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchCurrentViewer: vi.fn(async () => null),
  fetchSignupAdmission: vi.fn(async () => ({ mode: "off" })),
}));
vi.mock("../src/components/GoogleSignIn", async (original) => ({
  ...await original<typeof import("../src/components/GoogleSignIn")>(),
  GoogleSignInButton: ({ className }: { className?: string }) => createElement("button", { className, "data-google": "" }, "Google"),
}));
vi.mock("../src/components/AppleSignIn", async (original) => ({
  ...await original<typeof import("../src/components/AppleSignIn")>(),
  AppleSignInButton: () => null,
}));
vi.mock("../src/components/Companion", () => ({ Companion: () => null }));

import { AuthProvider } from "../src/lib/auth-context";
import { t } from "../src/lib/locales";
import LoginPage from "../src/pages/Login";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
const read = (path: string): string => readFileSync(resolve(SRC, path), "utf8");
const bare = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "");
const claims = bare(read("styles/claims.css"));

let host: HTMLDivElement, root: Root;
beforeEach(() => { localStorage.clear(); localStorage.setItem("waka.ui.locale", "en-US"); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function door(path: string): Promise<void> {
  await act(async () => {
    root.render(createElement(AuthProvider, null, createElement(MemoryRouter, { initialEntries: [path] }, createElement(LoginPage))));
  });
  await act(async () => { await Promise.resolve(); });
}
const quiet = (): HTMLButtonElement => host.querySelector<HTMLButtonElement>(".onb-foot-line .onb-quiet[aria-expanded]")!;

it("the sign-up door stands on the one skeleton: the creature says the headline, Google is the one pebble, email is folded", async () => {
  await door("/login?signup=1");
  expect(host.querySelector("main.onb.onb-entry"), "it is not the skeleton's frame").not.toBeNull();
  for (const old of [".waka-door", ".login-card", ".login-divider", ".login-title", ".waka-door-hero"]) expect(host.querySelector(old), `${old} is still drawn`).toBeNull();
  expect(host.querySelector(".onb-entry-bubble h1#login-title")?.textContent, "the headline is not the creature's line").toBe(t("en-US", "loginBegin"));
  expect(host.querySelectorAll(".onb-ways > .onb-peb--lit"), "more than one lit pebble, or none").toHaveLength(1);
  expect(host.querySelector(".onb-ways > .onb-peb--lit")?.hasAttribute("data-google")).toBe(true);
  expect(host.querySelector("input[name=email]"), "the fields stand open before they were asked for").toBeNull();
  expect(quiet().textContent).toBe(t("en-US", "entryUseEmail"));
});

it("and it keeps every field, check, switch, notice and legal link the older page had", async () => {
  await door("/login?signup=1");
  await act(async () => { quiet().click(); });
  const form = host.querySelector<HTMLFormElement>("#login-panel form.login-form")!;
  expect(form.querySelector("input[name=email][type=email][autocomplete=username]")).not.toBeNull();
  expect(form.querySelector("input[name=password][type=password][autocomplete=new-password]")).not.toBeNull();
  expect(form.querySelector("button[type=submit]")?.textContent).toBe(t("en-US", "loginCreateAccount"));
  /* an empty form is refused in the form's own words, one at a time, with the
     cursor in the field it is about (2026-12-28; it was one under each) */
  await act(async () => { form.requestSubmit(); });
  expect(form.querySelectorAll(".field-error"), "more than one thing to fix at once").toHaveLength(1);
  expect(form.querySelector("#signup-email-error"), "the email check is gone").not.toBeNull();
  expect(document.activeElement).toBe(form.querySelector("input[name=email]"));
  const email = form.querySelector<HTMLInputElement>("input[name=email]")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(email, "mina@example.test");
    email.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { form.requestSubmit(); });
  expect(form.querySelector("#signup-password-error"), "the password check is gone").not.toBeNull();
  expect(document.activeElement).toBe(form.querySelector("input[name=password]"));
  /* folding never throws away what was typed: the form stays mounted */
  await act(async () => { quiet().click(); });
  expect(host.querySelector("#login-panel form.login-form"), "folding unmounted the form").not.toBeNull();
  expect(host.querySelector(".onb-unfold")?.hasAttribute("hidden")).toBe(true);
  /* what Google hands over, the two legal links, and the way to the other face */
  expect(host.textContent).toContain(t("en-US", "loginGoogleDataUse"));
  expect(host.querySelectorAll(".onb-fine .waka-legal-links a").length).toBeGreaterThanOrEqual(2);
  const flip = host.querySelector<HTMLButtonElement>("#login-switch")!;
  expect(flip.textContent).toBe(`${t("en-US", "loginSwitchHaveAccount")} ${t("en-US", "loginTab")}`);
  await act(async () => { flip.click(); });
  expect(host.querySelector(".onb-entry-bubble h1#login-title")?.textContent).toBe(t("en-US", "loginWelcomeFirst"));
  expect(host.querySelector("#login-panel input[autocomplete=current-password], #login-panel input[name=password]")).not.toBeNull();
});

it("the fields are already open for whoever was sent here to use them: the app's handoff", async () => {
  await door("/login?signup=1&preferredLocale=en-US");
  expect(host.querySelector("#login-panel input[name=email]"), "the handoff lands on folded fields").not.toBeNull();
  expect(host.querySelector(".onb-unfold")?.hasAttribute("hidden")).toBe(false);
});

it("a sheet's 'more' and its retry are words in the one line, never a box", () => {
  for (const file of ["components/SavesOverlay.tsx", "components/PrinciplesOverlay.tsx", "components/PrinciplesGround.tsx", "components/ConversationsOverlay.tsx"]) {
    expect(read(file), `${file} boxes a retry again`).not.toMatch(/className="[^"]*waka-over-retry/);
  }
  expect(claims, "the box's rule came back").not.toMatch(/\.waka-over-retry\b/);
  const saves = read("components/SavesOverlay.tsx");
  expect(saves).toMatch(/<p className="waka-over-status waka-search-more" role=\{failed \? 'alert' : undefined\}>/);
  /* waiting never speaks: the lights, with the words for a screen reader */
  expect(saves).toMatch(/waiting \? <><span className="chat-thinking-dots" aria-hidden="true">/);
});

it("Principles keeps the room every page with the way back keeps", () => {
  expect(claims).toMatch(/\.waka-page\.waka-page--timeless \{ padding-bottom: calc\(var\(--bar-bottom\) \+ var\(--bar-height\) \+ var\(--sp-12\)\); \}/);
  expect(claims).toMatch(/\.waka-page--timeless > \.waka-over\.waka-over--principles \{ padding-bottom: var\(--sp-24\); \}/);
});

/* REPLACED 2026-12-27 (founder, of the review card on a desktop: "why not
   centered"): the creature rose to the top third for a sitting (2026-11-29).
   It now stands where home stands it at every size and asks in its bubble,
   so the rise has NO caller. The glasses still never lift it. */
it("the creature stands where home stands it for a review sitting, and the glasses never lift it", () => {
  const sim = bare(read("canvas/simulation.ts"));
  expect(sim).toMatch(/companion\.reviewLift = companion\.sitting && companion\.y > 0/);
  expect(sim, "the glasses lift the creature again").not.toMatch(/companion\.reviewLift = companion\.thinking/);
  const home = bare(read("pages/Home.tsx"));
  expect(home.match(/\.sit\(([^)]*)\)/g), "something lifts the creature for a sitting again").toBeNull();
});

it("with nothing saved the creature has one line, and one line draws no dots", () => {
  const home = bare(read("pages/Home.tsx"));
  /* 2026-12-29: the reading's own place is first and nothing is before it; with nothing saved no moment stands
     (`keptStands` empty), and every part of the list but the reading is empty. 2026-12-30: `asksFirst` needs a pattern waiting,
     which nothing saved has none of. */
  expect(home).toMatch(/promptLines = useMemo<CompanionPrompt\[\]>\(\(\) => \{\s*if \(correcting\) return \['reading'\];\s*if \(stillDays\) return \['reading', \.\.\.keptStands\.filter\(row => !row\.after\)\.map\(keptKey\)\];\s*const says = keptStands\.filter\([^;]*;\s*const next = says\.filter\(row => !row\.after\)\.map\(keptKey\);\s*if \(refused\) return \['refused', \.\.\.next\];\s*return \[\.\.\.\(leadSharedItem \? \['broadcast' as const\] : \[\]\), \.\.\.\(asksFirst \? \['review' as const\] : keptIsFirstLine && !hasLead \? \[\] : \['reading' as const\]\), \.\.\.\(bringsBack \? \['back' as const\] : \[\]\), \.\.\.next,/);
  expect(home, "the reading can go with no moment standing").toMatch(/keptIsFirstLine = Boolean\(firstSaid && keptWordsSaid\.some\(/);
  expect(home).toMatch(/keptWordsSaid = useMemo\(\(\) => keptStands\.map\(/);
  expect(home).toMatch(/homeChromeShown && promptLines\.length > 1 \?/);
});

it("a chat's trouble line sets its word as a sheet's does: the line's own weight, in full ink", () => {
  const chat = bare(read("styles/chat.css"));
  expect(chat).toMatch(/\.chat-page \.chat-notice > button \{ color: var\(--ink\); font-weight: inherit; font-size: inherit; \}/);
});
