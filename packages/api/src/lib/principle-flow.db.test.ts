/** Real SQL proves principle history, privacy and queue identity. Only the model is scripted. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {randomUUID,createHash} from 'node:crypto';
import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { loadPrincipleViews, renderPrinciplesMarkdown, undoPrincipleDispute } from "../routes/principles.js";
import { createFeedbackForProfile } from "../routes/feedback.js";
import { loadPrincipleMaterial, promoteIfDemonstrated, refreshPrinciplesForProfile, reconcilePrinciplesAfterSignalLoss } from "./principle-generation.js";
import { requestPrincipleRefresh, loadPrincipleStatus } from "./principle-status.js";
import { applySignalSupportReview } from './signal-support-apply.js';
import { reviewSignalSupport } from './signal-support-review.js';
import {principleMaterialKey} from './principle-material-key.js';
import type { ModelProvider } from "./model-provider.js";
import {createReviewSession} from './review-sessions.js';
import {loadReviewAnswerMaterial} from './review-answer-material.js';
import {writeReviewEvidence} from './review-evidence.js';
import {BackgroundJobHeldError} from './background-job-hold.js';
import {postgresBackgroundJobStore,processBackgroundJob} from './queue.js';
import {getDb} from './db.js';
import { Hono } from 'hono';
import { createPrincipleRoutes } from '../routes/principles.js';
import type { AuthEnv } from './middleware.js';
import {setDefaultModelProviderForTests} from './model-provider.js';
import {acceptPrincipleGroundingForFixture} from '../../test/helpers/principle-grounding.js';

let t: TestDatabase;
let owner: string;
let other: string;
let sequence = 0;

async function person() {
  const [a] = await t.sql`INSERT INTO accounts(email) VALUES (${`principle-flow-${sequence++}@example.test`}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${a.id},'human','Test') RETURNING id`;
  return p.id as string;
}

/* `targetGroupId` and the `owners` fan-out went with the rooms (founder:
   "방 없애"). They let this helper aim three signals at a room's mind and
   spread their evidence over two members; the `input_policy` and
   `top_of_minds(group_id)` branches existed only for that. `owners` stays a
   list because the personal cases still pass a single-entry one and the
   shape reads the same at every call site. */
/* Real words for each save: a principle must reuse one from the saves
   behind its signals (insight goal, phase 5), so the scripted statements
   below ("A queued directive.", "Prefer small, reversible experiments.")
   name things these saves say. */
const SAVE_WORDS = 'Initial words of a queued directive: small experiments, and their trade-off.';
async function material(profileId: string, owners: string[]) {
  const ids: string[] = [];
  for (let n = 0; n < 3; n++) {
    const [s] = await t.sql`INSERT INTO signals(profile_id,statement)
      VALUES (${profileId},${`Pattern ${n}`}) RETURNING id`;
    for (let i = 0; i < 3; i++) {
      const author = owners[i % owners.length]!;
      const [inspirationRow] = await t.sql`INSERT INTO inspirations(profile_id,text,visibility)
        VALUES (${author},${`PRIVATE RAW TEXT MUST NEVER LEAVE: ${n}/${i}. ${SAVE_WORDS}`},'public') RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
        VALUES (${profileId},${author},${s.id},${inspirationRow.id})`;
    }
    await t.sql`UPDATE signals SET status='active' WHERE id=${s.id}`;
    ids.push(s.id as string);
  }
  const [tom] = await t.sql`INSERT INTO top_of_minds(profile_id) VALUES (${profileId}) RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body)
    VALUES (${tom.id},'pattern','A present focus') RETURNING id`;
  for (const id of ids) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES (${entry.id},${id})`;
  return ids;
}

const provider = {
  assessPrincipleGrounding:acceptPrincipleGroundingForFixture,
  distillPrinciples: async (input: { signals: Array<{ id: string }> }) => ({ candidates: [{
    statement: "Prefer small, reversible experiments.", type: "maxim", citedSignalIds: input.signals.map((s) => s.id),
  }] }),
  judgePrincipleRelation: async (input:Parameters<ModelProvider['judgePrincipleRelation']>[0]) => ({ relations:input.existingPrinciples.map(row=>({principleId:row.id,relation:"same" as const})) }),
} as unknown as ModelProvider;

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = "0";
  owner = await person(); other = await person();
});
afterAll(async () => { await getDb().$client.end();await t?.cleanup(); });

describe("principles across personal profiles", () => {
  it('resumes through the real queue without resetting paid-step receipts',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);
    await t.sql`INSERT INTO principles(profile_id,statement,origin,rank,locked_at) SELECT ${profileId},'Standing ' || n,'declared',n,now() FROM generate_series(1,80) n`;
    let distills=0,comparisons=0;
    setDefaultModelProviderForTests({name:'queue-fixture',assessPrincipleGrounding:acceptPrincipleGroundingForFixture,distillPrinciples:async()=>{distills++;return {candidates:[{statement:'A queued directive.',type:'maxim',citedSignalIds:ids}]};},
      judgePrincipleRelation:async(input:Parameters<ModelProvider['judgePrincipleRelation']>[0])=>{comparisons++;return {relations:input.existingPrinciples.map(row=>({principleId:row.id,relation:'independent'}))};}} as unknown as ModelProvider);
    try{
      await requestPrincipleRefresh(t.db as never,profileId);
      await t.sql`UPDATE background_jobs SET run_after=now()+interval '1 day' WHERE type<>'refresh_principles' OR profile_id<>${profileId}`;
      const first=await postgresBackgroundJobStore.claimNext(new Date());expect(first).not.toBeNull();
      let held:BackgroundJobHeldError|undefined;
      try{await processBackgroundJob(first!);}catch(error){expect(error).toBeInstanceOf(BackgroundJobHeldError);held=error as BackgroundJobHeldError;}
      expect(held).toBeDefined();await postgresBackgroundJobStore.holdJob(first!,held!.heldUntil,'support');
      const [receipt]=await t.sql`SELECT count(*)::int AS count FROM principle_generation_steps WHERE profile_id=${profileId} AND kind='model'`;
      expect(receipt.count).toBe(4);
      expect((await t.sql`SELECT status FROM background_jobs WHERE id=${first!.id}`)[0].status).toBe('pending');
      await t.sql`UPDATE background_jobs SET run_after=now()-interval '1 second' WHERE id=${first!.id}`;
      const second=await postgresBackgroundJobStore.claimNext(new Date());expect(second?.id).toBe(first!.id);
      await processBackgroundJob(second!);await postgresBackgroundJobStore.markSucceeded(second!,null);
      expect(distills).toBe(1);expect(comparisons).toBe(4);
      expect((await loadPrincipleStatus(t.db as never,profileId)).phase).toBe('ready');
    }finally{setDefaultModelProviderForTests(null);}
  });
  it('resumes all comparisons across an unchanged reading without another distillation',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);
    await t.sql`INSERT INTO principles(profile_id,statement,origin,rank,locked_at) SELECT ${profileId},'Standing ' || n,'declared',n,now() FROM generate_series(1,80) n`;
    let distills=0,comparisons=0,groundings=0;
    const model={assessPrincipleGrounding:async(input:Parameters<ModelProvider['assessPrincipleGrounding']>[0])=>{groundings++;return acceptPrincipleGroundingForFixture(input);},distillPrinciples:async()=>{distills++;return {candidates:[{statement:'A new directive.',type:'maxim',citedSignalIds:ids}]};},
      judgePrincipleRelation:async(input:Parameters<ModelProvider['judgePrincipleRelation']>[0])=>{comparisons++;return {relations:input.existingPrinciples.map(row=>({principleId:row.id,relation:'independent'}))};}} as unknown as ModelProvider;
    await expect(refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).rejects.toBeInstanceOf(BackgroundJobHeldError);
    expect(distills).toBe(1);expect(comparisons).toBe(2);expect(groundings).toBe(1);
    expect(await t.sql`SELECT id FROM principles WHERE profile_id=${profileId} AND origin='minted'`).toHaveLength(0);
    await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${profileId}`;
    const [tom]=await t.sql`INSERT INTO top_of_minds(profile_id,version,reason) VALUES(${profileId},2,'no_change') RETURNING id`;
    const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES(${tom.id},'pattern','A present focus') RETURNING id`;
    for(const id of ids)await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES(${entry.id},${id})`;
    expect((await refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).minted).toBe(1);
    expect(distills).toBe(1);expect(comparisons).toBe(4);expect(groundings).toBe(1);
  });

  it('rejects an unsupported candidate and retries an incomplete grounding verdict without re-distilling',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);let distills=0,checks=0;
    const model={...provider,distillPrinciples:async()=>{distills++;return {candidates:[{statement:'An added unsupported trade-off.',type:'maxim',citedSignalIds:ids}]};},
      assessPrincipleGrounding:async(input:Parameters<ModelProvider['assessPrincipleGrounding']>[0])=>{checks++;return {assessments:checks===1?[]:input.candidates.map(row=>({candidateId:row.id,supported:false}))};}} as ModelProvider;
    await expect(refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).rejects.toThrow(/incomplete principle grounding/);
    expect(await t.sql`SELECT id FROM principles WHERE profile_id=${profileId}`).toHaveLength(0);
    const result=await refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model});
    expect(result).toMatchObject({minted:0,dropped:1});expect(distills).toBe(1);expect(checks).toBe(2);
  });
  it('refuses publication when sources change during grounding',async()=>{
    const profileId=await person();await material(profileId,[profileId]);
    const model={...provider,assessPrincipleGrounding:async(input:Parameters<ModelProvider['assessPrincipleGrounding']>[0])=>{
      await t.sql`UPDATE inspirations SET text='Corrected current words' WHERE profile_id=${profileId}`;
      return acceptPrincipleGroundingForFixture(input);
    }} as ModelProvider;
    await expect(refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).rejects.toThrow(/inputs changed/);
    expect(await t.sql`SELECT id FROM principles WHERE profile_id=${profileId}`).toHaveLength(0);
  });
  it('recovers a committed publication without restoring words edited afterward',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);
    await requestPrincipleRefresh(t.db as never,profileId);
    const [job]=await t.sql`SELECT id FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`;
    let calls=0;
    const model={assessPrincipleGrounding:acceptPrincipleGroundingForFixture,distillPrinciples:async()=>{calls++;return {candidates:[{statement:'Initial generated words.',type:'maxim',citedSignalIds:ids}]};}} as unknown as ModelProvider;
    const options={db:t.db as never,modelProvider:model,jobId:job.id as string};
    const result=await refreshPrinciplesForProfile({profileId},options);expect(result.minted).toBe(1);
    await t.sql`UPDATE principles SET statement='The exact words I chose.',locked_at=now() WHERE profile_id=${profileId}`;
    expect(await refreshPrinciplesForProfile({profileId},options)).toEqual(result);expect(calls).toBe(1);
    expect((await t.sql`SELECT statement FROM principles WHERE profile_id=${profileId}`)[0].statement).toBe('The exact words I chose.');
  });
  it('invalidates paused comparisons after a human edits standing wording',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);
    await t.sql`INSERT INTO principles(profile_id,statement,origin,rank,locked_at) SELECT ${profileId},'Standing ' || n,'declared',n,now() FROM generate_series(1,80) n`;
    let distills=0,sawEdit=false;
    const model={assessPrincipleGrounding:acceptPrincipleGroundingForFixture,distillPrinciples:async()=>{distills++;return {candidates:[{statement:'A new directive.',type:'maxim',citedSignalIds:ids}]};},
      judgePrincipleRelation:async(input:Parameters<ModelProvider['judgePrincipleRelation']>[0])=>({relations:input.existingPrinciples.map(row=>{
        const edited=row.statement==='My edited human wording.';sawEdit ||= edited;
        return {principleId:row.id,relation:edited?'conflicting':'independent'};
      })})} as unknown as ModelProvider;
    await expect(refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).rejects.toBeInstanceOf(BackgroundJobHeldError);
    await t.sql`UPDATE principles SET statement='My edited human wording.' WHERE profile_id=${profileId} AND rank=79`;
    await expect(refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model})).rejects.toBeInstanceOf(BackgroundJobHeldError);
    const result=await refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:model});
    expect(distills).toBe(2);expect(sawEdit).toBe(true);expect(result.conflicts).toBe(1);
    expect((await t.sql`SELECT statement FROM principles WHERE profile_id=${profileId} AND rank=79`)[0].statement).toBe('My edited human wording.');
  });
  it('does not spend model calls on a superseded queued material key',async()=>{
    const profileId=await person();await material(profileId,[profileId]);
    const result=await refreshPrinciplesForProfile({profileId},{db:t.db as never,expectedMaterialKey:'obsolete',modelProvider:{distillPrinciples:async()=>{throw new Error('Must not dispatch');}} as unknown as ModelProvider});
    expect(result.status).toBe('superseded');
  });
  it('allows one explicit/scheduled pass after a policy change, while GET remains read-only and new requests deduplicate',async()=>{
    const profileId=await person();await material(profileId,[profileId]);
    const current=await loadPrincipleMaterial(t.db as never,profileId);
    const oldKey=createHash('sha256').update(JSON.stringify({policy:'principles-v3',groupId:null,locale:current.preferredLocale,
      signals:current.activeSignals.map(row=>({id:row.id,statement:row.statement,evidence:current.evidence.get(row.id)?.evidenceAt.map(at=>at.toISOString()).sort(),supportKey:current.evidence.get(row.id)?.supportKey,versions:current.evidence.get(row.id)?.tomVersionIds.slice().sort()})).sort((a,b)=>a.id.localeCompare(b.id))})).digest('hex');
    expect(principleMaterialKey(current)).not.toBe(oldKey);
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key) VALUES(${profileId},'refresh_principles',${JSON.stringify({profileId})}::jsonb,'succeeded',${`refresh_principles:${profileId}:${oldKey}`})`;
    await loadPrincipleStatus(t.db as never,profileId);
    expect(await t.sql`SELECT id FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`).toHaveLength(1);
    await requestPrincipleRefresh(t.db as never,profileId);await requestPrincipleRefresh(t.db as never,profileId);
    const jobs=await t.sql`SELECT status FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`;
    expect(jobs).toHaveLength(2);expect(jobs.filter(row=>row.status==='pending')).toHaveLength(1);
  });
  it.each([3, 2])('recounts %i current witnesses after an inconclusive review without requeuing the reading', async remaining => {
    const profileId = await person();
    const [signalId] = await material(profileId, [profileId]);
    const [source] = await t.sql`SELECT inspiration_id AS id FROM signal_evidence WHERE signal_id=${signalId!} LIMIT 1`;
    if (remaining === 3) {
      const [extra] = await t.sql`INSERT INTO inspirations(profile_id,text)
        VALUES(${profileId},'Another independent example.') RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
        VALUES(${profileId},${profileId},${signalId!},${extra.id})`;
    }
    const db = t.db as never;
    expect((await refreshPrinciplesForProfile({ profileId }, { db, modelProvider: provider })).minted).toBe(1);
    /* Still asked of the person ("Is this you?"): support is recounted the
       same way for a question as for a principle, so this reads both. */
    const [stored] = await loadPrincipleViews(db, profileId, { proposed: true });
    await t.sql`UPDATE inspirations SET text='An edit with no clear verdict.' WHERE id=${source.id}`;
    const report = await reviewSignalSupport(db, {
      ownerProfileId: profileId, inspirationId: source.id, maxCalls: 1,
      provider: { assessSignalSupport: async ({ claims }) => ({
        assessments: claims.map(claim => ({ signalId: claim.signalId, verdict: 'unresolved', sourceIds: [] })),
      }) },
    });
    expect(await applySignalSupportReview(db, report)).toMatchObject({ withdrawn: [], restored: [], jobId: null });
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key)
      VALUES(${profileId},'review_signal_support',${JSON.stringify({ inspirationId: source.id })}::jsonb,
        'succeeded',${`review_signal_support:${source.id}`})`;

    const views = await loadPrincipleViews(db, profileId, { proposed: true });
    if (remaining === 3) expect(views).toMatchObject([{ id: stored!.id, supportChanged: false }]);
    else expect(views).toEqual([]);
    expect(JSON.stringify(views)).not.toContain('An edit with no clear verdict.');
    expect((await loadPrincipleMaterial(db, profileId)).eligibility.eligible).toBe(remaining === 3);

    await requestPrincipleRefresh(db, profileId);
    await requestPrincipleRefresh(db, profileId);
    const jobs = await t.sql`SELECT type,status,request_version::int AS version FROM background_jobs
      WHERE profile_id=${profileId} ORDER BY type`;
    expect(jobs.filter(job => job.type === 'review_signal_support')).toEqual([
      { type: 'review_signal_support', status: 'succeeded', version: 1 },
    ]);
    expect(jobs.filter(job => job.type === 'refresh_top_of_mind')).toEqual([]);
    expect(jobs.filter(job => job.type === 'refresh_principles')).toHaveLength(remaining === 3 ? 1 : 0);
    expect(await t.sql`SELECT id FROM signal_evidence WHERE inspiration_id=${source.id}`).toHaveLength(1);
    if (remaining === 3) {
      await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${source.id}`;
      expect(await loadPrincipleViews(db, profileId)).toEqual([]);
    }
  });
  it('changes work identity after a source edit is revalidated without changing its capture date',async()=>{
    const profileId=await person();
    await material(profileId,[profileId]);
    const before=principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId));
    const [source]=await t.sql`SELECT id,created_at FROM inspirations WHERE profile_id=${profileId} ORDER BY id LIMIT 1`;
    await t.sql`UPDATE inspirations SET text='The edited wording now qualifies the same pattern.' WHERE id=${source.id}`;
    // Simulate the committed support-review result, not an external model call.
    await t.sql`UPDATE signal_evidence e SET material_revision=r.personal_revision
      FROM inspiration_revisions r WHERE e.inspiration_id=r.inspiration_id AND e.owner_profile_id=r.profile_id
      AND e.profile_id=${profileId} AND e.inspiration_id=${source.id}`;
    const after=await loadPrincipleMaterial(t.db as never,profileId);
    expect(after.eligibility.eligible).toBe(true);
    expect(principleMaterialKey(after)).not.toBe(before);
    const afterEdit=principleMaterialKey(after);
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer)
      VALUES(${profileId},${source.id},'What matters here?','I want to leave space for exceptions.')`;
    await t.sql`UPDATE signal_evidence e SET material_revision=r.personal_revision
      FROM inspiration_revisions r WHERE e.inspiration_id=r.inspiration_id AND e.owner_profile_id=r.profile_id
      AND e.profile_id=${profileId} AND e.inspiration_id=${source.id}`;
    expect(principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId))).not.toBe(afterEdit);
    const [unchangedDate]=await t.sql`SELECT created_at FROM inspirations WHERE id=${source.id}`;
    expect(unchangedDate.created_at).toEqual(source.created_at);
  });
  it('fingerprints an edited review answer but not a repeated support check',async()=>{
    const profileId=await person();
    const signalIds=await material(profileId,[profileId]);
    const [source]=await t.sql`SELECT inspiration_id FROM signal_evidence WHERE signal_id=${signalIds[0]!} ORDER BY inspiration_id LIMIT 1`;
    const session=(await createReviewSession(t.db as never,profileId,{id:randomUUID(),inspirationIds:[source.inspiration_id]}))!;
    const answerId=randomUUID();
    await t.sql`INSERT INTO review_answers(id,profile_id,session_id,question_job_id,input_hash,context_hash,question,answer,source_count)
      VALUES(${answerId},${profileId},${session.id},${randomUUID()},'fixture','fixture','What stays with you?','I favor small steps.',1)`;
    await t.sql`INSERT INTO review_answer_sources(profile_id,session_id,answer_id,inspiration_id,source_revision,referenced)
      VALUES(${profileId},${session.id},${answerId},${source.inspiration_id},1,true)`;
    const record=async()=>{
      const current=await loadReviewAnswerMaterial(t.db as never,profileId,answerId);
      expect(current).not.toBeNull();
      await t.db.transaction(tx=>writeReviewEvidence(tx as never,current!,signalIds[0]!));
    };
    await record();
    const before=principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId));
    await t.sql`UPDATE review_answers SET answer='I favor small steps except when a deadline is fixed.' WHERE id=${answerId}`;
    await record();
    const after=principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId));
    expect(after).not.toBe(before);
    await record();
    expect(principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId))).toBe(after);
  });
  it('does not buy another principle pass for an unchanged reading audit version',async()=>{
    const profileId=await person();
    const signalIds=await material(profileId,[profileId]);
    const before=principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId));
    await requestPrincipleRefresh(t.db as never,profileId);
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE profile_id=${profileId} AND type='refresh_principles'`;
    await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${profileId}`;
    const [next]=await t.sql`INSERT INTO top_of_minds(profile_id,version,reason) VALUES(${profileId},2,'no_change') RETURNING id`;
    const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES(${next.id},'pattern','A present focus') RETURNING id`;
    for(const id of signalIds)await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES(${entry.id},${id})`;
    const after=await loadPrincipleMaterial(t.db as never,profileId);
    expect(after.eligibility.eligible).toBe(true);
    expect(after.eligibility.tomAppearances).toBe(1);
    expect.soft(principleMaterialKey(after)).toBe(before);
    await requestPrincipleRefresh(t.db as never,profileId);
    expect.soft(await t.sql`SELECT id FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`).toHaveLength(1);
    expect(await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${profileId}`).toHaveLength(2);
    await t.sql`UPDATE profiles SET preferred_locale='ko-KR' WHERE id=${profileId}`;
    expect(principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId))).not.toBe(before);
    await t.sql`UPDATE profiles SET preferred_locale='en-US' WHERE id=${profileId}`;
    await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${profileId}`;
    const [changed]=await t.sql`INSERT INTO top_of_minds(profile_id,version,reason) VALUES(${profileId},3,'human_edit') RETURNING id`;
    const [humanEntry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES(${changed.id},'pattern','My own wording for this focus') RETURNING id`;
    for(const id of signalIds)await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id) VALUES(${humanEntry.id},${id})`;
    expect(principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId))).not.toBe(before);
    await requestPrincipleRefresh(t.db as never,profileId);
    expect(await t.sql`SELECT id FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`).toHaveLength(2);
  });
  it('uses current citations on an unchanged reading instead of dropping refreshed support',async()=>{
    const profileId=await person();
    await material(profileId,[profileId]);
    const before=principleMaterialKey(await loadPrincipleMaterial(t.db as never,profileId));
    await t.sql`UPDATE signals SET statement=statement || ' revised' WHERE profile_id=${profileId}`;
    await t.sql`UPDATE signal_evidence e SET statement_revision=s.statement_revision FROM signals s WHERE e.signal_id=s.id AND s.profile_id=${profileId}`;
    await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${profileId}`;
    const [next]=await t.sql`INSERT INTO top_of_minds(profile_id,version,reason) VALUES(${profileId},2,'no_change') RETURNING id`;
    const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES(${next.id},'pattern','A present focus') RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision)
      SELECT ${entry.id},id,statement_revision FROM signals WHERE profile_id=${profileId}`;
    const current=await loadPrincipleMaterial(t.db as never,profileId);
    expect(current.eligibility.eligible).toBe(true);
    expect(current.eligibility.tomAppearances).toBe(1);
    expect(principleMaterialKey(current)).not.toBe(before);
  });
  it.each(["held", "contested"] as const)("keeps edited %s wording after support is lost", async (state) => {
    const profileId = await person();
    const signalIds = await material(profileId, [profileId]);
    const [p] = await t.sql`INSERT INTO principles(profile_id, statement, state, origin, rank, locked_at, held_since)
      VALUES (${profileId}, 'These are the words I chose.', ${state}, 'minted', 1, now(), now()) RETURNING id`;
    for (const id of signalIds) await t.sql`INSERT INTO principle_signals(profile_id,principle_id,signal_id)
      VALUES (${profileId},${p.id},${id})`;
    await t.sql`UPDATE signals SET status='retired' WHERE id=${signalIds[0]!}`;
    await reconcilePrinciplesAfterSignalLoss(t.db as never, { profileId, signalIds: [signalIds[0]!] });
    const rows = await t.sql`SELECT * FROM principles WHERE id=${p.id}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.statement).toBe('These are the words I chose.');
    expect(rows[0]!.locked_at).not.toBeNull();
    expect(rows[0]!.unsupported_at).not.toBeNull();
    expect(rows[0]!.state).toBe(state === 'contested' ? 'contested' : 'aspirational');
    const views = await loadPrincipleViews(t.db as never, profileId);
    expect(views[0]!.unsupported).toBe(true);
    expect(renderPrinciplesMarkdown({ name: 'Test', type: 'human' }, views, new Date()))
      .toContain('Supporting evidence has been withdrawn.');
    if (state === 'held') {
      const verdict = await createFeedbackForProfile(t.db as never, {
        profileId, targetType: 'principle', targetId: p.id, value: 'not_true',
      });
      await undoPrincipleDispute(t.db as never, profileId, p.id, verdict!.id);
      const [afterUndo] = await t.sql`SELECT state FROM principles WHERE id=${p.id}`;
      expect(afterUndo.state).toBe('aspirational');
    }
    await t.sql`UPDATE signals SET status='active' WHERE id=${signalIds[0]!}`;
    expect(await promoteIfDemonstrated(t.db as never, profileId, p.id, new Date())).toBe(true);
    const [restored] = await t.sql`SELECT * FROM principles WHERE id=${p.id}`;
    expect(restored.unsupported_at).toBeNull();
    expect(restored.statement).toBe('These are the words I chose.');
    expect(restored.state).toBe(state);
  });
  it("creates a personal principle from recent evidence and keeps locked words on a later match", async () => {
    await material(owner, [owner]);
    expect((await loadPrincipleMaterial(t.db as never, owner)).eligibility.eligible).toBe(true);
    const result = await refreshPrinciplesForProfile({ profileId: owner }, { db: t.db as never, modelProvider: provider });
    expect(result.minted).toBe(1);
    await t.sql`UPDATE principles SET statement='My own words', locked_at=now() WHERE profile_id=${owner}`;
    await refreshPrinciplesForProfile({ profileId: owner }, { db: t.db as never, modelProvider: provider });
    const [row] = await t.sql`SELECT statement FROM principles WHERE profile_id=${owner}`;
    expect(row.statement).toBe("My own words");
  });

  it('does not count duplicate wording under different IDs as distinct patterns',async()=>{
    const profileId=await person(),ids=await material(profileId,[profileId]);
    await t.sql`UPDATE signals SET statement='The same repeated wording.' WHERE id IN ${t.sql(ids)}`;
    await t.sql`UPDATE signal_evidence e SET statement_revision=s.statement_revision FROM signals s WHERE s.id=e.signal_id AND s.profile_id=${profileId}`;
    await t.sql`UPDATE top_of_mind_entry_signals c SET statement_revision=s.statement_revision FROM signals s WHERE s.id=c.signal_id AND s.profile_id=${profileId}`;
    const result=await refreshPrinciplesForProfile({profileId},{db:t.db as never,modelProvider:{...provider,
      distillPrinciples:async()=>{throw new Error('Duplicate patterns must stop before paid work');}}});
    expect(result).toMatchObject({status:'below_bar',minted:0,dropped:0});
    expect(await t.sql`SELECT id FROM principles WHERE profile_id=${profileId}`).toHaveLength(0);
  });

  /* ── "USES ROOM HISTORY, SERVES ONLY ROOM SIGNAL STATEMENTS AND
     WITHDRAWS UNSUPPORTED ROOM PRINCIPLES", DELETED ─────────────────────
     Founder: "방 없애". This was the only test in the repo that drove
     `GET /groups/:id/principles` end to end, and it was three gates in one:
     a room's principles are eligible on the ROOM's top-of-mind history, the
     response carries statements but never the members' raw captures
     ("PRIVATE RAW TEXT MUST NEVER LEAVE"), and one member turning their
     memories private withdraws the room's principles on the next read.

     THE PRIVACY HALF IS NOT LOST, and that is the part worth arguing. It
     only ever mattered because a room let OTHER PEOPLE read a surface built
     from your captures. With the room gone the reader and the owner are the
     same person, and a personal principle serving its owner's own statements
     is covered elsewhere in this suite.

     CORRECTION (2026-10-15), in two steps, because the first was also wrong.
     The note originally claimed coverage by a test called "serves no
     principle whose material a reader may not see". NO SUCH TEST EXISTED —
     the name was a promise, not a reference, and the fixture's "PRIVATE RAW
     TEXT MUST NEVER LEAVE" string had nothing reading it back. So I wrote
     one. IT FAILED, and it deserved to: a personal principle view
     DELIBERATELY carries the owner's own captures as
     `citedSignals[].examples[].text`, scoped by `i.profile_id = profileId`
     in `loadPrincipleViews`. The owner reading their own words is the
     feature, not a leak.

     SO THE PRIVACY HALF HAS NO PERSONAL ANALOGUE, and claiming otherwise was
     the error in both directions. The deleted assertion was about OTHER
     PEOPLE reading a surface built from your captures — a property that
     needs two members to even be stated. There are no longer two members, so
     it goes with the cross-member case rather than being reworded into a
     personal one that would have to assert the opposite of the design.

     WHAT STILL GUARDS IT if rooms ever return: the scoping predicate itself,
     `i.profile_id = profileId`. That is the line to write a test against on
     the day a second reader exists. The fixture keeps the shouty string so
     the next person has the trap ready to arm.

     The trailing block that renewed `other`'s support through the real
     `reviewSignalSupport` / `applySignalSupportReview` writers went with it:
     its whole purpose was to leave eligible ROOM material for the case
     after it, and that case is gone too. */

  it("undoes only the owner's selected dispute, without changing locked words or model conflicts", async () => {
    const [principle] = await t.sql`SELECT id FROM principles WHERE profile_id=${owner} LIMIT 1`;
    const verdict = await createFeedbackForProfile(t.db as never, {
      profileId: owner, targetType: "principle", targetId: principle.id, value: "not_true",
    });
    expect(verdict).not.toBeNull();
    expect((await loadPrincipleViews(t.db as never, owner))[0]!.disputeId).toBe(verdict!.id);
    expect(await undoPrincipleDispute(t.db as never, other, principle.id, verdict!.id)).toBe(false);
    expect(await undoPrincipleDispute(t.db as never, owner, principle.id, verdict!.id)).toBe(true);
    let [restored] = await t.sql`SELECT statement,state,locked_at FROM principles WHERE id=${principle.id}`;
    expect(restored.state).toBe("held");
    expect(restored.statement).toBe("My own words");
    expect(restored.locked_at).not.toBeNull();
    const [conflict] = await t.sql`INSERT INTO principles(profile_id,statement,rank)
      VALUES (${owner},'A different principle',2) RETURNING id`;
    await t.sql`UPDATE principles SET state='contested',conflicts_with_id=${conflict.id} WHERE id=${principle.id}`;
    const second = await createFeedbackForProfile(t.db as never, {
      profileId: owner, targetType: "principle", targetId: principle.id, value: "not_true",
    });
    await undoPrincipleDispute(t.db as never, owner, principle.id, second!.id);
    [restored] = await t.sql`SELECT state FROM principles WHERE id=${principle.id}`;
    expect(restored.state).toBe("contested");
    expect((await loadPrincipleViews(t.db as never, owner)).find((row) => row.id === principle.id)!.disputeId).toBeNull();
  });

  /* ── "DEDUPLICATES COMPLETED REQUESTS AND CHARGES ROOM GENERATION TO A
     MEMBER ACCOUNT", DELETED ────────────────────────────────────────────
     Founder: "방 없애". Two things were pinned here and they part ways.

     The BILLING half — a room's mind has no account, so its principle job is
     charged to a current member, "expect([owner, other]).toContain(...)" —
     describes `enqueueRefreshPrinciples`'s room branch, which is being
     removed. There is nothing left to charge to somebody else.

     The DEDUPLICATION half — a completed `refresh_principles` key stays
     completed, a failed one reports failed, and an explicit retry moves it
     to processing — is NOT room-specific and is NOT being dropped: it is
     held for a personal profile by "resumes through the real queue without
     resetting paid-step receipts" at the top of this file and by
     `queue-recovery` / `job-request-version`. Rewriting this one with a
     person substituted for the mind would have duplicated that, while
     quietly losing the only thing it uniquely said. */
  /* A READING THAT FAILED IS A STATE THE PAGES CAN SHOW. Out of credit (402)
     fails the reading job after its retries; before `readingPaused` the
     status endpoint had no way to say so and the person saw nothing at all.
     It is the READING job's own latest row: principles failing for their
     own reasons must not raise it, and principles succeeding must not hide
     a reading that failed. */
  const failedReading = (profileId: string, minutesAgo: number) => t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,created_at,updated_at)
    VALUES(${profileId},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed','Error: OpenRouter synthesis failed: HTTP 402 Payment Required',
      now()-make_interval(mins => ${minutesAgo}),now()-make_interval(mins => ${minutesAgo}))`;
  const principlesJob = (profileId: string, status: string) => t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,updated_at)
    VALUES(${profileId},'refresh_principles',${JSON.stringify({ profileId })}::jsonb,${status}::background_job_status,now())`;

  it('reports a failed reading as paused, and a retry restarts it and clears it', async () => {
    const profileId = await person();
    expect((await loadPrincipleStatus(t.db as never, profileId)).readingPaused).toBe(false);
    await failedReading(profileId, 10);
    expect((await loadPrincipleStatus(t.db as never, profileId)).readingPaused).toBe(true);
    const after = await requestPrincipleRefresh(t.db as never, profileId, true);
    expect(after.readingPaused).toBe(false);
    const jobs = await t.sql`SELECT status FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_top_of_mind' ORDER BY updated_at`;
    expect(jobs.map((row) => row.status)).toEqual(['failed', 'pending']);
    /* a plain refresh (no retry) never buys a reading on its own */
    const quiet = await person();
    await failedReading(quiet, 10);
    await requestPrincipleRefresh(t.db as never, quiet);
    expect(await t.sql`SELECT id FROM background_jobs WHERE profile_id=${quiet} AND type='refresh_top_of_mind'`).toHaveLength(1);
  });

  /* "Paused" is a claim about the provider: only a fresh refusal (402) on
     the latest reading job raises it. */
  it('calls a reading paused only for a provider refusal under a day old on the latest reading job', async () => {
    const other = await person();
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at)
      VALUES(${other},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed','Error: synthesis returned no entries',now())`;
    expect((await loadPrincipleStatus(t.db as never, other)).readingPaused, 'an ordinary failure said the provider paused').toBe(false);
    /* a bare 402 that is not the provider's status marker is not a refusal */
    for (const lastError of ['Error: Unexpected token at position 402', 'Error: synthesis timed out after 402ms', 'Error: job 402 failed']) {
      const near = await person();
      await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at)
        VALUES(${near},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed',${lastError},now())`;
      expect((await loadPrincipleStatus(t.db as never, near)).readingPaused, `"${lastError}" read as a provider refusal`).toBe(false);
    }
    const coded = await person();
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at)
      VALUES(${coded},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed','Error: Gemini synthesis failed: HTTP 429 Too Many Requests providerCode=insufficient_quota',now())`;
    expect((await loadPrincipleStatus(t.db as never, coded)).readingPaused, 'the provider credit code was not read as a refusal').toBe(true);
    const stale = await person();
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at)
      VALUES(${stale},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed','Error: OpenRouter synthesis failed: HTTP 402 Payment Required',now()-interval '25 hours')`;
    expect((await loadPrincipleStatus(t.db as never, stale)).readingPaused, 'a refusal from yesterday is history, not a pause').toBe(false);
    const fresh = await person();
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,last_error,updated_at)
      VALUES(${fresh},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'failed','Error: OpenRouter synthesis failed: HTTP 402 Payment Required',now()-interval '1 hour')`;
    expect((await loadPrincipleStatus(t.db as never, fresh)).readingPaused).toBe(true);
    await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,updated_at)
      VALUES(${fresh},'refresh_top_of_mind',${JSON.stringify({ reason: 'manual' })}::jsonb,'succeeded',now())`;
    expect((await loadPrincipleStatus(t.db as never, fresh)).readingPaused, 'a newer success left the pause up').toBe(false);
  });

  it('answers for the reading alone: principles neither raise nor hide it', async () => {
    const raised = await person();
    await principlesJob(raised, 'failed');
    expect((await loadPrincipleStatus(t.db as never, raised)).readingPaused, 'a principles failure said the reading paused').toBe(false);
    const masked = await person();
    await failedReading(masked, 10);
    await principlesJob(masked, 'succeeded');
    expect((await loadPrincipleStatus(t.db as never, masked)).readingPaused, 'a later principles success hid a failed reading').toBe(true);
  });

  /* NO SERVER COOLDOWN: a retry right after a retry's failure goes through
     (the client's disabled button is the guard). Access is dev's: an agent
     session's Try again (retry=1) keeps working. */
  it('takes a retry straight after a failed retry, from a person or an agent session', async () => {
    const profileId = await person();
    const [owner] = await t.sql`SELECT account_id FROM profiles WHERE id=${profileId}`;
    const app = (type: 'human' | 'agent') => {
      const routes = new Hono<AuthEnv>();
      routes.route('/principles', createPrincipleRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
        c.set('session', { sessionId: randomUUID(), account: { id: owner.account_id, email: 'owner@example.test' },
          profile: { id: profileId, accountId: owner.account_id, type, name: 'Owner', preferredLocale: 'en-US' } } as never);
        await next();
      } }));
      return routes;
    };
    await failedReading(profileId, 1);
    expect((await app('agent').request('/principles/refresh?retry=1', { method: 'POST' })).status, "an agent session's Try again was refused").toBe(202);
    await t.sql`UPDATE background_jobs SET status='failed' WHERE profile_id=${profileId} AND type='refresh_top_of_mind'`;
    expect((await app('human').request('/principles/refresh?retry=1', { method: 'POST' })).status).toBe(202);
    await t.sql`UPDATE background_jobs SET status='failed' WHERE profile_id=${profileId} AND type='refresh_top_of_mind'`;
    const again = await app('human').request('/principles/refresh?retry=1', { method: 'POST' });
    expect(again.status, 'a second press was throttled server-side').toBe(202);
    expect(await t.sql`SELECT id FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_top_of_mind'`).toHaveLength(4);
  });

  it('restarts failed principles together with a failed reading on one retry', async () => {
    const profileId = await person();
    await material(profileId, [profileId]);
    await requestPrincipleRefresh(t.db as never, profileId);
    await t.sql`UPDATE background_jobs SET status='failed' WHERE profile_id=${profileId} AND type='refresh_principles'`;
    await failedReading(profileId, 1);
    const status = await requestPrincipleRefresh(t.db as never, profileId, true);
    expect(status.phase).not.toBe('failed');
    expect((await t.sql`SELECT status FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`)[0]!.status).toBe('pending');
    expect(status.readingPaused).toBe(false);
  });

  /* NO STALL RESET. A retry restarts only a FAILED principles job; a pending
     (or held) or running one, however old, is the worker's — the stale-lock
     reclaim recovers a dead claim, and a retry must not fence a live one. */
  it('never resets a pending or running principles job on retry, however long it has waited', async () => {
    const profileId = await person();
    await material(profileId, [profileId]);
    await requestPrincipleRefresh(t.db as never, profileId);
    const jobs = () => t.sql`SELECT status, locked_at, request_version::text AS v FROM background_jobs WHERE profile_id=${profileId} AND type='refresh_principles'`;
    for (const status of ['running', 'pending']) {
      await t.sql`UPDATE background_jobs SET status=${status}::background_job_status, locked_at=CASE WHEN ${status}='running' THEN now()-interval '10 minutes' END,
        attempts=1, updated_at=now()-interval '10 minutes' WHERE profile_id=${profileId} AND type='refresh_principles'`;
      const [before] = await jobs();
      await requestPrincipleRefresh(t.db as never, profileId, true);
      const [after] = await jobs();
      expect(after!.v, `a ${status} job was reset by a retry`).toBe(before!.v);
      expect(after!.status).toBe(status);
    }
  });
});

/* IN THE PERSON'S OWN NOUNS (insight goal, phase 5, 2026-11-28). Distillation
   reads the saves behind its signals, a principle must name something from
   them, and a refusal buys exactly one repair call. */
describe("principles in the person's own nouns", () => {
  type Distill = ModelProvider['distillPrinciples'];
  /* 'ordinary': the profile already used its first Principle, so the
     ordinary bar is the only one; 'first' also shows the first excerpts. */
  const run = async (distill: Distill, mode: 'ordinary' | 'first' = 'ordinary') => {
    const profileId = await person();
    if (mode === 'ordinary') await t.sql`INSERT INTO profile_principle_history(profile_id) VALUES (${profileId})`;
    const ids = await material(profileId, [profileId]);
    const distillPrinciples = vi.fn(distill);
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      const result = await refreshPrinciplesForProfile({ profileId }, { db: t.db as never,
        modelProvider: { ...provider, distillPrinciples } as unknown as ModelProvider });
      const logged = info.mock.calls.find(call => call[0] === '[principles] distillation assessment')?.[1] as string | undefined;
      return { profileId, ids, result, distillPrinciples, logged: logged ?? '' };
    } finally { info.mockRestore(); }
  };
  const rule = (statement: string) => async (input: Parameters<Distill>[0]) =>
    ({ candidates: [{ statement, type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id) }] });

  it('shows distillation the saves behind each signal, rendered as the reader renders them', async () => {
    const { ids, distillPrinciples, result } = await run(rule('Prefer small experiments before a queued directive.'));
    const input = distillPrinciples.mock.calls[0]![0];
    // The earliest and latest direct save of each of the three signals.
    expect(input.saves).toHaveLength(6);
    expect(input.saves!.every(save => save.material.startsWith('saved ') && save.material.includes('their words: PRIVATE RAW TEXT MUST NEVER LEAVE'))).toBe(true);
    expect(new Set(input.saves!.flatMap(save => save.signalIds))).toEqual(new Set(ids));
    expect(input.repair).toBeUndefined();
    expect(result.minted).toBe(1);
    expect(distillPrinciples).toHaveBeenCalledTimes(1);
    // A first review already reads some saves as excerpts: those are not shown twice.
    const first = (await run(rule('Prefer small experiments before a queued directive.'), 'first')).distillPrinciples.mock.calls[0]![0];
    expect(first.firstSaveExcerpts!.length).toBeGreaterThan(0);
    expect(first.saves!.length).toBeGreaterThan(0);
    for (const excerpt of first.firstSaveExcerpts!) expect(first.saves!.some(save => save.material.includes(excerpt.text))).toBe(false);
  });

  it('sends a rule that would fit anyone back once with its reasons, and mints the repair in their nouns', async () => {
    const { profileId, distillPrinciples, result, logged } = await run(async input => input.repair
      ? rule('Prefer small experiments before a queued directive.')(input)
      : rule('Stay true to yourself and make space for reflection.')(input));
    expect(distillPrinciples).toHaveBeenCalledTimes(2);
    const repair = distillPrinciples.mock.calls[1]![0].repair!;
    // The candidate by number and its own offending words; never its statement or a save.
    expect(repair).toEqual([expect.stringMatching(/^Candidate 1: It is advice that fits anyone\..*Change exactly: "Stay true to yourself"\.$/)]);
    expect(repair.join('\n')).not.toContain('reflection');
    // The refused candidate was rewritten, not dropped: nothing dropped.
    expect(result).toMatchObject({ minted: 1, dropped: 0 });
    // The repair's receipt is keyed by its notes and the gate version, never reused for another refusal.
    const steps = (await t.sql`SELECT step_key FROM principle_generation_steps WHERE profile_id=${profileId} AND kind='model'`).map(row => row.step_key as string);
    expect(steps.filter(key => key.startsWith('distill:repair:'))).toEqual([expect.stringMatching(/^distill:repair:[0-9a-f]{32}$/)]);
    // Why it surfaced: counts and ids only, never wording.
    const row = JSON.parse(logged);
    expect(row).toMatchObject({ proposed: 1, voiceRefused: { stock_phrase: 1 }, repaired: true, repairRefused: {}, saves: 6,
      refusedFirstPass: 1, refusedAfterRepair: 0 });
    expect(row.standing[0].saveIds).toHaveLength(6);
    for (const words of ['Stay true', 'reflection', 'small experiments', 'PRIVATE RAW TEXT', 'Pattern 0']) expect(logged).not.toContain(words);
  });

  it('drops what the repair still gets wrong, and never asks a third time', async () => {
    const { distillPrinciples, result, logged } = await run(rule('Make space for reflection before you decide.'));
    expect(distillPrinciples).toHaveBeenCalledTimes(2);
    // Rewritten once and refused again: one dropped candidate.
    expect(result).toMatchObject({ status: 'no_candidates', minted: 0, dropped: 1 });
    expect(JSON.parse(logged)).toMatchObject({ voiceRefused: { names_nothing: 1 }, repaired: true, repairRefused: { names_nothing: 1 }, standing: [],
      refusedFirstPass: 1, refusedAfterRepair: 1 });
  });

  it('counts a refusal the repair returned nothing for as dropped', async () => {
    const { distillPrinciples, result } = await run(async input => input.repair
      ? { candidates: [] } : rule('Stay true to yourself and make space for reflection.')(input));
    expect(distillPrinciples).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ status: 'no_candidates', minted: 0, dropped: 1 });
  });

  it('spends no repair when one candidate already passes', async () => {
    const { distillPrinciples, result } = await run(async input => ({ candidates: [
      { statement: 'Live in the moment.', type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id) },
      { statement: 'Prefer small experiments before a queued directive.', type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id) },
    ] }));
    expect(distillPrinciples).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ minted: 1, dropped: 1 });
  });

  /* A GROUNDED TRADE-OFF (audit 2026-12-06, P0-5): the option a rule is
     chosen over must come from the saves or signals behind it. An invented
     one is sent back once, by number and controlled instruction only. */
  it('sends an invented alternative back once, and keeps a grounded "X over Y" with its option for the grounding judge', async () => {
    const grounded = vi.fn(acceptPrincipleGroundingForFixture);
    const profileId = await person();
    await t.sql`INSERT INTO profile_principle_history(profile_id) VALUES (${profileId})`;
    await material(profileId, [profileId]);
    const distillPrinciples = vi.fn<Distill>(async input => ({ candidates: [input.repair
      ? { statement: 'Prefer small experiments over a queued directive.', type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id), over: 'a queued directive' }
      : { statement: 'Prefer small experiments over a parade of fireworks.', type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id), over: 'a parade of fireworks' }] }));
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let logged = '';
    try {
      const result = await refreshPrinciplesForProfile({ profileId }, { db: t.db as never,
        modelProvider: { ...provider, distillPrinciples, assessPrincipleGrounding: grounded } as unknown as ModelProvider });
      logged = info.mock.calls.find(call => call[0] === '[principles] distillation assessment')?.[1] as string;
      expect(result).toMatchObject({ minted: 1, dropped: 0 });
    } finally { info.mockRestore(); }
    expect(distillPrinciples).toHaveBeenCalledTimes(2);
    const repair = distillPrinciples.mock.calls[1]![0].repair!;
    expect(repair).toEqual([expect.stringMatching(/^Candidate 1: Its passed-over option or exception is not in their saves\..*one-sided\.$/)]);
    expect(repair.join('\n')).not.toContain('fireworks');
    /* `sharp`: how many standing candidates kept a grounded trade-off. A count, never a word. */
    expect(JSON.parse(logged)).toMatchObject({ voiceRefused: { ungrounded_alternative: 1 }, repaired: true, refusedAfterRepair: 0, sharp: 1 });
    expect(grounded.mock.calls[0]![0].candidates[0]).toMatchObject({ over: 'a queued directive' });
    const [minted] = await t.sql`SELECT statement, chosen_over, unless_when FROM principles WHERE profile_id=${profileId}`;
    expect(minted!.statement).toBe('Prefer small experiments over a queued directive.');
    /* The grounded option is kept; the invented one was never written. */
    expect(minted).toMatchObject({ chosen_over: 'a queued directive', unless_when: null });
    expect(JSON.stringify(await t.sql`SELECT * FROM principles WHERE profile_id=${profileId}`)).not.toContain('fireworks');
  });

  /* THE TRADE-OFF IS KEPT, FOR ITS OWNER ONLY (goal principles-find-people,
     phase 2). Stored at the mint from what passed the gates; a one-sided
     rule stores nothing; the person's own app reads it; a key, an agent
     session and the context pack never do; their own rewrite clears it. */
  it('keeps a grounded trade-off for the owner alone, and drops it when they rewrite the sentence', async () => {
    const sided = await run(rule('Prefer small experiments before a queued directive.'));
    expect((await t.sql`SELECT chosen_over, unless_when FROM principles WHERE profile_id=${sided.profileId}`)[0])
      .toEqual({ chosen_over: null, unless_when: null });

    const { profileId, result } = await run(async input => ({ candidates: [{ statement: 'Prefer small experiments over a queued directive.',
      type: 'maxim' as const, citedSignalIds: input.signals.map(row => row.id), over: '  a queued directive ', unless: 'the trade-off' }] }));
    expect(result).toMatchObject({ minted: 1 });
    const [row] = await t.sql`SELECT id, chosen_over, unless_when FROM principles WHERE profile_id=${profileId}`;
    expect(row).toMatchObject({ chosen_over: 'a queued directive', unless_when: 'the trade-off' });
    /* An exception never stands without its option, whoever writes the row. */
    await expect(t.sql`UPDATE principles SET chosen_over = NULL WHERE id = ${row!.id}`).rejects.toThrow(/principles_unless_needs_chosen_over/);
    await expect(t.sql`UPDATE principles SET chosen_over = ${'x'.repeat(81)} WHERE id = ${row!.id}`).rejects.toThrow(/principles_chosen_over_length/);

    const [owner] = await t.sql`SELECT account_id FROM profiles WHERE id=${profileId}`;
    /* a real session row: a list read is written to the consultation record */
    const [signedIn] = await t.sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES(${profileId},${randomUUID().replaceAll('-','').padEnd(64,'0')},now()+interval '1 day') RETURNING id`;
    const app = (session: { type: 'human' | 'agent'; keyScoped?: true }) => {
      const routes = new Hono<AuthEnv>();
      routes.route('/principles', createPrincipleRoutes({ getDatabase: () => t.db as never, authMiddleware: async (c, next) => {
        c.set('session', { sessionId: signedIn!.id, account: { id: owner!.account_id, email: 'owner@example.test' }, ...(session.keyScoped ? { keyScoped: true } : {}),
          profile: { id: profileId, accountId: owner!.account_id, type: session.type, name: 'Owner', preferredLocale: 'en-US' } } as never);
        await next();
      } }));
      return routes;
    };
    await t.sql`UPDATE principles SET held_since = now() WHERE id = ${row!.id}`;
    const mine = await (await app({ type: 'human' }).request('/principles')).json() as { principles: Array<Record<string, unknown>> };
    expect(mine.principles[0]).toMatchObject({ chosenOver: 'a queued directive', unlessWhen: 'the trade-off' });
    for (const session of [{ type: 'human' as const, keyScoped: true as const }, { type: 'agent' as const }]) {
      const read = await app(session).request('/principles');
      expect(read.status).toBe(200);
      const body = await read.text();
      expect(body).toContain('Prefer small experiments over a queued directive.');
      expect(body, `${session.type}${session.keyScoped ? ' key' : ''} read the stored trade-off`).not.toMatch(/chosenOver|unlessWhen|the trade-off/);
    }
    const views = await loadPrincipleViews(t.db as never, profileId);
    expect(views[0]).not.toHaveProperty('chosenOver');
    const pack = renderPrinciplesMarkdown({ name: 'Test', type: 'human' }, await loadPrincipleViews(t.db as never, profileId, { tradeoff: true }), new Date());
    expect(pack).toContain('Prefer small experiments over a queued directive.');
    expect(pack).not.toContain('the trade-off');

    const edited = await app({ type: 'human' }).request(`/principles/${row!.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ statement: 'Small experiments, always.' }) });
    expect(edited.status).toBe(200);
    expect((await t.sql`SELECT statement, chosen_over, unless_when FROM principles WHERE id=${row!.id}`)[0])
      .toEqual({ statement: 'Small experiments, always.', chosen_over: null, unless_when: null });

    /* THEIR OWN "OVER", BESIDE THEIR OWN WORDS (phase 4). Typed by the
       owner, stored as typed, marked as theirs; never required, never
       refused for what it says; and as private as the grounded one. */
    const patch = (body: Record<string, unknown>) => app({ type: 'human' }).request(`/principles/${row!.id}`, { method: 'PATCH',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const stored = async () => (await t.sql`SELECT statement, chosen_over, unless_when, chosen_over_by_owner, statement_revision::text AS revision FROM principles WHERE id=${row!.id}`)[0]!;
    const revision = (await stored()).revision;
    /* the sentence is already theirs: adding what it wins over is not a new wording */
    expect((await patch({ statement: 'Small experiments, always.', chosenOver: '  큰 계획 a grand plan ', expectedStatementRevision: revision })).status).toBe(200);
    expect(await stored()).toEqual({ statement: 'Small experiments, always.', chosen_over: '큰 계획 a grand plan', unless_when: null, chosen_over_by_owner: true, revision });
    /* a save that says nothing about it leaves it; the same save twice changes nothing */
    expect((await patch({ statement: 'Small experiments, always.' })).status).toBe(200);
    expect((await patch({ statement: 'Small experiments, always.', chosenOver: '큰 계획 a grand plan' })).status).toBe(200);
    expect(await stored()).toMatchObject({ chosen_over: '큰 계획 a grand plan', chosen_over_by_owner: true, revision });
    /* owner's own read marks it theirs; a key, an agent and the context pack carry none of it */
    const again = await (await app({ type: 'human' }).request('/principles')).json() as { principles: Array<Record<string, unknown>> };
    expect(again.principles[0]).toMatchObject({ chosenOver: '큰 계획 a grand plan', unlessWhen: null, chosenOverByOwner: true });
    for (const session of [{ type: 'human' as const, keyScoped: true as const }, { type: 'agent' as const }]) {
      expect(await (await app(session).request('/principles')).text()).not.toMatch(/chosenOver|ByOwner|grand plan|큰 계획/);
    }
    const ownPack = renderPrinciplesMarkdown({ name: 'Test', type: 'human' }, await loadPrincipleViews(t.db as never, profileId, { tradeoff: true }), new Date());
    expect(ownPack).toContain('Small experiments, always.');
    expect(ownPack).not.toMatch(/grand plan|큰 계획/);
    /* new words with a new option; then new words with none: stored unchanged, never refused */
    expect((await patch({ statement: 'One small test first.', chosenOver: 'a roadmap' })).status).toBe(200);
    expect(await stored()).toMatchObject({ statement: 'One small test first.', chosen_over: 'a roadmap', chosen_over_by_owner: true });
    expect((await patch({ statement: 'One small test, then the next.' })).status).toBe(200);
    expect(await stored()).toMatchObject({ statement: 'One small test, then the next.', chosen_over: null, chosen_over_by_owner: false });
    /* emptied by the owner: gone, and the marker with it */
    await patch({ statement: 'One small test, then the next.', chosenOver: 'x' });
    expect((await patch({ statement: 'One small test, then the next.', chosenOver: '   ' })).status).toBe(200);
    expect(await stored()).toMatchObject({ chosen_over: null, chosen_over_by_owner: false });
    /* the one bound is length, and the marker never stands without an option */
    expect((await patch({ statement: 'One small test, then the next.', chosenOver: 'y'.repeat(81) })).status).toBe(400);
    await expect(t.sql`UPDATE principles SET chosen_over_by_owner = true WHERE id = ${row!.id}`).rejects.toThrow(/principles_owner_over_needs_chosen_over/);
    /* going back to the machine's sentence takes their option with their words */
    await patch({ statement: 'One small test, then the next.', chosenOver: 'a roadmap' });
    expect((await app({ type: 'human' }).request(`/principles/${row!.id}/revert`, { method: 'POST' })).status).toBe(200);
    expect(await stored()).toMatchObject({ statement: 'Prefer small experiments over a queued directive.', chosen_over: null, chosen_over_by_owner: false });
  });
});
