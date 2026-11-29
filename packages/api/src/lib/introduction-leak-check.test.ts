/** The leak check and the shared line's inputs. Pure: no database, no model. */
import { describe, expect, it } from "vitest";

import { checkIntroductionLine, type RawMaterial } from "./introduction-leak-check.js";
import { centroid, cosine, holdsTheme, sayableTheme, themeHolderCounts } from "./introduction-meaning.js";
import { DEFAULT_INTRODUCTIONS_K, INTRODUCTION_THEMES, introductionsK, writeIntroductionLine } from "./introduction-themes.js";

const material = (texts: string[], names: string[] = ["Yunji Chung"]): RawMaterial => ({ texts, names });
const PLAIN = material(["Walked home the long way.", "I want to quit my job."]);

describe("the leak check", () => {
  it("passes WAKA's own line against material that shares nothing with it", () => {
    for (const theme of INTRODUCTION_THEMES) {
      expect(checkIntroductionLine(writeIntroductionLine(theme.key, "en")!, PLAIN), theme.key).toEqual({ ok: true });
      expect(checkIntroductionLine(writeIntroductionLine(theme.key, "ko")!, PLAIN), theme.key).toEqual({ ok: true });
    }
  });

  it("refuses three words in a row from the material, in any case or spacing", () => {
    const line = writeIntroductionLine("daily-rituals", "en")!;
    expect(checkIntroductionLine(line, material(["My SMALL   daily rituals keep me sane."]))).toEqual({ ok: false, reason: "ngram" });
    expect(checkIntroductionLine(line, material(["Small rituals, daily."]))).toEqual({ ok: true });
  });

  it("refuses six Hangul letters in a row, through particles and spacing", () => {
    const line = writeIntroductionLine("daily-rituals", "ko")!;
    expect(checkIntroductionLine(line, material(["요즘 매일의작은습관을 지키려고 해요"]))).toEqual({ ok: false, reason: "ngram" });
    expect(checkIntroductionLine(line, material(["습관은 작게 시작해요"]))).toEqual({ ok: true });
  });

  it("refuses a name: a word of either person's name, a word the material writes as a name, or a name of its own", () => {
    expect(checkIntroductionLine("You both like chung tea.", PLAIN)).toEqual({ ok: false, reason: "name" });
    expect(checkIntroductionLine("You both think about okja.", material(["I visited Okja on Sunday."]))).toEqual({ ok: false, reason: "name" });
    expect(checkIntroductionLine("You both think about Paris.", PLAIN)).toEqual({ ok: false, reason: "name" });
    expect(checkIntroductionLine("두 사람 모두 윤지에 마음이 가요.", material([], ["윤지"]))).toEqual({ ok: false, reason: "name" });
  });

  it("refuses a rare word from the material, stems included, and allows an everyday one", () => {
    expect(checkIntroductionLine("You're both drawn to barley.", material(["Barley tea every morning"]))).toEqual({ ok: false, reason: "rare" });
    expect(checkIntroductionLine("You're both drawn to lighthouses.", material(["the lighthouse at dawn"]))).toEqual({ ok: false, reason: "rare" });
    expect(checkIntroductionLine("You're both drawn to people.", material(["people are hard"]))).toEqual({ ok: true });
  });

  it("refuses any digit, and a number word the material uses", () => {
    expect(checkIntroductionLine("You're both drawn to 3 things.", PLAIN)).toEqual({ ok: false, reason: "number" });
    expect(checkIntroductionLine("You're both drawn to ２ things.", PLAIN)).toEqual({ ok: false, reason: "number" });
    expect(checkIntroductionLine("You're both drawn to seventeen things.", material(["seventeen years in Seoul"]))).toEqual({ ok: false, reason: "number" });
  });

  it("refuses any quotation mark, and any span the material quotes", () => {
    expect(checkIntroductionLine("You're both drawn to \"quiet\".", PLAIN)).toEqual({ ok: false, reason: "quote" });
    expect(checkIntroductionLine("You're both drawn to 'quiet'.", PLAIN)).toEqual({ ok: false, reason: "quote" });
    expect(checkIntroductionLine("You're both drawn to quiet.", PLAIN), "an apostrophe in a word is not a quote").toEqual({ ok: true });
    expect(checkIntroductionLine("You're both drawn to slow light.", material(["she said “slow light” once"]))).toEqual({ ok: false, reason: "quote" });
  });

  it("is deterministic: the same verdict every time", () => {
    const input = material(["My small daily rituals."]);
    const line = writeIntroductionLine("daily-rituals", "en")!;
    const first = checkIntroductionLine(line, input);
    for (let i = 0; i < 20; i += 1) expect(checkIntroductionLine(line, input)).toEqual(first);
  });
});

describe("the line's only input is a theme key", () => {
  it("writes a fixed sentence, plain, with no dash, and nothing for an unknown key", () => {
    expect(writeIntroductionLine("daily-rituals", "en")).toBe("You're both drawn to small daily rituals.");
    expect(writeIntroductionLine("daily-rituals", "ko")).toBe("두 사람 모두 매일의 작은 습관에 마음이 가요.");
    expect(writeIntroductionLine("anything a person wrote", "en")).toBeNull();
    for (const theme of INTRODUCTION_THEMES) {
      for (const text of [theme.en, theme.ko]) expect(text, theme.key).not.toMatch(/[—–]| - |당신|니다/u);
    }
  });

  it("K defaults to 20 and can be raised, never lowered below two", () => {
    expect(introductionsK({})).toBe(DEFAULT_INTRODUCTIONS_K);
    expect(DEFAULT_INTRODUCTIONS_K).toBe(20);
    expect(introductionsK({ WAKA_INTRODUCTIONS_K: "50" })).toBe(50);
    expect(introductionsK({ WAKA_INTRODUCTIONS_K: "1" })).toBe(20);
  });
});

describe("meaning", () => {
  const e = (i: number, n = 4) => Array.from({ length: n }, (_, j) => (j === i ? 1 : 0));
  it("compares people by the centroid of their vectors", () => {
    expect(cosine(centroid([e(0), e(1)])!, centroid([e(1), e(0)])!)).toBeCloseTo(1);
    expect(cosine(centroid([e(0)])!, centroid([e(2)])!)).toBeCloseTo(0);
    expect(centroid([])).toBeNull();
  });

  it("names only a theme both hold and at least K people hold, the most widely held first", () => {
    const themes = new Map([["x", e(0)], ["y", e(1)]]);
    const pool = [{ profileId: "1", vectors: [e(0), e(1)] }, { profileId: "2", vectors: [e(0), e(1)] }, { profileId: "3", vectors: [e(0)] }];
    const counts = themeHolderCounts(pool, themes);
    expect(counts.get("x")).toBe(3);
    expect(sayableTheme([e(0), e(1)], [e(0), e(1)], themes, counts, 3)).toBe("x");
    expect(sayableTheme([e(1)], [e(1)], themes, counts, 3), "y is held by two, below K").toBeNull();
    expect(holdsTheme([e(2)], e(0))).toBe(false);
  });
});
