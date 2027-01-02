/** WHAT THIS MOCKS, AND WHY: `fetch` is the only transport seam. Real builders,
 * parsers, capability selection and Responses decoding execute without a key,
 * database or provider. Synthetic credentials/words must never reach logs. */
import {afterAll,afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createAnthropicModelProvider} from './anthropic-model-provider.js';
import {createOpenAiModelProvider} from './openai-model-provider.js';
import {callOpenAi,openAiRequest} from './openai-http.js';
import {MODEL_DECLINED,getDefaultModelProvider,setDefaultModelProviderForTests,type ModelProvider} from './model-provider.js';
import {configuredGenerationProvider} from './model-routing.js';
const fetchMock=vi.fn(),write=vi.spyOn(process.stdout,'write');
beforeEach(()=>{
  fetchMock.mockReset();write.mockImplementation(()=>true);vi.stubGlobal('fetch',fetchMock);
  vi.stubEnv('OPENAI_API_KEY','SYNTHETIC_OPENAI_KEY');vi.stubEnv('OPENROUTER_API_KEY','SYNTHETIC_OR_KEY');
  vi.stubEnv('WAKA_GENERATION_PROVIDER','openai');
  vi.stubEnv('ANTHROPIC_API_KEY','SYNTHETIC_ANTHROPIC_KEY');
  for(const k of ['CHAT','EXTRACT','SUPPORT','JUDGE','REFLECT','SYNTHESIZE','TOP_OF_MIND_REVIEW','PRINCIPLES','PRINCIPLE_JUDGE','ROUTE','IMAGE'])vi.stubEnv('WAKA_MODEL_'+k,'');
  setDefaultModelProviderForTests(null);write.mockClear();
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();setDefaultModelProviderForTests(null);});
afterAll(()=>write.mockRestore());
const response=(payload:unknown,model='gpt-6.1-terra',patch:Record<string,unknown>={})=>new Response(JSON.stringify({
  status:'completed',model,output:[{type:'reasoning',encrypted_content:'PRIVATE_REASONING_CANARY'},
    {type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(payload)}]}],
  usage:{input_tokens:25,output_tokens:8,input_tokens_details:{cached_tokens:4},output_tokens_details:{reasoning_tokens:3},cost:999},...patch,
}));
const locale={preferredLocale:'en-US' as const},profile={...locale,profileId:'synthetic'};
const source={text:'I prefer small tests before committing.',reflections:[],attachments:[]};
const cases:Array<[string,(p:ModelProvider)=>Promise<unknown>,unknown,string?,number?]>=[
  ['chat',p=>p.answerConversation({...locale,history:[{role:'user',content:'What next?'}],sources:[]}),{answer:'Try one small test.',followUpQuestion:null,citations:[]},undefined,1200],
  ['reflection',p=>p.askReflectionQuestion({...locale,inspirationText:source.text,reflections:[]}),{question:'What would you like to explore further?'}],
  ['review question',p=>p.askReviewQuestion({...locale,sources:[source],history:[]}),{connection:null,question:'What would you like to explore further?',sourceNumbers:[1]}],
  ['review derivation',p=>p.deriveReviewAnswer({...locale,sources:[source],answer:'I want to try something small.',question:null,contextChanged:false,claims:[],discover:true}),{assessments:[],statements:[]}],
  ['extraction',p=>p.extractSignalCandidates({...profile,inspiration:{id:'a',text:source.text,source:'app',createdAt:new Date('2026-11-13')},reflections:[],attachments:[],existingCategories:[],existingStatements:[],relatedInspirations:[]}),{statements:[],category:null}],
  ['support',p=>p.assessSignalSupport({sources:[{id:'a',kind:'inspiration',text:source.text}],claims:[{signalId:'s',statement:source.text}]}),{assessments:[{signalId:'s',verdict:'supported',sourceIds:['a']}]}],
  ['matching',p=>p.judgeSignalMatch({...locale,candidateStatement:source.text,existingStatement:source.text}),{relation:'independent'}],
  ['synthesis',p=>p.synthesizeTopOfMind({...profile,signals:[],lockedEntries:[],currentEntries:[],recentFeedback:[],provisional:true}),{entries:[],noChange:true},'gpt-6.1-sol'],
  ['hunch',p=>p.writeHunch!({...locale,saves:[{id:'a',text:'',prompt:null,material:'Image: a smaller test on the workbench.'}],declined:[]}),
    {hunch:'You kept the smaller test, not the finished one.',inspirationIds:['a']},'gpt-6.1-sol'],
  ['save reaction',p=>p.reactToSave!({...locale,save:{id:'a',savedOn:'2026-11-28',material:source.text},recent:[],earlierCount:0}),
    {line:'Small tests can make the next choice clearer.',anchor:'small tests',connectsTo:[],readings:[],ask:null},'gpt-6.1-terra',1500],
  // The reviewer and the reading judge run on the strong model, at low effort (2026-11-28).
  ['publication review',p=>p.reviewTopOfMind({...locale,entries:[],inspirations:[]}),{entries:[]},'gpt-6.1-sol',2400],
  ['reading judge',p=>p.judgeTopOfMindCandidates!({...locale,candidates:[{body:'A reading.',saveIds:['a']}],saves:[{id:'a',material:'saved 2026-11-01 · note'}]}),
    {candidates:[{index:0,next:4,stance:3,new:3,matters:2,evidenced:4,clear:4,inventsFacts:false,reasons:[]}]},'gpt-6.1-sol',2000],
  // Principles and their grounding run on the strong model (2026-12-09): on the
  // same saves the everyday model proposed one principle in nine tries, Sol nine.
  ['principles',p=>p.distillPrinciples({...profile,signals:[],currentPrinciples:[],currentEntries:[]}),{candidates:[]},'gpt-6.1-sol'],
  ['grounding',p=>p.assessPrincipleGrounding({...locale,signals:[],candidates:[]}),{assessments:[]},'gpt-6.1-sol',512],
  ['principle matching',p=>p.judgePrincipleRelation({...locale,candidateStatement:source.text,existingPrinciples:[{id:'p',statement:source.text}]}),{relations:[{principleId:'p',relation:'independent'}]},undefined,1600],
  ['declaration',p=>p.routeDeclaration({...locale,statement:source.text}),{route:'inspiration',type:null},undefined,512],
];
describe('all native task paths retain real output contracts',()=>{
  it.each(cases)('%s dispatches one stateless native request',async(_name,invoke,payload,model='gpt-6.1-terra',cap=8192)=>{
    fetchMock.mockResolvedValueOnce(response(payload,model));await invoke(createOpenAiModelProvider());
    expect(fetchMock).toHaveBeenCalledOnce();const [url,init]=fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');expect(init.headers.Authorization).toBe('Bearer SYNTHETIC_OPENAI_KEY');
    const body=JSON.parse(init.body);expect(body).toMatchObject({model,store:false,stream:false,max_output_tokens:cap,reasoning:{effort:['synthesis','hunch'].includes(_name)?'medium':'low'}});
    for(const key of ['temperature','top_p','tools','previous_response_id','conversation','metadata'])expect(body).not.toHaveProperty(key);
    const logs=write.mock.calls.map(x=>String(x[0])).filter(x=>x.startsWith('{')).map(x=>JSON.parse(x));
    const usage=logs.find(x=>x.event==='model_usage');expect(usage).toMatchObject({Provider:'openai',UnpricedRequests:1,costStatus:'unknown',inputTokens:25,outputTokens:8,reasoningTokens:3,cachedInputTokens:4});
    expect(logs.every(x=>!('firstPrincipleOutput' in x))).toBe(true);
    expect(usage).not.toHaveProperty('_aws');expect(usage).not.toHaveProperty('CostUsd');expect(logs.some(x=>x.event==='model_result'&&x.outcome==='accepted')).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(/PRIVATE_REASONING|SYNTHETIC_OPENAI_KEY|SYNTHETIC_OR_KEY|small tests before/);
  });
});
it('uses explicit selection despite a retained OR key; missing/unknown credentials/config fail before dispatch',async()=>{
  expect((await getDefaultModelProvider()).name).toBe('openai');setDefaultModelProviderForTests(null);
  vi.stubEnv('OPENAI_API_KEY','');await expect(getDefaultModelProvider()).rejects.toThrow('requires OPENAI_API_KEY');
  vi.stubEnv('WAKA_GENERATION_PROVIDER','foreign');expect(()=>configuredGenerationProvider()).toThrow('Unknown generation provider');
  vi.stubEnv('WAKA_GENERATION_PROVIDER','openai');vi.stubEnv('WAKA_MODEL_CHAT','openai/gpt-6.1-terra');
  expect(()=>openAiRequest('chat',[],'chat',undefined)).toThrow('Unsupported native');expect(fetchMock).not.toHaveBeenCalled();
});
it.each([
  [{candidates:[]}, 'no_proposal', 0],
  [{unrecognized:'PRIVATE_OUTPUT'}, 'invalid_candidate_list', 0],
  [{candidates:[{statement:'PRIVATE_PROPOSAL',citedSignalIds:['a']}]}, 'all_candidates_filtered', 0],
  [{candidates:[{statement:'PRIVATE_PROPOSAL',citedSignalIds:['a','b']}]}, 'candidates_parsed', 1],
] as const)('classifies first-Principle output %j as %s without logging source material',async(payload,expected,count)=>{
  fetchMock.mockResolvedValueOnce(response(payload,'gpt-6.1-sol'));
  const result=await createOpenAiModelProvider().distillPrinciples({...profile,firstPrinciple:true,signals:[],currentPrinciples:[],currentEntries:[]});
  expect(result.candidates).toHaveLength(count);
  const logs=write.mock.calls.map(([line])=>String(line)).join('');
  const outcomes=logs.trim().split('\n').map(line=>JSON.parse(line)).filter(row=>row.event==='model_result');
  expect(outcomes).toHaveLength(1);
  expect(outcomes[0]).toMatchObject({task:'principles',outcome:'accepted',firstPrincipleOutput:expected});
  expect(logs).not.toMatch(/PRIVATE_OUTPUT|PRIVATE_PROPOSAL|PRIVATE_REASONING_CANARY|SYNTHETIC_OPENAI_KEY/);
});
it('retains the conditional multi-source Review parser with JSON mode instead of unsupported root anyOf',async()=>{
  fetchMock.mockResolvedValueOnce(response({connection:'Small experiments may connect these notes.',question:'What would you like to test together?',sourceNumbers:[1,2]}));
  await createOpenAiModelProvider().askReviewQuestion({...locale,sources:[source,{...source,text:'I want feedback before deciding.'}],history:[]});
  const b=JSON.parse(fetchMock.mock.calls[0][1].body);expect(b.text.format).toEqual({type:'json_object'});expect(JSON.stringify(b.input)).toContain('Return only valid JSON.');
});
it.each(['incomplete','failed','queued'])('refuses %s and never calls a paid fallback',async status=>{
  fetchMock.mockResolvedValueOnce(response({},'gpt-6.1-terra',{status}));await expect(callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply')).rejects.toThrow('did not complete');expect(fetchMock).toHaveBeenCalledOnce();
});
it('treats refusal as a decline, malformed output as failure and foreign model as a refusal to publish',async()=>{
  fetchMock.mockResolvedValueOnce(response(null,'gpt-6.1-terra',{output:[{type:'message',role:'assistant',content:[{type:'refusal',refusal:'PRIVATE_REFUSAL'}]}]}));
  expect(await callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply')).toBe(MODEL_DECLINED);
  fetchMock.mockResolvedValueOnce(response({},'foreign-model'));await expect(callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply')).rejects.toThrow('model did not match');
  fetchMock.mockResolvedValueOnce(response({},'gpt-6.1-terra',{output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'PRIVATE_NOT_JSON'}]}]}));
  await expect(callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply')).rejects.toThrow('not valid JSON');
  expect(write.mock.calls.map(x=>String(x[0])).join('')).not.toMatch(/PRIVATE_REFUSAL|foreign-model|PRIVATE_NOT_JSON/);
});
it('keeps HTTP bodies private and has no automatic 429 retry',async()=>{
  fetchMock.mockResolvedValueOnce(new Response('PRIVATE_PROVIDER_BODY',{status:429}));
  await expect(callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply')).rejects.toThrow('HTTP 429');
  expect(fetchMock).toHaveBeenCalledOnce();expect(write.mock.calls.map(x=>String(x[0])).join('')).not.toContain('PRIVATE_PROVIDER_BODY');
});
it('bounds a non-cooperating native transport with the existing deadline',async()=>{
  vi.useFakeTimers();vi.stubEnv('WAKA_MODEL_TIMEOUT_MS','1000');fetchMock.mockImplementation(()=>new Promise(()=>{}));
  const pending=callOpenAi(openAiRequest('chat',[],'chat',undefined),'conversation reply');const rejected=expect(pending).rejects.toThrow('timed out');
  await vi.advanceTimersByTimeAsync(1000);await rejected;expect(fetchMock).toHaveBeenCalledOnce();
});

it('sends both match targets in one closed native Responses request', async () => {
  const input = { ...locale, candidateStatement: 'Show a sketch before writing the proposal.',
    existingStatement: 'Deliver a final proposal by Tuesday.', alternativeStatement: 'Share a rough outline before writing.' };
  fetchMock.mockResolvedValueOnce(response({ decision: 'same_second' }));
  await expect(createOpenAiModelProvider().judgeSignalMatch(input)).resolves.toEqual({ relation: 'same', target: 2 });
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe('https://api.openai.com/v1/responses');
  const wire = JSON.parse(init.body);
  expect(wire.text.format).toEqual({ type: 'json_schema', name: 'signal_match', strict: true,
    schema: { type: 'object', required: ['decision'], additionalProperties: false,
      properties: { decision: { type: 'string', enum: ['same_first', 'same_second', 'independent', 'opposed_first', 'opposed_second'] } } } });
  expect(wire.input.find((message: { role: string }) => message.role === 'user').content[0].text)
    .toContain('<<<statement c>>>\n' + input.alternativeStatement + '\n<<<end statement c>>>');
});

it('rejects a single-target reply to a paired native judgment', async () => {
  fetchMock.mockResolvedValueOnce(response({ relation: 'same' }));
  await expect(createOpenAiModelProvider().judgeSignalMatch({ ...locale, candidateStatement: 'A',
    existingStatement: 'B', alternativeStatement: 'C' })).rejects.toThrow('signal match judgement');
  expect(fetchMock).toHaveBeenCalledOnce();
});


it('provides the reading candidate judge and review on both OpenAI and Anthropic',()=>{
  expect(createOpenAiModelProvider().judgeTopOfMindCandidates).toBeTypeOf('function');
  expect(createAnthropicModelProvider().judgeTopOfMindCandidates).toBeTypeOf('function');
  expect(createAnthropicModelProvider().reviewTopOfMind).toBeTypeOf('function');
  expect(fetchMock).not.toHaveBeenCalled();
});

const claudeTier = (name: string) =>
  ['synthesis', 'hunch'].includes(name) ? 'claude-opus-5-6' :
  ['publication review', 'reading judge', 'principles', 'grounding'].includes(name) ? 'claude-sonnet-5-6' :
  'claude-haiku-5-5';

it.each(cases)('uses the same %s prompt, parser, and 3-tier Opus/Sonnet/Haiku split in the direct Claude transport',async(name,invoke,payload,nativeModel='gpt-6.1-terra',cap=8192)=>{
  const claudeModel = claudeTier(name);
  const chatDisabled = name === 'chat' && claudeModel === 'claude-haiku-5-5';
  const claudeThinking = chatDisabled ? {type:'disabled'} : {type:'adaptive'};
  fetchMock.mockResolvedValueOnce(response(payload,nativeModel));
  const baseline = await invoke(createOpenAiModelProvider());
  fetchMock.mockResolvedValueOnce(Response.json({
    type:'message',role:'assistant',model:claudeModel,stop_reason:'end_turn',
    content:[{type:'text',text:JSON.stringify(payload)}],
    usage:{input_tokens:18,cache_read_input_tokens:3,cache_creation_input_tokens:4,output_tokens:8,output_tokens_details:{thinking_tokens:chatDisabled?0:2},cost:999},
  }));
  expect(await invoke(createAnthropicModelProvider())).toEqual(baseline);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [url,init]=fetchMock.mock.calls[1]!;
  expect(url).toBe('https://api.anthropic.com/v1/messages');
  expect(init).toMatchObject({method:'POST',redirect:'error',headers:{
    'x-api-key':'SYNTHETIC_ANTHROPIC_KEY','anthropic-version':'2026-10-21',
  }});
  const ref=JSON.parse(fetchMock.mock.calls[0]![1].body);
  const body=JSON.parse(init.body);
  expect(body).toMatchObject({model:claudeModel,stream:false,max_tokens:cap,thinking:claudeThinking,
    output_config:{...(chatDisabled?{}:{effort:['synthesis','hunch'].includes(name)?'medium':'low'}),format:{type:'json_schema',schema:{type:'object',additionalProperties:false}}},
    system:[{type:'text',text:ref.input.filter((row:{role:string})=>row.role==='system').at(-1).content[0].text,cache_control:{type:'ephemeral'}}],
    messages:[{role:'user',content:[{type:'text',text:ref.input.find((row:{role:string})=>row.role==='user').content[0].text}]}],
  });
  if (chatDisabled) expect(body.output_config).not.toHaveProperty('effort');
  expect(Object.keys(body).sort()).toEqual(['max_tokens','messages','model','output_config','stream','system','thinking']);
  const logs=write.mock.calls.map(([line])=>String(line)).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line));
  const anthropic=logs.filter(row=>row.Provider==='anthropic');
  expect(anthropic).toHaveLength(2);
  expect(anthropic[0]).toMatchObject({event:'model_usage',model:claudeModel,reasoning:chatDisabled?'none':['synthesis','hunch'].includes(name)?'medium':'low',ModelRequests:1,UnpricedRequests:1,costStatus:'unknown',
    inputTokens:25,cachedInputTokens:3,cacheCreationInputTokens:4,outputTokens:8,reasoningTokens:chatDisabled?0:2});
  expect(anthropic[0]).not.toHaveProperty('_aws');
  expect(anthropic[0]).not.toHaveProperty('CostUsd');
  expect(anthropic[1]).toMatchObject({event:'model_result',model:claudeModel,outcome:'accepted'});
  expect(JSON.stringify(anthropic)).not.toMatch(/SYNTHETIC_|small tests before/);
});
