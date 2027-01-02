// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the three layers and
 * `lib/api` supplies the claim queue and the feedback write, because those two
 * are the seams the world reads itself through — the claim comes from
 * `listClaims` and the answer leaves through `createFeedback`, and both have
 * to be observable for a press to be checkable at all. `lib/api/conversations`
 * stays mocked so the suite can assert that no answer opens a conversation —
 * not by itself, and since the receipt went (2026-10-15) not by a second
 * press either. `lib/auth-context` supplies
 * the viewer. `helpers/render-home` and `helpers/canvas-stub` replace time,
 * frames, randomness and drawing, not Home's behavior.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 *
 * ── WHY THIS SUITE EXISTS ──────────────────────────────────────────────────
 *
 * The confirm loop is the thing the product is built to collect, and
 * `docs/six-laws.md` Law 8 says a control gets a test that presses it and
 * asserts the effect, never that it is on screen. Every case below moves or
 * presses a real control and asserts what reached the server, or that
 * nothing did.
 *
 * ── THE ROW BECAME A CARD, AND THE CASES FOLLOWED ─────────────────────────
 *
 * Founder, 2026-10-15: *"I want this to be feeling like a swipe experience
 * ... swipe the card towards the character up to say yes and swipe it down
 * to say no ... drag on laptop, swipe on mobile."*
 *
 * Three words (yes · partly · not true) became two directions — first up
 * and down, then sideways on a slip, with "Not really" and "Yes"
 * named on either side under it and "Chat about it" between them. What the earlier
 * cases guarded is kept where it still applies: the verdict reaches the
 * server IMMEDIATELY, and yes stays on this screen so the sitting can go on.
 * What changed, and is asserted below: a no no longer opens a conversation,
 * and since 2026-10-15 it leaves no receipt either (the "Noted. Say what’s
 * true instead" line and its door went: "remove this flow") — and `partly`
 * is not reachable from this slot at all.
 *
 * TOMBSTONES, kept so the next person knows they were considered. The
 * correction textarea (four cases) went on 2026-10-11 when the soft answers
 * started opening a chat; `gives partly the same door` went today when
 * partly left the slot. `correctionText` is still produced by nothing.
 */
import { actName, underWaka } from './helpers/under-waka';
import { act } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { installCanvasStub, setViewport } from "./helpers/canvas-stub";
import { apiMockFrom, dataMockFrom, diveIntoReview, mountWorld, VIEWER_ID, type MountedWorld } from "./helpers/render-home";
import { createFeedback, fetchPrinciples, listClaims, type ApiPrinciple } from "../src/lib/api";
import { loadSignal, loadTopOfMind } from "../src/lib/data";
import { createConversation } from "../src/lib/api/conversations";
import { SLIP_LEAVE_MS as LEAVE_MS } from "../src/components/ClaimSlip";

const FACTS = { inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] };
const CLAIM = {
  id: "claim-1",
  statement: "You keep saving products that make the first move for you.",
  status: "emerging" as const,
  confidence: 24,
  evidenceCount: 1,
  lastEvidenceAt: "2026-10-01T00:00:00.000Z",
  locked: false,
  unsupported: false,
  sharedGroupIds: [],
  createdAt: "2026-10-01T00:00:00.000Z",
  statementRevision: "7",
  from: [{ id: "kept-1", preview: "An original capture" }],
};
const SECOND = { ...CLAIM, id: "claim-2", statement: "You prefer reversible steps." };

/* `FACTS` IS INLINED INTO BOTH FACTORIES, not referenced. `vi.mock` is
   hoisted above every const in the file, so closing over a module-level
   fixture throws at import time. */
vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  ...apiMockFrom({ inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] }),
  listClaims: vi.fn(),
  createFeedback: vi.fn(),
  fetchPrinciples: vi.fn(async () => []),
  /* Home has a guess to say, so what it asks waits behind that. With none, it is asked first: `hunch-bubble`. */
  fetchHunch: vi.fn(async () => ({ id: "guess-1", body: "You leave the door open for whoever is late.", inspirationIds: [], status: "pending" })),
}));
vi.mock("../src/lib/api/conversations", async (original) => ({
  ...await original<typeof import("../src/lib/api/conversations")>(),
  createConversation: vi.fn(),
}));
vi.mock("../src/lib/auth-context", async (original) => ({
  ...await original<typeof import("../src/lib/auth-context")>(),
  useOptionalAuth: () => ({ status: "authenticated", account: { id: "a", email: "owner@example.test" },
    profile: { id: VIEWER_ID, name: "Owner", type: "human" }, profiles: [] }),
}));
vi.mock("../src/lib/data", async (original) => ({
  ...await original<typeof import("../src/lib/data")>(),
  ...dataMockFrom({ inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] }),
  loadTopOfMind: vi.fn(async () => null),
  /* THE CLAIM'S ROOTS, for the tap that dives deeper: a claim is a signal,
     and its evidence comes from `loadSignal`. */
  loadSignal: vi.fn(async (id: string) => ({
    id, statement: "", status: "emerging", confidence: 24, evidenceCount: 1, lastEvidenceMs: 0, createdMs: 0,
    locked: false, unsupported: false, sharedGroupIds: [], reviewEvidence: [],
    evidence: [{ signalId: id, inspirationId: "kept-1", preview: "An original capture", quote: null, quoteSource: null, reason: null, createdMs: 0 }],
  })),
}));

let world: MountedWorld;
beforeAll(() => {
  installCanvasStub(); setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
/* "Later" holds for the day on this device (`put-off`), so each test starts a day of its own. */
afterEach(() => { world?.unmount(); localStorage.clear(); vi.clearAllMocks(); vi.mocked(fetchPrinciples).mockResolvedValue([]); vi.mocked(loadTopOfMind).mockResolvedValue(null); vi.useRealTimers(); });

/** The answers, read by their words rather than by their order. */
function direction(label: string): HTMLButtonElement {
  const found = [...world.container.querySelectorAll<HTMLButtonElement>(".jar-pick-act")]
    .find((node) => node.textContent?.trim() === label);
  if (!found) {
    throw new Error(`no direction named ${label}. The card offers: ` +
      [...world.container.querySelectorAll(".jar-pick-act")].map((n) => n.textContent?.trim()).join(", "));
  }
  return found;
}
const card = () => world.container.querySelector<HTMLDivElement>(".jar-pick-slip");
/* The sentence the creature is saying in its bubble. */
const statement = () => world.container.querySelector(".jar-pick-slip .waka-ask-words")?.textContent ?? "";
/** THE RECEIPT IS GONE (2026-10-15): no line, no "Noted.", no door into a chat. */
function expectNoReceipt(after: string) {
  expect(world.container.querySelector(".jar-char-claim-receipt, .jar-char-claim-receipt-act"), `a receipt line came back after ${after}`).toBeNull();
  const text = world.container.textContent ?? "";
  expect(text, `"Noted." is on screen after ${after}`).not.toContain("Noted.");
  expect(text, `"Say what’s true" is on screen after ${after}`).not.toContain("Say what’s true");
}

async function withClaims(...claims: Array<typeof CLAIM>) {
  vi.mocked(listClaims).mockResolvedValue({ claims, more: false });
  world = await mountWorld(FACTS);
  /* The cards are behind the invitation since 2026-10-15; see `diveIntoReview`. */
  await diveIntoReview(world.container, world.step);
  expect(statement(), "the claim queue is not on screen, so nothing below presses anything").toContain(claims[0]!.statement);
}

/** Lets the card finish its trip so the queue advances. */
async function cardLeaves() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, LEAVE_MS + 30)); });
}

/** The one conversation a press opened, if it opened one. */
const openedChat = () => vi.mocked(createConversation).mock.calls[0];

it('keeps a failed verdict available to retry instead of silently completing the review',async()=>{
  vi.mocked(createFeedback).mockRejectedValueOnce(new Error('Synthetic save failure')).mockResolvedValueOnce({} as never);
  await withClaims(CLAIM);
  await act(async()=>direction('Yes').click());
  await cardLeaves();
  expect(statement()).toContain(CLAIM.statement);
  expect(world.container.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t save your answer');
  await act(async()=>direction('Yes').click());
  await cardLeaves();
  expect(createFeedback).toHaveBeenCalledTimes(2);
  expect(card()).toBeNull();
});

it('holds a slow verdict once and advances only when its save succeeds',async()=>{
  let resolve!:(value:Awaited<ReturnType<typeof createFeedback>>)=>void;
  vi.mocked(createFeedback).mockReturnValue(new Promise(done=>{resolve=done;}));
  await withClaims(CLAIM,SECOND);
  await act(async()=>direction('Yes').click());
  await cardLeaves();
  expect(statement()).toContain(CLAIM.statement);
  expect(world.container.querySelector('[role="status"]')?.textContent).toContain('Saving…');
  // The wait is drawn, not printed: three lights, the words for a screen reader (2026-12-22).
  expect(world.container.querySelectorAll('.jar-pick-wait .chat-thinking-dots i')).toHaveLength(3);
  expect(world.container.querySelector('.jar-pick-wait .sr-only')?.textContent).toBe('Saving…');
  expect(world.container.querySelector('.jar-pick[data-saving]')).not.toBeNull();
  /* 2026-12-27: while the answer is being saved the foot holds the three
     lights and NO answers, so there is nothing to press twice (it used to
     keep both answers, disabled, under the dots). */
  expect(world.container.querySelectorAll('.jar-pick-act')).toHaveLength(0);
  await act(async()=>resolve({} as never));
  expect(statement()).toContain(SECOND.statement);
  expect(createFeedback).toHaveBeenCalledTimes(1);
});

it('reloads changed wording before retrying and never transfers the rejected verdict to its new revision',async()=>{
  vi.mocked(createFeedback).mockRejectedValueOnce(Object.assign(new Error('Changed wording'),{code:'feedback_target_changed'})).mockResolvedValueOnce({} as never);
  await withClaims(CLAIM);
  const current={...CLAIM,statement:'A revised reading to consider.',statementRevision:'8'};
  vi.mocked(listClaims).mockResolvedValue({claims:[current],more:false});
  await act(async()=>direction('Yes').click());await cardLeaves();
  expect(statement()).toContain(current.statement);
  expect(createFeedback).toHaveBeenCalledTimes(1);
  await act(async()=>direction('Not really').click());await cardLeaves();
  expect(vi.mocked(createFeedback).mock.calls.map(([input])=>({value:input.value,revision:input.targetRevision})))
    .toEqual([{value:'true',revision:'7'},{value:'not_true',revision:'8'}]);
  expect(card()).toBeNull();
});

/** A sideways pointer drag on the slip, in pixels; positive is right (keep).
    jsdom gives the slip no height, so a flick is used — the same release a
    thumb makes. */
async function drag(node: HTMLElement, dx: number) {
  const fire = (type: string, x: number, timeStamp: number) => {
    const event = new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: 300, button: 0, buttons: 1 });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    node.dispatchEvent(event);
  };
  await act(async () => {
    fire("pointerdown", 300, 0);
    fire("pointermove", 300 + dx / 2, 20);
    fire("pointermove", 300 + dx, 40);
    fire("pointerup", 300 + dx, 50);
  });
}

it("files true at once when the slip goes right, and the next claim comes up", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM, SECOND);

  await drag(card()!, 80);

  /* IMMEDIATELY. A judgement about yourself does not wait on the card
     finishing its trip any more than on a round trip. */
  expect(createFeedback).toHaveBeenCalledTimes(1);
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({
    targetType: "signal", targetId: "claim-1", value: "true", targetRevision: "7",
  });
  expect(openedChat(), "yes should not take anybody anywhere").toBeUndefined();
  await cardLeaves();
  expect(statement(), "the next claim did not come up").toContain(SECOND.statement);
});

it("files not true when the slip goes left, opens nothing, and leaves no receipt", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  vi.mocked(createConversation).mockResolvedValue({} as Awaited<ReturnType<typeof createConversation>>);
  await withClaims(CLAIM, SECOND);

  await drag(card()!, -80);

  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({ targetId: "claim-1", value: "not_true", targetRevision: "7" });
  /* NOTHING CARRIES A CORRECTION. The field is gone; a `correctionText` here
     would mean some other path had started producing one silently. */
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).not.toHaveProperty("correctionText");
  /* A NO COSTS WHAT A YES COSTS. Nothing opens on its own. */
  expect(openedChat(), "a down-swipe opened a conversation on its own").toBeUndefined();
  /* AND NOTHING IS OFFERED AFTER IT. Founder, 2026-10-15: "note * say whats
     true instead -> remove this flow." The verdict is filed; the next card
     comes up. */
  expectNoReceipt("a left swipe");
  await cardLeaves();
  expectNoReceipt("a left swipe, once the card has gone");
  expect(statement(), "the next claim did not come up").toContain(SECOND.statement);
  expect(openedChat(), "something opened a conversation after the no").toBeUndefined();
});

it("files not true on Not true, opens nothing, and leaves no receipt", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  vi.mocked(createConversation).mockResolvedValue({} as Awaited<ReturnType<typeof createConversation>>);
  await withClaims(CLAIM, SECOND);

  await act(async () => direction("Not really").click());

  expect(createFeedback).toHaveBeenCalledTimes(1);
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({ targetId: "claim-1", value: "not_true", targetRevision: "7" });
  expect(openedChat(), "Not true opened a conversation").toBeUndefined();
  expectNoReceipt("Not really");
  await cardLeaves();
  expectNoReceipt("Not true, once the card has gone");
  expect(statement(), "the next claim did not come up").toContain(SECOND.statement);
});

it("settles back and files nothing when the drag stops short", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM, SECOND);

  await drag(card()!, 10);

  expect(createFeedback).not.toHaveBeenCalled();
  expect(statement()).toContain(CLAIM.statement);
  expect(card()?.className).not.toContain("leaving");
});

it("answers the same way from the two named directions, for anyone who does not drag", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM, SECOND);

  await act(async () => direction("Yes").click());
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({ targetId: "claim-1", value: "true" });
  await cardLeaves();
  expect(statement()).toContain(SECOND.statement);

  await act(async () => direction("Not really").click());
  expect(vi.mocked(createFeedback).mock.calls[1]?.[0]).toMatchObject({ targetId: "claim-2", value: "not_true" });
});

it("answers from the keyboard with the card focused", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM, SECOND);

  const node = card()!;
  await act(async () => {
    node.focus();
    node.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  });
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({ targetId: "claim-1", value: "true" });
});

it("does not offer partly from this slot at all", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM);
  const words = [...world.container.querySelectorAll(".jar-pick-act")].map((n) => n.textContent?.trim());
  /* The answers and nothing else: "partly" is nowhere in the row, and
     neither is a chat (founder, 2026-10-15: "remove chat about it under the
     claim"). 2026-12-27: they stand in the bubble's foot in the order every
     bubble uses, yes first, and "Later" is the quiet third (it replaces
     no-on-the-left, yes-on-the-right under the dark slip, 2026-10-15). */
  expect(words).toEqual(["Yes", "Not really", "Later"]);
});

/* Audit f2afcbe2 (mob): a swipe that began on the creature while reviewing
   walked the world to Principles, leaving "Exit review mode" and no card. */
it("does not walk to Principles when the creature is pulled while reviewing", async () => {
  await withClaims(CLAIM);
  /* While it asks, the creature takes no pull to Principles. Its press goes on
     to the next line, as on every dot (2026-12-28; it was the way out of a
     sitting, which only an old claims link opens now). */
  const creature = world.container.querySelector<HTMLElement>(".jar-char-press");
  await act(async () => {
    creature!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 100, clientY: 300, pointerId: 1 }));
    creature!.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: 260, clientY: 300, pointerId: 1 }));
    await world.step();
  });
  expect(world.container.querySelector(".waka-page--timeless"), "the pull walked to Principles mid-review").toBeNull();
  expect(statement()).toContain(CLAIM.statement);
});

/* Audit f2afcbe2: "Not really" presumed an earlier yes on a reading asked
   for the first time. "Still" and "anymore" belong to the re-ask alone. */
it("says Still true / Not anymore only when it is asking again", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims({ ...CLAIM, askedAgain: { lastAnsweredAt: "2026-07-01T12:00:00Z" } });
  const words = [...world.container.querySelectorAll(".jar-pick-act")].map((n) => n.textContent?.trim());
  expect(words).toEqual(["Yes", "Not really", "Later"]);
});

it("offers no chat on the card, by button or by key", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM);
  expect(underWaka(world.container).map((b) => actName(b)), "a chat door is back on the claim card").toEqual(["See where this came from", "Yes", "Not really", "Add a thought", "Later"]);
  const card = world.container.querySelector(".jar-pick") as HTMLElement;
  await act(async () => { card.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  expect(createFeedback, "ArrowDown answered the claim").not.toHaveBeenCalled();
  expect(world.container.querySelector(".jar-pick .waka-ask-words")?.textContent).toBe(CLAIM.statement);
});

it("says when the last yes was, when a reading is being asked again", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims({ ...CLAIM, askedAgain: { lastAnsweredAt: "2026-06-15T12:00:00.000Z" } } as typeof CLAIM);
  const line = world.container.querySelector(".jar-pick-source")?.textContent ?? "";
  expect(line).toContain("Confirmed in June"); expect(line).toContain("Still resonates?");
  expect(line, "states render, numerals never").not.toMatch(/\d/);
});

it("says nothing about an unanswered wording, and never implies an earlier yes", async () => {
  await withClaims(CLAIM);
  /* Founder, 2026-11-12: "strip all unnecessary descriptive text across the
     experience". */
  expect(world.container.textContent).not.toContain('You haven’t answered this yet.');
  expect(world.container.textContent).not.toMatch(/Confirmed in June/);
});

/* REPLACED 2026-12-27 (founder: "i also think this design can be prettier"):
   the bare edge of the next card behind the front one (2026-10-15). The
   sitting is one bubble; a bubble has nothing behind it. */
it("shows one bubble at a time, with no second card behind it", async () => {
  await withClaims(CLAIM, SECOND);
  expect(world.container.querySelectorAll(".jar-pick")).toHaveLength(1);
  expect(world.container.querySelector(".jar-pick-behind")).toBeNull();
});

/* REPLACED 2026-12-28 (founder: "too much going on"): the saves a reading
   stands on stood under it in the bubble, three at most, and a tap opened the
   rest on the saves sheet. The bubble has the sentence and its answers; what it
   stands on, all of it, is the page every line of WAKA's opens (`LinePage`),
   from what the claim already carries. */
const from = [1, 2, 3, 4, 5].map((n) => ({ id: `kept-${n}`, preview: `Save number ${["one", "two", "three", "four", "five"][n - 1]}` }));
const linePage = () => document.querySelector<HTMLElement>(".waka-over--line");
const turn = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });
it("keeps the saves a reading rests on out of the bubble; a press on it opens them on their page, and asks the server nothing", async () => {
  await withClaims({ ...CLAIM, from }, SECOND);
  const bubble = world.container.querySelector<HTMLElement>(".jar-pick")!;
  expect(bubble.querySelector("[data-ground-save], img, .waka-saved-photo"), "a save is in the bubble").toBeNull();
  for (const one of from) expect(bubble.textContent).not.toContain(one.preview);
  expect(underWaka(world.container).map(actName)).toEqual(["See where this came from", "Yes", "Not really", "Add a thought", "Later"]);
  for (const opens of [() => drag(card()!, 0), () => act(async () => bubble.querySelector<HTMLElement>("[data-opens]")!.click()), () => act(async () => world.container.querySelector<HTMLButtonElement>(".jar-char-bubble-door")!.click()),
    () => act(async () => { card()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); })]) {
    await opens(); await turn();
    expect([...linePage()!.querySelectorAll<HTMLElement>("[data-ground-save]")].map((node) => node.dataset.groundSave), "not all of them are on the page").toEqual(from.map((one) => one.id));
    expect(linePage()!.querySelector(".waka-line-said")?.textContent).toBe(CLAIM.statement);
    expect(linePage()!.querySelector(".waka-line-asks, .waka-line-more"), "the page asks as well").toBeNull();
    expect(createFeedback, "a press is not an answer").not.toHaveBeenCalled();
    expect(loadSignal, "the server was asked again for what the claim already carries").not.toHaveBeenCalled();
    /* "<" is back at the same question, still waiting, and it can be answered */
    await act(async () => linePage()!.querySelector<HTMLButtonElement>(".chat-back-now, .waka-surface-back")!.click()); await turn();
    expect(linePage()).toBeNull();
    expect(statement(), "the sitting ended while its page was read").toBe(CLAIM.statement);
  }
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await act(async () => direction("Yes").click()); await cardLeaves();
  expect(createFeedback).toHaveBeenCalledWith(expect.objectContaining({ targetId: CLAIM.id, value: "true" }));
  expect(statement()).toBe(SECOND.statement);
});

it("is not pressable when the claim stands on no save that can be shown", async () => {
  await withClaims({ ...CLAIM, from: [] }, SECOND);
  await drag(card()!, 0);
  expect(linePage()).toBeNull();
  expect(world.container.querySelector(".jar-pick [data-opens], .jar-char-bubble-door"), "a mark that opens nothing").toBeNull();
  expect(card()?.classList.contains("jar-pick-slip--opens")).toBe(false);
});

it("does not open the roots after a drag that settles back", async () => {
  await withClaims(CLAIM, SECOND);
  await drag(card()!, 10);
  expect(loadSignal).not.toHaveBeenCalled();
});

/**
 * ═══ REVIEW IS SOMETHING YOU STEP INTO (2026-10-15) ═════════════════════
 *
 * Founder: "the entry point into the card swipe left and right should be the
 * agent should say 'there are x things to review!' and the CTA becomes 'Dive
 * into review' or sth like this, which makes the card swipe be the main
 * action of the page." So the cards are not on home until that press, the
 * invitation counts honestly, Esc steps back out to it, and the sitting ends
 * on its own when there is nothing left to ask.
 *
 * WHETHER THE SITTING IS STILL ON is read through the one thing it changes
 * that is not a card: → on Now walks to Principles only when NOT reviewing
 * (Home.tsx, "PRINCIPLES IS REACHED BY GOING"), so the address after a → is
 * the observable form of the mode.
 */
let where: ReturnType<typeof useLocation>;
let go: ReturnType<typeof useNavigate>;
function Where() { where = useLocation(); go = useNavigate(); return null; }
const asked = () => world.container.querySelector(".jar-pick");
/** The principles line is offered only to a person who holds one (journeys audit, item 9). */
const HELD = { id: "44444444-4444-4444-8444-444444444444", statement: "Choose what you can undo.", type: "maxim", state: "held",
  origin: "minted", rank: 1, locked: false, heldSince: null, conflictsWithId: null, createdAt: "2026-10-01T00:00:00Z", citedSignals: [] } as ApiPrinciple;
const walkedToPrinciples = () => new URLSearchParams(where.search).get("open") === "principles";
async function mountQueue(...claims: Array<typeof CLAIM>) {
  vi.mocked(listClaims).mockResolvedValue({ claims, more: false });
  world = await mountWorld(FACTS, { routerTools: <Where /> });
}
async function press(target: EventTarget, key: string) {
  await act(async () => { target.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  await world.step(4);
}

/* 2026-12-28, REPLACES the invitation ("I have a question for you." / "Ask me"):
   the bubble says the thing itself. The press that comes to it shows the
   sentence, what is asked of it, and its answers, with home as it was. */
const bar = () => [...world.container.querySelectorAll<HTMLButtonElement>(".waka-dock .waka-dock-item, .waka-home-bar-row button")]
  .map((n) => n.getAttribute("aria-label") || n.textContent?.trim());
const BAR = ["Inspirations", "New inspiration", "Save a screenshot", "Save your voice", "Chat"];
it("says the sentence itself with its answers, at the first press and with nothing counted", async () => {
  await mountQueue(CLAIM, SECOND, { ...CLAIM, id: "claim-3", statement: "You finish what you start." });
  expect(asked(), "a claim is lying on home before anyone pressed").toBeNull();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
  expect(statement()).toContain(CLAIM.statement);
  expect(world.container.querySelector(".jar-pick .jar-char-bubble-of")?.textContent).toBe("From past inspirations · Still resonates?");
  expect(underWaka(world.container).map(n => actName(n))).toEqual(["See where this came from", "Yes", "Not really", "Add a thought", "Later"]);
  expect(world.container.textContent).not.toMatch(/I have a question|Ask me|3 /);
  expect(bar(), "the bar went with a dot").toEqual(BAR);
  expect(world.container.querySelectorAll('.jar-char-bubble')).toHaveLength(1);
});

it("a claims link still opens the sitting, and its first card has the keys", async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [CLAIM, SECOND], more: false });
  world = await mountWorld(FACTS, { routerTools: <Where />, initialEntries: ["/?open=claims"] });
  await world.step(6);
  expect(statement()).toContain(CLAIM.statement);
  expect(bar()).toEqual([]);
  /* THE SLIP, not the card's wrapper: `.jar-pick-slip` is the element with
     `tabIndex` and the key handler, so it is what "← and → answer at once"
     needs to be holding focus. */
  expect(document.activeElement, "the first card's slip does not have focus on the way in, so ← and → do not answer it")
    .toBe(world.container.querySelector(".jar-pick-slip"));
  await press(document.body, "Escape");
  expect(asked()).toBeNull(); expect(bar()).toEqual(BAR);
});

it("goes back to Top of Mind on Escape, and by Later, with nothing sent", async () => {
  await mountQueue(CLAIM, SECOND);
  for (const leave of [() => press(document.body, "Escape"), () => act(async () => world.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="later"]')!.click())]) {
    await diveIntoReview(world.container, world.step);
    expect(asked()).toBeTruthy();
    await leave(); await world.step(4);
    await vi.waitFor(() => expect(asked(), "it was still being asked").toBeNull());
    expect(world.container.querySelector(".waka-surface-back"), "the corner X came back").toBeNull();
    expect(bar()).toEqual(BAR);
  }
  expect(vi.mocked(createFeedback)).not.toHaveBeenCalled();
});

it("keeps → for the card while reviewing, and gives it back to Principles when the last card is answered", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([HELD]); // → walks only once a principle exists
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await mountQueue(CLAIM);
  await diveIntoReview(world.container, world.step);

  /* ON THE FOCUSED CARD, → IS THE CARD'S: it answers, and nobody walks. */
  const node = card()!;
  node.focus();
  await press(node, "ArrowRight");
  expect(vi.mocked(createFeedback).mock.calls[0]?.[0]).toMatchObject({ targetId: "claim-1", value: "true" });
  expect(walkedToPrinciples(), "→ on a claim card walked to Principles").toBe(false);

  /* AND THE SITTING ENDS ON ITS OWN once nothing is left to ask: no card,
     no invitation (there is nothing to count), and → walks again. */
  await cardLeaves(); await world.step(4);
  expect(card(), "a card is still up after the last answer").toBeNull();
  expect(asked(), "the invitation came back with nothing to count").toBeNull();
  await press(document.body, "ArrowRight");
  await world.step(16); /* a tap's move lands (GESTURE_EASE_MS at most) before the walk */
  expect(walkedToPrinciples(), "the review never ended, so → still does not walk").toBe(true);
});

it("does not walk to Principles on → off the card while reviewing", async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([HELD]); // → walks only once a principle exists
  await mountQueue(CLAIM, SECOND);
  await diveIntoReview(world.container, world.step);
  await press(document.body, "ArrowRight");
  expect(walkedToPrinciples(), "→ walked away in the middle of a review").toBe(false);
  expect(card(), "the review was dropped").toBeTruthy();
  /* And after Escape, the same key walks — so the case above is the mode,
     not a dead listener. */
  await press(document.body, "Escape");
  await press(document.body, "ArrowRight");
  await world.step(16); /* a tap's move lands (GESTURE_EASE_MS at most) before the walk */
  expect(walkedToPrinciples(), "→ on Now does not walk to Principles out of review").toBe(true);
});

/* ═══ AN OLD `?open=claims` LINK OPENS REVIEW (2026-10-17) ═══════════════
   The claims page is gone; its address hands over to review. Three cases,
   because the queue may already be here, still loading, or empty — and the
   address keeps the wall it named while losing only `open`. */
it("opens review from a cold ?open=claims link once the claims arrive, and keeps the wall", async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [CLAIM], more: false });
  world = await mountWorld(FACTS, { routerTools: <Where />, initialEntries: ["/w/me?open=claims"] });
  await world.step(4);
  expect(card(), "the old claims link did not open review").toBeTruthy();
  expect(where.pathname, "the own-memory link is canonical Home").toBe("/");
  expect(new URLSearchParams(where.search).get("open")).toBeNull();
});

it("opens review at once when the claims are already waiting, and Back/Forward do not reopen a dead page", async () => {
  await mountQueue(CLAIM);
  expect(card(), "review was open before anybody asked").toBeNull();
  await act(async () => { go("/?open=claims"); });
  await world.step(4);
  expect(card(), "claims were waiting and review did not open").toBeTruthy();
  expect(new URLSearchParams(where.search).get("open")).toBeNull();
  await act(async () => { go(-1); }); await world.step(4);
  await act(async () => { go(1); }); await world.step(4);
  expect(new URLSearchParams(where.search).get("open"), "history still holds the dead page").toBeNull();
});

it("stays home when nothing is waiting, and the request does not linger", async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  world = await mountWorld(FACTS, { routerTools: <Where />, initialEntries: ["/?open=claims"] });
  await world.step(4);
  expect(card()).toBeNull();
  expect(new URLSearchParams(where.search).get("open")).toBeNull();
  /* a queue that turns up later, from another load, is not an invitation
     the link made: review stays closed until somebody dives in */
  vi.mocked(listClaims).mockResolvedValue({ claims: [CLAIM], more: false });
  await act(async () => { go("/w/me"); }); await world.step(6);
  await act(async () => { go("/"); }); await world.step(6);
  expect(card(), "review popped open long after the link was answered").toBeNull();
});


it('shows Top of Mind before pending reviews and cycles only on avatar presses', async () => {
  const body = 'Small experiments help me find a clearer direction.';
  vi.mocked(loadTopOfMind).mockResolvedValue({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), entries: [{
    id: 'entry', type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false,
    sortOrder: 0, citedSignals: [], createdMs: Date.now(),
  }] });
  vi.mocked(fetchPrinciples).mockResolvedValue([HELD]);
  await mountQueue(CLAIM, SECOND);
  const bubbleText = () => world.container.querySelector('.jar-char-bubble')?.textContent;
  const tap = () => act(async () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
  expect(bubbleText()).toContain(body);
  expect(asked()).toBeNull();
  await tap(); expect(statement()).toContain(CLAIM.statement);
  await tap(); expect(asked()).toBeNull(); expect(bubbleText()).toContain(HELD.statement);
  await tap(); expect(bubbleText()).toContain(body);
  expect(world.container.querySelectorAll('.jar-char-bubble')).toHaveLength(1);
  // A complete cycle in one event turn must still end on the reading.
  await act(async () => { for (let i = 0; i < 3; i++) world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click(); });
  expect(bubbleText()).toContain(body);
  await diveIntoReview(world.container, world.step);
  await press(document.body, 'Escape');
  expect(bubbleText()).toContain(body);
});

it('skips review when nothing waits and goes to the principle, with no stock question under it', async () => {
  vi.mocked(fetchPrinciples).mockResolvedValue([HELD]);
  await mountQueue();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
  expect(asked()).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).toContain(HELD.statement);
  /* The star beside it is the way in; "when would this be wrong?" was the same
     under every principle (founder, 2026-12-28: "엄청 이상하고"). */
  expect(world.container.querySelector('.jar-char-bubble[data-invites="star"]')).not.toBeNull();
  /* 2026-12-28, later: every line home says has the one row that opens its page. */
  expect(underWaka(world.container).map(one => actName(one))).toEqual(['Tell me more']);
  /* With no save under it, the words themselves are the way to the rest of it. */
  expect(world.container.querySelector('.jar-char-bubble-door')?.getAttribute('aria-label')).toMatch(/Tell me more$/);
  expect(world.container.querySelector('.jar-char-bubble [data-invites="chat"]'), 'a stock question came back').toBeNull();
});

it('never offers the principles line to a person who holds none', async () => {
  await mountQueue();
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await act(async () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
    seen.push(world.container.querySelector('.jar-char-bubble')?.textContent ?? '');
  }
  expect(seen.join(' | '), 'a line pointing at an empty page').not.toContain(HELD.statement);
});

const landed = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 20)); }); await world.step(4); };

/* REPLACED 2026-12-27 (founder: "why not centered", "i also think this
   design can be prettier"): a reading sat on a dark low slip under a risen
   creature (2026-11-29). The creature SAYS it, so it is in the creature's
   own light bubble, the same one home speaks in. A sitting still leaves no
   entry in the browser's history (code review, 2026-11-29). */
it("says a reading in the creature's bubble, and a sitting marks no history entry", async () => {
  await mountQueue(CLAIM, SECOND);
  await diveIntoReview(world.container, world.step); await landed();
  expect(card(), "review did not open").toBeTruthy();
  expect(world.container.querySelector(".jar-char-bubble.jar-pick > .jar-char-bubble-body .jar-char-bubble-reading.waka-ask-words"), "the reading is not in the creature's bubble").not.toBeNull();
  expect(world.container.querySelector(".jar-pick--low"), "the dark slip came back").toBeNull();
  expect((where.state as { wakaReview?: unknown } | null)?.wakaReview, "a sitting marked the entry").toBeUndefined();
  await act(async () => { world.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="later"]')!.click(); }); await landed();
  expect(card(), "Later left the cards up").toBeNull();
  expect(where.pathname + where.search, "Later went somewhere").toBe("/");
});

/* Yes, then Later inside the card's leave trip: the answer landed, so the
   card is gone from the queue and not asked again. */
it("does not ask an answered card again when the sitting is left during its leave trip", async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await mountQueue(CLAIM, SECOND);
  /* the server's queue: what has not been answered */
  vi.mocked(listClaims).mockImplementation(async () => ({ claims: [CLAIM, SECOND].filter((row) =>
    !vi.mocked(createFeedback).mock.calls.some(([input]) => (input as { targetId?: string }).targetId === row.id)), more: false }) as never);
  await diveIntoReview(world.container, world.step); await landed();
  expect(statement()).toContain(CLAIM.statement);
  await act(async () => { [...world.container.querySelectorAll<HTMLButtonElement>(".jar-pick-act")].find((node) => node.textContent?.trim() === "Yes")!.click(); });
  await act(async () => { world.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="later"]')!.click(); });
  await landed();
  await diveIntoReview(world.container, world.step); await landed();
  expect(statement(), "the answered card was asked again").toContain(SECOND.statement);
});

it('adds an optional personal opinion to an explicit verdict, not a verdict on the person’s behalf', async () => {
  vi.mocked(createFeedback).mockResolvedValue({} as Awaited<ReturnType<typeof createFeedback>>);
  await withClaims(CLAIM, SECOND);
  const button = (label: string) => underWaka(world.container).find(n => actName(n) === label)!;
  await act(async () => button('Add a thought').click());
  const text = 'I have another perspective on this.';
  await act(async () => {
    const area = world.container.querySelector('textarea[aria-label="Add a thought"]')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(createFeedback).not.toHaveBeenCalled();
  await act(async () => button('Cancel').click());
  await act(async () => button('Add a thought').click());
  expect(world.container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Add a thought"]')?.value).toBe(text);
  await act(async () => button('Not really').click());
  expect(createFeedback).toHaveBeenCalledWith(expect.objectContaining({ targetId: CLAIM.id, value: 'not_true', correctionText: text }));
});
