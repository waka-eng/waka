// @vitest-environment jsdom
/**
 * A TALK BETWEEN PEOPLE: who said what without a colour, what is never said about
 * somebody else, and every way out of it (goal `people-you-share-it-with`, slice 3).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, keeps one talk as
 * the server would, so the real page, hook, client and words run. `matchMedia`, which this
 * page does not have, says reduced motion.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PeopleList } from "../src/components/people/PeopleList";
import { seated } from "../src/components/people/PeopleSeats";
import { askNow, PeopleTalk, turnsOf } from "../src/components/people/PeopleTalk";
import type { ApiPeopleAsk, ApiPeopleChat, ApiPeoplePerson } from "../src/lib/api/people";
import ko from "../src/lib/i18n/people/ko-KR.json";

const person = (id: string, name: string, hue: number, me = false): ApiPeoplePerson => ({ id, me, colour: { key: id, name, hue, shade: null }, name: null, here: true });
const LILAC = person("li", "라일락빛", 270), ME = person("me", "살구빛", 30, true), GRASS = person("gr", "풀빛", 120);
const FIRST: ApiPeopleAsk = { id: "a1", kind: "first", text: "요즘 배우고 싶은 게 있어요?", at: "2026-12-29T01:00:00Z", mine: null };
const said = (id: string, by: string, body: string, at = "2026-12-29T02:00:00Z") => ({ id, by, body, at });
const talk = (change: Partial<ApiPeopleChat> = {}): ApiPeopleChat => ({ id: "c1", kind: "two", topic: null, people: [LILAC], me: ME, unread: false, muted: false, over: false, mine: false, link: null, messages: [], older: false, asks: [FIRST], plan: null, back: [], canTell: false, ...change });

let host: HTMLDivElement, root: Root, chat: ApiPeopleChat, sent: Array<[string, Record<string, unknown>]>, refuse: { status: number; code: string; help?: string } | null, help: string | undefined;
const closed = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  chat = talk(); sent = []; refuse = null; help = undefined; closed.mockClear();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => {
    const at = path.replace(/^.*\/people/, "").replace("/chats/c1", ""), body = init?.body ? JSON.parse(String(init.body)) : null;
    if (init?.method !== "POST") return Response.json(path.includes("chats") ? { chat } : { finding: {}, chats: [{ ...chat, unread: true, last: { by: "li", text: "ㅋㅋ 배고파", at: "" } }], found: [], lines: [] });
    if (at !== "/read") sent.push([at, body]);
    if (refuse) return Response.json({ error: "no", code: refuse.code, help: refuse.help }, { status: refuse.status });
    if (at === "/messages") { const message = said(body.id, "me", body.body); chat = { ...chat, messages: [...chat.messages, message] }; return Response.json({ message, help }, { status: 201 }); }
    if (at === "/messages/back") chat = { ...chat, messages: chat.messages.filter((one) => one.id !== body.message), back: [body.message] };
    if (at === "/answers") chat = { ...chat, asks: chat.asks.map((ask) => (ask.id === body.ask ? { ...ask, mine: body.value } : ask)) };
    if (at === "/answers/back") chat = { ...chat, asks: chat.asks.map((ask) => (ask.id === body.ask ? { ...ask, mine: null } : ask)) };
    if (at === "/block" || at === "/report") chat = { ...chat, over: true, messages: [], asks: [] };
    return Response.json(at === "/leave" ? { ok: true } : { chat });
  }));
});
/* A half written line is held for the page's life: each test leaves the field empty. */
afterEach(async () => { if (document.querySelector("[data-people-talk] textarea")) await write(""); await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const settle = async () => { for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((next) => setTimeout(next, 0)); }); };
const open = async () => { await act(async () => root.render(<PeopleTalk id="c1" locale="ko-KR" onClose={closed} />)); await settle(); };
const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector), page = () => q("[data-people-talk]")!, field = () => q<HTMLTextAreaElement>("textarea")!;
const tap = async (selector: string) => { await act(async () => q(selector)!.click()); await settle(); }, press = (name: string) => tap(`[data-people-act="${name}"]`);
const write = async (text: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), text); field().dispatchEvent(new Event("input", { bubbles: true })); }); };

it("says in every talk that WAKA is in it", async () => { chat = talk({ asks: [], messages: [said("1", "li", "하나")] }); await open(); expect(q(".waka-people-head")!.textContent).toContain(ko.wakaHere); });
it("the field answers WAKA's question; mine stays readable and comes back, and nothing says who has not answered", async () => {
  await open(); expect(field().placeholder).toBe(ko.answerHint);
  await write("기타요"); await press("send"); expect(sent[0]).toEqual(["/answers", { ask: "a1", value: { text: "기타요" } }]);
  expect(q(".waka-people-given")!.textContent).toContain("기타요"); expect(page().textContent).toContain("라일락빛도 답하면 같이 보여요."); expect(field().placeholder, "and they can go on writing").toBe(ko.message);
  await press("answer-back"); expect(q(".waka-people-given")).toBeNull(); expect(field().value, "their words are back in the field").toBe("기타요");
});
it("the question can be left alone: just talk", async () => {
  await open(); await press("aside"); expect(q("[data-people-ask]")).toBeNull(); await write("안녕하세요"); await press("send"); expect(sent[0]![0]).toBe("/messages");
});
it("both answered: both stand together, with whose each is", async () => {
  chat = talk({ asks: [{ ...FIRST, mine: { text: "기타요" }, answers: [{ by: "li", value: { text: "필름 카메라요" } }] }] }); await open();
  expect([...document.querySelectorAll(".waka-people-both li")].map((one) => [...one.children].map((part) => part.textContent))).toEqual([["라일락빛", "필름 카메라요"], ["나", "기타요"]]); expect(q("[data-people-ask]")).toBeNull();
});
it("a reader hears the name before every message, and side and name say it without a colour", async () => {
  chat = talk({ asks: [], messages: [said("1", "li", "하나"), said("2", "li", "둘"), said("3", "me", "셋")] }); await open();
  expect([...document.querySelectorAll("p.waka-people-word")].map((one) => one.textContent)).toEqual(["라일락빛: 하나", "라일락빛: 둘", "나: 셋"]);
  expect([...document.querySelectorAll<HTMLElement>(".waka-people-turn")].map((one) => [one.querySelector(".waka-people-by")!.textContent, one.hasAttribute("data-mine")])).toEqual([["라일락빛", false], ["나", true]]);
});
it("nobody is a number: a group's page and who is in it carry none", async () => {
  chat = talk({ kind: "group", topic: "오래 좋아하는 법", people: [LILAC, GRASS], asks: [], messages: [said("1", "li", "하나"), said("2", "gr", "둘")] }); await open(); expect(page().textContent).not.toMatch(/\d/); await press("more"); expect(page().textContent).not.toMatch(/\d/);
});
it("what was refused stays in the field and says why, with where help is beside it when there is pain in it", async () => {
  chat = talk({ asks: [] }); await open(); refuse = { status: 400, code: "words_held", help: "도움이 있는 곳" }; await write("hello"); await press("send");
  expect(field().value).toBe("hello"); expect(q(".waka-people-status")!.textContent).toBe(ko.heldWords); expect(q(".waka-people-help")!.textContent).toContain("도움이 있는 곳");
  refuse = null; await write("other words"); expect(q(".waka-people-help"), "it stays while they write").toBeTruthy(); await press("send"); expect(q(".waka-people-help")).toBeNull();
});
it("pressed again after nothing came back, it is the same message", async () => {
  chat = talk({ asks: [] }); await open(); refuse = { status: 503, code: "" }; await write("hello"); await press("send"); refuse = null; await press("send"); expect(sent).toHaveLength(2); expect(new Set(sent.map(([, body]) => body.id)).size).toBe(1); expect(field().value).toBe("");
});
it("what they type while a message is on its way is still there when it has gone", async () => {
  chat = talk({ asks: [] }); await open(); const real = globalThis.fetch; let go!: () => void; const held = new Promise<void>((next) => { go = next; });
  vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => { if (path.endsWith("/messages")) await held; return real(path, init); }));
  await write("hello"); await press("send"); await write("hello and one more thing"); await act(async () => go()); await settle();
  expect(sent.map(([, body]) => body.body)).toEqual(["hello"]); expect(field().value).toBe("and one more thing");
});
it("a message that went through can bring where help is, for the writer", async () => {
  chat = talk({ asks: [] }); help = "도움이 있는 곳"; await open(); await write("words"); await press("send"); expect(q(".waka-people-help")!.textContent).toContain("도움이 있는 곳"); expect(field().value).toBe("");
});
it("a link opens apart and is told nothing; a photo is refused kindly", async () => {
  chat = talk({ asks: [], messages: [said("1", "li", "봐요 https://example.test/a 좋아요")] }); await open(); const link = q<HTMLAnchorElement>(".waka-people-word a")!; expect([link.href, link.target, link.rel]).toEqual(["https://example.test/a", "_blank", "noreferrer noopener nofollow ugc"]);
  await act(async () => { field().dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [new File(["x"], "x.png")], getData: () => "" } })); }); expect(q(".waka-people-status")!.textContent).toBe(ko.noPhoto);
});
it("something I said is taken back: only mine can be pressed, and in that moment they are told it is held a week", async () => {
  chat = talk({ asks: [], messages: [said("1", "li", "하나"), said("2", "me", "둘")] }); await open(); await press("more"); await press("take-back");
  expect([...document.querySelectorAll<HTMLElement>("[data-people-pick]")].map((one) => one.dataset.peoplePick)).toEqual(["2"]); expect(page().textContent).toContain(ko.backFine); await tap("[data-people-pick]");
  expect(sent).toEqual([["/messages/back", { message: "2" }]]); expect(q(".waka-people-said")!.textContent).not.toContain("둘"); expect(q(".waka-people-status")!.textContent).toBe(ko.backDone);
});
it("blocking and reporting are two presses away, and say first that nobody is told", async () => {
  chat = talk({ asks: [], messages: [said("1", "li", "하나"), said("2", "me", "둘")] }); await open(); await press("more"); await press("away"); expect(page().textContent).toContain(ko.awayFine); expect(q("[data-people-act=block]")).toBeTruthy();
  await press("report"); await tap("[data-people-reason=pushing]"); expect(sent).toEqual([]); expect(q("[data-people-pick='2']"), "only their words").toBeNull(); await tap("[data-people-pick='1']");
  expect(sent).toEqual([["/report", { person: "li", reason: "pushing", message: "1" }]]); expect(page().textContent).toContain(ko.reported); expect(page().textContent).toContain(ko.over);
});
it("Escape goes one step up at a time, never out of the talk from inside its page", async () => {
  const up = async () => { await act(async () => page().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))); await settle(); };
  await open(); await press("more"); await press("leave"); await up(); expect(q("[data-people-more]")!.dataset.peopleMore).toBe("who"); await up(); expect(q("[data-people-more]")).toBeNull(); expect(closed).not.toHaveBeenCalled(); await up(); expect(closed).toHaveBeenCalledOnce();
});
it("a \"<\" anybody can see leaves it: as it loads, in the talk, when it is over, and from its page back to the talk", async () => {
  const back = () => { const all = [...page().querySelectorAll<HTMLButtonElement>("button")].filter((one) => one.matches(".waka-back") && !one.closest("[aria-hidden]")); expect(all).toHaveLength(1); return all[0]!; };
  const leave = async (times: number) => { await act(async () => back().click()); await settle(); expect(closed).toHaveBeenCalledTimes(times); };
  await open(); await leave(1); await press("more"); await leave(1); expect(q("[data-people-more]")).toBeNull(); await leave(2);
  chat = talk({ over: true, messages: [], asks: [] }); await act(async () => root.unmount()); root = createRoot(host); await open(); await leave(3);
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {}))); await act(async () => root.unmount()); root = createRoot(host); await open(); await leave(4);
});
it("a message taken back goes though it is older than what the server answers with", async () => {
  chat = talk({ asks: [], older: true, messages: [said("2", "li", "둘")] }); const all = chat; await open(); const before = [said("0", "me", "지울 말"), said("1", "li", "하나")];
  const real = globalThis.fetch; vi.stubGlobal("fetch", vi.fn(async (path: string, init?: RequestInit) => (path.includes("before=") ? Response.json({ chat: { ...all, older: false, messages: before } }) : real(path, init)))); await press("older"); expect(page().textContent).toContain("지울 말");
  await press("more"); await press("take-back"); await tap("[data-people-pick='0']"); expect(q(".waka-people-said")!.textContent).not.toContain("지울 말"); expect(q(".waka-people-said")!.textContent).toContain("하나");
});
it("and it goes from the other's open page at its next reading", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  try {
    chat = talk({ asks: [], messages: [said("1", "li", "지운 말"), said("2", "me", "둘")] }); await open(); expect(page().textContent).toContain("지운 말");
    chat = { ...chat, messages: [said("2", "me", "둘")], back: ["1"] }; await act(async () => { vi.advanceTimersByTime(4_100); }); await settle(); expect(page().textContent).not.toContain("지운 말"); expect(page().textContent).toContain("둘");
  } finally { vi.useRealTimers(); }
});
it("over as they pressed send: where help is stands on the ended page too", async () => {
  chat = talk({ asks: [] }); await open(); await write("words"); chat = { ...chat, over: true, canTell: true, messages: [] }; refuse = { status: 409, code: "over", help: "도움이 있는 곳" }; await press("send");
  expect(q("textarea")).toBeNull(); expect(q(".waka-people-help")!.textContent).toBe("도움이 있는 곳"); expect(page().textContent).toContain(ko.overFine);
});
it("they said something cruel and left: it can be told from the ended page, while it is there", async () => {
  chat = talk({ over: true, canTell: true, asks: [], people: [{ ...LILAC, id: "c1", here: false }] }); await open(); await press("report-over"); expect(page().textContent).toContain(ko.reportOverFine); await tap("[data-people-reason=unkind]");
  expect(sent).toEqual([["/report", { person: "c1", reason: "unkind", message: null }]]); expect(page().textContent).toContain(ko.reported);
});
it("after the week there is nothing to tell with, and no button that says there is", async () => { chat = talk({ over: true, asks: [] }); await open(); expect(q("[data-people-act=report-over]")).toBeNull(); });
it("leaving says what comes of it first", async () => {
  await open(); await press("more"); await press("leave"); expect(page().textContent).toContain(ko.leaveFine); expect(sent).toEqual([]); await press("leave-now"); expect(sent[0]![0]).toBe("/leave"); expect(closed).toHaveBeenCalledOnce();
});
it("names wait until both have said something, and a yes is said to once", async () => {
  const names: ApiPeopleAsk = { id: "n", kind: "names", text: "서로 이름을 알려 줄까요?", at: "2026-12-29T01:00:00Z", mine: null }; expect(askNow(talk({ asks: [names], messages: [said("1", "li", "하나")] }), new Set())).toBeNull();
  chat = talk({ asks: [names], messages: [said("1", "li", "하나"), said("2", "me", "둘")] }); await open(); await press("yes"); expect(q("[data-people-ask]")).toBeNull(); expect(q(".waka-people-status")!.textContent).toBe(ko.saidOnce);
});
it("six sit at most, whoever spoke last; everybody is on the page of who is here", async () => {
  const many = Array.from({ length: 11 }, (_, n) => person(`p${n}`, `빛 ${"가나다라마바사아자차카"[n]}`, n * 30)); chat = talk({ kind: "group", topic: "x", people: many, asks: [], messages: [said("1", "p9", "하나"), said("2", "p10", "둘")] });
  const sit = seated(chat).map((one) => one.id); expect(sit).toHaveLength(5); expect(sit).toEqual(expect.arrayContaining(["p9", "p10"])); await open(); await press("more"); expect(document.querySelectorAll(".waka-people-list > li")).toHaveLength(13);
});
it("somebody who is gone keeps no name over their words", () => { expect(turnsOf(talk({ asks: [], people: [], messages: [said("1", "gone", "하나")] }))[0]!.who).toBeNull(); });
it("the list: who and the last words, lit when something is new, and never how much", async () => {
  const opened = vi.fn(); await act(async () => root.render(<PeopleList locale="ko-KR" open={null} onTalk={opened} />)); await settle(); const row = q("[data-people-chat]")!;
  expect(row.hasAttribute("data-new")).toBe(true); expect(row.textContent).toContain("ㅋㅋ 배고파"); expect(row.textContent).not.toMatch(/\d/); await act(async () => row.click()); expect(opened).toHaveBeenCalledWith("c1");
});
