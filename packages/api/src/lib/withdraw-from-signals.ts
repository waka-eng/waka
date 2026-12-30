/**
 * A SAVE NO LONGER STANDS UNDER ANYTHING WAKA CONCLUDED. One act, from two
 * places: they left it out of memory (`routes/inspiration-relevance.ts`), or
 * it was judged to speak of something WAKA leaves alone (`tender.ts`). The
 * patterns that rested on it lose that witness, what rested on those is
 * reconciled, and the reading is asked for again. The words stored as finished
 * lines go by trigger on the same row (migrations 0096 to 0157).
 *
 * Called for every yes and not only one that turned, so evidence that came back
 * by any road goes again. A judgement is not their act: a principle they answered
 * is kept for it (`keepAnswered`).
 *
 * The caller holds the profile's derivation lock and this save's row.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';

import { signalEvidence, signalReviewEvidence, signals } from '../db/index.js';
import type { getDb } from './db.js';
import { liveLeadStandsOn } from './live-lead.js';
import { reconcilePrinciplesAfterSignalLoss } from './principle-generation.js';
import { enqueueTopOfMindRefresh } from './queue.js';
import { reconcileSignalsAfterEvidenceLoss } from './signal-lifecycle.js';

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/** `asks`: 'always' for their own act; 'if_it_stood' asks for no new reading when nothing rested on it. */
export async function withdrawFromSignals(tx: Tx, profileId: string, inspirationId: string, asks: 'always' | 'if_it_stood'): Promise<void> {
  const direct = await tx.delete(signalEvidence).where(and(eq(signalEvidence.ownerProfileId, profileId), eq(signalEvidence.inspirationId, inspirationId))).returning({ id: signalEvidence.signalId });
  // A review witness that used this source cannot silently keep using it.
  const reviewed = await tx.delete(signalReviewEvidence).where(and(eq(signalReviewEvidence.profileId, profileId), sql`EXISTS (SELECT 1 FROM signal_review_evidence_sources rs
    WHERE rs.profile_id=${signalReviewEvidence.profileId} AND rs.signal_id=${signalReviewEvidence.signalId}
      AND rs.answer_id=${signalReviewEvidence.answerId} AND rs.inspiration_id=${inspirationId}::uuid)`)).returning({ id: signalReviewEvidence.signalId });
  const ids = [...new Set([...direct, ...reviewed].map(row => row.id))];
  if (ids.length) await tx.select({ id: signals.id }).from(signals).where(and(eq(signals.profileId, profileId), inArray(signals.id, ids))).orderBy(signals.id).for('no key update');
  await reconcileSignalsAfterEvidenceLoss(tx, { profileId, signalIds: ids });
  await reconcilePrinciplesAfterSignalLoss(tx, { profileId, signalIds: ids, keepAnswered: asks === 'if_it_stood' });
  /* A save the line on the home screen was written from: that line is
     rewritten now, not at the day's refresh (live-lead.ts). */
  const leads = await liveLeadStandsOn(tx, profileId, inspirationId);
  if (asks === 'always' || leads || ids.length) await enqueueTopOfMindRefresh(profileId, leads ? 'manual' : 'signals_changed', tx);
}
