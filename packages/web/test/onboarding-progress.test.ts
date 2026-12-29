// @vitest-environment jsdom
/**
 * WHERE A PERSON IS IN ONBOARDING.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing for the step rule and the marker — they
 * are pure functions over a count and the browser's storage.
 */
import { beforeEach, describe, expect, it } from "vitest";

import {
  clearOnboardingMarker,
  onboardingStep,
  readOnboardingMarker,
  writeOnboardingMarker,
} from "../src/lib/onboarding-progress";

describe("onboardingStep", () => {
  it("asks the name only where there is none, then the intro, then is done", () => {
    expect(onboardingStep({ saved: 0, marker: {}, hasName: false })).toEqual({ kind: "name" });
    /* Google or Apple gave a name: it is not asked again (2026-12-15) */
    expect(onboardingStep({ saved: 0, marker: {}, hasName: true })).toEqual({ kind: "intro" });
    expect(onboardingStep({ saved: 0, marker: { introSeen: true }, hasName: true })).toEqual({ kind: "done" });
    expect(onboardingStep({ saved: 0, marker: { named: true }, hasName: true })).toEqual({ kind: "intro" });
    expect(onboardingStep({ saved: 0, marker: { named: true, introSeen: true }, hasName: true })).toEqual({ kind: "done" });
  });

  it("is done once anything is saved, whatever the browser forgot", () => {
    /* An account from before the questions were dropped: the server's count
       wins over a marker that was lost. */
    expect(onboardingStep({ saved: 1, marker: {}, hasName: true })).toEqual({ kind: "done" });
    expect(onboardingStep({ saved: 3, marker: {}, hasName: true })).toEqual({ kind: "done" });
    expect(onboardingStep({ saved: 9, marker: { named: true }, hasName: true })).toEqual({ kind: "done" });
  });

  it("asks the name before anything else when the profile has none, however much is saved", () => {
    /* Finishing sends the profile's name, and the server refuses an empty
       one — so a nameless profile let past the name was stuck for good. */
    expect(onboardingStep({ saved: 2, marker: { named: true, introSeen: true }, hasName: false })).toEqual({ kind: "name" });
    expect(onboardingStep({ saved: 3, marker: {}, hasName: false })).toEqual({ kind: "name" });
  });

  it("asks the name again when the profile has none, even if marked", () => {
    expect(onboardingStep({ saved: 0, marker: { named: true, introSeen: true }, hasName: false })).toEqual({ kind: "name" });
  });
});

describe("the onboarding marker", () => {
  beforeEach(() => window.localStorage.clear());

  it("is scoped to the account", () => {
    writeOnboardingMarker("acc-a", { named: true });
    writeOnboardingMarker("acc-a", { introSeen: true });
    expect(readOnboardingMarker("acc-a")).toEqual({ named: true, introSeen: true });
    expect(readOnboardingMarker("acc-b")).toEqual({});
    clearOnboardingMarker("acc-a");
    expect(readOnboardingMarker("acc-a")).toEqual({});
  });

  it("reads garbage as nothing", () => {
    window.localStorage.setItem("waka.onboarding:acc-a", "{not json");
    expect(readOnboardingMarker("acc-a")).toEqual({});
  });
});
