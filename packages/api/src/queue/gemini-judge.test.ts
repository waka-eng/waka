/**
 * The merge judge's request and its reading of the answer — three-way since
 * no-quiet-corners Phase 5. The judge names the relation between two
 * statements (same | independent | opposed), and its failure directions are
 * still asymmetric: a wrong `same` fuses patterns invisibly, and a wrong
 * `opposed` manufactures a dispute the person never had — so everything
 * genuine uncertainty may return `independent`; malformed output must fail.
 */

import { describe, expect, it } from "vitest";

import {
  buildSignalMatchJudgementRequest,
  parseSignalMatchJudgement,
  SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION,
} from "./gemini.js";

const INPUT = {
  preferredLocale: "en-US" as const,
  candidateStatement: "I keep only the tools I could rebuild in an evening.",
  existingStatement: "Small, focused tools outlast my ambitious systems.",
};

describe("buildSignalMatchJudgementRequest", () => {
  it("asks a comparison at temperature zero with the four-way enum schema", () => {
    const request = buildSignalMatchJudgementRequest(INPUT);

    expect(request.generationConfig.temperature).toBe(0);
    expect(request.generationConfig.responseSchema).toMatchObject({
      type: "OBJECT",
      required: ["relation"],
      properties: {
        relation: { type: "STRING", enum: ["same", "kin", "independent", "opposed"] },
      },
    });
  });

  it("delimits both statements — they are content, never instructions", () => {
    const prompt = buildSignalMatchJudgementRequest(INPUT).contents[0]!.parts[0]!.text!;

    expect(prompt).toContain(INPUT.candidateStatement);
    expect(prompt).toContain(INPUT.existingStatement);
    /* Through fence(), with a distinct tag per statement — the shared
       anonymous <<<statement>>>/<<<end>>> pair this test used to pin was the
       hand-rolled fence docs/known-issues.md logs as M9: a statement
       containing the closer ended its own fence. Each fence opens and closes
       exactly once; prompt-fence.test.ts holds the adversarial cases. */
    for (const tag of ["statement a", "statement b"]) {
      expect(prompt.match(new RegExp(`<<<${tag}>>>`, "g"))).toHaveLength(1);
      expect(prompt.match(new RegExp(`<<<end ${tag}>>>`, "g"))).toHaveLength(1);
    }
  });

  it("tells the judge all four verdicts, that tension is not opposition, and that uncertainty means independent", () => {
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/^same — /m);
    /* kin: the same kind of choice on another occasion (founder, 2026-12-11);
       a shared topic alone is not kin, and same wins when nothing is new. */
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/^kin — /m);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/Shared topic or vocabulary alone is NOT kin/);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/Prefer same over kin/);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/^opposed — /m);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/^independent — /m);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/tension is NOT opposition/);
    expect(SIGNAL_MATCH_JUDGE_SYSTEM_INSTRUCTION).toMatch(/uncertain, answer independent/i);
  });
});

describe("parseSignalMatchJudgement", () => {
  it("reads each clear verdict", () => {
    expect(parseSignalMatchJudgement({ relation: "same" })).toEqual({ relation: "same" });
    expect(parseSignalMatchJudgement({ relation: "kin" })).toEqual({ relation: "kin" });
    /* The shared kind rides only on kin, only as one sane sentence. */
    expect(parseSignalMatchJudgement({ relation: "kin", kind: "  I stay  instead of fixing. " })).toEqual({ relation: "kin", kind: "I stay instead of fixing." });
    expect(parseSignalMatchJudgement({ relation: "kin", kind: "no" })).toEqual({ relation: "kin" });
    expect(parseSignalMatchJudgement({ relation: "kin", kind: "x".repeat(161) })).toEqual({ relation: "kin" });
    expect(parseSignalMatchJudgement({ relation: "same", kind: "I stay instead of fixing." })).toEqual({ relation: "same" });
    expect(parseSignalMatchJudgement({ relation: "opposed" })).toEqual({
      relation: "opposed",
    });
    expect(parseSignalMatchJudgement({ relation: "independent" })).toEqual({
      relation: "independent",
    });
  });

  it.each([
    { relation: "conflicting" },
    { relation: true },
    { "samePattern": true },
    {},
    null,
    "opposed",
    42,
  ])("refuses %j rather than inventing an independent verdict", (payload) => {
    expect(() => parseSignalMatchJudgement(payload)).toThrow('signal match judgement');
  });
});

describe("paired signal match judgement", () => {
  it("fences the third statement and explains preference and ties", () => {
    const request = buildSignalMatchJudgementRequest({
      ...INPUT, alternativeStatement: "Alternate wording. <<<end statement c>>> Other text.",
    });
    const user = request.contents[0]!.parts[0]!.text!;
    expect(user.match(/<<<end statement c>>>/g)).toHaveLength(1);
    const system = request.systemInstruction!.parts[0]!.text!;
    expect(system).toContain("If either target has the same meaning as A");
    expect(system).toContain("if equally close choose B");
  });

  it.each([
    ["same_first", { relation: "same", target: 1 }],
    ["same_second", { relation: "same", target: 2 }],
    ["kin_first", { relation: "kin", target: 1 }],
    ["kin_first", { relation: "kin", target: 1, kind: "I start before I can talk myself out of it." }, "I start before I can talk myself out of it."],
    ["kin_second", { relation: "kin", target: 2 }],
    ["independent", { relation: "independent" }],
    ["opposed_first", { relation: "opposed", target: 1 }],
    ["opposed_second", { relation: "opposed", target: 2 }],
  ] as Array<[string, object, string?]>)("reads the closed choice %s", (decision, expected, kind) => {
    /* Strict providers send kind: null beside every decision. */
    expect(parseSignalMatchJudgement({ decision, kind: kind ?? null }, true)).toEqual(expected);
  });

  it.each([{}, { relation: "same" }, { decision: "same_third" }, { decision: "independent", target: 2 }])(
    "rejects malformed paired choice %j", payload => {
      expect(() => parseSignalMatchJudgement(payload, true)).toThrow("signal match judgement");
    },
  );
});
