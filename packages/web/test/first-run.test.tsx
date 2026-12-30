// @vitest-environment jsdom
/**
 * THE FIRST RUN, WALKED (2026-12-27). Founder: "onboarding도 더 공감되고 이쁘고
 * 좋게 만들 수 있으면 고쳐봐"; "saving inspirations is easy and fun"; "Every
 * single text and design component must earn its place".
 *
 * What the first two minutes are now, and what this holds:
 *
 *   the hello      one sentence: a habit a first-year has, and what WAKA
 *                  does with it; one act; sign-in one press away
 *   the first ask  one sentence at home, held by `empty-home-asks.test.tsx`
 *   no model call  nothing before home asks a model
 *   in reach       the hello's one act is on the first screen without
 *                  scrolling. jsdom lays nothing out, so this holds the
 *                  structure that makes it so, and the numbers were MEASURED
 *                  in a browser on the built app, 2026-12-27:
 *                    390x760   pebble 596..652, page height 760, centre 195
 *                    1440x900  pebble 736..792, page height 900, centre 720
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The hello is rendered as
 * shipped; `fetch` is spied on only to show it is never called; the
 * stylesheet, the sources and the two catalogues are read as text,
 * and `helpers/whole-words` puts every word of both in, as the app has them.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { OnboardingIntro } from "../src/components/onboarding/OnboardingIntro";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

const src = (path: string) => readFileSync(resolve(__dirname, "../src", path), "utf8");
const FIRST_RUN_KEYS = ["onboardingShownOf", "onboardingShownFirst", "onboardingShownSecond", "onboardingHello", "onboardingBegin", "worldEmptyAsk", "saidBackHere", "saidBackHeard", "saidBackReading", "worldImportAsk"] as const;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it.each(["ko-KR", "en-US"] as const)("shows, before any press, two examples whose shared words are lit, then what joins them: %s", async (locale) => {
  const catalogue = (locale === "ko-KR" ? ko : en) as Record<string, string>;
  await act(async () => root.render(<OnboardingIntro locale={locale} onDone={() => undefined} welcome={{ onLocale: () => undefined, onSignIn: () => undefined }} />));
  const shown = host.querySelector(".onb-shown")!;
  expect(shown.compareDocumentPosition(host.querySelector(".onb-say")!) & Node.DOCUMENT_POSITION_FOLLOWING, "the sentence comes before what it was made from").toBeTruthy();
  expect(host.querySelector(".onb-say .onb-shown, .onb-say li"), "a saved thing is in WAKA's bubble").toBeNull();
  /* said to be an example, and read as one */
  expect(shown.querySelector("ul")!.getAttribute("aria-labelledby")).toBe(shown.querySelector("p")!.id);
  expect(shown.querySelector("p")!.textContent).toBe(catalogue.onboardingShownOf);
  expect([...shown.querySelectorAll("li:not([aria-hidden])")].map((one) => one.textContent)).toEqual([catalogue.onboardingShownFirst, catalogue.onboardingShownSecond].map((words) => words!.replace(/[[\]]/gu, "")));
  expect([...shown.querySelectorAll("li mark.waka-lit")].map((lit) => lit.textContent), "a shared word is not lit in both").toEqual(Array(2).fill(locale === "ko-KR" ? "사람" : "talk to"));
  expect(shown.querySelector("button, a, input"), "an example can be pressed").toBeNull();
});

it("tells it once a visit, and the other language does not start it again", async () => {
  vi.resetModules();
  await import("./helpers/whole-words");
  const { OnboardingIntro: Fresh } = await import("../src/components/onboarding/OnboardingIntro");
  const tells = () => host.querySelector(".onb-shown")!.hasAttribute("data-tells");
  const page = (locale: "ko-KR" | "en-US", key = "one") => <Fresh key={key} locale={locale} onDone={() => undefined} welcome={{ onLocale: (next) => root.render(page(next as "en-US", key)), onSignIn: () => undefined }} />;
  await act(async () => root.render(page("ko-KR")));
  expect(tells()).toBe(true);
  await act(async () => host.querySelectorAll<HTMLButtonElement>(".onb-quiet")[1]!.click());
  expect(host.querySelector(".onb-shown p")!.textContent).toBe(en.onboardingShownOf);
  expect(tells()).toBe(false);
  await act(async () => root.render(page("ko-KR", "back again")));
  expect(tells()).toBe(false);
});

it("says hello in one sentence a stranger recognises, with one act and sign-in one press away", async () => {
  const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new Error("the hello called the network"); });
  const done = vi.fn(), signIn = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" onDone={done} welcome={{ onLocale: () => undefined, onSignIn: signIn }} />));
  expect(host.querySelector(".onb-say h1")?.textContent).toBe("듣는 사람이 많아도,\n말은 한 사람한테 하는 거예요.");
  /* its bubble holds the sentence and nothing it was made from */
  expect(host.querySelectorAll(".onb-say h1, .onb-say p")).toHaveLength(1);
  /* one solid act; everything else is the quiet line */
  expect(host.querySelectorAll(".onb-peb")).toHaveLength(1);
  const quiet = [...host.querySelectorAll<HTMLButtonElement>(".onb-quiet")];
  expect(quiet.map((word) => word.textContent)).toEqual(["로그인", "English"]);
  await act(async () => quiet[0]!.click());
  expect(signIn, "a returning person is more than one press from sign-in").toHaveBeenCalledTimes(1);
  await act(async () => host.querySelector<HTMLButtonElement>(".onb-peb")!.click());
  expect(done).toHaveBeenCalledTimes(1);
  expect(fetched, "the hello made a request").not.toHaveBeenCalled();
});

it("keeps the hello's one act on the first screen: the frame is one window tall and the act is not in what scrolls", () => {
  const css = src("styles/onboarding.css").replace(/\/\*[\s\S]*?\*\//g, "");
  /* the page is the window's height, and the stage inside it is a column */
  expect(css).toMatch(/\.onb \{[^}]*(height|min-height): 100dvh/);
  /* the creature's part takes what is left; the acts never shrink or scroll */
  expect(css).toMatch(/\.onb-entry-top \{[^}]*flex: 1 0 auto/);
  expect(css).toMatch(/\.onb-ways \{[^}]*flex: 0 0 auto/);
  /* one width, centred, on a phone and a desktop alike */
  expect(css).toMatch(/\.onb-ways \{[^}]*max-width: var\(--onb-act\)[^}]*align-self: center/);
});

it("asks no model anywhere before home: the first-run files reach only for the account, the count of saves and a save", () => {
  const files = [...readdirSync(resolve(__dirname, "../src/components/onboarding")).map((name) => `components/onboarding/${name}`),
    "pages/Onboarding.tsx", "lib/onboarding-answers.ts", "lib/onboarding-progress.ts", "lib/onboarding-save.ts"];
  const ALLOWED = new Set(["ApiError", "ApiViewer", "ApiInspiration", "CreateInspirationRequest", "createInspiration", "fetchInspirationSnapshot"]);
  for (const file of files) {
    for (const [, names, from] of src(file).matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g)) {
      if (!/\/lib\/api$|^\.\/api$|\/api\/(conversations|principles)/.test(from!)) continue;
      for (const name of names!.split(",").map((part) => part.replace(/^\s*type\s+/, "").trim()).filter(Boolean)) {
        expect(ALLOWED.has(name), `${file} reaches for ${name}, which the first run has never needed`).toBe(true);
      }
    }
    expect(src(file), `${file} starts a chat or a generation`).not.toMatch(/createConversation|sendConversationMessage|refreshTopOfMind/);
  }
});

it("speaks to a first-year: 해요체, none of the words the product does not say, both languages for every line", () => {
  for (const key of FIRST_RUN_KEYS) {
    const korean = (ko as Record<string, string>)[key], english = (en as Record<string, string>)[key];
    expect(korean && english, `${key} is missing in one language`).toBeTruthy();
    expect(korean, `${key}: ${korean}`).not.toMatch(/니다|당신|노트|메모리|간직|영감|코호트/);
    expect(english, `${key}: ${english}`).not.toMatch(/\bnotes?\b|Kept|Could not|Failed to/);
  }
});
