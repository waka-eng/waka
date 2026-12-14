/**
 * "TRY AGAIN" IS SAID ONCE (Law 4, 2026-12-10).
 *
 * Connect's profile error, the relevance answer and reading details each
 * printed "… Try again." directly over a "Try again" button: the line told
 * the person to press the thing they could already see. Those three were
 * fixed by hand; this gate is what keeps a fourth from arriving.
 *
 * The rule, read off the source: wherever a `worldRetry` button is drawn, no
 * message key said within the same few lines may already end in that
 * button's words, in any locale.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): NOTHING. No component mounts. This
 * suite reads `src/**\/*.tsx` and the message catalogues off disk as text,
 * because the fault is in which string sits beside which button, and that
 * is a property of the source, not of a render.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(WEB, "src");
const CATALOGUES = ["en-US", "ko-KR"].map((locale) => ({
  locale,
  messages: JSON.parse(readFileSync(join(SRC, "lib/i18n/messages", `${locale}.json`), "utf8")) as Record<string, string>,
}));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return path.endsWith(".tsx") ? [path] : [];
  });
}

/** How far either side of the button a line still reads as "beside" it. */
const BESIDE = 3;

describe("a retry button is not announced by the line beside it", () => {
  it("never pairs a worldRetry button with a message that already says Try again", () => {
    const repeats: string[] = [];
    let buttons = 0;
    for (const file of sources(SRC)) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, index) => {
        if (!/['"]worldRetry['"]/.test(line)) return;
        buttons += 1;
        const beside = lines.slice(Math.max(0, index - BESIDE), index + BESIDE + 1).join("\n");
        for (const [, key] of beside.matchAll(/(?:say|t)\(\s*(?:locale,\s*)?(?:[^()]*\?\s*)?['"]([A-Za-z0-9]+)['"]/g)) {
          if (key === "worldRetry") continue;
          for (const { locale, messages } of CATALOGUES) {
            const retry = messages.worldRetry!.trim();
            const text = messages[key!];
            if (text?.includes(retry)) {
              repeats.push(`${relative(WEB, file)}:${index + 1} ${key} (${locale}): "${text}"`);
            }
          }
        }
      });
    }
    // The scan has to be finding the buttons, or it proves nothing.
    expect(buttons).toBeGreaterThan(3);
    expect(repeats, "a line beside a Try again button already says it:\n  " + repeats.join("\n  ")).toEqual([]);
  });
});
