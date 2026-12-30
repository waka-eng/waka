// @vitest-environment jsdom
/**
 * TURNING ON FINDING PEOPLE: what somebody else will see is shown before the yes, and
 * nothing is turned on by anything but that press (goal `people-you-share-it-with`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, keeps one
 * person's answer as the server would, so the real page, client and words run.
 * `matchMedia`, which this page does not have, says reduced motion.
 */
import { readFileSync } from 'node:fs';
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PeopleDoor } from "../src/components/people/PeopleDoor";
import { PeopleLine } from "../src/components/people/PeopleLine";
import type { Introductions } from "../src/lib/introductions";
import { nightHere } from "../src/lib/api/people";
import { colourLight } from "../src/lib/people-colour";
import en from "../src/lib/i18n/people/en-US.json";
import ko from "../src/lib/i18n/people/ko-KR.json";
import type { SupportedLocale } from "../src/lib/locales";

let host: HTMLDivElement, root: Root, sent: any[], server: any, refuse: { status: number; code: string } | null;
let help: string | undefined;
const done = vi.fn(), back = vi.fn(), step: { current: (() => boolean) | null } = { current: null };
const colour = (key: string, name: string, hue: number) => ({ key, name, hue, shade: null });
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sent = []; refuse = null; help = undefined; done.mockClear(); back.mockClear();
  server = { finding: { on: false, line: null, revision: 0, lineGone: false, thoughtChanged: false }, offer: false, thoughts: [{ id: "t1", line: "One thought of mine" }, { id: "t2", line: "Another thought" }], seenAs: { colours: [colour("lilac", "Lilac", 270), colour("mint", "Mint", 150)], name: null } };
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method !== "PUT") return Response.json(server);
    const body = JSON.parse(String(init.body)); sent.push(body);
    if (refuse) return Response.json({ error: "no", code: refuse.code }, { status: refuse.status });
    server = { ...server, finding: { ...server.finding, on: body.on, ...(body.line === undefined ? {} : { line: body.line, revision: body.revision + 1, lineGone: false }) } };
    return Response.json({ ...server, help });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const settle = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise((next) => setTimeout(next, 0)); }); };
const open = async (locale: SupportedLocale = "en-US") => { await act(async () => root.render(<PeopleLine locale={locale} back={{ kind: "back", onBack: back }} stepBack={step} onDone={done} />)); await settle(); };
const q = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const press = async (name: string) => { await act(async () => q<HTMLButtonElement>(`[data-people-act="${name}"]`)!.click()); await settle(); };
const write = async (text: string) => { const field = q<HTMLTextAreaElement>("textarea")!; await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text); field.dispatchEvent(new Event("input", { bubbles: true })); }); };

it("shows the card as another will see it, and nothing is sent until the one press; then exactly that line goes", async () => {
  await open();
  expect(q(".waka-people-card")!.textContent).toContain("This is all they will see."); expect(q(".waka-people-line")!.textContent).toBe("One thought of mine"); expect(q(".waka-people-name")!.textContent).toBe("Lilac");
  await press("colour"); expect(q(".waka-people-name")!.textContent).toBe("Mint"); expect(sent).toEqual([]);
  await press("know"); const know = [...host.querySelectorAll(".waka-people-know > li")].map((one) => one.textContent);
  expect(know).toEqual([en.ruleHidden, en.ruleClose, en.knowYes, en.ruleWaka, en.knowHeld, en.ruleAdult]); expect(q(".waka-people")!.lastElementChild).toBe(q("[data-people-act=on]")); expect(sent).toEqual([]);
  await press("all"); for (const rule of ["ruleHidden", "ruleYes", "ruleClose", "ruleWaka", "ruleHeld", "ruleAdult"] as const) expect(host.textContent).toContain(en[rule]);
  expect(step.current!()).toBe(true); await settle(); const heard = vi.fn(); window.addEventListener("waka:introductions-changed", heard);
  await press("on"); expect(sent).toEqual([{ on: true, line: "One thought of mine", from: "t1", revision: 0, night: nightHere() }]);
  expect(done).toHaveBeenCalledOnce(); expect((heard.mock.calls[0]![0] as CustomEvent).detail).toEqual({ source: "people" }); window.removeEventListener("waka:introductions-changed", heard);
});
it("the way back goes one step at a time, and only then leaves", async () => {
  await open(); expect(step.current!()).toBe(false); await press("know"); expect(step.current!()).toBe(true); await settle(); expect(q(".waka-people-card")).toBeTruthy(); expect(back).not.toHaveBeenCalled();
});
it("a line that sounds like being hurt is taken, and where help is stands there instead of home", async () => {
  help = "Help is here"; await open(); await press("know"); await press("on"); expect(q(".waka-people-help")!.textContent).toBe("Help is here"); expect(done).not.toHaveBeenCalled();
});
it("their own words, or another thought: the card shows them before the yes", async () => {
  await open(); await press("edit"); await write("ㅋㅋ 배고파\n"); await press("line"); expect(sent).toEqual([]); expect(q(".waka-people-line")!.textContent).toBe("ㅋㅋ 배고파");
  await press("edit"); await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-people-others button")].find((one) => one.textContent === "Another thought")!.click()); await press("line"); await press("know"); await press("on");
  expect(sent[0]).toMatchObject({ line: "Another thought", from: "t2" });
});
it("with nothing to go by it asks for a line first, and there is nothing to turn on until there is one", async () => {
  server.thoughts = []; await open("ko-KR"); expect(q("textarea")!.getAttribute("placeholder")).toBe(ko.editHint); expect(q("[data-people-act=on]")).toBeNull(); expect(q<HTMLButtonElement>("[data-people-act=line]")!.disabled).toBe(true);
  await write("요즘 하는 생각"); await press("line"); await press("know"); await press("on"); expect(sent[0]).toMatchObject({ line: "요즘 하는 생각", from: null });
});
it("on: the same card, a changed line goes at once, and stopping says what stays", async () => {
  server.finding = { on: true, line: "What they see", revision: 3, lineGone: false, thoughtChanged: false }; server.seenAs.name = "Haneul"; await open();
  expect(q("[data-people-act=on]")).toBeNull(); expect(host.textContent).toContain("Haneul"); expect(host.textContent).toContain(en.turnOffFine);
  await press("edit"); await write("A new line"); await press("line"); expect(sent[0]).toMatchObject({ on: true, line: "A new line", revision: 3 });
  await press("off"); expect(sent[1]).toEqual({ on: false, revision: 4, night: nightHere() }); expect(q("[data-people-act=know]")).toBeTruthy();
});
it("a line that went with its thought is asked for again; one changed elsewhere is read again, never written over", async () => {
  server.finding = { on: true, line: null, revision: 2, lineGone: true, thoughtChanged: false }; await open(); expect(q("textarea")).toBeTruthy(); expect(host.textContent).toContain(en.lineGone);
  await write("Mine"); refuse = { status: 409, code: "line_changed_elsewhere" }; server.finding = { on: true, line: "From the other phone", revision: 5, lineGone: false, thoughtChanged: false };
  await press("line"); expect(q("[role=alert]")!.textContent).toBe(en.elsewhereLine.replace("{line}", "From the other phone")); expect(sent).toHaveLength(1);
  /* What they typed is still theirs to send, over a line they have now read; or to let go of. */
  expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("Mine"); refuse = null; await press("line"); expect(sent[1]).toMatchObject({ line: "Mine", from: null, revision: 5 }); expect(q(".waka-people-line")!.textContent).toBe("Mine");
  server.finding = { ...server.finding, line: "Again elsewhere", revision: 9 }; await press("edit"); await write("Mine too"); refuse = { status: 409, code: "line_changed_elsewhere" }; await press("line");
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>(".waka-people-acts button")].find((one) => one.textContent === en.cancel)!.click()); expect(q(".waka-people-line")!.textContent).toBe("Again elsewhere");
});
it("a server in trouble leaves the typed line in the field, and the same press sends it", async () => {
  server.finding = { on: true, line: "What they see", revision: 3, lineGone: false, thoughtChanged: false }; await open(); await press("edit"); await write("A new line"); refuse = { status: 500, code: "x" }; await press("line");
  expect(q<HTMLTextAreaElement>("textarea")!.value).toBe("A new line"); expect(q("[role=alert]")!.textContent).toBe(en.failed); refuse = null; await press("line"); expect(sent[1]).toMatchObject({ line: "A new line", revision: 3 });
});
it("somebody who was stopped reads that and where to write, and nothing to press", async () => {
  server = { stopped: { text: "You cannot use this any more.", writeTo: "write@example.test" }, lines: [] }; await open();
  expect(q("[data-people-stopped]")!.textContent).toContain("You cannot use this any more."); expect(q<HTMLAnchorElement>("a")!.href).toBe("mailto:write@example.test"); expect(q("[data-people-act]")).toBeNull();
});
it("WAKA's offer turns nothing on: either answer is only that it was asked", async () => {
  const look = vi.fn(), answered = vi.fn(), intro = { people: { offer: true, found: null }, peopleAnswered: answered } as unknown as Introductions; const draw = () => act(async () => root.render(<PeopleDoor key={sent.length} intro={intro} locale="en-US" size={110} onLook={look} home={{ current: null }} onTalk={() => {}} onAway={() => {}} />));
  await draw(); await press("look"); expect(sent).toEqual([{ on: false, revision: 0, night: nightHere() }]); expect([look, answered].map((fn) => fn.mock.calls.length)).toEqual([1, 1]);
  await draw(); await press("no"); expect(sent[1].on).toBe(false); expect(look).toHaveBeenCalledOnce();
});
it("the words are in both languages and keep the catalog's rules", () => {
  expect(Object.keys(ko)).toEqual(Object.keys(en));
  for (const [key, line] of Object.entries(ko)) { expect(line, key).not.toMatch(/영감|노트|메모리|간직|당신|니다|코호트|남기기|초안|[-–—]/); expect(line.match(/\{\w+\}/g), key).toEqual((en as Record<string, string>)[key]!.match(/\{\w+\}/g)); }
  for (const [key, line] of Object.entries(en)) expect(line, key).not.toMatch(/\bnotes?\b|\bkept\b|could not|failed to|\bsaves\b|[–—]| - /i);
});
it("ten at night here, and a light for every colour that can be told from the ground", () => {
  expect(nightHere({ getTimezoneOffset: () => -540 } as Date)).toBe(780); expect(nightHere({ getTimezoneOffset: () => 480 } as Date)).toBe(360);
  for (let hue = 0; hue < 360; hue += 15) for (const shade of [null, "pale", "deep"] as const) { const [r, g, b] = colourLight({ hue, shade }); expect(0.2126 * r + 0.7152 * g + 0.0722 * b, `${hue} ${shade}`).toBeGreaterThan(110); }
  expect(colourLight({ hue: 270, shade: null })).toBe(colourLight({ hue: 270, shade: null }));
});

it("nobody is at the door on the days home asks for nothing (`still-days`)", () => {
  expect(readFileSync("src/pages/Home.tsx", "utf8")).toMatch(/atDoor = !stillDays && Boolean\(intro\.stage === 'people'/);
});
