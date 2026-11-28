/** WHAT THIS MOCKS, AND WHY (gate G6): global `fetch` accepts only the
 * fixed OpenRouter embedding endpoint and returns synthetic vectors;
 * `ModelProvider` supplies grounded fixtures. Actual factory, dispatcher,
 * claim/60-start budget, progress, source fences and publications execute. */
import {randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {getDb} from './db.js';
import {postgresBackgroundJobStore,processBackgroundJob,drainBackgroundJobs,enqueueDeriveSignals,enqueueSignalReembed,enqueueReviewAnswerDerivation} from './queue.js';
import {EMBEDDING_2_SPACE} from './embedding-2-space.js';
import {EMBEDDING_2_CANDIDATE_POLICY} from './embedding-policy.js';
import {setDefaultModelProviderForTests,type ModelProvider} from './model-provider.js';
import {createReviewSession} from './review-sessions.js';
import {Hono} from 'hono';
import type {AuthEnv} from './middleware.js';
import {createInspirationsRoutes} from '../routes/inspirations.js';
import {loadInspirationProcessingStatus} from './inspiration-processing-status.js';
import {EMBEDDING_SPACE_RECHECK_MS} from './embedding-provider.js';
import {assertSignalSupportSettled,loadSignalSupportWorkState} from './signal-support-state.js';
import {indexEmbeddingSource} from './embedding-indexer.js';
let t:TestDatabase;const originalUrl=process.env.DB_CONNECTION_URL!,wire=vi.fn<typeof fetch>();
const extract=vi.fn(async()=>({statements:[],category:null})),review=vi.fn(async(input:any)=>({assessments:[],statements:[{statement:'I leave room to reconsider plans.',quote:input.answer}]}));
beforeAll(async()=>{t=await createTestDatabase();const url=new URL(originalUrl);url.searchParams.set('options','-c search_path='+t.schemaName);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();vi.stubEnv('OPENROUTER_API_KEY','SYNTHETIC_EMBEDDING_TEST_CREDENTIAL');vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN','0');vi.stubEnv('WAKA_DB_POOL_MAX','1');wire.mockReset();extract.mockClear();review.mockClear();wire.mockImplementation(async(url,init)=>{if(String(url)!=='https://openrouter.ai/api/v1/embeddings')throw Error('Unexpected synthetic network boundary');const body=JSON.parse(String(init?.body));expect(body.model).toBe(EMBEDDING_2_SPACE.wireModel);expect(body.input).toMatch(/^title: none \| text: /);expect(body).not.toHaveProperty('input_type');expect(body).not.toHaveProperty('task_type');expect(body.provider).toMatchObject({only:['google-ai-studio'],allow_fallbacks:false,require_parameters:true});return Response.json({model:'gemini-embedding-2',data:[{index:0,embedding:[1,...Array<number>(767).fill(0)]}],usage:{prompt_tokens:12,total_tokens:12,cost:0.0000024}});});vi.stubGlobal('fetch',wire);setDefaultModelProviderForTests({name:'synthetic',extractSignalCandidates:extract,deriveReviewAnswer:review,judgeSignalMatch:async()=>({relation:'same'})} as unknown as ModelProvider);});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllGlobals();vi.unstubAllEnvs();process.env.DB_CONNECTION_URL=originalUrl;await t?.cleanup();});
async function owner(active=true){const[a]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`,[p]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a.id},'human','Synthetic') RETURNING id`;if(active)await t.sql`INSERT INTO profile_embedding_indexes(profile_id,active_space,active_epoch,active_threshold_policy) VALUES(${p.id},${EMBEDDING_2_SPACE.id},1,${EMBEDDING_2_CANDIDATE_POLICY})`;return{accountId:a.id as string,profileId:p.id as string};}
async function claimOnly(type:string){await t.sql`UPDATE background_jobs SET run_after=CASE WHEN type::text=${type} THEN now()-interval '1 second' ELSE now()+interval '1 day' END WHERE status='pending'`;const job=await postgresBackgroundJobStore.claimNext(new Date());expect(job?.type).toBe(type);return job!;}
/** Any provider method not supplied fails loudly; the attempt is recorded. */
function onlyTheseModelCalls(allowed:Record<string,unknown>={}){const touched=vi.fn();setDefaultModelProviderForTests(new Proxy(allowed,{get:(target,key)=>key==='name'?'synthetic':key==='then'?undefined:key in target?target[key as string]:(..._args:unknown[])=>{touched(key);throw Error('Held work must not call this model');}}) as unknown as ModelProvider);return touched;}
async function onlyRunnable(type:string){await t.sql`UPDATE background_jobs SET run_after=CASE WHEN type::text=${type} THEN now()-interval '1 second' ELSE now()+interval '1 day' END WHERE status='pending'`;}
/** An existing profile being built, not yet activated: sources get index
 * work, but the space is not readable. */
async function building(profileId:string){await t.sql`INSERT INTO profile_embedding_indexes(profile_id,building_space,building_threshold_policy) VALUES(${profileId},${EMBEDDING_2_SPACE.id},'embedding2.unvalidated')`;}
/** The activation's end state: a readable space on the existing control row. */
async function enroll(profileId:string){await t.sql`INSERT INTO profile_embedding_indexes(profile_id,active_space,active_epoch,active_threshold_policy) VALUES(${profileId},${EMBEDDING_2_SPACE.id},1,${EMBEDDING_2_CANDIDATE_POLICY})
 ON CONFLICT(profile_id) DO UPDATE SET active_space=EXCLUDED.active_space,active_epoch=profile_embedding_indexes.active_epoch+1,active_threshold_policy=EXCLUDED.active_threshold_policy,building_space=NULL,building_threshold_policy=NULL`;}
function humanApp(f:{accountId:string;profileId:string},keyScoped=false,access:'read_only'|'read_capture'='read_capture'){
 const app=new Hono<AuthEnv>();app.route('/api/inspirations',createInspirationsRoutes({getDatabase:()=>getDb(),authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:f.accountId,email:'synthetic@example.test'},profile:{id:f.profileId,accountId:f.accountId,type:'human',name:'Synthetic',preferredLocale:'en-US'},...(keyScoped?{keyScoped:true,keeperAccess:access}:{})});await next();}}));return app;
}
it('renews a definite failed version once through authenticated human Retry and makes one ordinary metered replacement call',async()=>{
 const f=await owner(),[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Exact synthetic retained human words.') RETURNING id,text`;
 const derivation=await enqueueDeriveSignals(f.profileId,source.id,'created');await t.sql`UPDATE background_jobs SET status='failed' WHERE id=${derivation.jobId}`;
 wire.mockResolvedValueOnce(Response.json({error:{code:402,message:'PRIVATE_SYNTHETIC_HTTP_ERROR'}},{status:402}));
 const first=await claimOnly('index_embedding');await expect(processBackgroundJob(first)).rejects.toMatchObject({code:'provider_refused'});await postgresBackgroundJobStore.markFailedOrPending(first,Error('Closed provider refusal'),true,new Date());
 const [before]=await t.sql`SELECT requested_version FROM embedding_index_work WHERE source_id=${source.id}`;
 const app=humanApp(f),url='/api/inspirations/'+source.id+'/processing',post=()=>app.request(url+'/retry',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({receiptId:derivation.receipt.id})});
 expect(await (await app.request(url)).json()).toMatchObject({canRetry:true});
 const clicks=await Promise.all([post(),post()]);expect(clicks.map(r=>r.status)).toEqual([202,202]);
 const [renewed]=await t.sql`SELECT requested_version FROM embedding_index_work WHERE source_id=${source.id}`;expect(BigInt(renewed.requested_version)).toBeGreaterThan(BigInt(before.requested_version));
 expect((await post()).status).toBe(202);expect((await t.sql`SELECT requested_version FROM embedding_index_work WHERE source_id=${source.id}`)[0]).toEqual(renewed);
 const replacement=await claimOnly('index_embedding');await processBackgroundJob(replacement);await postgresBackgroundJobStore.markSucceeded(replacement,null);
 expect(wire).toHaveBeenCalledTimes(2);expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId}`).toHaveLength(2);
 expect((await t.sql`SELECT status FROM embedding_index_attempts WHERE profile_id=${f.profileId} ORDER BY started_at`).map(r=>r.status)).toEqual(['http_failed','committed']);expect((await t.sql`SELECT text FROM inspirations WHERE id=${source.id}`)[0].text).toBe(source.text);
});
it('keeps unknown work held across human Retry and denies foreign and key-scoped bypasses',async()=>{
 const f=await owner(),foreign=await owner(),[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Synthetic source held after lost response.') RETURNING id`;
 const derivation=await enqueueDeriveSignals(f.profileId,source.id,'created');await t.sql`UPDATE background_jobs SET status='failed' WHERE id=${derivation.jobId}`;
 wire.mockRejectedValueOnce(Error('PRIVATE_SYNTHETIC_LOST_RESPONSE'));const first=await claimOnly('index_embedding');await expect(processBackgroundJob(first)).rejects.toMatchObject({code:'outcome_unknown'});await postgresBackgroundJobStore.markFailedOrPending(first,Error('Closed uncertain outcome'),true,new Date());
 const before=await t.sql`SELECT requested_version FROM embedding_index_work WHERE source_id=${source.id}`,url='/api/inspirations/'+source.id+'/processing',body={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({receiptId:derivation.receipt.id})};
 const app=humanApp(f);expect(await (await app.request(url)).json()).toMatchObject({canRetry:false});expect(await (await app.request(url+'/retry',body)).json()).toMatchObject({canRetry:false});
 expect((await humanApp(foreign).request(url+'/retry',body)).status).toBe(404);
 for(const access of ['read_only','read_capture'] as const)expect((await humanApp(f,true,access).request(url+'/retry',body)).status).toBe(403);
 expect(await t.sql`SELECT requested_version FROM embedding_index_work WHERE source_id=${source.id}`).toEqual(before);expect(wire).toHaveBeenCalledOnce();expect((await t.sql`SELECT status FROM embedding_index_attempts WHERE profile_id=${f.profileId}`)[0].status).toBe('unknown');
});
it('dispatches actual public-scope fallback one call per claim and completes both scoped cells with two truthful starts',async()=>{
 const f=await owner(),[item]=await t.sql`INSERT INTO inspirations(profile_id,text,visibility) VALUES(${f.profileId},'Exact public synthetic words.','public') RETURNING id`;
 const first=await claimOnly('index_embedding');await processBackgroundJob(first);expect(await postgresBackgroundJobStore.markSucceeded(first,null)).toBe(true);expect(wire).toHaveBeenCalledOnce();
 await t.sql`UPDATE background_jobs SET run_after=now() WHERE id=${first.id}`;const second=await claimOnly('index_embedding');await processBackgroundJob(second);await postgresBackgroundJobStore.markSucceeded(second,null);expect(wire).toHaveBeenCalledTimes(2);
 expect((await t.sql`SELECT input_scope,outcome,requested_version=completed_version AS done FROM embedding_index_work WHERE source_id=${item.id} ORDER BY input_scope`)).toEqual([{input_scope:'personal',outcome:'current',done:true},{input_scope:'public',outcome:'current',done:true}]);
 expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId}`).toHaveLength(2);
});
it('uses the real review dispatcher, current ledger and new signal progress, then replays without another embedding',async()=>{
 const f=await owner(),[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'A little room for something unplanned.') RETURNING id`;
 const session=(await createReviewSession(t.db as never,f.profileId,{id:randomUUID(),inspirationIds:[source.id]}))!,answerId=randomUUID();
 await t.sql`INSERT INTO review_answers(id,profile_id,session_id,question_job_id,input_hash,context_hash,question,answer,source_count) VALUES(${answerId},${f.profileId},${session.id},${randomUUID()},'synthetic','synthetic','What stayed with you?','I leave room to change my plans.',1)`;
 await t.sql`INSERT INTO review_answer_sources(profile_id,session_id,answer_id,inspiration_id,source_revision,referenced) VALUES(${f.profileId},${session.id},${answerId},${source.id},1,true)`;
 const job=await claimOnly('derive_review_answer');await processBackgroundJob(job);expect(wire).toHaveBeenCalledOnce();expect(review).toHaveBeenCalledOnce();
 const [signal]=await t.sql`SELECT statement,locked_at,id FROM signals WHERE profile_id=${f.profileId}`;expect(signal.statement).toBe('I leave room to reconsider plans.');
 expect((await t.sql`SELECT source_kind,input_scope,status FROM embedding_index_attempts WHERE profile_id=${f.profileId}`)).toEqual([{source_kind:'review_answer',input_scope:'statement',status:'committed'}]);
 expect((await t.sql`SELECT outcome,completed_version=requested_version AS done FROM embedding_index_work WHERE source_id=${signal.id}`)[0]).toEqual({outcome:'current',done:true});
 await processBackgroundJob(job);expect(wire).toHaveBeenCalledOnce();expect(review).toHaveBeenCalledOnce();expect(await t.sql`SELECT id FROM signals WHERE profile_id=${f.profileId}`).toHaveLength(1);
});
it('reuses a completed fallback in the real capture derivation and publishes one candidate without re-embedding its new signal',async()=>{
 const f=await owner(),text='A little room for something unplanned.',[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},${text}) RETURNING id`;
 const fallback=await claimOnly('index_embedding');await processBackgroundJob(fallback);await postgresBackgroundJobStore.markSucceeded(fallback,null);expect(wire).toHaveBeenCalledOnce();
 extract.mockResolvedValueOnce({statements:[{statement:'I leave room to reconsider plans.',quote:text,reason:null,relatedEvidence:[]}],category:null} as never);
 await enqueueDeriveSignals(f.profileId,source.id,'created');const job=await claimOnly('derive_signals');await processBackgroundJob(job);expect(extract).toHaveBeenCalledOnce();expect(wire).toHaveBeenCalledTimes(2);
 expect((await t.sql`SELECT source_kind,status FROM embedding_index_attempts WHERE profile_id=${f.profileId} ORDER BY started_at`)).toEqual([{source_kind:'inspiration',status:'committed'},{source_kind:'inspiration',status:'committed'}]);
 const [signal]=await t.sql`SELECT id,statement FROM signals WHERE profile_id=${f.profileId}`;expect(signal.statement).toBe('I leave room to reconsider plans.');
 expect((await t.sql`SELECT outcome,requested_version=completed_version AS done FROM embedding_index_work WHERE source_id=${signal.id}`)[0]).toEqual({outcome:'current',done:true});
});
it('keeps queue kind fairness and existing 60-start accounting with a model2 backlog',async()=>{
 const f=await owner();await t.sql`INSERT INTO inspirations(profile_id,text) SELECT ${f.profileId},'Synthetic source '||n FROM generate_series(1,100)n`;
 await t.sql`UPDATE background_jobs SET created_at=now()-interval '10 minutes',run_after=now()-interval '10 minutes' WHERE profile_id=${f.profileId}`;
 const [chat]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload) VALUES(${f.profileId},'generate_conversation_reply','{}'::jsonb) RETURNING id`;
 const seen:string[]=[];let delayMs=0;
 const run=await drainBackgroundJobs({limit:2,processor:async job=>{seen.push(job.type);if(job.type==='index_embedding'){const started=performance.now();await new Promise(r=>setTimeout(r,40));delayMs+=performance.now()-started;}}});
 expect(run.claimed).toBe(2);expect(seen).toEqual(['index_embedding','generate_conversation_reply']);expect(await t.sql`SELECT id FROM background_jobs WHERE id=${chat.id} AND status='succeeded'`).toHaveLength(1);expect(delayMs).toBeGreaterThanOrEqual(35);
 // Controlled delay is a per-job sensitivity sample, not a cloud forecast.
 console.info('[embedding-fairness-fixture]',JSON.stringify({indexBacklog:100,chatClaimPosition:2,precedingIndexSlots:1,controlledDelayMs:Math.round(delayMs)}));
 // Conversation/review jobs meter actual dispatch in their own durable
 // reservation, not this cheap synthetic processor. The source claim is1.
 expect((await postgresBackgroundJobStore.usageForAccount(f.accountId,new Date(Date.now()-3600000))).startedInWindow).toBe(1);
 await t.sql`INSERT INTO background_job_runs(account_id,job_id,attempt,started_at) SELECT ${f.accountId},gen_random_uuid(),1,now()-interval '1 second' FROM generate_series(1,59)`;
 const blocked=await drainBackgroundJobs({limit:1,processor:async()=>{throw Error('Budget must prevent work');}});expect(blocked.claimed).toBe(0);expect(blocked.deferred).toBeGreaterThan(0);expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId}`).toHaveLength(60);expect(wire).not.toHaveBeenCalled();
});

it('defers a real publication lock and resumes capture derivation from the staged vector without new HTTP',async()=>{
 const f=await owner();
 const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Synthetic capture held after validation.') RETURNING id`;
 const request=await enqueueDeriveSignals(f.profileId,source.id,'created');
 await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 hour' WHERE type='index_embedding'`;
 const peer=postgres(process.env.DB_CONNECTION_URL!,{max:1,prepare:false});
 let unlock!:()=>void;
 let holder:Promise<unknown>|undefined;
 wire.mockImplementationOnce(async(url,init)=>{
  expect(String(url)).toBe('https://openrouter.ai/api/v1/embeddings');
  expect(JSON.parse(String(init?.body)).model).toBe(EMBEDDING_2_SPACE.wireModel);
  await new Promise<void>(locked=>{
   holder=peer.begin(async tx=>{
    await tx`SELECT profile_id FROM generation_revisions WHERE profile_id=${f.profileId} FOR UPDATE`;
    await new Promise<void>(release=>{unlock=release;locked();});
   });
  });
  return Response.json({model:EMBEDDING_2_SPACE.wireModel,data:[{embedding:[1,...Array<number>(767).fill(0)]}]});
 });
 try {
  const blocked=await drainBackgroundJobs({limit:1,now:new Date(Date.now()+1000)});
  expect(blocked).toMatchObject({claimed:1,held:1,failed:0,retried:0});
  const [pending]=await t.sql`SELECT status,attempts,max_attempts,last_error,payload->'lockDeferral' AS lock_deferral,run_after
   FROM background_jobs WHERE id=${request.jobId}`;
  expect(pending).toMatchObject({status:'pending',attempts:0,max_attempts:3,last_error:'embedding_publication_pending',lock_deferral:{count:1}});
  expect((await t.sql`SELECT status FROM embedding_index_attempts WHERE profile_id=${f.profileId}`)).toEqual([{status:'received'}]);
  expect(await t.sql`SELECT id FROM inspiration_embeddings WHERE inspiration_id=${source.id}`).toHaveLength(0);
  expect(extract).not.toHaveBeenCalled();
  unlock();await holder;
  const next=new Date(new Date(pending.run_after).getTime()+1000);
  expect(await drainBackgroundJobs({limit:1,now:next})).toMatchObject({claimed:1,succeeded:1,failed:0});
  expect(extract).toHaveBeenCalledOnce();
  expect(wire).toHaveBeenCalledOnce();
  expect((await t.sql`SELECT status FROM embedding_index_attempts WHERE profile_id=${f.profileId}`)).toEqual([{status:'committed'}]);
  expect((await t.sql`SELECT count(*)::int AS n FROM background_job_runs WHERE job_id=${request.jobId}`)[0]?.n).toBe(2);
  expect((await t.sql`SELECT derived_at IS NOT NULL AS derived FROM inspiration_processing WHERE id=${request.receipt.id}`)[0]?.derived).toBe(true);
  expect((await t.sql`SELECT pending_embedding IS NULL AS cleared,requested_version=completed_version AS done FROM embedding_index_work WHERE source_id=${source.id}`)[0])
   .toEqual({cleared:true,done:true});
 } finally {unlock?.();await holder;await peer.end();}
});

async function reviewAnswer(profileId:string,sourceId:string){
 const session=(await createReviewSession(t.db as never,profileId,{id:randomUUID(),inspirationIds:[sourceId]}))!,answerId=randomUUID();
 await t.sql`INSERT INTO review_answers(id,profile_id,session_id,question_job_id,input_hash,context_hash,question,answer,source_count) VALUES(${answerId},${profileId},${session.id},${randomUUID()},'synthetic','synthetic','What stayed with you?','I leave room to change my plans.',1)`;
 await t.sql`INSERT INTO review_answer_sources(profile_id,session_id,answer_id,inspiration_id,source_revision,referenced) VALUES(${profileId},${session.id},${answerId},${sourceId},1,true)`;
 const [job]=await t.sql`SELECT id FROM background_jobs WHERE type='derive_review_answer' AND profile_id=${profileId} AND payload->>'answerId'=${answerId}`;
 return {jobId:job.id as string,answerId,sessionId:session.id as string};
}
const supported=()=>vi.fn(async(input:{sources:Array<{id:string}>;claims:Array<{signalId:string}>})=>({assessments:input.claims.map(claim=>({signalId:claim.signalId,verdict:'supported' as const,sourceIds:[input.sources[0]!.id]}))}));
it('commits support corrections, then holds capture discovery for an unenrolled profile without blocking support state, and resumes after enrollment',async()=>{
 const f=await owner(false);await building(f.profileId);const text='A little room for something unplanned.',[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},${text}) RETURNING id`;
 const [cited]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${f.profileId},'I keep space open in my plans.') RETURNING id`;
 await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${cited.id},${source.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${source.id}`;
 // An edit leaves that support stale; correcting it needs no embedding space.
 await t.sql`UPDATE inspirations SET text=${text+' Edited.'} WHERE id=${source.id}`;
 const request=await enqueueDeriveSignals(f.profileId,source.id,'edited');await onlyRunnable('derive_signals');
 // An earlier failure's diagnostic is the derivation retry guard's input; a hold keeps it.
 await t.sql`UPDATE background_jobs SET last_error='{"category":"unexpected"}' WHERE id=${request.jobId}`;
 const support=supported(),touched=onlyTheseModelCalls({assessSignalSupport:support}),before=Date.now();
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:1,failed:0,retried:0});
 expect(support).toHaveBeenCalledOnce();expect(touched).not.toHaveBeenCalled();expect(wire).not.toHaveBeenCalled();
 const [held]=await t.sql`SELECT status,attempts,last_error,run_after,request_version::text AS version,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${request.jobId}`;
 expect(held).toMatchObject({status:'pending',attempts:0,last_error:'{"category":"unexpected"}',mark:held.version});
 expect(new Date(held.run_after).getTime()).toBeGreaterThanOrEqual(before+EMBEDDING_SPACE_RECHECK_MS);
 // The support review was paid for in this claim, so the claim stays in the budget.
 expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId} AND job_id=${request.jobId}`).toHaveLength(1);
 expect((await postgresBackgroundJobStore.usageForAccount(f.accountId,new Date(Date.now()-3600000))).startedInWindow).toBe(1);
 expect(await loadSignalSupportWorkState(getDb(),f.profileId)).toMatchObject({active:false,pending:false,failed:false});
 await expect(assertSignalSupportSettled(getDb(),f.profileId,new Date())).resolves.toBeUndefined();
 expect(await loadInspirationProcessingStatus(getDb(),{profileId:f.profileId,inspirationId:source.id})).toMatchObject({stage:'derivation',phase:'waiting',canRetry:false});
 // Still unenrolled at the next check: held again, the committed correction reused.
 // The reading that correction requested runs meanwhile; it does not wait on discovery.
 expect(await drainBackgroundJobs({limit:2,now:new Date(new Date(held.run_after).getTime()+1000)})).toMatchObject({claimed:2,succeeded:1,held:1,failed:0});
 expect(support).toHaveBeenCalledOnce();expect(touched).not.toHaveBeenCalled();
 // That re-check spent nothing, so its claim is handed back to the budget.
 expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId} AND job_id=${request.jobId}`).toHaveLength(1);
 // New input does not wait for the hourly check, and is support work until it runs.
 await t.sql`UPDATE inspirations SET text=${text+' Edited twice.'} WHERE id=${source.id}`;
 await enqueueDeriveSignals(f.profileId,source.id,'edited');
 expect(new Date((await t.sql`SELECT run_after FROM background_jobs WHERE id=${request.jobId}`)[0].run_after).getTime()).toBeLessThanOrEqual(Date.now());
 expect(await loadSignalSupportWorkState(getDb(),f.profileId)).toMatchObject({active:true});
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:1,failed:0});expect(support).toHaveBeenCalledTimes(2);
 await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type='refresh_top_of_mind' AND status='pending'`;expect(touched).not.toHaveBeenCalled();
 const [again]=await t.sql`SELECT run_after FROM background_jobs WHERE id=${request.jobId}`;
 await enroll(f.profileId);
 // The coverage an activation proves for existing statements; the capture itself is indexed by its derivation.
 await indexEmbeddingSource(getDb(),{profileId:f.profileId,sourceKind:'signal',sourceId:cited.id,space:EMBEDDING_2_SPACE.id});
 expect((await t.sql`SELECT outcome FROM embedding_index_work WHERE profile_id=${f.profileId} AND source_kind='signal'`)[0].outcome).toBe('current');wire.mockClear();
 onlyTheseModelCalls({assessSignalSupport:support,extractSignalCandidates:extract,judgeSignalMatch:async()=>({relation:'same'})});
 extract.mockResolvedValueOnce({statements:[{statement:'I leave room to reconsider plans.',quote:text+' Edited twice.',reason:null,relatedEvidence:[]}],category:null} as never);
 expect(await drainBackgroundJobs({limit:1,now:new Date(new Date(again.run_after).getTime()+1000)})).toMatchObject({claimed:1,succeeded:1,held:0,failed:0});
 expect(support).toHaveBeenCalledTimes(2);expect(extract).toHaveBeenCalledOnce();expect(wire).toHaveBeenCalled();
 expect((await t.sql`SELECT status,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${request.jobId}`)[0]).toEqual({status:'succeeded',mark:null});
 expect((await t.sql`SELECT statement FROM signals WHERE profile_id=${f.profileId}`).map(r=>r.statement)).toContain('I leave room to reconsider plans.');
});
it('runs review-answer support claims, then holds discovery for an unenrolled profile, and resumes after enrollment',async()=>{
 const f=await owner(false);await building(f.profileId);const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'A little room for something unplanned.') RETURNING id`;
 const answer=await reviewAnswer(f.profileId,source.id);
 const [claim]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${f.profileId},'I keep space open in my plans.') RETURNING id`;
 await t.sql`INSERT INTO signal_review_evidence(profile_id,signal_id,session_id,answer_id,statement_revision,answer_revision,source_count,question_context_included) VALUES(${f.profileId},${claim.id},${answer.sessionId},${answer.answerId},1,1,1,true)`;
 await onlyRunnable('derive_review_answer');
 const assess=vi.fn(async(input:any)=>({assessments:input.claims.map((row:any)=>({signalId:row.signalId,verdict:'supported',quote:input.answer})),statements:[]}));
 const touched=onlyTheseModelCalls({deriveReviewAnswer:assess});
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:1,failed:0,retried:0});
 expect(touched).not.toHaveBeenCalled();expect(wire).not.toHaveBeenCalled();
 expect(assess).toHaveBeenCalledOnce();expect(assess.mock.calls[0]![0]).toMatchObject({discover:false});
 const [held]=await t.sql`SELECT status,attempts,last_error,run_after,request_version::text AS version,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${answer.jobId}`;
 expect(held).toMatchObject({status:'pending',attempts:0,last_error:null,mark:held.version});
 // The metered support call stays counted after the hold.
 expect(await t.sql`SELECT id FROM review_model_runs WHERE job_id=${answer.jobId}`).toHaveLength(1);
 expect((await postgresBackgroundJobStore.usageForAccount(f.accountId,new Date(Date.now()-3600000))).startedInWindow).toBeGreaterThanOrEqual(1);
 expect(await loadSignalSupportWorkState(getDb(),f.profileId)).toMatchObject({active:false});
 await enroll(f.profileId);
 await indexEmbeddingSource(getDb(),{profileId:f.profileId,sourceKind:'signal',sourceId:claim.id,space:EMBEDDING_2_SPACE.id});wire.mockClear();
 onlyTheseModelCalls({deriveReviewAnswer:review,judgeSignalMatch:async()=>({relation:'same'})});
 await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type='refresh_top_of_mind' AND status='pending'`;
 expect(await drainBackgroundJobs({limit:1,now:new Date(new Date(held.run_after).getTime()+1000)})).toMatchObject({claimed:1,succeeded:1,held:0,failed:0});
 expect(review).toHaveBeenCalledOnce();expect(review.mock.calls[0]![0]).toMatchObject({discover:true});expect(wire).toHaveBeenCalledOnce();
 expect((await t.sql`SELECT statement FROM signals WHERE profile_id=${f.profileId}`).map(r=>r.statement)).toContain('I leave room to reconsider plans.');
});
it('holds a statement re-embed for an unenrolled profile and marks it for the activation wake',async()=>{
 const f=await owner(false),[signal]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${f.profileId},'The wording I chose myself.') RETURNING id`;
 const request=await enqueueSignalReembed(f.profileId,signal.id);await onlyRunnable('reembed_signal');
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:1,failed:0,retried:0});expect(wire).not.toHaveBeenCalled();
 const [held]=await t.sql`SELECT status,attempts,last_error,run_after,request_version::text AS version,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${request.jobId}`;
 expect(held).toMatchObject({status:'pending',attempts:0,last_error:null,mark:held.version});expect(new Date(held.run_after).getTime()).toBeGreaterThan(Date.now()+60_000);
});
it('lets an unsettled support review retry instead of recording an embedding-space wait',async()=>{
 const f=await owner(false);await building(f.profileId);const text='A little room for something unplanned.',[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},${text}) RETURNING id`;
 const [cited]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${f.profileId},'I keep space open in my plans.') RETURNING id`;
 await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${cited.id},${source.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${source.id}`;
 await t.sql`UPDATE inspirations SET text=${text+' Edited.'} WHERE id=${source.id}`;
 const request=await enqueueDeriveSignals(f.profileId,source.id,'edited');await onlyRunnable('derive_signals');
 const unavailable=vi.fn(async()=>{throw Error('Synthetic provider outage');}),touched=onlyTheseModelCalls({assessSignalSupport:unavailable});
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:0});
 expect(unavailable).toHaveBeenCalledOnce();expect(touched).not.toHaveBeenCalled();expect(wire).not.toHaveBeenCalled();
 const [row]=await t.sql`SELECT last_error,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${request.jobId}`;
 expect(row.mark).toBeNull();expect(row.last_error).not.toBeNull();
 expect(await loadSignalSupportWorkState(getDb(),f.profileId)).toMatchObject({pending:true});
});
it('re-holds a settled wait before the derivation retry guard could read it as a failure',async()=>{
 const f=await owner(false);await building(f.profileId);const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'A little room for something unplanned.') RETURNING id`;
 const request=await enqueueDeriveSignals(f.profileId,source.id,'created');await onlyRunnable('derive_signals');
 await t.sql`UPDATE background_jobs SET last_error='{"category":"unexpected"}' WHERE id=${request.jobId}`;
 const touched=onlyTheseModelCalls();
 expect(await drainBackgroundJobs({limit:1})).toMatchObject({claimed:1,held:1});
 // Without its receipt the retry guard reports this claim stale and would settle it unrun.
 await t.sql`DELETE FROM inspiration_processing WHERE inspiration_id=${source.id}`;
 const [held]=await t.sql`SELECT run_after,attempts FROM background_jobs WHERE id=${request.jobId}`;
 expect(await drainBackgroundJobs({limit:1,now:new Date(new Date(held.run_after).getTime()+1000)})).toMatchObject({claimed:1,held:1,succeeded:0,failed:0});
 expect((await t.sql`SELECT status,attempts,last_error FROM background_jobs WHERE id=${request.jobId}`)[0]).toEqual({status:'pending',attempts:held.attempts,last_error:'{"category":"unexpected"}'});
 expect(touched).not.toHaveBeenCalled();
 expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${f.accountId}`).toHaveLength(0);
});
it('re-checks a held review answer within seconds when its answer changes or new work is requested',async()=>{
 const f=await owner(false);await building(f.profileId);const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'A little room for something unplanned.') RETURNING id`;
 const answer=await reviewAnswer(f.profileId,source.id);await onlyRunnable('derive_review_answer');
 const touched=onlyTheseModelCalls(),hold=async()=>{expect(await drainBackgroundJobs({limit:1,now:new Date(Date.now()+10_000)})).toMatchObject({claimed:1,held:1});
  const [row]=await t.sql`SELECT run_after,request_version::text AS version,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${answer.jobId}`;
  expect(row.mark).toBe(row.version);expect(new Date(row.run_after).getTime()).toBeGreaterThan(Date.now()+60_000);};
 const due=async()=>expect(new Date((await t.sql`SELECT run_after FROM background_jobs WHERE id=${answer.jobId}`)[0].run_after).getTime()).toBeLessThanOrEqual(Date.now()+6_000);
 await hold();
 // The answer's own trigger requests the new work.
 await t.sql`UPDATE review_answers SET answer='I leave room to change my plans, mostly.' WHERE id=${answer.answerId}`;await due();
 await hold();
 await getDb().transaction(tx=>enqueueReviewAnswerDerivation(f.profileId,answer.sessionId,answer.answerId,tx));await due();
 expect(touched).not.toHaveBeenCalled();
});
