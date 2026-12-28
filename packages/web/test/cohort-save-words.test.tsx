// @vitest-environment jsdom
/**
 * A COHORT SAVE'S WORDS, AND ITS CARD (audit COH-02, 2026-12-27; the page is
 * behind `WAKA_COHORTS`, which stays off).
 *
 * In the cohort's place a classmate's link was its raw address and every
 * save was a bare line in one long list. A save that is only an address now
 * says where it goes, from the address's own parts (nothing fetched, nothing
 * made up); words stay words; a save with no words says what it is. And a
 * classmate's save wears the one save card.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. `SaveWords` is rendered alone
 * and the stylesheet is read from disk.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { SaveWords } from "../src/components/CohortPlace";

const html = (text: string) => renderToStaticMarkup(<SaveWords text={text} empty="사진" />);

it("says where a bare address goes: the site, then the page, quiet", () => {
  const out = html("https://paulgraham.com/greatwork.html");
  expect(out).toContain(">paulgraham.com<span class=\"waka-cohort-save-where\"> /greatwork.html</span>");
  expect(out).toContain('data-address="https://paulgraham.com/greatwork.html"');
  expect(html("https://www.youtube.com/")).toContain(">youtube.com</p>");
});

it("leaves a person's words alone, an address inside a sentence included", () => {
  expect(html("작게 내보내고 매일 고친다")).toBe('<p class="waka-cohort-save-words" lang="ko">작게 내보내고 매일 고친다</p>');
  expect(html("read https://paulgraham.com/greatwork.html again")).toContain(">read https://paulgraham.com/greatwork.html again<");
});

it("says what a wordless save is, and nothing more", () => {
  expect(html("")).toContain(">사진</p>");
});

it("gives a classmate's save the one save card, and sets leaving apart", () => {
  const claims = readFileSync(resolve(__dirname, "../src/styles/claims.css"), "utf8");
  const card = /\[data-others\] > \.waka-cohort-saves > li \{([^}]*)\}/.exec(claims)?.[1] ?? "";
  for (const said of ["padding: var(--save-card-pad)", "border-radius: var(--save-card-r)", "background: var(--save-card-fill)"]) expect(card).toContain(said);
  expect(claims).toContain(".waka-cohort-foot > .waka-cohort-leave { margin-top: var(--sp-40); }");
  /* 2026-12-28 (docs/six-laws.md, Law 5, "one bar"): this line pinned the
     week composer's talk picker (`.waka-phone-week-moment`), which went with
     the composer. A talk's title is still a line, never a heading: the
     cohort's own row, at the reading size its ground gives it. */
  expect(claims).not.toContain(".waka-phone-week-moment");
  expect(claims).toMatch(/\.waka-cohort-moment \{[^}]*all: unset;/);
});
