/** WHAT THIS MOCKS, AND WHY: processors finish/fail without provider calls.
 * Real retry settlement, eligibility, budgets, holds and concurrent claims
 * run on disposable Postgres. AWS redelivery itself is a documented contract,
 * not a measured cloud claim; handler signaling has separate unit coverage. */
import {randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {EmbeddingIndexNeedsRetry} from './embedding-indexer.js';
import {EmbeddingProviderUnavailableError} from './embedding-provider.js';
import {OpenRouterHttpError} from './openrouter-http.js';
import {ModelConfigurationError} from './model-routing.js';
import * as notices from './job-failure-notices.js';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/db.js';
import {getDb} from './db.js';
import {BackgroundJobHeldError} from './background-job-hold.js';
import {drainBackgroundJobs,hasNearTermBackgroundJobRetry,hasNearTermRequestedReading,collectReadingWakeReferences,enqueueTopOfMindRefresh,postgresBackgroundJobStore,type BackgroundJobRetryWake} from './queue.js';
let t:TestDatabase;
const connection=process.env.DB_CONNECTION_URL!;
const now=new Date('2026-10-06T12:00:00Z');
const later=(seconds:number)=>new Date(now.getTime()+seconds*1000);
beforeAll(async()=>{t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();});
afterAll(async()=>{await getDb().$client.end();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});
async function fixture(attempts=0,maxAttempts=5){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Synthetic retry') RETURNING id`;
  const [job]=await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after,attempts,max_attempts) VALUES(${profile.id},'derive_signals','{}',${now.toISOString()},${attempts},${maxAttempts}) RETURNING id`;
  return {id:job.id as string,profileId:profile.id as string,accountId:account.id as string};
}
it('wakes only the requested unread reading near its due time, without replaying another job',async()=>{
  const job=await fixture();await t.sql`UPDATE background_jobs SET type='refresh_top_of_mind',run_after=${later(17).toISOString()},request_version=2,completed_version=0 WHERE id=${job.id}`;
  const wake={id:job.id,profileId:job.profileId,requestVersion:'2'};
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(true);
  expect(await hasNearTermRequestedReading([{...wake,id:randomUUID()}],t.db as never,now)).toBe(false);
  expect(await hasNearTermRequestedReading([{...wake,profileId:randomUUID()}],t.db as never,now)).toBe(false);
  await t.sql`UPDATE background_jobs SET request_version=3,completed_version=2 WHERE id=${job.id}`;
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(true);
  await t.sql`UPDATE background_jobs SET request_version=2 WHERE id=${job.id}`;
  await t.sql`UPDATE background_jobs SET completed_version=2 WHERE id=${job.id}`;
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(false);
});
it('tracks only readings actually enqueued in a drain, and refuses a rolled-back follow-up',async()=>{
  const job=await fixture();
  const collected=await collectReadingWakeReferences(()=>enqueueTopOfMindRefresh(job.profileId,'signals_changed',t.db as never));
  expect(collected.wakes).toEqual([{id:collected.result.jobId,profileId:job.profileId,requestVersion:collected.result.requestVersion}]);
  expect(await hasNearTermRequestedReading(collected.wakes,t.db as never,new Date())).toBe(true);
  const other=await fixture();const rolled=await collectReadingWakeReferences(async()=>{
    try{await t.db.transaction(async tx=>{await enqueueTopOfMindRefresh(other.profileId,'signals_changed',tx as never);throw Error('Synthetic rollback');});}catch(error){expect((error as Error).message).toBe('Synthetic rollback');}
  });
  expect(rolled.wakes).toHaveLength(1);expect(await hasNearTermRequestedReading(rolled.wakes,t.db as never,new Date())).toBe(false);
});
it('leaves running, exhausted and next-day reading work to its existing lease/recovery policy',async()=>{
  const job=await fixture();const wake={id:job.id,profileId:job.profileId,requestVersion:'1'};
  await t.sql`UPDATE background_jobs SET type='refresh_top_of_mind',run_after=${later(86400).toISOString()} WHERE id=${job.id}`;
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(false);
  await t.sql`UPDATE background_jobs SET run_after=${now.toISOString()},status='running',locked_at=${now.toISOString()} WHERE id=${job.id}`;
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(false);
  await t.sql`UPDATE background_jobs SET status='pending',locked_at=NULL,attempts=max_attempts WHERE id=${job.id}`;
  expect(await hasNearTermRequestedReading([wake],t.db as never,now)).toBe(false);
});
async function fail(){
  const retries:BackgroundJobRetryWake[]=[];
  const result=await drainBackgroundJobs({now,limit:1,processor:async()=>{
    throw new Error('Synthetic serialization rollback', {cause: {code:'40001'}});
  },onTransientRetry:retry=>{retries.push(retry);}});
  return {retries,result};
}
const pending=(retries:BackgroundJobRetryWake[],at=now)=>hasNearTermBackgroundJobRetry(retries,t.db as never,at);
it('leaves a pending job and its attempt budget untouched when the invocation reserve is reached', async () => {
  const job = await fixture();
  const processor = vi.fn(async () => {});
  const canClaim = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
  expect(await drainBackgroundJobs({now,limit:1,processor,canClaim})).toMatchObject({claimed:0,deadlineLimited:true});
  expect(processor).not.toHaveBeenCalled();
  expect(await t.sql`SELECT status,attempts,last_error FROM background_jobs WHERE id=${job.id}`)
    .toEqual([{status:'pending',attempts:0,last_error:null}]);
  expect(await drainBackgroundJobs({now,limit:1,processor,canClaim:()=>true})).toMatchObject({succeeded:1});
  expect(processor).toHaveBeenCalledOnce();
});

it('spaces a confirmed provider outage using the same attempt budget and recovers after it ends',async()=>{
  const job = await fixture(0,3);
  const processor = vi.fn<() => Promise<void>>(async () => {throw new OpenRouterHttpError('Synthetic outage detail',503);});
  expect(await drainBackgroundJobs({now,limit:1,processor})).toMatchObject({retried:1});
  expect(await drainBackgroundJobs({now:later(299),limit:1,processor})).toMatchObject({claimed:0});
  expect(await drainBackgroundJobs({now:later(300),limit:1,processor})).toMatchObject({retried:1});
  const [pending]=await t.sql`SELECT status,attempts,max_attempts,run_after,last_error FROM background_jobs WHERE id=${job.id}`;
  expect(pending).toMatchObject({status:'pending',attempts:2,max_attempts:3,last_error:'provider_http_503'});
  expect(new Date(pending!.run_after).toISOString()).toBe(later(900).toISOString());
  processor.mockImplementation(async()=>{});
  expect(await drainBackgroundJobs({now:later(900),limit:1,processor})).toMatchObject({succeeded:1});
  expect(processor).toHaveBeenCalledTimes(3);
});

it('wakes a real transient retry, obeys its due time and completes it only once across duplicate deliveries',async()=>{
  await fixture();const {retries,result}=await fail();
  expect(result).toMatchObject({retried:1});expect(retries).toHaveLength(1);expect(retries[0].runAfter).toEqual(later(30));expect(await pending(retries)).toBe(true);
  const processor=vi.fn(async()=>{});
  expect(await drainBackgroundJobs({now:later(29),processor})).toMatchObject({claimed:0});
  await Promise.all([drainBackgroundJobs({now:later(30),processor}),drainBackgroundJobs({now:later(30),processor})]);
  expect(processor).toHaveBeenCalledOnce();expect(await pending(retries,later(30))).toBe(false);
  expect(await drainBackgroundJobs({now:later(31),processor})).toMatchObject({claimed:0});expect(processor).toHaveBeenCalledOnce();
});
it('settles an actual wrapped PostgreSQL failure without storing or logging its bound value',async()=>{
  const job=await fixture();
  const marker='synthetic-private-bound-parameter';
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  const error=vi.spyOn(console,'error').mockImplementation(()=>{});
  try {
    const result=await drainBackgroundJobs({now,limit:1,processor:async()=>{
      await getDb().execute(sql`SELECT ${marker}::int`);
    }});
    expect(result).toMatchObject({failed:1,retried:0});
    const [row]=await t.sql`SELECT last_error,payload->>'failureDisposition' AS disposition FROM background_jobs WHERE id=${job.id}`;
    expect(JSON.parse(row!.last_error)).toEqual({category:'database',code:'22P02'});
    expect(row!.disposition).toBe('permanent');
    expect(JSON.stringify([warn.mock.calls,error.mock.calls])).not.toContain(marker);
  } finally { warn.mockRestore();error.mockRestore(); }
});

it.each([
  [new ModelConfigurationError('synthetic config detail'), 'permanent', 'model_configuration', 0],
  [new OpenRouterHttpError('synthetic credentials detail', 401), 'permanent', 'provider_http_401', 0],
  [new OpenRouterHttpError('synthetic credit detail', 402, true), 'permanent', 'provider_credit_refused', 0],
  [new EmbeddingIndexNeedsRetry('commit_unconfirmed'), 'ambiguous', 'embedding_commit_unconfirmed', 0],
  [new EmbeddingProviderUnavailableError('invalid_configuration'), 'permanent', 'embedding_invalid_configuration', 0],
  [new EmbeddingProviderUnavailableError('compatibility_held'), 'permanent', 'embedding_compatibility_held', 0],
  [Object.assign(new Error('synthetic timeout detail'), { code: 'ETIMEDOUT' }), 'ambiguous', '{"category":"transport","code":"ETIMEDOUT"}', 0],
  [new Error('Synthetic write acknowledgement lost', {cause: {code:'08006'}}), 'ambiguous', '{"category":"database","code":"08006"}', 0],
  [new Error('Synthetic opaque cause'), 'ambiguous', '{"category":"unexpected"}', 0],
  [new OpenRouterHttpError('synthetic last outage', 503), 'exhausted', 'provider_http_503', 2],
] as const)('records %s only after a closed terminal settlement', async (error, disposition, diagnostic, attempts) => {
  const job = await fixture(attempts, 3);
  let committedAtNotice: unknown;
  const notice = vi.spyOn(notices, 'deliverTerminalJobNotices').mockImplementation(async (_db, id) => {
    const [row] = await t.sql`SELECT status,last_error,payload->>'failureDisposition' AS disposition
      FROM background_jobs WHERE id=${id ?? ''}::uuid`;
    committedAtNotice = row;
    throw new Error('Synthetic undelivered notice');
  });
  try {
    const result = await drainBackgroundJobs({now,limit:1,processor:async () => { throw error; }});
    expect(result).toMatchObject({failed:1,retried:0});
    expect(notice).toHaveBeenCalledExactlyOnceWith(getDb(), job.id);
    expect(committedAtNotice).toEqual({ status: 'failed', last_error: diagnostic, disposition });
    expect((await t.sql`SELECT status,last_error,payload->>'failureDisposition' AS disposition
      FROM background_jobs WHERE id=${job.id}`)[0]).toEqual({ status: 'failed', last_error: diagnostic, disposition });
  } finally { notice.mockRestore(); }
});

it.each(['compatibility_held', 'invalid_configuration'] as const)('retries a %s refusal in work that does not hold for the space up front', async (code) => {
  const job = await fixture(0, 3);
  await t.sql`UPDATE background_jobs SET type='index_embedding' WHERE id=${job.id}`;
  const result = await drainBackgroundJobs({now,limit:1,processor:async () => { throw new EmbeddingProviderUnavailableError(code); }});
  expect(result).toMatchObject({failed:0,retried:1});
  expect((await t.sql`SELECT status,last_error,payload->>'failureDisposition' AS disposition FROM background_jobs WHERE id=${job.id}`)[0])
    .toEqual({status:'pending',last_error:'embedding_'+code,disposition:'retryable'});
});

it('re-checks an embedding-space wait soon when a rerun was requested during the claim', async () => {
  const job = await fixture(0, 3);
  const until = new Date(Date.now() + 3_600_000);
  const result = await drainBackgroundJobs({now,limit:1,processor:async () => {
    await t.sql`UPDATE background_jobs SET rerun_requested=true WHERE id=${job.id}`;
    throw new BackgroundJobHeldError(until, 'Synthetic space wait', 'embedding_space');
  }});
  expect(result).toMatchObject({held:1,failed:0});
  const [row] = await t.sql`SELECT status,rerun_requested,run_after,payload->>'embeddingSpaceHeld' AS mark FROM background_jobs WHERE id=${job.id}`;
  expect(row).toMatchObject({status:'pending',rerun_requested:false,mark:'1'});
  expect(new Date(row.run_after).getTime()).toBeLessThanOrEqual(Date.now() + 6_000);
});

it('holds a recovered claim that waits on an embedding space, keeping its last error and recovery version', async () => {
  const job = await fixture(0, 3);
  await t.sql`UPDATE background_jobs SET last_error='{"category":"unexpected"}',payload=jsonb_build_object('terminalRecoveryVersion',request_version::text) WHERE id=${job.id}`;
  const until = later(3600);
  const result = await drainBackgroundJobs({now,limit:1,processor:async () => { throw new BackgroundJobHeldError(until, 'Synthetic space wait', 'embedding_space'); }});
  expect(result).toMatchObject({held:1,failed:0,retried:0});
  expect((await t.sql`SELECT status,attempts,last_error,run_after=${until.toISOString()}::timestamptz AS due,payload->>'terminalRecoveryVersion' AS recovery,payload->>'embeddingSpaceHeld' AS held
    FROM background_jobs WHERE id=${job.id}`)[0]).toEqual({status:'pending',attempts:0,last_error:'{"category":"unexpected"}',due:true,recovery:'1',held:'1'});
});

it('defers real lock conflicts without spending processing attempts or leaking bound values', async () => {
  const job = await fixture(0, 3);
  const marker = 'synthetic-lock-query-value';
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const retries: BackgroundJobRetryWake[] = [];
  const processor = vi.fn(async () => {
    await getDb().execute(sql`SELECT ${marker}::text FROM profiles
      WHERE id=${job.profileId}::uuid FOR UPDATE NOWAIT`);
  });
  const run = (at: Date) => drainBackgroundJobs({ now: at, limit: 1, processor,
    onTransientRetry: wake => { retries.push(wake); } });
  let due = now;
  try {
    await t.sql.begin(async tx => {
      await tx`SET LOCAL idle_in_transaction_session_timeout = '8s'`;
      await tx`SELECT id FROM profiles WHERE id=${job.profileId} FOR UPDATE`;
      for (const delay of [15_000, 30_000, 60_000, 120_000]) {
        expect(await run(due)).toMatchObject({ held: 1, retried: 0, failed: 0 });
        const retry = retries.at(-1)!;
        expect(retry.attempts).toBe(0);
        expect(retry.runAfter.getTime() - due.getTime()).toBeGreaterThanOrEqual(delay);
        expect(retry.runAfter.getTime() - due.getTime()).toBeLessThanOrEqual(delay + 5_000);
        if (delay === 15_000) expect(await hasNearTermBackgroundJobRetry(retries, getDb(), due)).toBe(true);
        due = retry.runAfter;
        expect(await run(new Date(due.getTime() - 1))).toMatchObject({ claimed: 0 });
      }
    });
    const [queued] = await t.sql`SELECT status,attempts,max_attempts,run_after,last_error FROM background_jobs WHERE id=${job.id}`;
    expect(queued).toMatchObject({ status: 'pending', attempts: 0, max_attempts: 3 });
    expect(new Date(queued!.run_after)).toEqual(due);
    expect(JSON.parse(queued!.last_error)).toEqual({ category: 'database', code: '55P03' });
    expect(warn).toHaveBeenCalledWith('[background-jobs] attempt settled', expect.objectContaining({
      jobId: job.id, type: 'derive_signals', attempt: 1, maxAttempts: 3, action: 'lock_deferred',
      lockDeferrals: 4, runAfter: due.toISOString(), diagnostic: queued!.last_error,
    }));
    expect(JSON.stringify(warn.mock.calls)).not.toContain(marker);
    expect(await run(due)).toMatchObject({ succeeded: 1, failed: 0 });
    expect(processor).toHaveBeenCalledTimes(5);
    expect(await t.sql`SELECT status, attempts FROM background_jobs WHERE id=${job.id}`)
      .toEqual([{ status: 'succeeded', attempts: 1 }]);
    expect(await t.sql`SELECT attempt FROM background_job_runs WHERE job_id=${job.id} ORDER BY started_at`)
      .toEqual(Array.from({ length: 5 }, () => ({ attempt: 1 })));
  } finally { warn.mockRestore(); }
});

it('bounds lock waits per request while keeping earlier processing failures charged', async () => {
  const job = await fixture(0, 3);
  const { retries: [firstFailure] } = await fail();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const wakes: BackgroundJobRetryWake[] = [];
  const processor = vi.fn(async claimed => {
    expect(claimed.payload).toEqual({});
    throw new Error('Synthetic deadlock', { cause: { code: '40P01' } });
  });
  const run = (at: Date) => drainBackgroundJobs({ now: at, limit: 1, processor,
    onTransientRetry: wake => { wakes.push(wake); } });
  let due = firstFailure!.runAfter;
  try {
    for (const delay of [15_000, 30_000, 60_000, 120_000, 240_000]) {
      expect(await run(due)).toMatchObject({ held: 1, retried: 0, failed: 0 });
      const wake = wakes.at(-1)!;
      expect(wake.attempts).toBe(1);
      expect(wake.runAfter.getTime() - due.getTime()).toBeGreaterThanOrEqual(delay);
      expect(wake.runAfter.getTime() - due.getTime()).toBeLessThanOrEqual(delay + 5_000);
      due = wake.runAfter;
    }
    expect(await run(due)).toMatchObject({ held: 0, retried: 0, failed: 1 });
    expect(wakes).toHaveLength(5);
    expect(await t.sql`SELECT status, attempts, last_error FROM background_jobs WHERE id=${job.id}`)
      .toEqual([{ status: 'failed', attempts: 1, last_error: '{"category":"database","code":"40P01"}' }]);
    expect(warn).toHaveBeenCalledWith('[background-jobs] attempt settled', expect.objectContaining({
      jobId: job.id, action: 'lock_deferral_limit', lockDeferrals: 5,
    }));
    expect(await run(new Date(due.getTime() + 60_000))).toMatchObject({ claimed: 0 });

    // A new source version can carry an old checkpoint in the stored payload.
    await t.sql`UPDATE background_jobs SET status='pending', locked_at=NULL, request_version=request_version+1
      WHERE id=${job.id}`;
    due = new Date(due.getTime() + 1_000);
    expect(await run(due)).toMatchObject({ held: 1, failed: 0 });
    expect(wakes[5]!.runAfter.getTime() - due.getTime()).toBeLessThanOrEqual(20_000);
    expect(await t.sql`SELECT (payload->'lockDeferral') AS wait FROM background_jobs WHERE id=${job.id}`)
      .toEqual([{ wait: { requestVersion: '2', count: 1 } }]);
  } finally { warn.mockRestore(); }
});

it('logs when an uncertain embedding outcome requires recovery without scheduling a replay', async () => {
  const job = await fixture(0, 3);
  const onTransientRetry = vi.fn();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const result = await drainBackgroundJobs({ now, limit: 1, onTransientRetry,
      processor: async () => { throw new EmbeddingIndexNeedsRetry('outcome_unknown'); } });
    expect(result).toMatchObject({ failed: 1, retried: 0 });
    expect(onTransientRetry).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[background-jobs] attempt settled', expect.objectContaining({
      jobId: job.id, action: 'failed', attempt: 1, embeddingRecovery: 'outcome_unknown',
    }));
  } finally { warn.mockRestore(); }
});

it('ignores budget deferral even when the row retains its earlier error',async()=>{
  const job=await fixture(),{retries}=await fail();
  await postgresBackgroundJobStore.deferAccountBacklog({accountId:job.accountId,now:later(31),until:later(90)});
  expect((await t.sql`SELECT last_error FROM background_jobs WHERE id=${job.id}`)[0].last_error).not.toBeNull();
  expect(await pending(retries,later(31))).toBe(false);
});
it.each(['cadence','support'] as const)('ignores %s holds and hands back the claim attempt',async reason=>{
  await fixture();const {retries}=await fail();
  const result=await drainBackgroundJobs({now:later(30),processor:async()=>{throw new BackgroundJobHeldError(later(90),'Synthetic wait',reason);}});
  expect(result).toMatchObject({held:1,retried:0});expect(await pending(retries,later(30))).toBe(false);
  expect((await t.sql`SELECT attempts,last_error FROM background_jobs`)[0]).toMatchObject({attempts:1,last_error:null});
});
it('ignores stale hints after another worker claims the job, without touching its lease',async()=>{
  await fixture();const {retries}=await fail(),claimed=await postgresBackgroundJobStore.claimNext(later(30));
  expect(claimed).not.toBeNull();expect(await pending(retries,later(30))).toBe(false);
  expect((await t.sql`SELECT status,attempts FROM background_jobs`)[0]).toEqual({status:'running',attempts:2});
});
it('ignores source reruns and mismatched profile hints',async()=>{
  const job=await fixture(),{retries}=await fail();
  expect(await pending([{...retries[0],profileId:randomUUID()}])).toBe(false);
  await t.sql`UPDATE background_jobs SET attempts=0,last_error=null,updated_at=${later(1).toISOString()},run_after=${later(1).toISOString()} WHERE id=${job.id}`;
  expect(await pending(retries)).toBe(false);
});
it('does not signal an exhausted attempt or a stale settlement whose ownership was lost',async()=>{
  await fixture(0,1);const exhausted=await fail();expect(exhausted.result).toMatchObject({failed:1,retried:0});expect(exhausted.retries).toEqual([]);
  const job=await fixture();const retries:BackgroundJobRetryWake[]=[];
  await drainBackgroundJobs({now,limit:1,onTransientRetry:retry=>{retries.push(retry);},processor:async()=>{
    await t.sql`UPDATE background_jobs SET status='succeeded',locked_at=null WHERE id=${job.id}`;
    throw new Error('Synthetic serialization rollback after ownership loss', {cause: {code:'40001'}});
  }});
  expect(retries).toHaveLength(1);expect(await pending(retries)).toBe(false);
});
it('leaves longer exponential backoff to recovery rather than manufacturing repeated immediate wakes',async()=>{
  await fixture(3);const {retries}=await fail();expect(retries[0].runAfter).toEqual(later(240));expect(await pending(retries)).toBe(false);
});
