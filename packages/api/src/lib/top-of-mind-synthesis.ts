/**
 * Layer 3 — synthesizing one profile's top of mind.
 *
 * (The group pass, `refreshTopOfMindForGroup`, was deleted with the room
 * engine on 2026-10-17. Rooms' stored artifacts are kept as data; nothing
 * regenerates them. See docs/map.md.)
 *
 * The artifact is the unit. A refresh selects the profile's strongest signals
 * deterministically, asks the provider for the WHOLE artifact once, validates
 * what comes back against facts the database owns, and then writes a new
 * version. Nothing is mutated in place: the previous live row is marked
 * superseded and points forward at its replacement, so the history is a chain
 * a reader can walk.
 *
 * Two invariants are enforced here rather than trusted:
 *
 *   - **Every cited signal was offered from this profile.** An entry with
 *     any invalid citation is rejected whole; trimming a reference must not
 *     turn a partially ungrounded claim into a publishable one.
 *
 *   - **Human decisions survive regeneration.** Entries the owner locked,
 *     pinned, or dismissed are copied forward verbatim from the previous
 *     version — read out of the database, never out of the model's reply.
 *     The instruction asks the model to reproduce locked entries exactly, and
 *     we check that it did, but the bytes that get written are the stored
 *     ones. That is the difference between a rule and a request.
 *
 * Every refresh records a decision. When nothing moved, the pass writes a
 * version with `reason: "no_change"` rather than returning quietly — a silent
 * empty pass and a broken generator look identical from the outside, and the
 * previous system hid its failures in exactly that gap.
 */

import { nothingStated } from './nothing-stated.js';
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { readGenerationRevision, assertGenerationRevision } from "./generation-revision.js";
import { personalEntryReadable, personalSignalReadable, projectPersonalEntries } from "./personal-output.js";
import { feedbackWordingCurrent } from './feedback-revisions.js';
import { acceptedLeadHold, answerLineKey, loadPersonAnswers, onlySaysTheirWords, paraphrasesRefusedLine, ANSWER_LINE_CHARS, ANSWER_PROMPT_LINES, NO_ANSWERS, SELECTION_REFUSED_LINE_MULTIPLIER, withSaveCorrections, type AcceptedLeadHold, type PersonAnswers } from './person-answers.js';
import { assertSignalSupportSettled, loadSignalStatementRevisions } from './signal-support-state.js';
import { BackgroundJobHeldError } from './background-job-hold.js';

import {
  profiles,
  signals,
  topOfMindEntries,
  topOfMindEntrySignals,
  topOfMinds,
  type TopOfMindEntryType,
  type TopOfMindRevisionReason,
  type BackgroundJobResult,
  feedback,
  signalContradictions,
  inspirations,
} from "../db/index.js";
import {embeddingCandidateRules,type EmbeddingIndexPolicy} from "./embedding-policy.js";
import { readableEmbeddingSpace } from './embedding-provider.js';
import { loadSignalVectors } from './signal-vectors.js';
import { hiddenLiveLines } from './hidden-lines.js';
import { isRefused, saidNo, saysItAgain } from './said-no.js';
import { beforeLineBar, leavesForeignWord, lineBarFeedback, lineBarIssue, pointsAtNothing } from './line-bar.js';
import { loadGroundSaves } from './ground-saves.js';
import { chooseCollision, leadCarriesEachSave, loadCollisionVectors, loadRecentLeads, COLLISION_HOLD_MAX_DAYS, COLLISION_RECENT_LEADS, COLLISION_RECENT_LEADS_NOTHING_NEW, COLLISION_SAVE_CHARS,
  type CollisionChoice, type RecentLead } from './lead-collision.js';
import { centerOnPoolMean, rerankForDistinctness, type PreparedVectors } from './meaning-distinctness.js';
import { getDb } from "./db.js";
import { computeSignalConfidence, selectIndependentEvidence, type ConfidenceEvidence } from "./signal-lifecycle.js";
import {loadSignalEvidence} from './review-evidence.js';
import { heatShare, personalHalfLifeDays, readTrajectory } from './signal-trajectory.js';
import { lineLandingAvailable, lineShape, recordHomeLineChoice, shadowChoice } from './line-landing.js';
import { normalizeSupportedLocale } from "./locales.js";
import {
  getDefaultModelProvider,
  type ModelProvider,
  type TopOfMindSynthesisEntry,
  type TopOfMindSynthesisInput,
  type TopOfMindSynthesisResult,
  type TopOfMindSynthesisSignal,
  type TopOfMindRecentFeedback,
} from "./model-provider.js";
import { acquireTopOfMindArtifactLock } from "./top-of-mind-family-lock.js";
import { renderSaveMaterial, saveSourceTexts, type SaveMaterial } from './save-material.js';
import { keepLeftAlone, numbered, shownInFull, unjudgedOf } from './tender-in-reading.js';
import { TENDER_RULE } from './tender-words.js';
import { beingRead, groundNotTender, loadLiftableRead, notTender } from './tender.js';
import { saysTender } from './tender-words.js';
import { citeDistantGroups, DISTANT_GROUP_LIMIT, loadDistantPool, selectDistantGroups, type CitedDistantGroup } from './distant-pairs.js';
import { boardDistinctness, countSittings, distinctReadingOrigins, readingFeedback, readingOccasions, readingQualityIssue, readingSourceFingerprint, reviewReadingEntries, type TopOfMindQualityContext } from './top-of-mind-quality.js';
import { changeAngleRuns, ReadingCallBudget, readingLeadKey, writeReading, type WrittenReading } from './top-of-mind-harness.js';

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb["transaction"]>[0]>[0];

// ---------------------------------------------------------------------------
// Selection tuning
//
// Named exports rather than inline numbers so Phase 5 can tune ranking in one
// diff, and so a reviewer can see the whole ranking policy in one screen.
// ---------------------------------------------------------------------------

/** How many signals the synthesis call is allowed to consider. */
export const TOP_OF_MIND_SIGNAL_LIMIT = 12;

/** Weights of the four ranking terms; they sum to 1. */
export const SELECTION_CONFIDENCE_WEIGHT = 0.45;
export const SELECTION_EVIDENCE_WEIGHT = 0.2;
export const SELECTION_RECENCY_WEIGHT = 0.2;
export const SELECTION_COMEBACK_WEIGHT = 0.15;

/**
 * Applied to a signal whose most recent verdict from its owner is "not_true".
 * A multiplier rather than an exclusion: the person may be wrong, the pattern
 * may return with new evidence, and a memory that silently drops whatever was
 * disputed is a memory that cannot be argued with. Disputed signals fight
 * uphill; they are not banished.
 */
export const SELECTION_DISPUTED_MULTIPLIER = 0.4;

/**
 * NO TWO VOICES ON THE BOARD SAYING ONE THING. Selection is score-ranked, and
 * a dominant theme can spend every slot restating itself — twelve sentences
 * about work is not a top of MIND. The ranked pool is re-ordered by greedy
 * maximal marginal relevance before the focus slice and the fill:
 *
 *   pick argmax  λ·(score/100) − (1−λ)·max cos'(candidate, picked)
 *
 * where cos' is cosine between signal vectors CENTERED on this profile's mean
 * signal vector (`meaning-distinctness.ts`). Raw cosine cannot do this job:
 * everything one person saves shares a direction (Waka's pool had a mean
 * pairwise cosine of 0.804, docs/goals/board-selection.md), so an absolute
 * raw bar prunes all or nothing. A candidate whose centered cosine to an
 * already-picked signal reaches the hard bar is held back, not merely pushed
 * down: a shorter list is preferable to filling slots with echoes. A held
 * signal stays in memory, untouched, and may still widen the pick to a
 * second save. A side of a contested pair is never held back, and a signal
 * with no current vector is never penalized.
 *
 * Below `SELECTION_CENTERING_MIN_POOL` vectors the mean is mostly the vectors
 * themselves, and the active Embedding2 policy says raw Embedding2 cosine does
 * not prune a reading (`reading.cosinePruning: false`), so a small pool keeps
 * its score order. Removed by accident on 2026-11-18 (1a74ead) with the
 * legacy embedding path; restored here by the algorithm audit of 2026-12-06
 * (P0-1).
 */
/** MMR's relevance weight against redundancy. */
export const SELECTION_MMR_LAMBDA = 0.7;
/** Centered cosine at which a candidate is held back as a restatement of a
    picked signal. A starting value, to be calibrated on labelled pairs. */
export const SELECTION_REDUNDANT_CENTERED_COSINE = 0.6;
/** Fewest standing vectors for which the profile mean is worth subtracting. */
export const SELECTION_CENTERING_MIN_POOL = 8;

/** Evidence count at which the support term saturates. */
export const SELECTION_EVIDENCE_SATURATION = 6;
/** Half-life of the recency term, in days, when no heat is given. */
export const SELECTION_RECENCY_HALF_LIFE_DAYS = 30;
/**
 * THE TIME AXIS LEADS TOP OF MIND (founder, 2026-12-06: "x axis should be
 * time and y axis should be magnitude"). The recency term is the pattern's
 * HEAT (`signal-trajectory.ts`): every save it rests on counts, halving on
 * the person's own clock, so three saves this week outrank one, and a
 * person who saves monthly is not read as having nothing on their mind.
 * Their own clock is read off this many of their newest saves.
 */
export const SELECTION_CLOCK_SAVES = 400;
/** When they saved, newest first, for how often they do. What was brought in is
    left out: a hundred notes from another app in one minute say nothing of it, and
    made everything else fade at the fastest clock there is (2026-12-29). */
export const savedHere = async (db: Pick<ReturnType<typeof getDb>, 'select'>, profileId: string): Promise<Date[]> => (await db.select({ at: inspirations.createdAt }).from(inspirations)
  .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), sql`${inspirations.arrivedVia} IS DISTINCT FROM 'import'`))
  .orderBy(desc(inspirations.createdAt)).limit(SELECTION_CLOCK_SAVES)).map(row => row.at);

/**
 * A signal that went quiet and then came back is more interesting than one
 * that never stopped: the return is the person's own attention re-landing on
 * something, which is exactly what a top of mind is for. The bonus needs a
 * real gap before it, and the return itself has to be recent — a comeback
 * from four months ago is just history.
 */
export const COMEBACK_MIN_DORMANT_DAYS = 21;
export const COMEBACK_SATURATION_DAYS = 90;
export const COMEBACK_MAX_RETURN_AGE_DAYS = 14;

/**
 * THE FLOOR: the top of mind shifts at most once a day.
 *
 * The founder's intended behavior (2026-08-31): inspirations shape the
 * artifact naturally, but the artifact holds still — a board that rewrites
 * itself three times over one active morning (observed live, 2026-08-30:
 * versions 1→3 in ninety seconds) is a ticker, not a top of mind. The floor
 * is queue arithmetic, never model behavior: a `signals_changed` refresh
 * that arrives while the latest CONTENT version (reason ≠ no_change) is
 * younger than this many hours is HELD — its row sleeps until the floor
 * opens, further enqueues collapse into it, and the signals keep accruing
 * underneath so the one shift that lands reads everything.
 *
 * `manual` refreshes never wait: the person's own "Read it again" and a
 * language change are the user moving the world, and the machine holds a
 * day while the person never does. A profile with no content version yet
 * has nothing to hold stable — the cold start is exempt.
 */
export const TOP_OF_MIND_MIN_SHIFT_HOURS = 24;

const SHIFT_FLOOR_MS = TOP_OF_MIND_MIN_SHIFT_HOURS * 60 * 60 * 1000;

export type ShiftFloorVerdict = { held: false } | { held: true; heldUntil: Date };

/** Pure: the rule alone, so the boundary can be tested without a database. */
export function assessShiftFloor(
  lastContentShiftAt: Date | null,
  now: Date,
): ShiftFloorVerdict {
  if (lastContentShiftAt === null) return { held: false };
  const opensAt = lastContentShiftAt.getTime() + SHIFT_FLOOR_MS;
  if (now.getTime() >= opensAt) return { held: false };
  return { held: true, heldUntil: new Date(opensAt) };
}

/**
 * Thrown by the refresh when the floor holds. The drain catches it and puts
 * the job back to sleep (pending, run_after = heldUntil, attempts untouched)
 * — a hold, not a failure, exactly as the model budget defers.
 */
export class ShiftFloorHeldError extends BackgroundJobHeldError {
  constructor(heldUntil: Date) {
    super(heldUntil, `top-of-mind shift floor holds until ${heldUntil.toISOString()}`, 'cadence');
    this.name = "ShiftFloorHeldError";
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Public surface
// ---------------------------------------------------------------------------

export interface RefreshTopOfMindInput {
  profileId: string;
  /** `all_read`: nothing is new, and they have read all of the live one (`new-from-old.ts`). */
  reason: "signals_changed" | "manual" | "all_read";
}

export interface TopOfMindRefreshDependencies {
  db?: WakaDb;
  modelProvider?: ModelProvider;
  now?: Date;
  /** Evaluation only. The live novelty gate failed; no route/worker enables it. */
  experimentalNoveltyReview?: boolean;
  /** false: write once, no candidate harness (a queue retry after a failed attempt). */
  harness?: boolean;
  /** false: no distant groups (phase 4); the refresh is exactly #550's. */
  distantGroups?: boolean;
  /** Tests only: how the distant pool is read (defaults to `loadDistantPool`). */
  distantPool?: typeof loadDistantPool;
  /** false: no pair is chosen for the lead; it is written as before 2026-12-26. */
  collision?: boolean;
  /** Tests only: how the candidate saves' vectors are read (defaults to `loadCollisionVectors`). */
  collisionVectors?: typeof loadCollisionVectors;
  /** Tests only: how the other order is worked out (defaults to `shadowChoice`). */
  shadowChoice?: typeof shadowChoice;
  /** Worker claim fence, inside the final transaction after input validation. */
  beforeCommit?: (tx: Pick<WakaTx, "select">) => Promise<void>;
  onPublished?: (tx: WakaTx, publication: { profileId: string; result: BackgroundJobResult }) => Promise<void>;
}

export interface TopOfMindRefreshResult {
  /** `kept`: asked for with nothing new, and there was no other pair to write from. No model was asked. */
  status: "versioned" | "nothing_to_synthesize" | "kept";
  topOfMindId: string | null;
  version: number;
  reason: TopOfMindRevisionReason | null;
  entryCount: number;
  /** Signals whose ids the model cited but the profile does not hold. */
  droppedCitations: number;
  /** Locked entries the model failed to reproduce byte-identically. */
  lockViolations: number;
}

interface SelectedSignal {
  id: string;
  statement: string;
  status: 'active' | 'emerging';
  confidence: number;
  evidenceCount: number;
  lastEvidenceAt: Date | null;
  score: number;
  /** the pattern's life in time, worded — see describeTimeShape */
  timeShape: string | null;
  /** open contested pairs whose other side is ALSO in this selection —
      the only ids the model may cite, so a one-sided mark never exists */
  contestedWithIds?: string[];
}

const TIME_SHAPE_MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * A pattern's life in time, said in words the synthesis can use — because
 * "top of MIND" is a claim about now, and the model was reading a bare
 * ISO timestamp per signal and could not tell a pattern that has held for a
 * year from one that appeared on Tuesday, or a comeback from a steady hum.
 * Deterministic arithmetic over the evidence dates; English tokens on
 * purpose (this is prompt-internal metadata — the Locale line governs what
 * the ARTIFACT speaks).
 */
export function describeTimeShape(evidenceAt: Date[], now: Date): string | null {
  if (evidenceAt.length === 0) return null;
  const times = evidenceAt.map((d) => d.getTime()).sort((a, b) => a - b);
  const first = times[0]!;
  const last = times[times.length - 1]!;
  const ageDays = Math.max(0, (now.getTime() - first) / TIME_SHAPE_MS_PER_DAY);
  const quietDays = Math.max(0, (now.getTime() - last) / TIME_SHAPE_MS_PER_DAY);

  const span = (days: number): string => {
    const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    if (days < 14) return unit(Math.max(1, Math.round(days)), "day");
    if (days < 60) return unit(Math.max(1, Math.round(days / 7)), "week");
    if (days < 400) return unit(Math.max(1, Math.round(days / 30)), "month");
    return "over a year";
  };

  if (ageDays < 7) return "new this week";

  /* a return: the latest evidence is fresh, and the gap it ended was long —
     the same dormancy bar the selection's comeback bonus uses */
  if (times.length >= 2 && quietDays <= COMEBACK_MAX_RETURN_AGE_DAYS) {
    const previous = times[times.length - 2]!;
    const gapDays = (last - previous) / TIME_SHAPE_MS_PER_DAY;
    if (gapDays >= COMEBACK_MIN_DORMANT_DAYS) {
      return `returning after ${span(gapDays)} quiet`;
    }
  }

  return `held for ${span(ageDays)}; last fed ${span(quietDays)} ago`;
}

export interface CarriedEntry {
  type: TopOfMindEntryType;
  body: string;
  belief: string | null;
  prompt: string | null;
  lockedAt: Date | null;
  pinnedAt: Date | null;
  dismissedAt: Date | null;
  sortOrder: number;
  citedSignalIds: string[];
  supportChanged?: boolean;
  /** The saves the sentence was written from, when code chose them (migration 0127). */
  groundSaveIds?: string[] | null;
  /** What the sentence does, in its writer's word. */
  does?: string | null;
  /** What the saves under it share, in one short line. */
  common?: string | null;
}

interface LiveArtifactSnapshot {
  id: string;
  version: number;
  entries: CarriedEntry[];
  storedEntries: CarriedEntry[];
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

/**
 * The dormancy-comeback bonus, in 0..1, computed from one signal's evidence
 * timestamps: how long the gap before the newest piece of evidence was, and
 * whether that return is recent enough to still be a return.
 */
export function computeComebackBonus(evidenceAt: Date[], now: Date): number {
  if (evidenceAt.length < 2) return 0;

  const times = evidenceAt.map((date) => date.getTime()).sort((a, b) => a - b);
  const last = times[times.length - 1]!;
  const previous = times[times.length - 2]!;

  const returnAgeDays = (now.getTime() - last) / MS_PER_DAY;
  if (returnAgeDays > COMEBACK_MAX_RETURN_AGE_DAYS) return 0;

  const dormantDays = (last - previous) / MS_PER_DAY;
  if (dormantDays < COMEBACK_MIN_DORMANT_DAYS) return 0;

  const span = COMEBACK_SATURATION_DAYS - COMEBACK_MIN_DORMANT_DAYS;
  return Math.min(1, (dormantDays - COMEBACK_MIN_DORMANT_DAYS) / span);
}

/** 0..100. Deterministic: same rows, same clock, same order, every time. */
export function computeSelectionScore(input: {
  confidence: number;
  evidenceCount: number;
  lastEvidenceAt: Date | null;
  comebackBonus: number;
  /** True when the owner's latest verdict on this signal is "not_true". */
  disputed?: boolean;
  /** True when the signal stood under a line of the reading the person said
      no to lately, and under none they accepted or corrected
      (`person-answers.ts`, SELECTION_REFUSED_LINE_MULTIPLIER). */
  refusedLine?: boolean;
  /** The pattern's heat on the person's clock; when given it is the recency
      term (SELECTION_CLOCK_SAVES), otherwise the newest save's age is. */
  heat?: number;
  now: Date;
}): number {
  const support = Math.min(1, input.evidenceCount / SELECTION_EVIDENCE_SATURATION);
  const quietDays = input.lastEvidenceAt
    ? Math.max(0, (input.now.getTime() - input.lastEvidenceAt.getTime()) / MS_PER_DAY)
    : Number.POSITIVE_INFINITY;
  const recency = input.heat !== undefined ? heatShare(input.heat)
    : Number.isFinite(quietDays) ? Math.pow(2, -quietDays / SELECTION_RECENCY_HALF_LIFE_DAYS) : 0;

  const score =
    SELECTION_CONFIDENCE_WEIGHT * input.confidence +
    SELECTION_EVIDENCE_WEIGHT * support * 100 +
    SELECTION_RECENCY_WEIGHT * recency * 100 +
    SELECTION_COMEBACK_WEIGHT * input.comebackBonus * 100;

  /* Two different answers, so they compound: a no to the signal itself, and
     a no to a sentence written from it. Both only lower; neither removes. */
  const damped = score * (input.disputed ? SELECTION_DISPUTED_MULTIPLIER : 1) * (input.refusedLine ? SELECTION_REFUSED_LINE_MULTIPLIER : 1);

  return Math.max(0, Math.min(100, damped));
}

/**
 * Below this many active signals, the selection reaches into `emerging` ones
 * to reach a small artifact. It exists for the cold start: a signal needs
 * three pieces of evidence to become active, and a new profile rarely says
 * the same thing three ways in its first sitting, so an active-only selection
 * leaves it staring at nothing. A handful of forming patterns *is* what
 * currently matters to someone who just arrived — shown tentatively, and
 * superseded the moment real patterns cross the bar.
 *
 * Established profiles also admit a bounded recent focus, but never a
 * single-observation emerging signal. Status is carried per signal so the
 * model does not weaken established patterns when one new interest arrives.
 */
export const TOP_OF_MIND_MIN_SIGNALS = 3;
export const TOP_OF_MIND_FOCUS_LIMIT = 3;
export const TOP_OF_MIND_FOCUS_DAYS = 14;
export const TOP_OF_MIND_EMERGING_MIN_EVIDENCE = 2;

interface SelectionOutcome {
  signals: SelectedSignal[];
  evidence: ReadonlyMap<string, ConfidenceEvidence[]>;
  /** All current standing disputes, including signals outside this pass. */
  contested: ReadonlyMap<string, readonly string[]>;
  /** True when the selection includes a still-forming interest. */
  provisional: boolean;
  /** Standing signal vectors as selection compared them (centered when the
      pool allowed). Read again by the board's distinctness measure. */
  vectors: PreparedVectors;
  /** Standing signals held back as restatements of a picked one. */
  redundant: number;
}

/**
 * The redundancy step of selection, pure: center the standing vectors, then
 * re-rank by MMR with the hard bar. Rows come back in MMR order; `redundant`
 * holds the restatements in the order they were met. Below the centering
 * pool the rows keep their incoming order and nothing is held back.
 *
 * Relevance is an input: by default the selection score over 100, so the
 * ranking terms above can change without touching the redundancy step.
 */
export function rankForDistinctSelection<T extends { id: string; score: number }>(
  rows: readonly T[],
  rawVectors: ReadonlyMap<string, readonly number[]>,
  essential: (row: T) => boolean = () => false,
  relevance: (row: T) => number = row => row.score / 100,
): { ranked: T[]; redundant: T[]; vectors: PreparedVectors } {
  // The mean is the pool's own: vectors of rows outside it never shift it.
  const ids = new Set(rows.map(row => row.id));
  const vectors = centerOnPoolMean(new Map([...rawVectors].filter(([id]) => ids.has(id))), SELECTION_CENTERING_MIN_POOL);
  if (vectors.basis !== 'centered') return { ranked: [...rows], redundant: [], vectors };
  const { ranked, redundant } = rerankForDistinctness(rows, vectors.byId, {
    lambda: SELECTION_MMR_LAMBDA,
    redundantCosine: SELECTION_REDUNDANT_CENTERED_COSINE,
    exempt: essential,
    relevance,
  });
  return { ranked, redundant, vectors };
}

async function selectSignals(
  db: WakaTx,
  profileId: string,
  now: Date,
  embeddingPolicy:EmbeddingIndexPolicy|undefined,
  readingBoundary:Date|undefined,
  refusedSignalIds: ReadonlySet<string> = new Set(),
): Promise<SelectionOutcome> {
  const readable = await db
    .select({
      id: signals.id,
      statement: signals.statement,
      status: signals.status,
      confidence: signals.confidence,
      lastEvidenceAt: signals.lastEvidenceAt,
    })
    .from(signals)
    .where(
      and(
        personalSignalReadable(profileId),
        inArray(signals.status, ["active", "emerging"]),
        // A locked statement with no support left is still the owner's text,
        // but it is not evidence of anything current, and the artifact is a
        // claim about what is current.
        isNull(signals.unsupportedAt),
      ),
    )
    .orderBy(desc(signals.confidence), desc(signals.lastEvidenceAt));

  /* A pattern that says one of the things WAKA leaves alone is not read from. */
  const rows = readable.filter(row => !saysTender(row.statement));
  if (rows.length === 0) return { signals: [], evidence: new Map(), provisional: false, contested:new Map(), vectors: { basis: 'raw', byId: new Map() }, redundant: 0 };

  const {witnesses:evidenceBySignal}=await loadSignalEvidence(db,profileId,rows.map(row=>row.id));
  const clock = await savedHere(db, profileId);
  const halfLifeDays = personalHalfLifeDays(clock);

  // The latest verdict per signal decides `disputed` — newest first, first
  // write wins per target. A later "true" therefore lifts an older "not_true",
  // which is what changing one's mind should do.
  const verdictRows = await db
    .select({
      targetId: feedback.targetId,
      value: feedback.value,
    })
    .from(feedback)
    .where(
      and(
        eq(feedback.profileId, profileId),
        eq(feedback.targetType, "signal"),
        feedbackWordingCurrent(),
        inArray(
          feedback.targetId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .orderBy(desc(feedback.createdAt));

  const latestVerdict = new Map<string, string>();
  for (const row of verdictRows) {
    if (!latestVerdict.has(row.targetId)) latestVerdict.set(row.targetId, row.value);
  }

  const scored = rows
    .map((row) => {
      const evidence = selectIndependentEvidence(evidenceBySignal.get(row.id) ?? []);
      const evidenceAt = evidence.map((item) => item.createdAt);
      // Live, not the stored snapshot: the snapshot was written the moment
      // evidence last landed — its decay term frozen at full — so ranking by
      // it would keep a signal that went quiet months ago scoring as if it
      // were still current. Time only passes for this signal if it passes
      // here, at read.
      const confidence = computeSignalConfidence(evidence, now, {
        affirmed: latestVerdict.get(row.id) === "true",
      });
      return {
        id: row.id,
        statement: row.statement,
        status: row.status,
        confidence,
        evidenceAt,
        evidenceCount: evidenceAt.length,
        lastEvidenceAt: row.lastEvidenceAt,
        score: computeSelectionScore({
          confidence,
          evidenceCount: evidenceAt.length,
          lastEvidenceAt: row.lastEvidenceAt,
          comebackBonus: computeComebackBonus(evidenceAt, now),
          disputed: latestVerdict.get(row.id) === "not_true",
          refusedLine: refusedSignalIds.has(row.id),
          heat: readTrajectory(evidenceAt, now, { halfLifeDays }).heat,
          now,
        }),
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const aRecency = a.lastEvidenceAt?.getTime() ?? 0;
      const bRecency = b.lastEvidenceAt?.getTime() ?? 0;
      if (bRecency !== aRecency) return bRecency - aRecency;
      // Ids as the last tiebreak so two identically-scored signals never
      // swap places between two runs over identical data.
      return a.id < b.id ? -1 : 1;
    });

  /* Open contested pairs, so the selection can keep both voices of a
     dispute together (goal: contested-speaks, 2026-08-31). Ordered for
     determinism — the pull below follows this order when one signal
     stands in several pairs. */
  const openPairs = await db
    .select({
      aSignalId: signalContradictions.aSignalId,
      bSignalId: signalContradictions.bSignalId,
    })
    .from(signalContradictions)
    .where(
      and(
        eq(signalContradictions.profileId, profileId),
        isNull(signalContradictions.resolvedAt),
      ),
    )
    .orderBy(asc(signalContradictions.createdAt), asc(signalContradictions.aSignalId));
  const opposing = new Map<string, string[]>();
  for (const pair of openPairs) {
    opposing.set(pair.aSignalId, [...(opposing.get(pair.aSignalId) ?? []), pair.bSignalId]);
    opposing.set(pair.bSignalId, [...(opposing.get(pair.bSignalId) ?? []), pair.aSignalId]);
  }

  const strip = (s: (typeof scored)[number], speaking: ReadonlySet<string>): SelectedSignal => {
    const contestedWithIds = (opposing.get(s.id) ?? []).filter((other) => speaking.has(other));
    return {
      id: s.id,
      statement: s.statement,
      status: s.status as 'active' | 'emerging',
      confidence: s.confidence,
      evidenceCount: s.evidenceCount,
      lastEvidenceAt: s.lastEvidenceAt,
      score: s.score,
      timeShape: describeTimeShape(s.evidenceAt, now),
      ...(contestedWithIds.length > 0 ? { contestedWithIds } : {}),
    };
  };

  /* the board's twelve slots are worth one bounded read of the standing
     vectors: jsonb rows, cosine in process, no model anywhere */
  const space = readableEmbeddingSpace(embeddingPolicy);
  const rawVectors = space ? await loadSignalVectors(db, profileId, scored, space) : new Map<string, number[]>();
  const distinct = rankForDistinctSelection(scored, rawVectors, row => opposing.has(row.id));
  const recentFocus = distinct.ranked.filter(row=>row.lastEvidenceAt !== null &&
    row.lastEvidenceAt.getTime()>=now.getTime()-TOP_OF_MIND_FOCUS_DAYS*MS_PER_DAY &&
    (row.status==='active'||row.evidenceCount>=TOP_OF_MIND_EMERGING_MIN_EVIDENCE))
    .sort((a,b)=>(b.lastEvidenceAt?.getTime()??0)-(a.lastEvidenceAt?.getTime()??0)||b.score-a.score||a.id.localeCompare(b.id));
  const focusLimit=embeddingCandidateRules(embeddingPolicy)?.reading.maxFocus??TOP_OF_MIND_FOCUS_LIMIT;
  let focus = recentFocus.slice(0, focusLimit);
  if (readingBoundary && focus.length > 0) {
    const candidates = recentFocus.slice(0, TOP_OF_MIND_SIGNAL_LIMIT)
      .filter(row => latestVerdict.get(row.id) !== 'not_true' && !opposing.has(row.id));
    const growing = candidates.find(candidate => hasNewIndependentSaves(evidenceBySignal.get(candidate.id) ?? [], readingBoundary, now));
    if (growing) focus = [growing, ...focus.filter(row => row.id !== growing.id)].slice(0, focusLimit);
  }
  const originSavedAt = new Map<string, number>();
  for (const item of [...evidenceBySignal.values()].flat()) {
    if (!item.material) continue;
    for (const id of item.lineage?.originIds ?? []) originSavedAt.set(id, item.material.originAt.getTime());
  }
  const chosen = chooseSelection(
    distinct.ranked.filter((s) => s.status === "active"),
    distinct.ranked.filter((s) => s.status === "emerging"),
    focus,
    embeddingPolicy,
    row => [...new Set((evidenceBySignal.get(row.id) ?? []).flatMap(item => item.lineage?.originIds ?? []))],
    row => opposing.has(row.id),
    { active: distinct.redundant.filter((s) => s.status === "active"),
      emerging: distinct.redundant.filter((s) => s.status === "emerging") },
    id => originSavedAt.get(id),
  );

  const finalList = keepContestedTogether(
    chosen.signals,
    new Map(scored.map((s) => [s.id, s])),
    opposing,
  );
  const inList = new Set(finalList.map((s) => s.id));

  const standingIds=new Set(scored.map(row=>row.id));
  const standingContested=new Map([...opposing].filter(([id])=>standingIds.has(id)).map(([id,partners])=>[id,partners.filter(partner=>standingIds.has(partner))]));
  return { signals: finalList.map((s) => strip(s, inList)), evidence: evidenceBySignal, provisional: chosen.provisional, contested:standingContested,
    vectors: distinct.vectors, redundant: distinct.redundant.length };
}

/** Prefer at most one growing signal within the existing focus budget.
 * Review replies remain useful evidence in the ordinary score. Their linked
 * origins can rule out duplicate saves but cannot make an old capture new. */
function hasNewIndependentSaves(evidence: readonly ConfidenceEvidence[], boundary: Date, now: Date): boolean {
  type Origin = { id: string; at: number; keys: string[] };
  const firstByKey = new Map<string, Origin>();
  const recentDirect = new Map<string, Origin>();
  for (const { lineage, material } of evidence) {
    if (!lineage || !material || !material.growthKeys.length || material.originAt > now) continue;
    for (const id of lineage.originIds) {
      const origin = { id, at: material.originAt.getTime(), keys: material.growthKeys };
      for (const key of origin.keys) {
        const first = firstByKey.get(key);
        if (!first || origin.at < first.at || (origin.at === first.at && id < first.id)) firstByKey.set(key, origin);
      }
      if (lineage.kind === 'inspiration' && material.originAt > boundary) recentDirect.set(id, origin);
    }
  }
  let growth = 0;
  for (const origin of recentDirect.values()) {
    if (origin.keys.every(key => firstByKey.get(key)?.id === origin.id) && ++growth === 2) return true;
  }
  return false;
}

/** Batch the current original material for selected and carried citations.
 * Synthesis reads signals; publication review reads bounded original excerpts.
 * Ownership predicates and the generation revision fence cover every read. */
async function loadReadingQualityContext(db: WakaTx, profileId: string,
  locale: TopOfMindQualityContext['locale'], selection: SelectionOutcome,
  current: LiveArtifactSnapshot | null): Promise<TopOfMindQualityContext> {
  const signalIds = new Set([...selection.signals.map(row => row.id),
    ...(current?.entries.flatMap(entry => entry.citedSignalIds) ?? [])]);
  const signalOrigins = new Map([...signalIds].map(id => [id,
    [...new Set((selection.evidence.get(id) ?? []).flatMap(row => row.lineage?.originIds ?? []))]]));
  const ids = [...new Set([...signalOrigins.values()].flat())];
  const sourceTexts = new Map<string, string[]>();
  if (!ids.length) return { locale, signalOrigins, sourceTexts, materials: new Map() };
  // One read of the saves serves the writer, the judge and the reviewer:
  // the same owned, memory-included rows the checks fingerprint. One WAKA
  // leaves alone (`tender.ts`) is not among them, nor is it an origin here.
  const materials = await loadLiftableRead(db, profileId, ids);
  for (const [id, origins] of signalOrigins) signalOrigins.set(id, origins.filter(origin => materials.has(origin)));
  for (const [id, material] of materials) sourceTexts.set(id, saveSourceTexts(material));
  return { locale, signalOrigins, sourceTexts, materials };
}

/** The writer's view of the material: at most this many saves per refresh. */
export const TOP_OF_MIND_SAVE_LIMIT = 24;
/** And at most this many characters of each, rendered by `renderSaveMaterial`. */
export const TOP_OF_MIND_SAVE_CHARS = 400;

/**
 * Which saves the reading writer reads. Signals take turns, strongest first,
 * so every selected signal brings its material before any one signal brings
 * more; within a signal, the save behind the most selected signals comes
 * first, then the newest. A re-saved copy of the same material is read once.
 * Shown newest first, each with the signals it supports.
 */
export function chooseReadingSaves(
  selectedSignals: ReadonlyArray<{ id: string }>,
  context: Pick<TopOfMindQualityContext, 'signalOrigins' | 'sourceTexts' | 'materials'>,
  limit = TOP_OF_MIND_SAVE_LIMIT,
  chars = TOP_OF_MIND_SAVE_CHARS,
  /** Read first, within `limit`: the distant groups' saves, then the time spans'. */
  reserved: readonly string[] = [],
): NonNullable<TopOfMindSynthesisInput['saves']> {
  return renderReadingSaves(chooseReadingSaveIds(selectedSignals, context, limit, reserved), context, chars);
}

interface ReadingSaveIds { ids: string[]; cites: ReadonlyMap<string, string[]> }

/** `chooseReadingSaves` without rendering: which saves, newest first, and the signals behind each. */
export function chooseReadingSaveIds(
  selectedSignals: ReadonlyArray<{ id: string }>,
  context: Pick<TopOfMindQualityContext, 'signalOrigins' | 'sourceTexts' | 'materials'>,
  limit = TOP_OF_MIND_SAVE_LIMIT,
  reserved: readonly string[] = [],
): ReadingSaveIds {
  const materials = context.materials ?? new Map();
  const cites = new Map<string, string[]>();
  const queues = selectedSignals.map(signal => {
    const ids = [...new Set(context.signalOrigins.get(signal.id) ?? [])].filter(id => materials.has(id));
    for (const id of ids) cites.set(id, [...(cites.get(id) ?? []), signal.id]);
    return ids;
  });
  const newest = (a: string, b: string) => materials.get(b)!.createdAt.getTime() - materials.get(a)!.createdAt.getTime() || a.localeCompare(b);
  for (const queue of queues) queue.sort((a, b) => cites.get(b)!.length - cites.get(a)!.length || newest(a, b));
  const chosen: string[] = [];
  const prints = new Set<string>();
  for (const id of reserved) {
    if (chosen.length >= limit || !cites.has(id) || chosen.includes(id)) continue;
    const print = readingSourceFingerprint(context.sourceTexts.get(id) ?? []) ?? `save:${id}`;
    if (prints.has(print)) continue;
    prints.add(print); chosen.push(id);
  }
  /* #550's guarantee holds with reserves: a reserved save counts as its
     signals' save for that round, so a signal a reserve already covers
     skips the round, and every signal gets one save before any gets a
     second. With nothing reserved this is #550's loop exactly. */
  const taken = queues.map(queue => queue.filter(id => chosen.includes(id)).length);
  for (let round = 0; chosen.length < limit && queues.some(queue => queue.length); round++) {
    for (const [index, queue] of queues.entries()) {
      if (taken[index]! > round) continue;
      taken[index]!++;
      while (queue.length) {
        const id = queue.shift()!;
        const print = readingSourceFingerprint(context.sourceTexts.get(id) ?? []) ?? `save:${id}`;
        if (chosen.includes(id) || prints.has(print)) continue;
        prints.add(print); chosen.push(id); break;
      }
      if (chosen.length >= limit) break;
    }
  }
  return { ids: chosen.sort(newest), cites };
}

function renderReadingSaves(chosen: ReadingSaveIds, context: Pick<TopOfMindQualityContext, 'materials'>, chars: number): NonNullable<TopOfMindSynthesisInput['saves']> {
  const materials = context.materials ?? new Map();
  return chosen.ids.map(id => ({ id, savedAt: materials.get(id)!.createdAt, signalIds: chosen.cites.get(id)!,
    material: renderSaveMaterial(materials.get(id)!, chars) }));
}

/** At most this many of the writer's saves are reserved for distant groups. */
export const DISTANT_SAVE_LIMIT = 10;
/** Groups the selector may propose before citing; at most `DISTANT_GROUP_LIMIT` are offered. */
export const DISTANT_CANDIDATE_LIMIT = 12;
/** A signal whose saves span at least this many days shows its earliest and latest. */
export const TIME_SPAN_MIN_DAYS = 60;
/** At most this many of the writer's saves are reserved for those earliest and latest saves. */
export const TIME_SPAN_SAVE_LIMIT = 4;

const NO_GROUPS: { groups: CitedDistantGroup[] } = { groups: [] };

/**
 * Distant groups are an addition, never a dependency: any error reading the
 * pool or choosing groups falls back to no groups (#550's path), inside a
 * savepoint so a failed query cannot abort the snapshot. Only the error's
 * name is logged.
 */
async function findDistantGroupsOrNone(db: WakaTx, profileId: string, selection: SelectionOutcome,
  policy: EmbeddingIndexPolicy | undefined, readPool: typeof loadDistantPool, known: ReadonlyMap<string, SaveMaterial>): Promise<{ groups: CitedDistantGroup[] }> {
  try {
    return await db.transaction(savepoint => findDistantGroups(savepoint as unknown as WakaTx, profileId, selection, policy, readPool, known));
  } catch (error) {
    console.warn('[top-of-mind] distant groups unavailable', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }));
    return NO_GROUPS;
  }
}

/**
 * DISTANT SAVES THAT MEET, for one refresh: the CANDIDATE groups. Reads the
 * newest saves as text only (bounded; a save the refresh already read is not
 * read again), finds up to `DISTANT_CANDIDATE_LIMIT` groups among saves the
 * SELECTED signals cover, and cites each through those signals. Nothing
 * outside the selection is ever brought in, so a later refresh holds a
 * reading built on a group exactly as #550 holds any citation. Which
 * candidates are offered (at most `DISTANT_GROUP_LIMIT`, within
 * `DISTANT_SAVE_LIMIT` saves, never the same material twice, the next ones
 * standing in when one drops) is decided against the writer's saves by
 * `planReaderSaves`. No model call.
 */
async function findDistantGroups(db: WakaTx, profileId: string, selection: SelectionOutcome,
  policy: EmbeddingIndexPolicy | undefined, readPool: typeof loadDistantPool, known: ReadonlyMap<string, SaveMaterial>): Promise<{ groups: CitedDistantGroup[] }> {
  const covered = new Map<string, string[]>();
  for (const row of selection.signals) {
    for (const id of new Set((selection.evidence.get(row.id) ?? []).flatMap(item => item.lineage?.originIds ?? []))) {
      const list = covered.get(id);
      if (list) list.push(row.id); else covered.set(id, [row.id]);
    }
  }
  // Vectors are read only for saves a selected signal covers; the rest count
  // only toward how rare a hook is.
  const pool = await readPool(db, profileId, policy, undefined, new Set(covered.keys()), known);
  const candidates = selectDistantGroups(pool.saves.map(save => ({ ...save, signalIds: covered.get(save.id) ?? [] })),
    { limit: DISTANT_CANDIDATE_LIMIT });
  return { groups: citeDistantGroups(candidates, covered).groups };
}

/** A signal's earliest and latest save, when they are `TIME_SPAN_MIN_DAYS` or more apart. */
export function signalSpanEnds(origins: readonly string[], materials: ReadonlyMap<string, SaveMaterial>): { first: SaveMaterial; last: SaveMaterial; months: boolean } | null {
  const saves = [...new Set(origins)].flatMap(id => materials.has(id) ? [materials.get(id)!] : [])
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  if (!saves.length) return null;
  const first = saves[0]!, last = saves[saves.length - 1]!;
  return { first, last, months: last.createdAt.getTime() - first.createdAt.getTime() >= TIME_SPAN_MIN_DAYS * MS_PER_DAY };
}

/**
 * ACROSS TIME: a signal's earliest and latest save, when they are months
 * apart and both are among the saves the writer reads (reserved inside the
 * same budget, `TIME_SPAN_SAVE_LIMIT`). The judge reads the same saves, so a
 * change named from them is evidenced.
 */
export function describeSignalSpan(origins: readonly string[], materials: ReadonlyMap<string, SaveMaterial>,
  shown: ReadonlySet<string>): TopOfMindSynthesisSignal['span'] {
  const ends = signalSpanEnds(origins, materials);
  // Only a span of months, with both ends among the saves read: never a
  // same-day or same-week pair dressed as a change.
  if (!ends?.months || !shown.has(ends.first.id) || !shown.has(ends.last.id)) return undefined;
  return { firstSavedAt: ends.first.createdAt, latestSavedAt: ends.last.createdAt, early: { saveId: ends.first.id }, recent: { saveId: ends.last.id } };
}

/** The earliest and latest saves of the strongest signals whose saves span months, at most `limit`. */
export function reserveSpanSaves(signalIds: readonly string[], origins: ReadonlyMap<string, readonly string[]>,
  materials: ReadonlyMap<string, SaveMaterial>, taken: readonly string[], limit = TIME_SPAN_SAVE_LIMIT): string[] {
  const out: string[] = [];
  for (const id of signalIds) {
    const ends = signalSpanEnds(origins.get(id) ?? [], materials);
    if (!ends?.months) continue;
    const added = [ends.first.id, ends.last.id].filter(save => !taken.includes(save) && !out.includes(save));
    if (out.length + added.length > limit) continue;
    out.push(...added);
  }
  return out;
}

/**
 * THE WRITER'S SAVES WHEN GROUPS ARE OFFERED, and which candidates are
 * offered. Candidates are taken strongest first, at most
 * `DISTANT_GROUP_LIMIT` within `DISTANT_SAVE_LIMIT` saves, never a save whose
 * material another offered save already carries (the reader's own
 * fingerprint). Their saves, then (when the change draft runs) the time
 * spans', are read first within the same budget, and the offer is what was
 * read:
 *   - a group whose saves did not all make it is dropped, and the next
 *     candidate may stand in;
 *   - every selected signal #550 would give a save must still get one: if
 *     the reserves crowd one out, the span reserves go first, then the
 *     lowest-ranked offered group (a later candidate may stand in), until
 *     it holds.
 * Saves are chosen by id throughout; only the final set is rendered. With
 * no group offered the writer reads exactly #550's saves (spans are coupled
 * to groups).
 */
export function planReaderSaves(selected: ReadonlyArray<{ id: string }>,
  quality: Pick<TopOfMindQualityContext, 'signalOrigins' | 'sourceTexts' | 'materials'>,
  candidates: readonly CitedDistantGroup[], spansRun: boolean, limit = TOP_OF_MIND_SAVE_LIMIT, chars = TOP_OF_MIND_SAVE_CHARS,
): { saves: NonNullable<TopOfMindSynthesisInput['saves']>; groups: CitedDistantGroup[]; spans: boolean } {
  const baseline = chooseReadingSaveIds(selected, quality, limit);
  const coveredBy = (chosen: ReadingSaveIds) => new Set(chosen.ids.flatMap(id => chosen.cites.get(id) ?? []));
  const needed = coveredBy(baseline);
  const printOf = (id: string) => readingSourceFingerprint(quality.sourceTexts.get(id) ?? []) ?? `save:${id}`;
  const take = (pool: readonly CitedDistantGroup[]) => {
    const offered: CitedDistantGroup[] = [];
    const saves: string[] = [];
    const prints = new Map<string, string>();
    for (const group of pool) {
      if (offered.length >= DISTANT_GROUP_LIMIT) break;
      const added = group.saveIds.filter(id => !saves.includes(id));
      if (saves.length + added.length > DISTANT_SAVE_LIMIT) continue;
      const own = group.saveIds.map(id => [id, printOf(id)] as const);
      if (own.some(([id, print]) => (prints.has(print) && prints.get(print) !== id) ||
        own.some(([other, otherPrint]) => other !== id && otherPrint === print))) continue;
      for (const [id, print] of own) prints.set(print, id);
      offered.push(group); saves.push(...added);
    }
    return { offered, saves };
  };
  let pool = [...candidates];
  let withSpans = spansRun;
  for (;;) {
    const { offered, saves: groupSaves } = take(pool);
    if (!offered.length) break;
    const spanSaves = withSpans
      ? reserveSpanSaves(selected.map(row => row.id), quality.signalOrigins, quality.materials ?? new Map(), groupSaves) : [];
    const chosen = chooseReadingSaveIds(selected, quality, limit, [...groupSaves, ...spanSaves]);
    const read = new Set(chosen.ids);
    const unread = offered.filter(group => !group.saveIds.every(id => read.has(id)));
    if (unread.length) { pool = pool.filter(group => !unread.includes(group)); continue; }
    const covered = coveredBy(chosen);
    // Spans are on whenever they ran: a span's saves may already be a group's.
    if ([...needed].every(id => covered.has(id))) return { saves: renderReadingSaves(chosen, quality, chars), groups: offered, spans: withSpans };
    if (withSpans && spanSaves.length) { withSpans = false; continue; }
    const lowest = offered[offered.length - 1]!;
    pool = pool.filter(group => group !== lowest);
  }
  return { saves: renderReadingSaves(baseline, quality, chars), groups: [], spans: false };
}

/**
 * A TENSION NEEDS BOTH VOICES. When a chosen signal stands in an open
 * contested pair whose other side is standing (in `standing`) but was not
 * chosen, the partner is pulled in behind it — the list may exceed the
 * twelve slots by the pulled few, which is the honest trade: delivering one
 * side of a dispute as if it were alone is the machine quietly arbitrating,
 * and the machine never arbitrates. A partner that is not standing at all
 * (retired, unsupported) cannot speak, and its pair stays dormant for this
 * pass. Deliberately not transitive: a pulled partner's OWN other pairs are
 * not chased — the walk covers what the chosen set stands in, and stops.
 */
export function keepContestedTogether<T extends { id: string }>(
  chosen: readonly T[],
  standing: ReadonlyMap<string, T>,
  opposing: ReadonlyMap<string, readonly string[]>,
): T[] {
  const finalList = [...chosen];
  const inList = new Set(finalList.map((s) => s.id));
  for (const signal of chosen) {
    for (const other of opposing.get(signal.id) ?? []) {
      if (inList.has(other)) continue;
      const partner = standing.get(other);
      if (partner) {
        finalList.push(partner);
        inList.add(other);
      }
    }
  }
  return finalList;
}

/**
 * The cold-start rule, isolated from the database so it can be reasoned about
 * directly. Both lists arrive already ranked, strongest first.
 *
 * The caller supplies at most three recent focuses with current support,
 * already freed of restatements by `rankForDistinctSelection`. They lead;
 * ranked patterns fill the remaining slots in that same distinct order.
 * Cold-start backfill still permits a first tentative read from one save.
 */
export function chooseSelection<T>(
  active: T[],
  emerging: T[],
  recentFocus: T[] = [],
  embeddingPolicy?:EmbeddingIndexPolicy,
  originsOf?: (row: T) => readonly string[],
  /** Rows that must keep their slot: a side of a standing contested pair. */
  essential?: (row: T) => boolean,
  /** Rows held back as restatements: never a slot of their own, but they
      may still widen a pick that rests on fewer than two saves. */
  held: { active: T[]; emerging: T[] } = { active: [], emerging: [] },
  /** When a save was made, by origin id: lets the widening reach a second sitting. */
  savedAt?: (originId: string) => number | undefined,
): { signals: T[]; provisional: boolean } {
  const rules=embeddingCandidateRules(embeddingPolicy)?.reading;
  const max=rules?.maxSignals??TOP_OF_MIND_SIGNAL_LIMIT;
  const focus=recentFocus.slice(0,rules?.maxFocus??TOP_OF_MIND_FOCUS_LIMIT);
  const primary=[...focus,...active.filter(row=>!focus.includes(row))].slice(0,max);
  const backfill=emerging.filter(row=>!primary.includes(row)).slice(0,Math.max(0,TOP_OF_MIND_MIN_SIGNALS-primary.length));
  const selected=[...primary,...backfill];
  /* TWO SAVES OR NO READING (2026-11-28). Three signals drawn from one save
     filled the cold-start floor, and a reading needs two different saves, so
     nothing was written while a second save sat unread. When the pick covers
     fewer than two saves and another standing signal would add one, it takes
     the last non-essential slot, or a new one under the cap. A focus or a side
     of a contested pair never gives way; with no such slot at the cap, the
     pick stays as it is. Emerging signals widen only a cold start, the same
     rule as the backfill above. */
  /* TWO SITTINGS (2026-12-19). A reading also needs two sittings, so a pick
     drawn wholly from tonight's saves reaches, by the same one slot, for a
     signal from another day; failing that it widens to a second save as before. */
  if(originsOf){
    const covered=new Set(selected.flatMap(row=>originsOf(row)));
    const ready=(ids:ReadonlySet<string>)=>ids.size>=2&&(!savedAt||
      countSittings([...ids].flatMap(id=>{const at=savedAt(id);return at===undefined?[]:[at];}))>=2);
    if(!ready(covered)){
      const cold=primary.length<TOP_OF_MIND_MIN_SIGNALS;
      const pool=[...active,...(cold?emerging:[]),...held.active,...(cold?held.emerging:[])].filter(row=>!selected.includes(row));
      const widen=pool.find(row=>ready(new Set([...covered,...originsOf(row)])))??
        (covered.size<2?pool.find(row=>originsOf(row).some(id=>!covered.has(id))):undefined);
      if(widen){
        if(selected.length<max)selected.push(widen);
        else{
          const slot=selected.map((row,index)=>({row,index})).reverse()
            .find(({row})=>!focus.includes(row)&&!(essential?.(row)??false));
          if(slot)selected[slot.index]=widen;
        }
      }
    }
  }
  return {signals:selected,provisional:selected.some(row=>emerging.includes(row)||held.emerging.includes(row))};
}

// ---------------------------------------------------------------------------
// Reading the live artifact
// ---------------------------------------------------------------------------

async function loadLiveArtifact(
  db: WakaDb | WakaTx,
  profileId: string,
): Promise<LiveArtifactSnapshot | null> {
  const [artifact] = await db
    .select({ id: topOfMinds.id, version: topOfMinds.version })
    .from(topOfMinds)
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, "live")))
    .limit(1);
  if (!artifact) return null;

  const entryRows = await db
    .select()
    .from(topOfMindEntries)
    .where(eq(topOfMindEntries.topOfMindId, artifact.id))
    .orderBy(asc(topOfMindEntries.sortOrder));

  const citationRows =
    entryRows.length === 0
      ? []
      : await db
          .select({
            entryId: topOfMindEntrySignals.entryId,
            signalId: topOfMindEntrySignals.signalId,
          })
          .from(topOfMindEntrySignals)
          .where(
            inArray(
              topOfMindEntrySignals.entryId,
              entryRows.map((row) => row.id),
            ),
          );

  const citationsByEntry = new Map<string, string[]>();
  for (const row of citationRows) {
    if (row.signalId === null) continue;
    const bucket = citationsByEntry.get(row.entryId);
    if (bucket) bucket.push(row.signalId);
    else citationsByEntry.set(row.entryId, [row.signalId]);
  }

  const asCarried = (row: typeof entryRows[number] & { supportChanged?: boolean }): CarriedEntry => ({
      type: row.type,
      body: row.body,
      belief: row.belief,
      prompt: row.prompt,
      lockedAt: row.lockedAt,
      pinnedAt: row.pinnedAt,
      dismissedAt: row.dismissedAt,
      sortOrder: row.sortOrder,
      citedSignalIds: citationsByEntry.get(row.id) ?? [],
      supportChanged: row.supportChanged,
      groundSaveIds: Array.isArray(row.groundSaveIds) ? row.groundSaveIds : null,
      does: row.does,
      common: row.common,
  });
  const projected = await projectPersonalEntries(db, profileId, entryRows);
  return {
    id: artifact.id,
    version: artifact.version,
    entries: projected.entries.map(asCarried),
    storedEntries: entryRows.map(asCarried),
  };
}

/** Locked, pinned, and dismissed are the three ways a human touched an entry. */
function isHumanTouched(entry: Pick<CarriedEntry, 'lockedAt' | 'pinnedAt' | 'dismissedAt'>): boolean {
  return entry.lockedAt !== null || entry.pinnedAt !== null || entry.dismissedAt !== null;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

interface ValidationOutcome {
  entries: TopOfMindSynthesisEntry[];
  droppedCitations: number;
}

function contestedEntryAllowed(entry: {type:TopOfMindEntryType;belief?:string|null;citedSignalIds:string[]},
  contested: ReadonlyMap<string, readonly string[]>) {
  const partners=entry.citedSignalIds.flatMap(id=>contested.get(id)??[]);
  return !partners.length||(entry.type==='tension'&&partners.every(id=>entry.citedSignalIds.includes(id)));
}

/** The optional belief slot must not introduce a second, stronger claim.
 * Keep a repeated body or exact cited statement; human fields bypass this. */
function machineBelief(entry:{body:string;belief?:string|null;citedSignalIds:string[]},statements:ReadonlyMap<string,string>){
  if(!entry.belief)return undefined;
  return entry.belief===entry.body||entry.citedSignalIds.some(id=>statements.get(id)===entry.belief)?entry.belief:undefined;
}

function contestedCarryAllowed(entry:{type:TopOfMindEntryType;citedSignalIds:string[]},contested:ReadonlyMap<string,readonly string[]>){
  const disputed=entry.citedSignalIds.some(id=>contested.get(id)?.length);
  // A carried tension may describe one direct pair in a larger graph, but
  // never carry a single disputed voice as a settled pattern.
  return !disputed||(entry.type==='tension'&&entry.citedSignalIds.some(id=>contested.get(id)?.some(partner=>entry.citedSignalIds.includes(partner))));
}

/**
 * Keep only what the database can vouch for: citations that name a signal
 * this profile actually offered. A failed citation rejects the entire entry;
 * no partial claim is salvaged by trimming its references.
 */
export function validateSynthesizedEntries(
  entries: TopOfMindSynthesisEntry[],
  knownSignalIds: Set<string>,
  contested: ReadonlyMap<string, readonly string[]> = new Map(),
  statements?: ReadonlyMap<string,string>,
  onRejected?: (index: number, reason: 'no_owned_citations' | 'invalid_citations' | 'unresolved_conflict') => void,
): ValidationOutcome {
  let droppedCitations = 0;
  const validated: TopOfMindSynthesisEntry[] = [];

  for (const [index, entry] of entries.entries()) {
    const cited = entry.citedSignalIds.filter((id) => {
      if (knownSignalIds.has(id)) return true;
      droppedCitations += 1;
      return false;
    });
    if (cited.length === 0) { onRejected?.(index, 'no_owned_citations'); continue; }
    if (cited.length !== entry.citedSignalIds.length) { onRejected?.(index, 'invalid_citations'); continue; }
    if(!contestedEntryAllowed({...entry,citedSignalIds:cited},contested)) { onRejected?.(index, 'unresolved_conflict'); continue; }
    const belief=cited.some(id=>contested.get(id)?.length)?undefined:statements?machineBelief({...entry,citedSignalIds:cited},statements):entry.belief;
    validated.push({ ...entry, belief, citedSignalIds: [...new Set(cited)] });
  }

  return { entries: validated, droppedCitations };
}

/**
 * Did the model return every locked entry unchanged? The answer does not
 * change what gets written — locked entries are copied from storage either
 * way — but a model that quietly rewrites a person's own words is a fact
 * worth seeing in the logs before it is a fact worth seeing in the product.
 */
export function countLockViolations(
  lockedEntries: CarriedEntry[],
  returned: TopOfMindSynthesisEntry[],
): number {
  const returnedBodies = new Set(returned.map((entry) => entry.body));
  return lockedEntries.filter((entry) => !returnedBodies.has(entry.body)).length;
}

// ---------------------------------------------------------------------------
// Versioning
// ---------------------------------------------------------------------------

export interface PersistedEntry {
  type: TopOfMindEntryType;
  body: string;
  belief: string | null;
  prompt: string | null;
  lockedAt: Date | null;
  pinnedAt: Date | null;
  dismissedAt: Date | null;
  citedSignalIds: string[];
  /** The saves the sentence was written from; null when no choice was made. */
  groundSaveIds?: string[] | null;
  /** What the sentence does, in its writer's word; null once the person has rewritten it. */
  does?: string | null;
  /** What the saves under it share, in one short line. */
  common?: string | null;
}

const entryWordingKey = (body: string) => body.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ').replace(/[.!?。！？]+$/u, '');

/** Keep human choices verbatim, including deliberate duplicates. Machine
 * echoes and cosmetic variants of kept/dismissed wording add nothing new. */
function deduplicateMachineEntries(entries: PersistedEntry[]): PersistedEntry[] {
  const seen = new Set(entries.filter(isHumanTouched).map(entry => entryWordingKey(entry.body)));
  return entries.filter(entry => {
    if (isHumanTouched(entry)) return true;
    const key = entryWordingKey(entry.body);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

/**
 * The order a reader meets the artifact in:
 *   pinned, then locked, then a lead held by the person's yes, then what
 *   the model wrote, then dismissed.
 *
 * Pinned first because pinning is the owner saying "keep this where I can see
 * it". Dismissed last because they are carried only so a dismissal survives
 * the next regeneration; every read path filters them out by default.
 */
export function assembleEntries(input: {
  carried: CarriedEntry[];
  generated: TopOfMindSynthesisEntry[];
  /** Wordings of machine entries this run keeps exactly as they stand: the
   * lead the person said yes to (`acceptedLeadHold`). They keep their place
   * ahead of anything newly written, with their own citations. */
  held?: ReadonlySet<string>;
}): PersistedEntry[] {
  const humanTouched = input.carried.filter(isHumanTouched);
  const heldMachine = input.held?.size ? input.carried.filter(entry => !isHumanTouched(entry) && input.held!.has(entry.body)) : [];
  const carriedBodies = new Set([...humanTouched, ...heldMachine].map((entry) => entry.body));

  const bySortOrder = (a: CarriedEntry, b: CarriedEntry) => a.sortOrder - b.sortOrder;
  const toPersisted = (entry: CarriedEntry): PersistedEntry => ({
    type: entry.type,
    body: entry.body,
    belief: entry.belief,
    prompt: entry.prompt,
    lockedAt: entry.lockedAt,
    pinnedAt: entry.pinnedAt,
    dismissedAt: entry.dismissedAt,
    does: entry.does ?? null,
    common: entry.common ?? null,
    // Reground exact kept words only when this pass supplied fresh valid
    // citations. Never rewrite them to fit a new machine interpretation.
    citedSignalIds: entry.supportChanged
      ? input.generated.find((candidate) => candidate.body === entry.body && candidate.type === entry.type && candidate.citedSignalIds.length > 0)?.citedSignalIds ?? entry.citedSignalIds
      : entry.citedSignalIds,
  });

  const pinned = humanTouched
    .filter((entry) => entry.pinnedAt !== null && entry.dismissedAt === null)
    .sort(bySortOrder)
    .map(toPersisted);
  const locked = humanTouched
    .filter(
      (entry) =>
        entry.lockedAt !== null && entry.pinnedAt === null && entry.dismissedAt === null,
    )
    .sort(bySortOrder)
    .map(toPersisted);
  const dismissed = humanTouched
    .filter((entry) => entry.dismissedAt !== null)
    .sort(bySortOrder)
    .map(toPersisted);

  const generated = input.generated
    // The model was asked to reproduce locked entries; those copies are
    // redundant with the verbatim ones, and a dismissed body coming back is
    // the regeneration re-proposing something the owner already refused.
    .filter((entry) => !carriedBodies.has(entry.body))
    .map<PersistedEntry>((entry) => ({
      type: entry.type,
      body: entry.body,
      belief: entry.belief ?? null,
      prompt: entry.prompt ?? null,
      lockedAt: null,
      pinnedAt: null,
      dismissedAt: null,
      citedSignalIds: entry.citedSignalIds,
      does: entry.does ?? null,
    }));

  const held = [...heldMachine].sort(bySortOrder).map(toPersisted);

  return deduplicateMachineEntries([...pinned, ...locked, ...held, ...generated, ...dismissed]);
}

/**
 * Same entries, same order, same citations — nothing for a reader to notice.
 *
 * Dismissed entries are excluded from the comparison because they are
 * excluded from every read: they ride along so a dismissal survives the next
 * regeneration, and where they sit in the list is not something anyone sees.
 */
export function isUnchanged(previous: CarriedEntry[], next: PersistedEntry[]): boolean {
  const before = [...previous]
    .filter((entry) => entry.dismissedAt === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const after = next.filter((entry) => entry.dismissedAt === null);
  if (before.length !== after.length) return false;

  // Citations compared as sets, not sequences: the carried order comes from a
  // query with no ORDER BY and the generated order from the model, so the same
  // citations arriving shuffled would otherwise read as a change and mislabel
  // a genuine no-change pass as `regenerated`.
  const sortedIds = (ids: string[]): string => [...ids].sort().join(",");

  return before.every((entry, index) => {
    const candidate = after[index]!;
    return (
      entry.type === candidate.type &&
      entry.body === candidate.body &&
      (entry.belief ?? null) === candidate.belief &&
      (entry.prompt ?? null) === candidate.prompt &&
      sortedIds(entry.citedSignalIds) === sortedIds(candidate.citedSignalIds)
    );
  });
}

/** Carry the projected reading, optionally regrounding exact protected words. */
function carryEverything(previous: LiveArtifactSnapshot, generated: TopOfMindSynthesisEntry[]): PersistedEntry[] {
  return deduplicateMachineEntries([...previous.entries]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry) => ({
      type: entry.type,
      body: entry.body,
      belief: entry.belief,
      prompt: entry.prompt,
      lockedAt: entry.lockedAt,
      pinnedAt: entry.pinnedAt,
      dismissedAt: entry.dismissedAt,
      does: entry.does ?? null,
      common: entry.common ?? null,
      citedSignalIds: entry.supportChanged
        ? generated.find((candidate) => candidate.body === entry.body && candidate.type === entry.type && candidate.citedSignalIds.length > 0)?.citedSignalIds ?? entry.citedSignalIds
        : entry.citedSignalIds,
    })));
}

async function writeVersion(
  tx: WakaTx,
  input: {
    profileId: string;
    previous: LiveArtifactSnapshot | null;
    entries: PersistedEntry[];
    reason: TopOfMindRevisionReason;
    now: Date;
    /** When the material this version was written from was read. */
    materialAsOf: Date;
  },
): Promise<{ id: string; version: number }> {
  // Supersede before inserting: the partial unique index permits exactly one
  // live row per profile, so the old one has to step down first.
  if (input.previous) {
    await tx
      .update(topOfMinds)
      .set({ status: "superseded", replacedAt: input.now })
      .where(eq(topOfMinds.id, input.previous.id));
  }

  const [created] = await tx
    .insert(topOfMinds)
    .values({
      profileId: input.profileId,
      version: (input.previous?.version ?? 0) + 1,
      status: "live",
      reason: input.reason,
      materialAsOf: input.materialAsOf,
    })
    .returning({ id: topOfMinds.id, version: topOfMinds.version });
  if (!created) throw new Error("Failed to insert top of mind version");

  if (input.previous) {
    await tx
      .update(topOfMinds)
      .set({ replacedById: created.id })
      .where(eq(topOfMinds.id, input.previous.id));
  }

  for (const [index, entry] of input.entries.entries()) {
    const [insertedEntry] = await tx
      .insert(topOfMindEntries)
      .values({
        topOfMindId: created.id,
        type: entry.type,
        body: entry.body,
        belief: entry.belief,
        prompt: entry.prompt,
        lockedAt: entry.lockedAt,
        pinnedAt: entry.pinnedAt,
        dismissedAt: entry.dismissedAt,
        sortOrder: index,
        groundSaveIds: entry.groundSaveIds?.length ? entry.groundSaveIds : null,
        does: entry.does ?? null,
        common: entry.common ?? null,
      })
      .returning({ id: topOfMindEntries.id, bodyRevision: topOfMindEntries.bodyRevision });
    if (!insertedEntry) throw new Error("Failed to insert top of mind entry");

    if (entry.citedSignalIds.length > 0) {
      const revisions = await loadSignalStatementRevisions(tx, entry.citedSignalIds);
      await tx
        .insert(topOfMindEntrySignals)
        .values(
          entry.citedSignalIds.map((signalId) => ({
            entryId: insertedEntry.id,
            signalId,
            statementRevision: revisions.get(signalId),
            entryBodyRevision: insertedEntry.bodyRevision,
          })),
        )
        .onConflictDoNothing();
    }
  }

  return created;
}

// ---------------------------------------------------------------------------
// The pass
// ---------------------------------------------------------------------------

/**
 * THE PAIR THE LEAD IS WRITTEN FROM, for one refresh (`lib/lead-collision.ts`).
 * Candidates are the saves that stand as an inspiration's own evidence under
 * a selected signal with no open dispute, whose material this snapshot read.
 * No model call. A failed vector read is `unmeasured`, inside a savepoint so
 * it cannot abort the snapshot; only the error's name is logged.
 */
async function findLeadCollision(db: WakaTx, profileId: string, selection: SelectionOutcome, quality: TopOfMindQualityContext,
  policy: EmbeddingIndexPolicy | undefined, readVectors: typeof loadCollisionVectors,
  refusedSaveIds: ReadonlySet<string> = new Set(), goBack: PersonAnswers['goBack'] = null, leads?: number): Promise<{ choice: CollisionChoice; recent: RecentLead[] }> {
  const covered = new Map<string, string[]>();
  for (const row of selection.signals) {
    if (selection.contested.get(row.id)?.length) continue;
    for (const id of new Set((selection.evidence.get(row.id) ?? []).flatMap(item => item.lineage?.kind === 'inspiration' ? item.lineage.originIds : []))) {
      if (!quality.materials?.has(id)) continue;
      const list = covered.get(id);
      if (list) list.push(row.id); else covered.set(id, [row.id]);
    }
  }
  try {
    return await db.transaction(async savepoint => {
      const tx = savepoint as unknown as WakaTx;
      /* A line that kept no saves of its own, and a pattern said in its place, goes back to the ones home
         showed under it, those of them this reading can be written from. */
      const goBackTo = !goBack || goBack.saveIds.length >= 2 ? goBack?.saveIds ?? []
        : ((await loadGroundSaves(tx, profileId, [{ id: 'corrected', signalIds: [...goBack.signalIds], storedSaveIds: null }])).get('corrected') ?? []).map(row => row.inspirationId).filter(id => covered.has(id));
      const [vectors, recent] = await Promise.all([readVectors(tx, profileId, policy, [...covered.keys()]), loadRecentLeads(tx, profileId, leads)]);
      const choice = chooseCollision([...covered].map(([id, signalIds]) => ({ id, signalIds, savedAt: quality.materials!.get(id)!.createdAt,
        vector: vectors.get(id) ?? null, texts: quality.sourceTexts.get(id) ?? [],
        fingerprint: readingSourceFingerprint(quality.sourceTexts.get(id) ?? []) })), recent.map(lead => lead.groundSaveIds), refusedSaveIds, goBackTo);
      return { choice, recent };
    });
  } catch (error) {
    console.warn('[top-of-mind] lead pair unavailable', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }));
    return { choice: { status: 'unmeasured', reason: 'no_vectors', measured: 0 }, recent: [] };
  }
}

/** The verdict targets a reading reads: a signal's statement, or one of its
 * own lines. A verdict on a principle is not among them, so it neither
 * counts as new material here nor asks for a refresh (`routes/feedback.ts`). */
export const READING_VERDICT_TARGETS = ['signal', 'top_of_mind_entry'] as const;

/** Newest verdicts, with the text each one was about, bounded for the prompt. */
const RECENT_FEEDBACK_LIMIT = 20;

async function loadRecentFeedback(
  db: WakaDb,
  profileId: string,
): Promise<TopOfMindRecentFeedback[]> {
  const rows = await db
    .select({
      targetType: feedback.targetType,
      targetId: feedback.targetId,
      value: feedback.value,
      correctionText: feedback.correctionText,
    })
    .from(feedback)
    .where(and(eq(feedback.profileId, profileId), feedbackWordingCurrent(), or(
      and(eq(feedback.targetType, "signal"), sql`EXISTS (SELECT 1 FROM signals
        WHERE signals.id = ${feedback.targetId} AND ${personalSignalReadable(profileId)})`),
      and(eq(feedback.targetType, "top_of_mind_entry"), sql`EXISTS (SELECT 1 FROM top_of_mind_entries
        JOIN top_of_minds fm ON fm.id = top_of_mind_entries.top_of_mind_id
        WHERE top_of_mind_entries.id = ${feedback.targetId} AND fm.profile_id = ${profileId}::uuid
          AND ${groundNotTender(profileId, sql`top_of_mind_entries.ground_save_ids`)}
          AND ${personalEntryReadable(profileId)})`),
    )))
    .orderBy(desc(feedback.createdAt))
    .limit(RECENT_FEEDBACK_LIMIT);
  if (rows.length === 0) return [];

  const signalIds = rows
    .filter((row) => row.targetType === "signal")
    .map((row) => row.targetId);
  const entryIds = rows
    .filter((row) => row.targetType === "top_of_mind_entry")
    .map((row) => row.targetId);

  const statements = signalIds.length
    ? await db
        .select({ id: signals.id, statement: signals.statement })
        .from(signals)
        .where(and(eq(signals.profileId, profileId), inArray(signals.id, signalIds)))
    : [];
  const bodies = entryIds.length
    ? await db
        .select({ id: topOfMindEntries.id, body: topOfMindEntries.body })
        .from(topOfMindEntries)
        .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
        .where(and(eq(topOfMinds.profileId, profileId), inArray(topOfMindEntries.id, entryIds)))
    : [];

  const aboutById = new Map<string, string>();
  for (const row of statements) aboutById.set(row.id, row.statement);
  for (const row of bodies) aboutById.set(row.id, row.body);

  return rows.flatMap((row) => {
    const about = aboutById.get(row.targetId);
    // Personal synthesis corrects this profile's own readings. Room reactions
    // stay in room context; old feedback is not permission to fetch another
    // profile's evolving (possibly now-private) statement.
    if (!about) return [];
    return [
      {
        target: row.targetType === "signal" ? ("signal" as const) : ("entry" as const),
        about,
        value: row.value,
        correction: row.correctionText,
      },
    ];
  });
}

export class TopOfMindPublicationError extends Error {}

export async function refreshTopOfMindForProfile(
  input: RefreshTopOfMindInput,
  deps: TopOfMindRefreshDependencies = {},
): Promise<TopOfMindRefreshResult> {
  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const provider = deps.modelProvider ?? (await getDefaultModelProvider());
  const snapshot = await db.transaction(async tx => {
    const revision = await readGenerationRevision(tx, { profileId: input.profileId });
    if (!revision) return null;
    await assertSignalSupportSettled(tx, input.profileId, now);

    // Cadence still uses the last recorded shift. The evidence window
    // separately requires a nonempty machine reading.
    /* The floor keeps a standing line still for a day. A line from before the
       bar that is no longer said has nothing to keep still, so its one
       rewrite does not wait: until a version is written after the bar. */
    const hiddenBefore = new Set((await hiddenLiveLines(tx, input.profileId, now)).map(line => line.body));
    const [standing] = await tx.select({ createdAt: topOfMinds.createdAt }).from(topOfMinds)
      .where(and(eq(topOfMinds.profileId, input.profileId), eq(topOfMinds.status, 'live'))).limit(1);
    const rewriteDue = hiddenBefore.size > 0 && beforeLineBar(standing?.createdAt ?? null, now);
    if (input.reason !== 'manual' && !rewriteDue) {
      const [lastShift] = await tx.select({ createdAt: topOfMinds.createdAt }).from(topOfMinds)
        .where(and(eq(topOfMinds.profileId, input.profileId), ne(topOfMinds.reason, 'no_change')))
        .orderBy(desc(topOfMinds.createdAt)).limit(1);
      const verdict = assessShiftFloor(lastShift?.createdAt ?? null, now);
      if (verdict.held && input.reason === 'all_read') return 'kept' as const;
      if (verdict.held) throw new ShiftFloorHeldError(verdict.heldUntil);
    }
    const [[profile], liveBefore] = await Promise.all([
      tx.select({ preferredLocale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, input.profileId)).limit(1),
      loadLiveArtifact(tx, input.profileId),
    ]);
    const [boundary] = liveBefore ? await tx.select({ createdAt: topOfMinds.createdAt }).from(topOfMinds)
      .where(and(eq(topOfMinds.profileId, input.profileId), inArray(topOfMinds.reason, ['initial', 'regenerated']),
        sql`${topOfMinds.version} <= ${liveBefore.version} AND EXISTS (
          SELECT 1 FROM ${topOfMindEntries} WHERE ${topOfMindEntries.topOfMindId} = ${topOfMinds.id}
            AND ${topOfMindEntries.dismissedAt} IS NULL AND btrim(${topOfMindEntries.body}) <> '')`))
      .orderBy(desc(topOfMinds.version)).limit(1) : [];
    const preferredLocale = normalizeSupportedLocale(profile?.preferredLocale);
    /* THE PERSON'S ANSWERS (founder, 2026-12-26; person-answers.ts), read
       once, before anything is chosen: they weigh on which signals and
       which pair are picked, and the writer and the gate read them below.
       In a savepoint, like the pair: a failed read costs the steering for
       this run, never the reading. Only the error's name is logged. */
    let answers: PersonAnswers = NO_ANSWERS;
    {
      try { answers = await tx.transaction(async savepoint => { const db = savepoint as unknown as WakaTx; return withSaveCorrections(db, input.profileId, await loadPersonAnswers(db, input.profileId, now), now); }); }
      catch (error) { console.warn('[top-of-mind] answers unavailable', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' })); }
    }
    const selection = await selectSignals(tx, input.profileId, now, revision.embeddingPolicy, boundary?.createdAt, answers.refusedSignalIds);
    const quality = await loadReadingQualityContext(tx, input.profileId, preferredLocale, selection, liveBefore);
    /* NEW MATERIAL SINCE THE LAST VERSION (code review, 2026-11-28): a save,
       new evidence on a selected signal, or a verdict that arrived after the
       live version was written. Without one, a reading that stands is only
       maintained, never rewritten from scratch. */
    /* Compared against when the live version's material was READ (its
       snapshot, `material_as_of`), not its commit: the commit lands later by
       however long the model calls took, and a save in that gap is new.
       Versions written before migration 0098 fall back to their commit. */
    const [live] = liveBefore ? await tx.select({ createdAt: topOfMinds.createdAt, materialAsOf: topOfMinds.materialAsOf })
      .from(topOfMinds).where(eq(topOfMinds.id, liveBefore.id)).limit(1) : [];
    const since = live ? (live.materialAsOf ?? live.createdAt) : null;
    // This snapshot's own read time: now() is the transaction's start.
    const [{ readAt }] = await tx.execute(sql`SELECT now() AS "readAt"`) as unknown as Array<{ readAt: Date | string }>;
    const materialAsOf = new Date(readAt);
    /* Only a verdict the reading reads: on a signal or on a line of the
       reading. A yes or a no to a PRINCIPLE changes nothing here, so it is
       not new material and never a reason to rewrite the line (the whole
       journey's walk, 2026-12-26: nothing moves unless the person moved it). */
    const [verdict] = since ? await tx.select({ id: feedback.id }).from(feedback)
      .where(and(eq(feedback.profileId, input.profileId), inArray(feedback.targetType, [...READING_VERDICT_TARGETS]),
        sql`${feedback.createdAt} > ${since.toISOString()}::timestamptz`)).limit(1) : [];
    const newMaterial = since === null || Boolean(verdict) ||
      selection.signals.some(signal => signal.lastEvidenceAt !== null && signal.lastEvidenceAt > since) ||
      [...(quality.materials?.values() ?? [])].some(save => save.createdAt > since);
    // The live state, once: whether a reading is visible and whether this
    // refresh only maintains it (a fact about the material, never a retry).
    const liveVisible = (liveBefore?.entries ?? []).some(entry => entry.dismissedAt === null);
    /* A lead written before the bar (line-bar.ts) is rewritten once even when
       nothing new arrived: keeping it would keep a line that leaves the
       person nowhere to go. After that run the version is newer than the bar. */
    /* So is one the person is no longer shown because a word of it was left in
       English (`leavesForeignWord`): keeping it would keep an empty place. */
    const oldRule = liveVisible && (beforeLineBar(live?.createdAt ?? null, now) ||
      (liveBefore?.entries ?? []).some(entry => entry.dismissedAt === null && !isHumanTouched(entry) && leavesForeignWord(entry.body)) ||
      nothingStated(liveBefore?.entries ?? [], live?.createdAt ?? null, now));
    const maintain = liveVisible && input.reason === 'signals_changed' && !newMaterial && !oldRule;
    /* DISTANT SAVES THAT MEET (phase 4), only when a reading will actually be
       written from the material: never on the maintain path, and only when
       the selection already reaches two different saves. */
    const distant = deps.distantGroups !== false && !maintain && distinctReadingOrigins(selection.signals.map(row => row.id), quality) >= 2
      ? await findDistantGroupsOrNone(tx, input.profileId, selection, revision.embeddingPolicy, deps.distantPool ?? loadDistantPool, quality.materials ?? new Map()) : NO_GROUPS;
    /* CHOOSE THE SAVES FIRST (founder, 2026-12-26): the one pair the lead
       will be written from, whenever a reading will be written from the
       material. Never on the maintain path: nothing new arrived, so there
       is no new lead to choose for. */
    const collision = deps.collision !== false && !maintain
      ? await findLeadCollision(tx, input.profileId, selection, quality, revision.embeddingPolicy, deps.collisionVectors ?? loadCollisionVectors, answers.refusedSaveIds,
        /* ONCE: a correction newer than the last version. That version is written even when nothing good came of it. */
        answers.goBack && since !== null && answers.goBack.at > since ? answers.goBack : null,
        input.reason === 'all_read' ? COLLISION_RECENT_LEADS_NOTHING_NEW : undefined) : null;
    /* SAYING YES TO THE LEAD HOLDS IT (person-answers.ts). Which of the
       saves the standing lead was written from still stand: read here, in
       the snapshot, so the hold and the pair see one moment. */
    const leadBefore = (liveBefore?.entries ?? []).find(entry => entry.dismissedAt === null) ?? null;
    const leadGrounds = leadBefore?.groundSaveIds ?? [];
    const leadSavesStanding = new Set(leadGrounds.length ? (await tx.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, input.profileId), inArray(inspirations.id, leadGrounds), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`))).map(row => row.id) : []);
    return { revision, preferredLocale, selection, liveBefore, quality, materialAsOf, liveVisible, maintain, oldRule, distant, collision, answers, leadSavesStanding,
      refusedAnywhere: await saidNo(tx, input.profileId),
      unjudged: await unjudgedOf(tx, input.profileId, quality.materials?.values() ?? []),
      leadHidden: leadBefore !== null && !isHumanTouched(leadBefore) && hiddenBefore.has(leadBefore.body),
      // When the standing reading was last written or rewritten (never a no-change pass).
      readingSince: boundary?.createdAt ?? null };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  const kept = (live?: Awaited<ReturnType<typeof loadLiveArtifact>>): TopOfMindRefreshResult => ({ status: 'kept', topOfMindId: live?.id ?? null, version: live?.version ?? 0,
    reason: null, entryCount: live?.entries.length ?? 0, droppedCitations: 0, lockViolations: 0 });
  if (snapshot === 'kept') return kept();
  if (!snapshot) return { status: 'nothing_to_synthesize', topOfMindId: null, version: 0,
    reason: null, entryCount: 0, droppedCitations: 0, lockViolations: 0 };
  const { revision, preferredLocale, selection, liveBefore, quality, materialAsOf, liveVisible, maintain, oldRule, distant, collision, answers, leadSavesStanding, leadHidden, readingSince, refusedAnywhere, unjudged } = snapshot;
  const lockedBefore = (liveBefore?.entries ?? []).filter(
    (entry) => (entry.lockedAt !== null || entry.pinnedAt !== null) && entry.dismissedAt === null,
  );
  /* ═══ SAYING YES TO THE LEAD HOLDS IT (founder, 2026-12-26) ═══════════════
     "A person who says 'yes, that's me' and then watches the line get
     replaced has been punished for the best answer they can give." So the
     three answers read cleanly:
         no          the line is rewritten (never held, never said again);
         corrected   the line is rewritten using their words;
         yes         the line HOLDS.
     A held lead is treated, for this one run, exactly as a line the person
     locked: the writer is told to reproduce it, no gate judges it again, it
     keeps its place, its citations and the saves stored under it, and the
     run may still write the entries under it. Nothing is stamped on the
     row: the hold is read from their yes each time, so it ends by itself
     when a save it was written from is deleted or left out, when they
     answer the line again (the latest answer on a wording wins), or
     `ACCEPTED_LEAD_HOLD_MAX_DAYS` after the yes. Its support is still
     reviewed: a held line whose signals stopped standing is let go.
     This holds on EVERY refresh, a requested one included: asking to read
     again is not taking the yes back. */
  const standingLeadEntry = (liveBefore?.entries ?? []).find(entry => entry.dismissedAt === null) ?? null;
  const holdable = standingLeadEntry !== null && !isHumanTouched(standingLeadEntry);
  /* A yes to the line does not hold it once they said no to the pattern it is. */
  let leadHold: AcceptedLeadHold | null = holdable && !leadHidden ? acceptedLeadHold({ body: standingLeadEntry.body,
    groundSaveIds: standingLeadEntry.groundSaveIds ?? [], standingSaveIds: leadSavesStanding,
    supported: !standingLeadEntry.supportChanged && contestedCarryAllowed(standingLeadEntry, selection.contested) &&
      readingQualityIssue(standingLeadEntry, quality, undefined, { style: false }) === null }, answers, now) : null;
  const heldEntry = leadHold?.status === 'held' ? standingLeadEntry : null;
  /* NOTHING IS NEW, SO ONLY ANOTHER PAIR IS A REASON TO WRITE (`new-from-old.ts`): with
     none, or a lead that is theirs or held by their yes, it ends here and costs nothing. */
  if (input.reason === 'all_read' && (collision?.choice.status !== 'chosen' || !standingLeadEntry || !holdable || heldEntry)) return kept(liveBefore);
  /** A machine lead one of whose stored saves no longer stands (deleted, or left out of memory). */
  const leadGroundGone = holdable && (standingLeadEntry.groundSaveIds ?? []).some(id => !leadSavesStanding.has(id));
  /** Kept word for word by this run: the person's own entries, and a lead held by their yes. */
  const keptBefore = heldEntry ? [...lockedBefore, heldEntry] : lockedBefore;
  // Several signals extracted from one capture are still only one source,
  // and several saves from one sitting are still only one occasion: a
  // reading waits until something has come back on a second occasion.
  // Human-kept entries may still regain support without changing their words.
  const pickedIds = selection.signals.map(row => row.id);
  const selected = lockedBefore.length > 0 ||
    (distinctReadingOrigins(pickedIds, quality) >= 2 && readingOccasions(pickedIds, quality) >= 2)
    ? selection.signals : [];
  const provisional = selection.provisional;
  /* THE GATE MAY SURFACE NOTHING, AND IT FAILS SAFE (2026-12-26). Closeness
     was measured and no pair of saves qualifies. The band is not calibrated
     on real saves, so the gate may only ever HOLD a reading that is already
     there and still fresh:
       - a standing reading written within `COLLISION_HOLD_MAX_DAYS` is kept
         as it is (its support is still reviewed) and no writer is called;
       - with no reading visible, or a standing one older than that, the
         refresh writes exactly as it did before (no pair, serve-time
         grounds). A new person is never left without a top of mind, and
         nobody's reading is frozen for good, because of an untested number.
     `unmeasured` (no readable vectors) also writes as before. */
  const gateNone = selected.length > 0 && collision?.choice.status === 'none';
  const standingFresh = liveVisible && readingSince !== null && now.getTime() - readingSince.getTime() < COLLISION_HOLD_MAX_DAYS * MS_PER_DAY;
  /* A lead the person has answered with a no or a correction is never held:
     keeping the very line they answered tells them the answer did not
     count. The run writes as before the gate instead (2026-12-26). */
  const standingLead = (liveBefore?.entries ?? []).find(entry => entry.dismissedAt === null)?.body;
  const leadAnswered = standingLead !== undefined && [...answers.refused, ...answers.corrections.map(pair => pair.before)]
    .some(line => answerLineKey(line) === answerLineKey(standingLead));
  /* Nor is a lead held when a save it was written from has been deleted or
     left out of memory: the sentence is about something the person took
     away, and that act is what asked for this run (live-lead.ts). */
  /* Nor is a lead written before the bar: it is due its one rewrite. Nor
     one no longer said: holding it would hold an empty place. */
  const holdLead = gateNone && standingFresh && !leadAnswered && !leadGroundGone && !oldRule && !leadHidden;
  const chosenPair = selected.length > 0 && collision?.choice.status === 'chosen' ? collision.choice : null;
  // For the trace: ids, numbers and labels only, never wording or source text.
  const leadPair = !collision ? null : { ...collision.choice, held: holdLead,
    ...(gateNone && !holdLead ? { status: !liveVisible ? 'none_first_wrote_as_before' : leadGroundGone && standingFresh ? 'none_ground_gone_wrote_as_before'
      : leadAnswered && standingFresh ? 'none_answered_wrote_as_before' : 'none_stale_wrote_as_before' } : {}) };

  if (selected.length === 0 && liveBefore === null) {
    // There is no artifact and nothing to make one from. Recording versions
    // of nothing would fill the chain with entries that say only that the
    // profile is new.
    if (deps.onPublished) await db.transaction(async (tx) => {
      await acquireTopOfMindArtifactLock(tx, { profileId: input.profileId });
      await assertGenerationRevision(tx, revision);
      await deps.beforeCommit?.(tx);
      await deps.onPublished!(tx, { profileId: input.profileId, result: { kind: "top_of_mind", topOfMindId: null, version: 0, outcome: "empty" } });
    });
    return {
      status: "nothing_to_synthesize",
      topOfMindId: null,
      version: 0,
      reason: null,
      entryCount: 0,
      droppedCitations: 0,
      lockViolations: 0,
    };
  }

  let generated: TopOfMindSynthesisEntry[] = [];
  let modelSaidNoChange = false;
  let reviewedChange: boolean | undefined;
  let droppedCitations = 0;
  let lockViolations = 0;
  let generationFailure: unknown = null;
  const entryKey = (entry: { type: string; body: string; belief?: string | null; prompt?: string | null; citedSignalIds: string[] }) =>
    JSON.stringify([entry.type, entry.body, entry.belief ?? null, entry.prompt ?? null, [...entry.citedSignalIds].sort()]);
  const priorCandidates = (liveBefore?.entries ?? []).filter(entry => !isHumanTouched(entry) &&
    /* A lead written from a save that is gone or left out is never carried
       forward as it stands: it is rewritten, or home says nothing. */
    !(leadGroundGone && entry === standingLeadEntry) &&
    // Published text is judged by the rules it was written under: the newer
    // voice gates apply to new text only, so they never empty a standing reading.
    contestedCarryAllowed(entry, selection.contested) && readingQualityIssue(entry, quality, undefined, { style: false }) === null);
  let approvedPrevious = new Set(priorCandidates.map(entryKey));
  const keptWording = (entry: TopOfMindSynthesisEntry) => keptBefore.some(kept => kept.type === entry.type && kept.body === entry.body);
  const humanBodies = new Set((liveBefore?.entries ?? []).filter(isHumanTouched).map(entry => entry.body));
  const publishedKey = (entry: { type: string; body: string; belief?: string | null; prompt?: string | null }) =>
    JSON.stringify([entry.type, entry.body, entry.belief ?? null, entry.prompt ?? null]);
  const publishedWording = new Set((liveBefore?.entries ?? []).filter(entry => !isHumanTouched(entry)).map(publishedKey));
  /* A line they put right is not said again either, as it was or nearly so. */
  const answeredNo = [...answers.refused, ...answers.corrections.map(pair => pair.before)];
  const theirWords = answers.corrections.map(pair => pair.after);
  const refusedKeys = new Set(answeredNo.map(answerLineKey));
  /** The person's last leads (`COLLISION_RECENT_LEADS`), as wordings. */
  const saidBefore = new Set((collision?.recent ?? []).map(lead => answerLineKey(lead.body)));
  const contested = new Map(selected.map(signal=>[signal.id,signal.contestedWithIds??[]]));
  const selectedStatements = new Map(selected.map(signal=>[signal.id,signal.statement]));
  const selectedIds = new Set(selected.map((signal) => signal.id));
  const rejected: Record<string, number> = {};
  const reportRejection = (stage: 'parse' | 'checks' | 'review', reason: string,
    detail: { entryIndex?: number; fields?: string[]; distinctOrigins?: number } = {}, count = 1) => {
    const code = `${stage}_${reason}`;
    rejected[code] = (rejected[code] ?? 0) + count;
    // Controlled codes and counts only; never generated wording or source text.
    console.warn('[top-of-mind] publication rejected', JSON.stringify({
      profileId: input.profileId, locale: preferredLocale, stage, reason, count, ...detail,
    }));
  };
  const rejectionSummary = () => Object.entries(rejected).sort().map(([reason, count]) => `${reason}=${count}`).join(', ');

  /* Every model call this refresh makes is counted against one bound:
     candidates, critique, revision, choice, review and the one retry. */
  const budget = new ReadingCallBudget();
  const reviewCost = deps.experimentalNoveltyReview && priorCandidates.length ? 2 : 1;
  const retryReserve = 1 + reviewCost;
  const publicationReserve = reviewCost + retryReserve;
  let rejectedLeadKeys: ReadonlySet<string> = new Set();
  const fullHarness = deps.harness !== false && !maintain;
  /* Spans are coupled to groups on purpose: with no group offered the
     refresh is #550's exactly, change draft included (docs/generation.md). */
  const spansRun = changeAngleRuns({ hasJudge: fullHarness && Boolean(provider.judgeTopOfMindCandidates),
    budget, publicationReserve, priorReadingVisible: liveVisible });
  const reading = planReaderSaves(selected, quality, distant.groups, spansRun);
  const readerSaves = reading.saves;
  const readerSaveIds = new Set(readerSaves.map(save => save.id));
  /* What nobody has judged yet, and is shown here in full: the first draft says which to leave alone. */
  const toJudge = readerSaves.filter(save => unjudged.has(save.id) && quality.materials?.has(save.id) && shownInFull(quality.materials.get(save.id)!, save.material)).map(save => save.id);
  let leftAlone: ReadonlySet<string> | null = null, judgeAsked = toJudge.length === 0;
  const offeredGroups = reading.groups;
  const spansShown = reading.spans;
  /* The leads written from the chosen pair, by their words: what the code
     check, the judge's reading and the stored grounds all key on. */
  const collisionLeads = new Set<string>();
  /* THE WRITER CHOOSES THE SAVES (2026-12-28), code checks the choice: the
     saves each lead was written from, by the lead's words. Null when the
     saves it named cannot carry it. */
  const chosenGrounds = new Map<string, { saveIds: string[]; signalIds: string[] } | null>();
  /** Entries from a reply that named its lead's saves: held to the bar. */
  const barred = new Set<string>();
  const groundsOf = (body: string) => chosenGrounds.get(body)?.saveIds ?? (chosenPair && collisionLeads.has(body) ? chosenPair.saveIds : null);
  const savesFor = (entry: TopOfMindSynthesisEntry) => groundsOf(entry.body) ? [...groundsOf(entry.body)!] :
    [...new Set(entry.citedSignalIds.flatMap(id => quality.signalOrigins.get(id) ?? []))].filter(id => readerSaveIds.has(id));

  /* The deterministic gates, as one function: what the refresh reports and
     what the harness uses to tell a viable candidate from a rejected one.
     `reasons` are plain feedback for the writer's one retry. */
  const checkEntries = (entries: TopOfMindSynthesisEntry[], report?: typeof reportRejection) => {
    const reasons: string[] = [];
    const note = (code: string, tokens?: string[]) => { const line = readingFeedback(code, preferredLocale, tokens); if (!reasons.includes(line)) reasons.push(line); };
    const validated = validateSynthesizedEntries(entries, selectedIds, contested, selectedStatements,
      (entryIndex, reason) => { note(reason); report?.('checks', reason, { entryIndex }); });
    const kept = validated.entries.filter((entry, entryIndex) => {
      if (keptWording(entry)) return true;
      if (leftAlone?.size && savesFor(entry).some(id => leftAlone!.has(id))) {
        if (!reasons.includes(TENDER_RULE)) reasons.push(TENDER_RULE);
        report?.('checks', 'left_alone', { entryIndex }); return false;
      }
      if (rejectedLeadKeys.size && rejectedLeadKeys.has(readingLeadKey(entry, savesFor))) {
        note('grounding');
        report?.('checks', 'candidate_invented_facts', { entryIndex });
        return false;
      }
      // Assembly never publishes these words as a machine entry. Do not
      // let a dismissed proposal or retyped human choice manufacture novelty.
      if (humanBodies.has(entry.body)) { note('human_choice'); report?.('checks', 'human_choice', { entryIndex }); return false; }
      /* THE ANSWER GATE (founder, 2026-12-26; person-answers.ts): words that
         say again a line this person said no to. Newly written text is
         refused for a near-paraphrase; a line already published is refused
         only when it IS the refused line, so this gate, like the voice
         gates, never empties a standing reading over a resemblance. */
      /* So is whatever else they said no to or put right (`said-no.ts`): its
         sentence does not come back as a line. The inspirations under it may. */
      if (publishedWording.has(publishedKey(entry)) ? refusedKeys.has(answerLineKey(entry.body)) || isRefused(entry.body, refusedAnywhere)
        : paraphrasesRefusedLine(entry.body, answeredNo) || saysItAgain(entry.body, refusedAnywhere)) {
        note('refused_line'); report?.('checks', 'refused_line', { entryIndex }); return false;
      }
      if (!publishedWording.has(publishedKey(entry)) && onlySaysTheirWords(entry.body, theirWords)) {
        note('their_words'); report?.('checks', 'their_words', { entryIndex }); return false;
      }
      /* ALREADY SAID (the whole journey's walk, 2026-12-26). One of the
         person's last leads, word for word: not refused, just said before.
         It was held back by a prompt line alone; now code refuses it and the
         one retry is told why. The words standing now may be returned
         unchanged (that is a reading that did not change, not a repeat),
         and a lead held by their yes never reaches this line (`keptWording`). */
      if (!publishedWording.has(publishedKey(entry)) && saidBefore.has(answerLineKey(entry.body))) {
        note('already_said'); report?.('checks', 'already_said', { entryIndex }); return false;
      }
      /* Never kept because it stood before: it is not shown either. */
      const unreadable = leavesForeignWord(entry.body) ? 'foreign_word' as const : pointsAtNothing(entry.body) ? 'points_at_nothing' as const : null;
      if (unreadable) {
        const line = lineBarFeedback(unreadable); if (!reasons.includes(line)) reasons.push(line);
        report?.('checks', `bar_${unreadable}`, { entryIndex }); return false;
      }
      /* THE BAR (founder, 2026-12-28; line-bar.ts), for newly written text. */
      if (barred.has(entry.body) && !publishedWording.has(publishedKey(entry))) {
        if (chosenGrounds.get(entry.body) === null) { note('lead_saves'); report?.('checks', 'lead_saves', { entryIndex }); return false; }
        const issue = lineBarIssue(entry.body, savesFor(entry).map(id => ({ id, texts: quality.sourceTexts.get(id) ?? [] })));
        if (issue) {
          const line = lineBarFeedback(issue); if (!reasons.includes(line)) reasons.push(line);
          report?.('checks', `bar_${issue}`, { entryIndex });
          return false;
        }
      }
      // Words already published (returned unchanged, as a maintained reading
      // does) are judged by the rules they were written under.
      return readingQualityIssue(entry, quality, detail => {
        note(detail.reason, detail.tokens);
        report?.('checks', detail.reason, { entryIndex, fields: detail.fields, distinctOrigins: detail.distinctOrigins });
      }, { style: !publishedWording.has(publishedKey(entry)) }) === null;
    });
    /* A reply that chose its own saves: if its lead fell, no machine entry
       stands in for it, exactly as with the pair below. */
    const own = entries.find(entry => !keptWording(entry));
    if (own && chosenGrounds.has(own.body)) return { validated, reasons,
      kept: kept.some(entry => entry.body === own.body && !keptWording(entry)) ? kept : kept.filter(keptWording) };
    if (!chosenPair) return { validated, kept, reasons };
    /* THE CODE CHECK (founder, 2026-12-26): the lead written from the chosen
       pair carries a concrete word from EACH save. A draft whose lead fails,
       here or at any gate above, offers no machine entry at all: a
       secondary entry never steps up to lead in its place. */
    const lead = entries.find(entry => !keptWording(entry));
    const standing = lead ? kept.find(entry => entry.body === lead.body && !keptWording(entry)) : undefined;
    if (!lead || !standing) return { validated, kept: kept.filter(keptWording), reasons };
    if (collisionLeads.has(lead.body) && leadCarriesEachSave(lead.body, chosenPair.saveIds.map(id => quality.sourceTexts.get(id) ?? []))) return { validated, kept, reasons };
    note('collision_detail');
    report?.('checks', 'collision_detail', { entryIndex: entries.indexOf(lead) });
    return { validated, kept: kept.filter(keptWording), reasons };
  };

  /* Code chose the saves, so code sets the lead's citations: the signals
     the chosen pair stands under. The model only words the sentence. */
  const pinLead = (result: TopOfMindSynthesisResult): TopOfMindSynthesisResult => {
    if (result.leadSaveIds) {
      const at = result.entries.findIndex(entry => !keptWording(entry));
      if (at < 0) return result;
      const lead = result.entries[at]!;
      /* Only saves it was shown, each standing under a chosen signal with no
         open dispute; the signals become the lead's citations. */
      const covering = (id: string) => selected.find(signal => !signal.contestedWithIds?.length && (quality.signalOrigins.get(signal.id) ?? []).includes(id))?.id;
      const saveIds = [...new Set(result.leadSaveIds)].filter(id => (readerSaveIds.has(id) || chosenPair?.saveIds.includes(id)) && covering(id));
      const signalIds = [...new Set(saveIds.map(id => covering(id)!))];
      for (const entry of result.entries) if (!keptWording(entry)) barred.add(entry.body);
      /* Going back to the saves of a line they put right, the lead is written from those and no others. */
      const fits = saveIds.length >= 2 && (!chosenPair?.back || (saveIds.length === chosenPair.saveIds.length && chosenPair.saveIds.every(id => saveIds.includes(id))));
      chosenGrounds.set(lead.body, fits ? { saveIds, signalIds } : null);
      return !fits ? result : { ...result, entries: result.entries.map((entry, index) => index === at ? { ...entry, citedSignalIds: signalIds } : entry) };
    }
    if (!chosenPair) return result;
    const at = result.entries.findIndex(entry => !keptWording(entry));
    if (at < 0) return result;
    collisionLeads.add(result.entries[at]!.body);
    return { ...result, entries: result.entries.map((entry, index) => index === at ? { ...entry, citedSignalIds: [...chosenPair.signalIds] } : entry) };
  };
  const write = async (request: TopOfMindSynthesisInput) => {
    if (judgeAsked) return pinLead(await provider.synthesizeTopOfMind(request));
    judgeAsked = true;
    const result = await provider.synthesizeTopOfMind({ ...request, toJudge });
    leftAlone = numbered(toJudge, result.leaveAlone);
    return pinLead(result);
  };

  let feedbackReasons: string[] = [];
  let lastDraft: TopOfMindSynthesisEntry[] = [];
  let emptyReply = false;
  let harness: Omit<WrittenReading, 'result' | 'rejectedLeadKeys' | 'couldLead'> | null = null;
  let couldLead: WrittenReading['couldLead'] = [];

  const applyWritten = (synthesis: TopOfMindSynthesisResult) => {
    generated = []; generationFailure = null; emptyReply = false;
    modelSaidNoChange = synthesis.noChange === true;
    if (synthesis.rejectedEntries) reportRejection('parse', 'invalid_entry', {}, synthesis.rejectedEntries);
    lockViolations = countLockViolations(lockedBefore, synthesis.entries);
    if (lockViolations > 0) {
      console.warn("[top-of-mind] model did not reproduce locked entries verbatim", {
        profileId: input.profileId,
        lockViolations,
      });
    }
    const { validated, kept, reasons } = checkEntries(synthesis.entries, reportRejection);
    generated = kept;
    feedbackReasons = reasons;
    lastDraft = synthesis.entries.filter(entry => !keptWording(entry));
    if ((synthesis.rejectedEntries || synthesis.entries.some(entry => !keptWording(entry))) && !generated.some(entry => !keptWording(entry))) {
      generationFailure = new TopOfMindPublicationError(`Top of mind generation failed publication checks: ${rejectionSummary()}`);
    }
    /* ALWAYS AT LEAST THE LEAD. An empty reply is not a reading: it is
       retried once with that said plainly, and if it is still empty the
       current reading stands (or, with none, nothing is written and the
       hunch keeps speaking). */
    if (!synthesis.rejectedEntries && synthesis.entries.length === 0 && lockedBefore.length === 0 && !modelSaidNoChange) {
      // Always emitting is for the FIRST reading. A standing reading stays.
      if (liveVisible) modelSaidNoChange = true;
      else { emptyReply = true; feedbackReasons = [readingFeedback('empty', preferredLocale)]; }
    }
    droppedCitations = validated.droppedCitations;
    if (droppedCitations > 0) {
      console.warn("[top-of-mind] dropped citations the profile does not hold", {
        profileId: input.profileId,
        droppedCitations,
      });
    }
  };

  /* THE CHEAP PATH (code review, 2026-11-28). The candidate harness
     rewrote a standing reading on every refresh, even when
     nothing new had arrived. The full harness runs for a first reading, a
     manual refresh, or new material since the live version; otherwise one
     write may say nothing meaningfully changed (noChange) and keep the
     reading. A queue retry after a failed attempt also takes the single
     write, so a failing refresh never spends the whole budget again. */
  const spanOf = (signalId: string) => {
    const span = describeSignalSpan(quality.signalOrigins.get(signalId) ?? [], quality.materials ?? new Map(), readerSaveIds);
    return span ? { span } : {};
  };
  const liveLead = (liveBefore?.entries ?? []).find(entry => entry.dismissedAt === null)?.body;
  const alreadySaid = [...new Set([...(liveLead ? [liveLead] : []), ...(collision?.recent ?? []).map(lead => lead.body)])].slice(0, COLLISION_RECENT_LEADS);
  const answeredKeys = new Set([...answers.corrections.map(pair => pair.before), ...answers.refused.slice(0, ANSWER_PROMPT_LINES)].map(answerLineKey));
  const synthesisInput: TopOfMindSynthesisInput | null = selected.length === 0 || holdLead ? null : {
    ...(maintain ? { maintain: true } : {}),
    ...(chosenPair ? { collision: {
      saves: chosenPair.saveIds.map(id => ({ id, material: renderSaveMaterial(quality.materials!.get(id)!, COLLISION_SAVE_CHARS) })),
      signalIds: [...chosenPair.signalIds],
      // One cited statement, as a label only.
      hint: selectedStatements.get(chosenPair.signalIds[0]!),
      alreadySaid,
      ...(chosenPair.back ? { back: true as const } : {}),
    } } : {}),
    /* One block carries what was said and what they answered: the lines
       shown there are not repeated among the general verdicts. */
    ...(answers.corrections.length || answers.refused.length ? { answers: { corrections: answers.corrections, refused: answers.refused.slice(0, ANSWER_PROMPT_LINES) } } : {}),
    recentFeedback: (await loadRecentFeedback(db, input.profileId))
      .filter(item => item.target !== 'entry' && !item.correction || !answeredKeys.has(answerLineKey(item.about)))
      .map(item => item.correction && item.correction.length > ANSWER_LINE_CHARS ? { ...item, correction: `${item.correction.slice(0, ANSWER_LINE_CHARS - 1)}…` } : item),
    provisional,
    profileId: input.profileId,
    preferredLocale,
    signals: selected.map((signal) => ({
      id: signal.id,
      statement: signal.statement,
      status: signal.status,
      confidence: signal.confidence,
      evidenceCount: signal.evidenceCount,
      lastEvidenceAt: signal.lastEvidenceAt,
      timeShape: signal.timeShape ?? undefined,
      ...(spansShown ? spanOf(signal.id) : {}),
      contestedWithIds: signal.contestedWithIds,
      inspirationIds: [...(quality.signalOrigins.get(signal.id) ?? [])],
    })),
    saves: readerSaves,
    ...(offeredGroups.length ? { distantGroups: offeredGroups.map(({ saveIds, signalIds, reason }) => ({ saveIds, signalIds, reason })) } : {}),
    lockedEntries: keptBefore.map((entry, index) => ({
      id: `${liveBefore?.id ?? "pending"}:${index}`,
      type: entry.type,
      body: entry.body,
      belief: entry.belief,
      prompt: entry.prompt,
      citedSignalIds: entry.supportChanged ? [] : entry.citedSignalIds,
      supportChanged: entry.supportChanged,
    })),
    currentEntries: (liveBefore?.entries ?? [])
      .filter((entry) => entry.dismissedAt === null && !entry.supportChanged && !(leadGroundGone && entry === standingLeadEntry) &&
        (isHumanTouched(entry) || readingQualityIssue(entry, quality, undefined, { style: false }) === null))
      .map((entry) => ({
        type: entry.type,
        body: entry.body,
        citedSignalIds: entry.citedSignalIds,
      })),
  };

  if (synthesisInput) {
    try {
      const written = await writeReading({ provider: { synthesizeTopOfMind: write, ...(fullHarness && provider.judgeTopOfMindCandidates
          ? { judgeTopOfMindCandidates: (request: Parameters<NonNullable<ModelProvider['judgeTopOfMindCandidates']>>[0]) => provider.judgeTopOfMindCandidates!(request) } : {}) },
        input: synthesisInput, budget, savesFor, publicationReserve,
        priorReadingVisible: liveVisible,
        check: result => {
          const outcome = checkEntries(result.entries);
          const mine = outcome.kept.filter(entry => !keptWording(entry));
          return { lead: mine[0] ?? null, reasons: outcome.reasons, written: mine };
        } });
      const { result, rejectedLeadKeys: knownRejected, couldLead: cleared, ...summary } = written;
      harness = summary;
      couldLead = cleared;
      rejectedLeadKeys = knownRejected;
      if (summary.chosen === 'abstained') {
        reportRejection('checks', 'candidate_invented_facts');
        feedbackReasons = [readingFeedback('grounding', preferredLocale)];
        lastDraft = result.entries.filter(entry => !keptWording(entry));
        generationFailure = new TopOfMindPublicationError('Top of mind candidate leads failed factual checks');
      } else if (summary.chosen === 'below_bar') {
        /* NOTHING GOOD ENOUGH, SO NOTHING IS SAID (founder, 2026-12-28).
           Drafts were read against the bar and none cleared it, a revision
           included. Not a failure to retry: what stands is kept, and with
           nothing standing nothing is written. */
        reportRejection('checks', 'below_bar');
        generated = []; modelSaidNoChange = true;
      } else {
        applyWritten(result);
      }
    } catch (error) {
      reportRejection('parse', 'unavailable_or_invalid');
      generationFailure = error;
      generated = [];
    }
  }

  // Review the fallback as well as the proposal: noChange cannot grandfather
  // a wrong-language or unsupported legacy reading into the new version.
  const counted = { reviewTopOfMind: (review: Parameters<ModelProvider['reviewTopOfMind']>[0]) =>
    // A review with the experimental comparison is two real calls.
    budget.spend('review', () => provider.reviewTopOfMind(review), review.comparison ? 2 : 1) };
  let reviewedOnlyPrior = false;
  const review = async () => {
    const machineEntries = generated.filter(entry => !keptWording(entry));
    // A rejected repair can leave precisely the same fallback in the same
    // material snapshot. Its successful review is already authoritative.
    if (machineEntries.length === 0 && reviewedOnlyPrior) return;
    try {
      const approved = await reviewReadingEntries([...machineEntries, ...priorCandidates], quality, counted,
        (entryIndex, reasons, problem) => {
          for (const reason of reasons) reportRejection('review', reason, { entryIndex });
          if (entryIndex < machineEntries.length) {
            for (const reason of reasons) { const line = readingFeedback(reason, preferredLocale); if (!feedbackReasons.includes(line)) feedbackReasons.push(line); }
            if (problem && !feedbackReasons.includes(problem)) feedbackReasons.push(problem);
          }
        },
        deps.experimentalNoveltyReview && machineEntries.length && priorCandidates.length ? { proposedCount: machineEntries.length,
          onCompared: meaningfullyChanged => { reviewedChange = meaningfullyChanged; modelSaidNoChange = !meaningfullyChanged; } } : undefined);
      generated = generated.filter(entry => keptWording(entry) || approved.has(machineEntries.indexOf(entry)));
      approvedPrevious = new Set(priorCandidates.filter((_, index) => approved.has(machineEntries.length + index)).map(entryKey));
      reviewedOnlyPrior = machineEntries.length === 0;
      if (liveBefore && liveBefore.entries.every(entry => entry.dismissedAt !== null) && generated.some(entry => !keptWording(entry))) {
        // A truly empty reading has nothing visible to repeat. Human-only
        // readings still carry meaning, so their noChange hint remains respected.
        reviewedChange = true;
        modelSaidNoChange = false;
      }
      if (machineEntries.length && !generated.some(entry => !keptWording(entry))) {
        lastDraft = machineEntries;
        generationFailure = new TopOfMindPublicationError(`Top of mind generation failed publication review: ${rejectionSummary()}`);
      }
    } catch (error) {
      // Reviewer downtime is a failed job, not permission to publish unchecked
      // text. Keep only the existing supported fallback; the queue retries.
      reportRejection('review', 'unavailable_or_invalid');
      generationFailure = error;
      generated = [];
    }
  };
  await review();

  /* ONE RETRY, WITH THE REASONS. A rejected reading used to fail the job and
     come back from the queue with the same input at temperature 0, which
     mostly wrote the same rejected reading. Now the writer is told what was
     wrong, once, and the answer goes through every gate again. */
  if (synthesisInput && budget.remaining() >= retryReserve &&
    (generationFailure instanceof TopOfMindPublicationError || (generationFailure === null && emptyReply))) {
    try {
      const retried = await budget.spend('retry', () => write({ ...synthesisInput,
        revision: { draft: lastDraft, reasons: feedbackReasons.length ? feedbackReasons : [readingFeedback('empty', preferredLocale)] } }));
      applyWritten(retried);
      await review();
    } catch (error) {
      reportRejection('parse', 'unavailable_or_invalid');
      generationFailure = error;
      generated = [];
    }
  }
  /* Nothing good enough came of the saves under a line they put right. That is
     an answer and not a fault, so it is not run again: a version is written,
     and home crosses the line out and says their words (`theirWordsFor`).
     So it is whenever this run's writer said again what they refused or put
     right, and its one retry did no better (2026-12-28): thrown, it ran twice
     more on the same rows and left a failed job behind a dismissed line. */
  const saidAnswered = Boolean(rejected.checks_refused_line || rejected.checks_their_words || rejected.checks_human_choice);
  if ((chosenPair?.back || saidAnswered) && generationFailure instanceof TopOfMindPublicationError) { generationFailure = null; generated = generated.filter(keptWording); modelSaidNoChange = true; }
  // Still nothing after the retry: the current reading stands unchanged.
  if (generationFailure === null && emptyReply) modelSaidNoChange = true;
  // A held lead the reviewer no longer finds supported is let go, like any standing line.
  const heldBodies = new Set(heldEntry && approvedPrevious.has(entryKey(heldEntry)) ? [heldEntry.body] : []);
  if (heldEntry && leadHold && !heldBodies.size) leadHold = { status: 'released', reason: 'support_gone', days: leadHold.days, maxDays: leadHold.maxDays };

  /* SHADOW DISTINCTNESS (P0-2): how many different ideas the board this
     refresh would publish holds, by meaning. Logged only; nothing is dropped.
     With no accepted text the standing reading is what stays up. */
  const boardMeasured = generated.length > 0 ? 'proposed' as const : 'standing' as const;
  const distinctness = boardDistinctness(generated.length > 0 ? generated
    : (liveBefore?.entries ?? []).filter(entry => entry.dismissedAt === null), selection.vectors);
  if (distinctness?.low) console.warn('[top-of-mind] board distinctness low', JSON.stringify({ profileId: input.profileId,
    board: boardMeasured, ...distinctness }));
  console.info('[top-of-mind] publication assessment', JSON.stringify({ profileId: input.profileId,
    locale: preferredLocale, acceptedEntries: generated.filter(entry => !keptWording(entry)).length,
    rejected, meaningfullyChanged: reviewedChange ?? null, canPublish: generationFailure === null,
    // Counts and labels only: never wording, reasons or source text.
    modelCalls: { total: budget.total, limit: budget.limit, ...budget.calls },
    harness: harness ? { chosen: harness.chosen, candidates: harness.candidates, viable: harness.viable, score: harness.score,
      // Why it surfaced: angles, six scores and save ids, never wording.
      surfaced: harness.surfaced } : null,
    saves: readerSaves.length, distantGroups: offeredGroups.length,
    // The pair the lead was written from, or why none was: ids, numbers and labels.
    leadPair,
    // A lead held because they said yes to it, or why that hold ended: labels and day counts.
    leadHold,
    // How the person's own answers weighed on this run: counts only.
    answers: { corrections: answers.corrections.length, refused: answers.refused.length,
      signals: answers.refusedSignalIds.size, saves: answers.refusedSaveIds.size },
    // Selection's redundancy step: how many restatements it held back, and
    // whether the standing vectors were centered (P0-1).
    selection: { offered: selected.length, heldBack: selection.redundant, basis: selection.vectors.basis },
    // A state for operators, never rendered: null when fewer than two
    // entries could be placed by their cited signals' vectors.
    distinctness: distinctness ? { board: boardMeasured, ...distinctness } : null }));

  /* WHAT LANDS WITH THEM, IN SHADOW (docs/what-lands.md): the line their own
     past reactions would have put first, worked out beside the one chosen
     above and never read by it. Before the write lock, so nobody waits for
     it, and a failure costs the record alone. Off unless WAKA_LINE_LANDING=1. */
  const newLead = lineLandingAvailable() ? generated.find(entry => !keptWording(entry)) : undefined;
  const homeLine = newLead && generationFailure === null ? await (async () => {
    const shapeOf = (entry: TopOfMindSynthesisEntry) => lineShape({ type: entry.type, body: entry.body,
      savedAt: savesFor(entry).flatMap(id => quality.materials?.get(id)?.createdAt ?? []) });
    /* A retry, or a lead the reviewer refused, leaves a line nothing else was
       weighed against: it is kept as the one candidate it was. */
    const lines = couldLead[0]?.entry.body === newLead.body ? couldLead : [{ entry: newLead, score: null }];
    return { body: newLead.body, choice: await (deps.shadowChoice ?? shadowChoice)(db, input.profileId,
      lines.map(({ entry, score }) => ({ ...shapeOf(entry), score })), now) };
  })().catch((error: unknown) => {
    console.warn('[top-of-mind] shadow order unavailable', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }));
    return null;
  }) : null;

  const written = await db.transaction(async (tx) => {
    await acquireTopOfMindArtifactLock(tx, { profileId: input.profileId });
    await assertGenerationRevision(tx, revision);
    await deps.beforeCommit?.(tx);

    // Re-read under the validated revision/family locks. Any intervening
    // version or edit was rejected above, not blended with stale model output.
    const previous = await loadLiveArtifact(tx, input.profileId);

    // A no-change response may omit entries, but it cannot resurrect a
    // conclusion whose cited support is no longer current. The live snapshot
    // has already projected that support while retaining human choices.
    const validPrevious = previous?.entries.filter(entry => isHumanTouched(entry) ||
      approvedPrevious.has(entryKey(entry))) ?? [];
    // noChange may not carry an old-language quotation or a one-source
    // reading forward. Accept valid replacement entries even when the model
    // incorrectly labels its repair as noChange.
    const preserveCurrent = previous !== null && (generationFailure !== null || selected.length === 0 || holdLead ||
      (modelSaidNoChange && (generated.length === 0 || validPrevious.length === previous.entries.length)));
    const entries = preserveCurrent
      ? carryEverything({...previous,entries:validPrevious
          .map(entry=>isHumanTouched(entry)?entry:{...entry,belief:entry.citedSignalIds.some(id=>selection.contested.get(id)?.length)?null:machineBelief(entry,selectedStatements)??null})}, generated)
      : assembleEntries({ carried: previous?.entries ?? [], generated, held: heldBodies });
    /* STORE THE CHOICE: an accepted lead written from the chosen pair keeps
       that pair; any other entry keeps what its words were stored with. */
    const groundsBefore = new Map((previous?.storedEntries ?? []).flatMap(entry => entry.groundSaveIds?.length ? [[entry.body, entry.groundSaveIds] as const] : []));
    const pairAccepted = new Set(generated.filter(entry => groundsOf(entry.body) && !keptWording(entry)).map(entry => entry.body));
    for (const entry of entries) {
      entry.groundSaveIds = pairAccepted.has(entry.body) && entry.lockedAt === null ? [...groundsOf(entry.body)!] : groundsBefore.get(entry.body) ?? null;
    }

    const unchanged =
      previous !== null &&
      isUnchanged(previous.storedEntries, entries);
    const reason: TopOfMindRevisionReason = previous === null
      ? "initial"
      : unchanged
        ? "no_change"
        : "regenerated";

    // A bad response must neither erase a valid reading nor record success.
    // Prune invalid/stale prior machine text if needed, then fail outside this
    // transaction so that cleanup commits and normal bounded retries apply.
    if (generationFailure !== null && (previous === null || unchanged)) return null;
    /* NO EMPTY FIRST READING (2026-11-28). A live reading with nothing in it
       switched the hunch off for good while saying nothing. With no reading
       yet and nothing to show, write nothing: the hunch keeps speaking from
       the first saves until a reading can. */
    if (previous === null && !entries.some(entry => entry.dismissedAt === null)) {
      await deps.onPublished?.(tx, { profileId: input.profileId, result: { kind: "top_of_mind", topOfMindId: null, version: 0, outcome: "empty" } });
      return 'nothing' as const;
    }
    const created = await writeVersion(tx, {
      profileId: input.profileId,
      previous,
      entries,
      reason,
      now,
      materialAsOf,
    });

    /* Only when the new line is what home says now: not behind one the person
       kept, and not the words that stood there already. */
    const says = entries.find(entry => entry.dismissedAt === null);
    const saidBeforeThis = previous?.storedEntries.filter(entry => entry.dismissedAt === null).sort((a, b) => a.sortOrder - b.sortOrder)[0]?.body;
    if (homeLine && says?.body === homeLine.body && saidBeforeThis !== homeLine.body) {
      try {
        await tx.transaction(async savepoint => {
          const [entry] = await savepoint.select({ id: topOfMindEntries.id }).from(topOfMindEntries)
            .where(and(eq(topOfMindEntries.topOfMindId, created.id), eq(topOfMindEntries.body, homeLine.body))).orderBy(asc(topOfMindEntries.sortOrder)).limit(1);
          if (entry) await recordHomeLineChoice(savepoint, { profileId: input.profileId, topOfMindId: created.id, entryId: entry.id, choice: homeLine.choice });
        });
      } catch (error) {
        console.warn('[top-of-mind] shadow order not kept', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }));
      }
    }

    if (generationFailure === null) await deps.onPublished?.(tx, { profileId: input.profileId, result: { kind: "top_of_mind", topOfMindId: created.id,
      version: created.version, outcome: entries.length === 0 ? "empty" : reason === "no_change" ? "unchanged" : "changed" } });

    return { created, reason, entryCount: entries.length };
  });

  /* Kept now that what was written is in: see `tender-in-reading.ts`. Lost, the next reading asks again. */
  const named = [...(leftAlone as ReadonlySet<string> | null ?? [])];
  if (named.length) {
    try {
      await keepLeftAlone(db, input.profileId, named.map(id => ({ save: quality.materials!.get(id)!, revision: unjudged.get(id)! })), async tx => deps.beforeCommit?.(tx));
    } catch (error) {
      console.warn('[top-of-mind] what to leave alone was not kept', JSON.stringify({ error: error instanceof Error ? error.name : 'unknown' }));
    }
  }

  if (generationFailure !== null) throw generationFailure;
  if (!written) throw new Error('Top of mind publication did not complete');
  if (written === 'nothing') return { status: 'nothing_to_synthesize', topOfMindId: null, version: 0,
    reason: null, entryCount: 0, droppedCitations, lockViolations };
  return {
    status: "versioned",
    topOfMindId: written.created.id,
    version: written.created.version,
    reason: written.reason,
    entryCount: written.entryCount,
    droppedCitations,
    lockViolations,
  };
}
