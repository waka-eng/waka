/** WHAT THIS MOCKS, AND WHY (gate G6): the model provider is the offline one and
 * nothing drains, so nothing paid is called. The real app, its session check
 * and SQL run on a real local database, through a small proxy that can cut the
 * connection after some bytes of an answer.
 *
 * A PAGE WHOSE CONNECTION FAILS SAYS SO. It never answers "you have nothing",
 * and never with less than there is: a person would read that as their things
 * being gone. The next ask is whole again. */
import net from 'node:net';
import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createFakeModelProvider} from '../../../../tools/eval/fake-model.js';
import {setDefaultModelProviderForTests} from '../lib/model-provider.js';
import {getDb} from '../lib/db.js';

const connection=process.env.DB_CONNECTION_URL!,sockets=new Set<net.Socket>();
let t:TestDatabase,server:net.Server,cutAfter=Infinity,heard=0,cuts=0,app:typeof import('../index.js')['app'];
beforeAll(async()=>{
  t=await createTestDatabase();const base=new URL(connection);
  server=net.createServer(near=>{
    const far=net.connect(Number(base.port||5432),base.hostname);
    near.on('data',d=>far.write(d));
    far.on('data',d=>{heard+=d.length;if(d.length<cutAfter){cutAfter-=d.length;near.write(d);return;}cuts+=1;near.write(d.subarray(0,cutAfter),()=>{near.destroy();far.destroy();});cutAfter=Infinity;});
    for(const [one,other] of [[near,far],[far,near]] as const){sockets.add(one);one.on('error',()=>undefined);one.on('close',()=>{sockets.delete(one);other.destroy();});}
  });
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
  const url=new URL(connection);url.port=String((server.address() as net.AddressInfo).port);url.hostname='127.0.0.1';url.searchParams.set('options',`-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL=url.toString();
  for(const [k,v] of Object.entries({WAKA_DB_POOL_MAX:'1',WAKA_STAGE:'development',WAKA_DB_PREPARED_QUERIES:'1',SST_RESOURCE_App:'{"name":"waka","stage":"development"}',WAKA_SIGNUP_ADMISSION:'off',WAKA_BACKGROUND_JOB_AUTODRAIN:'0',WAKA_COHORTS:'1'}))vi.stubEnv(k,v);
  setDefaultModelProviderForTests(createFakeModelProvider());
  vi.spyOn(console,'error').mockImplementation(()=>undefined);
  ({app}=await import('../index.js'));
});
afterAll(async()=>{vi.restoreAllMocks();setDefaultModelProviderForTests(null);await getDb().$client.end({timeout:0});for(const s of sockets)s.destroy();server?.close();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});

it('every page home opens with is whole, or says it failed, and is whole at the next ask',async()=>{
  const made=await(await app.request('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',password:'synthetic-password',name:'Fixture',preferredLocale:'en-US',agreedToTerms:true,attestedAdult:true})})).json() as any;
  await t.sql`UPDATE accounts SET onboarding_completed_at=now(),email_verified_at=now() WHERE id=${made.account.id}`;
  const headers={Authorization:`Bearer ${made.token}`,'Content-Type':'application/json'},of=`profile=${made.profile.id}`;
  for(const text of ['A foghorn answered the lighthouse.','Kelp ropes drying on a rail.','Crab pots stacked by the door.'])
    expect((await app.request('/api/inspirations',{method:'POST',headers:{...headers,'Idempotency-Key':randomUUID()},body:JSON.stringify({kind:'note',text})})).status).toBe(201);
  const see=async(path:string)=>{const r=await app.request('/api'+path,{headers});return {status:r.status,said:await r.text()};};
  const pages=['/auth/me','/top-of-mind?'+of,`/inspirations?${of}&includeCategories=true&limit=50`,`/signals?${of}`,'/principles/status','/groups','/conversations','/brought-back?today='+new Date().toISOString()];
  const wrong:string[]=[];
  for(const path of pages){
    await see(path);await see(path);heard=0;const usual=await see(path),bytes=heard;expect(usual.status,path).toBe(200);
    for(let step=0;step<24;step+=1){
      cutAfter=1+Math.floor(bytes*step/24);const met=await see(path);cutAfter=Infinity;
      if(met.status===200){if(met.said!==usual.said)wrong.push(`${path} at ${step}: ${met.said.slice(0,120)}`);}
      else if(met.status<500)wrong.push(`${path} at ${step}: ${met.status}`);
      /* The other way it goes: while this function slept. It hears of it only as it asks, and nobody is told. */
      if(step<3){for(const s of sockets)s.destroy();const woke=await see(path);if(woke.status!==200||woke.said!==usual.said)wrong.push(`${path} waking: ${woke.status}`);}
      const next=await see(path);if(next.status!==200||next.said!==usual.said)wrong.push(`${path} after ${step}: ${next.status}`);
    }
  }
  expect(wrong).toEqual([]);expect(cuts).toBeGreaterThan(pages.length*20);
},120_000);
