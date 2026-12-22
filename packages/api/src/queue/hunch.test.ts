/** A HUNCH'S PROMPT AND ITS PARSER (insight goal, phase 3, 2026-11-26).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the request builders and
 * parsers are pure. */
import { describe, expect, it } from "vitest";
import { ModelDidNotAnswerError, type HunchInput } from "../lib/model-provider.js";
import { buildHunchRequest, buildSignalExtractionRequest, parseHunch, buildReflectionQuestionRequest } from "./gemini.js";

const input: HunchInput = {
  preferredLocale: "en-US",
  saves: [
    { id: "walk", text: "Walked home the long way to hear the river.", prompt: null },
    { id: "quit", text: "My friend asked why I still work somewhere that makes me small.", prompt: "Tell me about a conversation you keep thinking about" },
  ],
  declined: [{ body: "You want to leave. Am I close?", correction: "It is about room to grow." }],
};

describe("the hunch request", () => {
  it("offers each save by id, with the question it answered fenced as context, and what was declined", () => {
    const request = buildHunchRequest(input);
    const prompt = request.contents[0]!.parts[0]!.text;
    expect(prompt).toContain("save walk");
    expect(prompt).toContain("Tell me about a conversation you keep thinking about");
    expect(prompt).toContain("It is about room to grow.");
    const system = request.systemInstruction!.parts[0]!.text;
    // No forced "Am I close?" suffix since 2026-11-28: a claim alone, or a claim and a short question.
    expect(system).not.toMatch(/ends with exactly/);
    expect(system).toMatch(/No question/);
    expect(system).toMatch(/Never describe a single save/);
    expect(system).toMatch(/Join saves ONLY when they are listed together/);
    expect(system).toMatch(/Time is never a reason/);
    expect(prompt).toContain("No saves belong together yet");
    expect(system).toMatch(/Name what is unusual about choosing to keep a save/);
    expect(system).toMatch(/Never a trait that would fit anyone/);
    expect(system).toMatch(/must honour what they said instead/);
    expect(system).toMatch(/Not this \(it restates one save\)/);
    expect(system).toContain('니다');
  });
  it("reads up to ten rendered saves, dates included, instead of bare text", () => {
    const many: HunchInput = { ...input, saves: Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, text: "", prompt: null,
      material: `saved 2026-11-${String(i + 1).padStart(2, "0")} · image\nimage shows: a bench ${i}` })) };
    const prompt = buildHunchRequest(many).contents[0]!.parts[0]!.text;
    expect(prompt).toContain("<<<save s9>>>\nsaved 2026-11-10 · image\nimage shows: a bench 9");
    expect(prompt).not.toContain("save s10");
  });
});

describe("parsing a hunch", () => {
  it("keeps a particular claim, citing only offered saves", () => {
    expect(parseHunch({ hunch: "You keep choosing room to grow over the safe desk.", inspirationIds: ["quit", "invented"] }, input))
      .toEqual({ hunch: "You keep choosing room to grow over the safe desk.", inspirationIds: ["quit"] });
  });
  /* Founder, 2026-12-22, of hunches that joined unrelated saves with "yet"
     and "a day after", ending on a question: "stupid". */
  it("joins two saves only when a signal already holds them together, and never asks or reads cause into timing", () => {
    const joined = { hunch: "You walk the long way home and stay where you feel small.", inspirationIds: ["walk", "quit"] };
    expect(() => parseHunch(joined, input)).toThrow(ModelDidNotAnswerError);
    expect(parseHunch(joined, { ...input, kin: [{ statement: "Choosing the longer way", saveIds: ["walk", "quit"] }] }).hunch).toBe(joined.hunch);
    for (const hunch of [
      "You kept the river walk. Is the long way where you think?",
      "You kept a countdown a day after writing about the river walk.",
      "It is less about the river and more about the walk home.",
      "강 소리를 들으려고 먼 길로 돌아가요. 맞아요?",
      "다음 날 강가 산책을 남겼어요.",
    ]) expect(() => parseHunch({ hunch, inspirationIds: ["walk"] }, input), hunch).toThrow(ModelDidNotAnswerError);
    const request = buildHunchRequest({ ...input, kin: [{ statement: "Choosing the longer way", saveIds: ["walk", "quit"] }] }).contents[0]!.parts[0]!.text;
    expect(request).toContain("Choosing the longer way");
    expect(request).toContain("saves: walk, quit");
  });
  it("refuses a line that cites nothing real, uses a dash or a stock phrase, breaks the Korean rule, or repeats a declined line", () => {
    for (const payload of [
      { hunch: "These saves suggest you want room to grow.", inspirationIds: ["quit"] },
      { hunch: "You keep choosing room to grow.", inspirationIds: ["invented"] },
      { hunch: "Room to grow — not leaving.", inspirationIds: ["quit"] },
      { hunch: "You want to leave. Am I close?", inspirationIds: ["quit"] },
    ]) expect(() => parseHunch(payload, input)).toThrow(ModelDidNotAnswerError);
    const korean: HunchInput = { ...input, preferredLocale: "ko-KR" };
    expect(() => parseHunch({ hunch: "강가로 돌아가는 길을 고르는 사람입니다.", inspirationIds: ["walk"] }, korean)).toThrow(ModelDidNotAnswerError);
    expect(() => parseHunch({ hunch: "당신은 먼 길로 돌아가는 걸 좋아해요.", inspirationIds: ["walk"] }, korean)).toThrow(ModelDidNotAnswerError);
    expect(parseHunch({ hunch: "강 소리를 들으려고 먼 길로 돌아가요.", inspirationIds: ["walk"] }, korean).hunch).toBe("강 소리를 들으려고 먼 길로 돌아가요.");
  });
});

/* Founder, 2026-12-22: a review card read "그 대화에 한국어가 더 많이
   들리기를 바라며…": "that conversation", which only the capture named. */
describe("a statement stands alone on its card", () => {
  it("forbids pointing at what only the capture names", () => {
    const system = buildSignalExtractionRequest({ profileId: "p", preferredLocale: "ko-KR",
      inspiration: { id: "q", text: "x", source: "app", createdAt: new Date(0), prompt: null },
      reflections: [], attachments: [], relatedInspirations: [], existingCategories: [], existingStatements: [] } as never).systemInstruction!.parts[0]!.text;
    expect(system).toMatch(/never "that\s+conversation"/);
    expect(system).toContain("그 대화");
    expect(system).toMatch(/meets this\s+sentence alone on a card/);
  });
});

describe("an answer keeps its question", () => {
  it("shows a save's question to signal extraction and to the reflection question, as context", () => {
    const extraction = buildSignalExtractionRequest({ profileId: "p", preferredLocale: "en-US",
      inspiration: { id: "quit", text: "My friend asked why I stay.", source: "app", createdAt: new Date(0), prompt: "Tell me about a conversation you keep thinking about" },
      reflections: [], attachments: [], relatedInspirations: [], existingCategories: [], existingStatements: [] } as never).contents[0]!.parts[0]!.text;
    expect(extraction).toContain("answers this question WAKA asked");
    expect(extraction).toContain("Tell me about a conversation you keep thinking about");
    const reflection = buildReflectionQuestionRequest({ preferredLocale: "en-US", inspirationText: "My friend asked why I stay.",
      inspirationPrompt: "Tell me about a conversation you keep thinking about", reflections: [] }).contents[0]!.parts[0]!.text;
    expect(reflection).toContain("Tell me about a conversation you keep thinking about");
  });
});
