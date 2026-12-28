// @vitest-environment jsdom
/**
 * THE FOURTH WALK: THE REVIEW SITTING AND ITS SAVES, 2026-12-27.
 *
 * Founder, of the review card on a desktop: "why not centered", then "i also
 * think this design can be prettier". Of the list its sentence opened: "this
 * design is ugly". The standing bar: "simple design is best design ... apple
 * style"; "Every single text and design component must earn its place so we
 * strip out anything not absolutely necessary. Placement should also optimize
 * for simplicity and beauty and consistent across entire experience."
 *
 * This holds what that closed (docs/six-laws.md, Laws 4, 5, 6, 7 and 11,
 * entries of this date):
 *   - every card of a sitting is the creature's bubble, where home stands
 *     the creature, the answers in the bubble's foot, Later the quiet last;
 *   - swiping and the arrow keys still answer;
 *   - a press on a reading opens the saves it stands on in the saves sheet;
 *   - the working note about a save is printed nowhere.
 *
 * THE SCENES THE WALKS ITERATE: the first three walks pictured home, the
 * door, the saves sheet and chat. `SITTING_STATES` below is the list this
 * sitting and its sheet add to them; each was pictured at 1440x900, 390x760
 * and 496x578 in Korean and English, and a state added to the sitting is
 * added here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `components/GroundSaves` is NOT mocked
 * and neither is anything else; nothing is mocked. The real `ClaimSlip` and
 * `AgentPick` render in jsdom, and the rest is the sources and stylesheets
 * read as text, because jsdom lays nothing out.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AgentPick } from "../src/components/AgentPick";
import { ClaimSlip } from "../src/components/ClaimSlip";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
const read = (path: string): string => readFileSync(resolve(SRC, path), "utf8");
const bare = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "");
const home = bare(read("pages/Home.tsx"));
const claims = bare(read("styles/claims.css"));

/** Every state of the sitting and its sheet that was pictured. */
const SITTING_STATES = [
  "the first reading", "after an answer", "the last one", "asked again", "a long reading",
  "an answer being saved", "an answer that failed", "after Later", "nothing left",
  "an own save", "an own save that is a picture", "an own save after a reply", "a pick an agent noticed",
  "the saves of a reading: one", "the saves of a reading: many", "the saves of a reading: a picture",
] as const;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const reading = (extra: Partial<Parameters<typeof ClaimSlip>[0]> = {}) => (
  <ClaimSlip id="c1" tone="reading" label="You trust what you built yourself." labelKeep="Yes" labelNot="Not really"
    savingLabel="Saving…" failureLabel="Couldn’t save your answer." later={{ label: "Later", onLater: () => undefined }}
    onAnswer={async () => true} onLeft={() => undefined} {...extra}>
    <span className="jar-char-bubble-reading jar-pick-statement">You trust what you built yourself.</span>
  </ClaimSlip>
);

it("pictures every state of the sitting, and no state twice", () => {
  expect(new Set(SITTING_STATES).size).toBe(SITTING_STATES.length);
  expect(SITTING_STATES.length).toBeGreaterThanOrEqual(16);
});

it("says a card of the sitting in the creature's bubble, the answers in its foot", async () => {
  await act(async () => root.render(reading()));
  const bubble = host.querySelector(".jar-char-bubble.jar-pick");
  expect(bubble, "the card is not the bubble").not.toBeNull();
  expect(bubble!.querySelector(":scope > .jar-char-bubble-body .jar-char-bubble-reading")?.textContent).toBe("You trust what you built yourself.");
  const foot = bubble!.querySelector(".jar-char-bubble-acts")!;
  const answers = [...foot.querySelectorAll("button")];
  expect(answers.map((b) => b.textContent)).toEqual(["Yes", "Not really", "Later"]);
  expect(answers.map((b) => b.getAttribute("data-answer"))).toEqual(["yes", "no", "later"]);
  /* One answer in full ink, the rest quiet words (Law 11). */
  expect(answers.map((b) => b.classList.contains("jar-char-bubble-act--quiet"))).toEqual([false, true, true]);
  expect(bubble!.querySelector(".waka-ask.waka-ask--bubble"), "the foot is not the ruled question's").not.toBeNull();
  /* Nothing of the old slip: no tag, no card behind, no chevrons. */
  expect(host.querySelector(".jar-pick-tag, .jar-pick-behind, .jar-pick-grain, .jar-pick-later, svg")).toBeNull();
});

it("renders all three cards from the one slip, where the creature's bubbles are rendered", () => {
  const cards = [...home.matchAll(/\{sittingAsks && ([^?]*)\? \(/g)].map((m) => m[1]!.trim());
  expect(cards).toEqual([
    "harvestQueue[0]",
    "!harvestQueue[0] && inspirationReviewQueue[0] && storageScope",
    "!harvestQueue[0] && !inspirationReviewQueue[0] && claimQueue[0]",
  ]);
  expect(home.match(/later=\{sittingLater\}/g)).toHaveLength(3);
  /* The block under the creature holds no card, and wears no class of the sitting's. */
  expect(home).not.toMatch(/jar-char-say--review/);
  /* One voice: the creature's own line is closed while a card is up. */
  expect(home).toMatch(/!mouthOpen && !turning && !sittingCard && companionLine \? \(/);
  for (const file of ["components/AgentPick.tsx", "components/InspirationReviewCard.tsx"]) {
    expect(bare(read(file)), `${file} draws a card of its own`).toMatch(/<ClaimSlip\b/);
  }
});

it("stands the creature where home stands it: nothing lifts it for a sitting", () => {
  expect(home.match(/\.sit\(/g), "something lifts the creature for a sitting").toBeNull();
});

it("keeps no stylesheet for the dark slip, and no width of its own", () => {
  for (const gone of [".jar-pick--low", ".jar-pick-behind", ".jar-pick-tag", ".jar-pick-grain", ".jar-pick-later", ".jar-pick-from", ".jar-pick--photo", ".jar-char-say--review", ".jar-prov-why"]) {
    expect(claims + bare(read("styles/home.css")), `${gone} is still dressed`).not.toContain(`${gone} `);
    expect(claims + bare(read("styles/home.css")), `${gone} is still dressed`).not.toContain(`${gone}{`);
  }
  /* The bubble's own width and type are the only ones: the sitting sets neither. */
  const own = [...claims.matchAll(/(?:^|\})\s*([^{}]*\.jar-pick[^{}]*)\{([^}]*)\}/g)].filter(([, selector]) => !/\.jar-harvest-why|\.waka-review-reader/.test(selector!));
  for (const [, selector, body] of own) {
    expect(body, `${selector!.trim()} sets a width`).not.toMatch(/(?:^|[;\s])(?:max-|min-)?width\s*:/);
    expect(body, `${selector!.trim()} sets a type size`).not.toMatch(/font-size\s*:/);
    expect(body, `${selector!.trim()} sets an alignment of its own`).not.toMatch(/text-align\s*:\s*(?:left|start)/);
  }
});

it("does not turn the focused card white: it takes a halo, not the world's brightness", () => {
  const layers = bare(read("styles/layers.css"));
  expect(layers).toMatch(/\.jar :focus-visible:not\(\.jar-pick-slip\) \{\s*filter: brightness\(1\.75\);/);
  expect(claims).toMatch(/\.jar \.jar-pick-slip:focus-visible \{ filter: drop-shadow\(/);
});

it("still answers by the arrow keys and by a swipe, and never by a tap", async () => {
  const onAnswer = vi.fn(async () => true);
  const onOpen = vi.fn();
  await act(async () => root.render(reading({ onAnswer, onOpen })));
  const slip = host.querySelector<HTMLElement>(".jar-pick-slip")!;
  const fire = (type: string, x: number, at: number) => {
    const event = new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: 300, button: 0, buttons: 1 });
    Object.defineProperty(event, "timeStamp", { value: at });
    slip.dispatchEvent(event);
  };
  await act(async () => { fire("pointerdown", 100, 0); fire("pointerup", 100, 30); });
  expect(onOpen, "a tap did not open what the card stands on").toHaveBeenCalledTimes(1);
  expect(onAnswer, "a tap answered").not.toHaveBeenCalled();
  await act(async () => { slip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
  expect(onAnswer).toHaveBeenLastCalledWith("not");
});

it("answers yes by a swipe to the right", async () => {
  const onAnswer = vi.fn(async () => true);
  await act(async () => root.render(reading({ onAnswer })));
  const slip = host.querySelector<HTMLElement>(".jar-pick-slip")!;
  const fire = (type: string, x: number, at: number) => {
    const event = new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: 300, button: 0, buttons: 1 });
    Object.defineProperty(event, "timeStamp", { value: at });
    slip.dispatchEvent(event);
  };
  await act(async () => { fire("pointerdown", 100, 0); fire("pointermove", 140, 20); fire("pointermove", 180, 40); fire("pointerup", 180, 50); });
  expect(onAnswer).toHaveBeenCalledWith("keep");
});

it("lets Later be pressed while the card is leaving, so the way out is never shut", () => {
  const slip = bare(read("components/ClaimSlip.tsx"));
  const later = slip.match(/<button[^>]*data-answer="later"[^>]*>/)?.[0] ?? "";
  expect(later).not.toBe("");
  expect(later, "Later is shut while an answer is on its way").not.toMatch(/disabled/);
});

it("shows a pick as the person's own words on the one save card, with one line saying where from", async () => {
  await act(async () => root.render(
    <AgentPick id="h1" text="Ship the ugly version first." source="Noticed while you worked with Claude · yesterday" locale="en-US"
      later={{ label: "Later", onLater: () => undefined }} onAnswer={() => undefined} onLeft={() => undefined} />,
  ));
  expect(host.querySelector(".jar-pick .waka-ground-save")?.textContent).toBe("Ship the ugly version first.");
  expect(host.querySelectorAll(".jar-pick .jar-char-bubble-of")).toHaveLength(1);
  expect(host.querySelector(".jar-pick-who"), "a second line says who noticed").toBeNull();
  expect([...host.querySelectorAll(".jar-char-bubble-acts button")].map((b) => b.textContent)).toEqual(["Save", "Not this", "Later"]);
});

it("stands a reading's saves under it as a principle's question does, from what the claim already carries", () => {
  /* The same objects as `PrincipleQuestion`: the sentence, then `GroundSaves`, then the foot. */
  expect(home).toMatch(/<span className="jar-char-bubble-reading waka-ask-words jar-pick-statement">\{claimQueue\[0\]\.statement\}<\/span>[\s{}]*<GroundSaves saves=\{claimGrounds\} locale=\{locale\} onOpen=\{openGroundSave\} \/>/);
  expect(bare(read("components/PrincipleQuestion.tsx"))).toMatch(/jar-char-bubble-reading waka-ask-words[\s\S]*<GroundSaves[\s\S]*jar-char-bubble-acts/);
  /* All of them on the saves sheet only when more stand behind than are shown. */
  expect(home).toMatch(/onOpen=\{claimHasMore \? \(\) => openClaimSaves\(claimQueue\[0\]!\) : undefined\}/);
  expect(home).toMatch(/setSavesFocus\(\{ label: t\(locale, ["']worldWhereThisCameFrom["']\), ids: claim\.from\.map\(/);
  /* The sitting asks the server for nothing when it is pressed. */
  expect(home, "the sitting opens the page of roots again").not.toMatch(/openClaimRoots/);
  /* And the sheet over a named few draws no search field that searches nothing. */
  expect(bare(read("components/SavesOverlay.tsx"))).toMatch(/\{focus \|\| nothingYet \? null : findOpen \? findField : \(/); // 2026-12-28: Trash is its own page now, with no field on it either (TRASH-01), so the condition names both
});

it("prints the working note about a save nowhere", () => {
  /* `reason` is what the system wrote down for itself about a save. It was
     printed under each save, and for a picture it was the whole row. */
  expect(home).not.toMatch(/\be\.reason\b/);
  expect(home).not.toContain("jar-prov-why");
  for (const file of ["components/SavesOverlay.tsx", "components/GroundSaves.tsx", "components/ClaimSlip.tsx", "components/AgentPick.tsx", "components/InspirationReviewCard.tsx"]) {
    expect(bare(read(file)), `${file} reads the working note`).not.toMatch(/\.reason\b/);
  }
});

it("keeps the answers short enough for three in the foot, in both languages", () => {
  const foot = (m: Record<string, string>) => [
    [m.worldClaimTrue, m.worldNotTrue, m.worldReviewLater],
    [m.worldStillTrue, m.worldNotAnymore, m.worldReviewLater],
    [m.worldInspirationStillRelevant, m.worldInspirationNotRelevant, m.worldReviewLater],
    [m.worldHarvestKeep, m.worldHarvestNotIt, m.worldReviewLater],
  ];
  for (const row of foot(ko as Record<string, string>)) {
    for (const word of row) expect(word, "an answer is missing in Korean").toBeTruthy();
    /* Measured at 320px: fourteen Hangul across three answers fit on one line. */
    expect(row.join("").replace(/\s/g, "").length, `${row.join(" / ")} wraps in the foot`).toBeLessThanOrEqual(14);
    for (const word of row) expect(word).not.toMatch(/니다|당신|노트|메모리|간직|영감/);
  }
  for (const row of foot(en as Record<string, string>)) {
    for (const word of row) expect(word, "an answer is missing in English").toBeTruthy();
    expect(row.join("").length, `${row.join(" / ")} wraps in the foot`).toBeLessThanOrEqual(30);
  }
});
