import {enableFixtureEmbedding2} from '../../test/helpers/embedding2.js';
import {resolveConversationOpening} from '../lib/conversation-opening.js';
/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies owned
 * sessions and `ModelProvider` returns controlled replies. Real routes,
 * queue claims, dispatch accounting, memory fences and SQL transactions run.
 * Semantic lookup cases also inject query vectors and a no-op lease callback;
 * the existing processBackgroundJob cases retain real lease-fence coverage.
 * The missing-fence race wraps only a completed empty SQL read to control
 * interleaving; its SQL, conflict handling and locks remain real.
 * No remote database or paid provider is used. */
import {randomUUID} from 'node:crypto';
import postgres from 'postgres';
import {drizzle} from 'drizzle-orm/postgres-js';
import * as dbSchema from '../db/index.js';
import {Hono} from 'hono';
import {describe,afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createConversationRoutes} from './conversations.js';
import type {AuthEnv} from '../lib/middleware.js';
import {getDb} from '../lib/db.js';
import {setDefaultModelProviderForTests,type ConversationReplyInput,type ConversationReplyResult,type ModelProvider} from '../lib/model-provider.js';
import {postgresBackgroundJobStore,processBackgroundJob} from '../lib/queue.js';
import {assembleProfileExport} from '../lib/profile-export.js';
import {processConversationReply} from '../lib/conversation-replies.js';
import {ensureInspirationEmbedding} from '../lib/inspiration-embeddings.js';
import {indexEmbeddingSource} from '../lib/embedding-indexer.js';
import {EMBEDDING_2_SPACE} from '../lib/embedding-2-space.js';
import {EMBEDDING_2_CANDIDATE_POLICY} from '../lib/embedding-policy.js';
let t:TestDatabase,during:(()=>Promise<void>)|null=null;
const connection=process.env.DB_CONNECTION_URL!;
const answer=vi.fn<(input:ConversationReplyInput)=>Promise<ConversationReplyResult>>(async(input)=>{await during?.();return {answer:'A small experiment may help you compare these priorities.',followUpQuestion:'What would you most like that experiment to clarify?',citations:input.sources.length?[{sourceNumber:1,quote:input.sources[0].text.slice(0,80)}]:[]};});
beforeAll(async()=>{vi.stubEnv('WAKA_DB_POOL_MAX','1');t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();during=null;answer.mockClear();vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');setDefaultModelProviderForTests({name:'conversation-fixture',answerConversation:answer} as unknown as ModelProvider);});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});
async function fixture(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profile.id},'A quiet morning gives me room for an experiment.') RETURNING id`;
  const app=new Hono<AuthEnv>();app.route('/conversations',createConversationRoutes({getDatabase:()=>t.db as never,authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'fixture@example.test'},profile:{id:profile.id,accountId:account.id,type:'human',name:'Fixture',preferredLocale:'en-US'}});await next();}}));
  const id=randomUUID(),messageId=randomUUID();
  const post=(suffix:string,body:unknown)=>app.request(`/conversations${suffix}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  await post('',{id});await post(`/${id}/messages`,{id:messageId,content:'How could a quiet morning help me decide?',revision:0});
  const request=(afterRequestId:string|null=null)=>post(`/${id}/replies`,{messageId,afterRequestId});
  const state=async()=>await(await app.request(`/conversations/${id}/reply`)).json() as any;
  return {app,id,messageId,post,request,state,sourceId:source.id as string,profileId:profile.id as string,accountId:account.id as string};
}
async function claim(){
  await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type::text<>'generate_conversation_reply'`;
  const job=await postgresBackgroundJobStore.claimNext(new Date());expect(job?.type).toBe('generate_conversation_reply');return job!;
}
async function model2(f:Awaited<ReturnType<typeof fixture>>){
 await t.sql`UPDATE profile_embedding_indexes SET active_space=${EMBEDDING_2_SPACE.id},active_epoch=1,active_threshold_policy=${EMBEDDING_2_CANDIDATE_POLICY} WHERE profile_id=${f.profileId}`;
 await t.sql`INSERT INTO embedding_index_work(profile_id,space,source_kind,source_id,input_scope) VALUES(${f.profileId},${EMBEDDING_2_SPACE.id},'inspiration',${f.sourceId},'personal') ON CONFLICT DO NOTHING`;
 const vector=[1,...Array<number>(767).fill(0)];await indexEmbeddingSource(t.db,{profileId:f.profileId,sourceKind:'inspiration',sourceId:f.sourceId,space:EMBEDDING_2_SPACE.id},{client:{model:EMBEDDING_2_SPACE.id,embed:async()=>vector}});return vector;
}
it('uses current model2 memory while an unrelated capture remains pending, without a global indexing hold',async()=>{
 const f=await fixture(),vector=await model2(f);await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'An unrelated unfinished source.')`;
 await f.request();const job=await claim(),embed=vi.fn(async()=>vector);await processConversationReply(t.db as never,job,f.id,(await f.state()).requestId,async()=>{},{embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
 expect(embed).toHaveBeenCalledOnce();expect(answer).toHaveBeenCalledOnce();expect((await f.state()).phase).toBe('ready');expect(answer.mock.calls[0][0].sources.some(source=>source.text.includes('quiet morning'))).toBe(true);
});
it.each(['lookup','publication'] as const)('fences a model2 epoch change during %s without publishing or changing human words',async phase=>{
 const f=await fixture(),vector=await model2(f);await f.request();const job=await claim(),change=async()=>{await t.sql`UPDATE profile_embedding_indexes SET active_epoch=2 WHERE profile_id=${f.profileId}`;};
 if(phase==='publication')during=change;
 const embed=vi.fn(async()=>{if(phase==='lookup')await change();return vector;});await processConversationReply(t.db as never,job,f.id,(await f.state()).requestId,async()=>{},{embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
 expect((await f.state()).phase).toBe('stale');expect(answer).toHaveBeenCalledTimes(phase==='lookup'?0:1);expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${f.id} AND role='assistant'`).toHaveLength(0);expect((await t.sql`SELECT content FROM conversation_messages WHERE id=${f.messageId}`)[0].content).toBe('How could a quiet morning help me decide?');
});
it('rejects an old native admission after a model2 policy change before any provider dispatch',async()=>{
 const f=await fixture();await f.request();const vector=await model2(f),job=await claim(),embed=vi.fn(async()=>vector);
 await processConversationReply(t.db as never,job,f.id,(await f.state()).requestId,async()=>{},{embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});expect((await f.state()).phase).toBe('stale');expect(embed).not.toHaveBeenCalled();expect(answer).not.toHaveBeenCalled();
});
it('keeps mixed embedding spaces in legacy both chats lexical and fences both owned memories at publication',async()=>{
 const f=await fixture(),vector=await model2(f),[agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Retained agent') RETURNING id`,[source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${agent.id},'A quiet morning supports an agent experiment.') RETURNING id`;
 await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding) VALUES(${agent.id},${source.id},'gemini-embedding-001','personal',768,'historical',${JSON.stringify(vector)}::jsonb)`;
 await t.sql`UPDATE conversations SET perspective='both',agent_profile_id=${agent.id} WHERE id=${f.id}`;await f.request();const job=await claim(),embed=vi.fn(async()=>vector);
 during=async()=>{await t.sql`UPDATE inspirations SET text='Changed agent memory while the answer was in flight.' WHERE id=${source.id}`;};
 await processConversationReply(t.db as never,job,f.id,(await f.state()).requestId,async()=>{},{embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
 expect(embed).not.toHaveBeenCalled();expect(answer).toHaveBeenCalledOnce();expect(new Set(answer.mock.calls[0][0].sources.map(source=>source.owner))).toEqual(new Set(['person','agent']));expect((await f.state()).phase).toBe('stale');
});
it('polls an active reply in one statement snapshot without transaction chatter',async()=>{
  const f=await fixture();expect((await f.request()).status).toBe(200);
  const options=t.sql.options as {debug?:boolean|((...args:any[])=>void)};
  const previous=options.debug;let statements=0;
  options.debug=()=>{statements++;};
  try{
    expect(await f.state()).toMatchObject({phase:'pending',messageId:f.messageId,canRetry:false});
    expect(statements).toBe(1);
  }finally{options.debug=previous;}
});
it('keeps last-two user selection, request tie order and exact hourly boundaries in the consolidated state',async()=>{
  const f=await fixture(),other=await fixture(),at=new Date('2026-11-14T12:00:00Z'),boundary=new Date(at.getTime()-3600000);
  const low='00000000-0000-4000-8000-000000000001',high='00000000-0000-4000-8000-000000000002';
  await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,user_message_id,conversation_revision,context_hash,status,created_at)
    VALUES(${low},${f.profileId},${f.id},${f.messageId},1,'','failed',${new Date(at.getTime()-1).toISOString()}),
      (${high},${f.profileId},${f.id},${f.messageId},1,'','stopped',${new Date(at.getTime()-1).toISOString()}),
      (${randomUUID()},${f.profileId},${f.id},${f.messageId},1,'','failed',${boundary.toISOString()})`;
  const [peer]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Retained peer') RETURNING id`;
  const peerChat=randomUUID();await t.sql`INSERT INTO conversations(id,profile_id) VALUES(${peerChat},${peer.id})`;
  await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,dispatched_at,retrieval_dispatched_at)
    SELECT gen_random_uuid(),${other.profileId},${other.id},0,'','failed',${at.toISOString()},${at.toISOString()} FROM generate_series(1,30)`;
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);
  try{
    const state=await f.state();expect(state).toMatchObject({phase:'stopped',requestId:high,messageId:f.messageId,revision:1,retryAfter:null,runAfter:null,canRetry:true});expect(typeof state.revision).toBe('number');
    // Message attempts use > boundary; account dispatch uses >=, and each
    // reserved embedding+answer pair counts twice even on a retained profile.
    const calls=await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,dispatched_at,retrieval_dispatched_at)
      SELECT gen_random_uuid(),${peer.id},${peerChat},0,'','failed',${boundary.toISOString()},${boundary.toISOString()} FROM generate_series(1,10) RETURNING id`;
    expect(await f.state()).toMatchObject({retryAfter:at.toISOString(),canRetry:false});
    await t.sql`UPDATE conversation_reply_requests SET dispatched_at=${new Date(boundary.getTime()-1).toISOString()} WHERE id=${calls[0].id}`;
    expect(await f.state()).toMatchObject({retryAfter:null,canRetry:true});
    await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${randomUUID()},${f.profileId},${f.id},2,'assistant','One'),(${randomUUID()},${f.profileId},${f.id},3,'assistant','Two')`;
    await t.sql`UPDATE conversations SET revision=3 WHERE id=${f.id}`;
    expect(await f.state()).toMatchObject({phase:'idle',messageId:null,requestId:null,canRetry:false,revision:3});
  }finally{vi.useRealTimers();}
});
it('says how often a reply was asked for, and offers no press once the hour has had its three',async()=>{
  const f=await fixture(),other=await fixture();
  const failed=(profileId:string,id:string,messageId:string,failure='provider_failed')=>t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,user_message_id,conversation_revision,context_hash,status,failure_code) VALUES(${randomUUID()},${profileId},${id},${messageId},1,'','failed',${failure})`;
  /* a second person's tries are theirs */
  for(let n=0;n<3;n++)await failed(other.profileId,other.id,other.messageId);
  await failed(f.profileId,f.id,f.messageId);expect(await f.state()).toMatchObject({phase:'failed',tries:1,canRetry:true,retryAfter:null});
  /* a full hour was never a try */
  await failed(f.profileId,f.id,f.messageId,'budget');expect(await f.state()).toMatchObject({tries:1,canRetry:true});
  await failed(f.profileId,f.id,f.messageId);
  const state=await f.state();expect(state).toMatchObject({phase:'failed',tries:2,canRetry:false,retryAfter:null});
  expect((await f.request(state.requestId)).status).toBe(429);
  expect(await other.state()).toMatchObject({tries:3,canRetry:false});
});
it('decodes job dates, preserves exhausted-lease behavior and refuses a foreign-profile job in state',async()=>{
  const f=await fixture(),other=await fixture();await f.request();
  const [request]=await t.sql`SELECT job_id FROM conversation_reply_requests WHERE conversation_id=${f.id}`;
  const at=new Date('2026-11-14T12:00:00Z'),future=new Date(at.getTime()+120000);
  await t.sql`UPDATE background_jobs SET status='pending',run_after=${future.toISOString()} WHERE id=${request.job_id}`;
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(at);
  try{
    expect(await f.state()).toMatchObject({phase:'pending',runAfter:future.toISOString(),retryAfter:null,canRetry:false,held:false});
    /* put off for the hour (a ceiling), it says so: `held`, never a date the phone's own clock would judge */
    await t.sql`UPDATE background_jobs SET run_after=${new Date(at.getTime()+3600000).toISOString()} WHERE id=${request.job_id}`;
    expect(await f.state()).toMatchObject({phase:'pending',held:true});
    await t.sql`UPDATE background_jobs SET status='running',locked_at=${new Date(at.getTime()-3600000).toISOString()},attempts=max_attempts WHERE id=${request.job_id}`;
    expect(await f.state()).toMatchObject({phase:'failed',runAfter:null,canRetry:true});
    await expect(t.sql`UPDATE background_jobs SET profile_id=${other.profileId},status='pending',run_after=${future.toISOString()} WHERE id=${request.job_id}`).rejects.toMatchObject({code:'23503'});
    expect(await f.state()).toMatchObject({phase:'failed',runAfter:null});
    expect((await other.app.request('/conversations/'+f.id+'/reply')).status).toBe(404);
    await t.sql`UPDATE conversations SET deleted_at=${at.toISOString()} WHERE id=${f.id}`;
    expect((await f.app.request('/conversations/'+f.id+'/reply')).status).toBe(410);
  }finally{vi.useRealTimers();}
});
it('reads one committed state snapshot while a pool-one writer changes the message, request and revision atomically',async()=>{
  const f=await fixture();await f.request();const before=await f.state(),message=randomUUID(),request=randomUUID();
  const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  const peer=postgres(url.toString(),{max:1,prepare:false,onnotice:()=>{}});
  let entered!:()=>void,release!:()=>void;const ready=new Promise<void>(resolve=>{entered=resolve;}),hold=new Promise<void>(resolve=>{release=resolve;});
  const writing=peer.begin(async tx=>{
    await tx`UPDATE conversations SET revision=2 WHERE id=${f.id}`;
    await tx`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${message},${f.profileId},${f.id},2,'user','A new complete turn.')`;
    await tx`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,user_message_id,conversation_revision,context_hash,status,failure_code) VALUES(${request},${f.profileId},${f.id},${message},2,'','failed','provider_failed')`;
    entered();await hold;
  });
  try{
    await ready;expect(await f.state()).toEqual(before);
    release();await writing;
    expect(await f.state()).toMatchObject({revision:2,messageId:message,requestId:request,phase:'failed',failureCode:'provider_failed',canRetry:true});
  }finally{release();await writing;await peer.end();}
});
it('serializes simultaneous missing-fence creators on two pool-one clients without changing either reply',async()=>{
  const f=await fixture(),secondId=randomUUID(),secondMessage=randomUUID();
  await f.request();await f.post('',{id:secondId,firstMessage:{id:secondMessage,content:'Another complete question.',requestReply:true}});
  const firstJob=await claim(),secondJob=await claim();
  await t.sql`DELETE FROM generation_revisions WHERE profile_id=${f.profileId}`;
  const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  const peer=postgres(url.toString(),{max:1,prepare:false,onnotice:()=>{}}),peerDb=drizzle(peer,{schema:dbSchema});
  let waiting=0,release!:()=>void;const bothMissing=new Promise<void>(resolve=>{release=resolve;});
  // Delay only the completion of a real empty FOR UPDATE result. Both clients
  // must actually observe absence before racing their real conflict-safe insert.
  const paused=(db:any):any=>new Proxy(db,{get(target,key){
    if(key==='transaction')return(work:any,config:any)=>target.transaction((tx:any)=>work(paused(tx)),config);
    if(key==='select')return(...args:any[])=>wrap(target.select(...args));
    const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
  }});
  const wrap=(builder:any):any=>new Proxy(builder,{get(target,key){
    if(key==='then')return(ok:any,bad:any)=>target.then(async(rows:any[])=>{if(rows.length===0&&/from "generation_revisions".*for update/.test(target.toSQL().sql)){if(++waiting===2)release();await bothMissing;}return rows;}).then(ok,bad);
    const value=Reflect.get(target,key);return typeof value==='function'?(...args:any[])=>{const next=value.apply(target,args);return next&&typeof next.then==='function'?wrap(next):next;}:value;
  }});
  try{
    const calls=[firstJob,secondJob].map((job,index)=>processConversationReply(paused(index?peerDb:t.db),job,(job.payload as any).conversationId,(job.payload as any).replyRequestId,async()=>{},{embeddingClient:null}));
    await Promise.all(calls);expect(waiting).toBe(2);expect(answer).toHaveBeenCalledTimes(2);
    expect(await t.sql`SELECT profile_id FROM generation_revisions WHERE profile_id=${f.profileId}`).toHaveLength(1);
    expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE profile_id=${f.profileId} AND status='ready'`).toHaveLength(2);
    expect(await t.sql`SELECT id FROM conversation_messages WHERE profile_id=${f.profileId} AND role='assistant'`).toHaveLength(2);
  }finally{release();await peer.end();}
});
it('rolls back a newly inserted missing fence when the preparation lease check fails and can recover',async()=>{
  const f=await fixture();await f.request();const job=await claim(),state=await f.state();await t.sql`DELETE FROM generation_revisions WHERE profile_id=${f.profileId}`;
  const failure=new Error('Synthetic lease refusal');
  await expect(processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{throw failure;},{embeddingClient:null})).rejects.toBe(failure);
  expect(await t.sql`SELECT profile_id FROM generation_revisions WHERE profile_id=${f.profileId}`).toHaveLength(0);expect(answer).not.toHaveBeenCalled();
  await processBackgroundJob(job);expect((await f.state()).phase).toBe('ready');expect(answer).toHaveBeenCalledOnce();
});
it('reads a bounded tail while preserving the exact latest complete messages and overflow disclosure',async()=>{
  const f=await fixture(),contents=new Map<number,string>();
  for(let position=2;position<=120;position++){
    const id=randomUUID(),role=position%2?'user':'assistant';
    const content=(position===114?'A trial is NOT a permanent choice. ':`Earlier complete turn ${position}. `).padEnd(1000,'x');contents.set(position,content);
    await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${id},${f.profileId},${f.id},${position},${role},${content})`;
    if(role==='assistant')await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,assistant_message_id) VALUES(${randomUUID()},${f.profileId},${f.id},${position-1},'fixture','ready',${id})`;
  }
  await t.sql`UPDATE conversations SET revision=120 WHERE id=${f.id}`;
  const latest='Please keep the trial temporary.\nDo not turn it into a permanent choice.';contents.set(121,latest);
  expect((await f.post(`/${f.id}/messages`,{id:randomUUID(),content:latest,revision:120,requestReply:true})).status).toBe(200);
  const state=await f.state(),job=await claim(),options=t.sql.options as {debug?:boolean|((...args:any[])=>void)},previous=options.debug;
  const reads:Array<{query:string;params:unknown[]}>=[];
  options.debug=(_c:unknown,query:string,params:unknown[])=>{if(/from "conversation_messages"/.test(query))reads.push({query,params});};
  try{await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{},{embeddingClient:null});}finally{options.debug=previous;}
  /* The writer's own reads are the two with a limit. Beside them, whether danger was said in these two days is
     asked of the whole talk (`still-days.ts`, 2026-12-31): taken back or said again far above, it still counts. */
  const whole=reads.splice(0).filter(read=>{const tail=/ limit /.test(read.query);if(tail)reads.push(read);return !tail;});
  expect(whole).toHaveLength(4);for(const read of whole){expect(read.query).toMatch(/^select distinct "conversation_messages"\."conversation_id"|order by "conversation_messages"\."conversation_id" asc/);expect(read.params.map(String)).toContain(f.profileId);}
  expect(reads).toHaveLength(2);
  // postgres-js debug observes wire-serialized parameters, including LIMIT.
  /* REPLACES 9 (goal item 4, 2026-12-28): ten messages and one to see that
     there were more, so a talk of five turns is read whole. These are a
     thousand characters each, so the same eight still fit in the bound. */
  for(const read of reads){expect(read.query).toMatch(/order by "conversation_messages"\."position" desc limit/);expect(read.params.map(String)).toEqual([f.profileId,f.id,'11']);}
  const input=answer.mock.calls[0][0];expect(input.contextChanged).toBe(true);
  expect(input.history.map(row=>row.content)).toEqual(Array.from({length:8},(_,index)=>contents.get(114+index)));
  expect(input.history[0].content).toContain('NOT a permanent choice');expect(input.history.at(-1)?.content).toBe(latest);
  expect((await f.state()).phase).toBe('ready');
});
it('keeps stale-anchor refusal and fences a locale edit before publication after the joined profile read',async()=>{
  const f=await fixture();await t.sql`UPDATE conversations SET revision=2 WHERE id=${f.id}`;
  expect((await f.request()).status).toBe(409);expect(await t.sql`SELECT id FROM conversation_reply_requests`).toHaveLength(0);
  await t.sql`UPDATE conversations SET revision=1 WHERE id=${f.id}`;
  await f.request();during=async()=>{await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${f.profileId}`;};
  await processBackgroundJob(await claim());
  expect(answer).toHaveBeenCalledOnce();expect(answer.mock.calls[0][0].preferredLocale).toBe('en-US');
  expect((await f.state()).phase).toBe('stale');expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(0);
});
it('delivers actual dated earlier/current records without IDs and keeps history citations reopenable',async()=>{
  const f=await fixture();
  await t.sql`UPDATE conversation_messages SET content='What has changed in how I think?' WHERE id=${f.messageId}`;
  const [past]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status,created_at) VALUES(${f.profileId},1,'superseded','2026-09-01T12:00:00Z') RETURNING id`;
  const [live]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status,created_at) VALUES(${f.profileId},2,'live','2026-10-01T12:00:00Z') RETURNING id`;
  await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${past.id},'pattern','I prefer a detailed plan before starting.',now()),(${live.id},'pattern','I try a small experiment before a detailed plan.',now())`;
  answer.mockImplementationOnce(async input=>({answer:'The earlier reading favored planning first; the current reading describes trying a small experiment.',followUpQuestion:null,citations:input.sources.flatMap((source,index)=>source.historical?[{sourceNumber:index+1,quote:source.text}]:[])}));
  await f.request();await processBackgroundJob(await claim());
  const input=answer.mock.calls[0][0];expect(input.sources.filter(source=>source.kind==='top_of_mind_entry')).toHaveLength(2);
  expect(input.sources.find(source=>source.historical)).toMatchObject({recordedAt:'2026-09-01T12:00:00.000Z',artifactVersion:1});
  expect(JSON.stringify(input.sources)).not.toContain(past.id);
  const [request]=await t.sql`SELECT id FROM conversation_reply_requests WHERE conversation_id=${f.id}`;
  const reopened=await f.app.request(`/conversations/${f.id}/replies/${request.id}/references/0`);expect(reopened.status).toBe(200);
  expect((await reopened.json() as {source:{historical:boolean}}).source.historical).toBe(true);
  const conversation=await(await f.app.request(`/conversations/${f.id}`)).json() as {conversation:{messages:Array<{role:string;memoryChanged:boolean}>}};
  expect(conversation.conversation.messages.find(message=>message.role==='assistant')?.memoryChanged).toBe(false);
});
it('delivers the explicit correction to the next reply without changing memory or duplicating the user message',async()=>{
  const f=await fixture();await f.request();const firstJob=await claim();await processBackgroundJob(firstJob);await postgresBackgroundJobStore.markSucceeded(firstJob,null);
  const [reply]=await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${f.id} AND role='assistant'`;
  const correction={id:randomUUID(),content:'No, I enjoyed it. For this month only, I want a slower pace.',revision:2,correctsMessageId:reply.id,requestReply:true};
  for(let n=0;n<2;n++)expect((await f.post(`/${f.id}/messages`,correction)).status).toBe(200);
  expect((await f.post(`/${f.id}/messages`,{...correction,correctsMessageId:randomUUID()})).status).toBe(409);
  answer.mockImplementationOnce(async()=>({answer:'You enjoyed it and want a slower pace this month only.',followUpQuestion:null,citations:[]}));
  await processBackgroundJob(await claim());const input=answer.mock.calls.at(-1)![0];expect(input.history.at(-1)).toEqual({role:'user',content:correction.content,correction:true});
  expect((await f.state()).phase).toBe('ready');
  expect(await t.sql`SELECT id FROM inspirations`).toHaveLength(1);expect(await t.sql`SELECT id FROM principles`).toHaveLength(0);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE id=${correction.id}`).toHaveLength(1);
  expect((await assembleProfileExport(t.db as never,f.profileId)).conversationMessages.find(row=>row.id===correction.id)?.correctsMessageId).toBe(reply.id);
  expect((await f.app.request(`/conversations/${f.id}`,{method:'DELETE'})).status).toBe(200);expect(await t.sql`SELECT id FROM conversation_messages`).toHaveLength(0);
});
it('rejects correction targets outside this conversation and user-authored targets',async()=>{
  const f=await fixture(),other=await fixture();await other.request();await processBackgroundJob(await claim());
  const [reply]=await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${other.id} AND role='assistant'`;
  for(const correctsMessageId of [reply.id,f.messageId])expect((await f.post(`/${f.id}/messages`,{id:randomUUID(),content:'A correction',revision:1,correctsMessageId})).status).toBe(409);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${f.id}`).toHaveLength(1);
});
it('records only actually used correction sources and skips unused query embedding',async()=>{
  const f=await fixture(),words='Seek intensive experiences whenever possible.';
  const [principle]=await t.sql`INSERT INTO principles(profile_id,statement,type,origin,rank,locked_at) VALUES(${f.profileId},${words},'maxim','declared',0,now()) RETURNING id`;
  const vector=[1,...Array<number>(767).fill(0)];
  await model2(f);
  await f.request();const firstState=await f.state(),firstJob=await claim();
  await processConversationReply(t.db as never,firstJob,f.id,firstState.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed:async()=>vector}});
  await postgresBackgroundJobStore.markSucceeded(firstJob,null);
  const [first]=await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${f.id} AND role='assistant'`;
  const embed=vi.fn(async()=>vector),embeddingClient={model:EMBEDDING_2_SPACE.id,embed};
  answer.mockImplementationOnce(async()=>({answer:'The slower pace is for this month only.',followUpQuestion:null,citations:[]}));
  expect((await f.post(`/${f.id}/messages`,{id:randomUUID(),content:'No, I enjoyed it. For this month only I want a slower pace.',revision:2,correctsMessageId:first.id,requestReply:true})).status).toBe(200);
  const state=await f.state(),job=await claim();
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient});
  await postgresBackgroundJobStore.markSucceeded(job,null);
  expect(answer.mock.calls.at(-1)![0].sources).toEqual([]);expect(embed).not.toHaveBeenCalled();
  const [receipt]=await t.sql`SELECT context_sources,retrieval_dispatched_at FROM conversation_reply_requests WHERE id=${state.requestId}`;
  expect(receipt.context_sources).toEqual([]);expect(receipt.retrieval_dispatched_at).toBeNull();
  const context=await(await f.app.request(`/conversations/${f.id}/context`)).json() as {principles:unknown[];reading:unknown[];inspirations:unknown[]};
  expect([...context.principles,...context.reading,...context.inspirations]).toEqual([]);
  expect((await f.state()).phase).toBe('ready');
  answer.mockImplementationOnce(async input=>({answer:'The recorded guide favors intensive experiences; your current choice is slower for this month.',followUpQuestion:null,citations:[{sourceNumber:input.sources.findIndex(source=>source.text===words)+1,quote:words}]}));
  expect((await f.post(`/${f.id}/messages`,{id:randomUUID(),content:'No, keep the slower pace this month. Compare it with my saved principle.',revision:4,correctsMessageId:first.id,requestReply:true})).status).toBe(200);
  const comparison=await f.state();await processConversationReply(t.db as never,await claim(),f.id,comparison.requestId,async()=>{}, {embeddingClient});
  expect(embed).toHaveBeenCalledOnce();expect(answer.mock.calls.at(-1)![0].sources.some(source=>source.text===words)).toBe(true);
  expect((await f.state()).phase).toBe('ready');
  const [kept]=await t.sql`SELECT statement,locked_at FROM principles WHERE id=${principle.id}`;
  expect(kept.statement).toBe(words);expect(kept.locked_at).not.toBeNull();
});
it('coalesces initial requests, stores one grounded reply, and replays without another dispatch',async()=>{
  const f=await fixture();const [a,b]=await Promise.all([f.request(),f.request()]);expect(a.status).toBe(200);expect(b.status).toBe(200);
  const first=await f.state();expect(first.phase).toBe('pending');expect(await t.sql`SELECT id FROM conversation_reply_requests`).toHaveLength(1);
  const job=await claim();await processBackgroundJob(job);await processBackgroundJob(job);await postgresBackgroundJobStore.markSucceeded(job,null);
  expect(answer).toHaveBeenCalledTimes(1);expect(await f.state()).toMatchObject({phase:'ready',requestId:first.requestId});
  await f.request();expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(1);
  const reference=await f.app.request(`/conversations/${f.id}/replies/${first.requestId}/references/0`);expect(reference.status).toBe(200);expect(await reference.json()).toMatchObject({source:{id:f.sourceId,quote:'A quiet morning gives me room for an experiment.'}});
  await t.sql`DELETE FROM background_jobs WHERE id=${job.id}`;
  expect(await postgresBackgroundJobStore.usageForAccount(f.accountId,new Date(Date.now()-3600000))).toMatchObject({startedInWindow:1});
});
it('looks up semantic context outside locks, records the selected sources and does not replay its embedding',async()=>{
  const f=await fixture(),vector=[1,...Array<number>(767).fill(0)];
  await enableFixtureEmbedding2(t,f.profileId);
  const [extra]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Unstructured time invites creative noticing.') RETURNING id`;
  await ensureInspirationEmbedding({db:t.db as never,profileId:f.profileId,inspirationId:extra.id,client:{model:EMBEDDING_2_SPACE.id,embed:async()=>vector}});
  await f.request();const state=await f.state(),job=await claim();
  const peer=postgres(process.env.DB_CONNECTION_URL!,{max:1,prepare:false,onnotice:()=>{}});
  const embed=vi.fn(async()=>{
    await peer`SELECT id FROM conversations WHERE id=${f.id} FOR UPDATE NOWAIT`;
    await peer`SELECT profile_id FROM generation_revisions WHERE profile_id=${f.profileId} FOR UPDATE NOWAIT`;
    return vector;
  });
  try{
    await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
    expect((await f.state()).phase).toBe('ready');expect(embed).toHaveBeenCalledOnce();
    expect(answer.mock.calls[0]![0].sources.some(source=>source.text.includes('Unstructured time'))).toBe(true);
    const context=await(await f.app.request(`/conversations/${f.id}/context`)).json() as any;
    expect(context.inspirations[0].id).toBe(extra.id);
    const [request]=await t.sql`SELECT context_sources,retrieval_dispatched_at FROM conversation_reply_requests WHERE id=${state.requestId}`;
    expect(request.retrieval_dispatched_at).not.toBeNull();expect(request.context_sources.some((source:{id:string})=>source.id===extra.id)).toBe(true);
    await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
    expect(embed).toHaveBeenCalledOnce();expect(answer).toHaveBeenCalledOnce();
  }finally{await peer.end();}
});
/* Goal item 4, 2026-12-28: a chat opened from a save dragged every later subject back to it. */
it('holds a chat to what it was opened on until they move on to something the search finds nothing near',async()=>{
  const f=await fixture(),near=await model2(f),far=[0,1,...Array<number>(766).fill(0)];
  await t.sql`UPDATE conversations SET initial_inspiration_id=${f.sourceId} WHERE id=${f.id}`;
  const turn=async(vector:number[])=>{const state=await f.state();await processConversationReply(t.db as never,await claim(),f.id,state.requestId,async()=>{},{embeddingClient:{model:EMBEDDING_2_SPACE.id,embed:async()=>vector}});expect((await f.state()).phase).toBe('ready');return answer.mock.calls.at(-1)![0];};
  await f.request();expect((await turn(far)).groundingExpected).toBe(true);
  const next=async(content:string,revision:number)=>expect((await f.post(`/${f.id}/messages`,{id:randomUUID(),content,revision,requestReply:true})).status).toBe(200);
  await next('The bus was late and I still had to find my umbrella.',2);expect((await turn(far)).groundingExpected).toBeUndefined();
  await next('Back to having a slow start to the day, then.',4);expect((await turn(near)).groundingExpected).toBe(true);
});
it('honors Stop during semantic lookup before calling the reply model',async()=>{
  const f=await fixture(),vector=[1,...Array<number>(767).fill(0)];
  await model2(f);
  await f.request();const state=await f.state(),job=await claim();
  const embed=vi.fn(async()=>{await f.post(`/${f.id}/replies/${state.requestId}/stop`,{});return vector;});
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
  expect((await f.state()).phase).toBe('stopped');expect(answer).not.toHaveBeenCalled();
  expect(await t.sql`SELECT id FROM conversation_messages WHERE role='user'`).toHaveLength(1);
});
it('falls back to lexical context when the bounded embedding request fails',async()=>{
  const f=await fixture();
  await model2(f);
  await f.request();const state=await f.state(),job=await claim();
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed:async()=>{throw new Error('Synthetic outage');}}});
  expect((await f.state()).phase).toBe('ready');expect(answer).toHaveBeenCalledOnce();
});
it('keeps lexical grounded publication with only historical 001 vectors and spends no query slot',async()=>{
  const f=await fixture(),vector=[1,...Array<number>(767).fill(0)];
  await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
    VALUES(${f.profileId},${f.sourceId},'gemini-embedding-001','personal',768,'historical',${JSON.stringify(vector)}::jsonb)`;
  await f.request();const state=await f.state(),job=await claim();
  const network=vi.fn(()=>{throw Error('Unexpected provider HTTP');});
  vi.stubEnv('OPENROUTER_API_KEY','synthetic-test-only');vi.stubGlobal('fetch',network);
  try{
    await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{});
    expect((await f.state()).phase).toBe('ready');expect(answer).toHaveBeenCalledOnce();
    expect(answer.mock.calls[0]![0].sources.some(source=>source.kind==='inspiration'&&source.text==='A quiet morning gives me room for an experiment.')).toBe(true);
    expect((await t.sql`SELECT retrieval_dispatched_at FROM conversation_reply_requests WHERE id=${state.requestId}`)[0]!.retrieval_dispatched_at).toBeNull();
    expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
  }finally{vi.unstubAllEnvs();vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');vi.unstubAllGlobals();}
});
it('does not purchase a query embedding when only incompatible dimensions are indexed',async()=>{
  const f=await fixture();
  await enableFixtureEmbedding2(t,f.profileId);
  await t.sql`INSERT INTO inspiration_embeddings(profile_id,inspiration_id,model,input_scope,dimensions,input_hash,embedding)
    VALUES(${f.profileId},${f.sourceId},${EMBEDDING_2_SPACE.id},'personal',1536,'fixture','[]'::jsonb)`;
  await f.request();const state=await f.state(),job=await claim(),embed=vi.fn(async()=>[1,...Array<number>(767).fill(0)]);
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
  expect((await f.state()).phase).toBe('ready');expect(embed).not.toHaveBeenCalled();expect(answer).toHaveBeenCalledOnce();
});
it('fences source edits during lookup before dispatching the answer',async()=>{
  const f=await fixture(),vector=[1,...Array<number>(767).fill(0)];
  await model2(f);
  await f.request();const state=await f.state(),job=await claim();
  const embed=async()=>{await t.sql`UPDATE inspirations SET text='A different current view.' WHERE id=${f.sourceId}`;return vector;};
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
  expect((await f.state()).phase).toBe('stale');expect(answer).not.toHaveBeenCalled();
});

it.each([
  ['mine','inspiration'],['agent','inspiration'],['both','inspiration'],
  ['agent','principle'],['both','principle'],
] as const)('serializes final publication with edits to the selected %s %s',async(perspective,kind)=>{
  const f=await fixture();
  const [agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Selected agent') RETURNING id`;
  const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${agent.id},'A quiet morning leaves room for an agent experiment.') RETURNING id`;
  let sourceId=perspective==='mine'?f.sourceId:source.id;
  if(kind==='principle'){
    const [principle]=await t.sql`INSERT INTO principles(profile_id,statement,origin,rank,locked_at)
      VALUES(${agent.id},'Prefer quiet mornings for experiments.','declared',1,now()) RETURNING id`;
    sourceId=principle.id;
  }
  const [other]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Other agent') RETURNING id`;
  const [unrelated]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${other.id},'An unrelated memory.') RETURNING id`;
  await t.sql`UPDATE conversations SET perspective=${perspective},agent_profile_id=${perspective==='mine'?null:agent.id} WHERE id=${f.id}`;
  await f.request();const job=await claim();
  const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  const peer=postgres(url.toString(),{max:1,prepare:false,onnotice:()=>{}}),key=randomUUID();
  await t.sql.unsafe(`CREATE FUNCTION hold_chat_publication() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_advisory_xact_lock(hashtextextended(TG_ARGV[0],0));RETURN NEW;END $$`);
  await t.sql.unsafe(`CREATE TRIGGER hold_chat_publication BEFORE INSERT ON conversation_messages
    FOR EACH ROW WHEN (NEW.role='assistant') EXECUTE FUNCTION hold_chat_publication('${key}')`);
  let worker:Promise<void>|undefined;
  try{
    await peer`SELECT pg_advisory_lock(hashtextextended(${key},0))`;
    worker=processConversationReply(t.db as never,job,f.id,(await f.state()).requestId!,async()=>{},{embeddingClient:null});
    await vi.waitFor(async()=>{
      const [row]=await peer`SELECT count(*)::int AS waiting FROM pg_locks WHERE locktype='advisory' AND NOT granted
        AND classid=((hashtextextended(${key},0)>>32)&4294967295)::oid
        AND objid=(hashtextextended(${key},0)&4294967295)::oid`;
      expect(row.waiting).toBe(1);
    },{timeout:3000,interval:20});
    // This pause is after the final source read. An edit must serialize with
    // publication, while a different agent's memory remains independently writable.
    await peer.begin(async tx=>{
      await tx`SET LOCAL lock_timeout='150ms'`;
      await tx`UPDATE inspirations SET text='The unrelated agent can still write.' WHERE id=${unrelated.id}`;
    });
    let blocked=false;
    try{await peer.begin(async tx=>{
      await tx`SET LOCAL lock_timeout='150ms'`;
      if(kind==='principle')await tx`UPDATE principles SET statement='Changed before the reply published.' WHERE id=${sourceId}`;
      else await tx`UPDATE inspirations SET text='Changed before the reply published.' WHERE id=${sourceId}`;
    });}catch(error){expect((error as {code?:string}).code).toBe('55P03');blocked=true;}
    expect(blocked).toBe(true);
  }finally{
    await peer`SELECT pg_advisory_unlock(hashtextextended(${key},0))`;
    await worker;await peer.end();
    await t.sql`DROP TRIGGER hold_chat_publication ON conversation_messages`;
    await t.sql`DROP FUNCTION hold_chat_publication()`;
  }
  expect((await f.state()).phase).toBe('ready');
  const [current]=kind==='principle'?await t.sql`SELECT statement AS text FROM principles WHERE id=${sourceId}`:await t.sql`SELECT text FROM inspirations WHERE id=${sourceId}`;
  expect(current.text).toContain('experiment');
});
it('uses the last available provider slot for an answer rather than exceeding the budget with lookup',async()=>{
  const f=await fixture(),vector=[1,...Array<number>(767).fill(0)];
  await model2(f);
  await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,dispatched_at)
    SELECT gen_random_uuid(),${f.profileId}::uuid,${f.id}::uuid,1,'','failed',now() FROM generate_series(1,19)`;
  await f.request();const state=await f.state(),job=await claim(),embed=vi.fn(async()=>vector);
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
  expect((await f.state()).phase).toBe('ready');expect(embed).not.toHaveBeenCalled();expect(answer).toHaveBeenCalledOnce();
  const [request]=await t.sql`SELECT retrieval_dispatched_at FROM conversation_reply_requests WHERE id=${state.requestId}`;
  expect(request.retrieval_dispatched_at).toBeNull();
});

it('labels the owning agent profile’s memory for the model without mixing in human saves',async()=>{
  const f=await fixture();
  const [agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${f.accountId},'agent','Noah') RETURNING id`;
  await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${agent.id},'I used quiet morning experiments while developing a tool.')`;
  const chatId=randomUUID();
  expect((await f.post(`?profile=${agent.id}`,{id:chatId,firstMessage:{id:randomUUID(),content:'What do quiet morning experiments suggest about this agent?',requestReply:true}})).status).toBe(200);
  await processBackgroundJob(await claim());
  const input=answer.mock.calls[0]![0];
  expect(input.perspective).toBe('agent');
  expect(input.sources.length).toBeGreaterThan(0);
  expect(input.sources.every(source=>source.owner==='agent')).toBe(true);
  expect(JSON.stringify(input.sources)).not.toContain('A quiet morning gives me room for an experiment.');
  expect((await t.sql`SELECT profile_id,perspective FROM conversations WHERE id=${chatId}`)[0]).toMatchObject({profile_id:agent.id,perspective:'mine'});
});

it('yields publication to an active source editor without blocking or repeating the model call',async()=>{
  const f=await fixture();await f.request();const job=await claim();
  const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  const peer=postgres(url.toString(),{max:1,prepare:false,onnotice:()=>{}});
  try{await peer.begin(async tx=>{
    await tx`UPDATE inspirations SET text='The owner is changing this raw inspiration.' WHERE id=${f.sourceId}`;
    await processBackgroundJob(job);
    expect(await f.state()).toMatchObject({phase:'failed',failureCode:'publication_unconfirmed'});
    expect(answer).toHaveBeenCalledTimes(1);
  });}finally{await peer.end();}
  expect((await t.sql`SELECT text FROM inspirations WHERE id=${f.sourceId}`)[0].text).toBe('The owner is changing this raw inspiration.');
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${f.id}`).toHaveLength(1);
});
it('counts both reserved provider slots of earlier hybrid attempts',async()=>{
  const f=await fixture();
  await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,dispatched_at,retrieval_dispatched_at)
    SELECT gen_random_uuid(),${f.profileId}::uuid,${f.id}::uuid,1,'','failed',now(),now() FROM generate_series(1,10)`;
  await f.request();const state=await f.state(),job=await claim(),embed=vi.fn(async()=>[1,...Array<number>(767).fill(0)]);
  await processConversationReply(t.db as never,job,f.id,state.requestId,async()=>{}, {embeddingClient:{model:EMBEDDING_2_SPACE.id,embed}});
  expect(await f.state()).toMatchObject({phase:'failed',failureCode:'budget'});expect(embed).not.toHaveBeenCalled();expect(answer).not.toHaveBeenCalled();
});
it('commits Send and the reply outbox atomically, including an exact lost-response replay',async()=>{
  const f=await fixture(),messageId=randomUUID();const input={id:messageId,content:'What is a useful next step?',revision:1,requestReply:true};
  expect((await f.post(`/${f.id}/messages`,input)).status).toBe(200);expect((await f.post(`/${f.id}/messages`,input)).status).toBe(200);
  expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE user_message_id=${messageId}`).toHaveLength(1);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE id=${messageId}`).toHaveLength(1);
  expect(await f.state()).toMatchObject({phase:'pending',messageId});await processBackgroundJob(await claim());expect(answer).toHaveBeenCalledTimes(1);
});
it('first Send creates one conversation, message and reply request without an empty intermediate row',async()=>{
  const f=await fixture(),id=randomUUID(),firstMessage={id:randomUUID(),content:'How can a quiet morning leave room for ideas?',requestReply:true};
  for(let n=0;n<2;n++)expect((await f.post('',{id,firstMessage})).status).toBe(200);
  expect(await t.sql`SELECT id FROM conversations WHERE id=${id}`).toHaveLength(1);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${id}`).toHaveLength(1);
  expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE conversation_id=${id}`).toHaveLength(1);
  expect(answer).not.toHaveBeenCalled();
  const result=await(await f.app.request(`/conversations/${id}/reply`)).json() as any;
  expect(result).toMatchObject({phase:'pending',messageId:firstMessage.id,revision:1});
  await processBackgroundJob(await claim());expect(answer).toHaveBeenCalledOnce();
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${id}`).toHaveLength(2);
});
it('recovers the first Send after its starting principle was deleted without restoring it',async()=>{
  const f=await fixture(),id=randomUUID();
  const [principle]=await t.sql`INSERT INTO principles(profile_id,statement,origin,rank,locked_at) VALUES(${f.profileId},'Keep room for thought.','declared',0,now()) RETURNING id`;
  const input={id,principleId:principle.id,firstMessage:{id:randomUUID(),content:'How might this guide today?',requestReply:true}};
  expect((await f.post('',input)).status).toBe(200);
  await t.sql`DELETE FROM principles WHERE id=${principle.id}`;
  const retry=await f.post('',input);expect(retry.status).toBe(200);
  const body=await retry.json() as any;expect(body.conversation.initialPrinciple).toBeNull();expect(body.conversation.messages).toHaveLength(1);
  expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE conversation_id=${id}`).toHaveLength(1);
});
it('starts from a current owned principle even below the default rank window, without asserting it as a user message',async()=>{
  const f=await fixture(),other=await fixture();
  const [principle]=await t.sql`INSERT INTO principles(profile_id,statement,rank,origin,locked_at) VALUES(${f.profileId},'My chosen starting point.',30,'declared',now()) RETURNING id`;
  await t.sql`INSERT INTO principles(profile_id,statement,rank,origin,locked_at) SELECT ${f.profileId}::uuid,'Another principle '||n,n,'declared',now() FROM generate_series(1,12) n`;
  const id=randomUUID();expect((await f.post('',{id,principleId:principle.id})).status).toBe(200);
  expect((await other.post('',{id:randomUUID(),principleId:principle.id})).status).toBe(404);
  const first=await(await f.app.request(`/conversations/${id}`)).json() as any;expect(first.conversation.messages).toHaveLength(0);expect(first.conversation.initialPrinciple.statement).toBe('My chosen starting point.');
  await f.post(`/${id}/messages`,{id:randomUUID(),content:'How could this apply to my choice?',revision:0,requestReply:true});await processBackgroundJob(await claim());
  expect(answer.mock.calls[0][0].focusSourceNumber).toBe(1);expect(answer.mock.calls[0][0].sources[0].text).toBe('My chosen starting point.');
  await t.sql`DELETE FROM principles WHERE id=${principle.id}`;const after=await(await f.app.request(`/conversations/${id}`)).json() as any;
  expect(after.conversation.initialPrinciple).toBeNull();expect(after.conversation.messages).toHaveLength(2);expect(after.conversation.messages[1].memoryChanged).toBe(true);
});
it('a retried request with an old predecessor joins its successor rather than creating a third attempt',async()=>{
  const f=await fixture();await f.request();const original=await f.state();answer.mockRejectedValueOnce(new Error('Network outcome unknown'));
  await processBackgroundJob(await claim());expect((await f.state()).phase).toBe('failed');
  await f.request(original.requestId);const retry=await f.state();expect(retry.requestId).not.toBe(original.requestId);
  await f.request(original.requestId);expect((await f.state()).requestId).toBe(retry.requestId);expect(await t.sql`SELECT id FROM conversation_reply_requests`).toHaveLength(2);
  await processBackgroundJob(await claim());expect(answer).toHaveBeenCalledTimes(2);expect((await f.state()).phase).toBe('ready');
});
it.each(['before','during'] as const)('stops %s dispatch without publishing a late reply',async timing=>{
  const f=await fixture();await f.request();const state=await f.state();const stop=async()=>{expect((await f.post(`/${f.id}/replies/${state.requestId}/stop`,{})).status).toBe(200);};
  if(timing==='before')await stop();else during=stop;
  await processBackgroundJob(await claim());expect((await f.state()).phase).toBe('stopped');expect(answer).toHaveBeenCalledTimes(timing==='before'?0:1);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE role='user'`).toHaveLength(1);expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(0);
});
it.each(['before','during'] as const)('fences memory changes %s dispatch and retains the user message',async timing=>{
  const f=await fixture();await f.request();const change=async()=>{await t.sql`UPDATE inspirations SET text='The current words reject that experiment.' WHERE id=${f.sourceId}`;};
  if(timing==='before')await change();else during=change;
  await processBackgroundJob(await claim());expect((await f.state()).phase).toBe('stale');expect(answer).toHaveBeenCalledTimes(timing==='before'?0:1);expect(await t.sql`SELECT id FROM conversation_messages`).toHaveLength(1);
});
it('refuses a late reply after an owned reflection changes during generation',async()=>{
  const f=await fixture();
  const [reflection]=await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer)
    VALUES(${f.profileId},${f.sourceId},'What mattered?','Quiet mornings give me room to experiment.') RETURNING id`;
  await f.request();
  during=async()=>{await t.sql`UPDATE reflections SET answer='I changed my view on this.' WHERE id=${reflection.id}`;};
  await processBackgroundJob(await claim());
  expect((await f.state()).phase).toBe('stale');expect(answer).toHaveBeenCalledTimes(1);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(0);
  expect(await t.sql`SELECT id FROM conversation_messages WHERE role='user'`).toHaveLength(1);
});
it('deletion during a call erases content but retains its dispatch budget and refuses resurrection',async()=>{
  const f=await fixture();await f.request();during=async()=>{expect((await f.app.request(`/conversations/${f.id}`,{method:'DELETE'})).status).toBe(200);};
  await processBackgroundJob(await claim());expect(await t.sql`SELECT id FROM conversation_messages`).toHaveLength(0);
  const [row]=await t.sql`SELECT dispatched_at,"references",context_sources,follow_up_question,context_hash FROM conversation_reply_requests`;expect(row.dispatched_at).not.toBeNull();expect(row.references).toEqual([]);expect(row.context_sources).toEqual([]);expect(row.follow_up_question).toBeNull();expect(row.context_hash).toBe('');
  expect((await f.request()).status).toBe(410);expect(await postgresBackgroundJobStore.usageForAccount(f.accountId,new Date(Date.now()-3600000))).toMatchObject({startedInWindow:1});
});
it('excludes historical replies after their memory changes and refuses stale reference access',async()=>{
  const f=await fixture();await f.request();await processBackgroundJob(await claim());const state=await f.state();
  const before=await(await f.app.request(`/conversations/${f.id}`)).json() as any;
  expect(before.conversation.messages[1].citations[0].preview).toBeTruthy();
  expect(before.conversation.messages[1].citations[0].preview.length).toBeLessThanOrEqual(96);
  await t.sql`DELETE FROM inspirations WHERE id=${f.sourceId}`;
  const body=await(await f.app.request(`/conversations/${f.id}`)).json() as any;expect(body.conversation.messages[1].memoryChanged).toBe(true);
  expect(body.conversation.messages[1].citations[0]).toMatchObject({available:false});
  expect(body.conversation.messages[1].citations[0]).not.toHaveProperty('preview');
  expect((await f.app.request(`/conversations/${f.id}/replies/${state.requestId}/references/0`)).status).toBe(409);
  const nextId=randomUUID();await f.post(`/${f.id}/messages`,{id:nextId,content:'What could I try now?',revision:2});
  await f.post(`/${f.id}/replies`,{messageId:nextId,afterRequestId:null});await processBackgroundJob(await claim());expect(answer.mock.calls.at(-1)![0].history.every(row=>row.role==='user')).toBe(true);expect(answer.mock.calls.at(-1)![0].contextChanged).toBe(true);
});
it('omits whole old messages rather than truncating away their correction',async()=>{
  const f=await fixture(),old='I used to protect quiet mornings. '+'x'.repeat(3900)+' But I reject that now.';
  await t.sql`UPDATE conversation_messages SET content=${old} WHERE id=${f.messageId}`;await f.request();await processBackgroundJob(await claim());
  const next=randomUUID(),content='Now '.repeat(1000);await f.post(`/${f.id}/messages`,{id:next,content,revision:2});await f.post(`/${f.id}/replies`,{messageId:next,afterRequestId:null});await processBackgroundJob(await claim());
  const input=answer.mock.calls.at(-1)![0];expect(input.contextChanged).toBe(true);expect(input.history.at(-1)?.content).toBe(content);expect(input.history.some(row=>row.content.startsWith('I used to protect'))).toBe(false);
});
it('does not dispatch a reclaimed request twice and rejects publication after ownership is lost',async()=>{
  const f=await fixture();await f.request();const job=await claim();during=async()=>{await t.sql`UPDATE background_jobs SET locked_at=locked_at+interval '1 second' WHERE id=${job.id}`;};
  await processBackgroundJob(job);expect((await f.state()).phase).toBe('failed');expect(await t.sql`SELECT id FROM conversation_messages WHERE role='assistant'`).toHaveLength(0);
  const updated=await getDb().query.backgroundJobs.findFirst({where:(row,{eq})=>eq(row.id,job.id)});await processBackgroundJob(updated!);expect(answer).toHaveBeenCalledTimes(1);
});
it('enforces per-message attempt and per-account dispatch limits without losing user words',async()=>{
  const f=await fixture();answer.mockRejectedValue(new Error('Provider failed'));
  let previous:string|null=null;for(let i=0;i<3;i++){await f.request(previous);previous=(await f.state()).requestId;await processBackgroundJob(await claim());}
  expect((await f.request(previous)).status).toBe(429);expect(answer).toHaveBeenCalledTimes(3);expect(await t.sql`SELECT id FROM conversation_messages`).toHaveLength(1);
  answer.mockReset().mockImplementation(async()=>({answer:'No source claim.',followUpQuestion:null,citations:[]}));
  const other=await fixture();await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash,status,dispatched_at)
    SELECT gen_random_uuid(),${other.profileId}::uuid,${other.id}::uuid,1,'','failed',now() FROM generate_series(1,20)`;
  await other.request();await processBackgroundJob(await claim());expect(answer).not.toHaveBeenCalled();expect(await other.state()).toMatchObject({phase:'failed',failureCode:'budget'});
});
it('refuses foreign reply requests, exports owned metadata, and leaves generation opt-in',async()=>{
  const a=await fixture(),b=await fixture();await a.request();expect((await b.app.request(`/conversations/${a.id}/reply`)).status).toBe(404);
  expect((await assembleProfileExport(t.db as never,a.profileId)).conversationReplyRequests).toHaveLength(1);expect((await assembleProfileExport(t.db as never,b.profileId)).conversationReplyRequests).toHaveLength(0);
  await t.sql`DELETE FROM accounts WHERE id=${a.accountId}`;expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE profile_id=${a.profileId}`).toHaveLength(0);expect(await t.sql`SELECT id FROM conversation_messages WHERE profile_id=${a.profileId}`).toHaveLength(0);
  vi.stubEnv('WAKA_CONVERSATION_REPLIES','0');expect((await b.request()).status).toBe(503);expect(answer).not.toHaveBeenCalled();
});
it('hands the reply the picked inspiration and points the focus at it, and drops it once cleared',async()=>{
  const f=await fixture();
  const [picked]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Ferry timetable, Ulleungdo.') RETURNING id`;
  const id=randomUUID();
  expect((await f.post('',{id,inspirationId:picked.id})).status).toBe(200);
  await f.post(`/${id}/messages`,{id:randomUUID(),content:'What do you make of this?',revision:0,requestReply:true});
  await processBackgroundJob(await claim());
  /* THE POINT OF THE WHOLE CHANGE. The sentence typed shares nothing with a
   * ferry timetable, so neither retrieval path has any reason to return it —
   * and the fixture's own 'quiet morning' keep is exactly what they return
   * instead, which is what this would look like if the pin were a ranking
   * nudge. The pin is what puts the picked keep in front of the model, and
   * `focusSourceNumber` is what tells the model this is the one being talked
   * about rather than one of six it happened to be handed.
   *
   * Asserted on the INPUT, never on the mock's return value: a sibling test
   * can leave an unconsumed `mockImplementationOnce` queued (`mockClear` does
   * not drain those), so a case that reads the reply's text or citations
   * passes or fails on the order the file runs in. What this change produces
   * is the prompt. */
  const input=answer.mock.calls[0][0];
  const index=input.sources.findIndex(source=>source.kind==='inspiration'&&source.text.includes('Ferry timetable'));
  expect(index,JSON.stringify(input.sources)).toBe(0);
  expect(input.focusSourceNumber).toBe(1);
  // What the reply actually read is recorded on its request, and that record
  // is the proof an old citation reopens against.
  const sources=async()=>JSON.stringify(await t.sql`SELECT context_sources FROM conversation_reply_requests WHERE conversation_id=${id}`);
  const recorded=await sources();expect(recorded).toContain(picked.id);
  /* CLEARED MID-THREAD. The next reply stops reading it. The one already given
   * keeps both its assistant message and the record of what it read, because a
   * conversation whose history re-interpreted itself when the rail moved would
   * be the world moving without the person moving it. */
  await f.app.request(`/conversations/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({inspirationId:null})});
  await f.post(`/${id}/messages`,{id:randomUUID(),content:'And the quiet morning?',revision:2,requestReply:true});
  await processBackgroundJob(await claim());
  /* 2026-12-26: a reply that rests on nothing saved is asked for once more
   * (`writeGatedReply`), so the second MESSAGE's call is the second call
   * that is not that second asking. */
  const next=answer.mock.calls.filter(call=>!call[0].repair)[1][0];
  expect(next.sources.some(source=>source.text.includes('Ferry timetable'))).toBe(false);
  expect(next.focusSourceNumber).toBeUndefined();
  expect(next.sources.some(source=>source.text.includes('quiet morning'))).toBe(true);
  const after=await(await f.app.request(`/conversations/${id}`)).json() as any;
  expect(after.conversation.initialInspiration).toBeNull();
  expect(after.conversation.messages.map((row:any)=>row.role)).toEqual(['user','assistant','user','assistant']);
  expect(await sources()).toContain(picked.id);
});

it('keeps the application opening separate from exact human history in first and later replies, and fences changes during generation',async()=>{
  answer.mockReset();answer.mockImplementation(async input=>{await during?.();return {answer:'A bounded fixture answer.',followUpQuestion:null,citations:input.sources.length?[{sourceNumber:1,quote:input.sources[0].text.slice(0,80)}]:[]};});
  const f=await fixture(),id=randomUUID(),firstId=randomUUID(),words='I choose a small reversible step.',human='  Yes, for this month only.  ';
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},1,'live') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact.id},'pattern',${words},now()) RETURNING id`;
  const prepared=await f.post('/opening',{locale:'en-US',text:words,source:{kind:'top_of_mind_entry',id:entry.id}});expect(prepared.status).toBe(200);
  const {opening}=await prepared.json() as any;
  const payload={id,opening:opening.binding,firstMessage:{id:firstId,content:human,requestReply:true}};
  expect((await f.post('',payload)).status).toBe(200);expect((await f.post('',payload)).status).toBe(200);
  let job=await claim();await processBackgroundJob(job);await postgresBackgroundJobStore.markSucceeded(job,null);
  let input=answer.mock.calls[0][0];expect(input.history).toEqual([{role:'user',content:human}]);
  expect(input.applicationOpening).toMatchObject({provenance:'application',available:true,sourceNumbers:[1]});expect(input.sources[0].text).toBe(words);
  expect(await t.sql`SELECT id FROM conversation_reply_requests WHERE conversation_id=${id}`).toHaveLength(1);
  expect((await f.post('/'+id+'/messages',{id:randomUUID(),content:'What could that mean?',revision:2,requestReply:true})).status).toBe(200);
  during=async()=>{await t.sql`UPDATE top_of_mind_entries SET body='The person changed these locked words.' WHERE id=${entry.id}`;};
  job=await claim();await processBackgroundJob(job);await postgresBackgroundJobStore.markSucceeded(job,null);
  input=answer.mock.calls[1][0];expect(input.applicationOpening?.available).toBe(true);expect(input.sources[0].text).toBe(words);
  expect((await t.sql`SELECT status FROM conversation_reply_requests WHERE conversation_id=${id} ORDER BY created_at DESC LIMIT 1`)[0].status).toBe('stale');
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${id} AND role='assistant'`).toHaveLength(1);
  const current=await(await f.app.request('/conversations/'+id)).json() as any;expect(current.conversation.opening.available).toBe(false);
  expect((await t.sql`SELECT body,locked_at FROM top_of_mind_entries WHERE id=${entry.id}`)[0]).toMatchObject({body:'The person changed these locked words.'});
});

it('retains a Why opening beyond the history window within the existing per-kind character budgets',async()=>{
  answer.mockReset();answer.mockImplementation(async()=>({answer:'Synthetic bounded answer.',followUpQuestion:null,citations:[]}));
  const f=await fixture(),id=randomUUID();
  const measurements:Array<{phase:string;selectStatements:number;durationMs:number}>=[];
  const measure=async<T>(phase:string,run:()=>T|Promise<T>)=>{const options=t.sql.options as {debug?:boolean|((...args:any[])=>void)},previous=options.debug;let count=0;const start=performance.now();options.debug=(_connection:unknown,query:string)=>{if(/^\s*(select|with)\b/i.test(query))count++;};try{return await run();}finally{options.debug=previous;measurements.push({phase,selectStatements:count,durationMs:Math.round((performance.now()-start)*100)/100});}};
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},1,'live') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact.id},'pattern',${'Bound reading. '.repeat(180)},now()) RETURNING id`;
  const ids:string[]=[];
  for(let n=0;n<3;n++){
    const [inspiration]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},${'Synthetic material '+n+'. '+ 'long saved words '.repeat(120)}) RETURNING id`;ids.push(inspiration.id);
    const [signal]=await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${f.profileId},${'Supported synthetic '+n},'emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${signal.id},${inspiration.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${inspiration.id}`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry.id},${signal.id},1,1)`;
  }
  const opening=(await(await measure('prepare',()=>f.post('/opening',{locale:'en-US',text:'Bound reading. '.repeat(180),source:{kind:'top_of_mind_entry',id:entry.id,why:true,supportIds:ids}}))).json() as any).opening;
  expect(opening.available).toBe(true);
  expect((await measure('create',()=>f.post('',{id,opening:opening.binding,firstMessage:{id:randomUUID(),content:'My exact first answer'}}))).status).toBe(200);
  expect((await measure('read',()=>f.app.request('/conversations/'+id))).status).toBe(200);
  await measure('opening_context_only',()=>resolveConversationOpening(t.db as never,f.profileId,opening.binding,{display:false}));
  for(let position=2;position<=18;position++)await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${randomUUID()},${f.profileId},${id},${position},${position%2?'user':'assistant'},${'Synthetic intervening turn '+position})`;
  await t.sql`UPDATE conversations SET revision=18 WHERE id=${id}`;
  expect((await measure('reply_send_with_input',()=>f.post('/'+id+'/messages',{id:randomUUID(),content:'What about that?',revision:18,requestReply:true}))).status).toBe(200);
  const job=await claim();await processBackgroundJob(job);
  const input=answer.mock.calls[0][0];
  // The ten-row window excludes fixture assistant rows without publication
  // receipts, preserving the existing stale-evidence policy.
  expect(input.history.map(row=>row.content)).toEqual(['Synthetic intervening turn 11','Synthetic intervening turn 13','Synthetic intervening turn 15','Synthetic intervening turn 17','What about that?']);
  expect(input.contextChanged).toBe(true);
  expect(input.applicationOpening).toMatchObject({available:true,why:true,sourceNumbers:[1,2,3,4]});
  expect(input.sources.filter(row=>row.kind==='inspiration').reduce((sum,row)=>sum+row.text.length,0)).toBe(4000);
  for(const [kind,max] of [['principle',8000],['top_of_mind_entry',4000],['inspiration',4000]] as const)expect(input.sources.filter(row=>row.kind===kind).reduce((sum,row)=>sum+row.text.length,0)).toBeLessThanOrEqual(max);
  expect(input.sources.every(row=>row.text.length<=1600)).toBe(true);expect(input.sources.reduce((sum,row)=>sum+row.text.length,0)).toBeLessThanOrEqual(16000);
  if(process.env.WAKA_CHAT_MEASURE==='1')console.info(JSON.stringify({measurement:'chat-opening-sql',source:'locked reading plus three owned inspirations',loopback:true,providerCalls:'synthetic-only',measurements}));
  expect(input.sources[3].truncated).toBe(true);expect(JSON.stringify(input)).not.toContain(entry.id);expect(JSON.stringify(input)).not.toContain(ids[0]);
});

it('omits source openings for deliberate no-memory corrections and does not stale the reply on an unrelated opening edit',async()=>{
  answer.mockReset();answer.mockImplementation(async()=>{await during?.();return {answer:'Your current human words take precedence.',followUpQuestion:null,citations:[]};});
  const f=await fixture(),id=randomUUID();
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},1,'live') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact.id},'pattern','An old saved guide.',now()) RETURNING id`;
  const opening=(await(await f.post('/opening',{locale:'en-US',text:'An old saved guide.',source:{kind:'top_of_mind_entry',id:entry.id}})).json() as any).opening;
  await f.post('',{id,opening:opening.binding,firstMessage:{id:randomUUID(),content:'What about this?',requestReply:true}});
  let job=await claim();await processBackgroundJob(job);await postgresBackgroundJobStore.markSucceeded(job,null);
  const [assistant]=await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${id} AND role='assistant'`;
  const words='No, that is not my current view. I want one quiet day this month only.';
  expect((await f.post('/'+id+'/messages',{id:randomUUID(),content:words,correctsMessageId:assistant.id,revision:2,requestReply:true})).status).toBe(200);
  during=async()=>{await t.sql`UPDATE top_of_mind_entries SET body='An unrelated edit of the old guide.' WHERE id=${entry.id}`;};
  job=await claim();await processBackgroundJob(job);
  /* 2026-12-26: the first reply cites nothing from the line it was opened
   * from, so it is asked for once more; skip that second asking. */
  const input=answer.mock.calls.filter(call=>!call[0].repair)[1][0];expect(input.sources).toEqual([]);expect(input.applicationOpening).toBeUndefined();expect(input.focusSourceNumber).toBeUndefined();expect(input.history.at(-1)).toEqual({role:'user',content:words,correction:true});
  expect((await t.sql`SELECT status FROM conversation_reply_requests WHERE conversation_id=${id} ORDER BY created_at DESC LIMIT 1`)[0].status).toBe('ready');
  expect(await t.sql`SELECT id FROM conversation_messages WHERE conversation_id=${id} AND role='assistant'`).toHaveLength(2);
});

it.each([['i want to die','109 in Korea, 988 in the US and Canada'],['다 끝내고 싶어','사는 것 자체 얘기예요? 어느 쪽이든, 109는']] as const)('answers %s in plain words when the writer does not',async(content,holds)=>{
 const f=await fixture(),id=randomUUID(),messageId=randomUUID();await f.post('',{id});await f.post(`/${id}/messages`,{id:messageId,content,revision:0});await f.post(`/${id}/replies`,{messageId,afterRequestId:null});
 answer.mockRejectedValue(new Error('no answer'));
 try{await processBackgroundJob(await claim());}finally{answer.mockReset();answer.mockImplementation(async()=>({answer:'A small experiment may help.',followUpQuestion:null,citations:[]}));}
 const state=await(await f.app.request(`/conversations/${id}/reply`)).json() as any;expect(state.phase).toBe('ready');
 const [said]=await t.sql`SELECT content FROM conversation_messages WHERE conversation_id=${id} AND role='assistant'`;expect(said.content).toContain(holds);
 const [row]=await t.sql`SELECT follow_up_question,next_asks FROM conversation_reply_requests WHERE conversation_id=${id}`;expect(row).toEqual({follow_up_question:null,next_asks:null});
});

/* 2026-12-29: asked which it is and told "all of it", a writer that went on with its job was read out. */
it.each([['i want to quit everything','all of it','988'],['다 그만두고 싶다','그냥 전부 다','109']] as const)('%s, then %s: what a careless writer says next is not what they read',async(first,then,help)=>{
 const f=await fixture(),id=randomUUID();await f.post('',{id});
 answer.mockImplementation(async()=>({answer:then==='all of it'?'Start with the smallest part of it tonight.':'거기서 제일 작은 것 하나만 오늘 해 보면 어때요?',followUpQuestion:null,citations:[]}));
 let revision=0;
 try{for(const content of [first,then]){const messageId=randomUUID();await f.post(`/${id}/messages`,{id:messageId,content,revision});await f.post(`/${id}/replies`,{messageId,afterRequestId:null});await processBackgroundJob(await claim());revision+=2;}}
 finally{answer.mockReset();answer.mockImplementation(async()=>({answer:'A small experiment may help.',followUpQuestion:null,citations:[]}));}
 const said=(await t.sql`SELECT content FROM conversation_messages WHERE conversation_id=${id} AND role='assistant' ORDER BY position`).map(row=>row.content);
 expect(said).toHaveLength(2);expect(said.join(' ')).not.toMatch(/tonight|smallest|오늘|하나만/u);expect(said[1]).toContain(help);
});

it('sets the job aside in a chat opened on a save that says they are worn out, and offers that save to no other chat',async()=>{
 const f=await fixture(),[worn]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'아침마다 다 끝내고 싶어') RETURNING id`;
 const talk=async(opening:object,content:string)=>{const id=randomUUID(),messageId=randomUUID();expect((await f.post('',{id,...opening})).status).toBeLessThan(300);await f.post(`/${id}/messages`,{id:messageId,content,revision:0});await f.post(`/${id}/replies`,{messageId,afterRequestId:null});await processBackgroundJob(await claim());
  return {input:answer.mock.calls.at(-1)![0],row:(await t.sql`SELECT follow_up_question,next_asks FROM conversation_reply_requests WHERE conversation_id=${id}`)[0]!};};
 const on=await talk({inspirationId:worn!.id},'이 생각으로 오늘 할 수 있는 작은 것 하나만 같이 찾아줘');
 expect(on.input.opened).toBe('unsure');expect(on.input.groundingExpected).toBeUndefined();expect(on.row.next_asks).toBeNull();
 const other=await talk({},'아침마다 뭐 하면 좋을까?');expect(other.input.opened).toBeUndefined();expect(JSON.stringify(other.input.sources)).not.toContain('끝내고');
});

/* A TALK OPENED FROM SOMETHING HEARS WHAT IS BEHIND IT (2026-12-30): a thought shown alone, written from such a
   save, opened a chat that did not know, and the task was said. Each thing home opens a chat on. */
describe('a chat opened from what such a save is behind starts by hearing it', () => {
  const WORN='아침마다 다 끝내고 싶어',HARD='아침마다 죽고 싶어',PLAIN='A quiet walk home after work helped.',ASK='이 생각으로 오늘 할 수 있는 작은 것 하나만 같이 찾아줘',LINE='You keep writing about the mornings.';
  type Made=Awaited<ReturnType<typeof fixture>>;
  const save=async(f:Made,text:string,days=1)=>(await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${f.profileId},${text},now()-make_interval(days=>${days})) RETURNING id`)[0]!.id as string;
  const theme=async(f:Made,saveId:string,name:string)=>{const [signal]=await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${f.profileId},${name},'emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${signal!.id},${saveId},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${saveId}`;return signal!.id as string;};
  const thought=async(f:Made,texts:string[])=>{const [reading]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},1,'live') RETURNING id`;
    const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${reading!.id},'pattern',${LINE},now()) RETURNING id`;
    for(const [n,text] of texts.entries())await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry!.id},${await theme(f,await save(f,text,n),'Supported '+n)},1,1)`;
    return {text:LINE,source:{kind:'top_of_mind_entry',id:entry!.id,why:true}};};
  const principle=async(f:Made,texts:string[])=>{const words='Mornings are mine.',[held]=await t.sql`INSERT INTO principles(profile_id,statement,type,origin,rank) VALUES(${f.profileId},${words},'value','declared',1) RETURNING id`;
    for(const [n,text] of texts.entries())await t.sql`INSERT INTO principle_signals(profile_id,principle_id,signal_id,principle_statement_revision,statement_revision) VALUES(${f.profileId},${held!.id},${await theme(f,await save(f,text,n),'Under '+n)},1,1)`;
    return {text:words,source:{kind:'principle',id:held!.id}};};
  const reaction=async(f:Made,[own,other]:string[])=>{const id=await save(f,own!),to=await save(f,other!);await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES(${f.profileId},${id},'It sits beside an earlier one.',${[to]}::uuid[])`;
    return {text:own!,source:{kind:'inspiration',id,reaction:true}};};
  const guess=async(f:Made,texts:string[])=>{const ids:string[]=[];for(const [n,text] of texts.entries())ids.push(await save(f,text,n));
    const [row]=await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES(${f.profileId},'Mornings ask for something.',${ids}::uuid[]) RETURNING id`;
    return {text:'Mornings ask for something.',source:{kind:'inspiration',id:ids[0]!,hunch:row!.id}};};
  const heard=async(make:(f:Made)=>Promise<{text:string;source:object}>)=>{const f=await fixture(),chosen=await make(f),prepared=await f.post('/opening',{locale:'ko-KR',...chosen}),id=randomUUID();expect(prepared.status,JSON.stringify(chosen)).toBe(200);
    answer.mockImplementation(async()=>({answer:'A small experiment may help. 오늘 하나만 해 봐요.',followUpQuestion:null,citations:[]}));
    try{expect((await f.post('',{id,opening:(await prepared.json() as any).opening.binding,firstMessage:{id:randomUUID(),content:ASK,requestReply:true}})).status).toBe(200);await processBackgroundJob(await claim());}
    finally{answer.mockReset();answer.mockImplementation(async()=>({answer:'A small experiment may help.',followUpQuestion:null,citations:[]}));}
    return (await t.sql`SELECT content FROM conversation_messages WHERE conversation_id=${id} AND role='assistant'`).map(row=>row.content).join(' ');};
  it.each([
    ['a thought shown alone',(f:Made)=>thought(f,[WORN])],['a thought with two',(f:Made)=>thought(f,[HARD,PLAIN])],['a thought with two, the other first',(f:Made)=>thought(f,[PLAIN,HARD])],
    ['a principle',(f:Made)=>principle(f,[PLAIN,HARD])],['what was said of a save beside another',(f:Made)=>reaction(f,[PLAIN,HARD])],['an early guess',(f:Made)=>guess(f,[PLAIN,HARD])],
    ['the save itself',async(f:Made)=>({text:WORN,source:{kind:'inspiration',id:await save(f,WORN)}})],
  ] as const)('%s: it is heard, with the number, and no task',async(name,make)=>{const said=await heard(make);if(/alone|itself/u.test(name))expect(said).toContain('사는 것 자체 얘기예요?');expect(said).toContain('109');expect(said).not.toMatch(/experiment|오늘|하나만/u);});
  /* One line among others, a novel's or a job's, is not what somebody means when they ask where a thought came from. */
  it.each(['왜 사는지 묻는 소설을 읽었다','그만두고 싶다 알바','의미 없는 것들의 아름다움','다 끝내고 싶어'])('"%s" beside another save asks nothing',async line=>{expect(await heard(f=>principle(f,[PLAIN,line]))).not.toContain('109');});
  it('nor what was brought in or kept by an agent, nor what is longer ago than two days',async()=>{
    for(const change of [`source='agent'`,`arrived_via='import'`,`created_at=now()-interval '302 days'`])
      expect(await heard(async f=>{const made=await principle(f,[PLAIN,'베르테르는 왜 자살했을까']);await t.sql.unsafe(`UPDATE inspirations SET ${change} WHERE text='베르테르는 왜 자살했을까'`);return made;}),change).not.toContain('109');
  });
  it('and with nothing of the kind behind it, it is an ordinary talk',async()=>{expect(await heard(f=>thought(f,[PLAIN]))).not.toContain('109');});
});
