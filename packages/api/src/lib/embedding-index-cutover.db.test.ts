/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. CI16 exercises the actual
 * unsupported-C1 refusal with zero metadata changes. Positive/deadline/ACK
 * semantics run explicitly on PG17 in test/pg17/embedding-index-cutover.pg17.ts. */
import {randomUUID} from 'node:crypto';
import {beforeAll,afterAll,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {activateEmbeddingIndex,type EmbeddingCutoverManifest} from './embedding-index-cutover.js';
import {EMBEDDING_2_SPACE} from './embedding-2-space.js';
import {EMBEDDING_2_CANDIDATE_POLICY} from './embedding-policy.js';
let t:TestDatabase;
beforeAll(async()=>{expect(['127.0.0.1','localhost','::1','[::1]']).toContain(new URL(process.env.DB_CONNECTION_URL!).hostname);t=await createTestDatabase();});
afterAll(async()=>t?.cleanup());
it('uses the actual server capability: CI16 fails closed;17 can enroll an actually empty owned profile',async()=>{
 const[a]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
 const[p]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a.id},'human','Synthetic empty profile') RETURNING id`;
 const[g]=await t.sql`SELECT revision::text AS revision FROM generation_revisions WHERE profile_id=${p.id}`;
 const m:EmbeddingCutoverManifest={version:'embedding-cutover-v1',mode:'empty',accountId:a.id,profiles:[{id:p.id,profileType:'human',epoch:'0',generation:g.revision,frontier:'0',controlPresent:false,coveredVersion:null,buildingSpace:null,buildingPolicy:null}],targetSpace:EMBEDDING_2_SPACE.id,thresholdPolicy:EMBEDDING_2_CANDIDATE_POLICY,approvedDbSha256:'a'.repeat(64),expiresAt:new Date(Date.now()+3600000).toISOString(),maxCells:1,maxBytes:8388608,maxStatements:100,maxDurationMs:5000,maxLedgerAttempts:10};
 const[v]=await t.sql`SHOW server_version_num`;
 if(Number(v.server_version_num)<170000){
  await expect(activateEmbeddingIndex(t.db,m)).rejects.toMatchObject({code:'unsupported_deadline'});
  expect(await t.sql`SELECT profile_id FROM profile_embedding_indexes WHERE profile_id=${p.id}`).toHaveLength(0);
  expect(await t.sql`SELECT revision::text AS revision FROM generation_revisions WHERE profile_id=${p.id}`).toEqual([g]);
 }else{
  // Work waiting for this space wakes with the activation; other deferred work keeps its time.
  const later=new Date(Date.now()+3600000).toISOString();
  const [waiting]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after) VALUES(${p.id},'reembed_signal',jsonb_build_object('signalId',${randomUUID()}::text,'embeddingSpaceHeld','1'),${later}) RETURNING id`;
  const [deferred]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after) VALUES(${p.id},'reembed_signal',jsonb_build_object('signalId',${randomUUID()}::text),${later}) RETURNING id`;
  // A claim that may be about to wait re-checks soon after it settles.
  const [running]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,locked_at,started_at,attempts) VALUES(${p.id},'reembed_signal',jsonb_build_object('signalId',${randomUUID()}::text),'running',now(),now(),1) RETURNING id`;
  expect(await activateEmbeddingIndex(t.db,m)).toMatchObject({activated:true,profiles:1,providerCalls:0});
  expect((await t.sql`SELECT id,status::text,run_after<=now() AS due,rerun_requested FROM background_jobs WHERE profile_id=${p.id}`).sort((x,y)=>[waiting.id,deferred.id,running.id].indexOf(x.id)-[waiting.id,deferred.id,running.id].indexOf(y.id)).map(r=>[r.id,r.status,r.due,r.rerun_requested]))
   .toEqual([[waiting.id,'pending',true,false],[deferred.id,'pending',false,false],[running.id,'running',true,true]]);
 }
 expect(await t.sql`SELECT id FROM embedding_index_attempts WHERE account_id=${a.id}`).toHaveLength(0);
});
