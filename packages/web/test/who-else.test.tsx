// @vitest-environment jsdom
/**
 * WHO ELSE KEPT THIS, under an opened save (goal `the-week-comes-home`, D3).
 *
 * A student in a cohort opens a save they kept there and reads, by name, the
 * classmates who kept the same thing, each name in its own light. Names,
 * never a count. Outside a cohort (and so with `WAKA_COHORTS` off, when the
 * cohort door answers 404) who-else is never asked; with nobody, nothing is
 * drawn: no heading over an empty space.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The HTTP reads only: in `lib/api` the
 * three reads `SaveBecame` makes for itself (`fetchCloseSaves`, `fetchSaveReaction`,
 * `fetchSaveThemes`), and in `lib/api/cohorts` the cohort list and who-else.
 * What is under test is what the note draws from their answers and which
 * reads it makes; membership (`lib/cohort-membership`) is the real module.
 * Names mix Korean and English.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SaveBecame } from "../src/components/SaveBecame";

const reads = vi.hoisted(() => ({ cohorts: vi.fn(), whoElse: vi.fn() }));
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchSaveReaction: async () => ({ phase: "none" }),
  fetchSaveThemes: async () => [],
  fetchCloseSaves: async () => [],
}));
vi.mock("../src/lib/api/cohorts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
  listMyCohorts: (...args: unknown[]) => reads.cohorts(...args),
  getWhoElse: (...args: unknown[]) => reads.whoElse(...args),
}));

let host: HTMLDivElement, root: Root, seq = 0;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  reads.cohorts.mockReset(); reads.whoElse.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const turns = async (n = 12) => { for (let i = 0; i < n; i += 1) await act(async () => { await Promise.resolve(); }); };
async function openAs(locale: "en-US" | "ko-KR") {
  seq += 1;
  await act(async () => root.render(<SaveBecame id="kept-1" profileId={`profile-${seq}`} locale={locale} />));
  await turns();
}

it("names the classmates who kept the same thing, each in their own light, never a count", async () => {
  reads.cohorts.mockResolvedValue([{ id: "c1", name: "SNUTI 2027 서울" }]);
  reads.whoElse.mockResolvedValue([
    { profileId: "p-ben", name: "Ben 벤", hue: 212 },
    { profileId: "p-jimin", name: "지민 Jimin", hue: 34 },
  ]);
  await openAs("ko-KR");
  const part = host.querySelector("[data-who-else]");
  expect(part?.querySelector(".waka-became-what")?.textContent).toBe("같이 저장한 사람");
  const names = [...host.querySelectorAll<HTMLLIElement>(".waka-who-else-name")];
  expect(names.map((li) => li.textContent)).toEqual(["Ben 벤", "지민 Jimin"]);
  expect(names[0]!.style.getPropertyValue("--who-hue")).toBe("212");
  expect(names[1]!.getAttribute("lang")).toBe("ko");
  expect(part?.textContent).not.toMatch(/\d/);
  expect(reads.whoElse).toHaveBeenCalledWith("kept-1", expect.anything());
});

it("outside a cohort (and with cohorts off) who-else is never asked and nothing is drawn", async () => {
  reads.cohorts.mockResolvedValue([]);
  await openAs("en-US");
  expect(reads.cohorts).toHaveBeenCalledTimes(1);
  expect(reads.whoElse).not.toHaveBeenCalled();
  expect(host.querySelector(".waka-became")).toBeNull();
});

it("in a cohort with nobody else: no heading over an empty space", async () => {
  reads.cohorts.mockResolvedValue([{ id: "c1", name: "Cohort" }]);
  reads.whoElse.mockResolvedValue([]);
  await openAs("en-US");
  expect(host.querySelector("[data-who-else]")).toBeNull();
  expect(host.textContent).not.toContain("Also saved by");
});

it("asks whether the profile is in a cohort once, not on every opened save", async () => {
  reads.cohorts.mockResolvedValue([{ id: "c1", name: "Cohort" }]);
  reads.whoElse.mockResolvedValue([{ profileId: "p-eve", name: "Eve", hue: 300 }]);
  seq += 1;
  const profileId = `profile-${seq}`;
  await act(async () => root.render(<SaveBecame id="a" profileId={profileId} locale="en-US" />));
  await turns();
  await act(async () => root.render(<SaveBecame id="b" profileId={profileId} locale="en-US" />));
  await turns();
  expect(reads.cohorts).toHaveBeenCalledTimes(1);
  expect(reads.whoElse).toHaveBeenCalledTimes(2);
  expect(host.querySelector(".waka-who-else-name")?.textContent).toBe("Eve");
});
