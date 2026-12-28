/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The display excerpt is a pure
 * text transformation; real input strings exercise it without replacing any layer.
 */
import { describe, expect, it } from "vitest";
import { principleEvidenceExcerpt, principleSaves, strainingSave } from "../src/components/PrincipleEvidence";

describe("readable principle evidence", () => {
  it("keeps the pattern and removes embedded model annotations", () => {
    expect(principleEvidenceExcerpt('Ship the small working version. (This is a pattern I also see in how I connect my local tools.) — grounded in: a save — earlier witness: 253db005-6c8a-406a-a955-87973564e'))
      .toBe("Ship the small working version.");
  });
  it("removes complete and legacy truncated identifiers", () => {
    expect(principleEvidenceExcerpt("A pattern 253db005-6c8a-406a-a955-87973564e and 1234567890abcdef1234567890abcdef"))
      .toBe("A pattern and");
  });
  it("bounds long prose as an explicit excerpt without changing saved text", () => {
    const original = "Choose a smaller experiment before expanding the scope ".repeat(8);
    const excerpt = principleEvidenceExcerpt(original);
    expect(excerpt.length).toBeLessThanOrEqual(151);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(original.length).toBeGreaterThan(300);
  });
});

it("says a day that was only a link by its title, else its site, never its address", () => {
  const at = "https://www.example.test/eating-alone?from=share", row = { statement: "Eat at a table.", unlessWhen: "when I am eating alone", chosenOver: "the counter",
    citedSignals: [{ id: "s", statement: "Meals", examples: [{ text: at, createdAt: "2026-12-09T00:00:00Z", inspirationId: "link" }] }] } as never;
  const titled = principleSaves(row, () => ({ words: "", photoId: null, attachments: [{ type: "link", label: "Eating alone, standing up" }] }));
  expect(titled.map(card => card.words)).toEqual(["Eating alone, standing up"]);
  expect(strainingSave(row, titled)?.words).toBe("Eating alone, standing up");
  expect(principleSaves(row).map(card => card.words)).toEqual(["example.test"]);
});
