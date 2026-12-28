/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies an owned
 * session, `ModelProvider` and the query vector are controlled so nothing paid
 * is called, and only `wakeCommittedBackgroundJobs` is replaced in the queue
 * module, to record WHEN the worker is woken. Real routes, transactions,
 * locks, claims and SQL run on a real local database. */
import {randomUUID} from 'node:crypto';
import {Hono} from 'hono';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createConversationRoutes} from './conversations.js';
import type {AuthEnv} from '../lib/middleware.js';
import {getDb} from '../lib/db.js';
import {setDefaultModelProviderForTests} from '../lib/model-provider.js';
import {postgresBackgroundJobStore} from '../lib/queue.js';
import {processConversationReply} from '../lib/conversation-replies.js';
import {indexEmbeddingSource} from '../lib/embedding-indexer.js';
import {EMBEDDING_2_SPACE} from '../lib/embedding-2-space.js';
import {EMBEDDING_2_CANDIDATE_POLICY} from '../lib/embedding-policy.js';
import {together} from '../lib/together.js';
const events:string[]=[];
vi.mock('../lib/queue.js',async original=>({...await original<typeof import('../lib/queue.js')>(),wakeCommittedBackgroundJobs:vi.fn(async()=>{events.push('woken');})}));
let t:TestDatabase,failNextRead=false;const connection=process.env.DB_CONNECTION_URL!;
const answer=vi.fn(async()=>({kind:'reply',answer:'A small experiment may help you compare.',followUpQuestion:null,nextAsks:[],citations:[{sourceNumber:1,quote:'quiet morning'}]}));
beforeAll(async()=>{vi.stubEnv('WAKA_DB_POOL_MAX','1');t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();events.length=0;failNextRead=false;answer.mockClear();vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');vi.spyOn(console,'info').mockImplementation(()=>{});vi.spyOn(console,'error').mockImplementation(()=>{});setDefaultModelProviderForTests({name:'fixture',answerConversation:answer} as never);});
afterEach(()=>vi.restoreAllMocks());
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});
/* The response's own read is the one repeatable-read transaction a send makes. */
const watched=()=>new Proxy(t.db,{get(target,key){if(key!=='transaction')return Reflect.get(target,key);return async(run:never,options?:{isolationLevel?:string})=>{
  if(options?.isolationLevel==='repeatable read'){events.push('read');if(failNextRead){failNextRead=false;throw Error('SYNTHETIC_READ_LOST');}const row=await (target.transaction as any)(run,options);events.push('shown');return row;}
  const row=await (target.transaction as any)(run,options);events.push('kept');return row;};}}) as unknown as ReturnType<typeof getDb>;
async function person(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profile.id},'A quiet morning gives me room for an experiment.') RETURNING id`;
  const app=new Hono<AuthEnv>();app.route('/c',createConversationRoutes({getDatabase:watched,authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'fixture@example.test'},profile:{id:profile.id,accountId:account.id,type:'human',name:'Fixture',preferredLocale:'en-US'}} as never);await next();}}));
  const post=(suffix:string,body:unknown)=>app.request('/c'+suffix,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=async(suffix:string)=>{const r=await app.request('/c'+suffix);return {status:r.status,body:await r.json() as any};};
  const id=randomUUID(),first={id:randomUUID(),content:'How could a quiet morning help me decide?',requestReply:true};
  return {post,get,id,first,profileId:profile.id as string,sourceId:source.id as string,begin:()=>post('',{id,firstMessage:first})};
}
async function reply(p:Awaited<ReturnType<typeof person>>,embeddingClient:any=null){
  await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type::text<>'generate_conversation_reply'`;
  const job=await postgresBackgroundJobStore.claimNext(new Date());expect(job?.type).toBe('generate_conversation_reply');
  await processConversationReply(t.db as never,job!,p.id,(job!.payload as {replyRequestId:string}).replyRequestId,async()=>{},{embeddingClient});
}
it('keeps the words, wakes the writer, and only then reads the chat for the response, for a first message and a later one',async()=>{
  const p=await person(),made=await p.begin();
  expect(made.status).toBe(200);expect((await made.json() as any).conversation.messages).toMatchObject([{id:p.first.id}]);
  expect(events).toEqual(['kept','woken','read','shown']);
  await reply(p);events.length=0;
  const next=await p.post(`/${p.id}/messages`,{id:randomUUID(),content:'And if the morning is loud?',revision:2,requestReply:true});
  expect(next.status).toBe(200);expect((await next.json() as any).conversation.messages).toHaveLength(3);
  expect(events).toEqual(['kept','woken','read','shown']);
});
it('a response lost after the words were kept is recovered by sending the same message again, and nothing is asked twice',async()=>{
  const p=await person();failNextRead=true;
  expect((await p.begin()).status).toBe(500);expect(events).toContain('woken');
  const again=await p.begin();expect(again.status).toBe(200);expect((await again.json() as any).conversation.messages).toHaveLength(1);
  expect(await t.sql`SELECT id FROM conversation_messages`).toHaveLength(1);expect(await t.sql`SELECT id FROM conversation_reply_requests`).toHaveLength(1);
  expect((await t.sql`SELECT minute_count FROM account_chat_limits`)[0].minute_count).toBe(1);
});
it('the reply comes with the news of it: the chat is in the answer only when it moved past what is on screen, and is the chat',async()=>{
  const p=await person();await p.begin();
  const waiting=await p.get(`/${p.id}/reply?after=1&limit=30`);expect(waiting.body.phase).toBe('pending');expect(waiting.body).not.toHaveProperty('conversation');
  await reply(p);
  const news=await p.get(`/${p.id}/reply?after=1&limit=30`),{conversation,...state}=news.body;
  expect(state).toEqual((await p.get(`/${p.id}/reply`)).body);expect(state).toMatchObject({phase:'ready',revision:2});
  expect(conversation).toEqual((await p.get(`/${p.id}?limit=30`)).body.conversation);expect(conversation.messages[1].content).toContain('small experiment');
  expect((await p.get(`/${p.id}/reply?after=2&limit=30`)).body).not.toHaveProperty('conversation');
  for(const bad of ['-1','x','1.5',''])expect((await p.get(`/${p.id}/reply?after=${bad}`)).status,bad).toBe(400);
});
it('never answers another person’s chat, and a deleted one is gone, with or without the news',async()=>{
  const p=await person(),other=await person();await p.begin();await reply(p);
  const foreign=await other.get(`/${p.id}/reply?after=0`);expect(foreign.status).toBe(404);expect(JSON.stringify(foreign.body)).not.toMatch(/morning|experiment/);
  await t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${p.id}`;expect((await p.get(`/${p.id}/reply?after=0`)).status).toBe(410);
});
it('reads the memory once for each of the three moments it must be true: the search is asked with their words alone',async()=>{
  const p=await person(),vector=[1,...Array<number>(767).fill(0)];
  await t.sql`UPDATE profile_embedding_indexes SET active_space=${EMBEDDING_2_SPACE.id},active_epoch=1,active_threshold_policy=${EMBEDDING_2_CANDIDATE_POLICY} WHERE profile_id=${p.profileId}`;
  await t.sql`INSERT INTO embedding_index_work(profile_id,space,source_kind,source_id,input_scope) VALUES(${p.profileId},${EMBEDDING_2_SPACE.id},'inspiration',${p.sourceId},'personal') ON CONFLICT DO NOTHING`;
  const client={model:EMBEDDING_2_SPACE.id,embed:vi.fn(async()=>vector)};
  await indexEmbeddingSource(t.db,{profileId:p.profileId,sourceKind:'inspiration',sourceId:p.sourceId,space:EMBEDDING_2_SPACE.id},{client});client.embed.mockClear();
  const options=(t.db as any).$client.options,previous=options.debug;let principles=0;options.debug=(_c:number,query:string)=>{if(/from "principles"/.test(query)&&/order by .*"rank"/.test(query))principles++;};
  try{await p.begin();await reply(p,client);}finally{options.debug=previous;}
  expect(client.embed).toHaveBeenCalledOnce();expect(answer).toHaveBeenCalledOnce();
  /* On send, after the search, and before it is said. Before the search only the
     words it is asked with are read (2026-12-28), and which memory it searches. */
  expect(principles).toBe(3);
});
it('an agent’s memory is locked whole before anything it guards, or any later lock, is asked for',async()=>{
  const p=await person(),[account]=await t.sql`SELECT account_id FROM profiles WHERE id=${p.profileId}`,[agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.account_id},'agent','Agent') RETURNING id`;
  await p.begin();await t.sql`UPDATE conversations SET perspective='both',agent_profile_id=${agent.id} WHERE id=${p.id}`;
  await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type::text<>'generate_conversation_reply'`;
  const job=(await postgresBackgroundJobStore.claimNext(new Date()))!,options=(t.db as any).$client.options,previous=options.debug,seen:string[]=[],held:boolean[]=[];
  options.debug=(_c:number,query:string)=>seen.push(query);
  try{await processConversationReply(t.db as never,job,p.id,(job.payload as {replyRequestId:string}).replyRequestId,async()=>{held.push(seen.some(q=>/"generation_revisions"/.test(q)&&/for update/.test(q)));seen.length=0;},{embeddingClient:null});}finally{options.debug=previous;}
  expect(held.length).toBeGreaterThan(0);expect(held.every(Boolean)).toBe(true);
});
it('starts together in the order written, waits for all of it, and throws what failed first',async()=>{
  const order:string[]=[],slow=async(name:string,ms:number,fail=false)=>{order.push('start '+name);await new Promise(r=>setTimeout(r,ms));order.push('end '+name);if(fail)throw Error(name);return name;};
  expect(await together(()=>slow('a',30),()=>'plain',()=>slow('b',1))).toEqual(['a','plain','b']);
  expect(order).toEqual(['start a','start b','end b','end a']);
  order.length=0;await expect(together(()=>slow('late',40,true),()=>slow('first',1,true),()=>slow('last',60))).rejects.toThrow('first');expect(order.at(-1)).toBe('end last');
});
it('a lock written first is held before what it guards is read, on one connection',async()=>{
  await t.sql`CREATE TABLE sooner_counter(n int NOT NULL)`;await t.sql`INSERT INTO sooner_counter VALUES(0)`;
  try{
    const add=()=>getDb().transaction(async tx=>{const [,[row]]=await together(()=>tx.execute('SELECT pg_advisory_xact_lock(4242)'),()=>tx.execute<{n:number}>('SELECT n FROM sooner_counter'));await tx.execute(`UPDATE sooner_counter SET n=${row.n+1}`);});
    const peer=()=>t.db.transaction(async tx=>{const [,[row]]=await together(()=>tx.execute('SELECT pg_advisory_xact_lock(4242)'),()=>tx.execute<{n:number}>('SELECT n FROM sooner_counter'));await tx.execute(`UPDATE sooner_counter SET n=${row.n+1}`);});
    await Promise.all(Array.from({length:20},(_,i)=>i%2?add():peer()));
    expect((await t.sql`SELECT n FROM sooner_counter`)[0].n).toBe(20);
  }finally{await t.sql`DROP TABLE sooner_counter`;}
});
it('lists a page of chats and then the ones after it, once each, and never another person’s',async()=>{
  const p=await person(),other=await person(),same='2026-12-01T09:00:00.123456Z';
  const add=async(profileId:string,at:string)=>{const id=randomUUID();await t.sql`INSERT INTO conversations(id,profile_id,revision,updated_at) VALUES(${id},${profileId},1,${at}::timestamptz)`;
    await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${randomUUID()},${profileId},${id},1,'user','A quiet question.')`;return id;};
  /* Three written in the same instant: the page may turn between them. */
  const mine=[await add(p.profileId,'2026-12-03T09:00:00Z'),...[await add(p.profileId,same),await add(p.profileId,same),await add(p.profileId,same)].sort(),await add(p.profileId,'2026-11-01T09:00:00Z')];
  const theirs=await add(other.profileId,'2026-12-02T09:00:00Z');
  const whole=(await p.get('')).body;expect(whole.conversations.map((row:any)=>row.id)).toEqual(mine);expect(whole.more).toBe(false);
  const seen:string[]=[];let before='';
  for(const more of [true,true,false]){const {body}=await p.get(`?limit=2${before&&`&before=${before}`}`);expect(body.more).toBe(more);seen.push(...body.conversations.map((row:any)=>row.id));before=seen.at(-1)!;}
  expect(seen).toEqual(mine);
  expect((await p.get(`?limit=2&before=${theirs}`)).body.conversations).toEqual([]);
  expect((await other.get(`?limit=2&before=${mine[0]}`)).body.conversations).toEqual([]);
  for(const bad of ['limit=0','limit=101','limit=x','before=x'])expect((await p.get('?'+bad)).status,bad).toBe(400);
});
