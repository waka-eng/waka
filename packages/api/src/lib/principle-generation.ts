/**
 * Layer 4 generation: how principles are minted from what survives.
 *
 * The mirror of top-of-mind synthesis in both directions that matter.
 * Selection is by LONGEVITY, not recency — a principle is what keeps being
 * true after the current moment moves on. And generation is mint-or-match
 * into an open, uncapped set (signals-shaped), not a whole-artifact rewrite
 * (top-of-mind-shaped): one candidate at a time, judged against the standing
 * set, merged on overlap, marked contested on genuine collision.
 *
 * Material changes request a deduplicated background pass. The nightly cron
 * recovers missed work. The first human Principle may use two independently
 * grounded signals. Ordinary generation uses three active signals and a reading.
 *
 * Canon: docs/data-model.md ("Principle (layer 4)"); mechanics and the
 * qualification tests: docs/generation.md; phases: docs/goals/principles.md.
 */

import { together } from './together.js';
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { readTrajectory } from './signal-trajectory.js';
import { countStances, readAmbition } from './save-stance.js';

import { createHash } from "node:crypto";
import { readGenerationRevision, assertGenerationRevision, type GenerationRevision } from "./generation-revision.js";
import { assignFirstPrincipleOrigins, directFirstPrinciplePolicy, deedPrincipleOpen, firstPrincipleOrigins, firstPrincipleWording, isDirectFirstPrinciplePolicy, loadFirstPrincipleExcerpts, usesFirstPrincipleBar, FIRST_PRINCIPLE_SIGNAL_COUNT, type FirstPrincipleSignal } from './first-principle-evidence.js';
import { personalEntrySupportCurrent, personalPrincipleSupportCurrent, personalSignalReadable, projectPersonalEntries } from "./personal-output.js";
import { principleProposed, principleRefused } from "./principle-proposal.js";
import { saidNo, saysItAgain } from './said-no.js';
import { signalRefused } from './signal-refusal.js';
import { ANSWER_PROMPT_LINES, paraphrasesRefusedLine } from './person-answers.js';
import { citationStatementCurrent, evidenceSupportCurrent, loadSignalStatementRevisions } from './signal-support-state.js';
import {
  principles,
  principleStatements,
  profilePrincipleHistory,
  principleSignals,
  signals,
  topOfMindEntrySignals,
  topOfMindEntries,
  topOfMinds,
  profiles,
  principleGenerationSteps,
  inspirations,
  feedback,
  saveReactions,
} from "../db/index.js";
import { getDb } from "./db.js";
import { normalizeSupportedLocale } from "./locales.js";
import { selectIndependentEvidence } from './signal-lifecycle.js';
import {loadSignalEvidence} from './review-evidence.js';
import { loadOwnedReadingOriginals, READING_ORIGINAL_LIMIT } from './reading-originals.js';
import { readingSourceFingerprint } from './top-of-mind-quality.js';
import {FIRST_PRINCIPLE_EXCERPT_LIMITS,PRINCIPLE_COMPARISON_LIMITS,PRINCIPLE_DISTILL_CONTEXT_MAX,PRINCIPLE_GROUNDING_LIMITS,PRINCIPLE_INPUT_LIMITS,PRINCIPLE_SAVE_LIMITS,selectPrincipleInput,renderPrincipleDistillContext,renderPrincipleGroundingContext} from './principle-input.js';
import { PRINCIPLE_GATE_VERSION, principleGateTexts, principleRepairInput, principleVoiceIssue, type PrincipleGateSource, type PrincipleVoiceIssue } from './principle-quality.js';
import { hasSaveMaterial, renderSaveMaterial } from './save-material.js';
import { groundNotTender, loadLiftableRead } from './tender.js';
import {parseDistilledPrinciples,parsePrincipleRelation,parsePrincipleGrounding,principleDistillInstruction,principleGroundingInstruction,PRINCIPLE_RELATION_JUDGE_SYSTEM_INSTRUCTION,PRINCIPLE_GROUNDING_SYSTEM_INSTRUCTION} from '../queue/gemini.js';
import {principleMaterialKey} from './principle-material-key.js';
import {principleWork} from './principle-work.js';
import {OPENROUTER_GENERATION_MODEL} from './openrouter-http.js';
import { writePrincipleStatementChain } from "./statement-chains.js";
import {
  getDefaultModelProvider,
  type DistillPrinciplesInput,
  type ModelProvider,
  type FirstPrincipleDirectEvidence,
  type PrincipleCandidate,
  type PrincipleGroundingInput,
} from "./model-provider.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb["transaction"]>[0]>[0];

// ---------------------------------------------------------------------------
// Tuning — the longevity bar. Named exports so docs/generation.md can pin
// them (drift-locked in Phase 6 of the goal), tuned only with real data.
// ---------------------------------------------------------------------------

/** Distinct citing signals a principle must rest on. */
export const PRINCIPLE_MIN_SIGNALS = 3;

/** No calendar wait for an initial principle; evidence is still required. */
export const PRINCIPLE_MIN_SPAN_DAYS = 0;

/** Distinct top-of-mind versions the citing signals were selected into. */
export const PRINCIPLE_MIN_TOM_APPEARANCES = 1;

/** Statement ceiling — a principle is a directive, not an essay. */
export const PRINCIPLE_MAX_STATEMENT_LENGTH = 200;

/** How many of the person's newest saves are read for "came back while
    saving other things" (the same read top of mind makes for its clock). */
const PRINCIPLE_CLOCK_SAVES = 400;

/** Candidates one nightly distillation may propose for one profile. */
export const PRINCIPLE_MAX_CANDIDATES_PER_RUN = 3;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * E2e cannot wait 45 days or for midnight, so the bars accept env overrides —
 * honored only when the variable is set, absent in deployed configuration.
 * The exported constants stay the truth the docs pin.
 */
function bar(name: "SPAN" | "SIGNALS" | "TOM"): number {
  const override = process.env[`WAKA_PRINCIPLE_MIN_${name}_OVERRIDE`];
  if (override !== undefined && override !== "") {
    const parsed = Number.parseInt(override, 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return name === "SPAN"
    ? PRINCIPLE_MIN_SPAN_DAYS
    : name === "SIGNALS"
      ? PRINCIPLE_MIN_SIGNALS
      : PRINCIPLE_MIN_TOM_APPEARANCES;
}

// ---------------------------------------------------------------------------
// Pure arithmetic — what the unit tests pin.
// ---------------------------------------------------------------------------

export interface CitationEvidence {
  signalId: string;
  statement: string;
  /** Evidence timestamps of the signal itself. */
  evidenceAt: Date[];
  /** Distinct meaningful reading versions; no-change audits share their anchor. */
  tomVersionIds: string[];
  /** Current evidence identity; dates alone cannot distinguish edited sources. */
  supportKey?: string;
  /** Bounded direct capture IDs already authorized by current signal edges. */
  originalIds?: string[];
  /** Every direct capture the signal rests on, for its stances (shadow). */
  inspirationIds?: string[];
}

export interface EligibilityVerdict {
  eligible: boolean;
  distinctSignals: number;
  spanDays: number;
  tomAppearances: number;
}

/**
 * The longevity bar, applied to one set of citing signals.
 *
 * Span is the first-to-last across the UNION of the signals' evidence — the
 * theme's lifetime, not any one signal's. Top-of-mind appearances count
 * distinct versions in which ANY citing signal was selected: survival of the
 * theme, however it was worded that week.
 */
export function computeCitationEligibility(
  citations: CitationEvidence[],
  now: Date,
): EligibilityVerdict {
  const distinctSignals = Math.min(new Set(citations.map(row=>row.signalId)).size,
    new Set(citations.map((row) => row.statement.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase())).size);

  const times = citations
    .flatMap((row) => row.evidenceAt)
    .map((date) => date.getTime())
    .filter((t) => Number.isFinite(t) && t <= now.getTime());
  const spanDays =
    times.length < 2 ? 0 : (Math.max(...times) - Math.min(...times)) / MS_PER_DAY;

  const tomAppearances = new Set(citations.flatMap((row) => row.tomVersionIds)).size;

  return {
    eligible:
      distinctSignals >= bar("SIGNALS") &&
      citations.every((row) => row.evidenceAt.some((at) => at <= now)) &&
      spanDays >= bar("SPAN") &&
      tomAppearances >= bar("TOM"),
    distinctSignals,
    spanDays,
    tomAppearances,
  };
}

/**
 * Where a new principle lands in the order.
 *
 * Rank is THE tie-breaker, so its maintenance is deliberately dumb: append
 * at the bottom, always. When the owner has arranged the order (any row
 * carries owner_ranked_at), that arrangement is sticky and generation never
 * re-sorts — this function is the whole of what generation may do to rank.
 */
export function nextRank(existing: Array<{ rank: number }>): number {
  return existing.length === 0 ? 1 : Math.max(...existing.map((row) => row.rank)) + 1;
}

/**
 * What happens to a standing principle whose citations no longer clear the
 * bar. Declared or edited wording stays, with lost support recorded. Only an
 * unedited minted claim is removed. A disagreement survives either outcome
 * for preserved words, and still-eligible rows are untouched.
 */
export function reconcileAction(
  row: { origin: "minted" | "declared"; state: "held" | "aspirational" | "contested"; lockedAt?: Date | null; refused?: boolean },
  stillEligible: boolean,
): "keep" | "demote" | "remove" {
  /* A refused proposal is shown nowhere; it is the memory of the no, and
     losing its support is no reason to forget what the person said. */
  if (row.state === "aspirational" || stillEligible || row.refused) return "keep";
  return row.origin === "declared" || row.lockedAt != null ? "demote" : "remove";
}

/** Redemption: only an aspirational principle promotes, and only on the bar. */
export function promoteDecision(
  state: "held" | "aspirational" | "contested",
  eligible: boolean,
): boolean {
  return state === "aspirational" && eligible;
}

// ---------------------------------------------------------------------------
// Evidence loading
// ---------------------------------------------------------------------------

async function loadCitationEvidence(
  db: WakaDb | WakaTx,
  profileId: string,
  signalRows: Array<{id:string;statement:string}>,
): Promise<Map<string, CitationEvidence>> {
  const out = new Map<string, CitationEvidence>();
  const signalIds=signalRows.map(row=>row.id);
  if (signalIds.length === 0) return out;
  for (const row of signalRows) {
    out.set(row.id, { signalId: row.id, statement:row.statement, evidenceAt: [], tomVersionIds: [] });
  }
  // Dated by the CAPTURE that witnesses it, not by when the link was noticed
  // — same rule as confidence and selection. The span describes the
  // theme's lifetime in the profile's history; a retroactively cited old save
  // must widen it with its own date, not collapse it to the day of noticing.
  // (A room mind's public-member evidence branch retired with the room engine.)
  const witnesses=(await loadSignalEvidence(db,profileId,signalIds)).witnesses;
  for (const [id, rows] of witnesses) {
    const bucket = out.get(id)!;
    bucket.evidenceAt = selectIndependentEvidence(rows).map(row => row.createdAt);
    // Review-only witnesses retain their normal support, but this excerpt path
    // reads only direct citations with an owned personal material revision.
    const direct = rows.filter(row => row.lineage?.kind === 'inspiration')
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()
        || a.lineage!.unitId.localeCompare(b.lineage!.unitId));
    bucket.originalIds = [...new Set([direct[0], direct.at(-1)].flatMap(row => row?.lineage?.unitId ?? []))];
    bucket.inspirationIds = [...new Set(direct.flatMap(row => row.lineage?.unitId ?? []))];
  }

  {
    // Metadata only. Personal revisions include authorized reflection/media
    // edits; review material hashes include the answer and referenced sources.
    // Neither a support check timestamp nor an audit version belongs here.
    const identities=await db.execute<{signalId:string;kind:string;unitId:string;sourceId:string;revision:string}>(sql`
      SELECT e.signal_id AS "signalId",'inspiration' AS kind,e.inspiration_id::text AS "unitId",
        e.inspiration_id::text AS "sourceId",r.personal_revision::text AS revision
      FROM signal_evidence e
      JOIN signals s ON s.id=e.signal_id AND s.profile_id=e.profile_id
      JOIN inspiration_revisions r ON r.inspiration_id=e.inspiration_id AND r.profile_id=e.owner_profile_id
      WHERE e.profile_id=${profileId}::uuid AND e.owner_profile_id=${profileId}::uuid
        AND e.signal_id IN (${sql.join(signalIds.map(id=>sql`${id}::uuid`),sql`,`)})
        AND ${evidenceSupportCurrent('e','s')}
      UNION ALL
      SELECT e.signal_id AS "signalId",'review' AS kind,e.session_id::text AS "unitId",
        e.answer_id::text AS "sourceId",r.material_hash AS revision
      FROM signal_review_evidence e
      JOIN signals s ON s.id=e.signal_id AND s.profile_id=e.profile_id
      JOIN review_signal_support r ON r.profile_id=e.profile_id AND r.signal_id=e.signal_id AND r.answer_id=e.answer_id
      WHERE e.profile_id=${profileId}::uuid
        AND e.signal_id IN (${sql.join(signalIds.map(id=>sql`${id}::uuid`),sql`,`)})
        AND review_evidence_current(e.profile_id,e.signal_id,e.answer_id,s.statement_revision) IS TRUE`);
    const currentUnits=new Map([...witnesses].map(([id,rows])=>[id,new Set(rows.map(row=>`${row.lineage!.kind}:${row.lineage!.unitId}`))]));
    const keys=new Map<string,Set<string>>();
    for(const row of identities){
      if(!currentUnits.get(row.signalId)?.has(`${row.kind}:${row.unitId}`))continue;
      const values=keys.get(row.signalId)??new Set<string>();
      values.add(JSON.stringify([row.kind,row.sourceId,row.revision]));keys.set(row.signalId,values);
    }
    for(const [id,bucket] of out)bucket.supportKey=createHash('sha256').update(JSON.stringify([...(keys.get(id)??[])].sort())).digest('hex');
  }

  const tomRows = await db
    .select({ signalId: topOfMindEntrySignals.signalId,
      // Validate support on the actual cited row below, but do not count an
      // unchanged audit copy as a new appearance or a new paid-work identity.
      // Keeping this separate from filtering rows preserves current support
      // when the latest copy refreshed citations to a new signal revision.
      topOfMindId: sql<string>`CASE WHEN ${topOfMinds.reason} = 'no_change' THEN COALESCE((
        SELECT meaningful.id FROM top_of_minds meaningful
        WHERE meaningful.profile_id IS NOT DISTINCT FROM ${topOfMinds.profileId}
          AND meaningful.group_id IS NOT DISTINCT FROM ${topOfMinds.groupId}
          AND meaningful.version <= ${topOfMinds.version}
          AND meaningful.reason <> 'no_change'
        ORDER BY meaningful.version DESC, meaningful.created_at DESC LIMIT 1
      ), ${topOfMinds.id}) ELSE ${topOfMinds.id} END`,
    })
    .from(topOfMindEntrySignals)
    .innerJoin(signals, eq(signals.id, topOfMindEntrySignals.signalId))
    .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, topOfMindEntrySignals.entryId))
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(
      and(
        eq(topOfMinds.profileId, profileId),
        inArray(topOfMindEntrySignals.signalId, signalIds),
        citationStatementCurrent('top_of_mind_entry_signals'),
        personalEntrySupportCurrent(profileId),
      ),
    );
  for (const row of tomRows) {
    if (row.signalId === null) continue;
    const bucket = out.get(row.signalId);
    if (bucket && !bucket.tomVersionIds.includes(row.topOfMindId)) {
      bucket.tomVersionIds.push(row.topOfMindId);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The nightly run
// ---------------------------------------------------------------------------

export interface RefreshPrinciplesResult {
  status: "below_bar" | "no_candidates" | "evaluated" | "superseded";
  minted: number;
  attached: number;
  conflicts: number;
  redeemed: number;
  dropped: number;
}

export interface PrincipleGenerationDependencies {
  db?: WakaDb;
  modelProvider?: ModelProvider;
  now?: Date;
  /** No network calls: verify the worker still owns its claim at commit. */
  beforeCommit?: (tx: Pick<WakaTx, "select">) => Promise<void>;
  beforeProgress?: (tx:WakaTx)=>Promise<void>;
  jobId?:string;
  billingProfileId?:string;
  expectedMaterialKey?:string;
}

/** A pattern the person said no to is in neither path (`signal-refusal.ts`).
 * Prefer the established active-signal/reading bar. Only an unserved human
 * profile may use the first-Principle evidence, with direct owned origins. */
export async function loadPrincipleMaterial(db: WakaDb | WakaTx, profileId: string, now = new Date()) {
  const [[profile],held] = await together(()=>db.select({ preferredLocale:profiles.preferredLocale,type:profiles.type,accountId:profiles.accountId,
    history:profilePrincipleHistory.profileId,firstPrincipleId:profilePrincipleHistory.firstPrincipleId,
    deedMints:profilePrincipleHistory.deedMints,deedOpen:deedPrincipleOpen(sql`${profiles.id}`) })
    .from(profiles).leftJoin(profilePrincipleHistory,eq(profilePrincipleHistory.profileId,profiles.id))
    .where(eq(profiles.id,profileId)).limit(1),
  ()=>db.select({ id:signals.id,statement:signals.statement,
    lastEvidenceAt:signals.lastEvidenceAt, updatedAt:signals.updatedAt })
    .from(signals).where(and(eq(signals.profileId,profileId),eq(signals.status,'active'),personalSignalReadable(profileId),sql`NOT ${signalRefused()}`)));
  const groupProfile=profile?.type==='group',activeSignals=groupProfile?[]:held;
  const evidence=await loadCitationEvidence(db,profileId,activeSignals);
  const ordinary=computeCitationEligibility([...evidence.values()],now);
  const firstSignals: Array<FirstPrincipleSignal & { statement:string;lastEvidenceAt:Date|null }> = [];
  if (profile?.type==='human' && profile.accountId && profile.deedOpen) {
    const rows=await db.execute<{ id:string;statement:string;wording:string;last_evidence_at:string|null;
      origins:FirstPrincipleSignal['origins'] }>(sql`
      SELECT signals.id,signals.statement,${firstPrincipleWording(sql`signals.statement`)} AS wording,
        signals.last_evidence_at::text, origin.origins
      FROM signals CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id',o.id,'fingerprint',o.fingerprint,'revision',o.revision) ORDER BY o.fingerprint) AS origins
        FROM (${firstPrincipleOrigins(profileId,sql`signals.id`)}) o
      ) origin
      WHERE ${personalSignalReadable(profileId)} AND NOT ${signalRefused()} AND signals.status IN ('active','emerging') AND origin.origins IS NOT NULL
        /* A later deed principle stands on what no principle yet cites. */
        AND NOT EXISTS (SELECT 1 FROM principle_signals cited WHERE cited.signal_id=signals.id AND cited.profile_id=${profileId}::uuid)
      ORDER BY signals.last_evidence_at DESC NULLS LAST,signals.id LIMIT ${PRINCIPLE_INPUT_LIMITS.signals}`);
    firstSignals.push(...rows.map(row=>({...row,lastEvidenceAt:row.last_evidence_at?new Date(row.last_evidence_at):null})));
  }
  const first=assignFirstPrincipleOrigins(firstSignals);
  return { activeSignals,evidence,groupProfile,firstSignals,firstPrincipleId:profile?.firstPrincipleId??null,deedMints:profile?.deedMints??0,
    mode:first?'first' as const:ordinary.eligible?'ordinary' as const:null,ordinaryAvailable:ordinary.eligible,
    preferredLocale:profile?.preferredLocale??'en-US',
    eligibility:first&&!ordinary.eligible?{eligible:true,distinctSignals:FIRST_PRINCIPLE_SIGNAL_COUNT,spanDays:0,tomAppearances:0}:ordinary };
}

type FirstPrincipleExcerpt = Awaited<ReturnType<typeof loadFirstPrincipleExcerpts>>[number];
type DirectEvidence = FirstPrincipleDirectEvidence & {source:FirstPrincipleExcerpt};

/** At most one owned original-material SELECT, only for valid candidates.
 * The fixed shortlist uses the earliest and latest direct citations per signal.
 * Interleave them so one signal cannot fill the budget ahead of all others. */
async function addGroundingOriginals(
  db: WakaDb,
  revision: GenerationRevision,
  evidence: ReadonlyMap<string, Pick<CitationEvidence,'originalIds'>>,
  input: PrincipleGroundingInput,
  required: NonNullable<ReturnType<typeof assignFirstPrincipleOrigins>> = [],
  direct?: DirectEvidence,
) {
  const linked = new Map<string, string[]>(required.map(({signalId,origin})=>[origin.id,[signalId]]));
  for (const offset of [0, 1]) {
    for (const signal of input.signals) {
      const id = evidence.get(signal.id)?.originalIds?.[offset];
      if (!id || (!linked.has(id) && linked.size === READING_ORIGINAL_LIMIT)) continue;
      linked.set(id, [...new Set([...(linked.get(id) ?? []), signal.id])]);
    }
  }
  const exposed=new Set<string>();
  if (!linked.size) return exposed;

  const rows = await db.transaction(async tx => {
    const current = await readGenerationRevision(tx, { profileId: revision.profileId });
    if (current?.revision !== revision.revision) throw new Error('Generation inputs changed; retry current inputs');
    return loadOwnedReadingOriginals(tx, revision.profileId, [...linked.keys()]);
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

  const byId = new Map(rows.map(row => [row.id, row]));
  const seen = new Set<string>();
  const originals: NonNullable<PrincipleGroundingInput['originals']> = [];
  for (const [id, signalIds] of linked) {
    const row = byId.get(id);
    if (!row) continue;
    const designated = direct?.source.origin.id===id ? direct : undefined;
    if (designated && !row.text.startsWith(designated.source.text)) continue;
    const clipped = row.text.slice(0,400);
    const inspirationText = designated && !clipped.includes(designated.quote)
      ? designated.source.text : row.text.trim() ? clipped : undefined;
    const answer = designated ? undefined : row.reflections[0];
    const reflection = answer?.slice(0, 400);
    // Omit repeated visible excerpts. Longer, clipped originals may differ
    // beyond this prefix; the review never treats a prefix as a full match.
    const fingerprint = readingSourceFingerprint([inspirationText ?? '']) ?? readingSourceFingerprint([reflection ?? '']);
    if (!fingerprint || seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    originals.push({ signalIds, kind: row.kind, inspirationText, reflection,
      ...(designated?{sourceNumber:designated.sourceNumber}:{}),
      partial: row.text.length > (inspirationText?.length??400) || (answer?.length ?? 0) > 400 || row.reflections.length > 1 });
    if (renderPrincipleGroundingContext({ ...input, originals }).length > PRINCIPLE_GROUNDING_LIMITS.characters) {
      originals.pop();
      break;
    }
    exposed.add(id);
    if (originals.length === 12) break;
  }
  if (originals.length) input.originals = originals;
  return exposed;
}

/**
 * THE SAVES BEHIND THE SIGNALS (insight goal, phase 5, 2026-11-28).
 * Distillation read only signal statements, so a principle could never be
 * said in the person's own nouns. Each offered signal now brings its earliest
 * and latest direct saves, rendered by `renderSaveMaterial` as the reader's
 * are, interleaved so one signal cannot fill the budget, within their own
 * character budget (never at a signal's expense). A save already shown as a
 * first-Principle excerpt is not shown twice. One owned SELECT under the
 * captured revision. Returns, per signal, the save ids and texts it showed,
 * for the noun gate and the why-it-surfaced line.
 */
async function addDistillSaves(
  db: WakaDb,
  revision: GenerationRevision,
  input: DistillPrinciplesInput,
  evidence: ReadonlyMap<string, Pick<CitationEvidence,'originalIds'>>,
  firstById: ReadonlyMap<string, FirstPrincipleSignal>,
  excerpted: ReadonlySet<string>,
): Promise<Map<string, { saveIds: string[]; texts: PrincipleGateSource[] }>> {
  const shown = new Map<string, { saveIds: string[]; texts: PrincipleGateSource[] }>();
  const note = (signalId: string, saveId: string | null, texts: readonly PrincipleGateSource[]) => {
    const row = shown.get(signalId) ?? { saveIds: [], texts: [] };
    if (saveId && !row.saveIds.includes(saveId)) row.saveIds.push(saveId);
    row.texts.push(...texts);
    shown.set(signalId, row);
  };
  // A first-Principle excerpt is a save the writer already reads.
  for (const excerpt of input.firstSaveExcerpts ?? []) for (const id of excerpt.signalIds) note(id, null, [{ text: excerpt.text }]);
  const linked = new Map<string, string[]>();
  for (const offset of [0, 1]) {
    for (const signal of input.signals) {
      const direct = evidence.get(signal.id)?.originalIds ?? [];
      const ids = direct.length ? direct : firstById.get(signal.id)?.origins.map(origin => origin.id) ?? [];
      const id = ids[offset];
      if (!id || excerpted.has(id) || (!linked.has(id) && linked.size === PRINCIPLE_SAVE_LIMITS.saves)) continue;
      linked.set(id, [...new Set([...(linked.get(id) ?? []), signal.id])]);
    }
  }
  if (!linked.size) return shown;
  const materials = await db.transaction(async tx => {
    const current = await readGenerationRevision(tx, { profileId: revision.profileId });
    if (current?.revision !== revision.revision) throw new Error('Generation inputs changed; retry current inputs');
    return loadLiftableRead(tx, revision.profileId, [...linked.keys()]);
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  // Their own budget, and never into the room the one repair's notes need.
  const budget = Math.min(renderPrincipleDistillContext(input).length + PRINCIPLE_SAVE_LIMITS.promptCharacters,
    PRINCIPLE_DISTILL_CONTEXT_MAX - PRINCIPLE_SAVE_LIMITS.repairCharacters);
  const saves: NonNullable<DistillPrinciplesInput['saves']> = [];
  for (const [id, signalIds] of linked) {
    const material = materials.get(id);
    if (!material || !hasSaveMaterial(material)) continue;
    saves.push({ signalIds, material: renderSaveMaterial(material, PRINCIPLE_SAVE_LIMITS.saveCharacters) });
    // Whole saves only: one that does not fit is left out, never cut further.
    if (renderPrincipleDistillContext({ ...input, saves }).length > budget) { saves.pop(); continue; }
    for (const signalId of signalIds) note(signalId, id, principleGateTexts(material));
  }
  if (saves.length) input.saves = saves;
  return shown;
}

/** What a minted row keeps of the writer's `over` and `unless`: both
 * trimmed, an exception only beside an option, and nothing when the rule is
 * one-sided. The caller has already put the candidate through the gates. */
export function storedTradeoff(candidate: { over?: string | null; unless?: string | null }): { chosenOver: string | null; unlessWhen: string | null } {
  const chosenOver = candidate.over?.trim() || null;
  return { chosenOver, unlessWhen: chosenOver ? candidate.unless?.trim() || null : null };
}

export async function refreshPrinciplesForProfile(
  input: { profileId: string },
  deps: PrincipleGenerationDependencies = {},
): Promise<RefreshPrinciplesResult> {
  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const none: RefreshPrinciplesResult = {
    status: "below_bar",
    minted: 0,
    attached: 0,
    conflicts: 0,
    redeemed: 0,
    dropped: 0,
  };
  if(deps.jobId){
    const [done]=await db.select({response:principleGenerationSteps.response}).from(principleGenerationSteps)
      .where(and(eq(principleGenerationSteps.profileId,input.profileId),eq(principleGenerationSteps.jobId,deps.jobId),eq(principleGenerationSteps.kind,'publication'),eq(principleGenerationSteps.status,'ready'))).limit(1);
    if(done?.response)return done.response as RefreshPrinciplesResult;
  }
  // The cheap gate: active signals with their longevity stats. Capture the
  // evidence links and generation revision together before any model input.
  const snapshot = await db.transaction(async tx => {
    const revision = await readGenerationRevision(tx, { profileId: input.profileId });
    if (!revision) return null;
    return { revision, material: await loadPrincipleMaterial(tx, input.profileId, now) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  if (!snapshot) return none;
  const { revision, material } = snapshot;
  const { activeSignals, evidence } = material;
  /* The person's own saves, for "came back while saving other things"
     (`signal-trajectory.ts`); read once, dates only. */
  const allSavesAt = (await db.select({ at: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, input.profileId), isNull(inspirations.memoryExcludedAt)))
    .orderBy(desc(inspirations.createdAt)).limit(PRINCIPLE_CLOCK_SAVES)).map(row => row.at);
  const enduranceOf = (dates: readonly Date[]) => readTrajectory([...new Map(dates.map(date => [date.getTime(), date])).values()], now, { allSavesAt });
  if(deps.expectedMaterialKey&&deps.expectedMaterialKey!==principleMaterialKey(material))return {...none,status:'superseded'};
  if (!material.mode) return none;
  const first=material.mode==='first';
  const ordinary=material.ordinaryAvailable;
  const inputSignals=first
    ?[...new Map([...(ordinary?activeSignals:[]),...material.firstSignals].map(row=>[row.id,row])).values()]
    :activeSignals;
  const firstById=new Map(material.firstSignals.map(row=>[row.id,row]));

  const provider = deps.modelProvider ?? (await getDefaultModelProvider());
  const [profileRow] = await db
    .select({ preferredLocale: profiles.preferredLocale, type: profiles.type })
    .from(profiles)
    .where(eq(profiles.id, input.profileId))
    .limit(1);
  const preferredLocale = normalizeSupportedLocale(profileRow?.preferredLocale);
  /* "Is this you?" is asked of a person. A retained agent profile has nobody
     to ask, so what is minted there is held as it always was. */
  const asksThePerson = profileRow?.type === "human";

  const existing = await db
    .select({ ...getTableColumns(principles), supportCurrent: personalPrincipleSupportCurrent(input.profileId, PRINCIPLE_MIN_SIGNALS),
      /* Asked and answered No (principle-proposal.ts): out of every view,
         and still here so the same sentence is not proposed again. */
      refused: principleRefused() })
    .from(principles)
    .where(eq(principles.profileId, input.profileId)).orderBy(asc(principles.rank),asc(principles.id));

  /* What they said no to or put right, as a pattern, a guess or a line, is not
     asked as a principle, from whatever other patterns: compared in code. One
     refused AS a principle is a row of its own, and a candidate attaches to it below. */
  const refusedAlready = (await saidNo(db, input.profileId)).filter((row) => !existing.some((own) => own.statement === row.words));

  /* A PROPOSAL THEY REWROTE (founder, 2026-12-26). The row's statement is
     their wording and stays the canonical one everywhere; the sentence it
     replaced is the newest machine row of its own statement chain. The
     latest few pairs go to the proposer so the next one is written in
     their register. Only this profile's rows. */
  const rewrittenIds = existing.filter((row) => row.origin === 'minted' && row.lockedAt !== null)
    .sort((a, b) => b.lockedAt!.getTime() - a.lockedAt!.getTime()).slice(0, ANSWER_PROMPT_LINES).map((row) => row.id);
  const rewrittenFrom = new Map<string, string>();
  if (rewrittenIds.length) {
    const chain = await db.select({ principleId: principleStatements.principleId, statement: principleStatements.statement })
      .from(principleStatements)
      .where(and(eq(principleStatements.profileId, input.profileId), inArray(principleStatements.principleId, rewrittenIds),
        inArray(principleStatements.reason, ['minted', 'reverted'])))
      .orderBy(desc(principleStatements.createdAt), desc(principleStatements.id));
    for (const row of chain) {
      const current = existing.find((principle) => principle.id === row.principleId)?.statement;
      if (!rewrittenFrom.has(row.principleId) && row.statement !== current) rewrittenFrom.set(row.principleId, row.statement);
    }
  }

  const [liveTom] = ordinary ? await db
    .select({ id: topOfMinds.id })
    .from(topOfMinds)
    .where(and(eq(topOfMinds.profileId, input.profileId), eq(topOfMinds.status, "live")))
    .limit(1) : [];
  const storedEntries = liveTom
    ? await db
        .select()
        .from(topOfMindEntries)
        .where(and(eq(topOfMindEntries.topOfMindId, liveTom.id), groundNotTender(input.profileId, topOfMindEntries.groundSaveIds)))
    : [];
  /* A line the person said no to is not "current": it is still stored on
     the live version (fading never deletes) but the proposer must not read
     it as what is on their mind, nor take its signals as the focus. Chat
     context already leaves it out (`conversation-readings.ts`). */
  const currentEntries = (await projectPersonalEntries(db, input.profileId, storedEntries)).entries
    .filter((entry) => !entry.supportChanged && entry.dismissedAt === null);

  const focus=currentEntries.length?await db.select({id:topOfMindEntrySignals.signalId}).from(topOfMindEntrySignals)
    .where(inArray(topOfMindEntrySignals.entryId,currentEntries.map(row=>row.id))):[];
  const distillInput=selectPrincipleInput({
    profileId: input.profileId,
    preferredLocale,
    ...(first?{firstPrinciple:true as const,...(ordinary?{ordinaryAvailable:true as const}:{})}:{}),
    signals: inputSignals.map((row) => {
      const stats = evidence.get(row.id);
      const times = (stats?.evidenceAt ?? []).map((d) => d.getTime());
      return {
        id: row.id,
        statement: row.statement,
        evidenceCount: stats?.evidenceAt.length??firstById.get(row.id)?.origins.length??0,
        firstEvidenceAt: times.length ? new Date(Math.min(...times)) : null,
        lastEvidenceAt: row.lastEvidenceAt,
        tomAppearances: stats?.tomVersionIds.length ?? 0,
        ...(stats ? (({ episodes, returns }) => ({ episodes, returns }))(enduranceOf(stats.evidenceAt)) : {}),
      };
    }),
    currentPrinciples: existing.filter((row) => row.supportCurrent || row.lockedAt !== null || row.origin === 'declared' || row.refused).map((row) => ({
      id: row.id,
      statement: row.statement,
      state: row.supportCurrent || row.state === 'contested' ? row.state : 'aspirational',
      // The person's answers to earlier proposals, said as what they are.
      ...(row.refused ? { refused: true as const } : {}),
      ...(rewrittenFrom.has(row.id) ? { was: rewrittenFrom.get(row.id)! } : {}),
    })),
    currentEntries: currentEntries.map((row) => ({ body: row.body })),
  },new Set(focus.flatMap(row=>row.id?[row.id]:[])));
  if(first&&!ordinary&&!assignFirstPrincipleOrigins(material.firstSignals.filter(row=>distillInput.signals.some(signal=>signal.id===row.id))))return none;
  const firstSources = new Map<number, FirstPrincipleExcerpt>();
  /* Each first-principle origin's stance (save-stance.ts), for the screen below. */
  let stanceById = new Map<string, 'did' | 'means' | 'admires'>();
  if(first){
    /* WHAT THEY DID, NOT ONLY WHAT THEY SAID (goal: principles-as-context,
       Phase 1b). Live, months of reflective saves gave no first principle:
       the rule wanted a stated default, and people mostly save what they did
       or admire. The save's stance, gated to their own words, tells them apart.
       Only twelve saves are shortlisted and eight shown, so the signals
       resting on what the person did go first, then what they mean, then the
       rest, each group in its own order: a person with many signals does not
       lose the saves the rule stands on to the cut. */
    const originIds = [...new Set(distillInput.signals.flatMap(row => firstById.get(row.id)?.origins.map(origin => origin.id) ?? []))];
    stanceById = new Map((originIds.length ? await db.select({ id: saveReactions.inspirationId, stance: saveReactions.stance }).from(saveReactions)
      .where(and(eq(saveReactions.profileId, input.profileId), inArray(saveReactions.inspirationId, originIds))) : [])
      .flatMap(row => row.stance === 'did' || row.stance === 'means' || row.stance === 'admires' ? [[row.id, row.stance] as const] : []));
    const rankOf: Record<string, number> = { did: 0, means: 1 };
    const stanceRank = (signalId: string) => Math.min(2, ...(firstById.get(signalId)?.origins ?? [])
      .map(origin => rankOf[stanceById.get(origin.id) ?? ''] ?? 2));
    const byStance = distillInput.signals.map(row => row.id).sort((a, b) => stanceRank(a) - stanceRank(b));
    const sources = await db.transaction(async tx => {
      const current = await readGenerationRevision(tx, { profileId: input.profileId });
      if (current?.revision !== revision.revision) throw new Error('Generation inputs changed; retry current inputs');
      return loadFirstPrincipleExcerpts(tx, input.profileId, byStance, firstById);
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    const seen = new Set<string>();
    const firstSaveExcerpts: NonNullable<typeof distillInput.firstSaveExcerpts> = [];
    const excerptBudget = Math.min(PRINCIPLE_INPUT_LIMITS.characters,
      renderPrincipleDistillContext(distillInput).length + FIRST_PRINCIPLE_EXCERPT_LIMITS.promptCharacters);
    for (const source of sources) {
      const fingerprint = readingSourceFingerprint([source.text]);
      if (!fingerprint || seen.has(fingerprint)) continue;
      const sourceNumber = firstSaveExcerpts.length + 1;
      const stance = stanceById.get(source.origin.id);
      firstSaveExcerpts.push({sourceNumber,signalIds:source.signalIds,text:source.text,partial:source.partial,...(stance?{stance}:{})});
      if (renderPrincipleDistillContext({ ...distillInput, firstSaveExcerpts }).length > excerptBudget) {
        firstSaveExcerpts.pop();
        continue;
      }
      seen.add(fingerprint);
      firstSources.set(sourceNumber,source);
      if (firstSaveExcerpts.length === FIRST_PRINCIPLE_EXCERPT_LIMITS.excerpts) break;
    }
    if (firstSaveExcerpts.length) distillInput.firstSaveExcerpts = firstSaveExcerpts;
  }
  const shownSaves = await addDistillSaves(db, revision, distillInput, evidence, firstById,
    new Set([...firstSources.values()].map(source => source.origin.id)));
  const billingProfileId=deps.billingProfileId??input.profileId;
  // The grounding contract changed. Completed job publications still short-circuit
  // above; unfinished work must not reuse a verdict on the old input.
  const inputHash=createHash('sha256').update(JSON.stringify({profileId:input.profileId,policy:'principle-work-v2',gate:PRINCIPLE_GATE_VERSION,
    provider:provider.name??'injected',models:provider.pinnedModel?[provider.pinnedModel]:provider.name==='openrouter'
      ?[process.env.WAKA_MODEL_PRINCIPLES?.trim()||OPENROUTER_GENERATION_MODEL,process.env.WAKA_MODEL_PRINCIPLE_JUDGE?.trim()||OPENROUTER_GENERATION_MODEL]
      :['gemini-3.1-flash-lite'],limits:{input:PRINCIPLE_INPUT_LIMITS,comparison:PRINCIPLE_COMPARISON_LIMITS,grounding:PRINCIPLE_GROUNDING_LIMITS},
    prompts:[principleDistillInstruction(distillInput),PRINCIPLE_RELATION_JUDGE_SYSTEM_INSTRUCTION,PRINCIPLE_GROUNDING_SYSTEM_INSTRUCTION],context:renderPrincipleDistillContext(distillInput),material:principleMaterialKey(material),distillInput,
    standing:existing.map(row=>({id:row.id,statement:row.statement,revision:String(row.statementRevision),rank:row.rank,state:row.state,origin:row.origin,locked:row.lockedAt!==null,supported:row.supportCurrent,conflictsWithId:row.conflictsWithId}))})).digest('hex');
  const work=principleWork({db,profileId:input.profileId,billingProfileId,inputHash,revision,jobId:deps.jobId,beforeProgress:deps.beforeProgress});
  const distill=(request:DistillPrinciplesInput)=>(value:unknown)=>({candidates:parseDistilledPrinciples(value,request).candidates.slice(0,PRINCIPLE_MAX_CANDIDATES_PER_RUN)});
  const distilled=await work.run('distill',()=>provider.distillPrinciples(distillInput),distill(distillInput));
  const recordPublication=async(tx:WakaTx,result:RefreshPrinciplesResult)=>{
    if(deps.jobId)await tx.insert(principleGenerationSteps).values({profileId:input.profileId,billingProfileId,jobId:deps.jobId,inputHash,stepKey:'publication',kind:'publication',status:'ready',response:result,finishedAt:new Date()});
    await tx.update(principleGenerationSteps).set({response:null}).where(and(eq(principleGenerationSteps.profileId,input.profileId),eq(principleGenerationSteps.kind,'model')));
  };

  const result: RefreshPrinciplesResult = { ...none, status: "no_candidates" };
  const activeIds = new Set(distillInput.signals.map((row) => row.id));

  let valid: PrincipleCandidate[] = [];
  // Set inside `screen`; the casts keep TypeScript from narrowing them to their initial values.
  let firstCandidate = undefined as PrincipleCandidate|undefined;
  let firstOriginals = null as ReturnType<typeof assignFirstPrincipleOrigins>;
  let firstDirect = undefined as DirectEvidence | undefined;
  /* IN THE PERSON'S OWN NOUNS (insight goal, phase 5). A candidate that
     clears the structural checks must also reuse a concrete word from the
     saves shown behind its cited signals and pass the reader's voice gates.
     Returns what those gates refused. */
  const screen=(candidates:PrincipleCandidate[])=>{
    let unsound=0;
    const refused:Array<{index:number;issue:PrincipleVoiceIssue}>=[];
    for (const [index,candidate] of candidates.slice(0, PRINCIPLE_MAX_CANDIDATES_PER_RUN).entries()) {
      const statement = candidate.statement.trim();
      const cited = [...new Set(candidate.citedSignalIds)];

      const verdict = computeCitationEligibility(
        cited.map((id) => evidence.get(id)!).filter(Boolean),
        now,
      );
      const ordinaryCandidate=ordinary&&verdict.eligible&&cited.every(id=>evidence.has(id));
      let assigned: ReturnType<typeof assignFirstPrincipleOrigins> = null;
      let direct: DirectEvidence | undefined;
      if (first && !ordinaryCandidate && !firstCandidate) {
        if (cited.length===FIRST_PRINCIPLE_SIGNAL_COUNT) {
          assigned=assignFirstPrincipleOrigins(cited.flatMap(id=>firstById.has(id)?[firstById.get(id)!]:[]));
          /* ADMIRATION NEVER STANDS ALONE (founder's yes, 2026-12-09): an
             inference whose every cited save is one the person only admired
             is refused, whatever the writer said. Unread stances do not
             refuse: a save from before stances were read keeps the old bar. */
          if (assigned && assigned.every(row => stanceById.get(row.origin.id) === 'admires')) assigned = null;
        } else if (cited.length===1 && candidate.directEvidence) {
          const source=firstSources.get(candidate.directEvidence.sourceNumber);
          if (source?.signalIds.includes(cited[0]!) && source.text.includes(candidate.directEvidence.quote)) {
            assigned=[{signalId:cited[0]!,origin:source.origin}];
            direct={...candidate.directEvidence,source};
          }
        }
      }
      if (
        statement.length === 0 ||
        statement.length > PRINCIPLE_MAX_STATEMENT_LENGTH ||
        cited.some(id=>!activeIds.has(id)) ||
        saysItAgain(statement, refusedAlready) ||
        (!ordinaryCandidate && !assigned)
      ) {
        unsound += 1;
        continue;
      }
      /* A GROUNDED TRADE-OFF (audit P0-5): a named passed-over option must
         be said as one and come from the saves or signals behind the rule;
         with none named, the rule stays one-sided. */
      const issue=principleVoiceIssue(statement,cited.flatMap(id=>shownSaves.get(id)?.texts??[]),preferredLocale,
        {over:candidate.over,unless:candidate.unless,
          signalStatements:distillInput.signals.filter(row=>cited.includes(row.id)).map(row=>row.statement)});
      if (issue) {
        refused.push({index,issue});
        continue;
      }
      const accepted={ ...candidate, statement, citedSignalIds: cited };
      valid.push(accepted);
      if(assigned){firstCandidate=accepted;firstOriginals=assigned;firstDirect=direct;}
    }
    return {refused,unsound};
  };
  const {refused,unsound}=screen(distilled.candidates);
  /* ONE REPAIR, only when the voice gates refused everything that was
     otherwise sound: the reasons (controlled codes, the candidate's number
     and its own offending words, never source text) go back once; what
     still fails is dropped. The only model call this phase adds. It sits
     outside the per-pass call cap, so it never takes a grounding or
     comparison call from the pass, and inside the hourly account budget.
     When not even one note fits the context ceiling, no repair is asked. */
  let repairRefused:typeof refused|null=null,repairUnsound=0,repairOutputs=0;
  const repairInput=!valid.length&&refused.length?principleRepairInput(distillInput,refused):null;
  if(repairInput){
    // Keyed by the notes and the gate's version, so a cached repair answers only the same refusal.
    const repairKey=createHash('sha256').update(JSON.stringify([PRINCIPLE_GATE_VERSION,repairInput.repair])).digest('hex').slice(0,32);
    const repaired=await work.run(`distill:repair:${repairKey}`,()=>provider.distillPrinciples(repairInput),distill(repairInput),{outsidePassCap:true});
    ({refused:repairRefused,unsound:repairUnsound}=screen(repaired.candidates));
    repairOutputs=repaired.candidates.length;
  }
  /* Dropped: what failed the structural checks in either pass, the first
     pass's refusals that were not sent to the repair (no repair ran, or no
     room for their note), the repair's outputs the gates refused, and the
     refusals sent to the repair that it returned no candidate for. A
     refusal the repair rewrote was not dropped twice. */
  const repairedCount=repairInput?.repair?.length??0;
  result.dropped+=unsound+repairUnsound+(refused.length-repairedCount)+(repairRefused?.length??0)
    +Math.max(0,repairedCount-Math.min(repairOutputs,PRINCIPLE_MAX_CANDIDATES_PER_RUN));
  const voiceCounts=(rows:typeof refused)=>rows.reduce<Record<string,number>>((counts,{issue})=>({...counts,[issue.reason]:(counts[issue.reason]??0)+1}),{});
  if(valid.length){
    const citedIds=new Set(valid.flatMap(row=>row.citedSignalIds));
    const groundingInput: PrincipleGroundingInput = {preferredLocale,signals:distillInput.signals.filter(row=>citedIds.has(row.id)).map(row=>({id:row.id,statement:row.statement})),
      candidates:valid.map((row,index)=>({id:`candidate-${index}`,statement:row.statement,citedSignalIds:row.citedSignalIds,
        ...(row.over?{over:row.over}:{}),...(row.unless?{unless:row.unless}:{}),
        ...(row===firstCandidate?{firstPrinciple:true as const,
          ...(firstDirect?{directEvidence:{sourceNumber:firstDirect.sourceNumber,quote:firstDirect.quote}}:{})}:{})}))};
    const exposed=await addGroundingOriginals(db, revision, evidence, groundingInput,firstOriginals??[],firstDirect);
    if(firstOriginals?.some(({origin})=>!exposed.has(origin.id))){
      const index=valid.indexOf(firstCandidate!);
      valid.splice(index,1);
      groundingInput.candidates.splice(index,1);
      result.dropped++;
    }
    if(valid.length){
      const groundingHash = createHash('sha256').update(renderPrincipleGroundingContext(groundingInput));
      if (groundingInput.candidates.some(row=>row.firstPrinciple)) {
        groundingHash.update('\n').update(principleGroundingInstruction(groundingInput));
      }
      const groundingKey = groundingHash.digest('hex');
      const grounding=await work.run(`grounding:${groundingKey}`,()=>provider.assessPrincipleGrounding(groundingInput),value=>parsePrincipleGrounding(value,groundingInput));
      valid=valid.filter((_,index)=>{const supported=grounding.assessments[index]!.supported;if(!supported)result.dropped++;return supported;});
    }
  }
  /* WHY IT SURFACED (Mithril brief): counts and ids only, never wording.
     Which gates refused what, whether the repair ran, and for each candidate
     still standing the signals and the shown saves it rests on. */
  /* LIVED OR REACHED FOR (`save-stance.ts`), SHADOW: what each standing
     candidate's saves are to the person by their own words. */
  const inspirationsOf=(row:{citedSignalIds:string[]})=>[...new Set(row.citedSignalIds.flatMap(id=>evidence.get(id)?.inspirationIds??[]))];
  const stanceIds=[...new Set(valid.flatMap(inspirationsOf))];
  const stanceOf=new Map(stanceIds.length?(await db.select({id:saveReactions.inspirationId,stance:saveReactions.stance}).from(saveReactions)
    .where(and(eq(saveReactions.profileId,input.profileId),inArray(saveReactions.inspirationId,stanceIds)))).map(row=>[row.id,row.stance]):[]);
  console.info('[principles] distillation assessment',JSON.stringify({profileId:input.profileId,mode:material.mode,
    signals:distillInput.signals.length,saves:distillInput.saves?.length??0,excerpts:distillInput.firstSaveExcerpts?.length??0,
    proposed:distilled.candidates.length,sharp:valid.filter(row=>storedTradeoff(row).chosenOver!==null).length,voiceRefused:voiceCounts(refused),repaired:repairRefused!==null,
    refusedFirstPass:refused.length,repairNotes:repairedCount,refusedAfterRepair:repairRefused?.length??0,
    ...(repairRefused?{repairRefused:voiceCounts(repairRefused)}:{}),dropped:result.dropped,
    standing:valid.map(row=>({citedSignalIds:row.citedSignalIds,saveIds:[...new Set(row.citedSignalIds.flatMap(id=>shownSaves.get(id)?.saveIds??[]))],
      /* SHADOW, NOT A GATE YET: whether the theme the rule cites has lasted
         (ENDURING in `signal-trajectory.ts`), logged beside the person's
         verdicts so the bar is calibrated before it may refuse a principle. */
      ambition:(counts=>({...counts,reading:readAmbition(counts)}))(countStances(inspirationsOf(row).map(id=>stanceOf.get(id)))),
      endurance:(({episodes,returns,spanDays,enduring})=>({episodes,returns,spanDays:Math.round(spanDays),enduring}))(
        enduranceOf(row.citedSignalIds.flatMap(id=>evidence.get(id)?.evidenceAt??[])))}))}));
  if(valid.some(candidate=>candidate!==firstCandidate))valid=valid.filter(candidate=>candidate!==firstCandidate);
  const useFirst=valid[0]!==undefined&&valid[0]===firstCandidate;
  if (valid.length === 0) {
    await db.transaction(async (tx) => {
      await assertGenerationRevision(tx, revision);
      await deps.beforeCommit?.(tx);
      await recordPublication(tx,result);
    });
    return result;
  }

  result.status = "evaluated";

  // Plan the complete batch before writing. Provisional IDs let a later
  // candidate compare against an earlier mint without persisting it first.
  /* A refused proposal stands in the comparison whatever became of its
     support: a candidate that is the same sentence attaches to it and is
     never asked again. It is not a principle, so nothing conflicts with it. */
  const standingSet = existing.filter((row) => row.supportCurrent || row.lockedAt !== null || row.origin === 'declared' || row.refused)
    .map((row) => ({ id: row.id, statement: row.statement }));
  const refusedIds = new Set(existing.filter((row) => row.refused).map((row) => row.id));
  const planned: Array<{ candidate: PrincipleCandidate; matchedId: string | null; conflictingId: string | null; mintedId: string }> = [];
  for (const [candidateIndex,candidate] of valid.entries()) {
    // Compare against the standing set, including earlier planned candidates.
    // An unavailable comparison aborts the entire batch before any write.
    /* The same sentence, or (for a proposal the person refused) the same
       sentence in other words by the reading gates' own word comparison
       (`paraphrasesRefusedLine`): decided in code, with no judge call, and
       attached to the refused row so it is never asked again. */
    let matchedId: string | null = (existing.find((row) => row.statement === candidate.statement)
      ?? existing.find((row) => row.refused && paraphrasesRefusedLine(candidate.statement, [row.statement])))?.id ?? null;
    let conflictingId: string | null = null;
    for (let offset=0;offset<standingSet.length;offset+=PRINCIPLE_COMPARISON_LIMITS.items) {
      if (matchedId) break;
      /* An unreachable judge used to mean "independent for this pair" —
         which minted near-duplicate principles on layer 4, the ranked,
         visible surface, whenever the road was down. It propagates now:
         the nightly job attempt fails and retries, and the candidate is
         judged against the whole standing set or not at all. */
      const comparisonInput={
        preferredLocale,
        candidateStatement: candidate.statement,
        existingPrinciples: standingSet.slice(offset,offset+PRINCIPLE_COMPARISON_LIMITS.items),
      };
      const {relations}=await work.run(`relation:${candidateIndex}:${offset}`,()=>provider.judgePrincipleRelation(comparisonInput),value=>parsePrincipleRelation(value,comparisonInput));
      for(const {principleId,relation} of relations){
        if (relation === "same") { matchedId = principleId; break; }
        if (relation === "conflicting" && !conflictingId && !refusedIds.has(principleId)) conflictingId = principleId;
      }
    }
    const hex=createHash('sha256').update(`${inputHash}:${candidateIndex}`).digest('hex');
    const mintedId=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`;
    planned.push({ candidate, matchedId, conflictingId, mintedId });
    if (!matchedId) standingSet.push({ id: mintedId, statement: candidate.statement });
  }

  return db.transaction(async (tx) => {
    await assertGenerationRevision(tx, revision);
    await deps.beforeCommit?.(tx);
    try {
      // A human update may already own a row while its revision trigger waits
      // on our fence. Never wait back on that row: release and retry instead
      // of creating a deadlock that could abort the person's edit.
      await tx.select({ id: principles.id }).from(principles)
        .where(eq(principles.profileId, input.profileId)).for("no key update", { noWait: true });
    } catch (error) {
      const code = (error as { code?: string; cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code;
      if (code === "55P03") throw new Error("Generation inputs changed; retry current inputs");
      throw error;
    }
    if(useFirst){
      /* Claim the next deed place against the count this run read: two
         runs that read the same count cannot both mint. */
      const [claimed]=material.firstPrincipleId
        ?await tx.update(profilePrincipleHistory).set({deedMints:sql`${profilePrincipleHistory.deedMints}+1`})
          .where(and(eq(profilePrincipleHistory.profileId,input.profileId),eq(profilePrincipleHistory.deedMints,material.deedMints),
            deedPrincipleOpen(sql`${input.profileId}::uuid`)))
          .returning({profileId:profilePrincipleHistory.profileId})
        :await tx.insert(profilePrincipleHistory)
          .values({profileId:input.profileId,firstPrincipleId:planned[0]!.mintedId,deedMints:1})
          .onConflictDoNothing().returning({profileId:profilePrincipleHistory.profileId});
      if(!claimed)return {...none,status:'superseded'};
    }
    for (const { candidate, matchedId, conflictingId, mintedId } of planned) {
      if (matchedId) {
        const attached = await attachCitations(tx, input.profileId, matchedId, candidate.citedSignalIds);
        result.attached += attached;
        const matched = existing.find((row) => row.id === matchedId);
        if (matched && !matched.refused && (matched.state === "aspirational" || matched.unsupportedAt !== null)) {
          const promoted = await promoteIfDemonstrated(tx, input.profileId, matchedId, now);
          if (promoted) result.redeemed += 1;
        }
        continue;
      }

      const ranks = await tx
        .select({ rank: principles.rank })
        .from(principles)
        .where(eq(principles.profileId, input.profileId));
      const [row] = await tx
        .insert(principles)
        .values({
          id: mintedId,
          profileId: input.profileId,
          statement: candidate.statement,
          /* THE TRADE-OFF IS KEPT (goal principles-find-people, phase 2).
             Only a candidate that cleared the deterministic gate and the
             grounding judge reaches this write, so a passed-over option
             here is one their own saves show. One the gate refused never
             arrives; a one-sided rule stores nothing. */
          ...storedTradeoff(candidate),
          deedBar: useFirst,
          inputPolicy: useFirst&&firstDirect?directFirstPrinciplePolicy(candidate.citedSignalIds[0]!,firstDirect.source.origin):null,
          type: candidate.type,
          /* HELD ONLY ON WHAT THEY DID (founder's yes, 2026-12-09): a first
             principle whose saves were all read and none is something they
             did is what they mean or reach for, so it starts aspirational. */
          state: useFirst && firstOriginals?.length && firstOriginals.every(({ origin }) => {
            const stance = stanceById.get(origin.id); return stance !== undefined && stance !== 'did';
          }) ? "aspirational" : "held",
          origin: "minted",
          rank: nextRank(ranks),
          /* IT ARRIVES AS A QUESTION (founder, 2026-12-26): "Is this you?"
             Nothing reads it as a principle until the person says yes or
             puts it in their own words (principle-proposal.ts), and "held
             since" starts at that answer, not at this write. */
          heldSince: asksThePerson ? null : now,
        })
        .returning();
      const revisions = await loadSignalStatementRevisions(tx, candidate.citedSignalIds);
      await tx.insert(principleSignals).values(
        candidate.citedSignalIds.map((signalId) => ({
          profileId: input.profileId,
          principleId: row!.id,
          signalId,
          statementRevision: revisions.get(signalId),
          principleStatementRevision: row!.statementRevision,
        })),
      );
      if(useFirst){
        const [confirmed]=await tx.select({id:principles.id}).from(principles).where(and(
          eq(principles.id,row!.id),eq(principles.profileId,input.profileId),
          personalPrincipleSupportCurrent(input.profileId,PRINCIPLE_MIN_SIGNALS)));
        if(!confirmed)throw new Error('First Principle support changed before publication');
      }
      // The chain begins at birth — the machine's sentence every later
      // revert returns to (no-quiet-corners Phase 2).
      await writePrincipleStatementChain(tx, {
        profileId: input.profileId,
        principleId: row!.id,
        statement: candidate.statement,
        reason: "minted",
        now,
      });
      result.minted += 1;

      if (conflictingId && asksThePerson) {
        /* A question is in conflict with nothing yet: it only remembers what
           it was judged against, and the pair is marked when the person
           answers (`contestOnConfirmation`, principle-proposal.ts). */
        await tx
          .update(principles)
          .set({ conflictsWithId: conflictingId, updatedAt: now })
          .where(eq(principles.id, mintedId));
        result.conflicts += 1;
      } else if (conflictingId) {
        await tx
          .update(principles)
          .set({ state: "contested", conflictsWithId: conflictingId, updatedAt: now })
          .where(eq(principles.id, mintedId));
        await tx
          .update(principles)
          .set({ state: "contested", conflictsWithId: mintedId, updatedAt: now })
          .where(eq(principles.id, conflictingId));
        result.conflicts += 1;
      }
    }

    await recordPublication(tx,result);
    return result;
  });
}

async function attachCitations(
  db: WakaDb | WakaTx,
  profileId: string,
  principleId: string,
  signalIds: string[],
): Promise<number> {
  if (signalIds.length === 0) return 0;
  const [parent] = await db.select({ revision: principles.statementRevision,inputPolicy:principles.inputPolicy }).from(principles)
    .where(and(eq(principles.profileId, profileId), eq(principles.id, principleId))).limit(1);
  if (!parent) throw new Error('Principle citation parent is unavailable');
  // An ordinary same-match cannot replace the exact save behind a direct first Principle.
  if (isDirectFirstPrinciplePolicy(parent.inputPolicy)) return 0;
  const revisions = await loadSignalStatementRevisions(db, signalIds);
  for (const signalId of signalIds) {
    await db.update(principleSignals).set({ statementRevision: revisions.get(signalId), principleStatementRevision: parent.revision })
      .where(and(eq(principleSignals.profileId, profileId), eq(principleSignals.principleId, principleId), eq(principleSignals.signalId, signalId)));
  }
  // A fresh matching candidate supplies current grounding. Retain other
  // current citations; stale ones no longer explain this renewed statement.
  await db.delete(principleSignals).where(and(eq(principleSignals.profileId, profileId), eq(principleSignals.principleId, principleId), sql`
    (coalesce(${principleSignals.principleStatementRevision}, 1) <> ${parent.revision} OR
    NOT EXISTS (SELECT 1 FROM signals WHERE signals.id = ${principleSignals.signalId}
      AND ${citationStatementCurrent('principle_signals')}
      AND ${personalSignalReadable(profileId)} AND NOT ${signalRefused()}))`));
  const inserted = await db
    .insert(principleSignals)
    .values(signalIds.map((signalId) => ({ profileId, principleId, signalId, statementRevision: revisions.get(signalId), principleStatementRevision: parent.revision })))
    .onConflictDoNothing()
    .returning({ id: principleSignals.id });
  return inserted.length;
}

/**
 * The redemption path: an aspirational declaration whose citations now meet
 * the bar becomes held — the declaration was a promise; the evidence redeems
 * it. Never touches the statement (declarations are locked from birth).
 */
export async function promoteIfDemonstrated(
  db: WakaDb | WakaTx,
  profileId: string,
  principleId: string,
  now: Date,
): Promise<boolean> {
  // Evidence belongs to this exact instruction and its entire citation set.
  // Three surviving links cannot silently repair a fourth withdrawn link.
  const [current] = await db
    .select({ state: principles.state, unsupportedAt: principles.unsupportedAt, first:usesFirstPrincipleBar(profileId),
      supportCurrent:personalPrincipleSupportCurrent(profileId,PRINCIPLE_MIN_SIGNALS) })
    .from(principles)
    .where(and(eq(principles.id, principleId),eq(principles.profileId,profileId)))
    .limit(1);
  if (!current?.supportCurrent) return false;
  const cited = await db
    .select({ id: signals.id, statement:signals.statement })
    .from(principleSignals)
    .innerJoin(signals, eq(signals.id, principleSignals.signalId))
    .where(and(eq(principleSignals.principleId, principleId), eq(signals.status, "active"),
      citationStatementCurrent('principle_signals'), personalSignalReadable(profileId), sql`NOT ${signalRefused()}`));
  const evidence = await loadCitationEvidence(
    db,
    profileId,
    cited,
  );
  const verdict = computeCitationEligibility([...evidence.values()], now);
  if ((!current.first && !verdict.eligible) ||
    (!promoteDecision(current.state, true) && current.unsupportedAt === null)) return false;

  const updated = await db
    .update(principles)
    .set({
      state: sql`case when ${principles.state} = 'contested' then 'contested'::principle_state else 'held'::principle_state end`,
      /* Demonstrated is not answered: a sentence still asked of the person
         stays asked (principle-proposal.ts). */
      unsupportedAt: null, heldSince: sql`case when ${principleProposed()} then null else ${now.toISOString()}::timestamptz end`, updatedAt: now,
    })
    .where(and(eq(principles.id, principleId), eq(principles.profileId, profileId),
      personalPrincipleSupportCurrent(profileId,PRINCIPLE_MIN_SIGNALS),
      or(eq(principles.state, "aspirational"), isNotNull(principles.unsupportedAt))))
    .returning({ id: principles.id });
  return updated.length > 0;
}

/**
 * Immediate state maintenance after signals are lost or retired — never
 * waits for midnight, involves no model. A held principle whose citations
 * fall below the bar: declared → back to aspirational (the owner's words
 * stand, undemonstrated again); minted → removed (a machine claim without
 * support has no words worth keeping). Conflict links pointing at a removed
 * row are cleared rather than left dangling.
 */
export async function reconcilePrinciplesAfterSignalLoss(
  db: WakaDb | WakaTx,
  /* `principleIds` names principles whose citation rows are already gone —
     a deleted signal cascades its `principle_signals` links away, so they
     can no longer be found from the signal id. */
  input: { profileId: string; signalIds: string[]; principleIds?: string[]; now?: Date;
    /** The loss is an answer, not evidence going: nothing is deleted for it. */
    keepWritten?: boolean;
    /** One they answered is kept, out of view as far as its evidence is gone: their yes or no is theirs (`tender.ts`). */
    keepAnswered?: boolean },
): Promise<{ demoted: string[]; removed: string[] }> {
  const now = input.now ?? new Date();
  const demoted: string[] = [];
  const removed: string[] = [];
  if (input.signalIds.length === 0 && !input.principleIds?.length) return { demoted, removed };

  const citing = input.signalIds.length === 0 ? [] : await db
    .selectDistinct({ principleId: principleSignals.principleId })
    .from(principleSignals)
    .where(
      and(
        eq(principleSignals.profileId, input.profileId),
        inArray(principleSignals.signalId, input.signalIds),
      ),
    );
  const affected = [...new Set([...citing.map((row) => row.principleId), ...(input.principleIds ?? [])])]
    .map((principleId) => ({ principleId }));

  for (const { principleId } of affected) {
    await db.transaction(async (tx) => {
      // Read standing under the row lock: a committed human edit must be
      // observed before deciding whether automatic deletion is allowed.
      const [row] = await tx
        .select({...getTableColumns(principles),first:usesFirstPrincipleBar(input.profileId),supportCurrent:personalPrincipleSupportCurrent(input.profileId,PRINCIPLE_MIN_SIGNALS),
          evidenceStands:personalPrincipleSupportCurrent(input.profileId,PRINCIPLE_MIN_SIGNALS,'ignored'),refused:principleRefused()})
        .from(principles)
        .where(and(eq(principles.id, principleId), eq(principles.profileId, input.profileId)))
        .for("update")
        .limit(1);
      if (!row) return;

      const cited = await tx
        .select({ id: signals.id, statement:signals.statement })
        .from(principleSignals)
        .innerJoin(signals, eq(signals.id, principleSignals.signalId))
        .where(and(eq(principleSignals.principleId, principleId), eq(signals.status, "active")));
      const evidence = await loadCitationEvidence(tx, input.profileId, cited);
      const barMet = row.first || computeCitationEligibility([...evidence.values()], now).eligible;
      const action = reconcileAction(row, row.supportCurrent && barMet);
      if (action === "keep") return;
      /* Its evidence still stands and the person said no to a pattern under
         it: the row is out of view (`personalPrincipleReadable`) and nothing
         is deleted, so a later yes to that pattern brings it back whole. */
      if (action === "remove" && (input.keepWritten || (row.evidenceStands && barMet))) return;
      if (action === "remove" && input.keepAnswered && (await tx.select({ id: feedback.id }).from(feedback)
        .where(and(eq(feedback.profileId, input.profileId), eq(feedback.targetType, "principle"), eq(feedback.targetId, principleId))).limit(1)).length) return;

      if (action === "demote") {
        await tx.update(principles).set({
          state: row.state === "contested" ? "contested" : "aspirational",
          heldSince: null,
          unsupportedAt: row.unsupportedAt ?? now,
          updatedAt: now,
        }).where(eq(principles.id, principleId));
        demoted.push(principleId);
      } else {
        await tx.update(principles).set({ conflictsWithId: null })
          .where(eq(principles.conflictsWithId, principleId));
        await tx.delete(principles).where(eq(principles.id, principleId));
        removed.push(principleId);
      }
    });
  }
  return { demoted, removed };
}

/**
 * The person answered a pattern: what stands on it follows, at once and with
 * no model. A no is lost support, so their own words are marked as for any
 * loss, and a sentence WAKA wrote is only out of view, never deleted. A yes
 * (or a "not quite", which is no longer a no) gives back what a no marked.
 */
export async function settlePrinciplesAfterSignalAnswer(tx: WakaTx, input: { profileId: string; targetId: string; value: "true" | "partly" | "not_true" }): Promise<void> {
  if (input.value === "not_true") {
    await reconcilePrinciplesAfterSignalLoss(tx, { profileId: input.profileId, signalIds: [input.targetId], keepWritten: true });
    return;
  }
  const marked = await tx.selectDistinct({ id: principles.id }).from(principles)
    .innerJoin(principleSignals, and(eq(principleSignals.principleId, principles.id), eq(principleSignals.profileId, input.profileId)))
    .where(and(eq(principles.profileId, input.profileId), eq(principleSignals.signalId, input.targetId), isNotNull(principles.unsupportedAt)));
  for (const row of marked) await promoteIfDemonstrated(tx, input.profileId, row.id, new Date());
}
