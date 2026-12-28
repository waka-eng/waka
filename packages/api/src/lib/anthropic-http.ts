import { fetchModelWithTimeout, getUnstreamedModelTimeoutMs, ModelRequestTimeoutError } from './gemini-http.js';
import { toJsonSchema, type GeminiShapedRequest, type GeminiShapedSchema } from './generation-schema.js';
import { MODEL_DECLINED } from './model-provider.js';
import { ModelConfigurationError, nativeAnthropicTask, type GenerationTask } from './model-routing.js';
import { recordModelUsage } from './model-usage.js';

const MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const MAX_OUTPUT_TOKENS = 8192;
const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_REPLY_CHARACTERS = 65_536;
const MAX_IMAGE_BASE64_BYTES = 10_000_000;
export type AnthropicImageType = 'image/png' | 'image/jpeg' | 'image/webp';

type ContentBlock = { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: AnthropicImageType; data: string } };
type RequestOptions = { apiKey?: string; fetchFn?: typeof fetch; signal?: AbortSignal };
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export class AnthropicHttpError extends Error {
  constructor(readonly status: number) {
    super(`Anthropic request failed (HTTP ${status})`);
    this.name = 'AnthropicHttpError';
  }
}

export function requireAnthropicApiKey(override?: string): string {
  const key = (override ?? process.env.ANTHROPIC_API_KEY)?.trim();
  if (!key) throw new ModelConfigurationError('Selected Anthropic provider requires ANTHROPIC_API_KEY');
  return key;
}

/** Anthropic accepts closed objects, unions and a subset of constraints. Use
 * descriptions for finer bounds; the existing WAKA parsers still adjudicate
 * the actual response, including cross-field and citation requirements. */
function structuredSchema(schema: GeminiShapedSchema): Record<string, unknown> {
  function adapt(node: Record<string, unknown>): Record<string, unknown> {
    const description = typeof node.description === 'string' ? [node.description] : [];
    const constraints = ['minItems', 'maxItems', 'minimum', 'maximum', 'minLength', 'maxLength'] as const;
    for (const key of constraints) {
      if (node[key] === undefined || (key === 'minItems' && (node[key] === 0 || node[key] === 1))) continue;
      description.push(`${key}: ${node[key]}.`);
      delete node[key];
    }
    if (node.properties) node.properties = Object.fromEntries(
      Object.entries(node.properties).map(([key, child]) => [key, adapt(child)]),
    );
    if (object(node.items)) node.items = adapt(node.items);
    if (Array.isArray(node.anyOf)) {
      // WAKA's Review wraps two complete object variants in a type hint.
      // A Claude union must not also carry a type or properties.
      delete node.type;
      node.anyOf = node.anyOf.map(adapt);
    }
    if (description.length) node.description = description.join(' ');
    return node;
  }
  return adapt(toJsonSchema(schema));
}

export async function callAnthropicText(task: GenerationTask, request: GeminiShapedRequest, label: string, options?: RequestOptions) {
  const system = (request.systemInstruction?.parts ?? []).map(part => part.text).join('\n').trim();
  const text = request.contents.flatMap(content => content.parts.map(part => part.text)).join('\n').trim();
  if (!request.generationConfig.responseSchema) throw new ModelConfigurationError('Anthropic generation requires an output schema');
  return callMessages(task, system, [{type:'text',text}], request.generationConfig.responseSchema,
    request.generationConfig.maxOutputTokens ?? MAX_OUTPUT_TOKENS, label, options);
}

export async function callAnthropicImage(system: string, image: {mediaType: AnthropicImageType; bytes: Uint8Array}, options?: RequestOptions) {
  if (Math.ceil(image.bytes.length / 3) * 4 > MAX_IMAGE_BASE64_BYTES) {
    throw new ModelConfigurationError('Image exceeds the Anthropic vision size limit');
  }
  return callMessages('image', system, [
    {type:'text',text:'Describe the attached image.'},
    {type:'image',source:{type:'base64',media_type:image.mediaType,data:Buffer.from(image.bytes).toString('base64')}},
  ], {type:'OBJECT',properties:{description:{type:'STRING'}},required:['description']}, 800, 'image description', options);
}

async function callMessages(task: GenerationTask, system: string, content: ContentBlock[], schema: GeminiShapedSchema,
  maxTokens: number, label: string, {apiKey, fetchFn = fetch, signal}: RequestOptions = {}) {
  const {model, effort} = nativeAnthropicTask(task);
  const key = requireAnthropicApiKey(apiKey);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS) {
    throw new ModelConfigurationError('Anthropic output limit is invalid');
  }
  if (signal?.aborted) throw new DOMException('Model request aborted', 'AbortError');
  const request = {
    model, max_tokens: maxTokens, stream: false,
    ...(system ? { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] } : {}),
    messages: [{role:'user',content}],
    // Chat on Haiku 5.5 disables thinking to cut latency and avoid burning the
    // 1,200-token reply budget on reasoning tokens; all other tasks use adaptive.
    thinking: effort === 'none' ? { type: 'disabled' } : { type: 'adaptive' },
    output_config: {
      ...(effort === 'none' ? {} : { effort }),
      format: { type: 'json_schema', schema: structuredSchema(schema) },
    },
  };
  const started = performance.now();
  let raw: unknown = null;
  let recorded = false;
  const usage = (outcome: 'received' | 'http_error' | 'unknown', result: string) => {
    recordModelUsage('anthropic', label, raw, performance.now()-started, outcome, {model,reasoning:effort,result});
    recorded = true;
  };
  try {
    const response = await fetchModelWithTimeout(fetchFn, MESSAGES_URL, {
      method:'POST', redirect:'error', signal,
      headers:{'Content-Type':'application/json', 'x-api-key':key, 'anthropic-version':API_VERSION},
      body: JSON.stringify(request),
    }, getUnstreamedModelTimeoutMs(), undefined, undefined, {maxBytes:MAX_RESPONSE_BYTES,skipErrorBody:true});
    if (!response.ok) {
      usage('http_error', 'http_error');
      throw new AnthropicHttpError(response.status);
    }
    try { raw = await response.json(); }
    catch { usage('unknown', 'invalid_envelope'); throw new Error('Anthropic response JSON could not be decoded'); }
    if (!object(raw) || raw.type !== 'message' || raw.role !== 'assistant' || !Array.isArray(raw.content) || raw.content.length > 32 || raw.error) {
      usage('unknown', 'invalid_envelope');
      throw new Error('Anthropic response envelope was invalid');
    }
    if (raw.model !== model) {
      usage('unknown', 'model_mismatch');
      throw new Error('Anthropic response model did not match the selected model');
    }
    if (raw.stop_reason === 'refusal') {
      usage('received', 'refused');
      return MODEL_DECLINED;
    }
    if (raw.stop_reason !== 'end_turn') {
      usage('unknown', 'incomplete');
      throw new Error('Anthropic response did not complete');
    }
    let text = '';
    for (const block of raw.content) {
      if (!object(block)) throw new Error('Anthropic content block was invalid');
      if (block.type === 'thinking' || block.type === 'redacted_thinking') continue;
      if (block.type !== 'text' || typeof block.text !== 'string' || (block.citations != null && (!Array.isArray(block.citations) || block.citations.length !== 0))) {
        throw new Error('Anthropic output content was unexpected');
      }
      text += block.text;
      if (text.length > MAX_REPLY_CHARACTERS) throw new Error('Anthropic output exceeded the response bound');
    }
    if (!text.trim()) throw new Error('Anthropic response contained no answer');
    let payload: unknown;
    try { payload = JSON.parse(text); }
    catch { usage('unknown', 'invalid_json'); throw new Error('Anthropic answer was not valid JSON'); }
    usage('received', 'json_decoded');
    return payload;
  } catch (error) {
    if (!recorded) usage('unknown', 'transport_or_envelope_failure');
    // A fetch or stream failure can contain transport details; do not make
    // the provider response or its exception available to downstream logs.
    if (error instanceof AnthropicHttpError || error instanceof ModelRequestTimeoutError) throw error;
    if (signal?.aborted) throw new DOMException('Model request aborted', 'AbortError');
    throw new Error('Anthropic generation failed before a usable answer was confirmed');
  }
}
