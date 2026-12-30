/** WHAT THIS MOCKS, AND WHY (gate G6): the model provider is the offline one
 * and the query vector is made here, so nothing paid is called, and the
 * worker is never woken (nothing drains but what a test asks for). The real
 * app, its session check, transactions, locks and SQL run on a real local
 * database, reached through a small proxy that holds every message a few
 * milliseconds, as distance does.
 *
 * WHAT IT HOLDS. The server and its database are far apart, so a page costs
 * the person one wait for every time the code asks, hears back, and asks
 * again. The proxy counts those. Each number below is what the page costs now
 * with its statements already known to the connection; a read added in line
 * instead of beside the others makes it larger and fails here. */
import net from 'node:net';
import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {enableFixtureEmbedding2} from '../../test/helpers/embedding2.js';
import {createFakeModelProvider} from '../../../../tools/eval/fake-model.js';
import {setDefaultModelProviderForTests} from '../lib/model-provider.js';
import {runBackgroundJobWorker} from '../lib/queue.js';
import {getDb} from '../lib/db.js';

const connection=process.env.DB_CONNECTION_URL!,HOLD_MS=8,realFetch=globalThis.fetch;
let t:TestDatabase,far:net.Server,trips=0,asked:string[]=[],app:typeof import('../index.js')['app'];
const sockets=new Set<net.Socket>();

/** One database connection made distant. A trip is something said after something was heard. */
function distance(){return net.createServer(client=>{
  const base=new URL(connection),up=net.connect(Number(base.port||5432),base.hostname);let heard=true;
  for(const s of [client,up]){s.setNoDelay();sockets.add(s);s.on('error',()=>undefined);}
  client.on('data',d=>{if(heard)trips++;heard=false;setTimeout(()=>up.write(d),HOLD_MS);});
  up.on('data',d=>{heard=true;setTimeout(()=>client.write(d),HOLD_MS);});
  client.on('close',()=>up.destroy());up.on('close',()=>client.destroy());
});}

beforeAll(async()=>{
  t=await createTestDatabase();far=distance();await new Promise<void>(done=>far.listen(0,'127.0.0.1',done));
  const url=new URL(connection);url.port=String((far.address() as net.AddressInfo).port);url.hostname='127.0.0.1';url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL=url.toString();
  /* One connection, statements kept: what a warm function has. */
  for(const [k,v] of Object.entries({WAKA_DB_POOL_MAX:'1',WAKA_STAGE:'development',WAKA_DB_PREPARED_QUERIES:'1',SST_RESOURCE_App:'{"name":"waka","stage":"development"}',WAKA_SIGNUP_ADMISSION:'off',WAKA_BACKGROUND_JOB_AUTODRAIN:'0',OPENROUTER_API_KEY:'synthetic'}))vi.stubEnv(k,v);
  setDefaultModelProviderForTests(createFakeModelProvider());
  const unit=[1,...Array<number>(767).fill(0)];
  vi.stubGlobal('fetch',async(input:unknown,init?:{body?:string})=>{const to=String((input as {url?:string})?.url??input);if(!/embedding/i.test(to))return realFetch(input as string,init as never);
    const {model,input:words}=JSON.parse(init!.body!);return Response.json({model,data:[words].flat().map((_:unknown,index:number)=>({index,embedding:unit}))});});
  ({app}=await import('../index.js'));
  (getDb() as any).$client.options.debug=(_c:number,query:string)=>{asked.push(query);};
});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();for(const s of sockets)s.destroy();far?.close();vi.unstubAllEnvs();vi.unstubAllGlobals();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});

async function person(){
  const response=await app.request('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',password:'synthetic-password',name:'Fixture',preferredLocale:'en-US'})});
  expect(response.status).toBe(201);const made=await response.json() as any;
  await t.sql`UPDATE accounts SET onboarding_completed_at=now(),email_verified_at=now() WHERE id=${made.account.id}`;
  await enableFixtureEmbedding2(t,made.profile.id);
  const send=async(path:string,method='GET',body?:unknown)=>{const r=await app.request('/api'+path,{method,headers:{Authorization:`Bearer ${made.token}`,'Content-Type':'application/json','Idempotency-Key':randomUUID()},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json() as any};};
  return {send,profileId:made.profile.id as string,accountId:made.account.id as string};
}
/** What it costs once the connection knows the statements. */
async function cost(limit:number,run:()=>Promise<{status:number}>){
  for(let warm=0;warm<2;warm++)expect((await run()).status).toBeLessThan(300);
  /* The least of up to twelve: a busy machine can split one burst in two,
     never join two, so one read more than the limit is over it every time. */
  const seen:number[]=[];
  do{trips=0;expect((await run()).status).toBeLessThan(300);seen.push(trips);}while(seen.length<12&&trips>limit);
  return Math.min(...seen);
}

/** The trips it usually takes and the questions it asks. The least of many is no use between two pages: once in a while
    two answers come as one, and that page looks a trip shorter than its twin. */
async function usual(run:()=>Promise<{status:number}>){
  for(let warm=0;warm<2;warm++)await run();
  const seen:number[]=[];let questions=0;
  for(let n=0;n<15;n++){trips=0;asked=[];expect((await run()).status).toBeLessThan(300);seen.push(trips);questions=asked.length;}
  return [seen.sort((a,b)=>a-b)[7]!,questions];
}

it('every page asks together what does not depend on the answer before',async()=>{
  const p=await person(),of=`profile=${p.profileId}`;
  for(const text of ['A foghorn answered the lighthouse.','Kelp ropes drying on a rail.'])expect((await p.send('/inspirations','POST',{kind:'note',text})).status).toBe(201);
  const [save]=await t.sql`SELECT id FROM inspirations WHERE profile_id=${p.profileId} ORDER BY created_at DESC LIMIT 1`;
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES(${p.profileId},${save.id},'A rope can wait too.') ON CONFLICT DO NOTHING`.catch(()=>undefined);
  /* Asked one after another, these were 4, 7, 5, 7, 9, 5, 9 and 15 (search was
     and is 6: its meaning is looked up while the words are being turned to a vector). */
  const most={'who I am':3,home:6,'the list':4,search:6,'one opened':5,'its reaction':5,'what it is close to':3,principles:4,'a save':10};
  const found:Record<string,number>={};
  for(const [name,path] of [['who I am','/auth/me'],['home','/top-of-mind?'+of],['the list',`/inspirations?${of}&includeCategories=true&limit=50`],['search',`/inspirations?${of}&q=foghorn&limit=50`],
    ['one opened',`/inspirations/${save.id}?${of}`],['its reaction',`/inspirations/${save.id}/reaction?${of}`],['what it is close to',`/inspirations/${save.id}/close?${of}`],['principles',`/principles/status`]] as const)found[name]=await cost(most[name],()=>p.send(path));
  found['a save']=await cost(most['a save'],()=>p.send('/inspirations?'+of,'POST',{kind:'note',text:'Crab pots stacked '+randomUUID()}));
  for(const [name,limit] of Object.entries(most))expect(found[name],`${name}, in ${JSON.stringify(found)}`).toBeLessThanOrEqual(limit);
});

/* A line that may say something untrue of an inspiration is held to its words when it is read (`untrue-lines.ts`),
   on a question asked anyway. Both of these do show the fear, so the line stands and every read behind it is made. */
it('home and the earlier thoughts cost the same with a line that has to be checked',async()=>{
  const PLAIN='Ask the first ten what they would miss.',CLAIMS='The soup and the launch carry the same fear.',seen:Record<string,number[]>={};
  /* Two people alike in everything but the words of the line that stands. */
  for(const line of [PLAIN,CLAIMS]){
    const p=await person(),of=`profile=${p.profileId}`,ids:string[]=[];
    for(const text of ['Afraid the soup will not sell.','Scared to launch with one feature.']){const {body}=await p.send('/inspirations','POST',{kind:'note',text});ids.push(body.inspiration.id);}
    for(const [n,body] of ['One soup sold out by noon, so one feature may be enough.','One soup leaves people wanting more.',line].entries()){
      await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${p.profileId}`;
      const [version]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at) VALUES(${p.profileId},${n+50},'live','no_change',now()+${`${n} minutes`}::interval) RETURNING id`;
      const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,ground_save_ids) VALUES(${version.id},'pattern',${body},${JSON.stringify(ids)}::text::jsonb) RETURNING id`;
      for(const id of ids){const [signal]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${p.profileId},${'Attention '+randomUUID()}) RETURNING id`;
        await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${p.profileId},${p.profileId},${signal.id},${id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}`;
        await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry.id},${signal.id},1,1)`;}
    }
    seen[line]=[...await usual(()=>p.send('/top-of-mind?'+of)),...await usual(()=>p.send('/top-of-mind/past?'+of))];
    expect(JSON.stringify((await p.send('/top-of-mind?'+of)).body.topOfMind)).toContain(line);
    expect(JSON.stringify((await p.send('/top-of-mind/past?'+of)).body)).toContain(line);
  }
  expect(seen[CLAIMS]).toEqual(seen[PLAIN]);
},120_000);

it('the queue takes its lock before it chooses a job, and what WAKA says of a save is written behind the locks it always was',async()=>{
  const p=await person(),counts:number[]=[];
  await t.sql`UPDATE background_jobs SET status='succeeded'`;
  for(const text of ['A beacon turned all night.','Crushed ice on the fishmarket floor.','Driftwood against the breakwater.']){
    expect((await p.send('/inspirations','POST',{kind:'note',text})).status).toBe(201);
    /* Only the reaction runs; everything else a save asks for has its own tests. */
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE type<>'react_to_save' AND status='pending'`;
    await t.sql`UPDATE background_jobs SET run_after=now()-interval '1 minute' WHERE status='pending'`;
    trips=0;asked=[];vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME','fixture-worker');
    try{await runBackgroundJobWorker({limit:1} as never);}finally{vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME',undefined);}counts.push(trips);
    const [job]=await t.sql`SELECT status,attempts,last_error,run_after,now() FROM background_jobs WHERE type='react_to_save' ORDER BY created_at DESC LIMIT 1`;expect(job.status).toBe('succeeded');
  }
  const at=(words:RegExp,from=0)=>asked.findIndex((q,n)=>n>=from&&words.test(q));
  const lock=at(/waka\.background-job-claims/),claim=at(/update\s+"?background_jobs/i,lock);
  expect(lock).toBeGreaterThan(-1);expect(claim).toBeGreaterThan(lock);
  /* The line: its writer's revision, then its lease, then the save, then the words. */
  const written=at(/insert into "?save_reactions/i),before=(words:RegExp)=>Math.max(...asked.map((q,n)=>n<written&&words.test(q)?n:-1));
  const memory=before(/"generation_revisions"[^]*for update/i),lease=before(/"background_jobs"[^]*for update/i),save=before(/"inspirations"[^]*for (key )?share/i),begun=before(/^begin/i);
  expect([begun,memory,lease,save,written]).toEqual([begun,memory,lease,save,written].sort((a,b)=>a-b));expect(begun).toBeGreaterThan(claim);
  /* The save's place in memory: the index's fence is held before the source it covers is read again. */
  const fence=at(/embedding_index_shared_fence/);expect(fence).toBeGreaterThan(claim);expect(asked.slice(fence).some(q=>/generation_revisions[^]*FOR UPDATE NOWAIT/.test(q))).toBe(true);
  /* It was 88 one after another; the ones after the first know their statements. */
  expect(Math.min(...counts.slice(1)),String(counts)).toBeLessThanOrEqual(70);
});

it('one person’s pages say nothing to another, asked together or not',async()=>{
  const p=await person(),other=await person(),words='A tidepool full of periwinkles.';
  const {body}=await p.send('/inspirations','POST',{kind:'note',text:words}),id=body.inspiration.id as string;
  for(const path of [`/inspirations/${id}`,`/inspirations/${id}/reaction`,`/inspirations/${id}/close`,`/inspirations?profile=${p.profileId}`,`/inspirations?profile=${p.profileId}&q=tidepool`,`/top-of-mind?profile=${p.profileId}`]){
    const seen=await other.send(path);if(!path.endsWith('/close'))expect(seen.status,path).toBeGreaterThanOrEqual(400);expect(JSON.stringify(seen.body),path).not.toMatch(/tidepool/);
  }
});
