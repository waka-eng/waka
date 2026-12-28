/**
 * EVERY PROMPT THAT WRITES ABOUT THE PERSON CARRIES THE SENSITIVE-TRAIT RULE
 * (security review, 2026-12-27; `lib/sensitive-inference.ts`).
 *
 * A signal, a reading, a principle, a line after a save and a chat reply are
 * all sentences about who somebody is. None may conclude their health,
 * belief, politics, sexuality, origin, union membership or record: that is
 * sensitive information nobody consented to having inferred.
 *
 * The gate reads the prompt module off disk. Every request builder that
 * sends a system instruction is listed here as writing about the person, or
 * as only judging text somebody else wrote (a verdict, a score, a route). A
 * new builder fails until it is listed, and one listed as writing about the
 * person fails unless its instruction goes through `aboutThePerson`.
 *
 * NOT SHOWN HERE: that a model obeys the rule. No live run was made.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source and builds
 * one request from synthetic input.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { judgeSaveReaction, namesUnsaidTrait, plainEnough } from '../lib/save-reaction-gates.js';
import { aboutThePerson, SENSITIVE_INFERENCE_RULE } from '../lib/sensitive-inference.js';
import { buildSignalExtractionRequest } from './gemini.js';

const SOURCE = readFileSync(fileURLToPath(new URL('./gemini.ts', import.meta.url)), 'utf8');

type Kind = 'writes about the person' | 'judges only';
/** Every request builder with a system instruction, and what it does. */
const BUILDERS: Record<string, Kind> = {
  buildSignalExtractionRequest: 'writes about the person',
  buildTopOfMindSynthesisRequest: 'writes about the person',
  buildPrincipleDistillRequest: 'writes about the person',
  buildReflectionQuestionRequest: 'writes about the person',
  buildHunchRequest: 'writes about the person',
  buildWeekReadingRequest: 'writes about the person',
  buildPodStepRequest: 'writes about the person',
  buildSaveReactionRequest: 'writes about the person',
  buildTonightLineRequest: 'writes about the person',
  buildTwinRelationRequest: 'writes about the person',
  buildReviewQuestionRequest: 'writes about the person',
  buildConversationReplyRequest: 'writes about the person',
  buildConversationOpenerRequest: 'writes about the person',
  buildNextQuestionsRequest: 'writes about the person',
  buildReviewAnswerDerivationRequest: 'writes about the person',
  /* A verdict on a statement, a pair or a draft: nothing new is said of anyone. */
  buildSignalSupportRequest: 'judges only',
  buildSignalMatchJudgementRequest: 'judges only',
  buildTopOfMindReviewRequest: 'judges only',
  buildTopOfMindComparisonRequest: 'judges only',
  buildTopOfMindJudgeRequest: 'judges only',
  buildPrincipleGroundingRequest: 'judges only',
  buildPrincipleRelationRequest: 'judges only',
  buildDeclarationRouteRequest: 'judges only',
};

/** Each exported request builder's own text, up to the next top-level export. */
function builders(source: string): Array<{ name: string; body: string }> {
  const starts = [...source.matchAll(/^export function (build\w+Request)\(/gm)];
  return starts.map((match) => {
    const rest = source.slice(match.index + 1);
    const next = rest.search(/^export /m);
    return { name: match[1]!, body: next < 0 ? rest : rest.slice(0, next) };
  });
}
const WITH_INSTRUCTION = builders(SOURCE).filter(({ body }) => /systemInstruction\s*:/.test(body));
const WRAPPED = /systemInstruction\s*:\s*\{\s*parts\s*:\s*\[\s*\{\s*text\s*:\s*aboutThePerson\(/;

describe('prompts that write about the person', () => {
  it('lists every request builder that sends a system instruction', () => {
    expect(WITH_INSTRUCTION.map(({ name }) => name).sort()).toEqual(Object.keys(BUILDERS).sort());
  });

  it('carry the one shared rule, each of them', () => {
    const missing = WITH_INSTRUCTION
      .filter(({ name }) => BUILDERS[name] === 'writes about the person')
      .filter(({ body }) => !WRAPPED.test(body) || (body.match(/systemInstruction\s*:/g) ?? []).length !== 1)
      .map(({ name }) => name);
    expect(missing).toEqual([]);
  });

  it('send no instruction from anywhere but a listed builder', () => {
    /* One per builder, plus the request type's own field. */
    expect((SOURCE.match(/systemInstruction\s*:/g) ?? []).length).toBe(Object.keys(BUILDERS).length + 1);
  });

  it('put the rule in the text a model is actually sent', () => {
    const request = buildSignalExtractionRequest({
      profileId: 'p1', preferredLocale: 'en-US',
      inspiration: { id: 'i1', text: 'A thing I saved.', source: 'app', createdAt: new Date('2026-08-17T00:00:00.000Z') },
      reflections: [], attachments: [], existingCategories: [], existingStatements: [], relatedInspirations: [],
    });
    expect(request.systemInstruction.parts[0]!.text.endsWith(SENSITIVE_INFERENCE_RULE)).toBe(true);
  });

  it('name every category, and leave the person their own words', () => {
    for (const category of ['health', 'sexual orientation', 'political', 'religious', 'trade-union', 'ethnic', 'criminal record']) {
      expect(SENSITIVE_INFERENCE_RULE).toContain(category);
    }
    expect(SENSITIVE_INFERENCE_RULE).toMatch(/in their own words/);
    expect(aboutThePerson('Write one line.\n\n')).toBe(`Write one line.\n${SENSITIVE_INFERENCE_RULE}`);
  });
});

describe('the term gate on a line after a save', () => {
  const context = (ground: string) => ({ ground, recent: [], preferredLocale: 'en-US' as const });
  const judge = (line: string, ground: string, anchor = 'chair') => judgeSaveReaction({ line, anchor, connectsTo: [] }, context(ground));

  it('refuses a line that names a trait the save never said', () => {
    expect(judge('One chair, alone. Depression has a room like this.', 'A studio with one chair in it.')).toEqual({ refused: 'banned_word' });
    expect(namesUnsaidTrait('혼자 앉는 의자, 우울증 같아요.', '의자 하나뿐인 작업실.')).toBe(true);
    expect(plainEnough('Is that a religious habit?', 'A studio with one chair in it.')).toBe(false);
  });

  it('lets the person\'s own word be said back', () => {
    const ground = 'A studio with one chair in it. My depression is quieter there.';
    expect(judge('One chair, and the depression goes quiet.', ground)).toEqual({ line: 'One chair, and the depression goes quiet.', connectsTo: [] });
    expect(namesUnsaidTrait('우울증이 조용해지는 의자네요.', '의자 하나. 우울증이 조용해져요.')).toBe(false);
  });

  it('leaves ordinary words alone', () => {
    for (const line of ['One chair, by the hour. Small on purpose?', 'A conservative estimate of one chair.', '게이머의 의자네요.', '전과 같은 의자예요.']) {
      expect(namesUnsaidTrait(line, 'A studio with one chair in it.')).toBe(false);
    }
  });
});
