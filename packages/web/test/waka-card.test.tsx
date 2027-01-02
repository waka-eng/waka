// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/auth-context` (who is here, and that they sign out).
 * `components/Companion` because this browser has no canvas. `fetch` is the server, and writes down
 * everything asked of it: what is held here is that nothing says which lines they put on their card
 * or which one the other person pressed, and that nothing but the card can be reached while that
 * person has the phone. `navigator.sendBeacon` and `XMLHttpRequest` are watched for the same reason;
 * `matchMedia` says it is a phone. `IS_REACT_ACT_ENVIRONMENT` is React's own switch for a test,
 * and `VITE_WAKA_CARD` is the card's switch, said at build. The person is invented.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ who: null as unknown }));
vi.hoisted(() => { vi.stubEnv("VITE_WAKA_CARD", "1"); });
vi.mock("../src/lib/auth-context", () => ({ useAuth: () => auth.who, useOptionalAuth: () => auth.who }));
vi.mock("../src/components/Companion", () => ({ Companion: () => null }));
import { CardGate } from "../src/components/CardGate";
import { LIT_MS } from "../src/components/HeldCard";
import WakaCard, { stillStands } from "../src/pages/WakaCard";
import { clearUnsentDrafts } from "../src/lib/draft-eviction";
import { invalidateInspirationSnapshots } from "../src/lib/inspiration-snapshots";
import { cardHands, forgetCardLine, forgetGoneCardLines, keepCard, readCard, setCardHands } from "../src/lib/waka-card";

const HERE = { isLoading: false, unanswered: false, account: { id: "account-a" }, profile: { id: "profile-a", type: "human", name: "서이", preferredLocale: "ko-KR" } };
const NOBODY = { isLoading: false, unanswered: false, account: null, profile: null };
const SCOPE = { accountId: "account-a", profileId: "profile-a" };
const LINES = ["완성 못 한 노래만 자꾸 는다", "요즘은 느린 버스가 더 좋다", "비 오는 날 창가 자리", "남산까지 안 쉬고 걸어가 보기"];
const id = (at: number) => `00000000-0000-4000-8000-00000000000${at}`;
const row = (text: string, at: number) => ({ id: id(at), profileId: "profile-a", text, textPreview: text, preview: text, kind: "note", source: "app", category: null, visibility: "private", createdAt: new Date(Date.UTC(2026, 11, 20 - at)).toISOString(), updatedAt: new Date(Date.UTC(2026, 11, 20)).toISOString(), attachments: [], attachmentSummary: [], fitToShow: true });
const asked: string[] = [], elsewhere = vi.fn(() => true);
let rows = LINES.map(row), fails = false;
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  asked.length = 0; elsewhere.mockClear(); localStorage.clear(); sessionStorage.clear(); auth.who = HERE; rows = LINES.map(row); fails = false; invalidateInspirationSnapshots();
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: /coarse/u.test(query), addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("XMLHttpRequest", class { constructor() { elsewhere(); } });
  Object.assign(navigator, { sendBeacon: elsewhere });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = typeof input === "object" && "url" in input ? input : null, url = String(request?.url ?? input);
    asked.push(`${init?.method ?? request?.method ?? "GET"} ${url} ${String(init?.body ?? "")}`);
    if (fails) return answer({ error: "no" }, 500);
    const one = /inspirations\/([0-9a-f-]{36})/u.exec(url);
    return one ? answer({ inspiration: rows.find(it => it.id === one[1]) }) : answer({ inspirations: rows, total: rows.length, nextCursor: null, categories: [] });
  });
});

let root: Root | null = null, host: HTMLElement, go: (to: string) => void;
const rest = (ms = 40) => act(async () => { await new Promise(done => setTimeout(done, ms)); });
const close = async () => { await act(async () => root?.unmount()); root = null; host?.remove(); };
afterEach(async () => { await close(); });
const Home = () => { const navigate = useNavigate(); go = navigate; return <p>내 영감 전부</p>; };
const App = () => <BrowserRouter><CardGate><Routes><Route path="/card" element={<WakaCard />} /><Route path="*" element={<Home />} /></Routes></CardGate></BrowserRouter>;
const open = async (path = "/card") => {
  await close(); host = document.body.appendChild(document.createElement("div")); root = createRoot(host);
  if (path === "/card") { await act(async () => root!.render(<App />)); await act(async () => go("/card")); } else await act(async () => root!.render(<App />));
  await rest();
};
const press = async (...names: string[]) => { for (const name of names) { const found = [...host.querySelectorAll("button")].find(one => one.textContent === name); if (!found) throw new Error(`No button "${name}" in ${host.textContent}`); await act(async () => found.click()); await rest(); } };
const lit = () => [...host.querySelectorAll('[aria-pressed="true"]')].map(one => one.textContent);
const status = () => host.querySelector("[role=status]")?.textContent ?? "";
const handed = async (...lines: string[]) => { await open(); await press(...lines, "건네기"); await rest(80); };
const foot = () => [...host.querySelectorAll(".waka-card-mine button")].map(one => one.textContent);
const faces = () => host.querySelector<HTMLElement>(".waka-card-side")?.dataset.faces;

describe("what goes on it", () => {
  it("is nothing they did not press: none is lit, and an empty card is not handed over", async () => {
    await open();
    expect([lit(), [...host.querySelectorAll("li")].map(one => one.textContent)]).toEqual([[], LINES]);
    await press("건네기");
    expect([status(), cardHands(SCOPE)]).toEqual(["한 줄만 있어도 돼요. 하나 눌러 주세요.", null]);
  });
  it("is three at most, and says how to change one", async () => {
    await open(); await press(...LINES);
    expect([lit(), status()]).toEqual([LINES.slice(0, 3), "더 올리려면 켜진 줄을 하나 꺼 주세요."]);
    await press(LINES[0]!, LINES[3]!);
    expect([lit(), status()]).toEqual([LINES.slice(1), ""]);
  });
  it("may be one they write, with no inspiration behind it", async () => {
    rows = []; await open(); await press("직접 쓰기");
    const field = host.querySelector("input")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, " 다 만든 척하는 거  이제 그만 "); field.dispatchEvent(new Event("input", { bubbles: true })); });
    await press("건네기"); await rest(80);
    expect(readCard(SCOPE)).toEqual([{ from: null, words: "다 만든 척하는 거 이제 그만" }]);
    expect(host.querySelector("h1")!.textContent).toBe("눌러 봐요");
  });
  it("stands when they come again, to hand over in one press or to change", async () => {
    await open(); await press(LINES[1]!, LINES[0]!); await open();
    expect(host.querySelector("h1")!.textContent).toBe("대화 카드");
    await press("바꾸기"); expect(lit()).toEqual([LINES[1], LINES[0]]);
    for (const other of LINES.slice(2)) expect(host.textContent, "one press laid out the rest").not.toContain(other);
    await press("다른 줄 보기"); expect([...host.querySelectorAll("li")].map(one => one.textContent)).toEqual([LINES[1], LINES[0], LINES[2], LINES[3]]);
    expect(document.activeElement?.getAttribute("role")).toBe("group");
    await press(LINES[1]!); expect(readCard(SCOPE).map(line => line.words)).toEqual([LINES[0]]);
  });
  it("can still be handed over when the list does not come, and be written", async () => {
    fails = true; await open();
    await rest(200);
    expect(host.textContent).toContain("지금은 못 불러왔어요."); expect(host.textContent).toContain("직접 쓰기");
  });
});

describe("where it is kept", () => {
  it("goes with its inspiration, deleted or changed, here or on another device", async () => {
    keepCard(SCOPE, [0, 1, 2].map(at => ({ from: id(at), words: LINES[at]! })));
    forgetCardLine(SCOPE, id(1)); expect(readCard(SCOPE).map(line => line.from)).toEqual([id(0), id(2)]);
    const all = vi.fn(async () => ({ inspirations: [{ id: id(0) }], short: false }));
    await forgetGoneCardLines(SCOPE, async () => ({ inspirations: [], short: true })); expect(readCard(SCOPE)).toHaveLength(2);
    await forgetGoneCardLines(SCOPE, all); expect([readCard(SCOPE).map(line => line.from), all.mock.calls]).toEqual([[id(0)], [[]]]);
    const card = [{ from: id(0), words: LINES[0]! }, { from: null, words: "내가 쓴 줄" }];
    expect(stillStands(card, [{ id: id(0), preview: "다른 말로 고쳤다" }], false)).toEqual([card[1]]);
    expect(stillStands(card, [], true)).toEqual(card); expect(stillStands(card, [], false)).toEqual([card[1]]);
  });
  it("goes at sign-out, and so does the mark that somebody else has the phone", async () => {
    keepCard(SCOPE, [{ from: null, words: "내가 쓴 줄" }]); setCardHands(SCOPE, "theirs");
    await clearUnsentDrafts(SCOPE);
    expect([readCard(SCOPE), cardHands(SCOPE)]).toEqual([[], null]);
  });
});

describe("while somebody else has the phone", () => {
  it("faces them, lights what they press, and turns round to its owner with that line", async () => {
    await handed(LINES[0]!, LINES[1]!);
    expect([faces(), host.querySelector("h1")!.textContent, document.activeElement?.tagName, lit()]).toEqual(["them", "뭐가 궁금해요?하나 눌러 봐요", "H1", []]);
    expect(host.textContent).not.toContain("서이");
    await press(LINES[1]!); expect([lit(), faces()]).toEqual([[LINES[1]], "them"]);
    await press(LINES[0]!); expect(lit()).toEqual([LINES[1]]);
    await rest(LIT_MS);
    expect([faces(), document.activeElement?.textContent]).toEqual(["me", `이게 궁금하대요: ${LINES[1]}`]);
    await press("다른 줄"); expect([faces(), lit()]).toEqual(["them", []]);
  });
  it("offers no other line when there is one", async () => {
    await handed(LINES[0]!); await press(LINES[0]!); await rest(LIT_MS);
    expect([...host.querySelectorAll("button")].map(one => one.textContent)).toEqual(["끝"]);
  });
  it("shows no word that ends it while it faces them, with one line or three", async () => {
    for (const lines of [[LINES[0]!], LINES.slice(0, 3)]) {
      await handed(...lines); expect(foot()).toEqual(["똑바로"]);
      await press(lines[0]!); expect(foot()).toEqual(["똑바로"]);
      await rest(LIT_MS); expect(foot()).toEqual(["끝"]);
      sessionStorage.clear(); localStorage.clear();
    }
  });
  it("stays upright for good once a line was pressed that way, until the other word is pressed", async () => {
    await handed(LINES[0]!); await press("똑바로"); expect([faces(), foot()]).toEqual(["me", ["마주 보기", "끝"]]);
    await press(LINES[0]!); await rest(LIT_MS); await press("끝", "건네기"); await rest(80); expect(faces()).toBe("me");
    await press("마주 보기"); expect([faces(), foot()]).toEqual(["them", ["똑바로"]]);
  });
  it("does not take 똑바로 for a wish when it was only the way to 끝", async () => {
    await handed(LINES[0]!); await press("똑바로", "끝", "건네기"); await rest(80); expect(faces()).toBe("them");
  });
  it("goes from 끝 to the card's own page, and from there home only by the button they see", async () => {
    await handed(LINES[0]!, LINES[1]!); await press("똑바로", "끝"); await rest(80);
    const own = () => [host.querySelector("h1")?.textContent, location.pathname, host.textContent!.includes("내 영감 전부")];
    for (let i = 0; i < 3; i += 1) { await act(async () => window.history.back()); await rest(60); expect(own()).toEqual(["대화 카드", "/card", false]); }
    await press("바꾸기"); await act(async () => window.history.back()); await rest(60); expect(own()).toEqual(["대화 카드", "/card", false]);
    await close(); window.history.replaceState(null, "", "/?open=saves"); await open("/?open=saves"); expect(own()).toEqual(["대화 카드", "/card", false]);
    await act(async () => host.querySelector<HTMLElement>(".waka-back")!.click()); await rest(60);
    expect([location.pathname, host.textContent, cardHands(SCOPE)]).toEqual(["/", "내 영감 전부", null]);
  });
  it("is all there is: Back, another address, Escape and a reload end at the card", async () => {
    await handed(LINES[0]!, LINES[1]!);
    for (let i = 0; i < 3; i += 1) { await act(async () => window.history.back()); await rest(60); expect([faces(), location.pathname]).toEqual(["them", "/card"]); }
    await act(async () => { window.history.pushState(null, "", "/?open=saves"); window.dispatchEvent(new PopStateEvent("popstate")); }); await rest(60);
    expect([faces(), location.pathname + location.search]).toEqual(["them", "/card"]);
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))); expect(faces()).toBe("them");
    await close(); window.history.replaceState(null, "", "/?open=saves"); await open("/?open=saves");
    expect([faces(), host.textContent!.includes("내 영감 전부")]).toEqual(["them", false]);
    await press("똑바로", "끝"); await rest(60);
    expect([cardHands(SCOPE), host.querySelector("h1")!.textContent, host.textContent!.includes(LINES[2]!)]).toEqual(["back", "대화 카드", false]);
  });
  it("begins nothing from the phone's edge", async () => {
    await handed(LINES[0]!);
    const drag = (x: number) => { const event = Object.assign(new Event("touchstart", { bubbles: true, cancelable: true }), { touches: [{ clientX: x }] }); document.body.dispatchEvent(event); return event.defaultPrevented; };
    expect([drag(4), drag(window.innerWidth - 4), drag(200)]).toEqual([true, true, false]);
    await press("똑바로", "끝"); await rest(60); expect(drag(4)).toBe(false);
  });
  it("is over when nobody is signed in, and waits with nothing said while that is not known", async () => {
    await handed(LINES[0]!); auth.who = { ...NOBODY, isLoading: true }; await open("/");
    expect([faces(), host.textContent!.includes("내 영감 전부")]).toEqual([undefined, false]);
    window.history.replaceState(null, "", "/"); auth.who = NOBODY; await open("/"); expect(host.textContent).toContain("내 영감 전부");
    auth.who = HERE; await open("/"); expect(faces()).toBeUndefined();
  });
});

it("asks the server the same whatever they put on it and whichever is pressed, and says none of it", async () => {
  const goes = async (lines: string[], theirs: string) => {
    localStorage.clear(); sessionStorage.clear(); invalidateInspirationSnapshots(); asked.length = 0;
    await handed(...lines); await press(theirs); await rest(LIT_MS); await press("끝"); await rest(60); await press("바꾸기"); await rest(60);
    return [...asked].sort();
  };
  const one = await goes([LINES[0]!], LINES[0]!), other = await goes([LINES[3]!, LINES[1]!, LINES[2]!], LINES[2]!);
  expect(other).toEqual(one); expect(one.length).toBeGreaterThan(4);
  expect(one.filter(line => !line.startsWith("GET "))).toEqual([]);
  for (const words of LINES) expect(decodeURIComponent(one.join("\n"))).not.toContain(words);
  expect(elsewhere).not.toHaveBeenCalled();
});
