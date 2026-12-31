// @vitest-environment jsdom
/**
 * A GROUP BY LINK: asking friends one thing, sending it, and coming in by answering it
 * (goal `people-you-share-it-with`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, answers as the server
 * does for one group and one link. `lib/auth-context` says who is signed in, since no
 * session is under test. `matchMedia`, which this page does not have, says reduced motion.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const AUTH = vi.hoisted(() => ({ isAuthenticated: true, profile: { id: "p1", preferredLocale: "ko-KR" } as { id: string; preferredLocale: string } | null }));
vi.mock("../src/lib/auth-context", () => ({ useAuth: () => AUTH, useOptionalAuth: () => null }));

import { PeopleList } from "../src/components/people/PeopleList";
import { PeopleTalk } from "../src/components/people/PeopleTalk";
import ko from "../src/lib/i18n/people/ko-KR.json";
import PeopleLink from "../src/pages/PeopleLink";

const TOKEN = "t".repeat(43), QUESTION = "좋아하다 식은 거 하나씩 말해 볼래?";
const colour = (key: string, name: string, hue: number) => ({ key, name, hue, shade: null });
const MAKER = { id: "m", me: false, colour: colour("apricot", "살구빛", 30), name: null, here: true }, ME = { ...MAKER, id: "me", me: true, colour: colour("lilac", "라일락빛", 270) };
const group = (change: object = {}) => ({ id: "g1", kind: "group", topic: QUESTION, people: [MAKER], me: ME, unread: false, muted: false, over: false, mine: false, link: null, messages: [], older: false, plan: null, back: [], canTell: false,
  asks: [{ id: "a1", kind: "first", text: QUESTION, at: "2026-12-30T01:00:00Z", mine: { text: "기타" }, answers: [{ by: "m", value: { text: "다이어리" } }] }], ...change });

let host: HTMLDivElement, root: Root, sent: Array<[string, string, Record<string, unknown>]>, refuse: { status: number; code: string; help?: string } | null, chat: ReturnType<typeof group>, at: string, shared: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  AUTH.isAuthenticated = true; AUTH.profile = { id: "p1", preferredLocale: "ko-KR" }; sessionStorage.clear(); localStorage.setItem("waka.ui.locale", "ko-KR"); sent = []; refuse = null; chat = group(); at = ""; shared = vi.fn(async () => undefined);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(navigator, "share", { value: shared, configurable: true });
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const what = path.replace(/^.*\/people/, ""), body = init?.body ? JSON.parse(String(init.body)) : {}, method = init?.method ?? "GET";
    if (method !== "GET" && !what.endsWith("/read")) sent.push([method, what, body]);
    if (refuse && method !== "GET") return Response.json({ error: "no", code: refuse.code, help: refuse.help }, { status: refuse.status });
    if (what === "/links/open") return Response.json({ link: { topic: QUESTION, by: { name: null, colour: MAKER.colour }, as: AUTH.isAuthenticated ? ME.colour : null, wakaReads: true } });
    if (what === "/chats") return Response.json({ chat: group({ id: "g2", topic: body.topic, mine: true }), link: { token: TOKEN, until: "" } }, { status: 201 });
    if (what.endsWith("/link")) return Response.json({ link: method === "DELETE" ? null : { token: TOKEN, until: "" } });
    return Response.json(what === "" ? { finding: {}, chats: [], found: [], lines: [] } : { chat });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); delete (navigator as { share?: unknown }).share; });
const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((next) => setTimeout(next, 0)); }); };
const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector), text = () => document.body.textContent!;
const press = async (name: string) => { await act(async () => q(`[data-people-act="${name}"]`)!.click()); await settle(); };
const up = async () => { await act(async () => q("[data-people-start]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))); await settle(); };
const write = async (words: string) => { const field = q<HTMLTextAreaElement>("textarea")!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, words); field.dispatchEvent(new Event("input", { bubbles: true })); }); };
const Where = () => { const here = useLocation(); at = here.pathname + here.search + here.hash + JSON.stringify(here.state); return null; };
const link = async (hash = `#${TOKEN}`) => { await act(async () => root.render(<MemoryRouter initialEntries={[`/sit${hash}`]}><Where /><Routes><Route path="/sit" element={<PeopleLink />} /><Route path="*" element={<p>elsewhere</p>} /></Routes></MemoryRouter>)); await settle(); };

it("asks one thing, says what is true before the press, and answering is coming in", async () => {
  await link(); expect(q("h1")!.textContent).toBe(QUESTION); for (const words of ["살구빛의 질문", ko.linkRule, "라일락빛으로 보여요"]) expect(text()).toContain(words);
  expect(q(".jar-char-bubble-body button"), "nothing in the bubble is pressed").toBeNull();
  await write("기타"); await press("join"); expect(sent.at(-1)!.slice(1)).toEqual(["/links/join", expect.objectContaining({ token: TOKEN, as: "colour", answer: "기타" })]);
  expect(q("[data-people-talk]")).toBeTruthy(); expect(text()).toContain("다이어리"); expect(sessionStorage.length, "the link is kept no longer than it is needed").toBe(0);
});
it("by name only when they choose it", async () => { await link(); await press("seen-as"); expect(text()).toContain(ko.inName); await write("기타"); await press("join"); expect(sent.at(-1)![2]).toMatchObject({ as: "name" }); });
it("refused words stay in the field, with where help is, and nobody came in", async () => {
  await link(); await write("words"); refuse = { status: 400, code: "words_held", help: "도움이 있는 곳" }; await press("join");
  expect(q("[data-people-talk]")).toBeNull(); expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("words"); expect(text()).toContain(ko.heldWords); expect(q(".waka-people-help")!.textContent).toBe("도움이 있는 곳");
});
it("signed out: the question and who asks, and no address the server is told holds the link", async () => {
  AUTH.isAuthenticated = false; AUTH.profile = null; await link(); expect(text()).toContain(QUESTION); expect(text()).toContain("살구빛의 질문"); expect(q("textarea")).toBeNull();
  for (const one of document.querySelectorAll<HTMLAnchorElement>("a[data-act]")) expect(one.getAttribute("href")).not.toContain(TOKEN);
  await act(async () => q("[data-act=sign-up]")!.click()); expect(at, "Google's way sends all of this to the server").toBe('/login?signup=1&returnTo=%2Fsit{"from":"/sit"}');
  AUTH.isAuthenticated = true; await act(async () => root.unmount()); root = createRoot(host); await link(""); expect(q("h1")!.textContent, "back from signing in, with nothing after the #").toBe(QUESTION);
});
it("with no link to open it asks for the one they were sent, and asks the server nothing", async () => { await link(""); expect(text()).toContain(ko.linkLost); expect(sent).toEqual([]); });
it("closed is one answer, and says what to do", async () => { refuse = { status: 404, code: "link_closed" }; await link(); expect(text()).toContain(ko.linkClosed); expect(text()).toContain(ko.linkClosedFine); });
it("asking friends: one line, or one WAKA picks, then the link goes out with the question", async () => {
  const opened = vi.fn(); await act(async () => root.render(<PeopleList locale="ko-KR" open={null} onTalk={opened} />)); await settle(); await press("start"); expect(text()).toContain(ko.startFine);
  await press("pick-one"); expect(q<HTMLTextAreaElement>("textarea")!.value).not.toBe(""); await write(QUESTION); await press("begin"); expect(sent[0]!.slice(1)).toEqual(["/chats", expect.objectContaining({ topic: QUESTION, as: "colour" })]);
  expect(q("h1")!.textContent).toBe(QUESTION); await press("send-link"); expect(shared).toHaveBeenCalledWith({ text: QUESTION, url: `${location.origin}/sit#${TOKEN}` });
  await up(); expect(opened).toHaveBeenCalledWith("g2");
});
it("where nothing can be handed over it is copied, and says so", async () => {
  delete (navigator as { share?: unknown }).share; const copied = vi.fn(async () => undefined); Object.defineProperty(navigator, "clipboard", { value: { writeText: copied }, configurable: true });
  await act(async () => root.render(<PeopleList locale="ko-KR" open={null} onTalk={() => {}} />)); await settle(); await press("start"); await write(QUESTION); await press("begin"); await press("send-link");
  expect(copied).toHaveBeenCalledWith(`${QUESTION}\n${location.origin}/sit#${TOKEN}`); expect(text()).toContain(ko.linkCopied);
});
it("its maker, and nobody else, sends a new link or closes it", async () => {
  await act(async () => root.render(<PeopleTalk id="g1" locale="ko-KR" onClose={() => {}} />)); await settle(); await press("more"); expect(q("[data-people-act=new-link]")).toBeNull(); expect(q("[data-people-act=close-link]")).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host); chat = group({ mine: true, link: { until: "" } }); await act(async () => root.render(<PeopleTalk id="g1" locale="ko-KR" onClose={() => {}} />)); await settle();
  await press("more"); await press("new-link"); expect(sent.at(-1)!.slice(0, 2)).toEqual(["POST", "/chats/g1/link"]); expect(q("[data-people-act=send-link]")).toBeTruthy();
  await up(); await press("more"); await press("close-link"); expect(sent.at(-1)!.slice(0, 2)).toEqual(["DELETE", "/chats/g1/link"]); expect(text()).toContain(ko.linkOff);
});
it("between two, others are asked in a group of its own", async () => {
  chat = group({ kind: "two", topic: null }); const opened = vi.fn(); await act(async () => root.render(<PeopleTalk id="g1" locale="ko-KR" onClose={() => {}} onTalk={opened} />)); await settle();
  await press("more"); await press("others"); const all = [...document.querySelectorAll("textarea")]; expect(all.length).toBeGreaterThan(0); expect(q("[data-people-start=ask]")).toBeTruthy();
});
