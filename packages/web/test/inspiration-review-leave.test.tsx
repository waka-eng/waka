// @vitest-environment jsdom
/**
 * AN ANSWERED SAVE IS NOT ASKED AGAIN WHEN THE SITTING IS LEFT MID TRIP (code
 * review, 2026-11-29). Yes, then Later inside the card's leave trip: the
 * answer lands after the card was taken away, and it still counts, so the
 * card is removed from the queue (`onDone`) and the next sitting does not
 * ask it. A failed answer removes nothing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/inspiration-relevance`, the
 * server's answer to the review; the card and its slip are the shipped ones.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InspirationReviewCard } from "../src/components/InspirationReviewCard";
import { reviewInspiration, type InspirationRelevance } from "../src/lib/api/inspiration-relevance";

vi.mock("../src/lib/api/inspiration-relevance", async (original) => ({ ...await original<typeof import("../src/lib/api/inspiration-relevance")>(), reviewInspiration: vi.fn(), readInspirationRelevance: vi.fn() }));

const SAVE: InspirationRelevance = { id: "66666666-6666-4666-8666-666666666666", text: "Build a business I can run alone.", kind: "note", createdAt: "2026-08-01T12:00:00Z",
  sourceRevision: "3", reviewVersion: 0, memoryExcludedAt: null, reviewAfter: null, attachmentLabel: null, photoId: null, labelType: null } as InspirationRelevance;
let root: Root, host: HTMLDivElement;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement("div"); document.body.append(host); root = createRoot(host); vi.mocked(reviewInspiration).mockReset(); });
afterEach(() => { host.remove(); });
const card = (onDone: () => void) => <InspirationReviewCard item={SAVE} profileId="profile" locale="en-US" more={false} onDone={onDone} onChanged={() => undefined} onChat={() => undefined} />;
const yes = () => [...host.querySelectorAll<HTMLButtonElement>(".jar-pick-act")].find((node) => node.textContent?.trim() === "Yes")!;

it("removes a card whose Yes lands after the sitting was left mid trip", async () => {
  let land: (fail?: boolean) => void = () => undefined;
  vi.mocked(reviewInspiration).mockImplementation(() => new Promise<void>((done, fail) => { land = (bad) => bad ? fail(new Error("offline")) : done(); }));
  const onDone = vi.fn();
  await act(async () => root.render(card(onDone)));
  await act(async () => { yes().click(); });
  /* Later, inside the leave trip: the card goes before its answer lands. */
  await act(async () => root.unmount());
  expect(onDone).not.toHaveBeenCalled();
  await act(async () => { land(); });
  expect(onDone, "the answered card stays in the queue to be asked again").toHaveBeenCalledTimes(1);
});

it("keeps a card whose answer failed after the sitting was left", async () => {
  let land: (fail?: boolean) => void = () => undefined;
  vi.mocked(reviewInspiration).mockImplementation(() => new Promise<void>((done, fail) => { land = (bad) => bad ? fail(new Error("offline")) : done(); }));
  const onDone = vi.fn();
  await act(async () => root.render(card(onDone)));
  await act(async () => { yes().click(); });
  await act(async () => root.unmount());
  await act(async () => { land(true); });
  expect(onDone, "a failed answer removed the card").not.toHaveBeenCalled();
});
