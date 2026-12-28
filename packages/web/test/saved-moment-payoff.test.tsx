// @vitest-environment jsdom
/**
 * THE PROMISE KEPT IS A MOMENT, NOT A MARK (founder, 2026-12-26: "i dont want
 * to kill those expectations and anticipation with nothing found every time").
 *
 * A save that was the first of its kind was told it would be kept close. When
 * a later save links back to it, home's bubble says so once
 * (`kept-bubble.test.tsx`). An opened save (`SaveBecame`) shows the same link
 * as an ordinary earlier save, and reports nothing.
 *
 * 2026-12-28: the week page's own version of the moment (`SavedMoment`, the
 * earlier saves passing under the lights) had no page left that drew it, and
 * went with its three cases; home's bubble carries them. What an opened save
 * waits in says what for, in home's words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The HTTP calls only, in `lib/api`: the
 * reaction read, the two reports (`markReactionSaid`, `markLinkOpened`) and
 * the reads an opened save makes; `lib/api/cohorts` answers that the person
 * is in no cohort. `lib/use-save-drawing` says a drawing is on its way or not.
 * What is under test is what the component draws and which reports it sends. Words mix Korean and English.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SaveBecame } from "../src/components/SaveBecame";
import { fetchSaveReaction, markReactionSaid, type SaveReaction } from "../src/lib/api";

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api")>(),
  fetchSaveReaction: vi.fn(),
  markReactionSaid: vi.fn(async () => undefined),
  markLinkOpened: vi.fn(async () => undefined),
  fetchCloseSaves: async () => [],
}));
vi.mock("../src/lib/api/cohorts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/lib/api/cohorts")>(),
  listCohorts: async () => [],
  getWhoElse: async () => [],
}));

const DRAWING = vi.hoisted(() => ({ making: false }));
vi.mock("../src/lib/use-save-drawing", () => ({ useSaveDrawing: () => ({ drawing: null, making: DRAWING.making, coming: DRAWING.making }) }));

const FIRST = { id: "first", words: "작은 팀이 더 빨리 배운다, small teams", photoId: null, savedAt: new Date(Date.now() - 9 * 86_400_000).toISOString() };
const WHY = "셋이서 만든 앱도 작은 팀도 그냥 물어보면 되는 크기예요.";
const kept = (why: string | null): SaveReaction => ({ phase: "ready", outcome: why ? "link_with_why" : "link_only", link: { save: FIRST, why, keptPromise: true }, ask: null });

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.mocked(fetchSaveReaction).mockReset(); vi.mocked(markReactionSaid).mockClear(); DRAWING.making = false;
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await act(async () => { await Promise.resolve(); }); };
const line = () => host.querySelector("[data-line]")?.textContent ?? null;
const row = () => host.querySelector("[data-linked-save]");

it("an opened save shows the same link as any earlier save: the payoff is the moment's alone", async () => {
  vi.mocked(fetchSaveReaction).mockResolvedValue(kept(null));
  await act(async () => root.render(<SaveBecame id="now" profileId="p1" locale="ko-KR" onOpen={() => {}} />));
  await settle();
  expect(row()).not.toBeNull();
  expect(row()?.className).toBe("waka-list-row waka-linked-save");
  expect(line()).toBeNull();
  expect(vi.mocked(markReactionSaid)).not.toHaveBeenCalled();
});

it.each([["ko-KR", "그림으로 그려 볼게요."], ["en-US", "Let me try drawing it."]] as const)("while its drawing is made, an opened save says what the lights are for, and not that it looks for another (%s)", async (locale, words) => {
  DRAWING.making = true;
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: "none" });
  await act(async () => root.render(<SaveBecame id="now" profileId="p1" locale={locale} onOpen={() => {}} pictures={{}} />));
  await settle();
  const waits = host.querySelector(".waka-saved-looking")!;
  expect([waits.getAttribute("role"), waits.textContent]).toEqual(["status", words]);
  expect(waits.querySelectorAll(".chat-thinking-dots i")).toHaveLength(3);
  expect(waits.querySelector(".sr-only"), "the reason is for a screen reader only again").toBeNull();
});

it("its next question is never its line said again", async () => {
  const thought = "Leaving the party before the last song, again.";
  for (const [asks, label] of [[["Why leave the party before the last song?", "Who would I stay for?"], "Who would I stay for?"], [["Leaving a party before the last song again?"], "Tell me more"]] as const) {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: "ready", thought, asks: [...asks], ask: null });
    const pressed: (string | null)[] = [];
    await act(async () => root.render(<SaveBecame key={label} id={label} profileId="p1" locale="en-US" onOpen={() => {}} pictures={{ ask: (_, question) => pressed.push(question) }} />));
    await settle();
    const next = host.querySelector<HTMLButtonElement>(".waka-drawing-ask")!;
    expect(next.textContent).toBe(label);
    act(() => next.click());
    /* a question they see is theirs; "Tell me more" says nothing for them (2026-12-28) */
    expect(pressed).toEqual([asks.find(ask => ask === label) ?? null]);
  }
});
