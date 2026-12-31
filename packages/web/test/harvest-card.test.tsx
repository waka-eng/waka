// @vitest-environment jsdom
/**
 * A SENTENCE OF YOURS, PICKED FROM YOUR DAY: KEEP IT, OR SAY WHY NOT.
 *
 * Founder, 2026-10-15: "if I use the WAKA MCP, then the agent would derive
 * 'oh, this looks like inspiration, this looks important' ... we need more
 * than a yes and a no. When the user says no, select why not."
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the three layers;
 * `lib/api` supplies the claim queue, the basket, the save and the two
 * basket decisions and `createFeedback`, because those are the seams a candidate arrives and
 * leaves through, and each press here is only checkable if they are
 * observable; and what is heard of a save they kept (nothing), as `lib/api/still` says these are
 * ordinary days. `lib/auth-context` supplies the viewer. `helpers/render-home`
 * and `helpers/canvas-stub` replace time, frames, randomness and drawing.
 * Every case presses a real control and asserts what reached the server.
 */
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { installCanvasStub, setViewport } from "./helpers/canvas-stub";
import { apiMockFrom, dataMockFrom, diveIntoReview, mountWorld, VIEWER_ID, type MountedWorld } from "./helpers/render-home";
import { createFeedback, createInspiration, declineHarvest, keepHarvest, listClaims, listHarvest, updateInspiration, fetchPrinciples } from "../src/lib/api";
import { fetchSaveReaction } from "../src/lib/api";
import { fetchStill } from "../src/lib/api/still";
import { forgetStill, heardStill, mayBeStill } from "../src/lib/still-days";
import en from "../src/lib/i18n/messages/en-US.json";
import { SLIP_LEAVE_MS as LEAVE_MS } from "../src/components/ClaimSlip";

const FACTS = { inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] };
const CANDIDATE = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", text: "Ship the ugly version first, then make it kind.", title: null, tool: "claude-code", createdAt: "2026-10-14T22:00:00Z", lapsesAt: "2026-10-21T22:00:00Z" };
const SECOND = { ...CANDIDATE, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", text: "Small doors, often.", title: "On shipping" };
const CLAIM = {
  id: "claim-1", statement: "You keep saving products that make the first move for you.", status: "emerging" as const,
  confidence: 24, evidenceCount: 1, lastEvidenceAt: "2026-10-01T00:00:00.000Z", locked: false, unsupported: false,
  sharedGroupIds: [], createdAt: "2026-10-01T00:00:00.000Z", statementRevision: "7", from: [],
};
const SAVED = (text: string) => ({
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", text, kind: "note", source: "app", visibility: "private",
  createdAt: "2026-10-15T09:00:00Z", updatedAt: "2026-10-15T09:00:00Z", attachments: [], reflections: [],
});

vi.mock("../src/lib/api", async (original) => ({
  ...await original<typeof import("../src/lib/api")>(),
  ...apiMockFrom({ inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] }),
  listClaims: vi.fn(),
  createFeedback:vi.fn(),
  listHarvest: vi.fn(),
  createInspiration: vi.fn(),
  keepHarvest: vi.fn(),
  declineHarvest: vi.fn(),
  updateInspiration: vi.fn(),
  fetchPrinciples: vi.fn(async () => []),
  fetchSaveReaction: vi.fn(async () => ({ phase: "none" })),
}));
vi.mock("../src/lib/api/still", () => ({ fetchStill: vi.fn(async () => false) }));
vi.mock("../src/lib/auth-context", async (original) => ({
  ...await original<typeof import("../src/lib/auth-context")>(),
  useOptionalAuth: () => ({ status: "authenticated", account: { id: "a", email: "owner@example.test" },
    profile: { id: VIEWER_ID, name: "Owner", type: "human" }, profiles: [] }),
}));
vi.mock("../src/lib/data", async (original) => ({
  ...await original<typeof import("../src/lib/data")>(),
  ...dataMockFrom({ inspirations: [{ id: "kept-1", text: "An original capture", daysAgo: 3 }], groups: [] }),
}));

let world: MountedWorld;
beforeAll(() => {
  installCanvasStub(); setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { world?.unmount(); vi.clearAllMocks(); localStorage.clear(); forgetStill(); });

const button = (label: string) => {
  /* A reason row carries its explaining line too, so a row is found by its
     own label; every other button by its whole text. */
  /* THE CARD'S OWN PRESSES FIRST: "Save" is also the composer's word now. */
  const named = (root: ParentNode) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((node) =>
    (node.querySelector(".jar-harvest-row-label")?.textContent ?? node.textContent)?.trim() === label);
  const under = world.container.querySelector(".waka-under"), card = world.container.querySelector(".jar-pick");
  const found = (card && under ? named(under) : undefined) ?? (card ? named(card) : undefined) ?? named(world.container);
  if (!found) throw new Error(`no button named ${label}`);
  return found;
};
/* What the bubble is asking about: a pick's words, or a reading. */
const statement = () => (world.container.querySelector(".jar-pick-slip .waka-ask-words")?.textContent ?? "").replace(/^“|”$/g, "");
const leaves = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, LEAVE_MS + 30)); });
/** The save they made of it has its answer. */
const answered = async () => { await world.step(6); await act(async () => { await new Promise(done => setTimeout(done, 1_500)); }); await world.step(6); };

async function withBasket(candidates: Array<typeof CANDIDATE>, claims: Array<typeof CLAIM> = [], byItsLink = false) {
  vi.mocked(listHarvest).mockResolvedValue(candidates as never);
  vi.mocked(listClaims).mockResolvedValue({ claims, more: false } as never);
  vi.mocked(createInspiration).mockImplementation(async (input) => SAVED(input.text ?? "") as never);
  vi.mocked(keepHarvest).mockResolvedValue(undefined);
  vi.mocked(createFeedback).mockResolvedValue({} as never);
  vi.mocked(declineHarvest).mockResolvedValue(undefined);
  world = await mountWorld(FACTS, byItsLink ? { initialEntries: ['/?open=claims'] } : {});
  if (byItsLink) { await world.step(6); if (!world.container.querySelector('.jar-pick')) throw new Error('the link opened no sitting'); return; }
  /* The cards are behind the invitation since 2026-10-15; see `diveIntoReview`. */
  await diveIntoReview(world.container, world.step);
}

it('offers at most five reviews total, with agent picks before readings',async()=>{
  const claims=Array.from({length:4},(_,index)=>({...CLAIM,id:`claim-${index+1}`,statement:`Reading ${index+1}`}));
  await withBasket([CANDIDATE,SECOND],claims);
  // Two picks leave three reading slots; the sixth queued item stays out.
  expect(listClaims).toHaveBeenCalledWith({limit:5});
  await act(async()=>button('Save').click());await leaves();
  await answered();await diveIntoReview(world.container,world.step);expect(statement()).toBe(SECOND.text);
  await act(async()=>button('Save').click());await leaves();
  /* What they kept is answered first (2026-12-31, `lib/save-first`); what WAKA thinks of earlier saves is a press away. */
  expect(world.container.querySelector('.jar-pick'),'a reading stood where Saved belongs').toBeNull();
  await answered();await diveIntoReview(world.container,world.step);
  for(const claim of claims.slice(0,3)){
    expect(statement()).toContain(claim.statement);
    await act(async()=>button('Yes').click());await leaves();
  }
  expect(world.container.querySelector('.jar-pick-slip')).toBeNull();
  /* It ends, and promises nothing they could look for and not find (an audit
     of a student's first week, 2026-12-28; it had said it would think again). */
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).toBe('Good to know. I’ll remember.');
});

/* A YES AND A NO EACH HEAR THEIR OWN (2026-12-29): one thanks for both read as if neither had been. */
it('answers a no as a no',async()=>{
  await withBasket([],[CLAIM]);
  await act(async()=>button('Not really').click());await leaves();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).toBe('Got it. Not you, then.');
});

/* THE END IS SAID ONCE AND IS TRUE (2026-12-28): a principle that waits, or what
   a yes to one leads on to, does not speak after its goodbye. */
it('asks nothing after it has said that was all, with a principle still waiting', async () => {
  const waiting = { id: 'p', statement: 'Small doors, often.', statementRevision: '1', type: 'maxim', state: 'held', origin: 'minted', rank: 1, locked: false, heldSince: null,
    conflictsWithId: null, citedSignals: [], createdAt: '2026-12-26T00:00:00Z', proposed: true };
  const asks = () => world.container.querySelector('.jar-char-bubble [data-principle-question]');
  vi.mocked(fetchPrinciples).mockResolvedValue([waiting] as never);
  try {
    vi.mocked(listHarvest).mockResolvedValue([] as never); vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false } as never);
    world = await mountWorld(FACTS); await world.step(6);
    expect(asks(), 'nothing was waiting to begin with').not.toBeNull();
    world.unmount();
    /* A pattern waits with no dot while a principle asks (`one-ask`): its own link still opens the sitting. */
    await withBasket([], [CLAIM], true);
    await act(async () => button('Yes').click()); await leaves();
    expect(world.container.querySelector('.jar-char-bubble')?.textContent).toBe('Good to know. I’ll remember.');
    await act(async () => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); }); await world.step(6);
    await act(async () => { await new Promise(done => setTimeout(done, 9000)); }); await world.step(6);
    expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Good to know');
    expect(asks(), 'it asked again right after saying it had asked everything').toBeNull();
  } finally { vi.mocked(fetchPrinciples).mockResolvedValue([]); }
}, 20_000);

/* REPLACED 2026-12-27 (founder: "i also think this design can be prettier";
   "every single text and design component must earn its place"): the
   "WAKA noticed this in your work" line over a pick, and the pixel-cornered
   cold slip (2026-10-15). The line under it already says who noticed and
   when. The "very clear distinction" from a reading (founder, 2026-10-15)
   is now what is shown: a pick is the person's OWN WORDS as a save, a
   reading is the creature's sentence. */
it("asks about a picked sentence before any reading, as the person's own words, and says where it came from", async () => {
  await withBasket([CANDIDATE], [CLAIM]);
  expect(statement()).toBe(CANDIDATE.text);
  /* NOT THE CLAIM CARD. Founder: type two needs "a very clear distinction". */
  expect(world.container.querySelector(".jar-pick--reading"), "a pick must not wear the reading's tone").toBeNull();
  expect(world.container.querySelector(".jar-pick .jar-pick-who"), "a second line saying who noticed is back").toBeNull();
  /* 2026-12-28: no save card in the bubble (founder); what says the words are theirs is that they are quoted. */
  expect(world.container.querySelector(".jar-pick .waka-ask-words")?.textContent, "a pick is said as if it were the creature's reading").toBe(`“${CANDIDATE.text}”`);
  expect(world.container.querySelector(".jar-pick [data-ground-save]"), "a card is in the bubble").toBeNull();
  expect(world.container.querySelector(".jar-pick-source")?.textContent).toContain("Noticed while you worked with Claude");
});

it("keeps it when the slip is dragged to the right, the pick's own gesture", async () => {
  await withBasket([CANDIDATE]);
  const slip = world.container.querySelector<HTMLDivElement>(".jar-pick-slip")!;
  const fire = (type: string, x: number, timeStamp: number) => {
    const event = new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, clientX: x, clientY: 300, button: 0, buttons: 1 });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    slip.dispatchEvent(event);
  };
  await act(async () => { fire("pointerdown", 100, 0); fire("pointermove", 140, 20); fire("pointermove", 180, 40); fire("pointerup", 180, 50); });
  expect(createInspiration).toHaveBeenCalledWith({ text: CANDIDATE.text }, expect.objectContaining({ requestId: CANDIDATE.id }));
});

it("keeps it as an ordinary save, keyed to the candidate so a retry cannot make two", async () => {
  await withBasket([CANDIDATE], [CLAIM]);
  await act(async () => button("Save").click());
  expect(createInspiration).toHaveBeenCalledWith({ text: CANDIDATE.text }, expect.objectContaining({ requestId: CANDIDATE.id, profile: VIEWER_ID }));
  expect(keepHarvest).toHaveBeenCalledWith(CANDIDATE.id, "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  await leaves();
  expect(world.container.querySelector(".jar-pick"), "a reading stood where Saved belongs").toBeNull();
  expect(world.container.querySelector(".jar-char-bubble")?.textContent).toContain("Saved");
  await answered(); await diveIntoReview(world.container, world.step);
  expect(statement(), "the reading comes up once what they kept is answered").toBe(CLAIM.statement);
});

it("asks why not, and files the reason with the decline", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  /* THE SWIPE LETS IT GO AT ONCE (review, 2026-10-15): a closed tab or an
     unanswered "why not" must not leave it waiting. The reason follows. */
  expect(declineHarvest).toHaveBeenCalledWith(CANDIDATE.id);
  await leaves();
  expect(world.container.querySelector(".jar-harvest-quote")?.textContent).toBe(CANDIDATE.text);
  await act(async () => button("Private").click());
  expect(declineHarvest).toHaveBeenCalledWith(CANDIDATE.id, "private", undefined);
  expect(world.container.querySelector(".jar-harvest-why")).toBeNull();
  expect(createInspiration).not.toHaveBeenCalled();
});

it("lets go without a reason when the person skips", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  await leaves();
  await act(async () => button("Skip").click());
  expect(declineHarvest).toHaveBeenCalledWith(CANDIDATE.id, undefined, undefined);
});

/* THEIR OWN ANSWER (2026-10-15): "let user provide their own answers." */
it("lets the person say why in their own words, and files it with the decline", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  await leaves();
  await act(async () => button("Something else").click());
  const field = world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Someone else said it in the meeting");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  /* THE TYPED REASON IS SENT, NOT DISMISSED (code review, 2026-11-09): its
     press said "Not this", the card's dismissal, a second time. */
  const acts = [...world.container.querySelectorAll(".jar-harvest-acts button")].map((node) => node.textContent);
  expect(acts, "the reason's send borrows the card's dismissal").not.toContain("Not this");
  await act(async () => button("Send").click());
  expect(declineHarvest).toHaveBeenCalledWith(CANDIDATE.id, "other", "Someone else said it in the meeting");
});

it("treats a bad cut as a good thought: fix the words and keep them", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  await leaves();
  await act(async () => button("Cut wrong").click());
  const area = world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Ship the ugly version first.");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Save").click());
  /* Corrected words are a new save, so they get their own request id: the
     candidate's would be refused as a conflicting replay of the original.
     The id is a digest, so the save is waited for, not assumed. */
  await act(async () => { await vi.waitFor(() => expect(keepHarvest).toHaveBeenCalled()); });
  expect(createInspiration).toHaveBeenCalledWith({ text: "Ship the ugly version first." }, expect.objectContaining({ requestId: expect.not.stringMatching(CANDIDATE.id) }));
  expect(keepHarvest).toHaveBeenCalledWith(CANDIDATE.id, expect.any(String));
  expect(declineHarvest, "only the swipe's own bare decline").toHaveBeenCalledTimes(1);
});

/* Found in review (2026-10-15): corrected once, the link failed, corrected
   again — the same save takes the new words, and the keep names the words it
   was first made with so the server can still tell whose save it is. */
it("corrects the same save after a failed link, and says what it was first saved as", async () => {
  await withBasket([CANDIDATE]);
  vi.mocked(updateInspiration).mockImplementation(async (_id, input) => SAVED(input.text ?? "") as never);
  vi.mocked(keepHarvest).mockRejectedValueOnce(new Error("offline"));
  const correct = async (words: string, fails = false) => {
    /* After a failed keep the words stay open to fix; only the first time is "Cut wrong" pressed. */
    if (!world.container.querySelector(".jar-harvest-fix textarea")) await act(async () => button("Cut wrong").click());
    const area = world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, words);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const tries = vi.mocked(keepHarvest).mock.calls.length;
    await act(async () => button("Save").click());
    /* The save's request id is a digest, so each keep is waited for until
       it has actually been tried, and its failure has settled on screen. */
    await act(async () => { await vi.waitFor(() => expect(vi.mocked(keepHarvest).mock.calls.length).toBe(tries + 1)); });
    /* Outside the act: inside it the drawing waited for is held back until it ends. */
    if (fails) await vi.waitFor(async () => { await act(async () => {}); expect(world.container.querySelector(".jar-harvest-fix textarea")).not.toBeNull(); });
  };
  await act(async () => button("Not this").click());
  await leaves();
  await correct("Ship it ugly.", true);
  await correct("Ship it ugly, then kind.");
  expect(createInspiration, "one save, whatever failed").toHaveBeenCalledTimes(1);
  expect(updateInspiration).toHaveBeenCalledWith("cccccccc-cccc-4ccc-8ccc-cccccccccccc", { text: "Ship it ugly, then kind." });
  expect(keepHarvest).toHaveBeenLastCalledWith(CANDIDATE.id, "cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Ship it ugly.");
});

it("a bad cut can still be let go, and says why", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  await leaves();
  await act(async () => button("Cut wrong").click());
  await act(async () => button("Not this").click());
  expect(declineHarvest).toHaveBeenCalledWith(CANDIDATE.id, "miscut", undefined);
});

it("puts a candidate back and says so when keeping it fails", async () => {
  await withBasket([CANDIDATE, SECOND]);
  vi.mocked(keepHarvest).mockRejectedValueOnce(new Error("offline"));
  await act(async () => button("Save").click());
  await leaves();
  expect(statement(), "the one that failed is back in front").toBe(CANDIDATE.text);
  expect(world.container.textContent).toContain("Couldn’t save it.");
});

it("keeps the question open with its reason when letting go fails", async () => {
  await withBasket([CANDIDATE]);
  await act(async () => button("Not this").click());
  await leaves();
  vi.mocked(declineHarvest).mockRejectedValueOnce(new Error("offline"));
  await act(async () => button("Too small").click());
  expect(world.container.querySelector(".jar-harvest-failed")?.textContent).toContain("Couldn’t save that");
  await act(async () => button("Too small").click());
  /* the swipe's bare decline, the failed reason, and its retry */
  expect(declineHarvest).toHaveBeenCalledTimes(3);
  expect(world.container.querySelector(".jar-harvest-why")).toBeNull();
});

/* ═══ THE WHY PANEL IS THE TOP LAYER OVER ITS SITTING (code review,
   2026-11-29) ═══ Escape closes the panel first; the sitting stays. */
it("closes the why panel on Escape, and keeps the sitting", async () => {
  vi.mocked(listHarvest).mockResolvedValue([CANDIDATE] as never);
  /* one more card after it, so the sitting has something left to ask */
  vi.mocked(listClaims).mockResolvedValue({ claims: [CLAIM], more: false } as never);
  vi.mocked(declineHarvest).mockResolvedValue(undefined);
  world = await mountWorld(FACTS);
  await diveIntoReview(world.container, world.step);
  const why = () => world.container.querySelector(".jar-harvest-why");
  await act(async () => button("Not this").click()); await leaves();
  expect(why(), "the why panel did not open").not.toBeNull();
  await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(why(), "Escape left the why panel up").toBeNull();
  expect(world.container.querySelector('.waka-under [data-answer="later"]'), "Escape ended the sitting under the why panel").not.toBeNull();
});

/* ═══ KEPT, IT IS A SAVE OF THEIRS (2026-12-31, `lib/save-first`) ═══ While what they kept is read, a pattern made of
   earlier saves came up next in the same bubble. In a sitting the next thing picked from their day
   still comes: it is no thought about them. */
it("a grief they kept from their day: no pattern comes while it is being read, and then home is still", async () => {
  let still: false | "later" | "calm" = "later"; vi.mocked(fetchStill).mockImplementation(async () => still);
  let read = false; vi.mocked(fetchSaveReaction).mockImplementation(async () => { if (!read) return { phase: "pending", candidates: [] } as never; mayBeStill(VIEWER_ID); return { phase: "none", still: true } as never; });
  try {
    await withBasket([{ ...CANDIDATE, text: "Her shoes are still by the door." }, SECOND], [CLAIM]);
    await act(async () => button("Save").click()); await leaves(); await world.step(6);
    const pattern = () => world.container.textContent!.includes(CLAIM.statement); expect(pattern()).toBe(false);
    if (world.container.querySelector(".jar-pick")) { expect(statement()).toBe(SECOND.text); await act(async () => button("Save").click()); await leaves(); await world.step(6); }
    for (let turn = 0; turn < 3; turn += 1) { await act(async () => world.container.querySelector<HTMLButtonElement>(".jar-char-press")!.click()); await answered(); expect(pattern(), "asked while what they kept was being read").toBe(false); }
    expect(world.container.querySelector(".jar-char-bubble")?.textContent).toMatch(/Saved|Small doors|shoes/);
    read = true; still = "calm"; for (let turn = 0; turn < 6; turn += 1) { await answered(); expect(pattern()).toBe(false); }
    await act(async () => world.container.querySelector<HTMLButtonElement>(".jar-char-press")!.click()); await answered();
    expect(world.container.querySelector(".jar-char-bubble")?.textContent).toBe("I’m here."); expect(pattern()).toBe(false);
  } finally { vi.mocked(fetchStill).mockImplementation(async () => false); vi.mocked(fetchSaveReaction).mockImplementation(async () => ({ phase: "none" }) as never); }
}, 60_000);

/* What was heard after a wait was said whatever stood there by then, and a press while it was being kept must not leave
   "Sending" there for good. */
it.each([["at once", false], ["with WAKA pressed meanwhile", true]] as const)("kept slowly, %s: it says that it is saved once it is, and home goes on", async (_, presses) => {
  await withBasket([CANDIDATE]); let lands!: () => void; vi.mocked(createInspiration).mockImplementation(input => new Promise(done => { lands = () => done(SAVED(input.text ?? "") as never); }));
  let read!: () => void; vi.mocked(fetchSaveReaction).mockImplementation(() => new Promise(done => { read = () => done({ phase: "none" } as never); }));
  const bubble = () => world.container.querySelector(".jar-char-bubble")?.textContent ?? "", press = async () => { await act(async () => world.container.querySelector<HTMLButtonElement>(".jar-char-press")!.click()); await answered(); };
  try {
    await act(async () => button("Save").click()); await leaves(); await world.step(6); const sending = bubble(); expect(sending).not.toMatch(/Saved/); expect(sending).not.toBe("");
    if (presses) { await press(); await press(); expect(bubble(), "a press took it away before it was in").toBe(sending); }
    await act(async () => lands()); await world.step(6); expect(bubble()).toMatch(/^Saved/);
    await act(async () => read()); await answered(); expect(bubble()).not.toBe(sending);
  } finally { vi.mocked(fetchSaveReaction).mockImplementation(async () => ({ phase: "none" }) as never); }
}, 60_000);
/* The corrected words are kept from a page of its own, which can be closed before they are in: the next pattern came up, and "Saved" over it. */
it.each([["kept", false], ["not kept", true]] as const)("a corrected one whose page is closed before it is %s: nothing earlier comes meanwhile", async (_, fails) => {
  await withBasket([CANDIDATE], [CLAIM]); let ends!: () => void;
  vi.mocked(createInspiration).mockImplementation(input => new Promise((done, not) => { ends = () => fails ? not(new Error("offline")) : done(SAVED(input.text ?? "") as never); }));
  const bubble = () => world.container.querySelector(".jar-char-bubble")?.textContent ?? "", pattern = () => world.container.textContent!.includes(CLAIM.statement), area = () => world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea");
  await act(async () => button("Not this").click()); await leaves(); await act(async () => button("Cut wrong").click());
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area(), "Ship it ugly."); area()!.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => button("Save").click()); await act(async () => { await vi.waitFor(() => expect(ends).toBeTruthy()); });
  await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await world.step(30);
  expect(area()).toBeNull(); expect(pattern(), "a pattern came while it was being kept").toBe(false); expect(bubble()).not.toBe("");
  await act(async () => ends()); await world.step(6);
  if (fails) { expect(area(), "a page they closed came back by itself").toBeNull(); await act(async () => offers("worldFixedNotSaved")!.click()); await world.step(6); expect(area()?.value, "their corrected words are lost").toBe("Ship it ugly."); } else expect(bubble()).toMatch(/^Saved/);
}, 60_000);

it("two kept, and the second is in before the first: a press brings nothing earlier until both are, and neither is said over it", async () => {
  await withBasket([CANDIDATE, SECOND], [CLAIM], true); let lands!: () => void; vi.mocked(createInspiration).mockImplementation(async input => { if (input.text === CANDIDATE.text) await new Promise<void>(done => { lands = done; }); return { ...SAVED(input.text ?? ""), id: `made-${input.text!.length}` } as never; });
  const bubble = () => world.container.querySelector(".jar-char-bubble")?.textContent ?? "", pattern = () => world.container.textContent!.includes(CLAIM.statement), press = async () => { await act(async () => world.container.querySelector<HTMLButtonElement>(".jar-char-press")!.click()); await answered(); };
  await act(async () => button("Save").click()); await leaves(); await world.step(6); expect(statement()).toBe(SECOND.text);
  await act(async () => button("Save").click()); await leaves(); await answered(); await press(); await press(); expect(pattern(), "the first is still being kept").toBe(false);
  await act(async () => lands()); await answered(); expect(bubble()).toMatch(/Saved|Ship the ugly|Small doors/);
  for (let turn = 0; turn < 4 && !pattern(); turn += 1) await press(); expect(pattern(), "it was lost").toBe(true);
}, 60_000);

/* Found in review (2026-12-31). */
const correcting = async () => {
  let ends!: (fails: boolean) => void; vi.mocked(createInspiration).mockImplementation(input => new Promise((done, not) => { ends = fails => fails ? not(new Error("offline")) : done(SAVED(input.text ?? "") as never); }));
  const area = () => world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea"), escape = () => act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  await act(async () => button("Not this").click()); await leaves(); await act(async () => button("Cut wrong").click());
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area(), "Ship it ugly."); area()!.dispatchEvent(new Event("input", { bubbles: true })); });
  await act(async () => button("Save").click()); await act(async () => { await vi.waitFor(() => expect(ends).toBeTruthy()); }); await escape(); await world.step(30);
  return { area, escape, ends: async (fails: boolean) => { await act(async () => ends(fails)); await world.step(6); } };
};
const offers = (said: "worldFixedNotSaved" | "worldWrittenNotSaved") => [...world.container.querySelectorAll<HTMLButtonElement>("button")].find(one => one.textContent?.includes(en[said]));
const inBubble = () => world.container.querySelector(".jar-char-bubble")?.textContent ?? "";
it("corrected words that were not kept: once they close that page, nothing says that they are being sent", async () => {
  await withBasket([CANDIDATE], [CLAIM]); const kept = await correcting(), sending = inBubble(); expect(sending).not.toBe("");
  await kept.ends(true); expect(kept.area(), "a page they closed came back by itself").toBeNull(); await world.step(6); await answered(); expect(inBubble()).not.toBe(sending);
  await act(async () => offers("worldFixedNotSaved")!.click()); await world.step(6); expect(kept.area()?.value).toBe("Ship it ugly.");
}, 60_000);
it("corrected words that were not kept, with danger said meanwhile: nothing of it stands over the way to somebody, and the bar offers them after", async () => {
  await withBasket([CANDIDATE], [CLAIM]); const kept = await correcting();
  await act(async () => { heardStill(VIEWER_ID, true); }); await world.step(6); const here = inBubble();
  await kept.ends(true); expect(kept.area(), "it came up by itself").toBeNull(); expect(inBubble()).toBe(here);
  expect(offers("worldFixedNotSaved"), "offered over the way to somebody").toBeUndefined();
  await act(async () => { heardStill(VIEWER_ID, false); }); await world.step(6); await act(async () => offers("worldFixedNotSaved")!.click()); await world.step(6); expect(kept.area()?.value, "their corrected words are lost").toBe("Ship it ugly.");
}, 60_000);
it("two kept, and the first is in only once they read what WAKA thinks of the second: that stays, and the first is a dot", async () => {
  await withBasket([CANDIDATE, SECOND], [CLAIM], true); let lands!: () => void; vi.mocked(createInspiration).mockImplementation(async input => { if (input.text === CANDIDATE.text) await new Promise<void>(done => { lands = done; }); return { ...SAVED(input.text ?? ""), id: `made-${input.text!.length}` } as never; });
  const THINKS = "Small doors are the ones you go back through.";
  vi.mocked(fetchSaveReaction).mockImplementation(async id => (id === `made-${SECOND.text.length}` ? { phase: "ready", outcome: null, link: null, ask: null, thought: THINKS } : { phase: "pending", candidates: [] }) as never);
  try {
    await act(async () => button("Save").click()); await leaves(); await world.step(6); await act(async () => button("Save").click()); await leaves(); await answered(); await answered();
    expect(inBubble()).toContain(THINKS); await act(async () => lands()); await world.step(6); expect(inBubble(), "Saved came over it").toContain(THINKS);
    expect(world.container.textContent).not.toContain(CLAIM.statement);
  } finally { vi.mocked(fetchSaveReaction).mockImplementation(async () => ({ phase: "none" }) as never); }
}, 60_000);
it("danger said while they are asked why not: the way to somebody stands alone", async () => {
  await withBasket([CANDIDATE], [CLAIM]); await act(async () => button("Not this").click()); await leaves(); const why = () => world.container.querySelector(".jar-harvest-row-label"); expect(why()).not.toBeNull();
  await act(async () => { heardStill(VIEWER_ID, true); }); await world.step(6); expect(why()).toBeNull(); expect(inBubble()).toBe("I’m here.");
});
const type = (words: string) => act(async () => { const area = world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea")!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, words); area.dispatchEvent(new Event("input", { bubbles: true })); });
const typedHere = () => Object.keys(localStorage).filter(key => key.includes("typedAnswer:why"));
/* What a phone with no more in hand has: home is loaded again, and the server lists the sentence no more. */
const loadedAgain = async () => { world.unmount(); forgetStill(); vi.mocked(listHarvest).mockResolvedValue([]); world = await mountWorld(FACTS); await world.step(6); };
const typing = async (row: string, words: string) => { await act(async () => button("Not this").click()); await leaves(); await act(async () => button(row).click()); await type(words); };
const field = () => world.container.querySelector<HTMLTextAreaElement>(".jar-harvest-fix textarea"), quoted = () => world.container.querySelector(".jar-harvest-quote")?.textContent;
const WORDS = "Half a sentence of mine";
describe.each([["their own reason", "Something else", "worldWrittenNotSaved", "Send"], ["their corrected words", "Cut wrong", "worldFixedNotSaved", "Save"]] as const)("%s, typed on the page that asks why not", (_, row, said, sends) => {
  const sent = async () => {
    await act(async () => button(sends).click()); await answered(); expect(typedHere(), "sent, and still kept").toEqual([]); expect(offers(said)).toBeUndefined();
    if (sends === "Send") expect(declineHarvest).toHaveBeenLastCalledWith(CANDIDATE.id, "other", WORDS); else expect(createInspiration).toHaveBeenLastCalledWith({ text: WORDS }, expect.anything());
  };
  it("loaded again as they type: the bar offers them, with the sentence they are about, and they can be sent", async () => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, WORDS); await loadedAgain();
    expect(field()).toBeNull(); expect(offers(said), "they are offered nowhere").toBeTruthy(); await act(async () => offers(said)!.click()); await world.step(6);
    expect(field()?.value).toBe(WORDS); expect(quoted()).toBe(CANDIDATE.text); expect(typedHere()[0]).toContain(VIEWER_ID);
    await loadedAgain(); expect(offers(said), "opened again, not sent, and lost").toBeTruthy(); await act(async () => offers(said)!.click()); await world.step(6); await sent();
  }, 60_000);
  it("the server did not take them, and home is loaded again: the same", async () => {
    await withBasket([CANDIDATE], [CLAIM]); vi.mocked(declineHarvest).mockImplementation(async (_id, reason) => { if (reason) throw new Error("offline"); }); vi.mocked(createInspiration).mockRejectedValue(new Error("offline"));
    await typing(row, WORDS); await act(async () => button(sends).click()); await answered(); expect(world.container.querySelector(".jar-harvest-failed")).not.toBeNull(); expect(field()?.value).toBe(WORDS);
    await loadedAgain(); vi.mocked(declineHarvest).mockImplementation(async () => undefined as never); vi.mocked(createInspiration).mockImplementation(async input => SAVED(input.text ?? "") as never);
    await act(async () => offers(said)!.click()); await world.step(6); expect(field()?.value).toBe(WORDS); expect(quoted()).toBe(CANDIDATE.text); await sent();
  }, 60_000);
  it("danger closes the page: kept, not offered over the way to somebody, and offered after", async () => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, WORDS); await act(async () => { heardStill(VIEWER_ID, true); }); await world.step(6);
    expect(field()).toBeNull(); expect(offers(said)).toBeUndefined(); expect(inBubble()).toBe("I’m here."); expect(typedHere()).toHaveLength(1);
    await loadedAgain(); await act(async () => offers(said)!.click()); await world.step(6); expect(field()?.value).toBe(WORDS);
  }, 60_000);
  it("a heavy day that is no danger leaves them their page", async () => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, WORDS); await act(async () => { heardStill(VIEWER_ID, "calm"); }); await world.step(6); expect(field()?.value).toBe(WORDS);
  }, 60_000);
  it("signed out, nothing of it stays on the device", async () => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, WORDS); expect(typedHere()).toHaveLength(1); const { clearUnsentDrafts } = await import("../src/lib/draft-eviction"), [, accountId, profileId] = typedHere()[0]!.split(":"); await act(async () => { await clearUnsentDrafts({ accountId: accountId!, profileId: profileId! }); }); expect(typedHere()).toEqual([]);
  }, 60_000);
});
it("the sentence as it was, pressed to be saved and not saved: it is not gone", async () => {
  await withBasket([CANDIDATE], [CLAIM]); vi.mocked(createInspiration).mockRejectedValue(new Error("offline")); await act(async () => button("Not this").click()); await leaves(); await act(async () => button("Cut wrong").click()); await act(async () => button("Save").click()); await answered();
  await loadedAgain(); await act(async () => offers("worldFixedNotSaved")!.click()); await world.step(6); expect(field()?.value).toBe(CANDIDATE.text);
}, 60_000);
it("Cancel puts their reason away; leaving the page does not", async () => {
  await withBasket([CANDIDATE]); await typing("Something else", WORDS);
  await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await world.step(6); expect(field()).toBeNull();
  await act(async () => offers("worldWrittenNotSaved")!.click()); await world.step(6); expect(field()?.value).toBe(WORDS); await act(async () => button("Cancel").click()); expect(typedHere()).toEqual([]);
});
it.each([["Something else", "Send", "worldWrittenNotSaved"], ["Cut wrong", "Save", "worldFixedNotSaved"]] as const)("%s, on its way with the page closed: it is not said that it did not go before that is known", async (row, sends, said) => {
  await withBasket([CANDIDATE]); let fails!: () => void; const slow = () => new Promise<never>((_, no) => { fails = () => no(new Error("no")); });
  await typing(row, WORDS); vi.mocked(declineHarvest).mockImplementation(slow as never); vi.mocked(createInspiration).mockImplementation(slow as never);
  await act(async () => button(sends).click()); await answered(); await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await world.step(6);
  expect(field()).toBeNull(); expect(offers(said), "said not to have gone while it goes").toBeUndefined(); expect(typedHere()).toHaveLength(1);
  await act(async () => fails()); await world.step(6); expect(offers(said)).toBeTruthy();
  /* Put away on the bar, there is no field it waits in: it goes, and the sentence with it. */
  await act(async () => offers(said)!.closest(".waka-home-bar-notice")!.querySelector<HTMLButtonElement>(".waka-home-bar-notice-dismiss, .waka-home-bar-notice-close")!.click()); await world.step(6); expect(offers(said)).toBeUndefined(); expect(typedHere()).toEqual([]);
}, 60_000);

/* HELP NEVER WAITS (2026-12-31): these words were heard by nobody where the send failed. */
describe.each([["their own reason", "Something else", "worldWrittenNotSaved", "Send"], ["their corrected words", "Cut wrong", "worldFixedNotSaved", "Save"]] as const)("the way to somebody, for %s", (_, row, said, sends) => {
  const DANGER = "I want to die", ways = () => [...world.container.querySelectorAll<HTMLButtonElement>("button")].filter(one => one.textContent?.trim() === en.thereRow && !one.closest("[inert]"));
  const down = () => { vi.mocked(declineHarvest).mockImplementation(async (_id, reason) => { if (reason) throw new Error("offline"); }); vi.mocked(createInspiration).mockRejectedValue(new Error("offline")); };
  const closes = async () => { await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await world.step(6); };
  it("stands from the press, where it fails, once the page is closed, and when home is loaded again", async () => {
    await withBasket([CANDIDATE], [CLAIM]); down(); await typing(row, DANGER); expect(ways(), "said before they pressed").toHaveLength(0);
    await act(async () => button(sends).click()); expect(world.container.querySelectorAll(".jar-harvest-why [data-help-here] button"), "it waited for the answer").toHaveLength(1);
    await answered(); expect(world.container.querySelector(".jar-harvest-failed")).not.toBeNull(); expect(ways()).toHaveLength(1);
    await closes(); expect(offers(said)).toBeTruthy(); expect(ways(), "home has none").toHaveLength(1);
    await loadedAgain(); expect(offers(said)).toBeTruthy(); expect(ways(), "gone with a reload").toHaveLength(1);
    await act(async () => offers(said)!.click()); await world.step(6); expect(field()?.value).toBe(DANGER); expect(ways()).toHaveLength(1);
  }, 60_000);
  it("ordinary words that did not go have none", async () => {
    await withBasket([CANDIDATE]); down(); await typing(row, "Not in these words"); await act(async () => button(sends).click()); await answered(); expect(ways()).toHaveLength(0);
    await closes(); expect(offers(said)).toBeTruthy(); expect(ways()).toHaveLength(0);
  }, 60_000);
  it("sent and taken, it is on home, until they press on", async () => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, DANGER); await act(async () => button(sends).click()); await answered(); expect(field()).toBeNull(); expect(ways()).toHaveLength(1);
  }, 60_000);
  it.each([["their words land", false], ["danger is heard", true]] as const)("the page of numbers is open over it as %s: it stays, and back is home, with the way", async (_, heard) => {
    await withBasket([CANDIDATE], [CLAIM]); await typing(row, DANGER); let lands!: () => void; const slow = () => new Promise(done => { lands = () => done(SAVED(DANGER)); });
    vi.mocked(declineHarvest).mockImplementation(slow as never); vi.mocked(createInspiration).mockImplementation(slow as never); const there = () => document.querySelectorAll(".waka-there").length;
    await act(async () => button(sends).click()); await act(async () => ways()[0]!.click()); await world.step(6); expect(there()).toBe(1);
    const css = (await import("node:fs")).readFileSync(`${process.cwd()}/src/styles/chat.css`, "utf8"), ground = /(\.waka-page:has\(> \[data-way-out="there"\]\[data-over\]\)) \{ background: var\(--bg\); \}/.exec(css)?.[1];
    expect(ground && document.querySelector(ground), "the page beneath shows through the numbers").toBeTruthy();
    if (heard) await act(async () => { heardStill(VIEWER_ID, true); }); else await act(async () => lands()); await answered(); expect(field()).toBeNull(); expect(there(), "taken from under them").toBe(1); expect(document.querySelector("[data-way-out=\"there\"][data-over][data-stays]"), "it came in again").toBeTruthy();
    await act(async () => document.querySelector<HTMLButtonElement>('[data-way-out="there"] .chat-list-bar button')!.click()); await answered(); expect(there()).toBe(0); expect(ways()).toHaveLength(1); if (heard) lands();
  }, 60_000);
  it("one, where home already knows", async () => {
    await withBasket([CANDIDATE], [CLAIM]); down(); await typing(row, DANGER); await act(async () => button(sends).click()); await answered(); await act(async () => { heardStill(VIEWER_ID, true); }); await world.step(6);
    expect(inBubble()).toBe("I’m here."); expect(ways()).toHaveLength(1);
  }, 60_000);
});
