/** User-initiated checks of originals. No model call, timer, or auto-deletion. */
import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { attachments, inspirations, inspirationRevisions, signalEvidence, signalReviewEvidence, signals } from '../db/index.js';
import { answeredHere, goneQuiet } from '../lib/brought-back.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { acquireSignalDerivationLock, reconcileSignalsAfterEvidenceLoss } from '../lib/signal-derivation.js';
import { reconcilePrinciplesAfterSignalLoss } from '../lib/principle-generation.js';
import { liveLeadStandsOn } from '../lib/live-lead.js';
import { enqueueEnrichAttachment, enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { requestSignalDerivation } from '../lib/inspiration-derivation-requests.js';

/**
 * ═══ WHICH ONE IS ASKED ABOUT, AND WHEN AGAIN (2026-12-29) ═══════════════
 *
 * NOT WHAT THEY HAVE ANSWERED ELSEWHERE (2026-12-29): one they said has gone quiet is
 * not raised until something newer touches it, and one that still moves them has been
 * asked about (`lib/brought-back.ts`). They keep their place in the turn.
 *
 * NOT THE SAME ONE EVERY DAY. It was the one due longest, so one they passed
 * over stood there until it was answered. Those due take turns now: the day
 * says where the turn starts, so the next day starts at the next one. Within a
 * day nothing moves. An inspiration that falls due during the day has been due
 * since its morning, and one answered today keeps its place in the turn (and is
 * not offered), so an answer brings up the one behind it and no other.
 *
 * A YES HOLDS FOR A YEAR. "Yes, still" is an answer, and asked again in a month
 * it was as if it had not been given; with hundreds saved, monthly asking has no
 * end either. What someone cares about does change, by seasons of a life and not
 * by months, so it is not "never". Until then nothing is locked: the inspiration's
 * own page takes it out of what WAKA reads whenever they like.
 *
 * `review_after` STILL STORES WHAT IT DID (thirty days on from a yes, seven from
 * a later), and `due` below reads the year from it. So a yes given before this
 * day holds as long as one given after it, with no column and no backfill.
 */
export const INSPIRATION_REVIEW_DAYS = 30;
export const INSPIRATION_REVIEW_LATER_DAYS = 7;
export const INSPIRATION_REVIEW_YES_DAYS = 365;
const DAY = 86_400_000;
const days = (count: number) => sql`${count} * interval '24 hours'`;
/** When it was last answered: null when it never was. */
const answeredAt = sql`(${inspirations.reviewAfter} - CASE WHEN ${inspirations.reviewChoice} = 'later' THEN ${days(INSPIRATION_REVIEW_LATER_DAYS)} ELSE ${days(INSPIRATION_REVIEW_DAYS)} END)`;
const due = sql`coalesce(${answeredAt} + CASE WHEN ${inspirations.reviewChoice} = 'later' THEN ${days(INSPIRATION_REVIEW_LATER_DAYS)} ELSE ${days(INSPIRATION_REVIEW_YES_DAYS)} END,
  ${inspirations.createdAt} + ${days(INSPIRATION_REVIEW_DAYS)})`;
const choiceSchema = z.object({
  requestId: z.string().uuid(),
  sourceRevision: z.string().regex(/^[1-9]\d{0,18}$/),
  reviewVersion: z.number().int().min(0).max(2147483646),
  choice: z.enum(['relevant', 'not_relevant', 'later']),
}).strict();
const selection = {
  id: inspirations.id, text: inspirations.text, kind: inspirations.kind,
  createdAt: inspirations.createdAt, reviewVersion: inspirations.reviewVersion,
  memoryExcludedAt: inspirations.memoryExcludedAt, reviewAfter: inspirations.reviewAfter,
  sourceRevision: sql<string>`${inspirationRevisions.personalRevision}::text`,
  attachmentLabel: sql<string | null>`(SELECT coalesce(a.name,CASE WHEN a.type='link' THEN nullif(btrim(a.title),'') END,a.url,a.type::text) FROM attachments a
    WHERE a.profile_id=${inspirations.profileId} AND a.inspiration_id=${inspirations.id} ORDER BY a.created_at,a.id LIMIT 1)`,
  /* A picture is shown as the picture, never its file name (founder,
     2026-11-27, of a review that read only "IMG_1431.png"). */
  photoId: sql<string | null>`(SELECT a.id::text FROM attachments a
    WHERE a.profile_id=${inspirations.profileId} AND a.inspiration_id=${inspirations.id} AND a.type='image' ORDER BY a.created_at,a.id LIMIT 1)`,
  /* The kind of attachment attachmentLabel names, so the card shows a link's
     title beside a picture and never a file's name. */
  labelType: sql<string | null>`(SELECT a.type::text FROM attachments a
    WHERE a.profile_id=${inspirations.profileId} AND a.inspiration_id=${inspirations.id} ORDER BY a.created_at,a.id LIMIT 1)`,
};
const revisionJoin = and(eq(inspirationRevisions.profileId,inspirations.profileId),eq(inspirationRevisions.inspirationId,inspirations.id));

export function createInspirationRelevanceRoutes(deps: {getDatabase?: typeof getDb; authMiddleware?: typeof requireAuth; now?: () => Date; wake?: typeof wakeCommittedBackgroundJobs} = {}) {
  const routes = new Hono<AuthEnv>(), database = deps.getDatabase ?? getDb, now = deps.now ?? (() => new Date());
  routes.use('*', deps.authMiddleware ?? requireAuth, humanSessionsOnly);
  routes.use('*', async (c,next) => {
    c.header('Cache-Control','private, no-store');
    const profile = c.req.query('profile');
    if (c.get('session').profile.type !== 'human' || profile && profile !== c.get('session').profile.id)
      return c.json({error:'Review belongs to your personal profile.'},403);
    await next();
  });
  routes.get('/',async c => {
    const limit=z.coerce.number().int().min(1).max(5).safeParse(c.req.query('limit') ?? 2);
    if(!limit.success)return c.json({error:'Invalid review limit'},400);
    /* The start of their own day, from their clock; without it, the day in UTC. */
    const today=z.string().datetime().optional().safeParse(c.req.query('today'));
    if(!today.success)return c.json({error:'Invalid day'},400);
    const at=now(),start=today.data ? new Date(today.data) : new Date(Math.floor(at.getTime()/DAY)*DAY),profileId=c.get('session').profile.id;
    const turns=await database().execute<{id:string}>(sql`SELECT turn.id FROM (
        SELECT ${inspirations.id} AS id, ${inspirations.memoryExcludedAt} IS NULL AND NOT coalesce(${answeredAt} >= ${start.toISOString()}::timestamptz,false)
            AND NOT ${goneQuiet(profileId)} AND NOT ${answeredHere(profileId)} AS open,
          row_number() OVER (ORDER BY ${inspirations.createdAt},${inspirations.id})-1 AS place, count(*) OVER () AS many
        FROM ${inspirations} WHERE ${inspirations.profileId}=${profileId}::uuid AND (
          ${inspirations.memoryExcludedAt} IS NULL AND ${due} < ${new Date(start.getTime()+DAY).toISOString()}::timestamptz
          OR ${answeredAt} >= ${start.toISOString()}::timestamptz AND ${inspirations.createdAt} + ${days(INSPIRATION_REVIEW_DAYS)} < ${new Date(start.getTime()+DAY).toISOString()}::timestamptz)
      ) turn WHERE turn.open ORDER BY mod(turn.place-mod(${Math.round(start.getTime()/DAY)}::bigint,turn.many)+turn.many,turn.many) LIMIT ${limit.data}`);
    const order=turns.map(row=>row.id);
    const items=order.length ? (await database().select(selection).from(inspirations).innerJoin(inspirationRevisions,revisionJoin)
      .where(and(eq(inspirations.profileId,profileId),inArray(inspirations.id,order)))).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)) : [];
    return c.json({items});
  });
  routes.get('/:id',async c => {
    const id=z.string().uuid().safeParse(c.req.param('id'));if(!id.success)return c.json({error:'Invalid inspiration'},400);
    const [item]=await database().select(selection).from(inspirations).innerJoin(inspirationRevisions,revisionJoin)
      .where(and(eq(inspirations.profileId,c.get('session').profile.id),eq(inspirations.id,id.data)));
    return item?c.json({item}):c.json({error:'Inspiration not found'},404);
  });
  routes.post('/:id',async c => {
    const id=z.string().uuid().safeParse(c.req.param('id')),body=choiceSchema.safeParse(await c.req.json().catch(()=>null));
    if(!id.success||!body.success)return c.json({error:'Invalid relevance choice'},400);
    const profileId=c.get('session').profile.id,input=body.data,at=now(),db=database();
    const result=await db.transaction(async tx => {
      await acquireSignalDerivationLock(tx,profileId);
      const [source]=await tx.select().from(inspirations).where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,id.data))).for('update');
      if(!source)return 'missing' as const;
      const [revision]=await tx.select().from(inspirationRevisions).where(and(eq(inspirationRevisions.profileId,profileId),eq(inspirationRevisions.inspirationId,id.data))).for('share');
      if(revision?.personalRevision.toString()!==input.sourceRevision)return 'changed' as const;
      if(source.reviewRequestId===input.requestId && source.reviewVersion===input.reviewVersion+1 && source.reviewChoice===input.choice)return {changed:false};
      if(source.reviewVersion!==input.reviewVersion)return 'changed' as const;
      const excluded=input.choice==='not_relevant' ? at : input.choice==='relevant' ? null : source.memoryExcludedAt;
      const changed=Boolean(excluded)!==Boolean(source.memoryExcludedAt);
      await tx.update(inspirations).set({memoryExcludedAt:excluded,reviewAfter:new Date(at.getTime()+DAY*(input.choice==='later'?INSPIRATION_REVIEW_LATER_DAYS:INSPIRATION_REVIEW_DAYS)),
        reviewVersion:source.reviewVersion+1,reviewRequestId:input.requestId,reviewChoice:input.choice})
        .where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,id.data)));
      if(changed && excluded){
        const direct=await tx.delete(signalEvidence).where(and(eq(signalEvidence.ownerProfileId,profileId),eq(signalEvidence.inspirationId,id.data))).returning({id:signalEvidence.signalId});
        // A review witness that used this source cannot silently keep using it.
        const reviewed=await tx.delete(signalReviewEvidence).where(and(eq(signalReviewEvidence.profileId,profileId),sql`EXISTS (SELECT 1 FROM signal_review_evidence_sources rs
          WHERE rs.profile_id=${signalReviewEvidence.profileId} AND rs.signal_id=${signalReviewEvidence.signalId}
            AND rs.answer_id=${signalReviewEvidence.answerId} AND rs.inspiration_id=${id.data}::uuid)`)).returning({id:signalReviewEvidence.signalId});
        const ids=[...new Set([...direct,...reviewed].map(row=>row.id))];
        if(ids.length)await tx.select({id:signals.id}).from(signals).where(and(eq(signals.profileId,profileId),inArray(signals.id,ids))).orderBy(signals.id).for('no key update');
        await reconcileSignalsAfterEvidenceLoss(tx,{profileId,signalIds:ids});
        await reconcilePrinciplesAfterSignalLoss(tx,{profileId,signalIds:ids});
        /* A save the line on the home screen was written from: the person moved
           it, so the line is rewritten now, not at the day's refresh (live-lead.ts). */
        await enqueueTopOfMindRefresh(profileId,await liveLeadStandsOn(tx,profileId,id.data)?'manual':'signals_changed',tx);
      }else if(changed){
        await requestSignalDerivation({profileId,inspirationId:id.data,reason:'edited'},tx);
        /* One restored from Trash while it was left out had nothing of it read: what still waits is read now. */
        for(const item of await tx.select({id:attachments.id}).from(attachments).where(and(eq(attachments.profileId,profileId),eq(attachments.inspirationId,id.data),
          or(eq(attachments.enrichmentStatus,'pending'),and(isNull(attachments.enrichmentStatus),ne(attachments.type,'file'))))))await enqueueEnrichAttachment(profileId,item.id,id.data,tx);
      }
      return {changed};
    });
    if(result==='missing')return c.json({error:'Inspiration not found'},404);
    if(result==='changed')return c.json({error:'This inspiration or review changed. Read it again.',code:'inspiration_changed'},409);
    if(result.changed)await (deps.wake ?? wakeCommittedBackgroundJobs)();
    return c.json({ok:true});
  });
  return routes;
}
