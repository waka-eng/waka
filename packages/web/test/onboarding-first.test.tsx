// @vitest-environment jsdom
/**
 * ONBOARDING FIRST, SIGN UP AS ITS LAST BEAT (founder, 2026-11-30).
 *
 * A signed-out visitor lands on onboarding's first screen, whose quiet foot
 * line is the only way to the sign-in beat. The three answers are held on
 * the device (IndexedDB) and nothing is sent before an account exists; once
 * one does, they go up exactly once as the first three inspirations, by
 * their own request ids, and the device copy is cleared only after the
 * server confirmed every one.
 *
 * WHAT THIS MOCKS, AND WHY: `lib/api`, the layer under the pages (no server),
 * and `lib/first-read`, the model's first reading (no model; it never answers);
 * IndexedDB is `fake-indexeddb`, the real store's real code runs against it.
 * The real AuthProvider, RequireAuth, router, Welcome, sign-in beat and the
 * signed-in onboarding page run.
 */
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RequireAuth } from "../src/components/RequireAuth";
import { Welcome } from "../src/components/onboarding/Welcome";
import { createInspiration, fetchCurrentViewer, fetchInspirationSnapshot, login, signup, updateAuthProfile, type ApiViewer } from "../src/lib/api";
import { AuthProvider, useAuth } from "../src/lib/auth-context";
import { HeldAnswersGuard } from "../src/components/HeldAnswersGuard";
import { uploadHeldAnswers } from "../src/lib/held-upload";
import { HELD_FOR_MS, KEEP_FOR_MS, clearHeldAnswers, holdAnswer, pendingKeep, readHeldAnswers, startPendingKeep } from "../src/lib/held-answers";
import { ApiError, fetchInspiration, fetchInspirationSaveRequest } from "../src/lib/api";
import LoginPage from "../src/pages/Login";
import OnboardingPage from "../src/pages/Onboarding";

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
    fetchInspirationSaveRequest: vi.fn(),
    fetchInspiration: vi.fn(),
  };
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
async function render(path: string): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <HeldAnswersGuard />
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
async function holdThree(): Promise<void> {
  for (let index = 0; index < 3; index += 1) {
    await holdAnswer({ index, requestId: `00000000-0000-4000-8000-00000000000${index}`, text: `answer ${index + 1}`, prompt: `question ${index + 1}`, media: [], heldAt: Date.now() });
  }
}
const sentRequestIds = () => vi.mocked(createInspiration).mock.calls.map(([, options]) => options?.requestId);

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  await clearHeldAnswers();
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
    const held = await readHeldAnswers();
    expect(held.map((row) => [row.index, row.text, row.prompt])).toEqual([[0, "The garden is a letter to next spring.", "Tell me one thing that’s stuck with you lately."]]);
    expect(page.textContent).toContain("Tell me about a conversation you keep thinking about.");
  });

  it("keeps held answers, pictures included, across a reload of the tab and resumes at the next question", async () => {
    const picture = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: "image/png" });
    await holdAnswer({ index: 0, requestId: "00000000-0000-4000-8000-000000000000", text: "", prompt: "question 1", media: [{ type: "image", name: "a.png", blob: picture }], heldAt: Date.now() });
    const [row] = await readHeldAnswers();
    expect(row!.media[0]!.blob.type).toBe("image/png");
    expect([...new Uint8Array(await row!.media[0]!.blob.arrayBuffer())]).toEqual([137, 80, 78, 71, 1, 2, 3]);

    const page = await render("/onboarding");
    await settle(400);
    expect(page.textContent).toContain("Tell me about a conversation you keep thinking about.");
  });

  it("after the third answer asks to remember; Not now lets the answers go and returns to the first screen", async () => {
    await holdThree();
    const page = await render("/onboarding");
    await settle(400);
    expect(page.textContent).toContain("Want me to remember this?");
    expect(page.textContent).toContain("I’ll let these go for now.");
    await press("Not now");
    await settle(300);
    expect(page.textContent).toContain("Hi. I’m WAKA.");
    expect(await readHeldAnswers()).toEqual([]);
  });
});

describe("making the account from remember keeps the answers, exactly once", () => {
  it("signs up by email from remember, uploads the three by their own ids, clears the tab, then asks the name", async () => {
    await holdThree();
    vi.mocked(signup).mockImplementation(async () => { current = viewer(); return current; });
    const page = await render("/onboarding");
    await settle(400);
    await press("Use email and password");
    setField('input[name="email"]', "mina@example.test");
    setField('input[name="password"]', "gardenletter");
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    await settle(300);

    expect(signup).toHaveBeenCalledOnce();
    expect(sentRequestIds()).toEqual(["00000000-0000-4000-8000-000000000000", "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"]);
    expect(vi.mocked(createInspiration).mock.calls.map(([input]) => input.prompt)).toEqual(["question 1", "question 2", "question 3"]);
    expect(await readHeldAnswers()).toEqual([]);
    expect(pendingKeep()).toBe(false);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("I’ll remember. What should I call you?");

    /* a reload, or Google's redirect landing back here: nothing is sent again */
    unmount();
    await render("/onboarding");
    await settle(300);
    expect(createInspiration).toHaveBeenCalledTimes(3);
    expect(serverSaves.size).toBe(3);
  });

  it("Google's redirect coming back (a session restored, the keep pending) uploads them; a replay never duplicates", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina" });
    /* the first trip saved two, then the page went away before clearing */
    await createInspiration({ text: "answer 1", kind: "note", source: "app" }, { profile: "prof-1", requestId: "00000000-0000-4000-8000-000000000000" });
    await createInspiration({ text: "answer 2", kind: "note", source: "app" }, { profile: "prof-1", requestId: "00000000-0000-4000-8000-000000000001" });
    await render("/onboarding");
    await settle(300);
    expect(serverSaves.size).toBe(3);
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("a failed upload keeps the answers and a retry finishes with the same ids, past the hour", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina" });
    let failOnce = true;
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    vi.mocked(createInspiration).mockImplementation(async (input, options) => {
      if (options?.requestId?.endsWith("1") && failOnce) { failOnce = false; throw new Error("network"); }
      return accept(input, options);
    });
    const page = await render("/onboarding");
    await settle(300);
    expect(page.textContent).toContain("Your saves didn’t reach WAKA yet. They are still on this device.");
    expect(await readHeldAnswers()).toHaveLength(3);
    /* the upload began, so the hour no longer cuts it off */
    expect(pendingKeep(Date.now() + KEEP_FOR_MS + 60_000)).toBe(true);

    await press("Try again");
    await settle(300);
    expect(sentRequestIds().filter((id) => id.endsWith("1"))).toEqual(["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000001"]);
    expect(serverSaves.size).toBe(3);
    expect(await readHeldAnswers()).toEqual([]);
    expect(page.textContent).toContain("Thinking…");
  });

  it("an account that already existed receives the answers and goes home, not through onboarding", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" });
    const page = await render("/onboarding");
    await settle(300);
    expect(serverSaves.size).toBe(3);
    expect(page.textContent).toContain("HOME");
    expect(pendingKeep()).toBe(false);
  });

  it("a keep not started within the hour carries nothing", async () => {
    startPendingKeep();
    expect(pendingKeep()).toBe(true);
    expect(pendingKeep(Date.now() + KEEP_FOR_MS + 1000)).toBe(false);
  });

  it("an existing account that simply signs in skips onboarding", async () => {
    current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" });
    const page = await render("/onboarding");
    expect(page.textContent).toContain("HOME");
    expect(createInspiration).not.toHaveBeenCalled();
  });
});

describe("a shared device: answers belong to the tab that gave them", () => {
  it("A answers and leaves; B in another tab sees nothing and nothing is uploaded", async () => {
    await holdThree();
    /* B's tab: a new tab id */
    window.sessionStorage.clear();
    expect(await readHeldAnswers()).toEqual([]);
    current = viewer({ name: "" });
    const page = await render("/onboarding");
    await settle(300);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  });

  it("B signing in in the same tab (no keep from remember) clears A's answers and uploads nothing", async () => {
    await holdThree();
    vi.mocked(login).mockImplementation(async () => { current = viewer({ name: "B", done: "2026-01-01T00:00:00.000Z" }); return current; });
    const page = await render("/login");
    await press("Use email and password");
    setField('input[name="email"]', "b@example.test");
    setField('input[name="password"]', "bpassword");
    await act(async () => { page.querySelector<HTMLFormElement>("form")!.requestSubmit(); });
    await flush();
    await settle(300);
    expect(page.textContent).toContain("HOME");
    expect(createInspiration).not.toHaveBeenCalled();
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("a session restored in the tab, a passkey or the first visit (an account simply arriving) clears them", async () => {
    await holdThree();
    current = viewer({ name: "B", done: "2026-01-01T00:00:00.000Z" });
    await render("/");
    await settle(300);
    expect(createInspiration).not.toHaveBeenCalled();
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("an account change after A's session ends clears them, and signing out ends any keep", async () => {
    current = viewer({ name: "A", done: "2026-01-01T00:00:00.000Z" });
    const page = await render("/");
    await settle(100);
    expect(page.textContent).toContain("HOME");
    await holdThree();
    startPendingKeep();
    current = null;
    await act(async () => { window.dispatchEvent(new Event("waka:session-check")); });
    await settle(300);
    expect(await readHeldAnswers()).toEqual([]);
    expect(pendingKeep()).toBe(false);
  });

  it("held answers expire after a day", async () => {
    await holdAnswer({ index: 0, requestId: "00000000-0000-4000-8000-000000000000", text: "old", prompt: "q", media: [], heldAt: Date.now() - HELD_FOR_MS - 1000 });
    await holdAnswer({ index: 1, requestId: "00000000-0000-4000-8000-000000000001", text: "new", prompt: "q", media: [], heldAt: Date.now() });
    expect((await readHeldAnswers()).map((row) => row.text)).toEqual(["new"]);
  });

  it("an error on an ordinary sign in stays on sign in; only the remember round trip returns to it", async () => {
    await holdThree();
    let page = await render("/login?error=oauth_denied");
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    expect(page.textContent).toContain("Use email and password");
    unmount();
    page = await render("/login?error=oauth_denied&returnTo=%2Fonboarding");
    await settle(300);
    expect(page.querySelector("h1")?.textContent).toBe("That didn’t finish. No problem.");
    expect(page.textContent).toContain("Your saves are still here.");
  });
});

describe("never stuck, never twice", () => {
  it("a failed keep offers Start without these, which lets them go and carries on", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer();
    vi.mocked(createInspiration).mockRejectedValue(new Error("network"));
    const page = await render("/onboarding");
    await settle(300);
    expect(button("Try again")).toBeDefined();
    expect(button("Sign out")).toBeDefined();
    await press("Start without these");
    await settle(300);
    expect(await readHeldAnswers()).toEqual([]);
    expect(pendingKeep()).toBe(false);
    expect(page.querySelector("#onboarding-title")?.textContent).toBe("What should I call you?");
  });

  it("Start without these is not offered while the upload is still running normally", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer();
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    const waiting: Array<() => void> = [];
    vi.mocked(createInspiration).mockImplementation((input, options) => new Promise((resolve) => { waiting.push(() => resolve(accept(input, options))); }));
    const page = await render("/onboarding");
    await settle(300);
    expect(page.textContent).toContain("Keeping your saves…");
    expect([...page.querySelectorAll("button")].some((node) => node.textContent === "Start without these")).toBe(false);
    /* let it finish, so nothing runs on into the next case */
    for (let i = 0; i < 3 && waiting.length; i += 1) { await act(async () => { waiting.shift()!(); }); await settle(50); }
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("letting them go mid-upload aborts the request in flight through its signal", async () => {
    await holdThree();
    startPendingKeep();
    let seen: AbortSignal | undefined;
    vi.mocked(createInspiration).mockImplementation((_input, options) => new Promise((_, reject) => {
      seen = options?.signal;
      options?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    const stop = new AbortController();
    const upload = uploadHeldAnswers("prof-1", await readHeldAnswers(), stop.signal);
    await settle(50);
    expect(seen?.aborted).toBe(false);
    stop.abort();
    await expect(upload).rejects.toThrow();
    expect(seen?.aborted).toBe(true);
    expect(createInspiration).toHaveBeenCalledTimes(1);
  });

  it("an account that already existed goes home on Start without these, not back through onboarding", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina", done: "2026-01-01T00:00:00.000Z" });
    vi.mocked(createInspiration).mockRejectedValue(new Error("network"));
    const page = await render("/onboarding");
    await settle(300);
    await press("Start without these");
    await settle(300);
    expect(page.textContent).toContain("HOME");
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("a 409 whose earlier save holds the same words is that save, found; no new save", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina" });
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    vi.mocked(createInspiration).mockImplementation(async (input, options) => {
      if (options?.requestId?.endsWith("0")) throw new ApiError({ status: 409, code: "save_request_conflict", message: "conflict" });
      return accept(input, options);
    });
    vi.mocked(fetchInspirationSaveRequest).mockResolvedValue({ inspirationId: "insp-earlier" } as never);
    vi.mocked(fetchInspiration).mockResolvedValue({ id: "insp-earlier", text: "answer 1", attachments: [] } as never);
    await render("/onboarding");
    await settle(300);
    expect(fetchInspiration).toHaveBeenCalledWith("insp-earlier", { profile: "prof-1" }, expect.anything());
    expect(createInspiration).toHaveBeenCalledTimes(3);
    expect(await readHeldAnswers()).toEqual([]);
  });

  it("a 409 whose earlier save holds different words is never a success: this answer goes under a new id", async () => {
    await holdThree();
    startPendingKeep();
    current = viewer({ name: "Mina" });
    const accept = vi.mocked(createInspiration).getMockImplementation()!;
    vi.mocked(createInspiration).mockImplementation(async (input, options) => {
      if (options?.requestId === "00000000-0000-4000-8000-000000000000") throw new ApiError({ status: 409, code: "save_request_conflict", message: "conflict" });
      return accept(input, options);
    });
    vi.mocked(fetchInspirationSaveRequest).mockResolvedValue({ inspirationId: "insp-other" } as never);
    vi.mocked(fetchInspiration).mockResolvedValue({ id: "insp-other", text: "something else", attachments: [] } as never);
    await render("/onboarding");
    await settle(300);
    const ids = sentRequestIds();
    expect(ids).toHaveLength(4);
    expect(ids[1]).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(vi.mocked(createInspiration).mock.calls[1]![0].text).toBe("answer 1");
    expect(serverSaves.size).toBe(3);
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

