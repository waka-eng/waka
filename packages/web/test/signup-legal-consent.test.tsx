// @vitest-environment jsdom
/**
 * EXPLICIT AGREEMENT AND 18+ CONFIRMATION AT SIGN-UP (2027-01-02).
 *
 * Every sign-up surface (onboarding's RememberScreen, `/login?signup=1`, and
 * standalone SignupForm) requires the person to confirm they are 18 or older
 * and agree to the Terms of Service and Privacy Policy before sending any
 * account-creation request or leaving for Google/Apple. Returning sign-in
 * (`/login`) shows no checkbox and signs in without extra friction.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` (`fetchCurrentViewer`,
 * `fetchSignupAdmission`, `fetchAppleWays`, `signup`, `login`), `components/Companion`
 * (canvas drawing unsupported in jsdom), and `window.open` (no real popup in
 * jsdom). Real `AuthProvider`, `LoginPage`, `RememberScreen`, `SignupForm`,
 * `GoogleSignInButton`, and `LegalConsent` run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchCurrentViewer: vi.fn(async () => null),
  fetchSignupAdmission: vi.fn(async () => ({ mode: "off" })),
  fetchAppleWays: vi.fn(async () => null),
  signup: vi.fn(),
  login: vi.fn(),
}));
vi.mock("../src/components/Companion", () => ({ Companion: () => null }));

import { signup } from "../src/lib/api";
import { AuthProvider } from "../src/lib/auth-context";
import { LEGAL_PRIVACY_VERSION, LEGAL_TERMS_VERSION } from "../src/components/LegalLinks";
import { CreatureStage } from "../src/components/onboarding/CreatureStage";
import { RememberScreen } from "../src/components/onboarding/EntryScreens";
import { t } from "../src/lib/locales";
import LoginPage from "../src/pages/Login";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

const settle = async () => {
  for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("waka.ui.locale", "en-US");
  vi.mocked(signup).mockReset().mockResolvedValue({
    account: { id: "acc-1", email: "new@example.test", onboardingCompletedAt: null, isAdmin: false },
    profile: { id: "prof-1", accountId: "acc-1", type: "human", name: "", preferredLocale: "en-US", publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
    token: "t",
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function renderAt(path: string, locale: "en-US" | "ko-KR" = "en-US") {
  localStorage.setItem("waka.ui.locale", locale);
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/remember" element={<CreatureStage><RememberScreen locale={locale} onBack={() => {}} /></CreatureStage>} />
          <Route path="/" element={<main>HOME</main>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  ));
  await settle();
}

const type = (name: string, value: string) => act(async () => {
  const field = host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
});

it("blocks Google and email sign-up on RememberScreen until the 18+ and terms box is checked, then sends versions", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(window as unknown as Window);
  await renderAt("/remember", "en-US");

  const checkbox = host.querySelector<HTMLInputElement>('input[name="legalAccepted"]')!;
  expect(checkbox.checked).toBe(false);
  expect(host.querySelector("#signup-legal-ai-note")?.textContent).toContain("OpenAI");
  expect(host.querySelector("#signup-legal-ai-note")?.textContent).toContain("Google Gemini");
  expect(checkbox.getAttribute("aria-describedby")).toContain("signup-legal-ai-note");

  const googleBtn = host.querySelector<HTMLButtonElement>(`button[aria-label="${t("en-US", "loginGoogleContinue")}"]`)!;
  await act(async () => { googleBtn.click(); });
  expect(open).not.toHaveBeenCalled();
  expect(host.querySelector("#signup-legal-error")?.textContent).toBe(t("en-US", "signupLegalRequired"));
  expect(document.activeElement).toBe(checkbox);

  await act(async () => { checkbox.click(); });
  expect(host.querySelector("#signup-legal-error")).toBeNull();

  await act(async () => { googleBtn.click(); });
  expect(open).toHaveBeenCalledOnce();
  const openedUrl = new URL(String(open.mock.calls[0]![0]), window.location.origin);
  expect(openedUrl.searchParams.get("legalAccepted")).toBe("1");
  expect(openedUrl.searchParams.get("termsVersion")).toBe(LEGAL_TERMS_VERSION);
  expect(openedUrl.searchParams.get("privacyVersion")).toBe(LEGAL_PRIVACY_VERSION);
});

it("blocks email sign-up until checked, then sends agreedToTerms, attestedAdult, and document versions", async () => {
  await renderAt("/login?signup=1&preferredLocale=ko-KR", "ko-KR");
  await type("email", "student@example.test");
  await type("password", "longenough1");

  const form = host.querySelector<HTMLFormElement>("form")!;
  await act(async () => { form.requestSubmit(); });
  expect(signup).not.toHaveBeenCalled();
  expect(host.querySelector("#signup-legal-error")?.textContent).toBe(t("ko-KR", "signupLegalRequired"));

  const checkbox = host.querySelector<HTMLInputElement>('input[name="legalAccepted"]')!;
  await act(async () => { checkbox.click(); });
  await act(async () => { form.requestSubmit(); });
  await settle();

  expect(signup).toHaveBeenCalledExactlyOnceWith({
    email: "student@example.test",
    password: "longenough1",
    preferredLocale: "ko-KR",
    agreedToTerms: true,
    attestedAdult: true,
    termsVersion: LEGAL_TERMS_VERSION,
    privacyVersion: LEGAL_PRIVACY_VERSION,
  });
});

it("keeps returning sign-in free of the sign-up consent checkbox, and surfaces OAuth legal_consent_required cleanly", async () => {
  await renderAt("/login", "en-US");
  expect(host.querySelector('input[name="legalAccepted"]')).toBeNull();

  act(() => root.unmount());
  root = createRoot(host);
  await renderAt("/login?signup=1&error=legal_consent_required", "ko-KR");
  expect(host.textContent).toContain(t("ko-KR", "signupLegalRequired"));
  expect(host.querySelector('input[name="legalAccepted"]')).not.toBeNull();
});
