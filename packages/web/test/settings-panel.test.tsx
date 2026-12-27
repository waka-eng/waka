// @vitest-environment jsdom
/**
 * THE SETTINGS PANEL'S TWO WRITES LOCK ONLY THEMSELVES, AND ITS DELETE SAYS
 * HOW IT IS CONFIRMED.
 *
 * One `busy` flag covered the name write and the language write, and it
 * disabled the name field — so the field went inert the moment its own
 * autosave fired, while the person was still typing. And the delete's hint
 * told people to "Type DELETE" into a box that does not exist: the
 * confirmation is a second press.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the export test replaces `fetch`
 * and the browser's object URL methods to verify a local download; other
 * cases use the real panel and catalogue without network access. The
 * introductions client (`lib/api/introductions`) answers "not offered"
 * unless a case says otherwise, so its read never reaches `fetch`.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SettingsPanel, type SettingsPanelProps } from "../src/components/SettingsPanel";
import { fetchIntroductions, setIntroductionConsent } from "../src/lib/api/introductions";
import { INTRODUCTIONS_CHANGED } from "../src/lib/introductions";

vi.mock("../src/lib/api/introductions", () => ({
  fetchIntroductions: vi.fn(async () => ({ available: false, consent: { enabled: false, answered: false }, offerConsent: false, introduction: null })),
  setIntroductionConsent: vi.fn(async () => undefined),
}));

let host: HTMLDivElement;
let root: Root;

const base: SettingsPanelProps = {
  locale: "en-US",
  email: "someone@example.test",
  name: "Someone",
  onName: () => undefined,
  onLocale: () => undefined,
  nameBusy: false,
  localeBusy: false,
  failed: false,
  onSignOut: () => undefined,
  onDeleteAccount: async () => undefined,
  onClose: () => undefined,
};

async function render(props: Partial<SettingsPanelProps>): Promise<void> {
  await act(async () => root.render(<SettingsPanel {...base} {...props} />));
}
/* Name, language, password, devices and Delete account sit behind the one
   Account row now (founder, 2026-11-27: "use more progressive disclosure"). */
async function renderAccount(props: Partial<SettingsPanelProps>): Promise<void> {
  await render(props);
  const row = host.querySelector<HTMLButtonElement>('button[data-settings-target="account"]');
  if (!row) throw new Error("Settings has no Account row");
  await act(async () => row.click());
}

const nameField = () => host.querySelector<HTMLInputElement>("input[autocomplete='name']")!;
const languageField = () => host.querySelector<HTMLSelectElement>("select")!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("keeps the name field typeable while its own write is in flight", async () => {
  await renderAccount({ nameBusy: true });
  expect(nameField().disabled).toBe(false);
  expect(nameField().getAttribute("aria-busy")).toBe("true");
  expect(languageField().disabled, "a name write does not lock the language").toBe(false);
});

it("locks only the language while the language is being written", async () => {
  await renderAccount({ localeBusy: true });
  expect(languageField().disabled).toBe(true);
  expect(nameField().disabled).toBe(false);
});

it("explains permanent deletion and requires a separate confirmation in both languages", async () => {
  for (const locale of ["en-US", "ko-KR"] as const) {
    let deletes = 0;
    await renderAccount({ locale, onDeleteAccount: async () => { deletes += 1; } });
    const danger = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      /Delete account|계정 삭제/.test(b.textContent ?? ""),
    );
    if (!danger) throw new Error(`no delete disclosure in ${locale}`);
    await act(async () => danger.click());
    const hint = host.querySelector(".waka-settings-note")?.textContent ?? "";
    expect(hint, `${locale} still asks for a typed word`).not.toMatch(/DELETE|입력/);
    expect(hint).toMatch(locale === "en-US" ? /can’t be undone/ : /되돌릴 수 없어요/);
    /* 2026-12-27 (desktop audit, SET-02): the act is the last row of the
       page's one list, a word, not an outlined pill; its confirm stands in
       that row, Cancel beside it. */
    const act1 = host.querySelector<HTMLButtonElement>('.waka-settings-list > button[data-settings-commit]')!;
    expect(act1.parentElement!.lastElementChild, "the act is not the group's last row").toBe(act1);
    await act(async () => act1.click());
    expect(deletes).toBe(0);
    const pair = [...host.querySelectorAll<HTMLButtonElement>('.waka-settings-pair > button')];
    expect(pair.map((b) => b.textContent)).toEqual(locale === 'en-US' ? ['Cancel', 'Delete'] : ['취소', '삭제']);
    await act(async () => pair[0]!.click());
    expect(deletes, "Cancel deleted").toBe(0);
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-settings-list > button[data-settings-commit]')!.click());
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-settings-pair > button[data-settings-commit]')!.click());
    expect(deletes).toBe(1);
    /* a fresh panel per language: the disclosure is a toggle, and pressing
       it again on a re-render would close it */
    await act(async () => root.unmount());
    root = createRoot(host);
  }
});

it("offers an owned JSON export and releases the temporary file URL on close", async () => {
  const download = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-profile-export");
  const release = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) => new Response(JSON.stringify({ export: { profile: { name: "Synthetic" } } })));
  vi.stubGlobal("fetch", fetchMock);
  try {
    await render({});
    /* One press downloads (founder, 2026-11-27: "it's just like stuck here
       ... I don't get the purpose of this"). */
    const started = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const prepare = [...host.querySelectorAll("button")].find(button => button.textContent === "Download my data");
    expect(prepare).toBeDefined();
    await act(async () => prepare?.click());
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/export");
    expect(download).toHaveBeenCalledOnce();
    expect(started, "the download did not start on the one press").toHaveBeenCalledOnce();
    started.mockRestore();
    expect(host.querySelector('a[download="waka-profile.json"]')?.getAttribute("href")).toBe("blob:test-profile-export");
    await act(async () => root.render(null));
    expect(release).toHaveBeenCalledWith("blob:test-profile-export");
  } finally {
    vi.unstubAllGlobals();
    download.mockRestore();
    release.mockRestore();
  }
});

it("clears both fields when a password change is confirmed", async () => {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    new Response(JSON.stringify({ ok: true })));
  vi.stubGlobal("fetch", fetchMock);
  try {
    await renderAccount({});
    const open = host.querySelector<HTMLButtonElement>('button[data-settings-target="password"]');
    expect(open?.textContent).toContain("Change password");
    await act(async () => open?.click());
    const current = host.querySelector<HTMLInputElement>('input[autocomplete="current-password"]')!;
    const replacement = host.querySelector<HTMLInputElement>('input[autocomplete="new-password"]')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      for (const [field, value] of [[current, "synthetic-current"], [replacement, "synthetic-replacement"]] as const) {
        setValue.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    await act(async () => current.form!.requestSubmit());
    /* the account page also reads its passkeys; the change is its own call */
    const change = fetchMock.mock.calls.find((call) => call[0] === "/api/auth/me/password");
    expect(change).toBeDefined();
    expect(JSON.parse(String(change?.[1]?.body))).toEqual({
      currentPassword: "synthetic-current", newPassword: "synthetic-replacement",
    });
    expect(host.textContent).toContain("Password changed. Other sessions were signed out.");
    expect(current.value).toBe("");
    expect(replacement.value).toBe("");
  } finally {
    vi.unstubAllGlobals();
  }
});

/* "How WAKA works" is a Settings page (founder, 2026-11-27: "there's no way
   to go back. We can only close it and then open it again"): Back returns
   to Settings, never closes the card. */
it("opens How WAKA works as a Settings page, and Back returns to Settings", async () => {
  const onClose = vi.fn();
  await render({ onClose });
  const row = [...document.querySelectorAll<HTMLButtonElement>(".waka-settings-row")].find(button => button.textContent?.includes("How WAKA works"));
  expect(row, "Settings has no How WAKA works row").toBeTruthy();
  await act(async () => row!.click());
  expect(document.querySelector(".waka-surface-title")?.textContent).toBe("How WAKA works");
  expect(document.querySelector(".waka-about-steps"), "the steps did not open in Settings").not.toBeNull();
  const back = document.querySelector<HTMLButtonElement>(".waka-surface-back")!;
  expect(back.textContent).toBe("Back");
  await act(async () => back.click());
  expect(document.querySelector(".waka-surface-title")?.textContent).toBe("Settings");
  expect(onClose, "Back closed Settings instead of going back").not.toHaveBeenCalled();
});

/* 2026-12-27 (desktop audit, SET-08: "a row is one line"). The switch stood
   on the overview with two lines of what is shared under it. The overview
   has one row, Introductions, and its page holds the same sentence and the
   same switch together. Not a word of the sentence changed. */
const introRow = () => host.querySelector<HTMLButtonElement>('button[data-settings-target="intro"]');
const introSwitch = () => host.querySelector<HTMLButtonElement>(".waka-settings-list > button[aria-pressed]");
it("turns introductions on and off on their own page, beside what is shared, and shows the row while they are on even where they are not offered", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: true, consent: { enabled: false, answered: true }, offerConsent: false, introduction: null });
  await render({});
  expect(introRow()?.textContent).toBe("Introductions");
  expect(host.textContent, "the overview still carries a paragraph").not.toContain("Only light and one line");
  await act(async () => introRow()!.click());
  expect(introSwitch()?.textContent).toBe("Turn on introductions");
  expect(host.textContent).toContain("Only light and one line WAKA writes are ever shared. Your inspirations, readings and principles never are.");
  await act(async () => introSwitch()!.click());
  expect(vi.mocked(setIntroductionConsent)).toHaveBeenCalledWith(true);
  expect(introSwitch()?.textContent).toBe("Turn off introductions");
  await act(async () => root.unmount());
  root = createRoot(host);
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: false, consent: { enabled: true, answered: true }, offerConsent: false, introduction: null });
  await render({});
  expect(introRow(), "withdrawing never depends on the feature being offered").not.toBeNull();
  await act(async () => introRow()!.click());
  expect(introSwitch()?.textContent).toBe("Turn off introductions");
  await act(async () => root.unmount());
  root = createRoot(host);
  await render({});
  expect(introRow(), "not offered and off: no row").toBeNull();
});

it("rereads introductions when home flips the switch, so the page never offers the act just done", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: true, consent: { enabled: true, answered: true }, offerConsent: false, introduction: null });
  await render({});
  await act(async () => introRow()!.click());
  expect(introSwitch()?.textContent).toBe("Turn off introductions");
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: true, consent: { enabled: false, answered: true }, offerConsent: false, introduction: null });
  await act(async () => { window.dispatchEvent(new CustomEvent(INTRODUCTIONS_CHANGED, { detail: { enabled: false, source: "home" } })); });
  expect(introSwitch()?.textContent).toBe("Turn on introductions");
});

/* ═══ NOTHING IS NAMED TWICE (design audit, 2026-12-06, Law 4) ═══
   A region called "Sign out" around a button called "Sign out", and a
   language menu inside its own "Language" label with the same name again
   on it: each was said twice to anyone listening. */
it("names nothing with the words it already shows, on the overview or the account page", async () => {
  const twice = () => [...host.querySelectorAll<HTMLElement>("[aria-label]")]
    .filter(node => node.getAttribute("aria-label")!.trim().toLowerCase() === (node.textContent ?? "").trim().toLowerCase())
    .map(node => `${node.tagName.toLowerCase()}: ${node.getAttribute("aria-label")}`);
  await render({});
  expect(twice()).toEqual([]);
  await renderAccount({});
  expect(twice()).toEqual([]);
  expect(host.querySelector("label select[aria-label]"), "a menu inside its label takes the label's name").toBeNull();
});

/* ONE LIST (founder, 2026-12-26: "Every single text and design component
   must earn its place so we strip out anything not absolutely necessary").
   2026-12-27 (desktop audit, SET-08): Developer is a row of that list, not
   a 13px grey word hung under it ("ends in the quiet Developer row" was the
   ruling this replaces); Sign out, the way out, closes the list. */
it("is one list with no headings, keeps every control, and Developer is a row of it, which opens", async () => {
  for (const locale of ["en-US", "ko-KR"] as const) {
    let opened = 0;
    await render({ locale, onDeveloper: () => { opened += 1; }, onOpenTrash: () => undefined, onBringIn: () => undefined });
    expect(host.querySelectorAll("h3").length, "a heading is back").toBe(0);
    expect(host.querySelectorAll(".waka-settings-list").length).toBe(1);
    const rows = [...host.querySelectorAll(".waka-settings-list .waka-settings-row")].map((row) => row.textContent);
    expect(rows).toEqual(locale === "en-US"
      ? ["Someonesomeone@example.test", "Download my data", "Bring in inspirations from other apps", "Trash", "How WAKA works", "Terms of Service", "Privacy Policy", "Developer", "Sign out"]
      /* 2026-12-27, decision 8: the Korean legal rows lost "(영문)"; a Korean reader is shown the marked translation. */
      : ["Someonesomeone@example.test", "내 데이터 받기", "다른 앱에 저장한 것 가져오기", "휴지통", "WAKA 사용법", "이용약관", "개인정보 처리방침", "개발자", "로그아웃"]);
    expect(host.querySelectorAll("button:not(.waka-settings-row):not(.waka-surface-back)").length, "something pressable stands outside the list").toBe(0);
    expect(host.querySelectorAll(".waka-settings-list p").length, "a paragraph stands in the overview's list").toBe(0);
    const developer = host.querySelector<HTMLButtonElement>("[data-settings-developer]")!;
    expect(developer.classList.contains("waka-settings-row")).toBe(true);
    await act(async () => developer.click());
    expect(opened).toBe(1);
  }
});
