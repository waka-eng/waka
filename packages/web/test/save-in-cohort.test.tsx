// @vitest-environment jsdom
/**
 * AN INSPIRATION SAVED WITHOUT THE CHOICE CAN BE PUT IN THE COHORT LATER,
 * AND TAKEN OUT AGAIN (the January rehearsal, 2026-12-28). Nothing is sent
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

const net = vi.hoisted(() => ({ up: true, refuse: false, cutAfterPut: false, placed: new Map<string, string | null>(), sent: [] as string[] }));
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
    takeOutOfCohort: async (id: string) => { reach(); net.sent.push(`out ${id}`); net.placed.delete(id); },
  };
});

import { SaveInCohort } from "../src/components/SaveInCohort";
import { cohortPlacementsWaiting, flushCohortPlacements } from "../src/lib/cohort-placement";

const scope = { accountId: "account-a", profileId: "profile-a" };
const seat = { id: "g-1", timezone: "Asia/Seoul", moments: [
  { id: "m-morning", title: "아침 talk", speaker: null, startsAt: "2027-01-10T01:00:00Z", endsAt: "2027-01-10T02:00:00Z" },
  { id: "m-late", title: "저녁 talk", speaker: null, startsAt: "2027-01-10T09:00:00Z", endsAt: "2027-01-10T10:00:00Z" },
] } as never;
let host: HTMLDivElement, root: Root, said = "";
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); net.placed.clear(); Object.assign(net, { up: true, refuse: false, cutAfterPut: false, sent: [] }); said = "";
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const open = async (id = "save-1") => {
  await act(async () => root.render(<SaveInCohort key={id} id={id} savedMs={Date.parse("2027-01-10T01:30:00Z")} scope={scope} seat={seat} locale="ko-KR" onFailed={(words) => { said = words; }} />));
};
const act1 = () => host.querySelector<HTMLButtonElement>('[data-act="in-cohort"]');
const press = () => act(async () => { act1()!.click(); await new Promise((done) => setTimeout(done, 0)); });

it("is off, sends nothing by being opened, goes under the talk it was saved in, and comes out again", async () => {
  await open();
  expect(act1()?.textContent).toBe("기수에 함께 두기");
  expect(act1()?.hasAttribute("data-in")).toBe(false);
  expect(net.sent).toEqual([]);
  await press();
  expect(net.sent).toEqual(["put save-1 m-morning"]);
  expect([act1()?.textContent, act1()?.hasAttribute("data-in")]).toEqual(["기수에서 빼기", true]);
  /* opened again: it says where it stands */
  await open("save-2"); expect(act1()?.textContent).toBe("기수에 함께 두기");
  await open("save-1"); expect(act1()?.textContent).toBe("기수에서 빼기");
  await press();
  expect(net.sent.at(-1)).toBe("out save-1");
  expect([act1()?.textContent, net.placed.size, said]).toEqual(["기수에 함께 두기", 0, ""]);
});

it("offers nothing while the server has not said where it stands", async () => {
  net.up = false;
  await open();
  expect(act1()).toBeNull();
});

it("pressed with the network gone it waits, and says so by staying lit; taken out before it was sent, it never goes", async () => {
  await open(); net.up = false;
  await press();
  expect([act1()?.textContent, cohortPlacementsWaiting(scope)]).toEqual(["기수에서 빼기", 1]);
  /* out, with the network still gone: not known to be out, so it does not say it is */
  await press();
  expect([act1()?.textContent, said]).toEqual(["기수에서 빼기", "기수에서 빼지 못했어요. 다시 눌러 주세요."]);
  net.up = true;
  await act(() => flushCohortPlacements(scope));
  expect(net.sent).toEqual([]);
  await press();
  expect([net.sent, act1()?.textContent, said]).toEqual([["out save-1"], "기수에 함께 두기", ""]);
});

it("a refusal is said and leaves it theirs; an answer that never came is shown as in, so it can be taken out", async () => {
  await open(); net.refuse = true;
  await press();
  expect([act1()?.textContent, said]).toEqual(["기수에 함께 두기", "기수에 두지 못했어요. 다시 눌러 주세요."]);
  net.refuse = false; net.cutAfterPut = true;
  await press();
  expect([act1()?.textContent, said]).toEqual(["기수에서 빼기", ""]);
});
