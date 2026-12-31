import {emitOperationalMetric} from './operational-metrics.js';
import {recordOperationalFault} from './operational-fault.js';
import {refusedForWantOfAYes} from './ai-answer.js';
import {noteModelCost,refusedAtModelCeiling} from './model-spend-meter.js';
import {estimatedCostUsd} from './model-prices.js';
import anthropicProfile from '../../../../infra/anthropic-model.json';
const operations:Record<string,string>={
  'conversation reply':'conversation','signal extraction':'signal_extraction','signal match judgement':'signal_match',
  'signal support assessment':'signal_support','top-of-mind synthesis':'top_of_mind','top-of-mind review':'top_of_mind_review','principle distillation':'principles',
  'principle relation judgement':'principle_relation','principle grounding':'principle_grounding','declaration routing':'declaration',
  'reflection follow-up':'reflection','review question':'review_question','review derivation':'review_derivation',
  'embedding':'embedding',
  'top-of-mind comparison':'top_of_mind_comparison', 'top-of-mind judge':'top_of_mind_judge',
  'image description':'image_description','audio transcription':'audio_transcription',
  'broadcast card extraction':'broadcast_extraction',
};
const numeric=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null;
const directResults=['http_error','invalid_envelope','model_mismatch','incomplete','refused','invalid_json','json_decoded','transport_or_envelope_failure'];
/** What a direct call cost at list price. OpenAI counts cached tokens inside its
 * input; Anthropic counts them beside it. Missing tokens leave it unknown. */
function directCost(provider:string,model:string|undefined,usage:Record<string,unknown>,input:number|null,output:number|null):number|null{
  if(input===null||output===null)return null;
  if(provider==='anthropic')return estimatedCostUsd(model,{uncached:input,cached:numeric(usage.cache_read_input_tokens)??0,cacheWritten:numeric(usage.cache_creation_input_tokens)??0,output});
  if(provider!=='openai')return null;
  const parts=usage.input_tokens_details&&typeof usage.input_tokens_details==='object'?usage.input_tokens_details as Record<string,unknown>:{};
  const cached=Math.min(input,numeric(parts.cached_tokens)??0);
  return estimatedCostUsd(model,{uncached:input-cached,cached,cacheWritten:0,output});
}
/** Numeric usage only. Unknown billing is never silently counted as free.
 * Stage/provider dimensions remain low-cardinality; no IDs, model output,
 * prompt, arbitrary label, error body or credential is accepted into logs. */
export function recordModelUsage(provider:'openrouter'|'gemini'|'openai'|'anthropic',label:string,body:unknown,durationMs:number,outcome:'received'|'http_error'|'unknown',details?:{model:string;reasoning:'none'|'low'|'medium';result:string}){
  /* Refused at the account's or cohort's ceiling before it left: no provider
     was asked, so there is no failure of theirs and no usage to report. */
  if (refusedAtModelCeiling() || refusedForWantOfAYes()) return;
  if (outcome !== 'received') recordOperationalFault('provider_failure');
  const stage=['development','dev','production','local','test'].includes(process.env.WAKA_STAGE??'')?process.env.WAKA_STAGE!:'other';
  const data=body&&typeof body==='object'?body as Record<string,unknown>:{};
  const raw=provider==='gemini'?data.usageMetadata:data.usage;
  const usage=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  const cost=provider==='openrouter'?numeric(usage.cost):null;
  const input=numeric(provider==='gemini'?usage.promptTokenCount:(usage.prompt_tokens??usage.input_tokens));
  const output=numeric(provider==='gemini'?usage.candidatesTokenCount:(usage.completion_tokens??usage.output_tokens));
  noteModelCost(cost??directCost(provider,details?.model,usage,input,output),outcome);
  if (provider === 'anthropic') {
    const cacheRead = numeric(usage.cache_read_input_tokens);
    const cacheCreation = numeric(usage.cache_creation_input_tokens);
    const outputDetails = usage.output_tokens_details && typeof usage.output_tokens_details === 'object'
      ? usage.output_tokens_details as Record<string,unknown> : {};
    const totalInput = input === null ? null : numeric(input + (cacheRead ?? 0) + (cacheCreation ?? 0));
    // Anthropic reports uncached input, cache reads and cache writes separately.
    // Emit log-only, as for OpenAI. Tokens do not establish billed cost.
    emitOperationalMetric({event:'model_usage',Stage:stage,Provider:'anthropic',operation:operations[label]??'other',outcome,
      model:details&&[anthropicProfile.haiku,anthropicProfile.sonnet,anthropicProfile.opus].includes(details.model) ? details.model : 'other',
      reasoning:details&&['none','low','medium'].includes(details.reasoning) ? details.reasoning : 'unknown',
      result:details&&directResults.includes(details.result) ? details.result : 'unknown',
      ModelRequests:1,UnpricedRequests:1,costStatus:'unknown',
      inputTokens:totalInput,
      outputTokens:output,cachedInputTokens:cacheRead,cacheCreationInputTokens:cacheCreation,
      reasoningTokens:numeric(outputDetails.thinking_tokens),durationMs:numeric(durationMs)});
    return;
  }
  if(provider==='openai'){
    const cached=usage.input_tokens_details&&typeof usage.input_tokens_details==='object'?usage.input_tokens_details as Record<string,unknown>:{};
    const reasoning=usage.output_tokens_details&&typeof usage.output_tokens_details==='object'?usage.output_tokens_details as Record<string,unknown>:{};
    // Log only: a third Provider value in EMF would create new paid series.
    emitOperationalMetric({event:'model_usage',Stage:stage,Provider:'openai',operation:operations[label]??'other',outcome,
      model:details&&['gpt-6.1-terra','gpt-6.1-sol'].includes(details.model)?details.model:'other',reasoning:details&&['low','medium'].includes(details.reasoning)?details.reasoning:'unknown',
      result:details&&directResults.includes(details.result)?details.result:'unknown',ModelRequests:1,UnpricedRequests:1,costStatus:'unknown',
      inputTokens:input,outputTokens:output,cachedInputTokens:numeric(cached.cached_tokens),reasoningTokens:numeric(reasoning.reasoning_tokens),durationMs:numeric(durationMs)});
    return;
  }
  emitOperationalMetric({
    _aws:{Timestamp:Date.now(),CloudWatchMetrics:[{Namespace:'WAKA/ModelUsage',Dimensions:[['Stage','Provider']],Metrics:[
      {Name:'ModelRequests',Unit:'Count'},{Name:'UnpricedRequests',Unit:'Count'},...(cost!==null?[{Name:'CostUsd',Unit:'None'}]:[])]}]},
    event:'model_usage',Stage:stage,Provider:provider,operation:operations[label]??'other',outcome,
    ModelRequests:1,UnpricedRequests:cost===null?1:0,...(cost!==null?{CostUsd:cost}:{}),
    inputTokens:input,outputTokens:output,durationMs:numeric(durationMs),
  });
}
