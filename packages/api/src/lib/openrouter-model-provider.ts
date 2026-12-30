/**
 * Binds the provider interface to OpenRouter — one prompt, two roads.
 *
 * Every task reuses the INCUMBENT's prompt builder and parser from
 * queue/gemini.ts, verbatim: the builders return Gemini-shaped requests, and
 * this module translates that shape (system instruction, user parts, the
 * response schema's UPPERCASE type dialect) into an OpenAI-shaped chat call.
 * So the fences, the judge's austerity, the whole-artifact rule — all of it
 * is written once and cannot drift between providers; what changes per road
 * is transport and model id, nothing else.
 *
 * Model selection: the synthesize model (Terra by default) for Top of Mind
 * synthesis, and for its review and judge unless WAKA_MODEL_TOP_OF_MIND_REVIEW
 * says otherwise; DeepSeek V4.1 Flash 1017
 * for the other text tasks. Overridable per task by env so an eval can move
 * one task without moving the rest:
 *
 *   WAKA_MODEL_EXTRACT · WAKA_MODEL_JUDGE · WAKA_MODEL_SYNTHESIZE
 *   WAKA_MODEL_TOP_OF_MIND_REVIEW
 *   WAKA_MODEL_PRINCIPLES · WAKA_MODEL_PRINCIPLE_JUDGE · WAKA_MODEL_ROUTE
 *   WAKA_MODEL_SUPPORT · WAKA_MODEL_REFLECT · WAKA_MODEL_CHAT
 *
 * Embeddings use the separate policy-bound Embedding2 adapter.
 */
import {
  buildDeclarationRouteRequest,
  buildPrincipleDistillRequest,
  buildPrincipleGroundingRequest,
  parsePrincipleGrounding,
  buildPrincipleRelationRequest,
  buildReflectionQuestionRequest,
  buildHunchRequest, buildWeekReadingRequest, parseWeekReading, buildPodStepRequest, parsePodStep, buildTonightLineRequest, parseTonightLine,
  parseHunchDrafts,
  buildSaveReactionRequest,
  parseSaveReaction,
  buildTwinRelationRequest,
  parseTwinRelation,
  buildReviewQuestionRequest,
  buildConversationReplyRequest,
  buildConversationOpenerRequest,
  parseConversationOpener,
  buildNextQuestionsRequest,
  parseNextQuestions,
  parseConversationReply,
  buildReviewAnswerDerivationRequest,
  buildSignalExtractionRequest,
  buildSignalSupportRequest,
  buildSignalMatchJudgementRequest,
  buildTopOfMindSynthesisRequest,
  parseDeclarationRoute,
  parseDistilledPrinciples,
  parsePrincipleRelation,
  parseReflectionQuestion,
  parseReviewQuestion,
  parseReviewAnswerDerivation,
  parseSignalCandidates,
  parseSignalSupport,
  parseSignalMatchJudgement,
  parseTopOfMindSynthesis,
  buildTopOfMindReviewRequest,
  parseTopOfMindReview,
  buildTopOfMindComparisonRequest,
  applyTopOfMindComparison,
  buildTopOfMindJudgeRequest,
  parseTopOfMindJudge,
} from "../queue/gemini.js";
import {
  DeclarationNotConsideredError,
  CONVERSATION_REPLY_OUTPUT_TOKENS,
  MODEL_DECLINED,
  ModelDidNotAnswerError,
  type ModelProvider,
} from "./model-provider.js";
import {
  callOpenRouter,
  OPENROUTER_GENERATION_MODEL,
  OPENROUTER_TOP_OF_MIND_MODEL,
  OPENROUTER_MAX_OUTPUT_TOKENS,
  type OpenRouterChatRequest,
} from "./openrouter-http.js";
import {gptCapabilities} from './model-routing.js';

import {buildAskedAnswerRequest,parseAskedAnswer} from './asked-before-request.js';
import {buildBroadcastExtractionRequest,parseBroadcastExtractionResponse} from './broadcast-extraction.js';
import {toJsonSchema,type GeminiShapedRequest} from './generation-schema.js';

export function toChatRequest(
  request: GeminiShapedRequest,
  model: string,
  schemaName: string,
  strict = false,
): OpenRouterChatRequest {
  const system = (request.systemInstruction?.parts ?? [])
    .map((p) => p.text)
    .join("\n")
    .trim();
  const user = request.contents
    .flatMap((c) => c.parts.map((p) => p.text))
    .join("\n")
    .trim();
  const schema = request.generationConfig.responseSchema;
  const messages: OpenRouterChatRequest["messages"] = [];
  if (system) messages.push({ role: "system", content: system });
  messages.push({ role: "user", content: user });
  return {
    model,
    messages,
    temperature: request.generationConfig.temperature ?? 0,
    max_tokens: request.generationConfig.maxOutputTokens ?? OPENROUTER_MAX_OUTPUT_TOKENS,
    reasoning: { enabled: false },
    response_format: schema
      ? { type: "json_schema", json_schema: { name: schemaName, schema: toJsonSchema(schema, strict), ...(strict ? { strict: true } : {}) } }
      : { type: "json_object" },
  };
}

function modelFor(envName: string, fallback = OPENROUTER_GENERATION_MODEL): string {
  const fromEnv = process.env[envName]?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : fallback;
}

/* The reviewer and the reading judge run on the strongest configured reading
   model (insight goal, 2026-11-28): a cheaper model deciding what a stronger
   one may publish was the bottleneck. An explicit review setting still wins. */
const strongReadingModel = () => modelFor('WAKA_MODEL_SYNTHESIZE', OPENROUTER_TOP_OF_MIND_MODEL);

function topOfMindRequest(request: GeminiShapedRequest, envName: string, schemaName: string, effort: 'low' | 'medium' = 'medium'): OpenRouterChatRequest {
  const model = modelFor(envName, envName === 'WAKA_MODEL_TOP_OF_MIND_REVIEW' ? strongReadingModel() : OPENROUTER_TOP_OF_MIND_MODEL);
  const capabilities=gptCapabilities(model,effort==='medium');
  const chat = toChatRequest(request, model, schemaName, capabilities?.strictSchema??false);
  if (capabilities) {
    chat.reasoning = { effort, exclude: true };
    delete chat.temperature;
  }
  return chat;
}

async function ask(
  build: () => unknown,
  label: string,
  envName: string,
  schemaName: string,
): Promise<unknown | null> {
  const request = build() as GeminiShapedRequest;
  return callOpenRouter(toChatRequest(request, modelFor(envName), schemaName), label);
}

export function createOpenRouterModelProvider(): ModelProvider {
  /** One chat turn (a reply, or the opening question) on the chat route. */
  const chatTurn=(built:Parameters<typeof toChatRequest>[0])=>{
    const request=toChatRequest(built,modelFor('WAKA_MODEL_CHAT'),'conversation_reply');
    // The pinned route returned truncated strings/decoder errors for this
    // schema in the M8 baseline. Ask for JSON structure only; the same strict
    // application parser still enforces every field, bound and citation.
    request.response_format={type:'json_object'};
    // This candidate endpoint refuses reasoning.enabled=false. Keep its
    // minimum effort inside the same total completion-token request cap.
    if(request.model==='google/gemini-3.8-flash')request.reasoning={effort:'low',exclude:true};
    request.max_tokens=CONVERSATION_REPLY_OUTPUT_TOKENS;
    return request;
  };
  return {
    name: "openrouter",
    async reviewTopOfMind(input) {
      const payload = await callOpenRouter(topOfMindRequest(buildTopOfMindReviewRequest(input),
        'WAKA_MODEL_TOP_OF_MIND_REVIEW', 'top_of_mind_review', 'low'), 'top-of-mind review');
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError('top-of-mind review');
      const reviewed = parseTopOfMindReview(payload);
      if (!input.comparison) return reviewed;
      const compared = await ask(() => buildTopOfMindComparisonRequest(input, reviewed), 'top-of-mind comparison', 'WAKA_MODEL_JUDGE', 'top_of_mind_comparison');
      return applyTopOfMindComparison(input, reviewed, compared);
    },
    async judgeTopOfMindCandidates(input) {
      const payload = await callOpenRouter(topOfMindRequest(buildTopOfMindJudgeRequest(input),
        'WAKA_MODEL_TOP_OF_MIND_REVIEW', 'top_of_mind_judge', 'low'), 'top-of-mind judge');
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError('top-of-mind judge');
      return parseTopOfMindJudge(payload, input);
    },
    async answerConversation(input){
      const payload=await callOpenRouter(chatTurn(buildConversationReplyRequest(input)),'conversation reply');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('conversation reply');return parseConversationReply(payload,input);
    },
    /* The opening question: the chat route and its cost line, the same cap. */
    async askNextQuestions(input){
      const payload=await callOpenRouter(chatTurn(buildNextQuestionsRequest(input)),'next questions');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('next questions');return parseNextQuestions(payload);
    },
    async openConversation(input){
      const payload=await callOpenRouter(chatTurn(buildConversationOpenerRequest(input)),'conversation opener');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('conversation opener');return parseConversationOpener(payload);
    },
    async deriveReviewAnswer(input){
      const payload=await ask(()=>buildReviewAnswerDerivationRequest(input),'review derivation','WAKA_MODEL_EXTRACT','review_derivation');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('review derivation');return parseReviewAnswerDerivation(payload,input);
    },
    async askReviewQuestion(input){
      const payload=await ask(()=>buildReviewQuestionRequest(input),'review question','WAKA_MODEL_REFLECT','review_question');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('review question');
      return parseReviewQuestion(payload,input);
    },
    async writeHunch(input) {
      // The hunch is a first reading: the strong (synthesize) route since 2026-11-28.
      const payload = await callOpenRouter(topOfMindRequest(buildHunchRequest(input), 'WAKA_MODEL_SYNTHESIZE', 'hunch'), "hunch");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("hunch");
      return parseHunchDrafts(payload, input);
    },
    async writeWeekReading(input) {
      // The week's reading is a hunch over the whole week: same route, cost line and gates.
      const payload = await callOpenRouter(topOfMindRequest(buildWeekReadingRequest(input), 'WAKA_MODEL_SYNTHESIZE', 'hunch'), "hunch");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("week reading");
      return parseWeekReading(payload, input);
    },
    async writePodStep(input) {
      // The pod's step: the same route and cost line as a hunch.
      const payload = await callOpenRouter(topOfMindRequest(buildPodStepRequest(input), 'WAKA_MODEL_SYNTHESIZE', 'hunch'), "hunch");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("pod step");
      return parsePodStep(payload, input);
    },
    async writeTonightLine(input) {
      // Tonight's line: the creature's line after a save, over a day; same route.
      const payload = await ask(() => buildTonightLineRequest(input), "tonight line", "WAKA_MODEL_REFLECT", "tonight_line");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("tonight line");
      return parseTonightLine(payload);
    },
    async reactToSave(input) {
      const payload = await ask(() => buildSaveReactionRequest(input), "save reaction", "WAKA_MODEL_REFLECT", "save_reaction");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("save reaction");
      return parseSaveReaction(payload);
    },
    async answerAsked(input) {
      const payload = await ask(() => buildAskedAnswerRequest(input), "asked answer", "WAKA_MODEL_REFLECT", "asked_answer");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("asked answer");
      return parseAskedAnswer(payload);
    },
    async relateTwin(input) {
      const payload = await ask(() => buildTwinRelationRequest(input), "twin relation", "WAKA_MODEL_REFLECT", "twin_relation");
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("twin relation");
      return parseTwinRelation(payload, input);
    },
    async askReflectionQuestion(input) {
      const payload = await ask(
        () => buildReflectionQuestionRequest(input),
        "reflection follow-up",
        "WAKA_MODEL_REFLECT",
        "reflection_question",
      );
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("reflection follow-up");
      return parseReflectionQuestion(payload, input);
    },
    async extractSignalCandidates(input) {
      const hasMaterial =
        input.inspiration.text.trim().length > 0 ||
        input.reflections.length > 0 ||
        input.attachments.length > 0;
      if (!hasMaterial) return { statements: [], category: null };
      const payload = await ask(
        () => buildSignalExtractionRequest(input),
        "signal extraction",
        "WAKA_MODEL_EXTRACT",
        "signal_candidates",
      );
      if (payload === MODEL_DECLINED) return { statements: [], category: null, tender: true };
      if (payload === null) throw new ModelDidNotAnswerError("signal extraction");
      return parseSignalCandidates(payload, input);
    },
    async judgeSignalMatch(input) {
      const payload = await ask(
        () => buildSignalMatchJudgementRequest(input),
        "signal match judgement",
        "WAKA_MODEL_JUDGE",
        "signal_match",
      );
      return parseSignalMatchJudgement(payload, input.alternativeStatement !== undefined);
    },
    async assessSignalSupport(input) {
      const payload = await ask(
        () => buildSignalSupportRequest(input),
        "signal support assessment",
        "WAKA_MODEL_SUPPORT",
        "signal_support",
      );
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("signal support assessment");
      return parseSignalSupport(payload);
    },
    async synthesizeTopOfMind(input) {
      const request = topOfMindRequest(buildTopOfMindSynthesisRequest(input), 'WAKA_MODEL_SYNTHESIZE', 'top_of_mind');
      const payload = await callOpenRouter(request, 'top-of-mind synthesis');
      if (payload === null || payload === MODEL_DECLINED) {
        /* same loudness as the incumbent: an unusable synthesis must not be
           recorded as "nothing changed" */
        throw new Error("OpenRouter top-of-mind synthesis returned no usable artifact");
      }
      return parseTopOfMindSynthesis(payload);
    },
    async distillPrinciples(input) {
      const payload = await ask(
        () => buildPrincipleDistillRequest(input),
        "principle distillation",
        "WAKA_MODEL_PRINCIPLES",
        "principles",
      );
      if (payload === MODEL_DECLINED) return { candidates: [] };
      if (payload === null) throw new ModelDidNotAnswerError("principle distillation");
      return parseDistilledPrinciples(payload,input);
    },
    async judgePrincipleRelation(input) {
      const payload = await ask(
        () => buildPrincipleRelationRequest(input),
        "principle relation judgement",
        "WAKA_MODEL_PRINCIPLE_JUDGE",
        "principle_relation",
      );
      if (payload === null || payload === MODEL_DECLINED) throw new ModelDidNotAnswerError("principle relation judgement");
      return parsePrincipleRelation(payload,input);
    },
    async assessPrincipleGrounding(input) {
      const payload=await ask(()=>buildPrincipleGroundingRequest(input),'principle grounding','WAKA_MODEL_PRINCIPLES','principle_grounding');
      if(payload===null||payload===MODEL_DECLINED)throw new ModelDidNotAnswerError('principle grounding');
      return parsePrincipleGrounding(payload,input);
    },
    async routeDeclaration(input) {
      const payload = await ask(
        () => buildDeclarationRouteRequest(input),
        "declaration routing",
        "WAKA_MODEL_ROUTE",
        "declaration_route",
      );
      if (payload === null || payload === MODEL_DECLINED) {
        throw new DeclarationNotConsideredError(
          "declaration routing returned no usable verdict",
        );
      }
      return parseDeclarationRoute(payload);
    },
    async extractBroadcastCards(input, options) {
      const model = modelFor("WAKA_MODEL_EXTRACT");
      const caps = gptCapabilities(model);
      const base = toChatRequest(
        buildBroadcastExtractionRequest(input),
        model,
        "broadcast_extraction",
        Boolean(caps?.strictSchema),
      );
      const request = caps
        ? { ...base, temperature: undefined, reasoning: { effort: caps.effort } }
        : base;
      const payload = await callOpenRouter(request, "broadcast card extraction", {
        signal: options?.signal,
        requireStop: true,
      });
      if (payload === null || payload === MODEL_DECLINED) {
        throw new ModelDidNotAnswerError("broadcast card extraction");
      }
      return parseBroadcastExtractionResponse(payload);
    },
  };
}
