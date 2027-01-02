/** THE READS THE PAGE MAY ASK ONCE MORE LEAVE NO LINE AND ASK NO MODEL (2026-12-30).
 * The list is the page's (`packages/web/src/lib/api/once-more.ts`). A read added to it that writes a
 * receipt, puts work in the queue or calls a provider fails here. What every signed-in request may
 * write for itself is not counted: that they were here today, and their session's last use, each once a day.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch`, so that a call to any provider would be counted and
 * none leaves; nothing else. The real app, its session check and its SQL run on a real local
 * database, and every statement sent to it is looked at. */
import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {getDb} from '../lib/db.js';
import {ONCE_MORE_IF_UNHEARD,ONCE_MORE_READS} from '../../../web/src/lib/api/once-more.js';

const connection=process.env.DB_CONNECTION_URL!,called=vi.fn(async()=>{throw new Error('nothing leaves here');});
let t:TestDatabase,app:typeof import('../index.js')['app'],asked:string[]=[];
beforeAll(async()=>{
  t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();
  for(const [k,v] of Object.entries({WAKA_COHORTS:'1',WAKA_SIGNUP_ADMISSION:'off',WAKA_BACKGROUND_JOB_AUTODRAIN:'0'}))vi.stubEnv(k,v);
  vi.stubGlobal('fetch',called);({app}=await import('../index.js'));
  (getDb() as any).$client.options.debug=(_c:number,query:string)=>{asked.push(query);};
});
afterAll(async()=>{await getDb().$client.end();vi.unstubAllEnvs();vi.unstubAllGlobals();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});

/** What a statement changes, wherever in it that stands. */
const changes=(query:string)=>[...query.matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+"?([a-z_]+)"?(?=[\s(])/gi)].map(one=>one[1]!.toLowerCase())
  .filter(name=>!['of','skip','nowait','account_activity_days','sessions'].includes(name));

it('each of them answers, and changes nothing',async()=>{
  const send=async(path:string,token?:string,method='GET',body?:unknown)=>app.request('/api'+path,{method,headers:{...(token?{Authorization:`Bearer ${token}`}:{}),'Content-Type':'application/json','Idempotency-Key':randomUUID()},...(body?{body:JSON.stringify(body)}:{})});
  const made=await (await send('/auth/signup',undefined,'POST',{email:randomUUID()+'@example.test',password:'synthetic-password',name:'Fixture',preferredLocale:'en-US',agreedToTerms:true,attestedAdult:true})).json() as any,me=made.profile.id as string,token=made.token as string;
  await t.sql`UPDATE accounts SET onboarding_completed_at=now(),email_verified_at=now() WHERE id=${made.account.id}`;
  const saved=await send('/inspirations',token,'POST',{kind:'note',text:'Kelp ropes drying on a rail.'});expect(saved.status).toBe(201);
  const note=(await saved.json() as any).inspiration.id as string;
  await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${me},'A foghorn answered the lighthouse.')`;
  const [g]=await t.sql`INSERT INTO groups(name,join_code,created_by_profile_id,kind,timezone) VALUES('Winter','WINTER23',${me},'cohort','Asia/Seoul') RETURNING id`;
  await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES(${g!.id},${me},'member')`;
  await t.sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at) VALUES(${g!.id},'Opening',now()-interval '2 hours',now()-interval '1 hour')`;
  const query:Record<string,string>={'/auth/signup-admission':'?flow=password','/brought-back':'?today='+encodeURIComponent(new Date().toISOString()),'/groups/join/[^/]+':'?locale=ko-KR'};
  /* Apple's settings are read from the environment alone, and there are none here. */
  const missing=['/auth/apple/config'];
  called.mockClear();
  for(const path of ONCE_MORE_READS){
    const at=path.replace('[^/]+','WINTER23').replace('[0-9a-f-]{36}',path.startsWith('/groups')?g!.id as string:note)+(query[path]??(path.startsWith('/groups')||path.startsWith('/auth')||path.startsWith('/lists')?'':`?profile=${me}`));
    asked=[];const answer=await send(at,token);
    expect([path,answer.status]).toEqual([path,missing.includes(path)?404:200]);
    expect([path,asked.flatMap(changes)]).toEqual([path,[]]);
  }
  expect(called).not.toHaveBeenCalled();
});
/* Asked again only after the host's own 429, where the first wrote nothing (the web's `once-more.test.ts`). */
it('home’s two that leave a line leave that one alone, ask no model, and are not among those above',async()=>{
  const made=await (await app.request('/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',password:'synthetic-password',name:'Fixture',preferredLocale:'en-US',agreedToTerms:true,attestedAdult:true})})).json() as any;
  expect(ONCE_MORE_IF_UNHEARD).toEqual(['/top-of-mind','/signals']);called.mockClear();
  for(const path of ONCE_MORE_IF_UNHEARD){
    asked=[];const answer=await app.request('/api'+path+'?profile='+made.profile.id,{headers:{Authorization:`Bearer ${made.token}`}});
    expect([path,answer.status,asked.flatMap(changes)]).toEqual([path,200,['consultations']]);
    expect(ONCE_MORE_READS).not.toContain(path);
  }
  expect(called).not.toHaveBeenCalled();
});
