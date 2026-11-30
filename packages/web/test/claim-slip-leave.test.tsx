// @vitest-environment jsdom
/**
 * AN ANSWER ON ITS WAY OUT IS FINISHED EVEN IF THE SLIP IS TAKEN AWAY (code
 * review, 2026-11-29): Yes, then Later inside the leave trip, left the
 * answered card in the queue to be asked again. The slip owes its advance
 * (`onLeft`) once the answer has landed, mounted or not.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the slip is rendered alone,
 * with its answer handler standing in for the server's reply.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ClaimSlip } from "../src/components/ClaimSlip";

let root: Root, host: HTMLDivElement;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { host.remove(); });
const slip = (onAnswer: () => Promise<boolean>, onLeft: (answer: string) => void) => (
  <ClaimSlip id="card" tone="reading" label="Card" labelKeep="Yes" labelNot="Not really" onAnswer={onAnswer} onLeft={onLeft}>
    <p>Words</p>
  </ClaimSlip>
);
const yes = () => [...host.querySelectorAll<HTMLButtonElement>(".jar-pick-act")].find((node) => node.textContent?.trim() === "Yes")!;

it("finishes the advance of an answer that landed when the slip goes mid trip", async () => {
  const onLeft = vi.fn();
  await act(async () => root.render(slip(async () => true, onLeft)));
  await act(async () => { yes().click(); });
  expect(onLeft, "the trip had not ended yet").not.toHaveBeenCalled();
  await act(async () => root.unmount());
  expect(onLeft).toHaveBeenCalledTimes(1);
  expect(onLeft).toHaveBeenCalledWith("keep");
});

it("finishes it when the answer lands after the slip has gone, and not when it fails", async () => {
  let land: (ok: boolean) => void = () => undefined;
  const onLeft = vi.fn();
  await act(async () => root.render(slip(() => new Promise<boolean>((done) => { land = done; }), onLeft)));
  await act(async () => { yes().click(); });
  await act(async () => root.unmount());
  expect(onLeft).not.toHaveBeenCalled();
  await act(async () => { land(true); });
  expect(onLeft).toHaveBeenCalledTimes(1);

  host.remove(); host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  const failed = vi.fn();
  await act(async () => root.render(slip(() => new Promise<boolean>((done) => { land = done; }), failed)));
  await act(async () => { yes().click(); });
  await act(async () => root.unmount());
  await act(async () => { land(false); });
  expect(failed, "a failed answer advanced").not.toHaveBeenCalled();
});
