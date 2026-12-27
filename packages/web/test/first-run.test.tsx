// @vitest-environment jsdom
/**
 * THE FIRST RUN, WALKED (2026-12-27). Founder: "onboarding도 더 공감되고 이쁘고
 * 좋게 만들 수 있으면 고쳐봐"; "saving inspirations is easy and fun"; "Every
 * single text and design component must earn its place".
 *
 * What the first two minutes are now, and what this holds:
 *
 *   the hello      one line a first-year recognises as their own habit, one
 *                  line of what leaving things here does, one act; sign-in
 *                  one press away
 *   the first ask  one question and three things a person already has; a
 *                  press saves nothing and sends nothing
 *   no model call  nothing on the way to the first save asks a model
 *   in reach       the hello's one act is on the first screen without
 *                  scrolling. jsdom lays nothing out, so this holds the
 *                  structure that makes it so, and the numbers were MEASURED
 *                  in a browser on the built app, 2026-12-27:
 *                    390x760   pebble 596..652, page height 760, centre 195
 *                    1440x900  pebble 736..792, page height 900, centre 720
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The hello and the first ask
 * are rendered as shipped; `fetch` is spied on only to show it is never
 * called; the stylesheet, the sources and the two catalogues are read as text.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FirstAsk } from "../src/components/onboarding/FirstAsk";
import { OnboardingIntro } from "../src/components/onboarding/OnboardingIntro";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

const src = (path: string) => readFileSync(resolve(__dirname, "../src", path), "utf8");
const FIRST_RUN_KEYS = ["onboardingHello", "onboardingPromise", "onboardingBegin", "worldEmptyAsk", "firstAskShot", "firstAskHeard",
  "firstAskThought", "firstAskHeardLine", "firstAskThoughtLine", "firstSaveLine", "worldImportAsk"] as const;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it("says hello in one line a stranger recognises, with one act and sign-in one press away", async () => {
  const done = vi.fn(), signIn = vi.fn();
  await act(async () => root.render(<OnboardingIntro locale="ko-KR" onDone={done} welcome={{ onLocale: () => undefined, onSignIn: signIn }} />));
  expect(host.querySelector(".onb-say h1")?.textContent).toBe("캡처해 두고 잊어버린 것들, 있죠?");
  expect(host.querySelector(".onb-say .onb-say-note")?.textContent).toBe("저한테 주세요. 서로 이어 볼게요.");
  /* one solid act; everything else is the quiet line */
  expect(host.querySelectorAll(".onb-peb")).toHaveLength(1);
  const quiet = [...host.querySelectorAll<HTMLButtonElement>(".onb-quiet")];
  expect(quiet.map((word) => word.textContent)).toEqual(["로그인", "English"]);
  await act(async () => quiet[0]!.click());
  expect(signIn, "a returning person is more than one press from sign-in").toHaveBeenCalledTimes(1);
  await act(async () => host.querySelector<HTMLButtonElement>(".onb-peb")!.click());
  expect(done).toHaveBeenCalledTimes(1);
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

it("asks one question with three things a person already has, in both languages", async () => {
  for (const [locale, words] of [["ko-KR", ["캡처한 것", "누가 한 말", "내 생각"]], ["en-US", ["A screenshot", "Words I heard", "A thought"]]] as const) {
    await act(async () => root.render(<FirstAsk key={locale} locale={locale} onShot={() => undefined} onWrite={() => undefined} />));
    expect([...host.querySelectorAll("[data-first-door]")].map((door) => door.textContent)).toEqual(words);
    expect(host.querySelectorAll(".jar-char-bubble-reading")).toHaveLength(1);
  }
});

it("makes no request on the way to the first save: a foot word only changes the question and the caret", async () => {
  const fetched = vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new Error("the first ask called the network"); });
  const shot = vi.fn(), write = vi.fn();
  await act(async () => root.render(<FirstAsk locale="en-US" onShot={shot} onWrite={write} />));
  const door = (name: string) => host.querySelector<HTMLButtonElement>(`[data-first-door="${name}"]`)!;
  await act(async () => door("shot").click());
  expect(shot).toHaveBeenCalledTimes(1);
  expect(host.querySelector(".jar-char-bubble-reading")?.textContent).toBe("What keeps coming back to you lately?");
  await act(async () => door("thought").click());
  expect(write).toHaveBeenCalledTimes(1);
  expect(host.querySelector(".jar-char-bubble-reading")?.textContent).toBe("What’s the thought?");
  expect(host.querySelector("[data-first-door]"), "the foot words stayed under a question with one answer").toBeNull();
  expect(fetched, "a press on the first ask made a request").not.toHaveBeenCalled();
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
    expect(src(file), `${file} starts a chat or a generation`).not.toMatch(/createConversation|sendConversationMessage|requestFirstRead|refreshTopOfMind/);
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
