// @vitest-environment jsdom
/**
 * THE PRINCIPLES PAGE IS ONE FORM (founder, 2026-12-27, three screenshots of
 * dev in a desktop browser: "이것도 진짜 못생김.." of the first principle,
 * "얘도 못생김" of one held, "이것도 진짜 못생겼고" of one opened; and "why not
 * centered").
 *
 * What was broken, each pinned below:
 *   the first principle arrived on a veil over the page, so the creature
 *   stood under the words, the statement was read twice and the answers lay
 *   on the card behind them;
 *   the question had three drawings (home's bubble, a card, the veil), one of
 *   them with two answers;
 *   under an opened principle stood the pattern's own sentence (a machine
 *   note, in English on a Korean page) and a ruled quote in a third size;
 *   the cards' column was not the bar's, and the statement sat at its left.
 *
 * jsdom lays nothing out, so "nothing overlaps" is pinned by what CAN overlap:
 * nothing on the page is taken out of the flow over it, and the creature is
 * followed, never covered, by what it holds. The pixels were measured in a
 * browser at 1440, 390 and 496 in both languages (docs/six-laws.md, Law 5).
 *
 * AND THE HELD ONES ARE STATEMENTS (founder, 2026-12-28, of one opened: "I
 * don't know why but this is also too ugly"). REPLACES the card each stood in
 * and the card it opened into: a statement on the night, a press opens its
 * page (`LinePage`), where what it stands on is.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` supplies `fetchPrinciples`,
 * `fetchSignals`, `listClaims` and `fetchPrincipleStatus` (the page's reads)
 * and `createFeedback` (the Yes), so the page can be put in each state
 * without a server. Storage, copy, the stylesheets and every component are
 * real.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LinePage } from "../src/components/LinePage";
import { principleSaves } from "../src/components/PrincipleEvidence";
import { PrincipleQuestion } from "../src/components/PrincipleQuestion";
import { PrinciplesOverlay } from "../src/components/PrinciplesOverlay";
import { createFeedback, fetchPrincipleStatus, fetchPrinciples, fetchSignals, listClaims, type ApiPrinciple } from "../src/lib/api";
import { principleVisitOpened } from "../src/lib/principle-question";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchSignals: vi.fn(), fetchPrincipleStatus: vi.fn(), listClaims: vi.fn(), fetchPrinciples: vi.fn(), createFeedback: vi.fn(),
}));

const PROFILE = "33333333-3333-4333-8333-333333333333";
const STATEMENT = "실리콘밸리에서 오가는 가장 중요한 대화에 한국어가 더 많이 들리도록, 디브제로를 계속 한다.";
const MACHINE = "The most important conversation for humanity is happening in Silicon Valley, and I want Korean to be part of it.";
const SAVE = "지금 인류한테 가장 중요한 대화가 실리콘밸리에서 오가고 있다.";
const principle = (extra: Partial<ApiPrinciple> = {}): ApiPrinciple => ({
  id: "44444444-4444-4444-8444-444444444444", statement: STATEMENT, statementRevision: "1", type: "maxim", state: "held", origin: "minted",
  rank: 1, locked: false, heldSince: "2026-12-01T00:00:00Z", conflictsWithId: null, createdAt: "2026-12-01T00:00:00Z",
  citedSignals: [{ id: "s1", statement: MACHINE, examples: [{ text: SAVE, createdAt: "2026-09-18T00:00:00Z", inspirationId: "save-1" }] }], ...extra,
});
const css = (name: string) => readFileSync(resolve(__dirname, `../src/styles/${name}`), "utf8");
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`\n${selector} {`);
  expect(at, `${selector} is gone`).toBeGreaterThan(-1);
  return sheet.slice(at, sheet.indexOf("}", at));
};

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear(); principleVisitOpened();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.mocked(fetchPrincipleStatus).mockResolvedValue({ phase: "ready", eligible: true, signalCount: 3, topOfMindCount: 1 });
  vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  vi.mocked(fetchSignals).mockResolvedValue([]);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const page = (locale: "en-US" | "ko-KR" = "ko-KR", more: Partial<Parameters<typeof PrinciplesOverlay>[0]> = {}) => act(async () => root.render(
  <PrinciplesOverlay locale={locale} profileId={PROFILE} title="원칙" onClose={() => {}} onOpen={() => {}} {...more} />));
/** Open on nothing, then again with `rows`: the person who waited meets the first one. */
const arrive = async (rows: ApiPrinciple[], locale: "en-US" | "ko-KR" = "ko-KR") => {
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await page(locale);
  vi.mocked(fetchPrinciples).mockResolvedValue(rows);
  await act(async () => root.unmount()); root = createRoot(host);
  await page(locale);
};
const times = (text: string) => host.textContent!.split(text).length - 1;
/** Everything in the group, in the order it is laid out. */
const order = () => [...host.querySelectorAll(".waka-principles .jar-char-bubble-body, .waka-principles .waka-ground-being, .waka-principles .waka-held")]
  .map(node => node.classList.contains("waka-ground-being") ? "creature" : node.classList.contains("waka-held") ? "cards" : "bubble");

describe("the first principle, found and not yet answered (the founder's screenshot)", () => {
  it("is one group: the bubble, the creature, then what is held, and nothing drawn over them", async () => {
    await arrive([principle()]);
    expect(order()).toEqual(["bubble", "creature", "cards"]);
    /* The veil is gone, in the page and in the stylesheet. */
    expect(host.querySelector(".waka-reveal, [aria-modal=true]")).toBeNull();
    expect(css("claims.css")).not.toMatch(/\n\.waka-reveal \{/);
    /* The creature is no one's background: it holds no words and nothing in the group leaves the flow to lie on it. */
    const being = host.querySelector(".waka-principles .waka-ground-being")!;
    expect(being.querySelector(".waka-held-words, .jar-char-bubble-body, [data-answer]"), "words were laid inside the creature's box").toBeNull();
    for (const node of host.querySelectorAll<HTMLElement>(".waka-principles *")) expect(node.style.position, node.className).not.toMatch(/fixed|absolute/);
    expect(rule(css("claims.css"), ".waka-ground-being")).toContain("pointer-events: none");
  });

  it("says it once and shows the statement once", async () => {
    await arrive([principle()]);
    expect(times(STATEMENT)).toBe(1);
    expect(times("첫 원칙")).toBe(1);
    expect(host.textContent).not.toContain("나의 첫 원칙");
    expect(host.textContent).not.toContain("내 메모에서");
    expect(host.textContent, "the pattern's own sentence was printed").not.toContain(MACHINE);
  });

  it("asks a sentence still in question with home's own component and its three answers", async () => {
    for (const locale of ["ko-KR", "en-US"] as const) {
      await arrive([principle({ proposed: true, heldSince: null })], locale);
      const asked = host.querySelector<HTMLElement>(".waka-held-hero .waka-held-asks [data-principle-question]")!;
      /* The same markup the component draws alone, as home mounts it. */
      const alone = document.createElement("div");
      alone.innerHTML = renderToStaticMarkup(<PrincipleQuestion row={principle({ proposed: true, heldSince: null })} locale={locale} profileId={PROFILE} variant="bubble" onAnswered={() => {}} />);
      const answers = (node: Element) => [...node.querySelectorAll("[data-answer]")].map(button => `${(button as HTMLElement).dataset.answer}:${button.textContent}`);
      expect(asked.className).toBe(alone.firstElementChild!.className);
      /* There they stand under WAKA, and nothing to press is in the bubble (2026-12-30). */
      const under = host.querySelector(".waka-under-flow")!; expect(answers(asked)).toEqual([]);
      expect(answers(under)).toEqual(answers(alone));
      expect(answers(under)).toEqual(locale === "ko-KR" ? ["yes:맞아요", "not-quite:조금 달라요", "no:아니에요"] : ["yes:Yes", "not-quite:Not quite", "no:No"]);
      expect(asked.querySelector(".jar-char-bubble-of")?.textContent).toBe(locale === "ko-KR" ? "내 얘기 같아요?" : "Is this you?");
      expect(times(STATEMENT)).toBe(1);
      expect(order()).toEqual(["bubble", "creature"]);
      /* What it stands on is a press away, on its own page (2026-12-28; it stood here as a card): no save, no statement twice, never the machine's note. */
      expect(asked.querySelector("[data-ground-save], img")).toBeNull();
      expect(host.textContent).not.toContain(SAVE);
      expect(host.textContent).not.toContain(MACHINE);
      localStorage.clear(); principleVisitOpened();
      await act(async () => root.unmount()); root = createRoot(host);
    }
  });

  it("Yes makes it held: the question goes, the card stands, the statement is still there once", async () => {
    const answered = vi.fn();
    vi.mocked(createFeedback).mockResolvedValue({} as never);
    vi.mocked(fetchPrinciples).mockResolvedValue([]);
    await page("ko-KR", { onAnswered: answered });
    vi.mocked(fetchPrinciples).mockResolvedValue([principle({ proposed: true, heldSince: null })]);
    await act(async () => root.unmount()); root = createRoot(host);
    await page("ko-KR", { onAnswered: answered });
    vi.mocked(fetchPrinciples).mockResolvedValue([principle()]);
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-under-flow [data-answer="yes"]')!.click());
    expect(answered).toHaveBeenCalled();
    expect(host.querySelector("[data-principle-question]")).toBeNull();
    expect([...host.querySelectorAll(".waka-held .waka-held-words")].map(node => node.textContent)).toEqual([STATEMENT]);
    expect(times(STATEMENT)).toBe(1);
  });

  it("opens the sentence where it stands for Not quite, as tall as its words", async () => {
    await arrive([principle({ proposed: true, heldSince: null })]);
    await act(async () => host.querySelector<HTMLButtonElement>('.waka-under-flow [data-answer="not-quite"]')!.click());
    const field = host.querySelector<HTMLTextAreaElement>(".waka-held-asks .waka-ask-edit")!;
    expect(field.value).toBe(STATEMENT);
    expect(times(STATEMENT), "the sentence stood beside its own field").toBe(1);
    expect(field.style.height, "the field did not take its words' height").toMatch(/px$/);
    expect(css("claims.css")).toMatch(/\.waka-ask-edit \{ max-height: [^;]+; overflow-y: auto; \}/);
  });
});

describe("what is held", () => {
  it("one held principle: the creature silent above one statement, the whole of it the way in", async () => {
    const open = vi.fn();
    vi.mocked(fetchPrinciples).mockResolvedValue([principle()]);
    await page("ko-KR", { onOpen: open });
    expect(order()).toEqual(["creature", "cards"]);
    expect(times(STATEMENT)).toBe(1);
    const card = host.querySelector(".waka-held-one")!;
    expect(card.children).toHaveLength(1);
    expect(host.querySelector(".waka-held-card, .waka-held [data-ground-save]"), "the card came back").toBeNull();
    await act(async () => card.querySelector<HTMLButtonElement>("button.waka-held-open")!.click());
    expect(open).toHaveBeenCalledWith(principle().id);
    const sheet = css("claims.css");
    expect(sheet).toMatch(/\n\.waka-held-open \{[^}]*width: 100%; min-height: var\(--sp-56\);[^}]*background: transparent;/);
    expect(rule(sheet, ".waka-held-words")).toBeTruthy();
    expect(sheet).toMatch(/\.waka-held-words \{ display: block; text-align: center;/);
  });

  it("stands in the bar's column, on the centre line both ways, with its page exactly as wide", () => {
    const group = rule(css("claims.css"), ".waka-principles");
    expect(group).toContain("max-width: var(--bar-width)");
    expect(group).toContain("margin: auto");
    expect(group).toContain("align-items: center");
    expect(css("claims.css")).toMatch(/\.waka-principles > \.waka-held \{ max-width: none; \}/);
    expect(rule(css("claims.css"), ".waka-page > .waka-over.waka-over--line")).toContain("width: min(calc(var(--bar-width) + 2 * var(--waka-column-pad)), 100%)");
  });

  it("asks one sentence above what is already held, and lists only what is held", async () => {
    vi.mocked(fetchPrinciples).mockResolvedValue([principle({ id: "held-1", statement: "빠른 길보다 오래 남는 길을 골라요", citedSignals: [] }), principle({ proposed: true, heldSince: null, rank: 2 })]);
    await page();
    expect(order()).toEqual(["bubble", "creature", "cards"]);
    expect([...host.querySelectorAll(".waka-held .waka-held-words")].map(node => node.textContent)).toEqual(["빠른 길보다 오래 남는 길을 골라요"]);
    expect(times(STATEMENT)).toBe(1);
  });
});

describe("what a principle stands on (its page, and under the question)", () => {
  const html = (row: ApiPrinciple, cardFor?: Parameters<typeof principleSaves>[1]) =>
    renderToStaticMarkup(<LinePage content={{ id: row.id, line: row.statement, first: true, saves: principleSaves(row, cardFor) }} locale="ko-KR" onOpen={() => {}} onBack={() => {}} />);
  const drawn = (row: ApiPrinciple) => { const out = document.createElement("div"); out.innerHTML = html(row); return out; };

  it("is the person's inspirations in their own words under the statement, each a way to it", () => {
    const out = drawn(principle());
    const saves = [...out.querySelectorAll<HTMLButtonElement>("button.waka-line-from")];
    expect(saves.map(node => node.querySelector(".jar-char-bubble-close-to-words")?.textContent)).toEqual([SAVE]);
    expect(saves[0]!.dataset.groundSave).toBe("save-1");
    expect(saves[0]!.disabled).toBe(false);
    expect(out.querySelector("blockquote, footer, .waka-ground-save, .waka-line-save"), "the ruled quote or a card came back").toBeNull();
    /* the statement first, a line down, then whose they are, then them */
    expect([...out.querySelector(".waka-line-column")!.children].map(node => node.className)).toEqual(["waka-line-said", "waka-line-stem", "waka-line-title", "waka-line-froms"]);
    expect(out.querySelector('[role="dialog"], [aria-label]')?.getAttribute("aria-label")).toBe(STATEMENT);
  });

  it("never prints the pattern's own sentence, in any language", () => {
    expect(html(principle())).not.toContain("Silicon Valley");
    expect(principleSaves(principle()).map(save => save.words)).toEqual([SAVE]);
  });

  it("never repeats the statement as its own evidence, and is the statement alone when nothing is left", () => {
    const alone = (row: ApiPrinciple, why?: string) => expect([...drawn(row).querySelector(".waka-line-column")!.children].map(node => node.className), why).toEqual(["waka-line-said"]);
    for (const text of [STATEMENT, ` ${STATEMENT.replace(/[,.]/g, "")} `, STATEMENT.toUpperCase()]) {
      const row = principle({ citedSignals: [{ id: "s1", statement: MACHINE, examples: [{ text, createdAt: "", inspirationId: "save-1" }] }] });
      expect(principleSaves(row)).toEqual([]);
      alone(row);
    }
    alone(principle({ citedSignals: [] }));
    alone(principle({ citedSignals: [{ id: "s1", statement: MACHINE }] }), "an empty pattern fell back to its own sentence");
  });

  it("draws a picture as its picture and a link as its title, and leaves out a save it cannot draw", () => {
    const row = principle({ citedSignals: [{ id: "s1", statement: MACHINE, examples: [
      { text: "", createdAt: "", inspirationId: "picture" }, { text: "", createdAt: "", inspirationId: "link" }, { text: "", createdAt: "", inspirationId: "unknown" }] }] });
    const cardFor = (id: string) => id === "picture" ? { words: "", photoId: "photo-1" } : id === "link" ? { words: "How to Do Great Work", photoId: null } : null;
    expect(principleSaves(row, cardFor)).toMatchObject([
      { id: "picture", words: "", photoId: "photo-1" }, { id: "link", words: "How to Do Great Work", photoId: null }]);
    expect(principleSaves(row), "a save with no words and no picture was drawn as an empty card").toEqual([]);
  });

  it("shows each save once however many patterns cite it, a light between each two", () => {
    const example = { text: SAVE, createdAt: "", inspirationId: "save-1" };
    const row = principle({ citedSignals: [{ id: "s1", statement: MACHINE, examples: [example] }, { id: "s2", statement: MACHINE, examples: [example, { text: "통역 없이 농담까지", createdAt: "", inspirationId: "save-2" }] }] });
    expect(principleSaves(row).map(save => save.id)).toEqual(["save-1", "save-2"]);
    const out = drawn(row);
    expect(out.querySelectorAll(".waka-line-from")).toHaveLength(2);
    expect(out.querySelectorAll(".waka-line-light")).toHaveLength(1);
  });

  it("is written over in the type it is read in, and what is asked in place is one centred row", () => {
    const home = css("home.css"), field = rule(home, ".waka-line-field > textarea.jar-ground-edit");
    for (const said of ["font-size: var(--t-read)", "font-weight: 400", "line-height: 1.55"]) { expect(field).toContain(said); expect(rule(css("claims.css"), ".waka-line-said")).toContain(said); }
    expect(css("chrome.css"), "the field is a form again").toMatch(/\n\.waka-line-field :is\(textarea, input\)\.jar-ground-edit \{[^}]*border-bottom: 0;/);
    expect(rule(home, ".jar-principle-actions")).toContain("justify-content: center");
    /* the acts are behind the page's one ⋯: no row of words, no marks' own group, no list of its own */
    for (const gone of [".jar-principle-tools", ".jar-principle-evidence", ".jar-principles-list"]) expect(home + css("claims.css") + css("chrome.css"), `${gone} came back`).not.toContain(gone);
  });
});
