// @vitest-environment jsdom
/**
 * THE PROMISE KEPT, on the week page and never on an opened save (founder,
 * 2026-12-26: "i dont want to kill those expectations and anticipation with
 * nothing found every time").
 *
 * A save that was the first of its kind was told it would be kept close.
 * When a later save links back to it, the moment after that save shows the
 * earlier save lit, with the one line that answers the promise when no why
 * stands, in both languages. The moment reports what it came to once, so the
 * server keeps it on the save. An opened save (`SaveBecame`) shows the same
 * link as an ordinary earlier save: the payoff is a moment, not a mark.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The HTTP calls only, in `lib/api`: the
 * reaction read, the two reports (`markReactionSaid`, `markLinkOpened`) and
 * the reads an opened save makes; `lib/api/cohorts` answers that the person
 * is in no cohort. What is under test is what the components draw and which
 * reports they send. Words mix Korean and English.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SaveBecame, SavedMoment } from "../src/components/SaveBecame";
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
const moment = async (locale: "en-US" | "ko-KR", answer: SaveReaction) => {
  vi.mocked(fetchSaveReaction).mockResolvedValue(answer);
  await act(async () => root.render(<SavedMoment id="now" profileId="p1" locale={locale} people={[]} onStands={() => {}} />));
  await settle();
};
const line = () => host.querySelector("[data-line]")?.textContent ?? null;
const row = () => host.querySelector("[data-linked-save]");

it("shows the save that was kept close lit, with the one line that answers the promise, in both languages", async () => {
  await moment("ko-KR", kept(null));
  expect(line()).toBe("전에 저장한 이것과 이어져요.");
  expect(row()?.classList.contains("waka-linked-save--lit")).toBe(true);
  expect(host.querySelectorAll("[data-linked-save]")).toHaveLength(1);
  expect(vi.mocked(markReactionSaid).mock.calls, "what the moment came to is reported once").toEqual([["now", { profile: "p1" }]]);
  await act(async () => root.render(<></>));
  await moment("en-US", kept(null));
  expect(line()).toBe("Something connects to this one now.");
});

it("with a why, the why is the only line and the light says the rest", async () => {
  await moment("ko-KR", kept(WHY));
  expect(host.querySelectorAll("[data-line]")).toHaveLength(1);
  expect(line()).toBe(WHY);
  expect(row()?.classList.contains("waka-linked-save--lit")).toBe(true);
});

it("an ordinary earlier save is not lit and gets no line, and a first of its kind is reported too", async () => {
  await moment("ko-KR", { phase: "none", outcome: "link_only", link: { save: FIRST, why: null } });
  expect(line()).toBeNull();
  expect(row()?.classList.contains("waka-linked-save--lit")).toBe(false);
  await act(async () => root.render(<></>));
  vi.mocked(markReactionSaid).mockClear();
  /* 2026-12-28: said once nothing is still being written, not the moment the check comes back. */
  await moment("ko-KR", { phase: "none", outcome: "first_of_kind", link: null });
  expect(host.querySelector("[data-first]")?.textContent).toBe("이런 건 처음이네요. 이어지는 게 생기면 알려 줄게요.");
  expect(vi.mocked(markReactionSaid).mock.calls).toEqual([["now", { profile: "p1" }]]);
});

it("an opened save shows the same link as any earlier save: the payoff is the moment's alone", async () => {
  vi.mocked(fetchSaveReaction).mockResolvedValue(kept(null));
  await act(async () => root.render(<SaveBecame id="now" profileId="p1" locale="ko-KR" onOpen={() => {}} />));
  await settle();
  expect(row()).not.toBeNull();
  expect(row()?.classList.contains("waka-linked-save--lit")).toBe(false);
  expect(line()).toBeNull();
  expect(vi.mocked(markReactionSaid)).not.toHaveBeenCalled();
});
