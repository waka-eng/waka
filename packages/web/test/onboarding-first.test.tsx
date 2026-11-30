// @vitest-environment jsdom
/**
 * ONBOARDING FIRST, SIGN UP AS ITS LAST BEAT (founder, 2026-11-30).
 *
 * A signed-out visitor lands on onboarding's first screen, whose quiet foot
 * line is the only way to the sign-in beat. The three answers are held in
 * this page's memory only (`lib/onboarding-answers.ts`): nothing is stored
 * on the device or sent before an account exists. The remember beat's
 * account actions never navigate the page away (email in-page, Google and
 * Apple in a popup), and the answers go up exactly once, only to the account
 * that action returned.
 *
 * WHAT THIS MOCKS, AND WHY: `lib/api`, the layer under the pages (no
 * server); `lib/first-read`, the model's first reading (no model; it never
 * answers); `window.open` (no real popup in jsdom: the page itself stands in
 * for it, so a message can name it as its source); and an `indexedDB`
 * stand-in whose `open` is watched, to hold that nothing is written there.
 * The real AuthProvider, RequireAuth, router, Welcome, sign-in beat, popup
 * listener and the signed-in onboarding page run. `lib/inspiration-media-upload`
 * is replaced so a media upload can fail on demand (no object store).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import { Welcome } from "../src/components/onboarding/Welcome";
import { ApiError, createInspiration, fetchCurrentViewer, fetchInspirationSnapshot, login, signup, updateAuthProfile, type ApiViewer } from "../src/lib/api";
import { AuthProvider, useAuth } from "../src/lib/auth-context";
import { currentKeep, discardHeldAnswers, heldAnswers, heldCount, holdAnswer, keepFor } from "../src/lib/onboarding-answers";
import LoginPage from "../src/pages/Login";
import OnboardingPage from "../src/pages/Onboarding";
import { OnboardingQuestion } from "../src/components/onboarding/OnboardingQuestion";

const indexedDBSeen = vi.hoisted(() => ({ open: vi.fn(), deleteDatabase: vi.fn() }));
Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: indexedDBSeen });

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return {
    ...actual,
    fetchCurrentViewer: vi.fn(),
    signup: vi.fn(),
    login: vi.fn(),
    updateAuthProfile: vi.fn(),
    fetchInspirationSnapshot: vi.fn(),
    fetchInspirationPage: vi.fn(async () => ({ inspirations: [] })),
    createInspiration: vi.fn(),
    fetchFirstVisitConfiguration: vi.fn(async () => ({ enabled: false, passkeys: false })),
    fetchAppleWays: vi.fn(async () => null),
    fetchSignupAdmission: vi.fn(async () => ({ mode: "off" })),
  };
});
const mediaUpload = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/lib/inspiration-media-upload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/inspiration-media-upload")>();
  const { DraftProblem } = await import("../src/lib/draft-problem");
  return { ...actual, uploadInspirationMedia: vi.fn(async (input: Parameters<typeof actual.uploadInspirationMedia>[0]) => {
    if (mediaUpload.fail) throw new DraftProblem("worldComposerUploadFailed");
    return input.media;
  }) };
});
vi.mock("../src/lib/first-read", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/first-read")>(),
  requestFirstRead: vi.fn(() => new Promise(() => undefined)),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function viewer(input: { name?: string; done?: string | null } = {}): ApiViewer {
  return {
    account: { id: "acc-1", email: "mina@example.test", onboardingCompletedAt: input.done ?? null, isAdmin: false },
    profile: { id: "prof-1", accountId: "acc-1", type: "human", name: input.name ?? "", avatarUrl: null,
      preferredLocale: "en-US", publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
  };
}

/* The route main.tsx serves at /onboarding: Welcome signed out, the
   signed-in onboarding behind the guard otherwise. */
function OnboardingRoute(): JSX.Element {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <main>LOADING</main>;
  if (!isAuthenticated) return <Welcome />;
  return <RequireAuth><OnboardingPage /></RequireAuth>;
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let current: ApiViewer | null = null;
let serverSaves = new Map<string, string>();

async function flush(): Promise<void> {
  for (let i = 0; i < 12; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}
async function settle(ms: number): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
  await flush();
}
/* a way for a case to move the page, as MobileShell does */
let goTo: ((to: string) => void) | null = null;
function Mover(): null { const navigate = useNavigate(); goTo = (to) => navigate(to); return null; }
async function render(path: string): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Mover />
          <Routes>
            <Route path="/onboarding" element={<OnboardingRoute />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RequireAuth><main>HOME</main></RequireAuth>} />
            <Route path="/days" element={<RequireAuth><main>DAYS</main></RequireAuth>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );
  });
  await flush();
  return container;
}
function unmount(): void {
  act(() => root?.unmount());
  container?.remove();
  root = null; container = null;
}
function button(label: string): HTMLButtonElement {
  const found = [...container!.querySelectorAll("button")].find((node) => node.textContent?.trim() === label || node.getAttribute("aria-label") === label);
  if (!found) throw new Error(`No control named ${label}: ${container!.textContent}`);
  return found;
}
async function press(label: string): Promise<void> {
  await act(async () => { button(label).click(); });
  await flush();
}
function setField(selector: string, value: string): void {
  const node = container!.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value); node.dispatchEvent(new Event("input", { bubbles: true })); });
}
function holdThree(): void {
  for (let index = 0; index < 3; index += 1) {
    holdAnswer({ index, requestId: `00000000-0000-4000-8000-00000000000${index}`, text: `answer ${index + 1}`, prompt: `question ${index + 1}`, media: [] });
  }
}
const sentRequestIds = () => vi.mocked(createInspiration).mock.calls.map(([, options]) => options?.requestId);

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  discardHeldAnswers();
  indexedDBSeen.open.mockClear();
  mediaUpload.fail = false;
  current = null;
  serverSaves = new Map();
  vi.mocked(fetchCurrentViewer).mockImplementation(async () => current);
  vi.mocked(updateAuthProfile).mockImplementation(async (input) => {
    current = viewer({ name: input.name, done: input.completeOnboarding ? "2026-11-30T00:00:00.000Z" : current?.account.onboardingCompletedAt ?? null });
    return current;
  });
  vi.mocked(fetchInspirationSnapshot).mockImplementation(async () => ({ profileId: "prof-1", total: serverSaves.size, fingerprint: null }));
  /* the server's idempotency: one row per request id, per profile */
  vi.mocked(createInspiration).mockImplementation(async (input, options) => {
    const key = options!.requestId!;
    if (!serverSaves.has(key)) serverSaves.set(key, `insp-${serverSaves.size + 1}`);
    return { id: serverSaves.get(key)!, profileId: "prof-1", text: input.text, kind: input.kind ?? "note", source: "app" } as never;
  });
});
afterEach(() => {
  unmount();
  vi.clearAllMocks();
});

describe("a signed-out visitor", () => {
  it("lands on onboarding's first screen, which carries the only sign-in line", async () => {
    const page = await render("/");
    expect(page.textContent).toContain("Hi. I’m WAKA.");
    expect(page.textContent).toContain("How many things have you saved and never looked at again?");
    expect(button("Begin")).toBeDefined();
    expect(button("Sign in if you have an account")).toBeDefined();
    expect(page.textContent).not.toContain("Create account");
    expect(page.querySelector(".onb-skip"), "Skip on the first screen").toBeNull();
  });

  it("opens the sign-in beat from that line; the foot line and Escape return to the first screen", async () => {
    const page = await render("/onboarding");
    await press("Sign in if you have an account");
    expect(page.querySelector("h1")?.textContent).toBe("Welcome back.");
    expect(page.textContent).toContain("Use email and password");
    expect(page.querySelector(".waka-surface-back"), "a back arrow came back to the corner").toBeNull();
    await press("New here? Begin");
    expect(page.textContent).toContain("Hi. I’m WAKA.");

    await press("Sign in if you have an account");
    expect(page.querySelector("h1")?.textContent).toBe("Welcome back.");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.textContent).toContain("Hi. I’m WAKA.");
  });

  it("keeps nothing in a corner: the language sits just above Begin, Skip under Next", async () => {
    const page = await render("/onboarding");
    const foot = page.querySelector(".onb-intro-foot")!;
    const language = foot.querySelector('[role="radiogroup"]')!;
    expect([...language.querySelectorAll('[role="radio"]')].map((radio) => radio.textContent)).toEqual(["English", "한국어"]);
    expect(language.nextElementSibling?.textContent).toBe("Begin");
    await press("Begin");
    const skip = button("Skip");
    expect(foot.contains(skip), "Skip left the foot").toBe(true);
    expect(skip.previousElementSibling?.textContent).toBe("Next");
  });

  it("answers without an account: the answer is held on the device and nothing is sent", async () => {
    const page = await render("/onboarding");
    await press("Begin");
    await press("Skip");
    await settle(400);
    expect(page.textContent).toContain("Tell me one thing that’s stuck with you lately.");
    await press("Save an inspiration");
    setField("textarea", "The garden is a letter to next spring.");
    await press("Save");
    await settle(2200);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(signup).not.toHaveBeenCalled();
    const held = heldAnswers();
    expect(held.map((row) => [row.index, row.text, row.prompt])).toEqual([[0, "The garden is a letter to next spring.", "Tell me one thing that’s stuck with you lately."]]);
    expect(page.textContent).toContain("Tell me about a conversation you keep thinking about.");
  });

  it("comes back to the next question in the same page; a reload (a fresh page) starts fresh", async () => {
    holdAnswer({ index: 0, requestId: "00000000-0000-4000-8000-000000000000", text: "first", prompt: "question 1", media: [] });
    const page = await render("/onboarding");
    await settle(400);
    expect(page.textContent).toContain("Tell me about a conversation you keep thinking about.");
    /* nothing of it is anywhere a reload could find it */
    expect(Object.keys(window.localStorage).filter((key) => key.includes("held"))).toEqual([]);
    expect(Object.keys(window.sessionStorage).filter((key) => key.includes("held"))).toEqual([]);
    vi.resetModules();
    const fresh = await import("../src/lib/onboarding-answers");
    expect(fresh.heldCount()).toBe(0);
  });

  it("after the third answer asks to remember; Not now lets the answers go and returns to the first screen", async () => {
    holdThree();
    const page = await render("/onboarding");
    await settle(400);
    expect(page.textContent).toContain("Want me to remember this?");
    expect(page.textContent).toContain("I’ll let these go for now.");
    await press("Not now");
    await settle(300);
    expect(page.textContent).toContain("Hi. I’m WAKA.");
    expect(heldCount()).toBe(0);
  });

  it("opening the ordinary sign-in beat lets the answers go", async () => {
    holdThree();
    await render("/login");
    await settle(100);
    expect(heldCount()).toBe(0);
  });
});

describe("making the account on remember keeps the answers, exactly once", () => {
  async function signUpByEmail(page: HTMLDivElement): Promise<void> {
    await press("Use email and password");
    setField('input[name="email"]', "mina@example.test");
    setField('input[name="password"]', "gardenletter");
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    await settle(300);
  }

  it("signs up by email in the page, uploads the three by their own ids to that account, then asks the name", async () => {
    holdThree();
    vi.mocked(signup).mockImplementation(async () => { current = viewer(); return current; });
    const page = await render("/onboarding");
    await settle(400);
    await signUpByEmail(page);

    expect(signup).toHaveBeenCalledOnce();
    expect(sentRequestIds()).toEqual(["00000000-0000-4000-8000-000000000000", "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"]);
    expect(vi.mocked(createInspiration).mock.calls.map(([input, options]) => [input.prompt, options?.profile])).toEqual([["question 1", "prof-1"], ["question 2", "prof-1"], ["question 3", "prof-1"]]);
    expect(heldCount()).toBe(0);
    expect(currentKeep()).toBeNull();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("I’ll remember. What should I call you?");
    unmount();
    await render("/onboarding");
    await settle(300);
    expect(createInspiration).toHaveBeenCalledTimes(3);
    /* nothing of this ever touched IndexedDB */
    expect(indexedDBSeen.open).not.toHaveBeenCalled();
  });

  it("a refused signup ends the keep and keeps the answers in the page", async () => {
    holdThree();
    vi.mocked(signup).mockRejectedValue(new ApiError({ status: 409, message: "taken" }));
    const page = await render("/onboarding");
    await settle(400);
    await signUpByEmail(page);
    expect(currentKeep()).toBeNull();
    expect(page.textContent).toContain("That email already has a WAKA.");
    expect(heldCount()).toBe(3);
  });

  it("Sign in instead signs in in the page and the answers go to that account; it already existed, so home", async () => {
    holdThree();
    vi.mocked(signup).mockRejectedValue(new ApiError({ status: 409, message: "taken" }));
    vi.mocked(login).mockImplementation(async () => { current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" }); return current; });
    const page = await render("/onboarding");
    await settle(400);
    await signUpByEmail(page);
    await press("Sign in instead");
    await settle(300);
    expect(serverSaves.size).toBe(3);
    expect(page.textContent).toContain("HOME");
  });

  it("a session whose profile is not the one the action returned receives nothing and is told so", async () => {
    holdThree();
    keepFor("prof-someone-else");
    current = viewer({ name: "Mina" });
    const page = await render("/onboarding");
    await settle(300);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.textContent).toContain("Your saves didn’t reach WAKA yet.");
    await press("Start without these");
    await settle(300);
    expect(heldCount()).toBe(0);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  });

  it("a failed upload keeps the answers in the page and a retry finishes with the same ids", async () => {
    holdThree();
    keepFor("prof-1");
    current = viewer({ name: "Mina" });
    let failOnce = true;
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    vi.mocked(createInspiration).mockImplementation(async (input, options) => {
      if (options?.requestId?.endsWith("1") && failOnce) { failOnce = false; throw new Error("network"); }
      return accept(input, options);
    });
    const page = await render("/onboarding");
    await settle(300);
    expect(page.textContent).toContain("Your saves didn’t reach WAKA yet.");
    expect(heldCount()).toBe(3);
    await press("Try again");
    await settle(300);
    expect(sentRequestIds()).toEqual([
      "00000000-0000-4000-8000-000000000000",
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
    ]);
    expect(serverSaves.size).toBe(3);
    expect(heldCount()).toBe(0);
    expect(page.textContent).toContain("Thinking…");
  });

  it("a 409 conflict is never a success: the answer goes under a new id, once", async () => {
    holdThree();
    keepFor("prof-1");
    current = viewer({ name: "Mina" });
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    vi.mocked(createInspiration).mockImplementation(async (input, options) => {
      if (options?.requestId === "00000000-0000-4000-8000-000000000000") throw new ApiError({ status: 409, code: "save_request_conflict", message: "conflict" });
      return accept(input, options);
    });
    await render("/onboarding");
    await settle(300);
    const ids = sentRequestIds();
    expect(ids).toHaveLength(4);
    expect(ids[1]).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(serverSaves.size).toBe(3);
  });

  it("an account that simply signs in (no keep) skips onboarding and receives nothing", async () => {
    holdThree();
    current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" });
    const page = await render("/onboarding");
    expect(page.textContent).toContain("HOME");
    expect(createInspiration).not.toHaveBeenCalled();
  });
});

describe("Google and Apple from remember, in a popup", () => {
  let popupMessage: (data: unknown, origin?: string) => Promise<void>;
  beforeEach(() => {
    /* the page stands in for the popup window, so a message can name it */
    vi.spyOn(window, "open").mockImplementation(() => window as unknown as Window);
    popupMessage = async (data, origin = window.location.origin) => {
      await act(async () => { window.dispatchEvent(new MessageEvent("message", { data, origin, source: window })); });
      await flush();
    };
  });
  afterEach(() => { vi.restoreAllMocks(); });

  const attemptOf = () => {
    const url = String(vi.mocked(window.open).mock.calls.at(-1)![0]);
    const returnTo = new URL(url, window.location.origin).searchParams.get("returnTo")!;
    return new URL(returnTo, window.location.origin).searchParams.get("attempt")!;
  };

  it("opens each attempt in its own named window", async () => {
    holdThree();
    await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    expect(String(vi.mocked(window.open).mock.calls[0]![1])).toBe(`waka-auth-${attemptOf()}`);
  });

  it("a new attempt clears what the last one came back with; a later arrival of the same error shows again", async () => {
    holdThree();
    const page = await render("/onboarding?error=oauth_denied");
    await settle(400);
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    await press("Continue with Google");
    expect(page.querySelector("h1")?.textContent).toBe("Want me to remember this?");
    await act(async () => { goTo!("/onboarding?error=oauth_denied"); });
    await settle(200);
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
  });

  it("opens Google in a popup to /auth/done; its message, from this origin and that popup, uploads once to the account", async () => {
    holdThree();
    const page = await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    expect(window.open).toHaveBeenCalledOnce();
    const url = String(vi.mocked(window.open).mock.calls[0]![0]);
    expect(url).toContain("/auth/google/login");
    expect(decodeURIComponent(url)).toContain("returnTo=/auth/done?attempt=");
    expect(currentKeep()?.state).toBe("pending");
    current = viewer();
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() });
    await settle(300);
    expect(serverSaves.size).toBe(3);
    expect(vi.mocked(createInspiration).mock.calls.every(([, options]) => options?.profile === "prof-1")).toBe(true);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("I’ll remember. What should I call you?");
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() });
    await settle(100);
    expect(createInspiration).toHaveBeenCalledTimes(3);
  });

  it("ignores a message from another origin, or for another attempt", async () => {
    holdThree();
    const page = await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    current = viewer();
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() }, "https://evil.example");
    await popupMessage({ type: "waka-auth-done", attempt: "not-this-one" });
    await settle(200);
    expect(fetchCurrentViewer).toHaveBeenCalledTimes(1);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.textContent).toContain("Want me to remember this?");
  });

  it("a cancelled popup ends the keep and says so; a blocked one says the window closed", async () => {
    holdThree();
    const page = await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf(), error: "oauth_denied" });
    expect(currentKeep()).toBeNull();
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    vi.mocked(window.open).mockReturnValue(null);
    await press("Continue with Google");
    expect(page.textContent).toContain("The sign-in window closed. Try again.");
    expect(heldCount()).toBe(3);
  });
});

describe("an account made but not yet answering", () => {
  it("shows the choices on onboarding, and Try again asks for the session again, then uploads", async () => {
    holdThree();
    keepFor("prof-1");
    const page = await render("/onboarding");
    await settle(200);
    expect(page.textContent).toContain("Your saves didn’t reach WAKA yet.");
    current = viewer();
    await press("Try again");
    await settle(400);
    expect(serverSaves.size).toBe(3);
  });
});

describe("the popup's soft close and late answers", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const attempts = () => vi.mocked(window.open).mock.calls.map(([url]) => {
    const returnTo = new URL(String(url), window.location.origin).searchParams.get("returnTo")!;
    return new URL(returnTo, window.location.origin).searchParams.get("attempt")!;
  });
  const broadcast = async (data: unknown) => {
    const channel = new BroadcastChannel("waka-auth-done");
    channel.postMessage(data);
    channel.close();
    await settle(50);
  };

  it("a popup that reads closed is not called closed until three seconds pass with no answer, and a late answer still counts", async () => {
    holdThree();
    const severed = { closed: true } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(severed);
    const page = await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    await settle(1200);
    expect(page.textContent).not.toContain("The sign-in window closed.");
    await settle(2600);
    expect(page.textContent).toContain("The sign-in window closed. Try again.");
    current = viewer();
    await broadcast({ type: "waka-auth-done", attempt: attempts()[0] });
    await settle(300);
    expect(serverSaves.size).toBe(3);
  }, 15_000);

  it("an earlier attempt's answer is still taken after a new attempt starts", async () => {
    holdThree();
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as unknown as Window);
    await render("/onboarding");
    await settle(400);
    await press("Continue with Google");
    await press("Continue with Google");
    const [first, second] = attempts();
    expect(first).not.toBe(second);
    current = viewer();
    await broadcast({ type: "waka-auth-done", attempt: first });
    await settle(300);
    expect(serverSaves.size).toBe(3);
  });
});

describe("the signed-in question holds its words only after the save itself fails ambiguously", () => {
  beforeEach(() => {
    window.localStorage.setItem("waka.onboarding:acc-1", JSON.stringify({ named: true, introSeen: true }));
    current = viewer({ name: "Mina" });
  });
  async function answerOnce(page: HTMLDivElement): Promise<void> {
    await press("Save an inspiration");
    setField("textarea", "The garden is a letter.");
    await press("Save");
    await settle(100);
    void page;
  }

  it("an ambiguous save failure holds the whole answer still until a retry of the same answer settles it", async () => {
    vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 503, message: "unavailable" }));
    const page = await render("/onboarding");
    await settle(300);
    await answerOnce(page);
    expect(page.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    expect(button("Use your voice").disabled, "the voice stayed open over a save that may have landed").toBe(true);
    /* a retry whose media fail never unlocks it */
    mediaUpload.fail = true;
    await press("Save");
    await settle(100);
    expect(page.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    /* the same answer, retried, saves under the same id */
    mediaUpload.fail = false;
    await press("Save");
    await settle(2500);
    expect(sentRequestIds()).toHaveLength(2);
    expect(sentRequestIds()[0]).toBe(sentRequestIds()[1]);
  });

  it("a new question starts unheld, whatever the last one was waiting on", async () => {
    vi.mocked(createInspiration).mockRejectedValue(new ApiError({ status: 503, message: "unavailable" }));
    container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
    const question = (index: number) => <MemoryRouter><OnboardingQuestion locale="en-US" index={index} profileId="prof-1" calling={false} onTouched={() => undefined} onSaved={() => undefined} /></MemoryRouter>;
    await act(async () => { root!.render(question(0)); });
    await flush();
    await press("Save an inspiration");
    setField("textarea", "words");
    await press("Save");
    await settle(100);
    expect(container.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    await act(async () => { root!.render(question(1)); });
    await flush();
    await press("Save an inspiration");
    expect(container.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(false);
  });

  it("a media upload that failed saved nothing, so nothing is held still", async () => {
    mediaUpload.fail = true;
    const page = await render("/onboarding");
    await settle(300);
    await answerOnce(page);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(false);
  });

  it("a definite refusal holds nothing still either", async () => {
    vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({ status: 400, message: "invalid" }));
    const page = await render("/onboarding");
    await settle(300);
    await answerOnce(page);
    expect(page.querySelector<HTMLTextAreaElement>("textarea")!.readOnly).toBe(false);
  });
});

describe("Escape on the sign-in beat", () => {
  it("does nothing in a field, folds the fields first (keeping what was typed), then goes back keeping returnTo", async () => {
    const page = await render("/login?returnTo=%2Fdays");
    await press("Use email and password");
    setField('input[name="email"]', "mina@example.test");
    const email = page.querySelector<HTMLInputElement>('input[name="email"]')!;
    await act(async () => { email.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await flush();
    expect(page.querySelector<HTMLElement>(".onb-unfold")!.hidden).toBe(false);

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.querySelector<HTMLElement>(".onb-unfold")!.hidden).toBe(true);
    await press("Use email and password");
    expect(page.querySelector<HTMLInputElement>('input[name="email"]')!.value).toBe("mina@example.test");
    await press("Fewer options");

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.textContent).toContain("Hi. I’m WAKA.");
    await press("Sign in if you have an account");
    await press("Use email and password");
    expect(page.querySelector("h1")?.textContent).toBe("Welcome back.");
    /* the round trip through the first screen kept where this visit was going */
    vi.mocked(login).mockImplementation(async () => { current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" }); return current; });
    setField('input[name="email"]', "mina@example.test");
    setField('input[name="password"]', "gardenletter");
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    expect(page.textContent).toContain("DAYS");
  });
});

