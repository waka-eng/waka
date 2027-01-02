// @vitest-environment jsdom
/**
 * THE INTRO, THEN THE ACCOUNT, THEN HOME (founder, 2026-12-14, reversing
 * 2026-11-30's "sign up as its last beat"; and 2026-12-15, "we should just
 * not ask for the things": the first saves are asked for at home).
 *
 * A signed-out visitor lands on onboarding's first screen, whose quiet foot
 * line is the only way to the sign-in beat. Passing the intro leads straight
 * to the account screen: no question is asked and nothing is saved, held or
 * sent before an account exists. The account actions never navigate the
 * page away (email in-page, Google and Apple in a popup). Once the account
 * exists the signed-in onboarding asks the name, then goes home, without
 * showing the intro a second time and without asking anything else.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`, the layer under the pages
 * (no server); `window.open` (no real popup in jsdom: the page itself stands in
 * for it, so a message can name it as its source); and an `indexedDB`
 * stand-in whose `open` is watched, to hold that nothing is written there.
 * The real AuthProvider, RequireAuth, router, Welcome, sign-in beat, popup
 * listener and the signed-in onboarding page run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import { Welcome } from "../src/components/onboarding/Welcome";
import { ApiError, createInspiration, fetchCurrentViewer, fetchInspirationSnapshot, login, signup, updateAuthProfile, type ApiViewer } from "../src/lib/api";
import { AuthProvider, useAuth } from "../src/lib/auth-context";
import { currentKeep, discardHeldAnswers, heldCount, keepFor } from "../src/lib/onboarding-answers";
import LoginPage from "../src/pages/Login";
import OnboardingPage from "../src/pages/Onboarding";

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
            <Route path="/week" element={<RequireAuth cohortPlace><main>WEEK</main></RequireAuth>} />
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
const atHome = () => Boolean(container?.textContent?.includes("HOME"));
function acceptLegal(): void {
  const box = container!.querySelector<HTMLInputElement>('input[name="legalAccepted"]');
  if (box && !box.checked) act(() => { box.click(); });
}
async function until(reached: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  while (!reached() && Date.now() < end) await settle(50);
}
async function passIntro(first: string): Promise<void> {
  for (const label of [first, "Next", "Next", "Start"]) await press(label);
  await settle(700);
}
/* the intro's own way in: the creature hops to that page's place first */
async function toSignIn(): Promise<void> { await press("Sign in"); await settle(700); }
const ACCOUNT_ASK = "First, make an account.";
/* from the first screen through the intro to the account screen */
async function toAccount(path = "/onboarding"): Promise<HTMLDivElement> {
  const page = await render(path);
  /* THE FOUR STEPS (founder, 2027-01-01, "Please bring it back"; REPLACES the one page of 2026-12-26), then WAKA hops to the next page's place */
  await passIntro("Begin");
  return page;
}
/* the signed-in onboarding's name, then home */
async function name(page: HTMLDivElement): Promise<void> {
  setField('input[name="name"]', "Mina");
  await act(async () => { page.querySelector<HTMLFormElement>("form.onb-ways")!.requestSubmit(); });
  await flush();
  await settle(400);
}

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  discardHeldAnswers();
  indexedDBSeen.open.mockClear();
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
    expect(page.textContent).toContain("But I never did.");
    expect(page.textContent).toContain("But I never did.");
    expect(button("Begin")).toBeDefined();
    expect(button("Sign in")).toBeDefined();
    expect(page.textContent).not.toContain("Create account");
    expect(page.querySelector(".onb-say")?.textContent).toBe("I’ll look at it later.");
    expect(page.querySelector("h1")?.textContent).toBe("But I never did.");
    expect(page.querySelector(".onb-say .onb-say-note")).toBeNull();
    expect(page.querySelectorAll("h1")).toHaveLength(1);
    expect(page.querySelector("[data-skip]"), "Skip beside Sign in").toBeNull();
    expect(page.querySelectorAll(".onb-dot")).toHaveLength(4);
  });

  it("opens the sign-in beat from that line; the foot line and Escape return to the first screen", async () => {
    const page = await render("/onboarding");
    await toSignIn();
    /* nobody has signed in on this browser (2026-12-28) */
    expect(page.querySelector("h1")?.textContent).toBe("Welcome.");
    expect(button("Use email")).toBeDefined();
    /* the same frame as the hello (2026-12-26): Google is the one act, then
       one quiet line, then the fine print's row */
    expect([...page.querySelector(".onb-ways")!.children].map((row) => row.className.split(" ").slice(0, 2).join(" ")))
      .toEqual(["onb-peb onb-peb--lit", "onb-foot-line", "onb-fine"]);
    expect([...page.querySelectorAll(".onb-foot-line button")].map((choice) => choice.textContent)).toEqual(["Use email", "I’m new here"]);
    expect(page.querySelector(".waka-surface-back"), "a back arrow came back to the corner").toBeNull();
    await press("I’m new here");
    expect(page.textContent).toContain("But I never did.");

    await toSignIn();
    /* nobody has signed in on this browser (2026-12-28) */
    expect(page.querySelector("h1")?.textContent).toBe("Welcome.");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.textContent).toContain("But I never did.");
  });

  it("keeps nothing in a corner: Sign in and the other language share one line under Begin", async () => {
    const page = await render("/onboarding");
    const foot = page.querySelector(".onb-ways")!;
    const line = foot.querySelector(".onb-foot-line")!;
    expect([...line.querySelectorAll("button")].map((choice) => choice.textContent)).toEqual(["Sign in", "한국어"]);
    expect(line.previousElementSibling?.textContent).toBe("Begin");
    /* the intro's dots over the three rows every page has (2026-12-26, one skeleton): the
       pebble, the one quiet line, and the fine print's row, kept though empty here */
    expect([...foot.children].map((row) => row.className)).toEqual(["onb-dots", "onb-peb onb-peb--lit", "onb-foot-line", "onb-fine"]);
    await act(async () => { line.querySelector<HTMLButtonElement>('[lang="ko-KR"]')!.click(); });
    await flush();
    expect([...foot.querySelectorAll(".onb-foot-line button")].map((choice) => choice.textContent)).toEqual(["로그인", "English"]);
    await act(async () => { foot.querySelector<HTMLButtonElement>('.onb-foot-line [lang="en-US"]')!.click(); });
    await flush();
    /* the account page wears the same three rows */
    await passIntro("Begin");
    const ways = page.querySelector(".onb-ways")!;
    expect([...ways.children].map((row) => row.className.split(" ")[0])).toEqual(["onb-peb", "onb-foot-line", "onb-fine"]);
    expect([...ways.querySelectorAll(".onb-foot-line button")].map((choice) => choice.textContent)).toEqual(["Use email", "Back"]);
    expect(ways.querySelector(".onb-fine .waka-legal-links"), "the legal links left the account page").not.toBeNull();
  });

  it("passes the intro straight to the account screen: no question, nothing saved or held", async () => {
    const page = await toAccount();
    expect(page.querySelector("h1")?.textContent).toBe(ACCOUNT_ASK);
    expect(page.textContent).not.toContain("Tell me one thing that’s stuck with you lately.");
    expect(page.querySelector("textarea")).toBeNull();
    expect(createInspiration).not.toHaveBeenCalled();
    expect(signup).not.toHaveBeenCalled();
    expect(heldCount()).toBe(0);
    /* the only thing kept is that the intro was seen, in this tab's session */
    expect(Object.keys(window.localStorage)).toEqual([]);
    expect(Object.entries(window.sessionStorage)).toEqual([["waka.onboarding.intro-before-account", "1"]]);
  });

  it("Back on the account screen returns to the first screen", async () => {
    const page = await toAccount();
    expect(page.textContent).not.toContain("Nothing is kept until you make one."); /* Law 4: the way back explains nothing */
    /* ONE WAY BACK ON EACH STEP (2026-12-29): with email open there were two, "Back" and "Not now". */
    const backs = () => [...page.querySelectorAll(".onb-foot-line button")].map((choice) => choice.textContent);
    await press("Use email");
    expect(backs()).toEqual(["Back"]);
    await press("Back");
    expect(backs()).toEqual(["Use email", "Back"]);
    await press("Back");
    await settle(300);
    expect(page.textContent).toContain("But I never did.");
  });
});

describe("making the account, then home", () => {
  async function signUpByEmail(page: HTMLDivElement): Promise<void> {
    await press("Use email");
    setField('input[name="email"]', "mina@example.test");
    setField('input[name="password"]', "gardenletter");
    acceptLegal();
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    await settle(300);
  }

  it("signs up by email in the page, then asks the name and goes home, without the intro again or any question", async () => {
    vi.mocked(signup).mockImplementation(async () => { current = viewer(); return current; });
    const page = await toAccount();
    await signUpByEmail(page);

    expect(signup).toHaveBeenCalledOnce();
    expect(createInspiration).not.toHaveBeenCalled();
    expect(currentKeep()).toBeNull();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
    await name(page);
    expect(page.textContent).not.toContain("But I never did.");
    expect(page.querySelector("textarea"), "a question came back").toBeNull();
    await until(atHome);
    expect(page.textContent).toContain("HOME");
    /* REPLACES the call with the name alone (2026-12-29): it says whose name it is too, here and below. */
    expect(updateAuthProfile).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Mina", completeOnboarding: true }), "prof-1");
    expect(updateAuthProfile, "the name and the stamp are one request (2026-12-30)").toHaveBeenCalledTimes(1);
    expect(createInspiration).not.toHaveBeenCalled();
    /* nothing of this ever touched IndexedDB */
    expect(indexedDBSeen.open).not.toHaveBeenCalled();
  });

  it("a refusal of that one request keeps the name in its field, says so, and Continue asks again", async () => {
    vi.mocked(signup).mockImplementation(async () => { current = viewer(); return current; });
    const page = await toAccount();
    await signUpByEmail(page);
    vi.mocked(updateAuthProfile).mockRejectedValueOnce(new Error("down"));
    await name(page);
    await until(() => Boolean(page.querySelector('[role="alert"]')));
    expect(atHome()).toBe(false);
    expect(page.querySelector<HTMLInputElement>(".onb-well")!.value).toBe("Mina");
    await name(page);
    await until(atHome);
    expect(updateAuthProfile).toHaveBeenCalledTimes(2);
  });

  it("shows the intro after the name when it was not seen before the account", async () => {
    current = viewer();
    const page = await render("/onboarding");
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
    await name(page);
    expect(page.textContent).toContain("But I never did.");
    expect(updateAuthProfile).not.toHaveBeenCalledWith(expect.objectContaining({ completeOnboarding: true }), "prof-1");
    await passIntro("Next");
    await until(atHome);
    expect(page.textContent).toContain("HOME");
    expect(updateAuthProfile).toHaveBeenLastCalledWith(expect.objectContaining({ completeOnboarding: true }), "prof-1");
    expect(createInspiration).not.toHaveBeenCalled();
  });

  it("a refused signup ends the keep and stays on the account screen", async () => {
    vi.mocked(signup).mockRejectedValue(new ApiError({ status: 409, message: "taken" }));
    const page = await toAccount();
    await signUpByEmail(page);
    expect(currentKeep()).toBeNull();
    expect(page.textContent).toContain("That email already has a WAKA.");
    expect(createInspiration).not.toHaveBeenCalled();
  });

  it("Sign in instead signs in in the page; the account already existed, so home", async () => {
    vi.mocked(signup).mockRejectedValue(new ApiError({ status: 409, message: "taken" }));
    vi.mocked(login).mockImplementation(async () => { current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" }); return current; });
    const page = await toAccount();
    await signUpByEmail(page);
    await press("Sign in instead");
    await settle(300);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.textContent).toContain("HOME");
  });

  it("a cohort student who came in by the join link is not sent through onboarding to reach the week; elsewhere they are", async () => {
    current = viewer({ name: "지민 Jimin", done: null });
    expect((await render("/week")).textContent).toContain("WEEK");
    unmount();
    expect((await render("/days")).textContent).not.toContain("DAYS");
  });

  it("an account that simply signs in (no keep) skips onboarding and receives nothing", async () => {
    current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" });
    const page = await render("/onboarding");
    expect(page.textContent).toContain("HOME");
    expect(createInspiration).not.toHaveBeenCalled();
  });
});

describe("Google and Apple from the account screen, in a popup", () => {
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
    await toAccount();
    acceptLegal();
    await press("Continue with Google");
    expect(String(vi.mocked(window.open).mock.calls[0]![1])).toBe(`waka-auth-${attemptOf()}`);
  });

  it("a new attempt clears what the last one came back with; a later arrival of the same error shows again", async () => {
    const page = await toAccount("/onboarding?error=oauth_denied");
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    acceptLegal();
    await press("Continue with Google");
    expect(page.querySelector("h1")?.textContent).toBe(ACCOUNT_ASK);
    await act(async () => { goTo!("/onboarding?error=oauth_denied"); });
    await settle(200);
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
  });

  /* THE NAME GOOGLE GAVE IS NOT ASKED AGAIN (founder, 2026-12-15): the
     intro was seen before the account, so a named Google account lands home. */
  it("takes a Google account that came with a name straight home: no name screen", async () => {
    const page = await toAccount();
    acceptLegal();
    await press("Continue with Google");
    current = viewer({ name: "Mina" });
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() });
    await until(atHome);
    expect(page.textContent).toContain("HOME");
    expect(page.textContent).not.toContain("What should I call you?");
    expect(updateAuthProfile).toHaveBeenCalledWith(expect.objectContaining({ name: "Mina", completeOnboarding: true }), "prof-1");
  });

  it("opens Google in a popup to /auth/done; its message, from this origin and that popup, reaches the signed-in onboarding once", async () => {
    const page = await toAccount();
    acceptLegal();
    await press("Continue with Google");
    expect(window.open).toHaveBeenCalledOnce();
    const url = String(vi.mocked(window.open).mock.calls[0]![0]);
    expect(url).toContain("/auth/google/login");
    expect(url).toContain("legalAccepted=1");
    expect(decodeURIComponent(url)).toContain("returnTo=/auth/done?attempt=");
    expect(currentKeep()?.state).toBe("pending");
    current = viewer();
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() });
    await settle(300);
    expect(currentKeep()).toBeNull();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
    const asked = vi.mocked(fetchCurrentViewer).mock.calls.length;
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() });
    await settle(100);
    expect(vi.mocked(fetchCurrentViewer).mock.calls.length, "a second message for the same attempt asked again").toBe(asked);
    await name(page);
    await until(atHome);
    expect(page.textContent).toContain("HOME");
    expect(createInspiration).not.toHaveBeenCalled();
  });

  it("ignores a message from another origin, or for another attempt", async () => {
    const page = await toAccount();
    acceptLegal();
    await press("Continue with Google");
    current = viewer();
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf() }, "https://evil.example");
    await popupMessage({ type: "waka-auth-done", attempt: "not-this-one" });
    await settle(200);
    expect(fetchCurrentViewer).toHaveBeenCalledTimes(1);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.textContent).toContain(ACCOUNT_ASK);
  });

  it("a cancelled popup ends the keep and says so; a blocked one says the window closed", async () => {
    const page = await toAccount();
    acceptLegal();
    await press("Continue with Google");
    await popupMessage({ type: "waka-auth-done", attempt: attemptOf(), error: "oauth_denied" });
    expect(currentKeep()).toBeNull();
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    vi.mocked(window.open).mockReturnValue(null);
    await press("Continue with Google");
    expect(page.textContent).toContain("The sign-in window closed. Try again.");
  });
});

describe("an account made but not yet answering", () => {
  it("shows the choices on onboarding, and Try again asks for the session again, then asks the name", async () => {
    keepFor("prof-1");
    const page = await render("/onboarding");
    await settle(200);
    expect(page.textContent).toContain("WAKA couldn’t confirm your account yet.");
    current = viewer();
    await press("Try again");
    await settle(400);
    expect(currentKeep()).toBeNull();
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  });

  it("Start over ends the keep and returns to the first screen", async () => {
    keepFor("prof-1");
    const page = await render("/onboarding");
    await settle(200);
    await press("Start over");
    await settle(200);
    expect(currentKeep()).toBeNull();
    expect(page.textContent).toContain("But I never did.");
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
    const severed = { closed: true } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(severed);
    const page = await toAccount();
    const box = page.querySelector<HTMLInputElement>('input[name="legalAccepted"]')!;
    act(() => { box.click(); });
    await press("Continue with Google");
    await settle(1200);
    expect(page.textContent).not.toContain("The sign-in window closed.");
    await settle(2600);
    expect(page.textContent).toContain("The sign-in window closed. Try again.");
    current = viewer();
    await broadcast({ type: "waka-auth-done", attempt: attempts()[0] });
    await settle(300);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  }, 15_000);

  it("an earlier attempt's answer is still taken after a new attempt starts", async () => {
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as unknown as Window);
    const page = await toAccount();
    const box = page.querySelector<HTMLInputElement>('input[name="legalAccepted"]')!;
    act(() => { box.click(); });
    await press("Continue with Google");
    await press("Continue with Google");
    const [first, second] = attempts();
    expect(first).not.toBe(second);
    current = viewer();
    await broadcast({ type: "waka-auth-done", attempt: first });
    await settle(300);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  });
});

describe("Escape on the sign-in beat", () => {
  it("does nothing in a field, folds the fields first (keeping what was typed), then goes back keeping returnTo", async () => {
    const page = await render("/login?returnTo=%2Fdays");
    await press("Use email");
    setField('input[name="email"]', "mina@example.test");
    const email = page.querySelector<HTMLInputElement>('input[name="email"]')!;
    await act(async () => { email.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await flush();
    expect(page.querySelector<HTMLElement>(".onb-unfold")!.hidden).toBe(false);

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.querySelector<HTMLElement>(".onb-unfold")!.hidden).toBe(true);
    await press("Use email");
    expect(page.querySelector<HTMLInputElement>('input[name="email"]')!.value).toBe("mina@example.test");
    await press("Back");

    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    await flush();
    expect(page.textContent).toContain("But I never did.");
    await toSignIn();
    await press("Use email");
    /* nobody has signed in on this browser (2026-12-28) */
    expect(page.querySelector("h1")?.textContent).toBe("Welcome.");
    /* the round trip through the first screen kept where this visit was going */
    vi.mocked(login).mockImplementation(async () => { current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" }); return current; });
    setField('input[name="email"]', "mina@example.test");
    setField('input[name="password"]', "gardenletter");
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    expect(page.textContent).toContain("DAYS");
  });
});

