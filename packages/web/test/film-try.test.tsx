// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `film/make-film` and `film/draw` because this
 * browser has no encoder and no canvas: what is held here is what the page says a
 * phone did, and what it sends. `fetch` is replaced to see that nothing calls it, and
 * `IS_REACT_ACT_ENVIRONMENT` is React's own switch for a test.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ made: 0, why: null as string | null }));
vi.mock("../src/film/draw", async original => ({ ...await original<object>(), filmFace: async () => undefined, filmOn: () => ({ lastsMs: 0, draw: () => undefined }) }));
vi.mock("../src/film/make-film", () => ({ FILM: { width: 1080, height: 1920, fps: 30 }, makeFilm: async (_a: unknown, _b: unknown, _c: unknown, _d: unknown, because?: (why: string) => void) => {
  phone.made += 1;
  if (phone.why) { because?.(phone.why); return null; }
  return new Blob(["film"], { type: "video/mp4" });
} }));
import FilmTry from "../src/pages/FilmTry";

let root: Root | null = null, host: HTMLElement;
const rest = (ms = 30) => act(async () => { await new Promise(done => setTimeout(done, ms)); });
const button = (name: string) => { const found = [...document.querySelectorAll("button")].filter(one => one.textContent === name).at(-1); if (!found) throw new Error(`No button "${name}"`); return found; };
const press = async (name: string) => { await act(async () => button(name).click()); await rest(); };
const told = () => [...document.querySelectorAll(".waka-film-tried > span")].map(one => one.textContent!);
const share = vi.fn(async (_: ShareData) => undefined), fetched = vi.fn(), copied = vi.fn(async (_: string) => undefined);

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetched);
  phone.made = 0; phone.why = null; for (const one of [share, fetched, copied]) one.mockClear();
  Object.assign(navigator, { share, canShare: () => true });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copied } });
  Object.defineProperty(HTMLImageElement.prototype, "decode", { configurable: true, value: async () => undefined });
  HTMLCanvasElement.prototype.toBlob = done => done(new Blob(["one"], { type: "image/jpeg" }));
});
afterEach(async () => { await act(async () => root?.unmount()); host.remove(); vi.unstubAllGlobals(); });
/** Past the rest after the last frame: the file is made. */
const tries = async () => {
  host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
  await act(async () => root!.render(<MemoryRouter><FilmTry /></MemoryRouter>)); await rest(700);
};

it("asks no server, and says what the phone did when they press; the words go only where they paste them", async () => {
  await tries();
  expect([...document.querySelectorAll("li")].at(-1)!.textContent).toBe("밤 열한 시에 여는 꽃집");
  expect(share).not.toHaveBeenCalled();
  await press("올리기");
  expect(share.mock.calls[0]![0].files!.map(one => [one.name, one.type])).toEqual([["waka.mp4", "video/mp4"]]);
  expect(told()[0]).toBe("결과: 영상이 만들어졌어요");
  expect(told()).toContain("올리기: 공유 창이 열렸고 앱으로 보냈어요");
  await press("복사");
  expect(copied.mock.calls).toEqual([[told().join("\n")]]);
  expect(fetched).not.toHaveBeenCalled();
});

it("does not make the film again while they go between it and the answer", async () => {
  await tries(); await press("올리기");
  await act(async () => document.querySelector<HTMLElement>(".waka-film--lines .waka-back")!.click()); await rest(700);
  expect([told(), phone.made]).toEqual([[], 1]);
  await press("올리기");
  expect([share.mock.calls.length, phone.made]).toEqual([2, 1]);
});

it("says it when the sheet was closed, and what the phone said when it never opened", async () => {
  share.mockRejectedValueOnce(new DOMException("no", "AbortError")).mockRejectedValueOnce(new DOMException("press first", "NotAllowedError"));
  await tries(); await press("올리기");
  expect(told()).toContain("올리기: 공유 창이 열렸고 그냥 닫았어요");
  await press("올리기");
  expect(told().find(line => line.startsWith("올리기"))).toMatch(/안 열렸어요 .*press first/u);
});

it("says a picture came instead, and why", async () => {
  phone.why = "no VideoEncoder";
  await tries(); await press("올리기");
  expect(told()).toEqual(expect.arrayContaining(["결과: 영상은 안 되고 사진으로 나왔어요", "문제: no VideoEncoder"]));
  await press("저장");
  expect([...document.querySelectorAll("[role=status]")].map(one => one.textContent).join()).toContain("이 폰에서는 마지막 장면을 사진으로 보내요.다운로드를 시작했어요.");
});
