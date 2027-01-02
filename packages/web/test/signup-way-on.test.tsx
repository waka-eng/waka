// @vitest-environment jsdom
/**
 * NO ANSWER IS NEVER THE END OF THE WAY IN (2026-12-28; docs/six-laws.md, Law 2).
 *
 * A dropped connection or a server error at sign-up said "log in to check" on
 * a page with no way to, and turned its button off for good. The press stays
 * now, and the server is what keeps it to one account.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (`signup`, `login`,
 * `fetchCurrentViewer`, `fetchSignupAdmission`), standing in for a server that
 * holds accounts by address and refuses a second one with a 409, as
 * `signupHandler` does (`auth-password.ts`; the lost-answer case is run on the
 * real one by `signup-admission.db.test.ts`), and `components/Companion` (a
 * canvas character jsdom cannot draw). One case
 * stubs `matchMedia`, which says whether there is a mouse. The real AuthProvider, the account
 * page, the sign-up door and their forms run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchCurrentViewer: vi.fn(async () => null),
  fetchSignupAdmission: vi.fn(async () => ({ mode: "off" })),
  signup: vi.fn(), login: vi.fn(),
}));
vi.mock("../src/components/Companion", () => ({ Companion: () => null }));

import { ApiError, login, signup } from "../src/lib/api";
import { AuthProvider } from "../src/lib/auth-context";
import { RememberScreen } from "../src/components/onboarding/EntryScreens";
import { CreatureStage } from "../src/components/onboarding/CreatureStage";
import { t } from "../src/lib/locales";
import LoginPage from "../src/pages/Login";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
const accounts = new Map<string, string>();
let next: Array<"offline" | "lost" | "500" | "crowd" | "hour" | "ok"> = [];
const viewer = (email: string) => ({
  account: { id: email, email, onboardingCompletedAt: null, isAdmin: false },
  profile: { id: `p-${email}`, accountId: email, type: "human", name: "", preferredLocale: "ko-KR" }, token: "t",
}) as unknown as Awaited<ReturnType<typeof signup>>;

beforeEach(() => {
  localStorage.clear(); localStorage.setItem("waka.ui.locale", "ko-KR");
  accounts.clear(); next = [];
  vi.mocked(signup).mockReset().mockImplementation(async ({ email, password }) => {
    const how = next.shift() ?? "ok";
    if (how === "offline") throw new ApiError({ status: 0, message: "network unreachable" });
    if (how === "500") throw new ApiError({ status: 500, message: "HTTP 500" });
    if (how === "crowd") throw new ApiError({ status: 429, message: "busy", code: "signup_busy" });
    if (how === "hour") throw new ApiError({ status: 429, message: "busy", code: "signup_capacity" });
    if (accounts.has(email)) throw new ApiError({ status: 409, message: "exists" });
    accounts.set(email, password);
    if (how === "lost") throw new ApiError({ status: 0, message: "network unreachable" });
    return viewer(email);
  });
  vi.mocked(login).mockReset().mockImplementation(async ({ email, password }) => {
    if (accounts.get(email) !== password) throw new ApiError({ status: 401, message: "no" });
    return viewer(email);
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function mount(path: string) {
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]}><AuthProvider><Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/account" element={<CreatureStage><RememberScreen locale="ko-KR" onNotNow={() => {}} /></CreatureStage>} />
      <Route path="/" element={<main>HOME</main>} />
    </Routes></AuthProvider></MemoryRouter>));
  await settle();
  const byEmail = [...host.querySelectorAll("button")].find((b) => b.textContent === t("ko-KR", "entryUseEmail"));
  if (byEmail && !host.querySelector("input[name=email]")) {
    await act(async () => byEmail.click());
    await settle();
  }
  const legal = host.querySelector<HTMLInputElement>('input[name="legalAccepted"]');
  if (legal && !legal.checked) {
    await act(async () => legal.click());
    await settle();
  }
}
const type = (name: string, value: string) => act(async () => {
  const field = host.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
});
const button = () => host.querySelector<HTMLButtonElement>("form button[type=submit]")!;
const press = async () => { await act(async () => button().click()); await settle(); };
const signedIn = () => localStorage.getItem("waka.auth.seenHere") === "1";

it("offline, then online, then in: the same press, one account", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await mount("/account"); await type("email", "a@example.test"); await type("password", "longenough1");
  next = ["offline", "ok"];
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "loginNetworkError"));
  expect(button().disabled, "the button is off for good").toBe(false);
  await press();
  expect(signedIn()).toBe(true);
  expect(accounts.size).toBe(1);
  expect(login).not.toHaveBeenCalled();
});

it("the account was made and its answer was lost: pressing again is in, not a second account", async () => {
  await mount("/account"); await type("email", "a@example.test"); await type("password", "longenough1");
  next = ["lost"];
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "signupPressAgain"));
  expect(accounts.size).toBe(1);
  await press();
  expect(login).toHaveBeenCalledExactlyOnceWith({ email: "a@example.test", password: "longenough1" });
  expect(signedIn()).toBe(true);
  expect(accounts.size).toBe(1);
});

it("a server error leaves the press open, and the next one makes the account", async () => {
  await mount("/account"); await type("email", "a@example.test"); await type("password", "longenough1");
  next = ["500", "ok"];
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "signupPressAgain"));
  expect(button().disabled).toBe(false);
  await press();
  expect(signedIn()).toBe(true);
  expect(accounts.size).toBe(1);
});

it("an address that was somebody's already is not opened: it offers sign-in, once, and nothing signs in", async () => {
  accounts.set("a@example.test", "somebody-else1");
  await mount("/account"); await type("email", "a@example.test"); await type("password", "longenough1");
  next = ["500"];
  await press(); await press();
  expect(login).toHaveBeenCalledOnce();
  expect(signedIn()).toBe(false);
  expect(host.querySelector("h1")?.textContent).toBe(t("ko-KR", "entryEmailTaken"));
  expect([...host.querySelectorAll("button")].some((b) => b.textContent === t("ko-KR", "entrySignInInstead"))).toBe(true);
});

it("a 409 with nothing unanswered before it never tries the password", async () => {
  accounts.set("a@example.test", "longenough1");
  await mount("/account"); await type("email", "a@example.test"); await type("password", "longenough1");
  await press();
  expect(login).not.toHaveBeenCalled();
  expect(host.querySelector("h1")?.textContent).toBe(t("ko-KR", "entryEmailTaken"));
});

it("the sign-up door carries the address to its sign-in face", async () => {
  accounts.set("a@example.test", "somebody-else1");
  await mount("/login?signup=1&preferredLocale=ko-KR"); await type("email", "a@example.test"); await type("password", "longenough1");
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "signupEmailTaken"));
  await act(async () => host.querySelector<HTMLButtonElement>("#login-switch")!.click());
  expect(host.querySelector<HTMLInputElement>("input[name=password]")?.autocomplete).toBe("current-password");
  expect(host.querySelector<HTMLInputElement>("input[name=email]")?.value).toBe("a@example.test");
});

it("sign-in greets a return only where somebody has signed in before", async () => {
  await mount("/login");
  expect(host.querySelector("h1")?.textContent).toBe(t("ko-KR", "loginWelcomeFirst"));
  act(() => root.unmount()); root = createRoot(host);
  localStorage.setItem("waka.auth.seenHere", "1");
  await act(async () => root.render(<MemoryRouter initialEntries={["/login"]}><AuthProvider><LoginPage /></AuthProvider></MemoryRouter>));
  await settle();
  expect(host.querySelector("h1")?.textContent).toBe(t("ko-KR", "loginWelcome"));
});

it("after a wrong password the caret is back in the password at a desk, and a phone's keyboard stays down", async () => {
  for (const mouse of [true, false]) {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: mouse && /pointer: fine/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await mount("/login");
    const other = [...host.querySelectorAll("button")].find((b) => b.textContent === t("ko-KR", "entryUseEmail"));
    if (other) { await act(async () => other.click()); await settle(); }
    await type("email", "a@example.test"); await type("password", "not-the-one1");
    (document.activeElement as HTMLElement | null)?.blur();
    await press();
    expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "loginInvalidCredentials"));
    const password = host.querySelector("input[name=password]");
    if (mouse) expect(document.activeElement).toBe(password); else expect(document.activeElement).not.toBe(password);
    act(() => root.unmount()); root = createRoot(host);
  }
});

/* January 23 (2026-12-30): 150 people sign up in one hour, most from one program link. */
it("a crowd is said as a crowd, what they typed stays, and the same press gets in, with their invitation", async () => {
  await mount("/login?signup=1&returnTo=%2Fjoin%2FABCDEFGH"); await type("email", "a@example.test"); await type("password", "longenough1");
  next = ["crowd", "hour", "ok"];
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe("지금 가입하는 사람이 많아요. 잠시 뒤 다시 눌러 주세요.");
  expect(host.querySelector<HTMLInputElement>("input[name=email]")?.value).toBe("a@example.test");
  expect(host.querySelector<HTMLInputElement>("input[name=password]")?.value).toBe("longenough1");
  expect(button().disabled).toBe(false);
  await press();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(t("ko-KR", "signupCapacity"));
  await press();
  expect(signedIn()).toBe(true);
  for (const [sent] of vi.mocked(signup).mock.calls) expect(sent.invite).toBe("ABCDEFGH");
});

it("nobody without a link says that they have one", async () => {
  await mount("/login?signup=1&returnTo=%2Fjoin%2F"); await type("email", "a@example.test"); await type("password", "longenough1");
  await press();
  expect(vi.mocked(signup).mock.calls[0]![0]).not.toHaveProperty("invite");
});

it("Google and Apple come back from a crowd saying so, never that signing in cannot be used", async () => {
  for (const code of ["signup_busy", "apple_signup_busy"]) {
    await mount(`/login?error=${code}&returnTo=%2Fjoin%2FABCDEFGH`);
    expect(host.textContent, code).toContain(t("ko-KR", "signupBusy"));
    expect(host.textContent, code).not.toContain(t("ko-KR", "signupVerificationUnavailable"));
    act(() => root.unmount()); root = createRoot(host);
  }
});
