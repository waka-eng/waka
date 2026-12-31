// @vitest-environment jsdom
/**
 * THE PRINCIPLES PAGE BEFORE THERE ARE ANY, AND THE MOMENT THE FIRST ARRIVES.
 *
 * Founder, 2026-10-15: "in the beginning they wouldn't form because it takes
 * time, but even the waiting time I wanted to have a very thrilling and super
 * exciting waiting time."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` supplies `fetchSignals`,
 * `disputePrinciple` (the No to "Is this you?"),
 * `listClaims` and `fetchPrinciples`, the three reads the page is built from,
 * so what it says can be checked against what the server holds. Storage,
 * copy and the components are real.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { t } from "../src/lib/locales";
import { PrinciplesGround } from "../src/components/PrinciplesGround";
import { PrinciplesOverlay } from "../src/components/PrinciplesOverlay";
import { createFeedback, disputePrinciple, fetchPrincipleStatus, fetchPrinciples, fetchSignals, listClaims, type ApiPrinciple, type ApiSignal } from "../src/lib/api";
import { CREATURE_PRESENT } from "../src/character/sizes";

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  fetchSignals: vi.fn(),
  fetchPrincipleStatus: vi.fn(),
  listClaims: vi.fn(),
  fetchPrinciples: vi.fn(),
  createFeedback: vi.fn(),
  disputePrinciple: vi.fn(),
}));

const PROFILE = "33333333-3333-4333-8333-333333333333";
const signal = (id: string, statement: string, evidenceCount = 3): ApiSignal => ({
  id, statement, status: "active", confidence: 40, evidenceCount, lastEvidenceAt: null, locked: false,
  unsupported: false, dismissed: false, contested: false, yielded: false, sharedGroupIds: [], createdAt: "2026-10-01T00:00:00Z",
});
const PRINCIPLE: ApiPrinciple = { id: "44444444-4444-4444-8444-444444444444", statement: "Choose what you can undo.", type: "maxim", state: "held",
  origin: "minted", rank: 1, locked: false, heldSince: null, conflictsWithId: null, createdAt: "2026-10-01T00:00:00Z", citedSignals: [] } as ApiPrinciple;

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.mocked(fetchPrincipleStatus).mockResolvedValue({ phase: "waiting", eligible: false, signalCount: 0, topOfMindCount: 0 });
  vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const ground = (onNewSave?: () => void) => act(async () => root.render(<PrinciplesGround locale="en-US" profileId={PROFILE} onNewSave={onNewSave} />));
const remount = async (onNewSave?: () => void) => {
  await act(async () => root.unmount());
  root = createRoot(host);
  await ground(onNewSave);
};
const seats = () => [...host.querySelectorAll(".waka-ground-seat")];
const line = () => host.querySelector(".waka-ground-bubble .jar-char-bubble-reading")?.textContent ?? "";

it("says nothing but the creature's line before any pattern exists", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([]);
  await ground();
  expect(seats()).toHaveLength(0);
  /* No example principle, and no card explaining principles (founder,
     2026-11-12: "strip all unnecessary descriptive text across the
     experience"). */
  expect(host.querySelector(".waka-ground-example"), "an example principle came back").toBeNull();
  expect(host.querySelector(".waka-ground-card"), "the explaining card came back").toBeNull();
  expect(host.querySelector(".waka-ground-definition, .waka-ground-how, .waka-ground-foot")).toBeNull();
  expect(host.querySelectorAll(".waka-ground-seat--held")).toHaveLength(0);
  expect(line()).toContain("Your first principle forms from what keeps coming back in your inspirations.");
});

it("puts each holding pattern's own words in a seat and says what is left, in words", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "You keep reversible doors open.", 5), signal("b", "You choose small first moves.", 3)]);
  await ground();
  const held = [...host.querySelectorAll(".waka-ground-seat--held")].map((node) => node.textContent);
  /* Longest-held first: it is the likeliest ground for the first principle. */
  expect(held).toEqual(["You keep reversible doors open.", "You choose small first moves."]);
  expect(line()).toBe("I’ve found patterns that could shape your first principle. It forms as they keep coming back.");
  expect(line(), "states render, numerals never").not.toMatch(/\d/);
});

it("warms the card and quickens the creature when every seat is held, and never promises a date", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A."), signal("b", "B."), signal("c", "C."), signal("d", "D.")]);
  await ground();
  expect(host.querySelector(".waka-ground-card--full")).not.toBeNull();
  expect(host.querySelector(".waka-ground-hero--ready"), "the creature's anticipation is the full state").not.toBeNull();
  expect(host.querySelectorAll(".waka-ground-seat--held")).toHaveLength(3);
  expect(line()).toContain("These patterns could help shape your first principle");
  expect(line()).not.toMatch(/tonight|everything is in place/i);
});

it("leaves out patterns the person set aside or that lost their saves", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([{ ...signal("a", "Set aside."), dismissed: true }, { ...signal("b", "Unsupported."), unsupported: true }, signal("c", "Still here.")]);
  await ground();
  expect([...host.querySelectorAll(".waka-ground-seat--held")].map((node) => node.textContent)).toEqual(["Still here."]);
});

/* NO CHAT WITHOUT A THOUGHT (Law 12, 2026-12-28), replacing "make this also
   have the chat about it thing" (2026-10-15): the line here says only that
   WAKA is still looking, so the one act is the step that helps, the next
   save, with the seats full and when no principle is clear alike. */
it.each([
  ["with every seat full", null],
  ["when no principle is clear yet", { phase: "ready", eligible: true, supportPending: false, supportActive: false, signalCount: 3, topOfMindCount: 1 }],
])("offers the next save, never a chat with no thought in it, %s", async (_, status) => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A."), signal("b", "B."), signal("c", "C.")]);
  const add = vi.fn();
  await act(async () => root.render(<PrinciplesGround locale="en-US" profileId={PROFILE} onNewSave={add} principleStatus={status as never} />));
  const acts = [...host.querySelectorAll<HTMLButtonElement>(".waka-under-flow .jar-char-bubble-act")];
  expect(acts.map((act) => act.textContent)).toEqual([t("en-US", "worldBubbleActAdd")]);
  expect(host.textContent).not.toContain(t("en-US", "worldTestPrinciple"));
  await act(async () => acts[0]!.click());
  expect(add).toHaveBeenCalledTimes(1);
});

/* A line about when the notes are read next has nothing in it to talk about
   (design audit, 2026-12-25; Law 1). */
it("offers nothing over a line about when the next review runs", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A."), signal("b", "B."), signal("c", "C.")]);
  await act(async () => root.render(<PrinciplesGround locale="en-US" profileId={PROFILE} onNewSave={() => {}}
    principleStatus={{ phase: "pending", eligible: true, supportPending: false, supportActive: false, signalCount: 3, topOfMindCount: 1 } as never} />));
  expect(line()).toBe("Waiting for the next automatic review.");
  expect(host.querySelector(".waka-ground-bubble button, .waka-under-flow button")).toBeNull();
});

it("lights only the seat that filled since the last visit, and nothing on a first visit", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A.")]);
  await ground();
  expect(host.querySelectorAll(".waka-ground-seat--new"), "a first visit has nothing new in it").toHaveLength(0);

  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A.", 5), signal("b", "B.")]);
  await remount();
  const fresh = [...host.querySelectorAll(".waka-ground-seat--new")].map((node) => node.textContent);
  expect(fresh).toEqual(["B."]);
});

/* A FAILED READ USED TO SAY "No principles yet." — true of an account with
   forty steady signals too, which is why it was a lie over a dead connection.
   It says it failed now, and the Try again under it reads the ground again. */
it("says the ground could not be read, and reads it again on Try again", async () => {
  vi.mocked(fetchSignals).mockRejectedValue(new Error("down"));
  await ground();
  expect(host.textContent).toContain("Couldn’t load your patterns.");
  expect(host.textContent).not.toContain("No principles yet.");
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A.")]);
  /* 2026-12-26, the second whole-flow walk: trouble is one line where the
     content would have begun, its retry a word inside that line (six-laws,
     Law 5). It was a boxed button under a centred sentence here. */
  const retry = host.querySelector<HTMLButtonElement>('.waka-over-status[role="alert"] > button')!;
  expect(retry.textContent).toBe("Try again");
  await act(async () => retry.click());
  await act(async () => undefined);
  expect(host.querySelector(".waka-ground-words")?.textContent).toBe("A.");
});

it.each([
  ["pending", false, true, "Waiting for the next automatic review."],
  ["processing", false, true, "Reviewing inspirations for a Principle…"],
  ["pending", true, false, "Waiting to check the supporting inspirations."],
  ["processing", true, false, "Checking the supporting inspirations…"],
  ["processing", undefined, true, "Awaiting the review result."],
] as const)("shows %s review status from the overlay (active support: %s)", async (phase, supportActive, eligible, message) => {
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  vi.mocked(fetchSignals).mockResolvedValue([]);
  const status = { phase, eligible, supportActive, supportPending: supportActive, signalCount: 2, topOfMindCount: 0 };
  vi.mocked(fetchPrincipleStatus).mockResolvedValue(status);
  await act(async () => root.render(<PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}} onNewSave={() => {}} />));
  expect(line()).toBe(message);
  expect(host.querySelector(".waka-ground-bubble button, .waka-under-flow button")).toBeNull();
});

it("meets the first principle once, and only for someone who waited for it", async () => {
  const overlay = () => act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await overlay();
  expect(host.querySelector(".waka-ground")).not.toBeNull();

  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  await act(async () => root.unmount());
  root = createRoot(host);
  await overlay();
  expect(host.querySelector(".waka-held-first")?.textContent).toBe("Here it is. Your first principle.");
  expect(host.querySelector(".waka-held-one--arriving")).not.toBeNull();

  await act(async () => root.unmount());
  root = createRoot(host);
  await overlay();
  expect(host.querySelector(".waka-held-first"), "the greeting is once").toBeNull();
});

/* ONE FORM (founder, 2026-12-27, of the first principle's own screen: "이것도
   진짜 못생김.."). REPLACES "reveals the first principle from its saves, and
   That's me affirms it" (insight goal, phase 5): that screen was a veil over
   this page, so the statement was read twice and the creature stood under
   the words. A held first principle is said once by the creature and stands
   once, in its card; nothing is drawn over the page and nothing asks about a
   sentence already held. */
it("says the first principle once and shows it once, with nothing drawn over the page", async () => {
  const overlay = () => act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await overlay();
  vi.mocked(fetchPrinciples).mockResolvedValue([{ ...PRINCIPLE, citedSignals: [{ id: "s", statement: "x",
    examples: [{ text: "Walked home the long way", createdAt: "" }, { text: "I want to quit my job", createdAt: "" }] }] }]);
  await act(async () => root.unmount());
  root = createRoot(host);
  await overlay();
  expect(host.querySelector(".waka-reveal, [role=dialog][aria-modal=true]"), "a screen was drawn over the page").toBeNull();
  expect(host.querySelector(".waka-held-first")?.textContent).toBe("Here it is. Your first principle.");
  expect(host.textContent!.split(PRINCIPLE.statement), "the statement was printed more than once").toHaveLength(2);
  expect(host.querySelector("[data-principle-question]"), "a held sentence was asked about").toBeNull();
  expect(host.querySelectorAll("[data-answer]")).toHaveLength(0);
  expect(vi.mocked(createFeedback)).not.toHaveBeenCalled();
});

/* A FIRST ONE STILL ASKED IS NOT ANNOUNCED AS FACT (founder, 2026-12-26,
   "Is this you?"): the creature asks, in the component home asks with, with
   all three answers, and the page does not say "Here it is. Your first
   principle." over a sentence the person has not accepted. No sends the
   dispute that removes it and remembers it. (2026-12-27: it was the reveal
   that asked, with its own words for Yes.) */
it("asks about a first principle that is still a question, and No refuses it", async () => {
  const answered = vi.fn();
  const overlay = () => act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} onAnswered={answered} />,
  ));
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  vi.mocked(disputePrinciple).mockResolvedValue();
  await overlay();
  vi.mocked(fetchPrinciples).mockResolvedValue([{ ...PRINCIPLE, proposed: true, statementRevision: "1" }]);
  await act(async () => root.unmount());
  root = createRoot(host);
  await overlay();
  const asks = host.querySelector(".waka-held-hero .waka-held-asks [data-principle-question]")!;
  expect(asks.querySelector(".jar-char-bubble-of")?.textContent).toBe("Is this you?");
  expect([...host.querySelectorAll(".waka-under-flow button")].map(b => b.textContent)).toEqual(["Yes", "Not quite", "No"]);
  expect(host.textContent!.split(PRINCIPLE.statement), "the asked sentence was printed more than once").toHaveLength(2);
  expect(host.querySelector(".waka-held-first"), "an unanswered sentence was announced as a principle").toBeNull();
  expect(host.querySelectorAll(".waka-held .waka-held-card"), "an unanswered sentence stood in the held list").toHaveLength(0);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-under-flow [data-answer="no"]')!.click());
  expect(vi.mocked(disputePrinciple)).toHaveBeenCalledWith(PRINCIPLE.id, "1", PROFILE);
  expect(answered, "home was not told the question was answered").toHaveBeenCalled();
  expect(host.querySelector("[data-principle-question]"), "a refused sentence was still asked").toBeNull();
});

it("does not greet principles that were already there on the first visit", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  expect(host.querySelector(".waka-held-first")).toBeNull();
});

/* THE WALK HOME CANNOT STRAND THE PAGE (2026-10-15). Home keeps the page up
   until the walk says it is done; a page with no creature of its own to walk
   from — measured nothing, as jsdom measures everything — must say so at
   once rather than hold the world behind it forever. */
it("lets the page go at once when there is no creature to walk home from", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  const crossed = vi.fn();
  const page = (crossing: { going: "in" | "out"; home: { x: number; y: number; size: number } | null } | null) =>
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} crossing={crossing} onCrossed={crossed} />;
  await act(async () => root.render(page(null)));
  expect(host.querySelector(".waka-held-hero [data-crossing-target]"), "the list keeps its creature in view").not.toBeNull();
  await act(async () => root.render(page({ going: "out", home: { x: 640, y: 450, size: 100 } })));
  expect(crossed).toHaveBeenCalledTimes(1);
  expect(host.querySelector(".waka-crossing-being")).toBeNull();
});

/* WHAT IS PAST THE THREE IS A PRESS AWAY (founder, 2026-12-30; "fading never deletes"): nothing said there were more. */
it("one quiet word under three opens the rest, with no number, and there is none with three or fewer", async () => {
  const rows = ["One.", "Two.", "Three.", "Four.", "Five."].map((statement, index) => ({ ...PRINCIPLE, id: `44444444-4444-4444-8444-44444444444${index}`, statement, rank: index + 1 }));
  const show = async (count: number) => {
    vi.mocked(fetchPrinciples).mockResolvedValue(rows.slice(0, count));
    await act(async () => root.unmount()); root = createRoot(host);
    await act(async () => root.render(<PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} />));
  };
  const word = () => host.querySelector<HTMLButtonElement>(".waka-held-more"), words = () => [...host.querySelectorAll(".waka-held-words")].map(node => node.textContent);
  await show(3); expect(words()).toHaveLength(3); expect(word()).toBeNull();
  await show(5); expect(words()).toEqual(["One.", "Two.", "Three."]);
  expect(word()!.textContent, "states render, numerals never").toMatch(/^[^\d]+$/);
  await act(async () => word()!.click());
  expect(words()).toEqual(["One.", "Two.", "Three.", "Four.", "Five."]);
  expect(word()).toBeNull();
  expect(document.activeElement?.textContent, "the keyboard was left on nothing").toContain("Four.");
});

/* THE TOP THREE, AND THE CREATURE SAYS WHAT THEY ARE (founder, 2026-10-16):
   "have max 3 principles only. vertical list of three" and "remove your
   principles text at the top. ensure the character always mention sth
   principle". */
it("holds only the top three, and the creature, not a title, says these are your principles", async () => {
  const five = ["One.", "Two.", "Three.", "Four.", "Five."].map((statement, index) =>
    ({ ...PRINCIPLE, id: `44444444-4444-4444-8444-44444444444${index}`, statement, rank: index + 1 }));
  vi.mocked(fetchPrinciples).mockResolvedValue(five);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  expect([...host.querySelectorAll(".waka-held-words")].map((node) => node.textContent)).toEqual(["One.", "Two.", "Three."]);
  /* The creature stands over the list without explaining it (founder,
     2026-11-12: "strip all unnecessary descriptive text across the
     experience"). */
  expect(host.querySelector(".waka-held-hero .waka-held-says"), "the explaining bubble came back").toBeNull();
  expect(host.querySelector(".waka-held-hero [data-crossing-target]")).not.toBeNull();
  /* NO TITLE (founder: "remove your principles text at the top"). The way
     home is the one "<" on the bar line, as on every page (2026-12-26, the
     second whole-flow walk; REPLACES 2026-11-26, "remove < and bring back
     the star"). No header row comes back with it: only the foot. */
  expect(host.querySelector(".waka-over-title"), "the large title came back").toBeNull();
  expect(host.querySelector(".waka-over .waka-surface-head"), "a header row came back inside the page").toBeNull();
  expect(host.querySelector(".waka-over")?.getAttribute("aria-label")).toBe("Principles");
  expect(document.querySelector(".waka-principles-spark--home"), "the star came back as a second way home").toBeNull();
  expect(document.querySelector(".waka-page--timeless > .waka-surface-foot .waka-surface-back")?.textContent).toBe("Home");
  expect(host.querySelector(".waka-over-what"), "the one-visit line is gone").toBeNull();
});

/* AN AGENT'S PRINCIPLES ARE NOT YOURS (review, 2026-10-16): the same page
   reads an agent's wall, and the bubble must say whose they are. */
it("says these are your agent's principles on an agent's wall", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Bot" title="Your agent’s principles" whose="agent" onClose={() => {}} onOpen={() => {}} />,
  ));
  expect(host.querySelector(".waka-over")?.getAttribute("aria-label")).toBe("Your agent’s principles");
  expect(host.textContent).not.toContain("These are your principles");
});

it("on an agent's wall, the waiting ground and the first-principle greeting speak of the agent", async () => {
  const agentPage = () => act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Bot" title="Your agent’s principles" whose="agent" onClose={() => {}} onOpen={() => {}} />,
  ));
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await agentPage();
  expect(line()).toBe("Your agent’s first principle comes from patterns in what it saves.");
  expect(host.querySelector(".waka-ground-foot"), "the decorative foot came back").toBeNull();
  expect(host.querySelector(".waka-ground")?.getAttribute("aria-label")).toBe("What your agent’s first principle will grow from");

  vi.mocked(fetchPrinciples).mockResolvedValue([{ ...PRINCIPLE, citedSignals: [{ examples: [{}, {}] }] } as unknown as ApiPrinciple]);
  await act(async () => root.unmount());
  root = createRoot(host);
  await agentPage();
  expect(host.querySelector(".waka-held-first")?.textContent).toBe("Here it is. Your agent’s first principle.");
  expect(host.querySelector(".waka-held-proof")?.textContent).toContain("From what it saved");
  expect(host.textContent).not.toMatch(/your (first )?principle|you kept/i);
});

it("offers no act under the creature's line on an agent's ground", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([signal("a", "A.")]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Bot" title="Your agent’s principles" whose="agent" onClose={() => {}} onOpen={() => {}} onNewSave={() => {}} />,
  ));
  expect(host.querySelector(".waka-ground-bubble")).not.toBeNull();
  expect(host.querySelector(".waka-under-flow .jar-char-bubble-act"), "an agent's saves are not yours to add to").toBeNull();
});

it.each([0, 1, 2])("offers the existing inspiration draft when only %i patterns are available", async (count) => {
  vi.mocked(fetchSignals).mockResolvedValue(Array.from({ length: count }, (_, index) => signal(String(index), "A pattern.")));
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  const add = vi.fn();
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} name="Agi" title="Principles"
      onClose={() => {}} onOpen={() => {}} onNewSave={add} newSaveLabel="Continue draft" />,
  ));
  const actions = host.querySelectorAll<HTMLButtonElement>(".waka-under-flow .jar-char-bubble-act");
  expect(actions).toHaveLength(1);
  expect(actions[0]!.textContent).toBe("Continue draft");
  await act(async () => actions[0]!.click());
  expect(add).toHaveBeenCalledTimes(1);
});

it("explains an agent’s empty memory in Korean without offering to write into it", async () => {
  vi.mocked(fetchSignals).mockResolvedValue([]);
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  const add = vi.fn();
  await act(async () => root.render(
    <PrinciplesOverlay locale="ko-KR" profileId={PROFILE} name="Bot" title="에이전트의 원칙" whose="agent"
      onClose={() => {}} onOpen={() => {}} onNewSave={add} />,
  ));
  expect(line()).toBe("에이전트가 저장한 메모에서 반복되는 선택을 찾으면 첫 원칙이 생겨요.");
  expect(host.querySelector(".waka-ground-how"), "the explaining line came back").toBeNull();
  expect(host.querySelector(".waka-ground-example")).toBeNull();
  expect(host.querySelector(".waka-ground-bubble button, .waka-under-flow button")).toBeNull();
  expect(fetchSignals).toHaveBeenCalledWith({ profile: PROFILE, status: "active", limit: 20 });
  expect(add).not.toHaveBeenCalled();
});

/* Code review, 2026-11-08: the creature over the ground is named for itself,
   with lighting it up as the description, not the name. */
it('names the creature over the ground for the creature', async () => {
  vi.mocked(fetchSignals).mockResolvedValue([]);
  await ground();
  const being = document.querySelector<HTMLButtonElement>('.waka-ground-being button');
  expect(being?.getAttribute('aria-label')).toBe('WAKA');
  expect(document.getElementById(being!.getAttribute('aria-describedby')!)?.textContent).toBe('Light up WAKA');
});

/* THE WAY HOME IS THE ONE "<", IN THE ONE PLACE, ON ALL THREE STATES OF THIS
   PAGE (the second whole-flow walk, 2026-12-26: "Placement should also
   optimize for simplicity and beauty and consistent across entire
   experience"). REPLACES the star in the creature's row (2026-11-19, "there
   should be the same star on the left to go back"; 2026-11-26, "remove < and
   bring back the star"; its row placement of 2026-11-29). It stands beside
   the page's column, never inside it: the column fades and clips at its own
   edge, and a foot inside it was masked away (pictured). What the star's
   tests protected stays held: the cards' column keeps no lane for a mark. */
const wayHome = () => document.querySelector<HTMLElement>(".waka-page--timeless > .waka-surface-foot > .waka-bar-line > .waka-surface-back");
it("leaves by the one chevron on the bar line, and stands the creature at its present size", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([PRINCIPLE]);
  let closed = 0;
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => { closed += 1; }} onOpen={() => {}} />,
  ));
  expect(wayHome()?.textContent).toBe("Home");
  expect(wayHome()!.closest(".waka-over"), "the way home is inside the column that clips it").toBeNull();
  await act(async () => wayHome()!.click());
  expect(closed).toBe(1);
  const row = document.querySelector<HTMLElement>(".waka-held-hero");
  expect(row!.querySelector(".waka-ground-being")?.getAttribute("data-crossing-target")).toBe(String(CREATURE_PRESENT));
  expect(row!.style.getPropertyValue("--being")).toBe(`${CREATURE_PRESENT + 2}px`);
  const { readFileSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const claims = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  expect(claims, "the star's rule came back").not.toMatch(/\.waka-principles-spark--home/);
  expect(claims, "the cards' column keeps a lane for a mark again").not.toMatch(/\.waka-page\.waka-page--timeless \.waka-over\s*\{[^}]*padding-inline/);
});

it("keeps the way home on a page with no creature yet", async () => {
  vi.mocked(fetchPrinciples).mockRejectedValue(new Error("down"));
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  expect(wayHome()?.textContent).toBe("Home");
});

/* HOME'S STAR STANDS NEAR THE CREATURE (founder, 2026-11-30: "I like how the
   star is near the creature here, let's do the same for the main page"). It
   mirrored a star this page wore at its column's left edge until 2026-12-26;
   home's still stands on that line's mirror, from the same measure. */
it("stands home's star as far right of the creature as this one stands left", async () => {
  const { readFileSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const claims = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/styles/claims.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /* Every rule for a selector, and the custom properties its declarations read. */
  const reads = (selector: string, property: string): Set<string> => {
    const found = new Set<string>();
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const match of claims.matchAll(new RegExp(`(?:^|[{},])\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))) {
      for (const declaration of match[1]!.split(";")) {
        const [name, ...value] = declaration.split(":");
        if (name?.trim() !== property) continue;
        let text = value.join(":");
        /* A property the rule defines for itself counts as what it reads. */
        for (const local of match[1]!.matchAll(/(--[\w-]+)\s*:([^;]*)/g)) text = text.replaceAll(`var(${local[1]})`, local[2]!);
        for (const token of text.matchAll(/var\((--[\w-]+)/g)) found.add(token[1]!);
      }
    }
    return found;
  };
  /* ONE SOURCE: the page's gutter, the column's measure and its padding are
     tokens the page and the column read themselves, and the star reads the
     same three, so moving any of them moves the star with the column. */
  const page = reads(".waka-page", "padding-inline");
  const column = new Set([...reads(".waka-over", "width"), ...reads(".waka-over", "padding")]);
  const star = reads(".waka-principles-spark", "right");
  expect(page, "the page's gutter is not the shared token").toContain("--waka-gutter");
  expect(column, "the column's measure is not the shared token").toContain("--waka-measure");
  expect(column, "the column's padding is not the shared token").toContain("--waka-column-pad");
  for (const token of ["--waka-gutter", "--waka-measure", "--waka-column-pad"]) {
    expect(star, `home's star does not read ${token}, so it can drift from the column`).toContain(token);
  }
  expect(reads(".waka-principles-spark", "top"), "home's star left the creature's line").toContain("--jar-char-mid");
  /* Each side's gutter takes that side's inset, as the page's does. */
  const starRule = claims.match(/(?:^|[{},])\s*\.waka-principles-spark\s*\{([^}]*)\}/)?.[1] ?? "";
  for (const side of ["left", "right"]) expect(starRule, `home's star ignores the ${side} inset the page keeps`).toContain(`safe-area-inset-${side}`);
  /* No width of its own: the phone's values are the tokens', never a second
     rule for the star. */
  expect(claims, "home's star has its own breakpoint again").not.toMatch(/@media[^{]*\{\s*\.waka-principles-spark[^{]*\{[^}]*\bright\s*:/);
  /* BEFORE ANY PRINCIPLE (2026-11-30): the ground's row shrank to the
     creature's light square, wider than a phone's column, and the star at
     its left was cut in half. The row is the column's width. */
  expect(claims.match(/\.waka-ground-hero\s*\{([^}]*)\}/)?.[1] ?? "", "the empty page's row shrinks to the creature's light again").toMatch(/align-self:\s*stretch/);
  /* THE LIGHT NEVER WIDENS THE PAGE, AND IS NEVER CUT UNDER THE CREATURE
     (founder's iPhone, 2026-12-10: "principle page's character's bottom
     light is cut off"). A clip on either row clipped down too in WebKit, at
     the row's bottom, which sits inside the light; so no row clips, and
     Principles' column, whose edges are the screen's, hides the sideways
     spill. */
  for (const row of [".waka-ground-hero", ".waka-held-hero"]) {
    expect(claims.match(new RegExp(`\\${row}\\s*\\{([^}]*)\\}`))?.[1] ?? "", `${row} clips the creature's light again`).not.toMatch(/overflow(-x|-y)?:\s*(clip|hidden)/);
  }
  expect(claims, "Principles' column lets the light widen the page").toMatch(/(?:^|\})\s*(?:\/\*[\s\S]*?\*\/\s*)?\.waka-over\.waka-over--principles\s*\{\s*overflow-x:\s*hidden;\s*\}/);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}} />,
  ));
  expect(document.querySelector(".waka-over.waka-over--principles"), "Principles' column lost the class its fallback hangs on").not.toBeNull();
});

it("keeps the way home on the empty page too, in the same place", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([]);
  vi.mocked(fetchSignals).mockResolvedValue([]);
  await act(async () => root.render(
    <PrinciplesOverlay locale="en-US" profileId={PROFILE} title="Principles" onClose={() => {}} onOpen={() => {}} onNewSave={() => {}} />,
  ));
  expect(wayHome()?.textContent).toBe("Home");
  const row = document.querySelector<HTMLElement>(".waka-ground > .waka-ground-hero");
  expect(row, "the creature's row left the ground").not.toBeNull();
  expect(row!.querySelector(".waka-ground-being")?.getAttribute("data-crossing-target")).toBe(String(CREATURE_PRESENT));
});
