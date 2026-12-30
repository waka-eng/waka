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
 * went with its three cases; home's bubble carries them.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The HTTP calls only, in `lib/api`: the
 * reaction read, the two reports (`markReactionSaid`, `markLinkOpened`) and
 * the reads an opened save makes; `lib/api/cohorts` answers that the person
 * is in no cohort.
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

const FIRST = { id: "first", words: "작은 팀이 더 빨리 배운다, small teams", photoId: null, savedAt: new Date(Date.now() - 9 * 86_400_000).toISOString() };
const WHY = "셋이서 만든 앱도 작은 팀도 그냥 물어보면 되는 크기예요.";
const kept = (why: string | null): SaveReaction => ({ phase: "ready", outcome: why ? "link_with_why" : "link_only", link: { save: FIRST, why, keptPromise: true }, ask: null });

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.mocked(fetchSaveReaction).mockReset(); vi.mocked(markReactionSaid).mockClear();
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await act(async () => { await Promise.resolve(); }); };
const line = () => host.querySelector("[data-line]")?.textContent ?? null;
const row = () => host.querySelector("[data-linked-save]");

it("an opened save shows the same link as any earlier save: the payoff is the moment's alone", async () => {
  vi.mocked(fetchSaveReaction).mockResolvedValue(kept(null));
  await act(async () => root.render(<SaveBecame id="now" profileId="p1" locale="ko-KR" onOpen={() => {}} />));
  await settle();
  /* With no line why there is no reason to show it: it stands with the close ones, one press away (2026-12-30). */
  expect(row()).toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>(".waka-became-near")!.click());
  expect(row()?.className).toBe("waka-list-row waka-linked-save");
  expect(line()).toBeNull();
  expect(vi.mocked(markReactionSaid)).not.toHaveBeenCalled();
});

/* REPLACES 2026-12-28 "while its drawing is made, an opened save says what the
   lights are for": no drawing is made (founder, 2026-12-29), so with nothing
   to say nothing stands there. */
it.each(["ko-KR", "en-US"] as const)("with nothing to say, an opened save says nothing and waits for nothing (%s)", async (locale) => {
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: "none" });
  await act(async () => root.render(<SaveBecame id="now" profileId="p1" locale={locale} onOpen={() => {}} onAsk={() => {}} />));
  await settle();
  expect(host.innerHTML).toBe("");
});

it("what they might ask next goes into the talk with WAKA's sentence, and is never that sentence said again", async () => {
  const thought = "Leaving the party before the last song, again.";
  for (const [asks, goes] of [[["Why leave the party before the last song?", "Who would I stay for?"], ["Who would I stay for?"]], [["Leaving a party before the last song again?"], []]] as const) {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: "ready", thought, asks: [...asks], ask: null });
    const pressed: unknown[] = [];
    await act(async () => root.render(<SaveBecame key={goes.length} id={`m${goes.length}`} profileId="p1" locale="en-US" onOpen={() => {}} onAsk={(...told) => pressed.push(told)} />));
    await settle();
    act(() => host.querySelector<HTMLButtonElement>(".jar-char-bubble-door")!.click());
    const more = host.querySelector<HTMLButtonElement>(".waka-became-part .jar-char-bubble-act")!;
    expect(more.textContent).toBe("Tell me more");
    act(() => more.click());
    expect(pressed).toEqual([[thought, goes]]);
  }
});
