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
import {afterAll,afterEach,beforeAll,expect,it,vi} from 'vitest';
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

/** WHO IS LOOKING. Programs are switched off, or on for a person in none, or on for a person in one.
    Every number below is one number for all three: what a program adds is asked beside the rest. */
type Seat='programs off'|'in no program'|'in one program';
const SEATS:Seat[]=['programs off','in no program','in one program'];
afterEach(()=>{vi.stubEnv('WAKA_COHORTS',undefined);});
/** Where it is about noon now. In Seoul, between five and six in the morning, a talk that ended an hour ago is yesterday's:
    the program is over, home reads the week instead of the evening, and these numbers were of another page (2026-12-31). */
const noonZone=()=>{const west=new Date().getUTCHours()-12;return west===0?'Etc/GMT':`Etc/GMT${west>0?'+':''}${west}`;};
async function seated(seat:Seat,p:{profileId:string},ended='1 hour'){
  vi.stubEnv('WAKA_COHORTS',seat==='programs off'?undefined:'1');
  if(seat!=='in one program')return null;
  const by=await person();
  const [g]=await t.sql`INSERT INTO groups(name,join_code,created_by_profile_id,kind,timezone) VALUES('Winter',${randomUUID().slice(0,8)},${by.profileId},'cohort',${noonZone()}) RETURNING id`;
  await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES(${g.id},${by.profileId},'owner'),(${g.id},${p.profileId},'member')`;
  const [m]=await t.sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at) VALUES(${g.id},'Opening',now()-${ended}::interval-interval '1 hour',now()-${ended}::interval) RETURNING id`;
  const [l]=await t.sql`INSERT INTO broadcast_lists(audience,group_id,created_by_profile_id,title,status,published_at,group_moment_id) VALUES('cohort',${g.id},${by.profileId},'Said on the first day','published',now(),${m.id}) RETURNING id`;
  await t.sql`INSERT INTO broadcast_items(list_id,position,kind,body) VALUES(${l.id},0,'text','Ask before you build.'),(${l.id},1,'text','Say the small thing first.')`;
  return {program:g.id as string,talk:m.id as string,list:l.id as string};
}

it.each(SEATS)('every page asks together what does not depend on the answer before (%s)',async(seat)=>{
  const p=await person();await seated(seat,p);const of=`profile=${p.profileId}`;
  for(const text of ['A foghorn answered the lighthouse.','Kelp ropes drying on a rail.'])expect((await p.send('/inspirations','POST',{kind:'note',text})).status).toBe(201);
  const [save]=await t.sql`SELECT id FROM inspirations WHERE profile_id=${p.profileId} ORDER BY created_at DESC LIMIT 1`;
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES(${p.profileId},${save.id},'A rope can wait too.') ON CONFLICT DO NOTHING`.catch(()=>undefined);
  /* Asked one after another, these were 4, 7, 5, 7, 9, 5, 9 and 15 (search was
     and is 6: its meaning is looked up while the words are being turned to a vector). */
  const most={'who I am':3,home:6,'the list':4,search:6,'one opened':5,'its reaction':5,'what it is close to':3,principles:4,'a save':10,
    /* the signals were 4 until the session said whose they are (2026-12-30) */
    signals:3,'whether home is still':3};
  const found:Record<string,number>={};
  for(const [name,path] of [['who I am','/auth/me'],['home','/top-of-mind?'+of],['the list',`/inspirations?${of}&includeCategories=true&limit=50`],['search',`/inspirations?${of}&q=foghorn&limit=50`],
    ['one opened',`/inspirations/${save.id}?${of}`],['its reaction',`/inspirations/${save.id}/reaction?${of}`],['what it is close to',`/inspirations/${save.id}/close?${of}`],['principles',`/principles/status`],
    ['signals',`/signals?${of}&limit=200&include=inspirations`],['whether home is still','/inspirations/still?'+of]] as const)found[name]=await cost(most[name],()=>p.send(path));
  found['a save']=await cost(most['a save'],()=>p.send('/inspirations?'+of,'POST',{kind:'note',text:'Crab pots stacked '+randomUUID()}));
  for(const [name,limit] of Object.entries(most))expect(found[name],`${name}, in ${JSON.stringify(found)}`).toBeLessThanOrEqual(limit);
});

/* The seat is asked for beside what the page shows, and nothing is shown without it (the next test). */
it('the pages of a program ask together too',async()=>{
  const p=await person(),{program,talk,list}=(await seated('in one program',p))!,G='/groups/'+program;
  const {body}=await p.send('/inspirations','POST',{kind:'note',text:'Kelp ropes drying on a rail.'}),id=body.inspiration.id as string;
  /* Asked one after another, these were 2, 3, 5, 4, 3, 4, 4, 5, 3, 5, 3, 3, 3, 3, 5, 3, 2 and 2. Where the answer names somebody
     else, the line saying it was read is written before it leaves, and that is one more. Whether the week can be read asks
     which of its saves nobody has judged yet beside their words (it was one more, in turn, until 2026-12-31): it only offers. */
  const pages:Array<[string,string,number]>=[['which programs','/groups',2],['its talks',G+'/moments',2],['what was brought back','/brought-back?today='+new Date().toISOString(),3],['its lists','/lists',3],['what a list added','/lists/items',2],
    ['a list opened','/lists/'+list,2],['its people',G+'/people',3],['its pod',G+'/pod',2],['the week read',G+'/week-reading',2],['whether the week can be read',G+'/week-reading/offer',4],['tonight',G+'/tonight',2],['whom to meet',G+'/meetings',2],
    ['how it is grouped',G+'/groupings',2],['the field of a talk',`${G}/field?moment=${talk}`,2],['after a talk',`${G}/moments/${talk}/after`,2],['where an inspiration stands',`/inspirations/${id}/groups/${program}`,2],['who else',`/inspirations/${id}/who-else`,2],['conversations','/conversations',2]];
  const found:Record<string,number>={};
  for(const [name,path,limit] of pages)found[name]=await cost(limit,()=>p.send(path));
  for(const [name,,limit] of pages)expect(found[name],`${name}, in ${JSON.stringify(found)}`).toBeLessThanOrEqual(limit);
},60_000);
/* THE MORNING AFTER. Home asks about the week and no longer about the evening, on the day most of them open it. With
   nothing written yet this took six, and nothing here looked: the page was met once, by the hour a test happened to run. */
it('the morning after a program costs no more than its last evening, and one trip more only where there may be a week to read',async()=>{
  const path='/brought-back?today='+new Date().toISOString(),found:Record<string,number>={},most={'one save':3,'three saves':4,'a reading written':3};
  const few=await person(),full=await person(),read=await person();
  for(const p of [few,full,read]){
    const {program}=(await seated('in one program',p,'20 hours'))!,ids:string[]=[];
    for(const text of ['Kelp ropes drying on a rail.','A foghorn answered the lighthouse.','Crab pots stacked by the door.'].slice(0,p===few?1:3))ids.push((await p.send('/inspirations','POST',{kind:'note',text})).body.inspiration.id);
    /* Read by now: a week is not offered from what nobody has judged yet (`beingRead`). */
    await t.sql`UPDATE background_jobs SET status='succeeded',completed_version=request_version WHERE profile_id=${p.profileId} AND type IN ('react_to_save','derive_signals')`;
    if(p===read)await t.sql`INSERT INTO week_readings(group_id,profile_id,body,inspiration_ids,saves_read) VALUES(${program},${p.profileId},'The harbour keeps coming back.',${ids},3)`;
  }
  for(const [name,p,back] of [['one save',few,null],['three saves',full,{kind:'week',reading:null}],['a reading written',read,{kind:'week',reading:{body:'The harbour keeps coming back.'}}]] as const){
    const {body}=await p.send(path);if(back)expect(body.back,name).toMatchObject(back);else expect(body.back,name).toBeNull();
    found[name]=await cost(most[name],()=>p.send(path));
  }
  for(const [name,limit] of Object.entries(most))expect(found[name],`${name}, in ${JSON.stringify(found)}`).toBeLessThanOrEqual(limit);
},60_000);
it('and tell somebody outside it nothing, asked together or not',async()=>{
  const p=await person(),{program,talk,list}=(await seated('in one program',p))!,G='/groups/'+program,other=await person();
  const {body}=await p.send('/inspirations','POST',{kind:'note',text:'A tidepool full of periwinkles.'});
  await t.sql`INSERT INTO group_inspirations(group_id,profile_id,inspiration_id,group_moment_id) VALUES(${program},${p.profileId},${body.inspiration.id},${talk})`;
  for(const path of ['/moments','/people','/pod','/week-reading','/week-reading/offer','/tonight','/meetings','/groupings','/field',`/field?moment=${talk}`,`/moments/${talk}/after`])expect((await other.send(G+path)).status,path).toBe(404);
  expect((await other.send('/lists/'+list)).status).toBe(404);
  for(const path of ['/lists','/lists/items','/groups','/brought-back?today='+new Date().toISOString(),`/inspirations/${body.inspiration.id}/groups/${program}`])expect(JSON.stringify((await other.send(path)).body),path).not.toMatch(/tidepool|Opening|Ask before|first day|Winter/);
},60_000);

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

it.each(SEATS)('the queue takes its lock before it chooses a job, and what WAKA says of a save is written behind the locks it always was (%s)',async(seat)=>{
  const p=await person(),counts:number[]=[];await seated(seat,p);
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
  /* The line: the save, then the words, then its writer's revision and its lease. An edit holds the save and then
     waits for the revision, so a writer that took the revision first cost one of the two (`claim-order.test.ts`). */
  const written=at(/insert into "?save_reactions/i),before=(words:RegExp)=>Math.max(...asked.map((q,n)=>n<written&&words.test(q)?n:-1)),after=(words:RegExp)=>at(words,written);
  const begun=before(/^begin/i),save=before(/"inspirations"[^]*for (no key update|(key )?share)/i),memory=after(/"generation_revisions"[^]*for update/i),lease=after(/"background_jobs"[^]*for update/i),done=after(/^commit/i);
  const inOrder=[claim,begun,save,written,memory,lease,done];expect(inOrder).not.toContain(-1);expect(inOrder).toEqual([...inOrder].sort((a,b)=>a-b));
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
