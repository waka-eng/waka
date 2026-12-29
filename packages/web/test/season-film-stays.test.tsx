// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (who is here). `film/make-film`
 * and `film/draw` because this browser has no encoder and no canvas. `fetch` is the
 * server and the store of photos, and writes down everything asked of it: what is held
 * here is that the lines somebody presses, the one they write and the film never leave
 * the phone unless they post it. The page asks through its own real way out.
 * `navigator.sendBeacon` and `XMLHttpRequest` are watched for the same reason,
 * `createImageBitmap` and `document.fonts` are not in this browser, and `IS_REACT_ACT_ENVIRONMENT` is
 * React's own switch for a test. The person is invented.
 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth-context", () => {
  const who = { isLoading: false, account: { id: "account-a" }, profile: { id: "profile-a", name: "서이", preferredLocale: "ko-KR" } };
  return { useAuth: () => who };
});
vi.mock("../src/film/draw", async original => ({ ...await original<object>(), filmFace: async () => undefined, filmOn: () => ({ lastsMs: 0, draw: () => undefined }) }));
vi.mock("../src/film/make-film", () => ({ FILM: { width: 1080, height: 1920, fps: 30 }, makeFilm: async () => new Blob(["film"], { type: "video/mp4" }) }));
import SeasonFilm from "../src/pages/SeasonFilm";

const LINES = ["빈 강의실", "마감 십 분 전 수영장", "불 하나 켜 둔 빨래방", "밤 열한 시에 여는 꽃집"].map((words, i) => ({ from: `inspiration-${i}`, words, kind: null, photo: i ? `photo-${i}` : null, ask: null, want: false }));
const asked: string[] = [], share = vi.fn(async (_: ShareData) => undefined), elsewhere = vi.fn(() => true);
const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  asked.length = 0; share.mockClear(); elsewhere.mockClear(); localStorage.clear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 3, height: 4, close: () => undefined }));
  vi.stubGlobal("XMLHttpRequest", class { constructor() { elsewhere(); } });
  Object.assign(navigator, { share, canShare: () => true, sendBeacon: elsewhere });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = typeof input === "object" && "url" in input ? input : null, url = String(request?.url ?? input);
    asked.push(`${init?.method ?? request?.method ?? "GET"} ${url} ${String(init?.body ?? "")}`);
    if (url.endsWith("/report/lines")) return answer({ season: "winter", quiet: false, lines: LINES });
    const photo = /attachments\/(photo-\d)\/url/u.exec(url);
    return photo ? answer({ attachmentId: photo[1], url: `https://photos.example/${photo[1]}` }) : new Response("photo");
  });
});
afterEach(() => vi.unstubAllGlobals());

const rest = (ms = 30) => act(async () => { await new Promise(done => setTimeout(done, ms)); });
/** Comes, presses these, posts, and leaves. */
async function makes(goBy: string[], last: string, writes = false): Promise<string[]> {
  asked.length = 0; localStorage.clear();
  const host = document.body.appendChild(document.createElement("div")), root = createRoot(host);
  const press = async (name: string) => { await act(async () => [...host.querySelectorAll("button")].find(one => one.textContent === name)!.click()); await rest(); };
  await act(async () => root.render(<MemoryRouter><SeasonFilm /></MemoryRouter>)); await rest();
  for (const line of goBy) await press(line);
  await press("다음");
  if (writes) {
    await press("직접 적기");
    const field = host.querySelector("input")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, last); field.dispatchEvent(new Event("input", { bubbles: true })); });
  } else await press(last);
  await press("보기"); await rest(700);
  expect(share).not.toHaveBeenCalled();
  await press("올리기");
  await act(async () => root.unmount()); host.remove();
  return [...asked].sort();
}

it("asks the server the same whatever they press and write, says none of it, and hands the film to the phone's own sheet alone", async () => {
  const one = await makes(["빈 강의실"], "밤 열한 시에 여는 꽃집");
  expect(share).toHaveBeenCalledTimes(1);
  share.mockClear();
  const other = await makes(["마감 십 분 전 수영장", "불 하나 켜 둔 빨래방"], "봄에는 창문 열고 자기", true);
  expect(other).toEqual(one);
  expect(one.length).toBe(7);
  expect(one.filter(line => !line.startsWith("GET "))).toEqual([]);
  for (const words of [...LINES.map(line => line.words), "봄에는", ...LINES.map(line => line.from)]) expect(decodeURIComponent(one.join("\n"))).not.toContain(words);
  expect(elsewhere).not.toHaveBeenCalled();
});

it("asks for the letters of every page a press may lead to as it opens, and for none at a named line", async () => {
  const load = vi.fn(async (_: string, words: string) => [words]);
  Object.defineProperty(document, "fonts", { configurable: true, value: { load } });
  try {
    const host = document.body.appendChild(document.createElement("div")), root = createRoot(host), press = async (name: string) => { await act(async () => [...host.querySelectorAll("button")].find(one => one.textContent === name)!.click()); await rest(); };
    LINES.push({ ...LINES[0]!, from: "inspiration-9", words: "지우 언니가 준 귤", photo: null });
    await act(async () => root.render(<MemoryRouter><SeasonFilm /></MemoryRouter>)); await rest();
    expect(load).toHaveBeenCalledTimes(1);
    const early = load.mock.calls[0]![1];
    await press("지우 언니가 준 귤"); await press("다음"); await press("지우 언니가 준 귤"); await press("보기");
    const page = [...host.querySelectorAll("h1, button")].map(one => one.textContent!).join("").replace(/돌아가기|WAKA/gu, "");
    expect(page).toContain("여기 나온 사람도 괜찮을까요?");
    for (const letter of page) expect(early, letter).toContain(letter);
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount()); host.remove();
  } finally { LINES.pop(); Reflect.deleteProperty(document, "fonts"); }
});
