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

import { useFilmIsThere } from "../src/lib/season-film";
import type { ReportShown } from "../src/lib/report-parts";

const served = vi.hoisted(() => ({ report: null as unknown, calls: 0, reads: 0, refuses: null as { status?: number } | null }));
vi.mock("../src/lib/auth-context", () => {
  const who = { isLoading: false, account: { id: "account-a" }, profile: { id: "profile-a", name: "서이", preferredLocale: "ko-KR" } };
  return { useAuth: () => who };
});
vi.mock("../src/lib/api/report", () => ({ askForReport: async () => { served.calls += 1; if (served.refuses) throw served.refuses; return served.report; }, readReport: async () => { served.reads += 1; if (served.refuses) throw served.refuses; return served.report; } }));
vi.mock("../src/film/photos", () => ({ filmPhotosOf: async () => new Map() }));
vi.mock("../src/film/draw", async original => ({ ...await original<object>(), filmFace: async () => undefined, filmOn: () => ({ lastsMs: 0, draw: () => undefined }) }));
vi.mock("../src/film/make-film", () => ({ FILM: { width: 1080, height: 1920, fps: 30 }, makeFilm: async () => new Blob(["film"], { type: "video/mp4" }) }));

import FilmTry from "../src/pages/FilmTry";
import SeasonFilm from "../src/pages/SeasonFilm";

const report = (more: Partial<ReportShown> = {}): ReportShown => ({ state: "ready", pages: [], missing: null, more: false, quiet: false, titles: [{ words: "지우가 준 귤", ask: "someone" }],
  film: { season: "winter", scene: "밤 열한 시에 여는 꽃집", credits: [{ words: "빈 강의실", kind: "place", photo: null }] }, ...more });
let root: Root | null = null, host: HTMLElement;
const rest = (ms = 30) => act(async () => { await new Promise(done => setTimeout(done, ms)); });
const close = async () => { await act(async () => root?.unmount()); root = null; host?.remove(); };
const open = async (given: ReportShown) => {
  served.report = given;
  host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
  await act(async () => root!.render(<MemoryRouter><SeasonFilm /></MemoryRouter>));
  await rest();
};
const button = (name: string) => { const found = [...document.querySelectorAll("button")].find(one => one.textContent === name); if (!found) throw new Error(`No button "${name}"`); return found; };
const press = async (name: string) => { await act(async () => button(name).click()); await rest(); };
const words = () => [...document.querySelectorAll("li")].map(one => one.textContent);
const share = vi.fn(async (_: ShareData) => undefined), fetched = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear(); served.calls = served.reads = 0; served.refuses = null; share.mockClear(); fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
  Object.assign(navigator, { share, canShare: () => true });
});
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

const writeLine = async (line: string) => {
  const field = document.querySelector("input")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, line); field.dispatchEvent(new Event("input", { bubbles: true })); });
  await press("보기");
};
/** Past the rest after the last frame: the file is made. */
const made = () => rest(700);

describe("the film of their season", () => {
  it("gives a screen reader the words in the order they are seen", async () => {
    await open(report());
    expect(document.querySelector("h1")!.textContent).toBe("서이의 겨울");
    expect(words()).toEqual(["나온 곳", "빈 강의실", "서이의 겨울, 끝나고 나오는 장면", "밤 열한 시에 여는 꽃집"]);
  });

  it("sends one file when they press, and nothing before", async () => {
    await open(report()); await made();
    expect(share).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
    await press("올리기");
    expect(share).toHaveBeenCalledTimes(1);
    const [file] = share.mock.calls[0]![0].files!;
    expect([file!.name, file!.type]).toEqual(["waka.mp4", "video/mp4"]);
  });

  it("starts nothing by itself after a hard month", async () => {
    await open(report({ quiet: true }));
    expect(document.body.textContent).toContain("옆에 있을게요. 보고 싶을 때 봐요.");
    expect(document.querySelector(".waka-film-stage")).toBeNull();
    await press("보기");
    expect(document.querySelector(".waka-film-stage")).not.toBeNull();
  });

  it("asks for one line where there is no want, and keeps it on this phone", async () => {
    const only = report({ film: { season: "winter", scene: null, credits: [] } });
    await open(only);
    await writeLine("  작은   부엌 ");
    expect(words()).toEqual(["작은 부엌"]);
    expect(fetched).not.toHaveBeenCalled();
    await close(); await open(only);
    expect(words()).toEqual(["작은 부엌"]);
  });

  it("gives them the last line to put in fewer words", async () => {
    await open(report());
    await press("줄 고르기"); await press("밤 열한 시에 여는 꽃집");
    expect(document.querySelector("input")!.value).toBe("밤 열한 시에 여는 꽃집");
    await writeLine("늦게 여는 꽃집");
    expect(words().at(-1)).toBe("늦게 여는 꽃집");
  });

  it("leaves a line out at a press, and offers nothing the server kept out", async () => {
    await open(report());
    await press("줄 고르기"); await press("빈 강의실");
    expect(button("빈 강의실").getAttribute("aria-pressed")).toBe("false");
    expect(document.body.textContent).not.toContain("지우가 준 귤");
    await press("보기");
    expect(words()).toEqual(["밤 열한 시에 여는 꽃집"]);
  });
});

describe("where the server has no reports", () => {
  const Way = ({ who, asks = true }: { who: string; asks?: boolean }) => <p>{useFilmIsThere(asks, who) ? "a way in" : "nothing"}</p>;
  const shows = async (what: JSX.Element) => { await close(); host = document.body.appendChild(document.createElement("div")); root = createRoot(host); await act(async () => root!.render(what)); await rest(); return document.body.textContent; };
  it("the page is home, with nothing said", async () => {
    served.refuses = { status: 404 };
    expect(await shows(<MemoryRouter initialEntries={["/season-film"]}><Routes><Route path="/season-film" element={<SeasonFilm />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>)).toBe("home");
  });
  it("another failure still says so, and can be tried again", async () => {
    served.refuses = { status: 500 };
    await open(report());
    expect(document.body.textContent).toContain("지금은 못 불러왔어요.");
    served.refuses = null; await press("다시 시도");
    expect(document.querySelector("h1")!.textContent).toBe("서이의 겨울");
  });
  it("shows no way in, and asks once; after no answer at all it asks again", async () => {
    served.refuses = { status: 404 };
    expect(await shows(<Way who="a" />)).toBe("nothing"); expect(await shows(<Way who="a" />)).toBe("nothing");
    expect(served.reads).toBe(1);
    served.refuses = {};
    expect(await shows(<Way who="b" />)).toBe("nothing");
    served.refuses = null; served.report = report();
    expect(await shows(<Way who="b" />)).toBe("a way in");
    served.reads = 0;
    expect(await shows(<Way who="c" asks={false} />)).toBe("nothing"); expect(served.reads).toBe(0);
  });
});

describe("the page that tries it on a phone", () => {
  const told = () => [...document.querySelectorAll(".waka-film-tried > span")].map(one => one.textContent!);
  const tries = async () => {
    Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: async () => undefined });
    host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
    await act(async () => root!.render(<MemoryRouter><FilmTry /></MemoryRouter>));
    await made();
  };
  it("asks no server, sends nothing, and says what the phone did when they press", async () => {
    await tries();
    expect(words().at(-1)).toBe("밤 열한 시에 여는 꽃집");
    await press("올리기");
    expect(told()[0]).toBe("결과: 영상이 만들어졌어요");
    expect(told()).toContain("올리기: 공유 창이 열렸고 앱으로 보냈어요");
    expect([fetched.mock.calls.length, served.calls]).toEqual([0, 0]);
  });
  it("says it when the sheet was closed, and what the phone said when it never opened", async () => {
    share.mockRejectedValueOnce(new DOMException("no", "AbortError")); await tries(); await press("올리기");
    expect(told()).toContain("올리기: 공유 창이 열렸고 그냥 닫았어요");
    await close();
    share.mockRejectedValueOnce(new DOMException("press first", "NotAllowedError")); await tries(); await press("올리기");
    expect(told().find(line => line.startsWith("올리기"))).toMatch(/안 열렸어요 .*press first/u);
  });
});
