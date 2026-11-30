// @vitest-environment jsdom
/**
 * THE INTRODUCTIONS HOOK, KEPT FRESH AND KEYED ON THE PERSON (code review of
 * design/introductions, 2026-11-27).
 *
 * After Send it keeps reading for a minute (the other side may say hello),
 * and when the signed-in profile changes it starts from nothing and drops a
 * read that was asked for the previous person. The preview and the chat are
 * local views over the server's own stages and close when it moves on.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s introduction verbs,
 * the only network the hook has. The hook is the shipped one, mounted in a
 * bare component.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { answerIntroduction, fetchIntroductions, previewIntroduction, sayIntroductionHello, type ApiIntroductionState } from "../src/lib/api";
import { useIntroductions, type Introductions } from "../src/lib/introductions";

vi.mock("../src/lib/api", () => ({
  fetchIntroductions: vi.fn(),
  setIntroductionConsent: vi.fn(async () => undefined),
  sayIntroductionHello: vi.fn(async () => ({ id: "i1", stage: "waiting" })),
  previewIntroduction: vi.fn(async () => ({ line: "You're both drawn to music." })),
  answerIntroduction: vi.fn(async () => ({ id: "i1", stage: "ended", by: "you", off: false, shared: false })),
  endIntroduction: vi.fn(async () => ({ id: "i1", stage: "ended", by: "you", off: false, shared: false })),
  dismissIntroduction: vi.fn(async () => undefined),
  fetchIntroductionMessages: vi.fn(async () => []),
  sendIntroductionMessage: vi.fn(),
}));

const state = (over: Partial<ApiIntroductionState>): ApiIntroductionState =>
  ({ available: true, consent: { enabled: true, answered: true }, offerConsent: false, introduction: null, ...over });

let host: HTMLDivElement, root: Root, seen: Introductions | null = null;
function Probe({ profileId }: { profileId: string | null }) { seen = useIntroductions(profileId); return null; }
const mount = async (profileId: string | null) => { await act(async () => root.render(<Probe profileId={profileId} />)); };
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  vi.mocked(previewIntroduction).mockClear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.mocked(fetchIntroductions).mockReset();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host); seen = null;
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it("says hello without asking for anything, previews only once both said hello, and keeps reading after Send", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "visit" } }));
  await mount("p1"); await flush();
  expect(seen?.stage).toBe("visit");
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "waiting" } }));
  await act(async () => seen!.sayHello()); await flush();
  expect(vi.mocked(sayIntroductionHello)).toHaveBeenCalledWith("i1");
  expect(seen?.stage).toBe("waiting");
  await act(async () => seen!.openPreview()); await flush();
  expect(vi.mocked(previewIntroduction), "a preview on one hello").not.toHaveBeenCalled();
  expect(seen?.line).toBeNull();
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "ready" } }));
  await flush(5_000);
  expect(seen?.stage).toBe("ready");
  await act(async () => seen!.openPreview()); await flush();
  expect(vi.mocked(previewIntroduction)).toHaveBeenCalledWith("i1");
  expect(seen?.stage).toBe("preview");
  expect(seen?.line).toBe("You're both drawn to music.");
  vi.mocked(answerIntroduction).mockResolvedValueOnce({ id: "i1", stage: "sent" });
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "sent" } }));
  await act(async () => seen!.send()); await flush();
  expect(vi.mocked(answerIntroduction)).toHaveBeenCalledWith("i1", "yes", "You're both drawn to music.");
  expect(seen?.stage).toBe("sent");
  expect(seen?.line, "nothing of the line on one approval").toBeNull();
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "shared", line: "You're both drawn to music." } }));
  await flush(5_000);
  expect(seen?.stage).toBe("shared");
});

it("closes the chat when the other side ends it", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "shared", line: null } }));
  await mount("p1"); await flush();
  await act(async () => seen!.startChat()); await flush();
  expect(seen?.stage).toBe("chat");
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "ended", by: "them", off: false, shared: true } }));
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await flush();
  expect(seen?.stage).toBe("ended");
  expect(seen?.ended).toEqual({ by: "them", off: false, shared: true });
});

it("starts from nothing for a new profile, and drops a read asked for the previous one", async () => {
  let release: (value: ApiIntroductionState) => void = () => undefined;
  vi.mocked(fetchIntroductions).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  await mount("p1");
  vi.mocked(fetchIntroductions).mockResolvedValue(state({}));
  await mount("p2"); await flush();
  await act(async () => release(state({ introduction: { id: "theirs", stage: "shared", line: "theirs" } })));
  await flush();
  expect(seen?.stage, "the previous person's introduction showed for the next").toBeNull();
  expect(seen?.line).toBeNull();
});

it("does nothing at all without the session's own profile", async () => {
  await mount(null); await flush(10_000);
  expect(vi.mocked(fetchIntroductions)).not.toHaveBeenCalled();
  expect(seen?.stage).toBeNull();
});

it("drops a read that was in flight when the person pressed Not now, so the visit never comes back", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "visit" } }));
  await mount("p1"); await flush();
  expect(seen?.stage).toBe("visit");
  let release: (value: ApiIntroductionState) => void = () => undefined;
  vi.mocked(fetchIntroductions).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
  const reads = vi.mocked(fetchIntroductions).mock.calls.length;
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(vi.mocked(fetchIntroductions).mock.calls.length, "the in-flight read never started").toBe(reads + 1);
  vi.mocked(fetchIntroductions).mockResolvedValue(state({}));
  await act(async () => seen!.notNow()); await flush();
  expect(vi.mocked(answerIntroduction)).toHaveBeenCalledWith("i1", "no");
  await act(async () => release(state({ introduction: { id: "i1", stage: "visit" } })));
  await flush();
  expect(seen?.stage, "a stale read brought the visit back").toBe("ended");
});

it("while waiting on the other side, reads again gently, so their hello arrives without a reload", async () => {
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "waiting" } }));
  await mount("p1"); await flush();
  await flush(61_000);
  expect(seen?.stage).toBe("waiting");
  const before = vi.mocked(fetchIntroductions).mock.calls.length;
  vi.mocked(fetchIntroductions).mockResolvedValue(state({ introduction: { id: "i1", stage: "ready" } }));
  await flush(45_000);
  expect(vi.mocked(fetchIntroductions).mock.calls.length).toBeGreaterThan(before);
  expect(seen?.stage).toBe("ready");
});
