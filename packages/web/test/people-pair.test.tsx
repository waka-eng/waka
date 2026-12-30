// @vitest-environment jsdom
/**
 * SOMEBODY AT THE DOOR: what each press sends, and what is never said (goal
 * `people-you-share-it-with`, slice 2).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, answers as the
 * server would for one person found; the real hook, door, page and words run.
 * `matchMedia`, which this page does not have, says reduced motion.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PeopleDoor } from "../src/components/people/PeopleDoor";
import { useIntroductions } from "../src/lib/introductions";
import ko from "../src/lib/i18n/people/ko-KR.json";

let talks: string[], host: HTMLDivElement, root: Root, sent: Array<[string, any]>, server: { line: string | null; found: any; opens: boolean; gone: boolean; reads: number; refuse?: { status: number; code: string; help?: string }; help?: string };
const LILAC = { key: "lilac", name: "라일락빛", hue: 270, shade: null }, APRICOT = { key: "apricot", name: "살구빛", hue: 30, shade: null };
const TWO = { id: "f1", kind: "two", colour: LILAC, topic: null };
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); talks = []; sent = []; server = { line: "내가 고른 한 줄", found: TWO, opens: false, gone: false, reads: 0 };
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const at = path.replace(/^.*\/api/, ""), body = init?.body ? JSON.parse(String(init.body)) : null;
    if (at === "/introductions") return Response.json({ available: false, consent: { enabled: false, answered: false }, offerConsent: false, introduction: null, people: { offer: false, found: server.found } });
    if (init?.method && init.method !== "GET") sent.push([`${init.method} ${at}`, body]);
    if (server.refuse && init?.method && init.method !== "GET") return Response.json({ error: "x", ...server.refuse }, { status: server.refuse.status });
    if (init?.method === "POST") { if (server.gone) return Response.json({ error: "x", code: "gone" }, { status: 410 }); server.found = null; return Response.json({ found: null, chat: server.opens && body.answer === "yes" ? { id: "c1" } : null }); }
    if (init?.method === "PUT") server.line = body.line; else server.reads += 1;
    return Response.json({ help: init?.method === "PUT" ? server.help : undefined, finding: { on: true, line: server.line, revision: 4, lineGone: false, thoughtChanged: false }, offer: false, thoughts: [], seenAs: { colours: [LILAC], name: null }, chats: [], lines: [],
      found: server.found ? [{ id: "f1", kind: "two", state: "asked", me: APRICOT, topic: null, person: { colour: LILAC, name: null, line: "그쪽이 고른 한 줄" } }] : [] });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((next) => setTimeout(next, 0)); }); };
function Home() { const intro = useIntroductions("me"); return intro.stage === "people" ? <PeopleDoor intro={intro} locale="ko-KR" size={110} onLook={() => {}} home={{ current: null }} onTalk={(id) => talks.push(id)} onAway={() => {}} /> : <p data-quiet />; }
const open = async () => { await act(async () => root.render(<Home />)); await settle(); };
const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const press = async (name: string) => { await act(async () => q<HTMLButtonElement>(`[data-people-act="${name}"]`)!.click()); await settle(); };

it("says somebody came, and reads neither line until they are asked who it is", async () => {
  await open(); expect(q("[data-people-door]")!.textContent).toContain(ko.knock); expect(server.reads).toBe(0); expect(document.body.textContent).not.toContain("그쪽이 고른 한 줄");
  await press("who"); const sides = [...document.querySelectorAll<HTMLElement>(".waka-people-side")];
  expect(sides.map((one) => [one.getAttribute("aria-label"), one.dataset.side, one.querySelector(".waka-people-lit")!.textContent])).toEqual([["나", "mine", "내가 고른 한 줄"], ["라일락빛", "theirs", "그쪽이 고른 한 줄"]]);
  expect(q("[data-people-pair]")!.textContent).toContain("답은 아무에게도 안 보여 줘요."); expect(sent).toEqual([]);
});
it("a yes is answered once, then nothing waits and nothing is said again", async () => {
  await open(); await press("who"); await press("yes"); expect(sent).toEqual([["POST /people/found/f1/answer", { answer: "yes" }]]);
  expect(q("[role=status]")!.textContent).toBe("라일락빛도 좋다고 하면 바로 알려 줄게요."); await press("good"); expect(q("[data-quiet]")).toBeTruthy();
});
it("a no is answered with nothing at all", async () => {
  await open(); await press("who"); await press("no"); expect(sent[0]![1]).toEqual({ answer: "no" }); expect(q("[data-quiet]")).toBeTruthy(); expect(q("[data-people-pair]")).toBeNull();
});
it("their line can be reported from here: one reason, and home says it once", async () => {
  await open(); await press("who"); await press("report"); expect(q("[data-people-report]")!.textContent).toContain(ko.reportLineFine); expect(sent).toEqual([]);
  await act(async () => q<HTMLButtonElement>("[data-people-reason=unkind]")!.click()); await act(async () => {}); await act(async () => {});
  expect(sent).toEqual([["POST /people/found/f1/report", { reason: "unkind", words: null }]]); expect(q("[data-people-pair]")).toBeNull(); expect(q("[data-people-door]")!.textContent).toContain(ko.reported);
});
it("a line refused says why, and where help is stands there whether the line was taken or not", async () => {
  server.line = null; await open(); await press("who"); const field = q<HTMLTextAreaElement>(".waka-people-side textarea, .waka-people-side input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, "한 줄"); field.dispatchEvent(new Event("input", { bubbles: true })); });
  server.refuse = { status: 400, code: "words_held", help: "도움이 있는 곳" }; await press("line"); expect(q("[data-people-pair]")!.textContent).toContain(ko.heldWords); expect(q(".waka-people-help")!.textContent).toBe("도움이 있는 곳"); expect(field.value).toBe("한 줄");
  server.refuse = undefined; server.help = "도움이 있는 곳"; await press("line"); expect(q(".waka-people-help")!.textContent).toBe("도움이 있는 곳"); expect(q("[data-people-pair]")!.textContent).not.toContain(ko.heldWords); expect(q("[data-people-act=yes]")).toBeTruthy();
});
it("one report too many today says so, and that they are apart; one that did not arrive says that, and stays to be pressed", async () => {
  await open(); await press("who"); await press("report"); const why = async () => { await act(async () => q<HTMLButtonElement>("[data-people-reason=unkind]")!.click()); await settle(); };
  server.gone = true; await why(); expect(q("[data-people-pair]")!.textContent).toContain(ko.reportFailed); expect(q("[data-people-reason=unkind]"), "still there").toBeTruthy();
  server.gone = false; server.refuse = { status: 429, code: "too_many_today" }; await why(); expect(q("[data-people-pair]")).toBeNull(); expect(document.body.textContent).toContain(ko.tooMany);
});
it("both said yes: they come in, and WAKA says it reads along", async () => {
  server.opens = true; await open(); await press("who"); await press("yes");
  expect(q("[data-people-door]")!.textContent).toContain("라일락빛도 이야기하고 싶대요."); expect(q("[data-people-door]")!.textContent).toContain(ko.openedFine); expect(q(".waka-people-guest")!.hasAttribute("data-inside")).toBe(true);
  await press("sit"); expect(talks).toEqual(["c1"]); expect(q("[data-quiet]")).toBeTruthy();
});
it("the other said yes later: the same words at home, into the same talk; later is only later", async () => {
  server.found = { id: "c9", kind: "two", colour: LILAC, topic: null, chat: "c9" }; await open(); expect(q("[data-people-door]")!.textContent).toContain("라일락빛도 이야기하고 싶대요.");
  await press("later"); expect(talks).toEqual([]); expect(q("[data-quiet]")).toBeTruthy(); expect(sent).toEqual([]);
});
it("later is not again today, and is no answer", async () => {
  await open(); await press("later"); expect(q("[data-quiet]")).toBeTruthy(); expect(sent).toEqual([]);
  await act(async () => root.unmount()); root = createRoot(host); await open(); expect(q("[data-quiet]")).toBeTruthy();
});
it("my line can be changed first; without one it is asked for, and there is no yes until it stands", async () => {
  server.line = null; await open(); await press("who"); expect(q("[data-people-act=yes]")).toBeNull();
  await act(async () => { const field = q<HTMLTextAreaElement>("textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "ㅋㅋ 배고파"); field.dispatchEvent(new Event("input", { bubbles: true })); });
  await press("line"); expect(sent[0]).toEqual(["PUT /people/finding", expect.objectContaining({ on: true, line: "ㅋㅋ 배고파", revision: 4 })]); expect(q("[data-people-act=yes]")).toBeTruthy(); await press("swap"); expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("ㅋㅋ 배고파");
});
it("one that passed meanwhile is said to have passed, and never why", async () => {
  server.gone = true; await open(); await press("who"); await press("yes"); expect(q("[data-people-door]")!.textContent).toContain(ko.passed);
});
it("a group is asked about in words, with no number anywhere", async () => {
  server.found = { id: "f2", kind: "group", colour: null, topic: "음악" }; await open(); const text = q("[data-people-door]")!.textContent!; expect(text).toContain("음악"); expect(text).not.toMatch(/\d/); await press("yes"); expect(q("[role=status]")!.textContent).toBe(ko.waitingGroup);
});
it("turned on: WAKA says at home that it goes, before anybody it found, and says it once", async () => {
  await open(); await act(async () => { window.dispatchEvent(new CustomEvent("waka:introductions-changed", { detail: { source: "people" } })); }); await settle();
  expect(q("[role=status]")!.textContent).toBe(ko.out); expect(q(".waka-people-guest")).toBeNull(); await press("home"); expect(q("[data-people-door]")!.textContent).toContain(ko.knock);
});
it("a line that did not go stays in the field, whether the server was in trouble or another device changed it", async () => {
  await open(); await press("who"); await press("swap");
  const field = () => q<HTMLTextAreaElement>("textarea")!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), "지금 고친 한 줄"); field().dispatchEvent(new Event("input", { bubbles: true })); });
  server.refuse = { status: 500, code: "x" }; await press("line"); expect(field().value).toBe("지금 고친 한 줄"); expect(q(".waka-account-failed")!.textContent).toBe(ko.failed);
  server.refuse = { status: 409, code: "line_changed_elsewhere" }; server.line = "다른 기기의 한 줄"; await press("line"); expect(field().value).toBe("지금 고친 한 줄"); expect(q(".waka-account-failed")!.textContent).toContain("다른 기기의 한 줄");
  server.refuse = undefined; await press("line"); expect(q("textarea")).toBeNull(); expect(sent.at(-1)![1]).toMatchObject({ line: "지금 고친 한 줄" });
});
