// @vitest-environment jsdom
/**
 * A RELOAD MID-ONBOARDING SAYS WHAT IT LOST (journeys audit M4b, 2026-12-06).
 *
 * The three answers live only in the page's memory and never touch the
 * device. A reload used to restart the intro without a word. Now one bare
 * marker, with nothing of the answers in it, tells the next load to say so,
 * once, with a one-press way to start again (Law 2).
 *
 * WHAT THIS MOCKS, AND WHY: `lib/auth-context`'s `useAuth`, because the
 * signed-out screen only reads `refresh` from it and a real provider would
 * fetch a viewer this test has no use for. A reload is stood in for by
 * `vi.resetModules()`, which drops the page's memory exactly as a reload
 * does while sessionStorage stays, as it does in a real tab. Left real: the
 * answers module, the screen, the copy and the button, which the test
 * presses (Law 8).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth-context", () => ({ useAuth: () => ({ refresh: async () => {} }) }));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function load(): Promise<HTMLDivElement> {
  const { Welcome } = await import("../src/components/onboarding/Welcome");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root!.render(<MemoryRouter initialEntries={["/onboarding"]}><Welcome /></MemoryRouter>); });
  return container;
}

beforeEach(() => { vi.resetModules(); window.sessionStorage.clear(); window.localStorage.setItem("waka.locale", "en-US"); });
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; container = null; });

describe("a reload mid-onboarding", () => {
  it("keeps nothing of the answers, only that there were some", async () => {
    const answers = await import("../src/lib/onboarding-answers");
    answers.holdAnswer({ index: 0, requestId: "r-1", text: "slow mornings over the right rooms", prompt: "q", media: [] } as never);
    const kept = Object.keys(window.sessionStorage).map((key) => `${key}=${window.sessionStorage.getItem(key)}`).join(" ");
    expect(kept).not.toContain("slow mornings");
    expect(answers.answersLostOnReload()).toBe(false);
  });

  it("says the answers were lost, once, and Start again goes to the first screen", async () => {
    (await import("../src/lib/onboarding-answers")).holdAnswer({ index: 0, requestId: "r-1", text: "an answer", prompt: "q", media: [] } as never);
    vi.resetModules();
    const page = await load();
    expect(page.querySelector("[role=alert]")?.textContent).toContain("your answers went with it");
    const again = [...page.querySelectorAll("button")].find((node) => node.textContent?.trim() === "Start again");
    expect(again).toBeTruthy();
    act(() => { again!.click(); });
    expect(page.querySelector("[role=alert]")).toBeNull();
    expect(page.textContent).not.toContain("your answers went with it");

    act(() => root!.unmount()); container!.remove();
    vi.resetModules();
    const next = await load();
    expect(next.textContent).not.toContain("your answers went with it");
  });

  it("is silent on a first visit and after Not now lets the answers go", async () => {
    const answers = await import("../src/lib/onboarding-answers");
    answers.holdAnswer({ index: 0, requestId: "r-1", text: "an answer", prompt: "q", media: [] } as never);
    answers.discardHeldAnswers();
    vi.resetModules();
    const page = await load();
    expect(page.textContent).not.toContain("your answers went with it");
  });
});
