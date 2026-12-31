// @vitest-environment jsdom
/**
 * THE SETTINGS PANEL'S NAME AND LANGUAGE WRITES, IN THE ORDER THEY WERE MEANT.
 *
 * The name field stays typeable while its autosave is out, which means a
 * second pause can send a second rename, and a language change can happen
 * between them. Each case below is one way that used to end wrong: the older
 * name left on the account, "busy" cleared by the wrong write, a failure lost
 * or reported by a write that no longer mattered, the old language put back
 * by a rename that carried it, and a name typed back to the original never
 * being written, a refused language carried by the rename behind it, a
 * stale remembered name outranking the account, the field waiting on a
 * session that had not re-applied the new name, and one failure flag
 * hiding another.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing but the two write functions
 * the hook is handed, which are `vi.fn`s holding their promises open so a
 * case decides when and in what order each one settles. `setTimeout` is
 * faked so the name's settle delay is an exact step rather than a sleep. The
 * hook itself runs unmocked in a real React root.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "../src/lib/api";
import type { SupportedLocale } from "../src/lib/locales";
import { useSettingsWrites, type SettingsWritesInput } from "../src/lib/use-settings-writes";

interface Held { args: unknown[]; resolve: (value?: string) => void; reject: (reason?: unknown) => void }
let names: Held[], locales: Held[];
let hook: ReturnType<typeof useSettingsWrites>;
let input: SettingsWritesInput;
let host: HTMLDivElement, root: Root;

const holding = (into: () => Held[]) => (...args: unknown[]) =>
  new Promise<string | undefined>((resolve, reject) => { into().push({ args, resolve: (value?: string) => resolve(value), reject: (reason: unknown = new Error("no answer")) => reject(reason) }); });

function Harness() { hook = useSettingsWrites(input); return null; }
const render = () => act(async () => root.render(<Harness />));
const type = async (value: string) => { await act(async () => hook.onName(value)); await act(async () => { vi.advanceTimersByTime(800); }); };
const flush = () => act(async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  names = []; locales = [];
  input = {
    owner: "alice",
    accountName: "Alice",
    locale: "en-US",
    updateName: vi.fn(holding(() => names)),
    updateLocale: vi.fn(holding(() => locales)),
    settleMs: 700,
  };
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await render();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it("sends renames one at a time, so the newest name is the last to land", async () => {
  await type("Bo");
  await type("Bob");
  await flush();
  expect(names.map(row => row.args[0]), "the second rename left before the first answered").toEqual(["Bo"]);
  names[0]!.resolve(); await flush();
  expect(names.map(row => row.args[0])).toEqual(["Bo", "Bob"]);
});

it("keeps busy until the newest rename settles, and only it reports", async () => {
  await type("Bo");
  await type("Bob");
  await flush();
  expect(hook.nameBusy).toBe(true);
  names[0]!.reject(); await flush();
  expect(hook.nameBusy, "the first write cleared busy while the second was out").toBe(true);
  expect(hook.failed, "a superseded write reported a failure").toBe(false);
  names[1]!.reject(); await flush();
  expect(hook.nameBusy).toBe(false);
  expect(hook.failed, "the newest write's failure was lost").toBe(true);
});

it("sends the language wanted at the moment of sending, not when the name was typed", async () => {
  /* A language change queued ahead of a rename: the rename must carry the
     NEW language, or it puts the old one back when it lands. */
  await act(async () => hook.onLocale("ko-KR" as SupportedLocale));
  await type("Bob");
  locales[0]!.resolve(); await flush();
  expect(names[0]!.args).toEqual(["Bob", "ko-KR", "alice"]); /* REPLACES ["Bob", "ko-KR"]: it says whose it is (2026-12-29) */
});

it("writes the old name back when it is typed back while a rename is out", async () => {
  await type("Bob");
  await type("Alice");
  names[0]!.resolve(); await flush();
  expect(names.map(row => row.args[0]), "typing the original back was skipped as no change").toEqual(["Bob", "Alice"]);
});

it("does not send a refused language with the rename queued behind it", async () => {
  await act(async () => hook.onLocale("ko-KR" as SupportedLocale));
  await type("Bob");
  locales[0]!.reject(); await flush();
  expect(names[0]!.args, "the rename carried the language that was just refused").toEqual(["Bob", "en-US", "alice"]); /* REPLACES ["Bob", "en-US"]: it says whose it is (2026-12-29) */
});

it("shows the name the server confirmed, before the session re-applies it", async () => {
  await type("bob");
  names[0]!.resolve("Bob"); await flush();
  expect(hook.name).toBe("Bob");
});

it("lets the account's name outrank a remembered one once it changes", async () => {
  /* Renamed to Bob here; another tab then renames the account to Carol.
     Typing Bob again must write it — "Bob" is no longer the account's. */
  await type("Bob");
  names[0]!.resolve(); await flush();
  input = { ...input, accountName: "Carol" }; await render();
  await type("Bob");
  await flush();
  expect(names.map(row => row.args[0])).toEqual(["Bob", "Bob"]);
});

it("keeps a rename's failure showing when a language write then succeeds", async () => {
  await type("Bob");
  names[0]!.reject(); await flush();
  expect(hook.failed).toBe(true);
  await act(async () => hook.onLocale("ko-KR" as SupportedLocale));
  locales[0]!.resolve(); await flush();
  expect(hook.failed, "the language's success hid the unresolved rename").toBe(true);
});

it("writes back a name that already landed when typed again while a newer rename is queued", async () => {
  /* Bob lands and the session re-applies it as the account's name while
     Carol is still queued. Typing Bob again must write Bob, or Carol lands
     last and the account ends on a name the person typed away from. */
  await type("Bob");
  await type("Carol");
  names[0]!.resolve("Bob"); await flush();
  input = { ...input, accountName: "Bob" }; await render();
  await type("Bob");
  names[1]!.resolve("Carol"); await flush();
  expect(names.map(row => row.args[0])).toEqual(["Bob", "Carol", "Bob"]);
});

it("does not carry a language queued behind the rename, which may yet be refused", async () => {
  /* Bob is queued behind Bo; Korean is asked for after Bob. When Bob is sent,
     Korean is only wanted, not accepted — carrying it would put Korean on
     the account even if its own write is then refused. */
  await type("Bo");
  await type("Bob");
  await act(async () => hook.onLocale("ko-KR" as SupportedLocale));
  names[0]!.resolve(); await flush();
  expect(names[1]!.args, "the rename carried a language not yet accepted").toEqual(["Bob", "en-US", "alice"]); /* REPLACES ["Bob", "en-US"]: it says whose it is (2026-12-29) */
  names[1]!.resolve(); await flush();
  locales[0]!.reject(); await flush();
  expect(input.updateName).toHaveBeenCalledTimes(2);
});

it("a rename and a language the network ate go again by themselves; one the server refuses waits, and says which (2026-12-29)", async () => {
  const wait = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await flush(); };
  await type("Bo"); names[0]!.reject(); await flush();
  /* REPLACES worldSendsItself: only the open page holds it */ expect(hook.said).toBe("worldSendsWhileOpen"); expect(hook.name).toBe("Bo");
  await wait(4_100); expect(names.map(row => row.args[0])).toEqual(["Bo", "Bo"]);
  names[1]!.resolve("Bo"); await flush(); expect(hook.said).toBeNull(); await wait(60_000); expect(names).toHaveLength(2);
  await act(async () => hook.onLocale("ko-KR")); await flush(); locales[0]!.reject(new ApiError({ status: 502, message: "bad gateway" })); await flush();
  /* REPLACES worldSendsItself: only the open page holds it */ expect(hook.said).toBe("worldSendsWhileOpen"); await wait(4_100); expect(locales.map(row => row.args[0])).toEqual(["ko-KR", "ko-KR"]);
  locales[1]!.reject(new ApiError({ status: 400, message: "no" })); await flush();
  expect(hook.said, "a language was called a name").toBe("worldPressAgain"); await wait(200_000); expect(locales).toHaveLength(2);
  /* Typed over while it waits: only the newer name goes. */
  await type("Bob"); names[2]!.reject(); await flush(); await type("Bobby"); await wait(130_000);
  expect(names.map(row => row.args[0])).toEqual(["Bo", "Bo", "Bob", "Bobby"]);
});

/* ═══ 2026-12-29: another person signs in while a name still waits. ═══ */
it("a name that waits is its own person's: it says whose it is, and is not sent once somebody else is here", async () => {
  await type("Alicia"); expect(names[0]!.args).toEqual(["Alicia", "en-US", "alice"]);
  names[0]!.reject(new ApiError({ status: 0, message: "x" })); await flush();
  expect(hook.said).toBe("worldSendsWhileOpen");
  input = { ...input, owner: "bora", accountName: "Bora" }; await render();
  expect([hook.name, hook.said]).toEqual(["Bora", null]);
  await act(async () => { vi.advanceTimersByTime(600_000); }); await flush();
  expect(names).toHaveLength(1);
});
it("a language still in the line behind a name goes as the one who chose it", async () => {
  await type("Alicia"); await act(async () => hook.onLocale("ko-KR"));
  input = { ...input, owner: "bora", accountName: "Bora" }; await render();
  names[0]!.resolve("Alicia"); await flush();
  expect(locales[0]!.args).toEqual(["ko-KR", "alice"]);
});

/* CLOSED TOO SOON (2026-12-31). The name typed last was forgotten with the page. */
const ON_DEVICE = { accountId: "a", profileId: "alice" };
const again = async (accountName: string) => { await act(async () => root.unmount()); names = []; input = { ...input, accountName }; root = createRoot(host); await render(); };
it.each(["before it is sent", "before it is answered"])("a name typed and the app closed %s is in the field when it is next open, and goes", async (when) => {
  localStorage.clear(); input = { ...input, scope: ON_DEVICE }; await render();
  if (when.includes("sent")) await act(async () => hook.onName("Alicia")); else await type("Alicia");
  await again("Alice"); await flush(); expect(hook.name).toBe("Alicia"); expect(names[0]?.args[0]).toBe("Alicia");
  await act(async () => names[0]!.resolve("Alicia")); await flush(); await again("Alicia"); await flush(); expect(names).toEqual([]);
});
it("it had arrived, or was named elsewhere since: nothing goes", async () => {
  for (const now of ["Alicia", "Ali"]) {
    localStorage.clear(); await again("Alice"); input = { ...input, scope: ON_DEVICE }; await render(); await type("Alicia");
    await again(now); await flush(); expect(names).toEqual([]); expect(hook.name).toBe(now);
    await again("Alice"); await flush(); expect(names, "an old name came back").toEqual([]);
  }
});
it("somebody else on this device is not given it", async () => {
  localStorage.clear(); input = { ...input, scope: ON_DEVICE }; await render(); await type("Alicia");
  input = { ...input, owner: "bora", scope: { accountId: "b", profileId: "bora" } }; await again("Alice"); await flush(); expect(names).toEqual([]);
});
it("one the server refused is in the field, said there, and goes only by their press; never over a name given elsewhere since", async () => {
  localStorage.clear(); input = { ...input, scope: ON_DEVICE }; await render(); await type("Alicia"); await act(async () => names[0]!.reject(new ApiError({ status: 400, message: "no" }))); await flush();
  await again("Alice"); await flush(); expect(names).toEqual([]); expect(hook.name).toBe("Alicia"); expect(hook.said).toBe("profileSaveError");
  input = { ...input, accountName: "Ali" }; await render(); await again("Ali"); await flush(); expect(names).toEqual([]); expect(hook.name).toBe("Ali");
});
