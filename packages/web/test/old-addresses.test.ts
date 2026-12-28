// @vitest-environment jsdom
/**
 * AN OLD ADDRESS ARRIVES AT TODAY'S SCREEN (audit ADDR-02, 2026-12-27).
 *
 * `/?inspiration=<id>`, `/?view=field` and `/?find=1` drew screens the
 * product has replaced. On arrival they become the saves sheet's address,
 * in place, and what the saves sheet cannot show is left exactly as it was.
 * The new address must be one `view-location.ts` reads as the saves sheet.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The address is set with
 * `history.replaceState` and read back from `window.location`.
 */
import { afterEach, expect, it } from "vitest";

import { arriveAtTodaysAddress, todaysAddress } from "../src/lib/old-addresses";
import { readViewLocation } from "../src/lib/view-location";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
afterEach(() => window.history.replaceState(null, "", "/"));

it("sends each old address to the saves sheet", () => {
  expect(todaysAddress("/", `?inspiration=${ID}`)).toBe(`/?open=saves&note=${ID}`);
  expect(todaysAddress("/", `?view=field&inspiration=${ID}`)).toBe(`/?open=saves&note=${ID}`);
  expect(todaysAddress("/", "?view=field")).toBe("/?open=saves");
  expect(todaysAddress("/", "?find=1")).toBe("/?open=saves");
  /* what else the address carried comes along */
  expect(todaysAddress("/", "?find=1&at=1700000000000", "#x")).toBe("/?open=saves&at=1700000000000#x");
});

it("sends the sky's old address, a second list of the same principles, to the Principles page", () => {
  expect(todaysAddress("/", "?view=sky")).toBe("/?open=principles");
  expect(todaysAddress("/", "?view=sky&profile=agent-1", "#x")).toBe("/?open=principles&profile=agent-1#x");
});

it("the new address is read as the saves sheet with that save open", () => {
  const next = new URL(todaysAddress("/", `?inspiration=${ID}`)!, "https://waka.test");
  const view = readViewLocation(next.pathname, next.search);
  expect(view?.open).toBe("saves");
  expect(view?.note).toBe(ID);
  expect(view?.inspirationId).toBeNull();
});

it("leaves alone what the saves sheet cannot show, and every address of today", () => {
  for (const [path, search] of [
    ["/", ""], ["/", "?open=saves"], ["/", `?open=saves&note=${ID}`], ["/", "?view=top"],
    ["/", `?inspiration=${ID}&reflection=open`], ["/", `?inspiration=${ID}&member=${ID}`], ["/", "?inspiration=<script>"],
    [`/w/${ID}`, `?inspiration=${ID}`], ["/days", ""], ["/week", "?find=1"], ["/", "?find=0"],
  ] as const) expect(todaysAddress(path, search), path + search).toBeNull();
});

it("rewrites the address in place on arrival, so Back does not pass through the old one", () => {
  window.history.replaceState({ kept: 1 }, "", `/?inspiration=${ID}`);
  const before = window.history.length;
  arriveAtTodaysAddress();
  expect(window.location.pathname + window.location.search).toBe(`/?open=saves&note=${ID}`);
  expect(window.history.length).toBe(before);
  expect(window.history.state).toEqual({ kept: 1 });
  arriveAtTodaysAddress();
  expect(window.location.search).toBe(`?open=saves&note=${ID}`);
});
