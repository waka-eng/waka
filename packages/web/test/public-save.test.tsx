// @vitest-environment jsdom
/**
 * AN INSPIRATION SAVED PRIVATE CAN BE MADE PUBLIC LATER, AND PRIVATE AGAIN (the January rehearsal, 2026-12-28). Nothing is sent
 * until the press; nothing is drawn until the server has said where it
 * stands; it goes under the talk that was on when it was SAVED, not when it
 * was opened. What is shown never says "only you" when it may not be so.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `lib/api/cohorts`' three
 * calls, over one pretend server that holds what is placed, with switches for
 * the network and a refusal. The device queue (`cohort-placement`) is real.
 * That nobody else can read it is proved on the server's own answers
 * (`routes/cohorts.db.test.ts`), not here.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({ up: true, refuse: false, refuseOut: false, cutAfterPut: false, placed: new Map<string, string | null>(), sent: [] as string[] }));
vi.mock("../src/lib/api/cohorts", async (importOriginal) => {
  const { ApiError } = await import("../src/lib/api/http");
  const reach = () => { if (!net.up) throw new TypeError("Failed to fetch"); };
  return {
    ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
    readPlacement: async (id: string) => { reach(); return net.placed.has(id); },
    placeInCohort: async (id: string, _group: string, momentId: string | null) => {
      reach(); net.sent.push(`put ${id} ${momentId}`);
      if (net.refuse) throw new ApiError({ status: 404, message: "이 기수에 없어요 not a member" });
      net.placed.set(id, momentId); if (net.cutAfterPut) net.up = false;
    },
    takeOutOfCohort: async (id: string) => { reach(); if (net.refuseOut) throw new ApiError({ status: 403, message: "안 돼요 no" }); net.sent.push(`out ${id}`); net.placed.delete(id); },
  };
});

import { PublicSave } from "../src/components/PublicSave";
import { cohortPlacementsWaiting, flushCohortPlacements } from "../src/lib/cohort-placement";

const scope = { accountId: "account-a", profileId: "profile-a" };
const seat = { id: "g-1", timezone: "Asia/Seoul", moments: [
  { id: "m-morning", title: "아침 talk", speaker: null, startsAt: "2027-01-10T01:00:00Z", endsAt: "2027-01-10T02:00:00Z" },
  { id: "m-late", title: "저녁 talk", speaker: null, startsAt: "2027-01-10T09:00:00Z", endsAt: "2027-01-10T10:00:00Z" },
] } as never;
let host: HTMLDivElement, root: Root, said = "";
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); net.placed.clear(); Object.assign(net, { up: true, refuse: false, refuseOut: false, cutAfterPut: false, sent: [] }); said = "";
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const open = async (id = "save-1") => {
  await act(async () => root.render(<PublicSave key={id} id={id} savedMs={Date.parse("2027-01-10T01:30:00Z")} scope={scope} seat={seat} locale="ko-KR" onFailed={(words) => { said = words; }} />));
};
const WAITS = "아직 못 보냈어요. 알아서 다시 보낼게요.";
const act1 = () => host.querySelector<HTMLButtonElement>('[data-act="in-cohort"]');
const click = (act: string) => host.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!.click();
const press = (act_ = "in-cohort") => act(async () => { click(act_); await new Promise((done) => setTimeout(done, 0)); });
/** They have been told who public is for this cohort, as anyone has after the first time. */
const told = () => localStorage.setItem("waka.profile:account-a:profile-a:publicExplained:g-1", "1");

it("the first time, says who public is and asks; nothing is sent until the yes, and it is said once", async () => {
  await open();
  await press();
  expect([act1()?.textContent, host.querySelector("[data-public-ask] p")?.textContent]).toEqual(["비공개", "공개하면 같은 프로그램 사람들과 운영진이 내 이름과 함께 봐요. 그 밖에는 아무도 못 봐요."]);
  await press("public-no");
  expect([act1()?.textContent, host.querySelector("[data-public-ask]"), net.sent.length]).toEqual(["비공개", null, 0]);
  await press(); await press("public-yes");
  expect([act1()?.textContent, host.querySelector("[data-public-ask]"), net.sent]).toEqual(["공개", null, ["put save-1 m-morning"]]);
  /* a screen reader hears who sees it, with the word */
  expect(act1()?.getAttribute("aria-label")).toBe("공개. 같은 프로그램 사람들과 운영진이 봐요.");
  await press(); await press();
  expect([act1()?.textContent, host.querySelector("[data-public-ask]"), net.sent.length]).toEqual(["공개", null, 3]);
  /* the word is not only brighter: its mark differs too */
  const mark = act1()!.querySelector("svg")!.innerHTML; await press();
  expect(act1()!.querySelector("svg")!.innerHTML).not.toBe(mark);
});

it("is private, sends nothing by being opened, goes under the talk it was saved in, and comes out again", async () => {
  told();
  await open();
  expect(act1()?.textContent).toBe("비공개");
  expect(act1()?.hasAttribute("data-in")).toBe(false);
  expect(net.sent).toEqual([]);
  await press();
  expect(net.sent).toEqual(["put save-1 m-morning"]);
  expect([act1()?.textContent, act1()?.hasAttribute("data-in")]).toEqual(["공개", true]);
  /* opened again: it says where it stands */
  await open("save-2"); expect(act1()?.textContent).toBe("비공개");
  await open("save-1"); expect(act1()?.textContent).toBe("공개");
  await press();
  expect(net.sent.at(-1)).toBe("out save-1");
  expect([act1()?.textContent, net.placed.size, said]).toEqual(["비공개", 0, ""]);
});

it("offers nothing while the server has not said where it stands", async () => {
  net.up = false;
  await open();
  expect(act1()).toBeNull();
});

/* REPLACES "out, with the network gone: said it could not, and nothing was sent
   later" (2026-12-29). Made private is kept and goes by itself; until it has,
   the save is still public and says so, also when it is opened again. */
it("pressed with the network gone it waits, said and shown public; made private it waits too, says it is still public, and goes by itself", async () => {
  told();
  await open(); net.up = false;
  await press();
  expect([act1()?.textContent, said, cohortPlacementsWaiting(scope)]).toEqual(["공개", WAITS, 1]);
  await press();
  expect([act1()?.textContent, said, cohortPlacementsWaiting(scope)]).toEqual(["공개", WAITS, 1]);
  /* left, and opened again with the network still gone */
  await act(async () => root.unmount()); root = createRoot(host); said = "";
  await open();
  expect([act1()?.textContent, said]).toEqual(["공개", WAITS]);
  net.up = true;
  await act(() => flushCohortPlacements(scope));
  expect([net.sent, act1()?.textContent, said]).toEqual([["out save-1"], "비공개", ""]);
});

it("made private and refused: it is still public and asks to be pressed again", async () => {
  told(); net.placed.set("save-1", null);
  await open(); net.refuseOut = true; await press();
  expect([act1()?.textContent, said]).toEqual(["공개", "비공개로 바꾸지 못했어요. 아직 공개예요. 다시 눌러 주세요."]);
  net.refuseOut = false; await press();
  expect([act1()?.textContent, said, net.placed.size]).toEqual(["비공개", "", 0]);
});

it("a refusal is said and leaves it theirs; an answer that never came is shown as in, so it can be taken out", async () => {
  told();
  await open(); net.refuse = true;
  await press();
  expect([act1()?.textContent, said]).toEqual(["비공개", "공개로 바꾸지 못했어요. 다시 눌러 주세요."]);
  net.refuse = false; net.cutAfterPut = true;
  await press();
  expect([act1()?.textContent, said]).toEqual(["공개", ""]);
});
