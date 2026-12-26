/**
 * `/api/signals` — layer 2: the profile's distilled, evidence-backed patterns.
 *
 * This is the curated surface, not the archive. Raw captures live behind
 * `/api/inspirations`; what a reader gets here is the statement WAKA distilled
 * from them, what supports it, and how sure it is.
 *
 * Three rules shape every handler below:
 *
 *   - **A read may cross profiles; a write mostly may not.** An agent-bound
 *     session reading the human profile's signals is the conditioning case
 *     the permission matrix exists for. `resolveProfileAccess` decides, from
 *     facts the server controls, and nothing here is inferred from a header.
 *   - **An edit locks.** PATCH sets `lockedAt`, and from that moment
 *     regeneration may keep attaching evidence but never rewrites the text.
 *     That is the whole of the edit rule, and it is enforced by writing the
 *     timestamp here rather than by asking the generator to be careful.
 *   - **Sharing exposes the statement, never the evidence.** A share is a
 *     per-signal, per-group act by the signal's owner. The inspirations
 *     behind it never cross an account boundary.
 */

import { safeErrorDiagnostic } from '../lib/error-diagnostics.js';
import { recordConsultation } from "../lib/consultations.js";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import { buildLikePattern } from "./inspirations-recall.js";
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import {
  experiences,
  attachments,
  feedback,
  inspirations,
  principleSignals,
  profiles,
  reflections,
  signalEvidence,
  signalReviewEvidence,
  reviewAnswers,
  signalContradictions,
  signalStatusValues,
  signals,
  type SignalStatus,
} from "../db/index.js";
import { getDb } from "../lib/db.js";
import { effectiveAttachmentStatus, effectiveAttachmentText } from '../lib/attachment-material.js';
import { feedbackWordingCurrent } from '../lib/feedback-revisions.js';
import { personalSignalReadable } from '../lib/personal-output.js';
import { quoteForEvidence } from "../lib/salience.js";
import {
  profileAccessError,
  requireAuth,
  type AuthEnv,
  type ProfileOperation,
  asAccountProfile,
} from "../lib/middleware.js";
import { enqueuePrinciplesReconcile, enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { lockSignalStatementSources, requestSignalStatementWork } from '../lib/signal-statement-work.js';
import { evidenceSupportCurrent } from '../lib/signal-support-state.js';
import {loadSignalEvidence,reviewEvidenceCurrent} from '../lib/review-evidence.js';
import { reconcilePrinciplesAfterSignalLoss } from "../lib/principle-generation.js";
import {
  computeSignalConfidence,
  selectIndependentEvidence,
  refreshSignalLifecycle,
} from "../lib/signal-derivation.js";
import { resolveContestedPairs } from "../lib/contested-pairs.js";
import {
  revertSignalStatement,
  writeSignalStatementChain,
} from "../lib/statement-chains.js";
import type { AuthenticatedSession } from "../lib/session.js";
import { validationDetails } from "../lib/validation.js";

type WakaDb = ReturnType<typeof getDb>;

const DEFAULT_SIGNAL_LIMIT = 80;
const MAX_SIGNAL_LIMIT = 200;
const MAX_EVIDENCE_PREVIEW_LENGTH = 220;
const MAX_STATEMENT_LENGTH = 500;

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

const limitSchema = z
  .string()
  .regex(/^\d+$/, "limit must be an integer")
  .transform((value) => Number.parseInt(value, 10))
  .pipe(
    z
      .number()
      .int("limit must be an integer")
      .min(1, "limit must be at least 1")
      .max(MAX_SIGNAL_LIMIT, `limit must be <= ${MAX_SIGNAL_LIMIT}`),
  );

const listSignalsQuerySchema = z
  .object({
    status: z.enum(signalStatusValues).optional(),
    /**
     * SCOPED RECALL (meeting, 2026-08-17). An agent working one concern must
     * be able to ask for the signals ABOUT that concern instead of paging the
     * whole wall through its context window — "이런 프로젝트 관련한 시그널만
     * 보고 싶어", asked for as a query parameter on exactly this route. Same
     * two-pronged match the layer-1 recall uses: tsquery for words, ilike for
     * fragments, because a statement is one sentence and either alone misses.
     */
    q: z.string().trim().min(1).max(200).optional(),
    /** Only the signals evidenced by memories kept during this experience. */
    experience: z.string().trim().min(1).max(80).optional(),
    limit: limitSchema.optional(),
    include: z.literal('inspirations').optional(),
    /** Read another profile in the same account, per the permission matrix. */
    profile: z.string().uuid("profile must be a uuid").optional(),
  })
  .strict();

const signalScopeQuerySchema = z
  .object({ profile: z.string().uuid("profile must be a uuid").optional() })
  .strict();

const signalParamsSchema = z.object({
  signalId: z.string().uuid("signalId must be a uuid"),
});

const updateSignalBodySchema = z
  .object({
    statement: z
      .string()
      .trim()
      .min(1, "statement cannot be empty")
      .max(MAX_STATEMENT_LENGTH, `statement must be <= ${MAX_STATEMENT_LENGTH} characters`),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------

export interface SignalSummary {
  id: string;
  inspirationIds?:string[];
  statement: string;
  status: SignalStatus;
  confidence: number;
  evidenceCount: number;
  lastEvidenceAt: string | null;
  /** Owner-locked wording; generation must not rewrite it (not authorship). */
  locked: boolean;
  /** Locked, but every capture behind it is gone. */
  unsupported: boolean;
  supportPending?: boolean;
  /** Thrown out by the owner. The row and evidence stay; its vector is now a
      suppression anchor — derivation refuses candidates near it, on the
      record. Dismissed rows also read `status: "retired"`. */
  dismissed: boolean;
  /**
   * WHICH WORDING A VERDICT WOULD BE ABOUT.
   *
   * A verdict is bound to the words it was given about, not to the id — see
   * `feedbackWordingCurrent()`. A caller that answers without sending this
   * writes `target_revision` null, which `coalesce(…, 1)` reads as revision
   * one, so the answer counts as current only for a statement that was never
   * rewritten and the claim returns to the queue forever otherwise.
   */
  statementRevision?: string;
  /** Standing in an unresolved contradicts pair — awaiting the owner's
      arbitration, which is the only kind there is. Computed from the pair
      rows at serve time, never stored on the signal. */
  contested: boolean;
  /** The side that gave way when its owner settled a pair — a state read
      off the resolution, never a deletion. */
  yielded: boolean;
  /* `sharedGroupIds` LEFT THIS SHAPE on 2026-10-15. It listed the rooms a
     signal had been shared into, and it cost a `signal_shares` query on every
     signals read. The web client stopped reading it when rooms came out
     ("방 없애") and no other client ever did, so the server was paying for a
     join to serialise a field nobody looked at. `signal_shares` is untouched
     and still holds every row it ever had. */
  createdAt: string;
}

export interface SignalEvidenceItem {
  /** Explicitly false for withdrawn/superseded source support. */
  current: boolean;
  inspirationId: string;
  /** A bounded excerpt of the capture — enough to recognize, not the whole. */
  preview: string;
  reason: string | null;
  quote: string | null;
  /** Whose words the quote is ("own" | "enrichment"). Null when there is no
      quote, or when the quote predates span verification — a consumer must
      treat a null-source quote as unverified. */
  quoteSource: "own" | "enrichment" | null;
  /** Present only when the quoted words come from this saved reflection. */
  quoteReflectionId?: string | null;
  createdAt: string;
}

export interface SignalDetail extends SignalSummary {
  evidence: SignalEvidenceItem[];
  reviewEvidence?:Array<{answerId:string;sessionId:string;preview:string;createdAt:string}>;
}

export interface ListSignalsInput {
  profileId: string;
  status?: SignalStatus;
  /** Full-text over the statements; see `listSignalsQuerySchema.q`. */
  query?: string;
  /** Only signals evidenced from this named experience's memories. */
  experience?: string;
  limit: number;
  includeInspirationIds?:boolean;
}

export interface GetSignalInput {
  profileId: string;
  signalId: string;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function truncatePreview(value: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_EVIDENCE_PREVIEW_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_EVIDENCE_PREVIEW_LENGTH - 3).trimEnd()}...`;
}

/**
 * Evidence counts and share memberships are fetched per page rather than as
 * correlated subqueries on the signal row: two bounded lookups keyed by the
 * ids already in hand, instead of a count that re-runs for every row.
 */
export async function decorateSignals(
  db: WakaDb,
  ownerProfileId: string,
  rows: Array<{
    id: string;
    statement: string;
    status: SignalStatus;
    confidence: number;
    lastEvidenceAt: Date | null;
    lockedAt: Date | null;
    unsupportedAt: Date | null;
    dismissedAt: Date | null;
    createdAt: Date;
  }>,
  includeInspirationIds=false,
): Promise<SignalSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);

  const [evidenceSnapshot, pairRows, verdictRows] = await Promise.all([
    loadSignalEvidence(db,ownerProfileId,ids),
    db
      .select({
        aSignalId: signalContradictions.aSignalId,
        bSignalId: signalContradictions.bSignalId,
        resolvedAt: signalContradictions.resolvedAt,
        yieldedSignalId: signalContradictions.yieldedSignalId,
      })
      .from(signalContradictions)
      .where(
        or(
          inArray(signalContradictions.aSignalId, ids),
          inArray(signalContradictions.bSignalId, ids),
        ),
      ),
    db
      .select({ targetId: feedback.targetId, value: feedback.value })
      .from(feedback)
      .where(
        and(
          /* the OWNER's verdicts only — room members also file feedback on
             shared signals, and their stances are the room's business, not
             this number's */
          eq(feedback.profileId, ownerProfileId),
          eq(feedback.targetType, "signal"),
          feedbackWordingCurrent(),
          inArray(feedback.targetId, ids),
        ),
      )
      .orderBy(desc(feedback.createdAt)),
  ]);

  /* latest-wins, the standing verdict — the same read selection makes */
  const latestVerdict = new Map<string, string>();
  for (const row of verdictRows) {
    if (!latestVerdict.has(row.targetId)) latestVerdict.set(row.targetId, row.value);
  }

  // Contested and yielded are read off the pair rows at serve time — the
  // relation is the record, and the signal row is never mutated to mirror
  // it (the same rule ratified standing follows on the poster).
  const contestedIds = new Set<string>();
  const yieldedIds = new Set<string>();
  for (const pair of pairRows) {
    if (pair.resolvedAt === null) {
      contestedIds.add(pair.aSignalId);
      contestedIds.add(pair.bSignalId);
    } else if (pair.yieldedSignalId) {
      yieldedIds.add(pair.yieldedSignalId);
    }
  }

  // Confidence is computed from the evidence at read time, not served from
  // the stored snapshot. The snapshot is written when evidence changes, which
  // is precisely the moment its recency term is at its maximum — so a stored
  // value can only overstate a signal that has since gone quiet. Reads tell
  // the truth about now; the snapshot remains for the group wall, whose query
  // must not reach these private tables.
  const evidenceBySignal = evidenceSnapshot.witnesses;
  const origins=new Map([...evidenceBySignal].map(([id,witnesses])=>[id,[...new Set(witnesses.flatMap(row=>row.lineage?.originIds??[]))]]));
  for(const [id,rows] of evidenceBySignal)evidenceBySignal.set(id,selectIndependentEvidence(rows));
  const now = new Date();
  const liveConfidence = new Map(
    rows.map((row) => [
      row.id,
      computeSignalConfidence(evidenceBySignal.get(row.id) ?? [], now, {
        affirmed: latestVerdict.get(row.id) === "true",
      }),
    ]),
  );

  const pendingIds = evidenceSnapshot.pending;
  const countBySignal = new Map(
    [...evidenceBySignal.entries()].map(([id, list]) => [id, list.length]),
  );
  // The SQL pre-sort used the stored snapshots; live values decay
  // independently, so restore the promised order before serializing.
  const ordered = [...rows].sort((a, b) => {
    const ca = liveConfidence.get(a.id) ?? 0;
    const cb = liveConfidence.get(b.id) ?? 0;
    if (cb !== ca) return cb - ca;
    const ra = a.lastEvidenceAt?.getTime() ?? 0;
    const rb = b.lastEvidenceAt?.getTime() ?? 0;
    if (rb !== ra) return rb - ra;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return ordered.map((row) => ({
    id: row.id,
    ...(includeInspirationIds?{inspirationIds:origins.get(row.id)??[]}:{}),
    statement: row.statement,
    status: row.status,
    confidence: liveConfidence.get(row.id) ?? 0,
    evidenceCount: countBySignal.get(row.id) ?? 0,
    lastEvidenceAt: toIso(row.lastEvidenceAt),
    locked: row.lockedAt !== null,
    unsupported: row.unsupportedAt !== null,
    ...(pendingIds.has(row.id) ? { supportPending: true } : {}),
    dismissed: row.dismissedAt !== null,
    contested: contestedIds.has(row.id),
    yielded: yieldedIds.has(row.id),
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listProfileSignals(
  db: WakaDb,
  input: ListSignalsInput,
): Promise<SignalSummary[]> {
  const rows = await db
    .select({
      id: signals.id,
      statement: signals.statement,
      status: signals.status,
      confidence: signals.confidence,
      lastEvidenceAt: signals.lastEvidenceAt,
      lockedAt: signals.lockedAt,
      unsupportedAt: signals.unsupportedAt,
      dismissedAt: signals.dismissedAt,
      createdAt: signals.createdAt,
    })
    .from(signals)
    .where(
      and(
        eq(signals.profileId, input.profileId),
        ...(input.status ? [eq(signals.status, input.status)] : []),
        ...(input.query
          ? [
              or(
                sql`to_tsvector('simple', ${signals.statement}) @@ plainto_tsquery('simple', ${input.query})`,
                sql`${signals.statement} ilike ${buildLikePattern(input.query)} escape '!'`,
              )!,
            ]
          : []),
        /* A signal's relation to an experience is a fact of its EVIDENCE —
           which memories stand under it and where they were kept — so the
           filter walks evidence → inspiration → experience rather than
           reading a stored link that could drift (meeting, 2026-08-17). */
        ...(input.experience
          ? [
              inArray(
                signals.id,
                db
                  .select({ id: signalEvidence.signalId })
                  .from(signalEvidence)
                  .innerJoin(
                    inspirations,
                    eq(inspirations.id, signalEvidence.inspirationId),
                  )
                  .innerJoin(
                    experiences,
                    and(
                      eq(experiences.id, inspirations.experienceId),
                      eq(experiences.profileId, input.profileId),
                      eq(experiences.name, input.experience),
                    ),
                  ),
              ),
            ]
          : []),
      ),
    )
    .orderBy(desc(signals.confidence), desc(signals.lastEvidenceAt), desc(signals.createdAt))
    .limit(input.limit);

  let includeOrigins=false;
  if(input.includeInspirationIds){
    const [profile]=await db.select({type:profiles.type}).from(profiles).where(eq(profiles.id,input.profileId)).limit(1);
    // Group sharing exposes statements, never members' original identities.
    includeOrigins=profile?.type==='human'||profile?.type==='agent';
  }
  return decorateSignals(db, input.profileId, rows,includeOrigins);
}

/**
 * THE CLAIMS AWAITING YOUR WORD — layer 2 read as a queue, not as a detail
 * hanging off something else.
 *
 * Until this existed a claim was reachable ONLY as a `ground` under a
 * top-of-mind entry, and a top of mind cites only the strongest signals a
 * profile has (`computeSelectionScore`, top-of-mind-synthesis.ts). That closed
 * a loop on itself:
 *
 *   a claim is weak → never selected into a top of mind → never shown →
 *   never affirmed → never gains CONFIDENCE_AFFIRMED_BONUS → still weak
 *
 * Affirmation is the one input that can lift a weak claim, and it was gated
 * behind the claim already being strong, so the claims most in need of a
 * human's word were the exact ones no human could reach. Reading the layer
 * directly is what breaks that, and it is why this is a queue rather than
 * another filter on the list route: the queue's whole job is to be reachable
 * at a fixed address regardless of rank.
 *
 * "Awaiting" is a question about WORDING, not about the row. The predicate is
 * `feedbackWordingCurrent()` — the same one synthesis reads — so a claim you
 * answered keeps its answer, while a claim REWRITTEN since you answered comes
 * back, because your verdict was about words no longer on the screen. "Is
 * this still true?" therefore falls out of an invariant that already existed
 * instead of needing a second mechanism to carry it.
 *
 * Emerging claims are included deliberately. The promotion bar is about what
 * may represent you in an artifact; it was never meant to decide what you are
 * allowed to have an opinion about.
 */
export async function listClaimsAwaitingVerdict(
  db: WakaDb,
  input: { profileId: string; limit: number },
): Promise<SignalSummary[]> {
  const rows = await db
    .select({
      id: signals.id,
      statement: signals.statement,
      status: signals.status,
      confidence: signals.confidence,
      lastEvidenceAt: signals.lastEvidenceAt,
      lockedAt: signals.lockedAt,
      unsupportedAt: signals.unsupportedAt,
      dismissedAt: signals.dismissedAt,
      createdAt: signals.createdAt,
      statementRevision: signals.statementRevision,
    })
    .from(signals)
    .where(
      and(
        eq(signals.profileId, input.profileId),
        /* A claim thrown out is not a claim awaiting a word — its vector is
           already a suppression anchor. `dismissedAt` and `status` are
           checked separately because a dismissed row also reads
           `status: "retired"`, and leaning on only one of the two would make
           this query depend on that coupling holding. */
        isNull(signals.dismissedAt),
        inArray(signals.status, ["active", "emerging"] as const),
        personalSignalReadable(input.profileId),
        sql`NOT EXISTS (SELECT 1 FROM signal_contradictions sc WHERE sc.yielded_signal_id = ${signals.id})`,
        sql`NOT EXISTS (SELECT 1 FROM ${feedback} AS feedback
          WHERE feedback.profile_id = ${input.profileId}
            AND feedback.target_type::text = 'signal'
            AND feedback.target_id = ${signals.id}
            AND ${feedbackWordingCurrent()})`,
      ),
    )
    /* MOST RECENTLY EVIDENCED FIRST, not strongest first. The question this
       queue answers is "what did WAKA read in what I just saved" — so the
       order follows the evidence, and confidence is deliberately not a term.
       Ranking by confidence here would rebuild the bias the queue exists to
       undo. */
    .orderBy(sql`${signals.lastEvidenceAt} DESC NULLS LAST`, desc(signals.createdAt),desc(signals.id))
    .limit(input.limit);

  /* The origins ride along: a claim shown with no sense of where it came from
     is a horoscope, and "from 4 things you saved" is the cheapest honest
     answer. Owner-scoped by construction — this read is never a group path. */
  const decorated = await decorateSignals(db, input.profileId, rows, true);
  /* THE QUEUE'S ORDER IS ITS OWN. `decorateSignals` re-sorts by live
     confidence, which is the right order for the signals list and the wrong
     one here — the note on the query above says why confidence is not a
     term. Found 2026-10-15 while adding the re-ask, whose order decoration
     also scrambled: the first claim on the home screen had been the most
     confident one, not the most recently evidenced. Restored, not assumed. */
  const position = new Map(rows.map((row, index) => [row.id, index]));
  decorated.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  /* And the WORDING a verdict would be about. Without it the answer binds to
     revision one and a reworded claim can never be answered — see the field's
     own note on `SignalSummary`. */
  const revisions = new Map(rows.map((row) => [row.id, row.statementRevision.toString()]));
  return decorated.map((row) => ({ ...row, statementRevision: revisions.get(row.id) }));
}

/**
 * HOW LONG A "YES" STANDS BEFORE IT IS ASKED AGAIN.
 *
 * Founder, 2026-10-15: claims should "revisit my past inspirations to ask
 * something like 'is this still true?' ... obviously things go outdated."
 * The unanswered queue above cannot do that: once a reading is answered it
 * is never reachable again, so a person's yes from last spring stands as
 * true forever. A season is long enough that asking again is a real
 * question and short enough that a stale yes does not shape a principle for
 * a year. Tuned with real data only.
 */
export const CLAIM_REASK_DAYS = 90;

/**
 * THE READINGS WHOSE "YES" HAS AGED — asked again, oldest answer first.
 *
 * Active, not set aside, and NOT LOCKED: a locked statement is the person's
 * own words, and asking the author whether their own sentence is still true
 * is the tic Law 11's exception names. The last answer on the CURRENT
 * wording must have been `true` or `partly` and older than
 * `CLAIM_REASK_DAYS`; a `not_true` is not asked again, because the reading
 * already knows it was wrong. Answering again writes a new verdict, which
 * is what takes it off this list for another season.
 */
export async function listClaimsToAskAgain(
  db: WakaDb,
  input: { profileId: string; limit: number; now?: Date },
): Promise<Array<SignalSummary & { askedAgain: { lastAnsweredAt: string } }>> {
  if (input.limit <= 0) return [];
  const cutoff = new Date((input.now ?? new Date()).getTime() - CLAIM_REASK_DAYS * 86_400_000);
  /* THE LAST ANSWER, FOUND ONCE PER CLAIM. A lateral lookup on the
     feedback index (profile, type, target) rather than a correlated
     subquery repeated in the select, the filter and the order — measured in
     review at ~900x faster on a profile with 20k other verdicts. The wording
     must be current: an answer to an older revision of the sentence does not
     count, and that sentence is asked as unanswered instead.

     NOT A CLAIM THAT GAVE WAY. A reading that yielded when its owner settled
     a contradiction keeps its old yes, and asking it again could not reopen
     the pair — so it is not asked. */
  const rows = await db
    .select({
      id: signals.id,
      statement: signals.statement,
      status: signals.status,
      confidence: signals.confidence,
      lastEvidenceAt: signals.lastEvidenceAt,
      lockedAt: signals.lockedAt,
      unsupportedAt: signals.unsupportedAt,
      dismissedAt: signals.dismissedAt,
      createdAt: signals.createdAt,
      statementRevision: signals.statementRevision,
      lastAnsweredAt: sql<string | Date>`last_answer.created_at`,
    })
    .from(signals)
    .innerJoin(sql`LATERAL (SELECT f.value::text AS value, f.created_at
        FROM ${feedback} AS f
        WHERE f.profile_id = ${input.profileId}
          AND f.target_type = 'signal'
          AND f.target_id = ${signals.id}
          AND coalesce(f.target_revision, 1) = ${signals.statementRevision}
        ORDER BY f.created_at DESC
        LIMIT 1) AS last_answer`, sql`true`)
    .where(
      and(
        eq(signals.profileId, input.profileId),
        isNull(signals.dismissedAt),
        isNull(signals.lockedAt),
        isNull(signals.unsupportedAt),
        eq(signals.status, "active"),
        personalSignalReadable(input.profileId),
        sql`last_answer.value IN ('true', 'partly')`,
        sql`last_answer.created_at < ${cutoff.toISOString()}::timestamptz`,
        sql`NOT EXISTS (SELECT 1 FROM signal_contradictions sc WHERE sc.yielded_signal_id = ${signals.id})`,
      ),
    )
    .orderBy(sql`last_answer.created_at ASC`)
    .limit(input.limit);

  const decorated = await decorateSignals(db, input.profileId, rows, true);
  const extra = new Map(rows.map((row) => [row.id, row]));
  /* The order is this query's — oldest answer first — and decoration is not
     promised to keep it, so it is restored here rather than assumed. */
  const position = new Map(rows.map((row, index) => [row.id, index]));
  decorated.sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  return decorated.map((row) => {
    const source = extra.get(row.id)!;
    const answered = source.lastAnsweredAt instanceof Date ? source.lastAnsweredAt : new Date(source.lastAnsweredAt);
    return {
      ...row,
      statementRevision: source.statementRevision.toString(),
      askedAgain: { lastAnsweredAt: answered.toISOString() },
    };
  });
}

/**
 * THE EVIDENCE UNDER A PROFILE'S SIGNALS, AS THE OWNER MAY READ IT. One read
 * path for every surface that shows the saves behind a statement: a signal's
 * own page (`getProfileSignal`) and the saves a top-of-mind entry rests on
 * (`lib/ground-saves.ts`, 2026-12-26). Scoped twice: the signal is this
 * profile's, and the evidence row is owned by this profile, so another
 * profile's save can never ride along. Newest save first per signal.
 */
export async function loadProfileSignalEvidence(
  db: Pick<WakaDb, "select">,
  input: { profileId: string; signalIds: string[] },
): Promise<Map<string, SignalEvidenceItem[]>> {
  const bySignal = new Map<string, SignalEvidenceItem[]>();
  if (input.signalIds.length === 0) return bySignal;
  const evidenceRows = await db
    .select({
      signalId: signalEvidence.signalId,
      inspirationId: signalEvidence.inspirationId,
      reason: signalEvidence.reason,
      quote: signalEvidence.quote,
      quoteSource: signalEvidence.quoteSource,
      quoteReflectionId: signalEvidence.quoteReflectionId,
      material: signalEvidence.material,
      current: evidenceSupportCurrent(),
      /* dated by the CAPTURE that witnesses it (dev, PR #266): evidence is
         as old as the memory, not as the pass that noticed it */
      createdAt: inspirations.createdAt,
      text: inspirations.text,
    })
    .from(signalEvidence)
    .innerJoin(signals, eq(signals.id, signalEvidence.signalId))
    .innerJoin(inspirations, eq(inspirations.id, signalEvidence.inspirationId))
    .where(and(inArray(signalEvidence.signalId, input.signalIds), eq(signals.profileId, input.profileId), eq(signalEvidence.ownerProfileId, input.profileId)))
    .orderBy(desc(inspirations.createdAt), asc(inspirations.id));

  const reflectionIds = evidenceRows.flatMap((row) => row.quoteReflectionId ? [row.quoteReflectionId] : []);
  const quotedAnswers = reflectionIds.length ? await db.select({ id: reflections.id, answer: reflections.answer })
    .from(reflections).where(and(eq(reflections.profileId, input.profileId), inArray(reflections.id, reflectionIds),
      eq(reflections.skipped, false), isNotNull(reflections.answer))) : [];
  const answersById = new Map(quotedAnswers.map((row) => [row.id, row.answer ?? ""]));
  const enrichedIds = evidenceRows.filter((row) => row.quoteSource === "enrichment").map((row) => row.inspirationId);
  const enriched = enrichedIds.length ? await db.select({ inspirationId: attachments.inspirationId, text: effectiveAttachmentText })
    .from(attachments).where(and(eq(attachments.profileId, input.profileId), inArray(attachments.inspirationId, enrichedIds),
      eq(effectiveAttachmentStatus, "ready"), isNotNull(effectiveAttachmentText))) : [];
  // Request-local only: preserve attachment order/first matching quote while
  // avoiding a full attachment-array scan for every evidence row.
  const enrichedByInspiration = new Map<string, string[]>();
  for (const { inspirationId, text } of enriched) {
    if (inspirationId === null) continue;
    const texts = enrichedByInspiration.get(inspirationId) ?? [];
    texts.push(text ?? "");
    enrichedByInspiration.set(inspirationId, texts);
  }
  for (const evidence of evidenceRows) {
      const sources = evidence.quoteSource === "enrichment"
        ? enrichedByInspiration.get(evidence.inspirationId) ?? []
        : evidence.quoteReflectionId ? [answersById.get(evidence.quoteReflectionId) ?? ""] : [evidence.text];
      const quote = evidence.current === true ? sources.map((text) => quoteForEvidence(evidence.quote, { text, enrichment: null }, 500)).find(Boolean) ?? null : null;
      const item: SignalEvidenceItem = {
        inspirationId: evidence.inspirationId,
        current: evidence.current === true,
        preview: truncatePreview(evidence.text),
        reason: evidence.current === true && evidence.material ? evidence.reason : null,
        quote,
        quoteSource: quote ? evidence.quoteSource : null,
        quoteReflectionId: quote ? evidence.quoteReflectionId : null,
        createdAt: evidence.createdAt.toISOString(),
      };
      const bucket = bySignal.get(evidence.signalId);
      if (bucket) bucket.push(item); else bySignal.set(evidence.signalId, [item]);
  }
  return bySignal;
}

export async function getProfileSignal(
  db: WakaDb,
  input: GetSignalInput,
): Promise<SignalDetail | null> {
  const [row] = await db
    .select({
      id: signals.id,
      statement: signals.statement,
      status: signals.status,
      confidence: signals.confidence,
      lastEvidenceAt: signals.lastEvidenceAt,
      lockedAt: signals.lockedAt,
      unsupportedAt: signals.unsupportedAt,
      dismissedAt: signals.dismissedAt,
      createdAt: signals.createdAt,
    })
    .from(signals)
    .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
    .limit(1);
  if (!row) return null;

  const [summary] = await decorateSignals(db, input.profileId, [row]);
  if (!summary) return null;

  const evidence = (await loadProfileSignalEvidence(db, { profileId: input.profileId, signalIds: [input.signalId] })).get(input.signalId) ?? [];
  const reviewEvidence=await db.select({answerId:reviewAnswers.id,sessionId:reviewAnswers.sessionId,answer:reviewAnswers.answer,createdAt:reviewAnswers.createdAt})
    .from(signalReviewEvidence).innerJoin(signals,and(eq(signals.profileId,signalReviewEvidence.profileId),eq(signals.id,signalReviewEvidence.signalId)))
    .innerJoin(reviewAnswers,and(eq(reviewAnswers.profileId,signalReviewEvidence.profileId),eq(reviewAnswers.sessionId,signalReviewEvidence.sessionId),eq(reviewAnswers.id,signalReviewEvidence.answerId)))
    .where(and(eq(signalReviewEvidence.profileId,input.profileId),eq(signalReviewEvidence.signalId,input.signalId),reviewEvidenceCurrent()))
    .orderBy(desc(reviewAnswers.createdAt),desc(reviewAnswers.id));

  return {
    ...summary,
    reviewEvidence:reviewEvidence.map(item=>({answerId:item.answerId,sessionId:item.sessionId,preview:truncatePreview(item.answer??''),createdAt:item.createdAt.toISOString()})),
    evidence,
  };
}

/**
 * A human edit freezes the statement. `lockedAt` is set in the same statement
 * that writes the text so there is no window in which an edited signal is
 * unlocked and a concurrent regeneration could overwrite it.
 *
 * The edit also joins the statement chain — and the sentence it replaces is
 * seeded into the chain first when nothing recorded it yet and the machine
 * was still its author (unlocked), so the machine's original survives the
 * very edit that would have destroyed it (no-quiet-corners Phase 2).
 */
export async function updateSignalStatement(
  db: WakaDb,
  input: { profileId: string; signalId: string; statement: string; now?: Date },
): Promise<SignalDetail | null> {
  const now = input.now ?? new Date();
  const changed = await db.transaction(async (tx) => {
    const inspirationIds = await lockSignalStatementSources(tx, input.profileId, input.signalId);
    const [before] = await tx
      .select({ statement: signals.statement, lockedAt: signals.lockedAt })
      .from(signals)
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
      .limit(1).for('no key update', { noWait: true });
    if (!before) return false;
    if (before.statement === input.statement && before.lockedAt !== null) {
      const resolved = await resolveContestedPairs(tx, { profileId: input.profileId, signalId: input.signalId, act: 'lock', now });
      if (resolved) await enqueueTopOfMindRefresh(input.profileId, 'signals_changed', tx);
      return true;
    }

    await writeSignalStatementChain(tx, {
      profileId: input.profileId,
      signalId: input.signalId,
      statement: input.statement,
      reason: "edited",
      /* only an unlocked pre-edit sentence is the machine's to seed */
      seedStatement: before.lockedAt === null ? before.statement : null,
      now,
    });
    await tx
      .update(signals)
      .set({ statement: input.statement, lockedAt: now, updatedAt: now })
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)));
    /* holding these words is an arbitration: any pair this signal stands in
       resolves in its favor — the owner's act, never evidence weight */
    await resolveContestedPairs(tx, {
      profileId: input.profileId,
      signalId: input.signalId,
      act: "lock",
      now,
    });
    await requestSignalStatementWork(tx, { ...input, inspirationIds });
    return true;
  });
  if (!changed) return null;

  return getProfileSignal(db, { profileId: input.profileId, signalId: input.signalId });
}

/**
 * Release a locked signal — the unlock the canon promised ("unlocking is an
 * explicit human act"). The words stay exactly as the person left them;
 * derivation may simply restate them again from the next pass on.
 *
 * One consequence is applied at the same moment rather than left for a later
 * pass to trip over: a locked signal that lost all its evidence was kept as
 * `unsupported` only because the words were the person's. Releasing those
 * words is accepting the standing rule for generated signals — no evidence,
 * no signal — so the release retires it in the same UPDATE. Idempotent: an
 * unlocked signal releases to itself.
 */
export async function releaseSignalStatement(
  db: WakaDb,
  input: { profileId: string; signalId: string },
): Promise<SignalDetail | null> {
  const updated = await db
    .update(signals)
    .set({
      lockedAt: null,
      status: sql`case when ${signals.unsupportedAt} is not null then 'retired'::signal_status else ${signals.status} end`,
      supportRetiredAt: sql`case when ${signals.unsupportedAt} is not null then now() else ${signals.supportRetiredAt} end`,
      unsupportedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
    .returning({ id: signals.id });
  if (updated.length === 0) return null;

  return getProfileSignal(db, { profileId: input.profileId, signalId: input.signalId });
}

/**
 * Throw a pattern out without deleting anything. The row, its evidence, its
 * shares and its embedding all stay; what changes is standing: `retired`
 * takes it out of the match scan and the top of mind (the exclusions retired
 * rows already have), and `dismissedAt` makes its vector a SUPPRESSION
 * ANCHOR — from this moment derivation refuses any candidate near it and
 * writes the refusal down (goals/the-legible-loop.md Phase 3).
 *
 * `coalesce` keeps the FIRST dismissal time on a repeat: "since when has the
 * ground refused this" is a fact about the owner's act, not about the last
 * time a client retried the request.
 */
export async function dismissProfileSignal(
  db: WakaDb,
  input: { profileId: string; signalId: string },
): Promise<SignalDetail | null> {
  // One act: the dismissal and the disputes it settles commit together or
  // not at all.
  const dismissed = await db.transaction(async (tx) => {
    const updated = await tx
      .update(signals)
      .set({
        status: "retired",
        supportRetiredAt: null,
        dismissedAt: sql`coalesce(${signals.dismissedAt}, now())`,
        updatedAt: new Date(),
      })
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
      .returning({ id: signals.id });
    if (updated.length === 0) return false;

    /* throwing a side out settles its disputes — that side yields. Leaving a
       one-sided "contested" standing forever would be a quiet corner. */
    await resolveContestedPairs(tx, {
      profileId: input.profileId,
      signalId: input.signalId,
      act: "dismiss",
    });
    return true;
  });
  if (!dismissed) return null;

  /* No principles reconcile here, on purpose: a dismissal is undoable, and
     the reconcile deletes unedited minted principles that a restore could
     not bring back. See docs/known-issues.md, "Principles after a dismissed
     signal (follow-up)". */
  return getProfileSignal(db, { profileId: input.profileId, signalId: input.signalId });
}

/**
 * The dismissal's other half — every silence this system creates must be
 * reversible. Clearing `dismissedAt` stops the refusals; standing is then
 * recomputed from the evidence that never went anywhere: back to `emerging`,
 * and the lifecycle pass re-promotes on the spot when the evidence already
 * clears the bar. A signal that was not dismissed keeps its status — restore
 * undoes dismissal, not ordinary retirement.
 */
export async function restoreProfileSignal(
  db: WakaDb,
  input: { profileId: string; signalId: string },
): Promise<SignalDetail | null> {
  const restored = await db.transaction(async (tx) => {
    const updated = await tx
      .update(signals)
      .set({
        status: sql`case when ${signals.dismissedAt} is null then ${signals.status} else 'emerging'::signal_status end`,
        dismissedAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
      .returning({ id: signals.id });
    if (updated.length === 0) return false;

    await refreshSignalLifecycle(tx as never, input.signalId, new Date());
    return true;
  });
  if (!restored) return null;

  return getProfileSignal(db, { profileId: input.profileId, signalId: input.signalId });
}

export async function deleteProfileSignal(
  db: WakaDb,
  input: { profileId: string; signalId: string },
): Promise<boolean> {
  // The delete cascades the signal's principle citations away, so the
  // principles that cited it are read first and reconciled after the delete
  // commits — each in its own transaction, principle before fence, the order
  // a principle edit takes (inside the delete's transaction it would invert).
  // The read and the delete share one transaction behind the signal's row
  // lock: a citation needs that row's key-share lock, so none can be written
  // between the read and the delete. No principle row is locked in here.
  const citing = await db.transaction(async (tx) => {
    const [locked] = await tx.select({ id: signals.id }).from(signals)
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)))
      .for("update");
    if (!locked) return null;
    const rows = await tx
      .selectDistinct({ principleId: principleSignals.principleId })
      .from(principleSignals)
      .where(and(eq(principleSignals.profileId, input.profileId), eq(principleSignals.signalId, input.signalId)));
    await tx.delete(signals)
      .where(and(eq(signals.id, input.signalId), eq(signals.profileId, input.profileId)));
    return rows;
  });
  if (citing === null) return false;
  try {
    await reconcilePrinciplesAfterSignalLoss(db, {
      profileId: input.profileId,
      signalIds: [input.signalId],
      principleIds: citing.map((row) => row.principleId),
    });
  } catch (err) {
    /* The delete has committed and stands. The fallback is a FORCED
       reconcile job for exactly the principles that cited this signal: the
       material-keyed refresh is skipped for a profile no longer eligible,
       and an unsupported principle must still be revisited. Best-effort
       too, and never a failed delete. */
    console.warn("[signals] principles reconcile after delete failed; forcing a reconcile job", {
      profileId: input.profileId,
      error: safeErrorDiagnostic(err),
    });
    await enqueuePrinciplesReconcile(input.profileId, input.signalId,
      citing.map((row) => row.principleId)).catch((refreshErr: unknown) => {
      console.warn("[signals] forced principles reconcile enqueue failed", {
        profileId: input.profileId,
        error: safeErrorDiagnostic(refreshErr),
      });
    });
  }
  return true;
}

// ---------------------------------------------------------------------------
// Profile scoping
// ---------------------------------------------------------------------------

export interface ProfileScopeTarget {
  id: string;
  accountId: string;
  /** who the target is — the sibling-grant rule reads it */
  type: "human" | "agent";
}

export async function loadProfileTarget(
  db: WakaDb,
  profileId: string,
): Promise<ProfileScopeTarget | null> {
  const [row] = await db
    .select({ id: profiles.id, accountId: profiles.accountId, type: profiles.type })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  /* a room's mind narrows to nothing here: its signals are the room's, read
     through the group routes and their membership gate, never through the
     personal scope machinery */
  return row ? asAccountProfile(row) : null;
}

export type ProfileScopeResolution =
  | { ok: true; profileId: string }
  | { ok: false; status: 403 | 404; body: { error: string } };

/**
 * Resolve which profile a request acts on. Absent an explicit target the
 * answer is the session's own profile, which needs no check — a session may
 * always act on the profile it is bound to.
 *
 * Shared with the layer-3 surface: both `/api/signals` and `/api/top-of-mind`
 * take the same `?profile=` parameter and answer to the same access matrix,
 * and a second copy of a security check is a second copy that can drift.
 */
export async function resolveProfileScope(
  db: WakaDb,
  session: AuthenticatedSession,
  requestedProfileId: string | undefined,
  operation: ProfileOperation,
  loadProfile: typeof loadProfileTarget,
): Promise<ProfileScopeResolution> {
  if (!requestedProfileId || requestedProfileId === session.profile.id) {
    return { ok: true, profileId: session.profile.id };
  }

  const target = await loadProfile(db, requestedProfileId);

  // A profile in another account answers exactly like one that does not
  // exist. Otherwise the pair of status codes is an oracle: 403 means "real
  // id, someone else's" and 404 means "no such id", which lets any caller
  // enumerate real profile ids across the whole install. The 403 below is
  // therefore reserved for a same-account profile the operation forbids —
  // an agent session reaching for write on its human, say — where the caller
  // already knows the profile exists because it is its own account's.
  if (!target || target.accountId !== session.profile.accountId) {
    return { ok: false, status: 404, body: { error: "Profile not found" } };
  }

  const denied = await profileAccessError(db, session, target, operation);
  if (denied) return { ok: false, status: 403, body: denied };

  return { ok: true, profileId: target.id };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export interface SignalRouteDependencies {
  getDatabase?: typeof getDb;
  listSignals?: typeof listProfileSignals;
  getSignal?: typeof getProfileSignal;
  updateStatement?: typeof updateSignalStatement;
  releaseStatement?: typeof releaseSignalStatement;
  dismissSignal?: typeof dismissProfileSignal;
  restoreSignal?: typeof restoreProfileSignal;
  deleteSignal?: typeof deleteProfileSignal;
  loadProfile?: typeof loadProfileTarget;
  requestRefresh?: typeof enqueueTopOfMindRefresh;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
}

export function createSignalRoutes(deps: SignalRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const listSignals = deps.listSignals ?? listProfileSignals;
  const getSignal = deps.getSignal ?? getProfileSignal;
  const updateStatement = deps.updateStatement ?? updateSignalStatement;
  const releaseStatement = deps.releaseStatement ?? releaseSignalStatement;
  const dismissSignal = deps.dismissSignal ?? dismissProfileSignal;
  const restoreSignal = deps.restoreSignal ?? restoreProfileSignal;
  const deleteSignal = deps.deleteSignal ?? deleteProfileSignal;
  const loadProfile = deps.loadProfile ?? loadProfileTarget;
  const requestRefresh = deps.requestRefresh ?? enqueueTopOfMindRefresh;

  /**
   * Curating a signal changes what the artifact should be built from, so the
   * top of mind is re-synthesised in the background. Best-effort on purpose:
   * the edit itself has already committed, and a failed enqueue is a stale
   * board on the next refresh, not a lost edit. The debounce absorbs a burst.
   * Awaited before responding: Lambda freezes the function once the response
   * returns, and an enqueue still in flight then is simply lost.
   */
  const scheduleRefresh = async (profileId: string): Promise<void> => {
    await requestRefresh(profileId, "signals_changed").catch((err: unknown) => {
      console.warn("[signals] top-of-mind refresh enqueue failed", {
        profileId,
        error: safeErrorDiagnostic(err),
      });
    });
  };

  routes.use("*", deps.authMiddleware ?? requireAuth);

  routes.get("/", async (c) => {
    const parsedQuery = listSignalsQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        {
          error: "Invalid signal query",
          details: validationDetails(parsedQuery.error),
        },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const signalRows = await listSignals(db, {
      query: parsedQuery.data.q,
      experience: parsedQuery.data.experience,
      profileId: scope.profileId,
      status: parsedQuery.data.status,
      limit: parsedQuery.data.limit ?? DEFAULT_SIGNAL_LIMIT,
      ...(parsedQuery.data.include?{includeInspirationIds:true}:{}),
    });
    /* the read side answers for itself: this serve is on the record before
       the response leaves — goals/no-quiet-corners.md Phase 1 */
    await recordConsultation(db, {
      profileId: scope.profileId,
      session: c.get("session"),
      surface: "signals",
    });
    return c.json({ signals: signalRows }, 200);
  });

  routes.get("/:signalId", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const signal = await db.transaction(tx => getSignal(tx as unknown as WakaDb, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    }), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    if (!signal) return c.json({ error: "Signal not found" }, 404);
    await recordConsultation(db,{profileId:scope.profileId,session:c.get("session"),surface:"signals"});
    return c.json({ signal }, 200);
  });

  routes.patch("/:signalId", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const rawBody = await c.req.json().catch(() => null);
    const parsedBody = updateSignalBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return c.json(
        { error: "Invalid signal update", details: validationDetails(parsedBody.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    let signal: SignalDetail | null;
    try {
      signal = await updateStatement(db, {
        profileId: scope.profileId,
        signalId: parsedParams.data.signalId,
        statement: parsedBody.data.statement,
      });
    } catch (error) {
      const code = (error as { code?: string; cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
      if (code === '55P03') return c.json({ error: 'An update is in progress. Try saving your wording again shortly.' }, 409);
      throw error;
    }
    if (!signal) return c.json({ error: "Signal not found" }, 404);

    await wakeCommittedBackgroundJobs();
    return c.json({ signal }, 200);
  });

  /**
   * The lock's other half. Editing locks; this releases — same write scope as
   * the edit, because whoever may lock a statement may hand it back. The text
   * is not touched here: release only returns the sentence to the generator's
   * jurisdiction, and the next derivation or synthesis decides what happens
   * to it. The refresh is scheduled because a release can retire an
   * unsupported signal the artifact still cites.
   */
  routes.post("/:signalId/release", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const signal = await releaseStatement(db, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    });
    if (!signal) return c.json({ error: "Signal not found" }, 404);

    await scheduleRefresh(scope.profileId);
    return c.json({ signal }, 200);
  });

  /**
   * The lock's third verb. Release keeps the person's words and returns
   * jurisdiction; revert restores the machine's sentence byte-for-byte from
   * the statement chain and clears the lock. Same embedding maintenance as
   * the edit, and for the same reason: the stored vector now describes
   * wording the row no longer carries.
   */
  routes.post("/:signalId/revert", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    let result: Awaited<ReturnType<typeof revertSignalStatement>>;
    try {
      result = await revertSignalStatement(db, {
        profileId: scope.profileId,
        signalId: parsedParams.data.signalId,
      });
    } catch (error) {
      const code = (error as { code?: string; cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
      if (code === '55P03') return c.json({ error: 'An update is in progress. Try saving your wording again shortly.' }, 409);
      throw error;
    }
    if (result.outcome === "not_found") return c.json({ error: "Signal not found" }, 404);
    if (result.outcome === "nothing_to_revert") {
      return c.json(
        { error: "No machine statement to return to. The chain holds only your own words" },
        409,
      );
    }

    await wakeCommittedBackgroundJobs();

    const signal = await db.transaction(tx => getSignal(tx as unknown as WakaDb, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    }), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return c.json({ signal }, 200);
  });

  /**
   * The dismiss verb — "then let it go", without deletion. Same write scope
   * as the edit. The refresh is scheduled because the artifact may cite the
   * signal that was just thrown out; the embedding is deliberately NOT
   * dropped — it is the anchor the refusals stand on from here.
   */
  routes.post("/:signalId/dismiss", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const signal = await dismissSignal(db, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    });
    if (!signal) return c.json({ error: "Signal not found" }, 404);

    await scheduleRefresh(scope.profileId);
    return c.json({ signal }, 200);
  });

  /** The dismissal's undo: the refusals stop, the pattern returns to sight. */
  routes.post("/:signalId/restore", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const signal = await restoreSignal(db, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    });
    if (!signal) return c.json({ error: "Signal not found" }, 404);

    await scheduleRefresh(scope.profileId);
    return c.json({ signal }, 200);
  });

  routes.delete("/:signalId", async (c) => {
    const parsedParams = signalParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid signal id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = signalScopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid signal query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const deleted = await deleteSignal(db, {
      profileId: scope.profileId,
      signalId: parsedParams.data.signalId,
    });
    if (!deleted) return c.json({ error: "Signal not found" }, 404);

    // The artifact may cite the signal just removed; re-synthesise so an entry
    // is not left resting on a citation that no longer resolves. Principles
    // were reconciled inside the delete itself.
    await scheduleRefresh(scope.profileId);
    return c.json({ deleted: true }, 200);
  });

  /*
   * THERE IS NO VERB HERE ANY MORE.
   *
   * `POST /:signalId/shares` and its delete used to be how a statement
   * reached a room. The founder retired that on 2026-08-24: a room grows its
   * own statements from its members' pooled public memories, and the wall
   * stopped reading `signal_shares` the same day. The endpoints outlived the
   * wall by a few hours and were doing real damage in that state — a caller
   * got 201, the row landed, and nothing anywhere ever showed it, which is
   * the worst answer an API can give.
   *
   * The TABLE stays, and so does everything that reads it: the export carries
   * a person's shares as their own history, and `routes/feedback.ts` still
   * honours an old share as standing to answer the statement it put up. What
   * is gone is the ability to make a NEW one. Sharing is a memory being
   * public now, and that switch lives on the memory.
   */

  return routes;
}

export const signalsRoutes = createSignalRoutes();
