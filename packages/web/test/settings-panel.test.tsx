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
/* Devices, password, passkeys and Delete account sit behind the one Account
   row (founder, 2026-11-27: "use more progressive disclosure"). The name and
   the language stand on the first page since 2026-12-28: the name is the
   page's title and is changed there, the language is its first row. */
async function renderAccount(props: Partial<SettingsPanelProps>): Promise<void> {
  await render(props);
  const row = host.querySelector<HTMLButtonElement>('button[data-settings-target="account"]');
  if (!row) throw new Error("Settings has no Account row");
  await act(async () => row.click());
}
async function renderNaming(props: Partial<SettingsPanelProps>): Promise<void> {
  await render(props);
  await act(async () => host.querySelector<HTMLButtonElement>("button[data-settings-name]")!.click());
}

it("has their answer about AI and both ways, for whoever is asked, and says what a no does not undo", async () => {
  const ai = await import("../src/lib/ai-yes"); const sent: string[] = []; let down = true;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).includes("/auth/me/ai-answer")) return Response.json({}, { status: 404 });
    if (down) return Response.json({ error: "down" }, { status: 503 });
    const { answer } = JSON.parse(String(init!.body)); sent.push(answer); return Response.json({ ai: { asks: true, answer, at: null } });
  }));
  ai.forgetAi({ accountId: "a", profileId: "p" });
  const gone = ai.asksWith(async () => { await ai.sayAi("yes"); return true; });
  const row = () => host.querySelector<HTMLButtonElement>("[data-settings-ai]"), press = async (then: () => void) => { await act(async () => row()!.click()); await vi.waitFor(async () => { await act(async () => {}); then(); }); };
  try {
    await render({}); expect(row(), "nobody is asked while the switch is off").toBeNull();
    await act(async () => ai.noteAi({ asks: true, answer: "yes", at: null })); expect(row()!.textContent).toBe("Send to AI companiesOn");
    await press(() => expect(host.textContent).toContain("Your no hasn’t reached WAKA yet")); expect(row()!.getAttribute("aria-pressed")).toBe("true");
    down = false; await press(() => expect(host.textContent).toContain("What was already sent can’t be taken back")); expect(row()!.textContent).toBe("Send to AI companiesOff");
    await press(() => expect(row()!.textContent).toBe("Send to AI companiesOn")); expect(sent).toEqual(["no", "yes"]); expect(host.textContent).not.toContain("already sent");
  } finally { gone(); ai.forgetAi(); vi.unstubAllGlobals(); }
});

/* January 10 walked (2026-12-30): nobody in a program could find its page, or the way to leave it. */
it("leads to the program's page only for somebody who is in one", async () => {
  await render({});
  expect(host.querySelector("[data-settings-program]")).toBeNull();
  const onOpen = vi.fn(), onClose = vi.fn();
  await render({ locale: "ko-KR", onClose, inProgram: { name: "1월 10일", onOpen } });
  const row = host.querySelector<HTMLButtonElement>("[data-settings-program]")!;
  expect(row.textContent).toBe("프로그램1월 10일");
  await act(async () => row.click());
  expect(onOpen).toHaveBeenCalledOnce(); expect(onClose).toHaveBeenCalledOnce();
});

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

it("has the way to the home screen only where this phone can hold WAKA", async () => {
  const onHomeScreen = vi.fn(), way = () => document.querySelector<HTMLButtonElement>("[data-settings-home-screen]");
  await render({}); expect(way()).toBeNull();
  await render({ onHomeScreen }); expect(way()?.textContent).toBe("Add to home screen");
  await act(async () => way()!.click()); expect(onHomeScreen).toHaveBeenCalledTimes(1);
});

it("keeps the name field typeable while its own write is in flight", async () => {
  await renderNaming({ nameBusy: true });
  expect(nameField().disabled).toBe(false);
  expect(nameField().getAttribute("aria-busy")).toBe("true");
  expect(languageField().disabled, "a name write does not lock the language").toBe(false);
});

it("locks only the language while the language is being written", async () => {
  await renderNaming({ localeBusy: true });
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
  /* Two parts since 2026-12-29: no archive is too large, and the file is the parts put together. */
  const parts: Record<string, unknown> = {
    "/api/export?after=": { export: { profile: { name: "Synthetic" }, inspirations: [{ text: "one" }] }, next: "go on" },
    "/api/export?after=go%20on": { export: { inspirations: [{ text: "two" }], notes: [] }, next: null },
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => new Response(JSON.stringify(parts[String(input)] ?? {})));
  vi.stubGlobal("fetch", fetchMock);
  try {
    /* 2026-12-28 (founder: "Some of these are dead ends"): the row opens a
       page that says what is in the file, and its one act makes it, hands it
       over and says so. It was a row that downloaded in its own place and
       never said it had. */
    await render({});
    await act(async () => host.querySelector<HTMLButtonElement>('button[data-settings-target="data"]')!.click());
    expect(host.textContent).toContain("The photos and files themselves aren’t in it.");
    /* One press downloads (founder, 2026-11-27: "it's just like stuck here
       ... I don't get the purpose of this"). */
    const started = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const prepare = [...host.querySelectorAll("button")].find(button => button.textContent === "Save the file");
    expect(prepare).toBeDefined();
    await act(async () => prepare?.click());
    /* Settings reads how the person signs in when it opens; the export is its own call. */
    expect(fetchMock.mock.calls.map(call => String(call[0])).filter(path => path.startsWith("/api/export"))).toEqual(Object.keys(parts));
    expect(JSON.parse(await (download.mock.calls[0]![0] as Blob).text())).toEqual({ export: { profile: { name: "Synthetic" }, inspirations: [{ text: "one" }, { text: "two" }], notes: [] } });
    expect(download).toHaveBeenCalledOnce();
    expect(started, "the download did not start on the one press").toHaveBeenCalledOnce();
    const link = started.mock.contexts[0] as HTMLAnchorElement;
    expect([link.download, link.getAttribute("href")]).toEqual(["waka-profile.json", "blob:test-profile-export"]);
    expect(host.querySelector("[data-export]")?.textContent, "nothing says it arrived").toBe("Save the fileDownloaded");
    started.mockRestore();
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
  /* A quiet word at the first page's foot since 2026-12-28, not a row. */
  const row = document.querySelector<HTMLButtonElement>('button[data-settings-target="info"]');
  expect(row, "Settings has no How WAKA works row").toBeTruthy();
  await act(async () => row!.click());
  expect(document.querySelector(".waka-surface-title")?.textContent).toBe("How WAKA works");
  expect(document.querySelector(".waka-about-steps"), "the steps did not open in Settings").not.toBeNull();
  const back = document.querySelector<HTMLButtonElement>(".waka-surface-back")!;
  expect(back.textContent).toBe("Back");
  await act(async () => back.click());
  /* The first page's title is the person's own name (2026-12-28). */
  expect(document.querySelector(".waka-surface-title")?.textContent).toBe("Someone");
  expect(onClose, "Back closed Settings instead of going back").not.toHaveBeenCalled();
});

/* 2026-12-27 (desktop audit, SET-08: "a row is one line"). The switch stood
   on the overview with two lines of what is shared under it. The overview
   has one row, Introductions, and its page holds the same sentence and the
   same switch together. Not a word of the sentence changed.
   2026-12-28: the row stands on Account, with whether it is on at its end. */
const introRow = () => host.querySelector<HTMLButtonElement>('button[data-settings-target="intro"]');
const introSwitch = () => host.querySelector<HTMLButtonElement>(".waka-settings-list > button[aria-pressed]");
it("turns introductions on and off on their own page, beside what is shared, and shows the row while they are on even where they are not offered", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: true, consent: { enabled: false, answered: true }, offerConsent: false, introduction: null });
  await renderAccount({});
  expect(introRow()?.textContent).toBe("IntroductionsOff");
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
  await renderAccount({});
  expect(introRow(), "withdrawing never depends on the feature being offered").not.toBeNull();
  await act(async () => introRow()!.click());
  expect(introSwitch()?.textContent).toBe("Turn off introductions");
  await act(async () => root.unmount());
  root = createRoot(host);
  await renderAccount({});
  expect(introRow(), "not offered and off: no row").toBeNull();
});

it("rereads introductions when home flips the switch, so the page never offers the act just done", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValueOnce({ available: true, consent: { enabled: true, answered: true }, offerConsent: false, introduction: null });
  await renderAccount({});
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

/* THREE SHORT GROUPS AND A QUIET FOOT (founder, 2026-12-28: "I just feel
   like the settings section can be even better"). REPLACES "is one list with
   no headings, and Developer is a row of it" (2026-12-26 and SET-08,
   2026-12-27). What that case held is held still: no heading, every control
   there, no paragraph among the rows. */
it("is the person, three groups with no headings and four quiet words, and keeps every control", async () => {
  const bringIn = { state: "idle" as const, trouble: [], onPhotos: () => undefined, onFiles: () => undefined, onWords: async () => undefined, onSaves: () => undefined };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ deleted: [], passkeys: [] })));
  try {
    for (const locale of ["en-US", "ko-KR"] as const) {
      await render({ locale, bringIn, activeProfileId: "p" });
      expect(host.querySelectorAll("h3").length, "a heading is back").toBe(0);
      expect(host.querySelector("h2")?.textContent).toBe("Someone");
      expect(host.querySelector(".waka-settings-line")?.textContent).toBe("someone@example.test");
      const words = (node: Element) => { const copy = node.cloneNode(true) as Element; copy.querySelector("select")?.remove(); return copy.textContent; };
      expect([...host.querySelectorAll(".waka-settings-list")].map((list) => [...list.children].map(words))).toEqual(locale === "en-US"
        ? [["LanguageEnglish", "Account"], ["Bring in from other apps", "TrashEmpty", "Download my data"], ["Sign out"]]
        : [["언어한국어", "계정"], ["다른 앱에서 가져오기", "휴지통비어 있어요", "내 데이터 받기"], ["로그아웃"]]);
      expect([...host.querySelectorAll(".waka-settings-foot > button")].map((b) => b.textContent)).toEqual(locale === "en-US"
        ? ["How it works", "Terms", "Privacy", "Developer"] : ["사용법", "이용약관", "개인정보 처리방침", "개발자"]);
      expect(host.querySelectorAll(".waka-settings-list p").length, "a paragraph stands among the rows").toBe(0);
    }
  } finally { vi.unstubAllGlobals(); }
});

/* The name is changed where it stands (2026-12-28). It saves itself as it is
   typed, so Done and Enter only put the field away. */
it("changes the name in the title's own place", async () => {
  const names: string[] = [];
  await renderNaming({ onName: (value) => { names.push(value); } });
  expect(nameField().closest("h2"), "the name is changed somewhere else").not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nameField(), "New");
    nameField().dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(names).toEqual(["New"]);
  await act(async () => nameField().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(nameField()).toBeNull();
});

it("puts the name's field away on Escape, and never the whole of Settings", async () => {
  const outside = vi.fn();
  window.addEventListener("keydown", outside);
  await renderNaming({});
  const composing = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing: true });
  await act(async () => { nameField().dispatchEvent(composing); });
  expect(nameField(), "Escape while composing put the field away").not.toBeNull();
  outside.mockClear();
  await act(async () => { nameField().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
  expect(nameField()).toBeNull();
  expect(outside, "Settings heard it too, and closed").not.toHaveBeenCalled();
  expect(document.activeElement).toBe(host.querySelector("[data-settings-name]"));
  window.removeEventListener("keydown", outside);
});
