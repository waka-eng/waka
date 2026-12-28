/** WHAT THIS MOCKS, AND WHY (gate G6): global `fetch` accepts only the
 * fixed OpenRouter embedding endpoint and returns synthetic vectors;
 * `ModelProvider` supplies grounded fixtures. Actual factory, dispatcher,
 * claim/60-start budget, progress, source fences and publications execute. */
import {randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {getDb} from './db.js';
import {postgresBackgroundJobStore,processBackgroundJob,drainBackgroundJobs,enqueueDeriveSignals,enqueueTopOfMindRefresh,hasNearTermRequestedReading,readBackgroundJobRecoveryState} from './queue.js';
import {prepareBackgroundJobWake} from './background-job-wake.js';
import * as notices from './job-failure-notices.js';
import {enableFixtureEmbedding2} from '../../test/helpers/embedding2.js';
import {EMBEDDING_2_SPACE} from './embedding-2-space.js';
import {EMBEDDING_2_CANDIDATE_POLICY} from './embedding-policy.js';
import {setDefaultModelProviderForTests,type ModelProvider} from './model-provider.js';
import {ModelConfigurationError} from './model-routing.js';
import {createReviewSession} from './review-sessions.js';
import {Hono} from 'hono';
import type {AuthEnv} from './middleware.js';
import {createInspirationsRoutes} from '../routes/inspirations.js';
let t:TestDatabase;const originalUrl=process.env.DB_CONNECTION_URL!,wire=vi.fn<typeof fetch>();
const extract=vi.fn(async()=>({statements:[],category:null})),review=vi.fn(async(input:any)=>({assessments:[],statements:[{statement:'I leave room to reconsider plans.',quote:input.answer}]}));
beforeAll(async()=>{t=await createTestDatabase();const url=new URL(originalUrl);url.searchParams.set('options','-c search_path='+t.schemaName);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();vi.stubEnv('OPENROUTER_API_KEY','SYNTHETIC_EMBEDDING_TEST_CREDENTIAL');vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN','0');vi.stubEnv('WAKA_DB_POOL_MAX','1');wire.mockReset();extract.mockClear();review.mockClear();wire.mockImplementation(async(url,init)=>{if(String(url)!=='https://openrouter.ai/api/v1/embeddings')throw Error('Unexpected synthetic network boundary');const body=JSON.parse(String(init?.body));expect(body.model).toBe(EMBEDDING_2_SPACE.wireModel);expect(body.input).toMatch(/^title: none \| text: /);expect(body).not.toHaveProperty('input_type');expect(body).not.toHaveProperty('task_type');expect(body.provider).toMatchObject({only:['google-ai-studio'],allow_fallbacks:false,require_parameters:true});return Response.json({model:'gemini-embedding-2',data:[{index:0,embedding:[1,...Array<number>(767).fill(0)]}],usage:{prompt_tokens:12,total_tokens:12,cost:0.0000024}});});vi.stubGlobal('fetch',wire);setDefaultModelProviderForTests({name:'synthetic',extractSignalCandidates:extract,deriveReviewAnswer:review,judgeSignalMatch:async()=>({relation:'same'})} as unknown as ModelProvider);});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllGlobals();vi.unstubAllEnvs();process.env.DB_CONNECTION_URL=originalUrl;await t?.cleanup();});
async function owner(active=true){const[a]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`,[p]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a.id},'human','Synthetic') RETURNING id`;if(active)await t.sql`INSERT INTO profile_embedding_indexes(profile_id,active_space,active_epoch,active_threshold_policy) VALUES(${p.id},${EMBEDDING_2_SPACE.id},1,${EMBEDDING_2_CANDIDATE_POLICY})`;return{accountId:a.id as string,profileId:p.id as string};}
async function claimOnly(type:string){await t.sql`UPDATE background_jobs SET run_after=CASE WHEN type::text=${type} THEN now()-interval '1 second' ELSE now()+interval '1 day' END WHERE status='pending'`;const job=await postgresBackgroundJobStore.claimNext(new Date());expect(job?.type).toBe(type);return job!;}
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
 await t.sql`UPDATE background_jobs SET run_after=now()-interval '1 second' WHERE id=${first.id}`;const second=await claimOnly('index_embedding');await processBackgroundJob(second);await postgresBackgroundJobStore.markSucceeded(second,null);expect(wire).toHaveBeenCalledTimes(2);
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
 /* Due a second ago: the database stamps microseconds and the drain asks in milliseconds, so a job made in the same millisecond is not due yet. */
 const [chat]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload,created_at,run_after) VALUES(${f.profileId},'generate_conversation_reply','{}'::jsonb,now()-interval '1 second',now()-interval '1 second') RETURNING id`;
 const seen:string[]=[];let delayMs=0;
 const run=await drainBackgroundJobs({limit:2,processor:async job=>{seen.push(job.type);if(job.type==='index_embedding'){const started=performance.now();await new Promise(r=>setTimeout(r,40));delayMs+=performance.now()-started;}}});
 expect(run.claimed).toBe(2);/* A waiting reply is first since 2026-12-28; the backlog still gets its turn. */expect(seen).toEqual(['generate_conversation_reply','index_embedding']);expect(await t.sql`SELECT id FROM background_jobs WHERE id=${chat.id} AND status='succeeded'`).toHaveLength(1);expect(delayMs).toBeGreaterThanOrEqual(35);
 // Controlled delay is a per-job sensitivity sample, not a cloud forecast.
 console.info('[embedding-fairness-fixture]',JSON.stringify({indexBacklog:100,chatClaimPosition:1,precedingIndexSlots:0,controlledDelayMs:Math.round(delayMs)}));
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

it('parks linked save and reading on their original requests without spending, scheduling or exposing stale support', async () => {
 await owner();
 await owner();
 const ownerFixture = await owner(false);
 const {profileId, accountId} = ownerFixture;
 const [source] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profileId},'Before I chose a plan.') RETURNING id`;
 const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${profileId},'I leave room to reconsider plans.') RETURNING id`;
 await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES(${profileId},${profileId},${signal.id},${source.id})`;
 await t.sql`UPDATE inspirations SET text='I set a new plan after reflection.' WHERE id=${source.id}`;
 await t.sql`DELETE FROM profile_embedding_indexes WHERE profile_id=${profileId}`;
 const save = await enqueueDeriveSignals(profileId,source.id,'edited');
 await t.sql`INSERT INTO background_job_runs(account_id,job_id,request_version,attempt,started_at)
   VALUES(${accountId},${save.jobId},${save.requestVersion}::bigint,1,now()-interval '1 minute')`;
 await t.sql`UPDATE background_jobs SET attempts=1 WHERE id=${save.jobId}`;
 const assess = vi.fn(async (input: Parameters<ModelProvider['assessSignalSupport']>[0]) => ({
   assessments: input.claims.map(claim => ({signalId:claim.signalId,verdict:'unsupported' as const,sourceIds:[]})),
 }));
 setDefaultModelProviderForTests({name:'synthetic',extractSignalCandidates:extract,assessSignalSupport:assess} as unknown as ModelProvider);
 const notice = vi.spyOn(notices, 'deliverTerminalJobNotices');
 try {
   const due = new Date(Date.now()+1000);
   expect(await drainBackgroundJobs({limit:1,now:due})).toMatchObject({claimed:1,held:1,failed:0,retried:0});
   const [reading] = await t.sql`SELECT id,request_version::text FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_top_of_mind' AND status='pending'`;
   const refresh = reading ? {jobId:reading.id,requestVersion:reading.request_version} : await enqueueTopOfMindRefresh(profileId,'signals_changed');
   expect(await drainBackgroundJobs({now:new Date(Date.now()+2000)})).toMatchObject({claimed:1,held:1,failed:0});
   const [parked] = await t.sql`SELECT status,attempts,max_attempts,request_version::text,last_error,locked_at,
     payload->>'embeddingPolicyWaitVersion' AS waiting,
     to_char(run_after AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "runAfter"
     FROM background_jobs WHERE id=${save.jobId}`;
   expect(parked).toMatchObject({status:'pending',attempts:1,max_attempts:3,request_version:save.requestVersion,waiting:save.requestVersion,last_error:null,locked_at:null});
   const app = humanApp(ownerFixture);
   const url = '/api/inspirations/'+source.id+'/processing';
   expect(await (await app.request(url)).json()).toMatchObject({phase:'waiting',stage:'derivation',runAfter:null,canRetry:false,receipt:{id:save.receipt.id}});
   expect(await (await app.request('/api/inspirations/processing')).json()).toMatchObject({failed:0,items:[{phase:'waiting',stage:'derivation',runAfter:null}]});
   const [support] = await t.sql`SELECT current FROM signal_support_edges(${signal.id})`;
   expect(support?.current).toBe(false);
   const future = new Date(Date.now()+3600000);
   expect(await prepareBackgroundJobWake({kind:'pending',profileId,runAfter:parked.runAfter,token:randomUUID()},future)).toBe(false);
   expect(await hasNearTermRequestedReading([{id:refresh.jobId,profileId,requestVersion:refresh.requestVersion}],getDb(),future)).toBe(false);
   expect(await readBackgroundJobRecoveryState(getDb(),future)).toMatchObject({overdue:0,exhaustedLeases:0});
   expect(await drainBackgroundJobs({now:future})).toMatchObject({claimed:0,held:0});
   expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${accountId}`).toHaveLength(1);
   expect(assess).not.toHaveBeenCalled();
   expect(extract).not.toHaveBeenCalled();
   expect(wire).not.toHaveBeenCalled();
   expect(notice).not.toHaveBeenCalled();

   // Reproduce committed valid policy and prepared work, without running a migration operator.
   await enableFixtureEmbedding2(t,profileId);
   await t.sql`SELECT embedding_index_request(${profileId}::uuid,'inspiration',${source.id}::uuid,'personal')`;
   await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE profile_id=${profileId} AND id<>${save.jobId} AND status='pending'`;
   expect(await prepareBackgroundJobWake({kind:'pending',profileId,runAfter:parked.runAfter,token:randomUUID()},future)).toBe(true);
   // Simulate drift after a real support commit, before the original
   // post-support policy read. The paid phase keeps its accounting.
   await t.sql`CREATE FUNCTION drift_after_fixture_save_support() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN
       UPDATE profile_embedding_indexes SET active_threshold_policy='synthetic-rejected-policy' WHERE profile_id=NEW.profile_id;
       RETURN NEW;
     END $$`;
   await t.sql`CREATE TRIGGER drift_after_fixture_save_support AFTER INSERT ON signal_support_reviews
     FOR EACH ROW EXECUTE FUNCTION drift_after_fixture_save_support()`;
   try {
     expect(await drainBackgroundJobs({limit:1,now:future})).toMatchObject({claimed:1,held:1,failed:0});
     expect(await t.sql`SELECT id FROM background_job_runs WHERE job_id=${save.jobId}`).toHaveLength(2);
     expect(assess).toHaveBeenCalledOnce();
     expect(extract).not.toHaveBeenCalled();
     expect(wire).not.toHaveBeenCalled();
   } finally {
     await t.sql`DROP TRIGGER drift_after_fixture_save_support ON signal_support_reviews`;
     await t.sql`DROP FUNCTION drift_after_fixture_save_support()`;
   }
   await enableFixtureEmbedding2(t,profileId);
   expect(await drainBackgroundJobs({limit:1,now:new Date(future.getTime()+1000)})).toMatchObject({claimed:1,succeeded:1,failed:0});
   expect(await t.sql`SELECT status,attempts,request_version::text,completed_version::text, payload ? 'embeddingPolicyWaitVersion' AS waiting
     FROM background_jobs WHERE id=${save.jobId}`).toEqual([{
       status:'succeeded',attempts:2,request_version:save.requestVersion,completed_version:save.requestVersion,waiting:false,
     }]);
   expect(assess).toHaveBeenCalledOnce();
   expect(extract).toHaveBeenCalledOnce();
   expect(wire).toHaveBeenCalledOnce();
   expect(await t.sql`SELECT id FROM background_job_runs WHERE account_id=${accountId} AND job_id=${save.jobId}`).toHaveLength(3);
   expect(notice).not.toHaveBeenCalled();
 } finally { notice.mockRestore(); }
});

it('finishes blank unlinked and excluded saves without an active policy or any model calls', async () => {
 const f = await owner(false);
 const [blank] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},' ') RETURNING id`;
 const save = await enqueueDeriveSignals(f.profileId,blank.id,'created');
 expect(await drainBackgroundJobs({now:new Date(Date.now()+1000)})).toMatchObject({succeeded:1,held:0,failed:0});
 expect(await (await humanApp(f).request('/api/inspirations/'+blank.id+'/processing')).json())
   .toMatchObject({phase:'ready',receipt:{id:save.receipt.id}});
 const [hidden] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Synthetic erased source') RETURNING id`;
 const erase = await enqueueDeriveSignals(f.profileId,hidden.id,'created');
 await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${hidden.id}`;
 expect(await drainBackgroundJobs({now:new Date(Date.now()+1000)})).toMatchObject({succeeded:1,held:0,failed:0});
 expect(await t.sql`SELECT status FROM background_jobs WHERE id=${erase.jobId}`).toEqual([{status:'succeeded'}]);
 expect(extract).not.toHaveBeenCalled();
 expect(wire).not.toHaveBeenCalled();
});

it('allows cached save processing with no OpenRouter key and keeps generation configuration failure terminal', async () => {
 const f = await owner();
 const [cached] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Previously indexed synthetic words.') RETURNING id`;
 const [other] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Another previously indexed save.') RETURNING id`;
 expect(await drainBackgroundJobs({limit:2,now:new Date(Date.now()+1000)})).toMatchObject({claimed:2,succeeded:2});
 wire.mockClear();
 vi.stubEnv('OPENROUTER_API_KEY','');
 await enqueueDeriveSignals(f.profileId,cached.id,'created');
 expect(await drainBackgroundJobs({now:new Date(Date.now()+1000)})).toMatchObject({claimed:1,succeeded:1,failed:0});
 expect(extract).toHaveBeenCalledOnce();
 expect(wire).not.toHaveBeenCalled();

 const save = await enqueueDeriveSignals(f.profileId,other.id,'created');
 extract.mockRejectedValueOnce(new ModelConfigurationError('Synthetic generation configuration failure'));
 const notice = vi.spyOn(notices,'deliverTerminalJobNotices');
 try {
   expect(await drainBackgroundJobs({now:new Date(Date.now()+1000)})).toMatchObject({claimed:1,held:0,failed:1});
   expect(await t.sql`SELECT status,last_error,payload->>'failureDisposition' AS disposition
     FROM background_jobs WHERE id=${save.jobId}`).toEqual([{status:'failed',last_error:'model_configuration',disposition:'permanent'}]);
   expect(notice).toHaveBeenCalledExactlyOnceWith(getDb(),save.jobId);
   expect(await t.sql`SELECT id FROM embedding_index_attempts WHERE source_id=${other.id}`).toHaveLength(1);
   expect(extract).toHaveBeenCalledTimes(2);
   expect(wire).not.toHaveBeenCalled();
 } finally { notice.mockRestore(); }
});

it('parks the companion index job on a rejected policy instead of rerunning inactive work', async () => {
 const f = await owner();
 await t.sql`UPDATE profile_embedding_indexes SET active_threshold_policy='synthetic-rejected-policy' WHERE profile_id=${f.profileId}`;
 const [source] = await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Synthetic index work awaiting valid policy.') RETURNING id`;
 const [job] = await t.sql`UPDATE background_jobs SET payload=payload||jsonb_build_object('pendingWake', jsonb_build_object(
   'kind','pending','profileId',profile_id,'token',gen_random_uuid(),
   'runAfter',to_char(run_after AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
   WHERE profile_id=${f.profileId} AND type='index_embedding' RETURNING id,request_version::text`;
 const now = new Date(Date.now()+1000);
 expect(await drainBackgroundJobs({now})).toMatchObject({claimed:1,held:1,failed:0});
 expect(await drainBackgroundJobs({now})).toMatchObject({claimed:0});
 expect(await t.sql`SELECT id FROM background_job_runs WHERE job_id=${job.id}`).toHaveLength(0);
 expect(wire).not.toHaveBeenCalled();
 await enableFixtureEmbedding2(t,f.profileId);
 expect(await drainBackgroundJobs({now})).toMatchObject({claimed:1,succeeded:1,failed:0});
 expect(await t.sql`SELECT status,request_version::text,completed_version::text FROM background_jobs WHERE id=${job.id}`)
   .toEqual([{status:'succeeded',request_version:job.request_version,completed_version:job.request_version}]);
 expect(await t.sql`SELECT status FROM embedding_index_attempts WHERE source_id=${source.id}`).toEqual([{status:'committed'}]);
 expect(wire).toHaveBeenCalledOnce();
});
