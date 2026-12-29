/** Task contracts shared by the direct generation providers. */
import {
  buildSignalExtractionRequest,parseSignalCandidates,buildSignalSupportRequest,parseSignalSupport,
  buildSignalMatchJudgementRequest,parseSignalMatchJudgement,buildTopOfMindSynthesisRequest,parseTopOfMindSynthesis,
  buildTopOfMindReviewRequest,parseTopOfMindReview,buildTopOfMindComparisonRequest,applyTopOfMindComparison,
  buildTopOfMindJudgeRequest,parseTopOfMindJudge,
  buildPrincipleDistillRequest,parseDistilledPrinciples,buildPrincipleGroundingRequest,parsePrincipleGrounding,
  buildPrincipleRelationRequest,parsePrincipleRelation,buildDeclarationRouteRequest,parseDeclarationRoute,
  buildReflectionQuestionRequest,parseReflectionQuestion,buildHunchRequest, buildWeekReadingRequest, parseWeekReading, buildPodStepRequest, parsePodStep, buildTonightLineRequest, parseTonightLine,parseHunchDrafts,buildSaveReactionRequest,parseSaveReaction,buildTwinRelationRequest,parseTwinRelation,buildReviewQuestionRequest,parseReviewQuestion,
  buildConversationReplyRequest,parseConversationReply,buildConversationOpenerRequest,parseConversationOpener,buildNextQuestionsRequest,parseNextQuestions,buildReviewAnswerDerivationRequest,parseReviewAnswerDerivation,
} from '../queue/gemini.js';
import {MODEL_DECLINED,ModelDidNotAnswerError,DeclarationNotConsideredError,type ModelProvider,type TopOfMindJudgeInput} from './model-provider.js';
import type {GenerationTask} from './model-routing.js';
import {buildAskedAnswerRequest,parseAskedAnswer} from './asked-before-request.js';
import { buildReportWriterRequest, parseReportDraft } from './report-writer-request.js';
import {buildSaveDrawingRequest,parseSaveDrawing} from './save-drawing-request.js';
import type {GeminiShapedRequest} from './generation-schema.js';
import {emitOperationalMetric} from './operational-metrics.js';
import {recordOperationalFault} from './operational-fault.js';

// The worker clears model bodies after publication. Keep only a closed outcome
// on the existing result event so an empty first review can be diagnosed.
type FirstPrincipleOutput = 'no_proposal' | 'invalid_candidate_list' | 'all_candidates_filtered' | 'candidates_parsed';

function firstPrincipleOutput(raw: unknown, parsed: { candidates: unknown[] }): FirstPrincipleOutput {
  if (parsed.candidates.length > 0) return 'candidates_parsed';
  if (!raw || typeof raw !== 'object' || !('candidates' in raw) || !Array.isArray(raw.candidates)) {
    return 'invalid_candidate_list';
  }
  return raw.candidates.length === 0 ? 'no_proposal' : 'all_candidates_filtered';
}

export function createDirectModelProvider(
  name: 'openai' | 'anthropic',
  configFor: (task: GenerationTask) => {model: string; effort: 'none' | 'low' | 'medium'},
  call: (task: GenerationTask, request: GeminiShapedRequest, schema: string, label: string) => Promise<unknown>,
  pinnedModel?: string,
): ModelProvider {
  async function ask<T>(task:GenerationTask,label:string,schema:string,request:GeminiShapedRequest,parse:(value:unknown)=>T,
    onDeclined?:()=>T, describeFirstOutput?:(raw:unknown,parsed:T)=>FirstPrincipleOutput):Promise<T>{
    const config=configFor(task);
    const stage=['development','dev','production','local','test'].includes(process.env.WAKA_STAGE??'')?process.env.WAKA_STAGE:'other';
    const result=(outcome:'accepted'|'declined'|'rejected',firstOutput?:FirstPrincipleOutput)=>emitOperationalMetric({event:'model_result',Stage:stage,Provider:name,
      task,model:config.model,reasoning:config.effort,outcome,...(firstOutput?{firstPrincipleOutput:firstOutput}:{})}); // No EMF, payloads, errors or identifiers.
    const payload=await call(task,request,schema,label);
    if(payload===MODEL_DECLINED){result('declined');if(onDeclined)return onDeclined();throw new ModelDidNotAnswerError(label);}
    if(payload===null){result('rejected');throw new ModelDidNotAnswerError(label);}
    try{
      const parsed=parse(payload);
      result('accepted',describeFirstOutput?.(payload,parsed));
      return parsed;
    }catch(error){result('rejected');recordOperationalFault('provider_failure');throw error;}
  }
  return {
    name,
    ...(pinnedModel ? { pinnedModel } : {}),
    answerConversation:input=>ask('chat','conversation reply','conversation_reply',buildConversationReplyRequest(input),value=>parseConversationReply(value,input)),
    askNextQuestions:input=>ask('chat','next questions','conversation_reply',buildNextQuestionsRequest(input),parseNextQuestions),
    openConversation:input=>ask('chat','conversation opener','conversation_reply',buildConversationOpenerRequest(input),parseConversationOpener),
    askReflectionQuestion:input=>ask('reflect','reflection follow-up','reflection_question',buildReflectionQuestionRequest(input),value=>parseReflectionQuestion(value,input)),
    writeHunch:input=>ask('synthesize','hunch','hunch',buildHunchRequest(input),value=>parseHunchDrafts(value,input)),
    // The week's reading is a hunch over the whole week: same route, cost line and gates.
    writeWeekReading:input=>ask('synthesize','week reading','hunch',buildWeekReadingRequest(input),value=>parseWeekReading(value,input)),
    // The pod's step: the same route and cost line as a hunch.
    writePodStep:input=>ask('synthesize','pod step','hunch',buildPodStepRequest(input),value=>parsePodStep(value,input)),
    // One opened save as a small spec, or none: the reaction's tier, set on its own (`WAKA_MODEL_PICTURE`).
    drawSave:input=>ask('picture','save drawing','save_drawing',buildSaveDrawingRequest(input),parseSaveDrawing),
    // Tonight's line: the creature's line after a save, over a day; same route.
    writeTonightLine:input=>ask('reflect','tonight line','tonight_line',buildTonightLineRequest(input),parseTonightLine),
    reactToSave:input=>ask('reflect','save reaction','save_reaction',buildSaveReactionRequest(input),parseSaveReaction),
    writeReport:input=>ask('reflect','report','report',buildReportWriterRequest(input),payload=>parseReportDraft(payload,input)),
    answerAsked:input=>ask('reflect','asked answer','asked_answer',buildAskedAnswerRequest(input),parseAskedAnswer),
    relateTwin:input=>ask('reflect','twin relation','twin_relation',buildTwinRelationRequest(input),value=>parseTwinRelation(value,input)),
    askReviewQuestion:input=>ask('reflect','review question','review_question',buildReviewQuestionRequest(input),value=>parseReviewQuestion(value,input)),
    deriveReviewAnswer:input=>ask('extract','review derivation','review_derivation',buildReviewAnswerDerivationRequest(input),value=>parseReviewAnswerDerivation(value,input)),
    async extractSignalCandidates(input){
      if(!input.inspiration.text.trim()&&!input.reflections.length&&!input.attachments.length)return {statements:[],category:null};
      return ask('extract','signal extraction','signal_candidates',buildSignalExtractionRequest(input),value=>parseSignalCandidates(value,input),()=>({statements:[],category:null}));
    },
    assessSignalSupport:input=>ask('support','signal support assessment','signal_support',buildSignalSupportRequest(input),parseSignalSupport),
    judgeSignalMatch:input=>ask('judge','signal match judgement','signal_match',buildSignalMatchJudgementRequest(input),value=>parseSignalMatchJudgement(value,input.alternativeStatement!==undefined)),
    synthesizeTopOfMind:input=>ask('synthesize','top-of-mind synthesis','top_of_mind',buildTopOfMindSynthesisRequest(input),parseTopOfMindSynthesis),
    async reviewTopOfMind(input){
      const reviewed=await ask('review','top-of-mind review','top_of_mind_review',buildTopOfMindReviewRequest(input),parseTopOfMindReview);
      if(!input.comparison)return reviewed;
      return ask('judge','top-of-mind comparison','top_of_mind_comparison',buildTopOfMindComparisonRequest(input,reviewed),value=>applyTopOfMindComparison(input,reviewed,value));
    },
    judgeTopOfMindCandidates:(input:TopOfMindJudgeInput)=>ask('review','top-of-mind judge','top_of_mind_judge',
      buildTopOfMindJudgeRequest(input),value=>parseTopOfMindJudge(value,input)),
    distillPrinciples:input=>ask('principles','principle distillation','principles',buildPrincipleDistillRequest(input),value=>parseDistilledPrinciples(value,input),()=>({candidates:[]}),
      input.firstPrinciple?firstPrincipleOutput:undefined),
    assessPrincipleGrounding:input=>ask('principles','principle grounding','principle_grounding',buildPrincipleGroundingRequest(input),value=>parsePrincipleGrounding(value,input)),
    judgePrincipleRelation:input=>ask('principleJudge','principle relation judgement','principle_relation',buildPrincipleRelationRequest(input),value=>parsePrincipleRelation(value,input)),
    async routeDeclaration(input){
      try{return await ask('route','declaration routing','declaration_route',buildDeclarationRouteRequest(input),parseDeclarationRoute);}
      catch(error){if(error instanceof ModelDidNotAnswerError)throw new DeclarationNotConsideredError('Declaration routing returned no usable verdict');throw error;}
    },
  };
}
