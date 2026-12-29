// @vitest-environment jsdom
/**
 * Two-cohort guarantees (goal `broadcast-lists`, Phase 3):
 * - Pending cohort placements are keyed by `(inspirationId, groupId)`, so
 *   placing a save in cohort B never drops a pending placement in cohort A.
 * - `PublicChoice` explains Public once PER COHORT and names the cohort.
 * - `cohortSeats` caches all cohorts, migrates legacy `weekSeat`, falls back
 *   offline, and leaving one cohort removes only that cohort's seat and queue.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): HTTP only (`listMyCohorts`,
 * `listCohortMoments`, `placeInCohort` in `lib/api/cohorts`) so the test can
 * drive two-cohort responses and offline errors deterministically. The seat
 * cache, placement queue, profile storage, and `PublicChoice` component are
 * the real modules.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const net = vi.hoisted(() => ({
  cohorts: [] as Array<{ id: string; name: string; timezone: string }>,
  failCohorts: null as Error | null,
  placed: [] as Array<{ inspirationId: string; groupId: string; momentId: string | null }>,
  failPlace: false,
}));

vi.mock("../src/lib/api/cohorts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
  listMyCohorts: async () => {
    if (net.failCohorts) throw net.failCohorts;
    return net.cohorts;
  },
  listCohortMoments: async () => [],
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (net.failPlace) throw new Error("offline");
    net.placed.push({ inspirationId, groupId, momentId });
  },
}));

import { PublicChoice } from "../src/components/PublicChoice";
import { ApiError } from "../src/lib/api/http";
import {
  cohortSeats,
  forgetCohortMembership,
  forgetCohortSeat,
  seatsSeen,
} from "../src/lib/cohort-membership";
import {
  cohortPlacementsWaiting,
  flushCohortPlacements,
  forgetCohortPlacements,
  keyOf,
  placeSaveInCohort,
  pressKept,
} from "../src/lib/cohort-placement";
import { writeProfileText } from "../src/lib/profile-storage";

const scope = { accountId: "acc-1", profileId: "prof-1" };

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  forgetCohortMembership();
  net.cohorts = [];
  net.failCohorts = null;
  net.placed = [];
  net.failPlace = false;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("two-cohort placement queue", () => {
  it("keeps pending placements for the same inspiration across two cohorts and flushes both", async () => {
    net.failPlace = true;
    await placeSaveInCohort(scope, "insp-1", "cohort-a", "moment-a");
    await placeSaveInCohort(scope, "insp-1", "cohort-b", "moment-b");

    expect(cohortPlacementsWaiting(scope)).toBe(2);
    expect(Boolean(pressKept(scope, keyOf({ what: "save", groupId: "cohort-a", id: "insp-1" })))).toBe(true);
    expect(Boolean(pressKept(scope, keyOf({ what: "save", groupId: "cohort-b", id: "insp-1" })))).toBe(true);

    net.failPlace = false;
    await flushCohortPlacements(scope);

    expect(cohortPlacementsWaiting(scope)).toBe(0);
    expect(net.placed).toEqual([
      { inspirationId: "insp-1", groupId: "cohort-a", momentId: "moment-a" },
      { inspirationId: "insp-1", groupId: "cohort-b", momentId: "moment-b" },
    ]);
  });

  it("leaving one cohort drops only that cohort's pending placements", async () => {
    net.failPlace = true;
    await placeSaveInCohort(scope, "insp-1", "cohort-a", null);
    await placeSaveInCohort(scope, "insp-1", "cohort-b", null);

    forgetCohortPlacements(scope, "cohort-a");
    expect(Boolean(pressKept(scope, keyOf({ what: "save", groupId: "cohort-a", id: "insp-1" })))).toBe(false);
    expect(Boolean(pressKept(scope, keyOf({ what: "save", groupId: "cohort-b", id: "insp-1" })))).toBe(true);
  });
});

describe("per-cohort PublicChoice explanation", () => {
  it("explains once per cohort and names each cohort separately", async () => {
    const onChangeA = vi.fn();
    const onChangeB = vi.fn();

    await act(async () => {
      root.render(
        <div>
          <div data-a>
            <PublicChoice on={false} onChange={onChangeA} scope={scope} locale="en-US" cohortId="cohort-a" cohortName="SNUTI 2027" />
          </div>
          <div data-b>
            <PublicChoice on={false} onChange={onChangeB} scope={scope} locale="en-US" cohortId="cohort-b" cohortName="Founders Club" />
          </div>
        </div>,
      );
    });

    // Click Public on Cohort A -> asks with SNUTI 2027
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-a] [data-act="in-cohort"]')!.click();
    });
    const askA = host.querySelector('[data-a] [data-public-ask]');
    expect(askA?.textContent).toContain("SNUTI 2027");
    expect(onChangeA).not.toHaveBeenCalled();

    // Confirm Cohort A
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-a] [data-act="public-yes"]')!.click();
    });
    expect(onChangeA).toHaveBeenCalledWith(true);

    // Click Public on Cohort B -> MUST still ask and name Founders Club
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-b] [data-act="in-cohort"]')!.click();
    });
    const askB = host.querySelector('[data-b] [data-public-ask]');
    expect(askB?.textContent).toContain("Founders Club");
    expect(onChangeB).not.toHaveBeenCalled();

    // Confirm Cohort B -> subsequent press on Cohort A needs no ask
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-b] [data-act="public-yes"]')!.click();
    });
    expect(onChangeB).toHaveBeenCalledWith(true);

    onChangeA.mockClear();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-a] [data-act="in-cohort"]')!.click();
    });
    expect(onChangeA).toHaveBeenCalledWith(true);
  });
});

describe("multi-cohort offline seats & legacy migration", () => {
  it("migrates legacy weekSeat, remembers multiple seats offline, and drops only the cohort left", async () => {
    writeProfileText(scope, "weekSeat", JSON.stringify({ id: "legacy-1", timezone: "Asia/Seoul", moments: [] }));
    expect(seatsSeen(scope)).toEqual([{ id: "legacy-1", name: "", timezone: "Asia/Seoul", moments: [] }]);

    net.cohorts = [
      { id: "c-1", name: "SNUTI 2027", timezone: "Asia/Seoul" },
      { id: "c-2", name: "Founders Club", timezone: "America/Los_Angeles" },
    ];
    const fetched = await cohortSeats(scope);
    expect(fetched.map((s) => s.id)).toEqual(["c-1", "c-2"]);

    // Offline / 429 falls back to cached seats
    forgetCohortMembership();
    net.failCohorts = new ApiError(429, "Too many requests");
    const offline = await cohortSeats(scope);
    expect(offline.map((s) => s.name)).toEqual(["SNUTI 2027", "Founders Club"]);

    // Leaving c-1 leaves c-2 intact
    const remaining = forgetCohortSeat(scope, "c-1");
    expect(remaining.map((s) => s.id)).toEqual(["c-2"]);
    expect(seatsSeen(scope).map((s) => s.id)).toEqual(["c-2"]);
  });
});
