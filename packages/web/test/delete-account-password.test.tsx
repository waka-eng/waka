// @vitest-environment jsdom
/**
 * DELETING THE ACCOUNT ASKS FOR THE PASSWORD AGAIN (compliance gap G17).
 *
 * On the Delete account page an account that signs in with a password types
 * it before the second press can be made; the press carries it; a wrong one
 * is said in the reader's language and deletes nothing. An account with no
 * password sees no field. If the page could not learn which it is, the
 * server's own "password required" brings the field.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` answers `GET /api/auth/me`
 * (whether there is a password), and `onDeleteAccount` is the page's own
 * prop, a recorded fake standing for the request. The introductions client
 * (`lib/api/introductions`) answers "not offered" so its read never reaches
 * `fetch`. The panel and the
 * catalogue are real.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SettingsPanel, type SettingsPanelProps } from "../src/components/SettingsPanel";
import { ApiError } from "../src/lib/api/http";

vi.mock("../src/lib/api/introductions", () => ({
  fetchIntroductions: vi.fn(async () => ({ available: false, consent: { enabled: false, answered: false }, offerConsent: false, introduction: null })),
  setIntroductionConsent: vi.fn(async () => undefined),
}));

let host: HTMLDivElement;
let root: Root;
const base: SettingsPanelProps = {
  locale: "ko-KR", email: "someone@example.test", name: "지민", onName: () => undefined, onLocale: () => undefined,
  nameBusy: false, localeBusy: false, failed: false, onSignOut: () => undefined, onDeleteAccount: async () => undefined, onClose: () => undefined,
};
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

const whoAmI = (hasPassword: boolean | "unreachable", withApple?: boolean) => vi.stubGlobal("fetch", vi.fn(async () => {
  if (hasPassword === "unreachable") throw new TypeError("offline");
  return new Response(JSON.stringify({ account: { id: "a", email: "someone@example.test", onboardingCompletedAt: null, isAdmin: false, hasPassword, withApple }, profile: { id: "p", accountId: "a", type: "human", name: "지민" } }));
}));
const press = async (selector: string) => { await act(async () => host.querySelector<HTMLButtonElement>(selector)!.click()); };
/** Settings → Account → Delete account → the first press. */
async function openConfirm(props: Partial<SettingsPanelProps>) {
  await act(async () => root.render(<SettingsPanel {...base} {...props} />));
  await press('button[data-settings-target="account"]');
  await press('button[data-settings-target="danger"]');
  await act(async () => { await Promise.resolve(); });
  await press('.waka-settings-list > button[data-settings-commit]');
}
const field = () => host.querySelector<HTMLInputElement>('input[type="password"]');
const commit = () => host.querySelector<HTMLButtonElement>('.waka-settings-pair > button[data-settings-commit]')!;
async function type(value: string) {
  const input = field()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it.each([["ko-KR", "현재 비밀번호", "현재 비밀번호가 맞지 않아요."], ["en-US", "Current password", "Your current password is incorrect."]] as const)(
  "%s: the password is typed before the second press, sent with it, and a wrong one is said", async (locale, label, wrong) => {
    whoAmI(true);
    const sent: Array<string | undefined> = [];
    await openConfirm({ locale, onDeleteAccount: async (password) => { sent.push(password); if (password !== "right-one") throw new ApiError({ status: 403, code: "incorrect_current_password", message: "x" }); } });
    expect(field()!.closest("label")!.textContent).toBe(label);
    expect(field()!.autocomplete).toBe("current-password");
    expect(commit().disabled, "the act is offered before the password is typed").toBe(true);
    await act(async () => commit().click());
    expect(sent).toEqual([]);

    await type("wrong-one");
    expect(commit().disabled).toBe(false);
    await press('.waka-settings-pair > button[data-settings-commit]');
    expect(sent).toEqual(["wrong-one"]);
    expect(host.querySelector('[role="alert"]')!.textContent).toBe(wrong);
    expect(field()!.value, "the wrong password is cleared for the next try").toBe("");
    expect(commit().disabled).toBe(true);

    await type("right-one");
    await press('.waka-settings-pair > button[data-settings-commit]');
    expect(sent).toEqual(["wrong-one", "right-one"]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

it("an account with no password sees no field, and the second press deletes", async () => {
  whoAmI(false);
  const sent: Array<string | undefined> = [];
  await openConfirm({ onDeleteAccount: async (password) => { sent.push(password); } });
  expect(field()).toBeNull();
  await press('.waka-settings-pair > button[data-settings-commit]');
  expect(sent).toEqual([undefined]);
});

it("somebody who signs in with Apple is told where else to take WAKA out, before the press; nobody else is", async () => {
  whoAmI(false, true);
  await openConfirm({});
  expect(host.querySelector("[data-settings-apple]")!.textContent).toContain("iPhone 설정, 내 이름, Apple로 로그인");
  await act(async () => root.render(null));
  whoAmI(true, false);
  await openConfirm({ locale: "en-US" });
  expect(host.querySelector("[data-settings-apple]")).toBeNull();
});

it("when the page could not learn it, the server's own answer brings the field, with no line of blame", async () => {
  whoAmI("unreachable");
  const sent: Array<string | undefined> = [];
  await openConfirm({ onDeleteAccount: async (password) => { sent.push(password); if (!password) throw new ApiError({ status: 403, code: "password_required", message: "x" }); } });
  expect(field()).toBeNull();
  await press('.waka-settings-pair > button[data-settings-commit]');
  expect(sent).toEqual([undefined]);
  expect(field()).not.toBeNull();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  await type("right-one");
  await press('.waka-settings-pair > button[data-settings-commit]');
  expect(sent).toEqual([undefined, "right-one"]);
});

it("too many tries says wait; any other refusal says it was not deleted; Cancel forgets what was typed", async () => {
  whoAmI(true);
  let status = 429;
  await openConfirm({ onDeleteAccount: async () => { throw new ApiError({ status, message: "x" }); } });
  await type("a-guess");
  await press('.waka-settings-pair > button[data-settings-commit]');
  expect(host.querySelector('[role="alert"]')!.textContent).toBe("시도 횟수가 너무 많아요. 몇 분 뒤에 다시 시도해 주세요.");
  status = 500;
  await type("a-guess");
  await press('.waka-settings-pair > button[data-settings-commit]');
  expect(host.querySelector('[role="alert"]')!.textContent).toBe("삭제하지 못했어요. 내용은 그대로예요.");
  await type("half-typed");
  await press('.waka-settings-pair > button.waka-settings-cancel');
  expect(host.querySelector('[role="alert"]')).toBeNull();
  await press('.waka-settings-list > button[data-settings-commit]');
  expect(field()!.value).toBe("");
});
