/** WHAT THIS MOCKS, AND WHY: injected `fetch` exercises real Anthropic wire,
 * output validation, parsing and consumption without contacting a provider.
 * The log sink is captured to check that it receives only closed facts. */
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {callAnthropicText} from './anthropic-http.js';
import {createAnthropicModelProvider} from './anthropic-model-provider.js';
import {describeImage} from './image-description.js';
import {getDefaultModelProvider, MODEL_DECLINED, setDefaultModelProviderForTests} from './model-provider.js';

const HAIKU = 'claude-haiku-5-5';
const SONNET = 'claude-sonnet-5-6';
const fetchFn = vi.fn<typeof fetch>();
const mockMessage = (payload: unknown, patch: Record<string,unknown> = {}, model = HAIKU) => Response.json({
  type:'message',role:'assistant',model,stop_reason:'end_turn',
  content:[{type:'text',text:JSON.stringify(payload)}],...patch,
});
const preferredLocale = 'ko-KR' as const;
const source = {text:'작게 시험해 보고 다음 결정을 하고 싶어요.',reflections:[],attachments:[]};
const request = {
  contents:[{parts:[{text:'synthetic question'}]}],
  generationConfig:{maxOutputTokens:31,responseSchema:{
    type:'OBJECT',properties:{answer:{type:'STRING'}},required:['answer'],
  }},
};
const ask = (signal?:AbortSignal) => callAnthropicText('chat', request, 'conversation reply', {fetchFn,signal});

beforeEach(()=>{
  fetchFn.mockReset();
  vi.stubGlobal('fetch',fetchFn);
  vi.stubEnv('ANTHROPIC_API_KEY','PRIVATE_SYNTHETIC_KEY');
  vi.stubEnv('OPENROUTER_API_KEY','RETAINED_SYNTHETIC_KEY');
  vi.stubEnv('OPENAI_API_KEY','ALTERNATE_SYNTHETIC_KEY');
  vi.stubEnv('WAKA_GENERATION_PROVIDER','anthropic');
  for (const k of ['CHAT','EXTRACT','SUPPORT','JUDGE','REFLECT','SYNTHESIZE','TOP_OF_MIND_REVIEW','PRINCIPLES','PRINCIPLE_JUDGE','ROUTE','IMAGE']) {
    vi.stubEnv('WAKA_MODEL_'+k,'');
  }
  setDefaultModelProviderForTests(null);
});
afterEach(()=>{
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setDefaultModelProviderForTests(null);
});

describe('the explicit Claude route',()=>{
  it('pins the native models per task and requires its own key, even if other keys are present',async()=>{
    const provider = await getDefaultModelProvider();
    expect(provider.name).toBe('anthropic');
    expect(provider.pinnedModel).toBeUndefined();
    setDefaultModelProviderForTests(null);
    vi.stubEnv('ANTHROPIC_API_KEY','');
    await expect(getDefaultModelProvider()).rejects.toThrow('requires ANTHROPIC_API_KEY');
    vi.stubEnv('ANTHROPIC_API_KEY','PRIVATE_SYNTHETIC_KEY');
    vi.stubEnv('WAKA_MODEL_CHAT','anthropic/'+HAIKU);
    await expect(getDefaultModelProvider()).rejects.toThrow('Unsupported native Anthropic task model');
    vi.stubEnv('WAKA_MODEL_CHAT','');
    vi.stubEnv('WAKA_MODEL_SYNTHESIZE','gpt-6.1-sol');
    await expect(getDefaultModelProvider()).rejects.toThrow('Unsupported native Anthropic task model');
    vi.stubEnv('WAKA_MODEL_SYNTHESIZE','');
    vi.stubEnv('WAKA_GENERATION_PROVIDER','openai');
    expect((await getDefaultModelProvider()).name).toBe('openai');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('emits portable union schemas and retains connected Review validation',async()=>{
    const input={preferredLocale,sources:[source,source],history:[]};
    const reply={connection:'두 메모에는 작은 실험이라는 공통점이 있어요.',question:'어떤 실험을 먼저 해 보고 싶은가요?',sourceNumbers:[1,2]};
    fetchFn.mockResolvedValueOnce(mockMessage(reply));
    expect(await createAnthropicModelProvider().askReviewQuestion(input)).toEqual(reply);
    const schema=JSON.parse(String(fetchFn.mock.calls[0]![1]?.body)).output_config.format.schema;
    expect(Object.keys(schema)).toEqual(['anyOf']);
    expect(schema.anyOf).toHaveLength(2);
    for (const variant of schema.anyOf) {
      expect(variant).toMatchObject({type:'object',additionalProperties:false,required:['connection','question','sourceNumbers']});
      expect(variant.properties.sourceNumbers.items).toMatchObject({type:'integer',description:expect.stringMatching(/maximum: 2/)});
      expect(variant.properties.sourceNumbers.items).not.toHaveProperty('maximum');
      expect(variant.properties.sourceNumbers).not.toHaveProperty('maxItems');
      expect(variant.properties.question).not.toHaveProperty('maxLength');
    }
    fetchFn.mockResolvedValueOnce(mockMessage({...reply,connection:null}));
    await expect(createAnthropicModelProvider().askReviewQuestion(input)).rejects.toThrow('review question grounding');
  });

  it('keeps the native first-Principle direct evidence union and parser in use',async()=>{
    const input={preferredLocale,profileId:'profile',firstPrinciple:true as const,signals:[],currentEntries:[],currentPrinciples:[]};
    fetchFn.mockResolvedValueOnce(mockMessage({candidates:[]},{},SONNET));
    expect(await createAnthropicModelProvider().distillPrinciples(input)).toEqual({candidates:[]});
    const schema=JSON.parse(String(fetchFn.mock.calls[0]![1]?.body)).output_config.format.schema;
    const candidates=schema.properties.candidates;
    expect(candidates.description).toContain('maxItems: 1');
    expect(candidates.items.anyOf).toHaveLength(2);
    expect(candidates.items.anyOf.some((node:{required:string[]})=>node.required.includes('directEvidence'))).toBe(true);
    expect(candidates.items).not.toHaveProperty('type');
  });

  it('keeps optional comparison on Claude with validated citation coverage',async()=>{
    const input={preferredLocale,comparison:{proposedCount:1},entries:[
      {body:'synthetic first',inspirationIds:['a','b']},
      {body:'synthetic second',inspirationIds:['a','b']},
    ],inspirations:[{id:'a',text:'synthetic material one',truncated:false},{id:'b',text:'synthetic material two',truncated:false}]};
    const verdict={languageMatches:true,grounded:true,synthesized:true,specific:true,supportingInspirationIds:['a','b']};
    fetchFn.mockResolvedValueOnce(mockMessage({entries:[{index:0,...verdict},{index:1,...verdict}]},{},SONNET))
      .mockResolvedValueOnce(mockMessage({coverage:[
        {index:0,coveredByIndices:[1],coveredByLeadingEntry:true},{index:1,coveredByIndices:[],coveredByLeadingEntry:false},
      ]},{},HAIKU));
    const result=await createAnthropicModelProvider().reviewTopOfMind(input);
    expect(result.entries[0]).toMatchObject({coveredByIndices:[1],coveredByLeadingEntry:true,leadingEntryIndex:1});
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls.every(([url])=>url==='https://api.anthropic.com/v1/messages')).toBe(true);
    const reviewBody=JSON.parse(String(fetchFn.mock.calls[0]![1]?.body));
    const compareBody=JSON.parse(String(fetchFn.mock.calls[1]![1]?.body));
    expect(reviewBody).toMatchObject({model:SONNET,thinking:{type:'adaptive'},output_config:{effort:'low'}});
    expect(compareBody).toMatchObject({model:HAIKU,thinking:{type:'adaptive'},max_tokens:1800,output_config:{effort:'low'}});
  });

  it('disables adaptive thinking for chat on Haiku while retaining adaptive thinking when overridden to Sonnet',async()=>{
    fetchFn.mockResolvedValueOnce(mockMessage({answer:'ok'}));
    expect(await ask()).toEqual({answer:'ok'});
    const haikuBody=JSON.parse(String(fetchFn.mock.calls[0]![1]?.body));
    expect(haikuBody).toMatchObject({model:HAIKU,thinking:{type:'disabled'}});
    expect(haikuBody.output_config).not.toHaveProperty('effort');
    vi.stubEnv('WAKA_MODEL_CHAT',SONNET);
    fetchFn.mockResolvedValueOnce(mockMessage({answer:'ok'},{},SONNET));
    expect(await ask()).toEqual({answer:'ok'});
    const sonnetBody=JSON.parse(String(fetchFn.mock.calls[1]![1]?.body));
    expect(sonnetBody).toMatchObject({model:SONNET,thinking:{type:'adaptive'},output_config:{effort:'low'}});
  });
});

describe('bounded failures',()=>{
  it('classifies an actual refusal separately from an unusable answer',async()=>{
    fetchFn.mockResolvedValueOnce(mockMessage('PRIVATE_REFUSAL_TEXT',{stop_reason:'refusal'}));
    expect(await ask()).toBe(MODEL_DECLINED);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it.each([
    {stop_reason:'max_tokens'},
    {stop_reason:'model_context_window_exceeded'},
    {stop_reason:'tool_use'},
    {model:'foreign-model'},
    {content:[{type:'tool_use',input:{private:'SENSITIVE'}}]},
    {content:[{type:'text',text:'SENSITIVE'}]},
  ])('rejects unusable replies without rerouting or logging private data: %j',async patch=>{
    const log=vi.spyOn(process.stdout,'write').mockImplementation(()=>true);
    fetchFn.mockResolvedValueOnce(mockMessage('SENSITIVE',patch));
    await expect(ask()).rejects.toThrow('before a usable answer was confirmed');
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(log.mock.calls.join('')).not.toMatch(/SENSITIVE|PRIVATE_SYNTHETIC_KEY|foreign-model/);
  });

  it('keeps known HTTP statuses and cancels the private error body',async()=>{
    const cancel=vi.fn();
    fetchFn.mockResolvedValueOnce(new Response(new ReadableStream({cancel}),{status:529}));
    await expect(ask()).rejects.toMatchObject({name:'AnthropicHttpError',status:529});
    expect(cancel).toHaveBeenCalledOnce();
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('fails a body that exceeds the byte ceiling',async()=>{
    fetchFn.mockResolvedValueOnce(new Response('a'.repeat(256*1024+1)));
    await expect(ask()).rejects.toThrow('before a usable answer was confirmed');
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('honors caller abort even when fetch ignores the signal, and skips a pre-aborted request',async()=>{
    fetchFn.mockImplementationOnce(()=>new Promise(()=>{}));
    const controller=new AbortController();
    const pending=ask(controller.signal);
    controller.abort('PRIVATE_REASON');
    await expect(pending).rejects.toMatchObject({name:'AbortError',message:'Model request aborted'});
    await expect(ask(controller.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  });

  it('bounds the whole response when headers have already arrived',async()=>{
    vi.useFakeTimers();
    vi.stubEnv('WAKA_MODEL_TIMEOUT_MS','1000');
    vi.stubEnv('WAKA_MODEL_EXCHANGE_TIMEOUT_MS','2000');
    fetchFn.mockResolvedValueOnce(new Response(new ReadableStream()));
    const error = expect(ask()).rejects.toMatchObject({name:'ModelRequestTimeoutError',timeoutMs:2000});
    await vi.advanceTimersByTimeAsync(2000);
    await error;
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn.mock.calls[0]![1]?.signal?.aborted).toBe(true);
  });
});

it.each(['image/png','image/jpeg','image/webp'])('sends %s as an inline native Claude image',async contentType=>{
  fetchFn.mockResolvedValueOnce(mockMessage({description:'A notebook next to a lamp.'}));
  expect(await describeImage({bytes:new Uint8Array([1,2,3]),contentType,fetchFn})).toBe('A notebook next to a lamp.');
  const [url,init]=fetchFn.mock.calls[0]!;
  const body=JSON.parse(String(init?.body));
  expect(url).toBe('https://api.anthropic.com/v1/messages');
  expect(body).toMatchObject({max_tokens:800,messages:[{role:'user',content:[
    {type:'text',text:'Describe the attached image.'},{type:'image',source:{type:'base64',media_type:contentType,data:'AQID'}},
  ]}]});
});

it('rejects a direct image above the provider cap and never falls back after a Claude error',async()=>{
  await expect(describeImage({bytes:new Uint8Array(7_500_001),contentType:'image/jpeg',fetchFn})).rejects.toMatchObject({transient:false});
  expect(fetchFn).not.toHaveBeenCalled();
  fetchFn.mockResolvedValueOnce(new Response('PRIVATE_PROVIDER_BODY',{status:401}));
  await expect(describeImage({bytes:new Uint8Array([1]),contentType:'image/jpeg',fetchFn})).rejects.toMatchObject({transient:false});
  expect(fetchFn).toHaveBeenCalledOnce();
});

it('retains the approved OpenRouter GIF route even when Anthropic is selected',async()=>{
  fetchFn.mockResolvedValueOnce(Response.json({model:'deepseek/deepseek-v4.1-flash-1017',
    choices:[{finish_reason:'stop',message:{content:JSON.stringify({description:'A waving shape.'})}}]}));
  expect(await describeImage({bytes:new Uint8Array([1]),contentType:'image/gif',fetchFn})).toBe('A waving shape.');
  expect(fetchFn).toHaveBeenCalledOnce();
  expect(fetchFn.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(fetchFn.mock.calls[0]![1]?.headers).not.toHaveProperty('x-api-key');
});
