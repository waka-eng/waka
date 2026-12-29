// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (who is here),
 * `lib/api/report` (what the server would send). `film/make-film`, `film/draw`
 * and `film/photos` because this browser has no encoder and no canvas: what is
 * held here is when the page asks, and what it sends. `fetch` is replaced to see
 * that nothing calls it, and `IS_REACT_ACT_ENVIRONMENT` is React's own switch
 * for a test. The people are invented.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetFilmPick, forgetGoneFilmPicks, readFilmPicks, useFilmIsThere } from "../src/lib/season-film";
import type { FilmLine, FilmLines } from "../src/lib/report-parts";

const served = vi.hoisted(() => ({ lines: null as unknown, reads: 0, refuses: null as { status?: number } | null }));
vi.mock("../src/lib/auth-context", () => {
  const who = { isLoading: false, account: { id: "account-a" }, profile: { id: "profile-a", name: "서이", preferredLocale: "ko-KR" } };
  return { useAuth: () => who };
});
vi.mock("../src/lib/api/report", () => ({ readFilmLines: async () => { served.reads += 1; if (served.refuses) throw served.refuses; return served.lines; } }));
vi.mock("../src/film/photos", () => ({ readPhotos: () => new Map(), sheetsOf: async () => [] }));
vi.mock("../src/film/draw", async original => ({ ...await original<object>(), filmFace: async () => undefined, filmOn: () => ({ lastsMs: 0, draw: () => undefined }) }));
vi.mock("../src/film/make-film", () => ({ FILM: { width: 1080, height: 1920, fps: 30 }, makeFilm: async () => new Blob(["film"], { type: "video/mp4" }) }));

import SeasonFilm from "../src/pages/SeasonFilm";

const line = (from: string, words: string, kind: FilmLine["kind"] = null): FilmLine => ({ from, words, kind, photo: null, ask: null, want: false });
const SEOI = [line("a", "빈 강의실", "place"), line("b", "엄마가 전화를 안 받는다", "said"), line("c", "밤 열한 시에 여는 꽃집"), line("d", "지우 언니가 준 귤")];
const given = (more: Partial<FilmLines> = {}): FilmLines => ({ season: "winter", quiet: false, lines: SEOI, ...more });
let root: Root | null = null, host: HTMLElement;
const rest = (ms = 30) => act(async () => { await new Promise(done => setTimeout(done, ms)); });
const close = async () => { await act(async () => root?.unmount()); root = null; host?.remove(); };
const open = async (what: FilmLines = given()) => {
  await close(); served.lines = what;
  host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
  await act(async () => root!.render(<MemoryRouter><SeasonFilm /></MemoryRouter>));
  await rest();
};
const button = (name: string) => { const found = [...document.querySelectorAll("button")].find(one => one.textContent === name); if (!found) throw new Error(`No button "${name}"`); return found; };
const press = async (...names: string[]) => { for (const name of names) { await act(async () => button(name).click()); await rest(); } };
const back = async () => { await act(async () => document.querySelector<HTMLElement>(".waka-back")!.click()); await rest(); };
const words = () => [...document.querySelectorAll("li")].map(one => one.textContent);
const lit = () => [...document.querySelectorAll('[aria-pressed="true"]')].map(one => one.textContent);
const asks = () => document.querySelector("h1")!.textContent;
const share = vi.fn(async (_: ShareData) => undefined), fetched = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear(); served.reads = 0; served.refuses = null; share.mockClear(); fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
  Object.assign(navigator, { share, canShare: () => true });
});
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

const writeLine = async (words: string) => {
  const field = document.querySelector("input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, words); field.dispatchEvent(new Event("input", { bubbles: true })); });
  await press("보기");
};
/** Past the rest after the last frame: the file is made. */
const made = () => rest(700);

describe("the film of their season", () => {
  it("lights nothing for them, and plays nothing before they picked", async () => {
    await open();
    expect([asks(), words(), lit()]).toEqual(["어떤 줄이 지나가면 좋을까요?", SEOI.map(one => one.words), []]);
    await press("다음");
    expect(lit()).toEqual([]);
    await press("보기"); await made();
    expect(asks()).toBe("마지막 장면은 어떤 줄로 할까요?");
    expect(document.querySelector("canvas")).toBeNull();
  });

  it("plays what they pressed, and gives a screen reader the same words in order", async () => {
    await open(); await press("빈 강의실", "엄마가 전화를 안 받는다", "엄마가 전화를 안 받는다");
    expect(lit()).toEqual(["빈 강의실"]);
    await press("다음", "밤 열한 시에 여는 꽃집", "보기");
    expect(asks()).toBe("서이의 겨울");
    expect(words()).toEqual(["나온 곳", "빈 강의실", "서이의 겨울, 끝나고 나오는 장면", "밤 열한 시에 여는 꽃집"]);
  });

  it("sends one file when they press, and nothing before; the server is only asked for the lines", async () => {
    await open(); await press("빈 강의실", "다음", "밤 열한 시에 여는 꽃집", "보기"); await made();
    expect(share).not.toHaveBeenCalled();
    await press("올리기");
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0]![0].files!.map(one => [one.name, one.type])).toEqual([["waka.mp4", "video/mp4"]]);
    expect([served.reads, fetched.mock.calls.length]).toEqual([1, 0]);
  });

  it("goes back one step at a time with what they picked still lit, and has it when they come again", async () => {
    await open(); await press("빈 강의실", "다음", "밤 열한 시에 여는 꽃집", "보기");
    await back(); expect(lit()).toEqual(["밤 열한 시에 여는 꽃집"]);
    await back(); expect(lit()).toEqual(["빈 강의실"]);
    await open(); expect(lit()).toEqual(["빈 강의실"]);
  });

  it("forgets a last scene on this device when its inspiration is gone", async () => {
    await open(); await press("빈 강의실", "다음", "밤 열한 시에 여는 꽃집");
    await open(given({ lines: SEOI.filter(one => one.from !== "c") })); await press("다음");
    expect(lit()).toEqual([]);
    expect(JSON.stringify({ ...localStorage })).not.toContain("꽃집");
  });

  it("forgets a pick the moment its inspiration is deleted, and only that one", async () => {
    await open(); await press("빈 강의실", "엄마가 전화를 안 받는다", "다음", "밤 열한 시에 여는 꽃집"); await close();
    for (const gone of ["b", "c"]) forgetFilmPick({ accountId: "account-a", profileId: "profile-a" }, gone);
    const kept = JSON.stringify({ ...localStorage });
    expect([kept.includes("빈 강의실"), kept.includes("엄마"), kept.includes("꽃집")]).toEqual([true, false, false]);
  });

  it("shows what they wrote before as a lit line when they come again, and keeps it while another is pressed", async () => {
    await open(); await press("다음", "직접 적기"); await writeLine("작은 부엌");
    await open(); await press("다음");
    expect([words()[0], lit()]).toEqual(["작은 부엌", ["작은 부엌"]]);
    await press("빈 강의실"); expect(lit()).toEqual(["빈 강의실"]);
    await press("작은 부엌", "보기"); expect(words().at(-1)).toBe("작은 부엌");
  });

  it("forgets one deleted on another device when home opens, by asking for the whole list and never for it", async () => {
    const scope = { accountId: "account-a", profileId: "profile-a" }, all = vi.fn(async () => ({ inspirations: [{ id: "a" }], short: false }));
    await forgetGoneFilmPicks(scope, all); expect(all).not.toHaveBeenCalled();
    await open(); await press("빈 강의실", "엄마가 전화를 안 받는다", "다음", "밤 열한 시에 여는 꽃집"); await close();
    await forgetGoneFilmPicks(scope, async () => ({ inspirations: [], short: true })); await forgetGoneFilmPicks(scope, async () => { throw new Error("no answer"); });
    expect(readFilmPicks(scope).goBy).toHaveLength(2);
    await forgetGoneFilmPicks(scope, all); expect(all.mock.calls).toEqual([[]]);
    expect(readFilmPicks(scope)).toEqual({ goBy: [{ from: "a", words: "빈 강의실" }], last: null });
  });

  it("asks about somebody named once, before it plays; saying no takes the line out", async () => {
    await open(); await press("지우 언니가 준 귤", "빈 강의실", "다음", "밤 열한 시에 여는 꽃집", "보기");
    expect(document.body.textContent).toContain("여기 나온 사람도 괜찮을까요?");
    await press("뺄게요");
    expect(words()).not.toContain("지우 언니가 준 귤");
    await back(); await press("직접 적기"); await writeLine("민수씨랑 바다");
    await press("괜찮아요");
    expect(words().at(-1)).toBe("민수씨랑 바다");
    await back(); await press("보기");
    expect(words().at(-1)).toBe("민수씨랑 바다");
  });

  it("says to press a last line first, with a name lit or none, and never asks about a film there is none of", async () => {
    await open(); await press("지우 언니가 준 귤", "다음", "보기");
    expect([asks(), document.querySelector("[role=status]")!.textContent]).toEqual(["마지막 장면은 어떤 줄로 할까요?", "마지막 장면이 될 줄을 하나 눌러 주세요."]);
    await press("지우 언니가 준 귤");
    expect(document.querySelector("[role=status]")!.textContent).toBe("");
    await press("보기", "뺄게요");
    expect(asks()).toBe("마지막 장면은 어떤 줄로 할까요?");
    await press("빈 강의실", "보기");
    expect(words()).toEqual(["빈 강의실"]);
  });

  it("asks somebody with only links for one line, and stands after a hard stretch until they press", async () => {
    await open(given({ lines: [] }));
    await writeLine("작은 부엌");
    expect(words()).toEqual(["작은 부엌"]);
    await open(given({ quiet: true }));
    expect(document.querySelector("h1, .waka-film-line")?.className ?? "").not.toContain("waka-film");
    await press("보기");
    expect(asks()).toBe("어떤 줄이 지나가면 좋을까요?");
  });

  it("takes no more than can be read, and says how to change one", async () => {
    const many = Array.from({ length: 11 }, (_, i) => line(`${i}`, `줄 ${"가나다라마바사아자차카"[i]}`));
    await open(given({ lines: many })); await press(...many.slice(0, 10).map(one => one.words));
    expect(lit()).toHaveLength(9);
    expect(document.querySelector("[role=status]")!.textContent).toBe("더 넣으려면 켜진 줄을 하나 꺼 주세요.");
    await press("줄 가");
    expect(document.querySelector("[role=status]")!.textContent).toBe("");
  });
});

describe("where the server does not have it", () => {
  const Way = ({ who, asks = true }: { who: string; asks?: boolean }) => <p>{useFilmIsThere(asks, who) ? "a way in" : "nothing"}</p>;
  const shows = async (what: JSX.Element) => { await close(); host = document.body.appendChild(document.createElement("div")); root = createRoot(host); await act(async () => root!.render(what)); await rest(); return document.body.textContent; };
  it("the page is home, with nothing said", async () => {
    served.refuses = { status: 404 };
    expect(await shows(<MemoryRouter initialEntries={["/season-film"]}><Routes><Route path="/season-film" element={<SeasonFilm />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>)).toBe("home");
  });
  it("another failure still says so, and can be tried again", async () => {
    served.refuses = { status: 500 };
    await open();
    expect(document.body.textContent).toContain("지금은 못 불러왔어요.");
    served.refuses = null; await press("다시 시도");
    expect(asks()).toBe("어떤 줄이 지나가면 좋을까요?");
  });
  it("shows no way in, and asks once; after no answer at all it asks again", async () => {
    served.refuses = { status: 404 };
    expect(await shows(<Way who="a" />)).toBe("nothing"); expect(await shows(<Way who="a" />)).toBe("nothing");
    expect(served.reads).toBe(1);
    served.refuses = {};
    expect(await shows(<Way who="b" />)).toBe("nothing");
    served.refuses = null; served.lines = given();
    expect(await shows(<Way who="b" />)).toBe("a way in");
    served.reads = 0;
    expect(await shows(<Way who="c" asks={false} />)).toBe("nothing"); expect(served.reads).toBe(0);
  });
});
