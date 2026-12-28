/**
 * WRITING A READING THAT CAN LAND (insight goal, 2026-11-28).
 *
 * Compare two complementary leads, then spend on a revision only when a
 * concrete critique can improve the choice and publication has its reserve.
 * Nothing here publishes. The refresh still grounds every machine entry.
 */
import type {
  ModelProvider,
  TopOfMindCandidateAngle,
  TopOfMindJudgeCriterion,
  TopOfMindJudgeInput,
  TopOfMindJudgeResult,
  TopOfMindSynthesisEntry,
  TopOfMindSynthesisInput,
  TopOfMindSynthesisResult,
} from './model-provider.js';

/** Candidate readings written per refresh before the judge chooses. */
export const TOP_OF_MIND_CANDIDATES = 2;
/**
 * Two candidates, critique, optional revision and choice, then up to three
 * publication calls. Comparison uses the optional revision slots for
 * the two additional comparison calls.
 */
export const TOP_OF_MIND_MAX_MODEL_CALLS = 8;

/**
 * GOOD ENOUGH TO SHOW (founder, 2026-12-28; docs/goals/lines-worth-reading.md).
 * Until now the better of two drafts was published whatever it scored. A lead
 * must now reach this on every criterion; a high score elsewhere does not
 * make up for leaving the person nowhere to go. REPLACES "a reserve price
 * that surfaces nothing" being turned down (docs/goals/wow-insights.md).
 */
export const LINE_FLOOR = 3;
const clearsFloor = (scores: Record<TopOfMindJudgeCriterion, number>) => Object.values(scores).every(score => score >= LINE_FLOOR);

export type ReadingCallStep = 'candidate' | 'critique' | 'revise' | 'select' | 'review' | 'retry';

export class ReadingCallBudgetError extends Error {
  constructor() { super('Top of mind model-call budget exhausted'); this.name = 'ReadingCallBudgetError'; }
}

/** Counts and bounds every model call of one refresh. */
export class ReadingCallBudget {
  readonly calls: Record<ReadingCallStep, number> = { candidate: 0, critique: 0, revise: 0, select: 0, review: 0, retry: 0 };
  total = 0;
  constructor(readonly limit = TOP_OF_MIND_MAX_MODEL_CALLS) {}
  remaining(): number { return this.limit - this.total; }
  /** `cost` is the real model calls the work makes (a review with the
   * experimental comparison makes two). */
  async spend<T>(step: ReadingCallStep, work: () => Promise<T>, cost = 1): Promise<T> {
    if (this.total + cost > this.limit) throw new ReadingCallBudgetError();
    this.total += cost;
    this.calls[step] += cost;
    return work();
  }
}

/** What the deterministic checks make of one candidate: its first entry the
 * person did not keep that passed them, and plain reasons for what did not. */
export interface CandidateCheck {
  lead: TopOfMindSynthesisEntry | null;
  reasons: string[];
}

export interface WriteReadingOptions {
  provider: Pick<ModelProvider, 'synthesizeTopOfMind' | 'judgeTopOfMindCandidates'>;
  input: TopOfMindSynthesisInput;
  check: (result: TopOfMindSynthesisResult) => CandidateCheck;
  /** The save ids an entry rests on, for the judge to read. */
  savesFor: (entry: TopOfMindSynthesisEntry) => string[];
  budget: ReadingCallBudget;
  priorReadingVisible: boolean;
  /** Initial publication review plus the one repair write and its review. */
  publicationReserve: number;
}

/**
 * WHY IT SURFACED (insight goal, Mithril brief, 2026-11-28): which draft won,
 * which it beat in its last comparison, and on which of the six criteria.
 * Angles, scores and save ids only, never wording, so it may be logged
 * beside the publication assessment and shown per persona by the eval.
 */
export interface SurfacedRecord {
  /** The winning draft's angle (a revision keeps its draft's); null for a single write. */
  angle: TopOfMindCandidateAngle | null;
  revised: boolean;
  /** The winner's six scores, when a judge scored it. */
  scores: Record<TopOfMindJudgeCriterion, number> | null;
  beat: Array<{ angle: TopOfMindCandidateAngle | null; revised: boolean; scores: Record<TopOfMindJudgeCriterion, number> }>;
  /** The saves the winning lead rests on. */
  saveIds: string[];
}

export interface WrittenReading {
  result: TopOfMindSynthesisResult;
  /** Which path produced the result, for the refresh's log line. */
  chosen: 'single' | 'candidate' | 'revision' | 'abstained' | 'below_bar';
  candidates: number;
  viable: number;
  /** Totals of the six scores of the published lead, when a judge scored it. */
  score: number | null;
  surfaced: SurfacedRecord;
  /** Private comparison identities used only to keep known rejected claims
   * out of another draft or the unscored publication repair. */
  rejectedLeadKeys: ReadonlySet<string>;
}

/** Whether the two complementary drafts are written: a judge to choose
 * between them, and room for both plus their critique after the publication
 * reserve. Otherwise one draft is written. */
export function readingDraftsRun(options: { hasJudge: boolean; budget: ReadingCallBudget; publicationReserve: number }): boolean {
  return options.hasJudge && options.budget.remaining() - options.publicationReserve >= TOP_OF_MIND_CANDIDATES + 1;
}

/** Whether the change draft is written: two drafts run and a prior reading
 * is visible to change from (on a first reading the second draft looks for
 * tension). The refresh asks this before building the change draft's input. */
export function changeAngleRuns(options: { hasJudge: boolean; budget: ReadingCallBudget; publicationReserve: number; priorReadingVisible: boolean }): boolean {
  return options.priorReadingVisible && readingDraftsRun(options);
}

function judgeCandidate(entry: TopOfMindSynthesisEntry, savesFor: WriteReadingOptions['savesFor']): TopOfMindJudgeInput['candidates'][number] {
  return { body: entry.body, belief: entry.belief ?? null, prompt: entry.prompt ?? null, saveIds: savesFor(entry) };
}

/** Exactly the words and evidence the judge can compare. Ignore canonical
 * Unicode/spacing differences and evidence ordering, not wording changes. */
export function readingLeadKey(entry: TopOfMindSynthesisEntry, savesFor: WriteReadingOptions['savesFor']) {
  const { body, belief, prompt, saveIds } = judgeCandidate(entry, savesFor);
  const words = (value?: string | null) => value?.normalize('NFC').trim().replace(/\s+/gu, ' ') || null;
  return JSON.stringify([words(body), words(belief), words(prompt), [...new Set(saveIds)].sort()]);
}

interface Ranked {
  candidate: Viable;
  verdict: TopOfMindJudgeResult['candidates'][number];
  score: number;
}

interface Viable {
  result: TopOfMindSynthesisResult;
  lead: TopOfMindSynthesisEntry;
  key: string;
  reasons: string[];
}

export async function writeReading(options: WriteReadingOptions): Promise<WrittenReading> {
  const { provider, input, check, savesFor, budget, publicationReserve, priorReadingVisible } = options;
  const judge = provider.judgeTopOfMindCandidates?.bind(provider);
  const discretionary = () => budget.remaining() - publicationReserve;
  const rejectedLeadKeys = new Set<string>();
  if (discretionary() < 1) throw new ReadingCallBudgetError();
  if (!readingDraftsRun({ hasJudge: Boolean(judge), budget, publicationReserve })) {
    const result = await budget.spend('candidate', () => provider.synthesizeTopOfMind(input));
    const lead = check(result).lead;
    return { result, chosen: 'single', candidates: 1, viable: lead ? 1 : 0, score: null, rejectedLeadKeys,
      surfaced: { angle: null, revised: false, scores: null, beat: [], saveIds: lead ? [...new Set(savesFor(lead))] : [] } };
  }

  // readingDraftsRun answered for the judge: it is there from here on.
  const judgeNow = judge!;
  // Keep the across-context search. A prior reading gives the change angle
  // a visible baseline; on the first reading, look for tension instead.
  const angles: TopOfMindCandidateAngle[] = ['cross_context',
    changeAngleRuns({ hasJudge: true, budget, publicationReserve, priorReadingVisible }) ? 'change' : 'tension'];
  const settled = await Promise.allSettled(angles.slice(0, TOP_OF_MIND_CANDIDATES)
    .map(angle => budget.spend('candidate', () => provider.synthesizeTopOfMind({ ...input, angle }))));
  const written = settled.flatMap(row => row.status === 'fulfilled' ? [row.value] : []);
  const angleOf = new Map(settled.flatMap((row, index) => row.status === 'fulfilled' ? [[row.value, angles[index]!] as const] : []));
  if (!written.length) throw (settled.find((row): row is PromiseRejectedResult => row.status === 'rejected')!.reason);
  const assess = (result: TopOfMindSynthesisResult): Viable | null => {
    const { lead, reasons } = check(result);
    return lead ? { result, lead, reasons, key: readingLeadKey(lead, savesFor) } : null;
  };
  const byLead = new Map<string, Viable>();
  for (const result of written) {
    const candidate = assess(result);
    if (candidate && !byLead.has(candidate.key)) byLead.set(candidate.key, candidate);
  }
  const viable = [...byLead.values()];
  const revisions = new Set<TopOfMindSynthesisResult>();
  /* The comparison that decided, for the why-it-surfaced record: the winner
     is the row holding `result`, the rest are what it beat. */
  let decided: Ranked[] = [];
  const finish = (result: TopOfMindSynthesisResult, chosen: WrittenReading['chosen'], score: number | null = null): WrittenReading => {
    const winner = decided.find(row => row.candidate.result === result);
    const lead = winner?.candidate.lead ?? viable.find(row => row.result === result)?.lead ?? check(result).lead;
    const label = (row: TopOfMindSynthesisResult) => ({ angle: angleOf.get(row) ?? null, revised: revisions.has(row) });
    return { result, chosen, candidates: written.length, viable: viable.length, score, rejectedLeadKeys,
      surfaced: { ...label(result), scores: winner ? { ...winner.verdict.scores } : null,
        beat: decided.filter(row => row !== winner).map(row => ({ ...label(row.candidate.result), scores: { ...row.verdict.scores } })),
        saveIds: lead ? [...new Set(savesFor(lead))] : [] } };
  };
  // Preserve the deterministic reasons for the existing publication repair.
  if (!viable.length) return finish(written[0]!, 'candidate');

  const judgeInput = (rows: Viable[]): TopOfMindJudgeInput => {
    const candidates = rows.map(row => judgeCandidate(row.lead, savesFor));
    // Phase 4: the judge reads every save of every supplied group, not only those a lead cites.
    const ids = [...new Set([...candidates.flatMap(row => row.saveIds), ...(input.distantGroups ?? []).flatMap(group => group.saveIds)])];
    // The chosen pair is read at its fuller rendering, whether or not it is among the writer's other saves.
    const material = new Map([...(input.saves ?? []), ...(input.collision?.saves ?? [])].map(save => [save.id, save.material]));
    return {
      preferredLocale: input.preferredLocale,
      candidates,
      saves: ids.flatMap(id => material.has(id) ? [{ id, material: material.get(id)! }] : []),
      // Phase 4: the distant groups the writer was given, so a lead that
      // explains one is judged on what the pairing reveals.
      ...(input.distantGroups?.length ? { groups: input.distantGroups.map(({ saveIds, reason }) => ({ saveIds, reason })) } : {}),
    };
  };

  const rank = (rows: Viable[], result: TopOfMindJudgeResult): Ranked[] => {
    for (const verdict of result.candidates) {
      if (verdict.inventsFacts) rejectedLeadKeys.add(rows[verdict.index]!.key);
    }
    return result.candidates.flatMap(verdict => {
      const candidate = rows[verdict.index]!;
      return rejectedLeadKeys.has(candidate.key) ? [] : [{ candidate, verdict,
        score: Object.values(verdict.scores).reduce((sum, value) => sum + value, 0) }];
    }).sort((a, b) => Number(clearsFloor(b.verdict.scores)) - Number(clearsFloor(a.verdict.scores)) || b.score - a.score || a.verdict.index - b.verdict.index);
  };
  let ranked;
  try {
    ranked = rank(viable, await budget.spend('critique', () => judgeNow(judgeInput(viable))));
    decided = ranked;
  } catch (error) {
    // A judge outage costs the revision, not the reading.
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'critique', error: error instanceof Error ? error.name : 'unknown' }));
    return finish(viable[0]!.result, 'candidate');
  }
  const [best] = ranked;
  if (!best) return finish(viable[0]!.result, 'abstained');
  const { candidate, score } = best;
  /** The best draft, or nothing when even it leaves the person nowhere to go. */
  const keepDraft = () => finish(candidate.result, clearsFloor(best.verdict.scores) ? 'candidate' : 'below_bar', score);
  const reasons = [...new Set([...candidate.reasons, ...best.verdict.reasons])];
  if (!reasons.length || discretionary() < 2) return keepDraft();

  let revised: Viable | null;
  try {
    /* Phase 4: a revision of the change draft keeps seeing its span lines.
       Only when groups were offered: otherwise the call is #550's exactly. */
    const angle = input.distantGroups?.length ? angleOf.get(candidate.result) : undefined;
    const result = await budget.spend('revise', () => provider.synthesizeTopOfMind({ ...input,
      revision: { draft: candidate.result.entries, reasons, ...(angle ? { angle } : {}) } }));
    // A revision keeps its draft's angle in the record.
    const draftAngle = angleOf.get(candidate.result);
    if (draftAngle) angleOf.set(result, draftAngle);
    revisions.add(result);
    revised = assess(result);
  } catch (error) {
    console.warn('[top-of-mind] revision unavailable', JSON.stringify({ step: 'revise', error: error instanceof Error ? error.name : 'unknown' }));
    return keepDraft();
  }
  if (!revised || byLead.has(revised.key)) return keepDraft();

  try {
    const compared = [candidate, revised];
    const selected = rank(compared, await budget.spend('select', () => judgeNow(judgeInput(compared))));
    const [winner] = selected;
    if (winner) decided = selected;
    if (winner) return finish(winner.candidate.result, !clearsFloor(winner.verdict.scores) ? 'below_bar' : winner.candidate === revised ? 'revision' : 'candidate', winner.score);
    const fallback = ranked.find(row => !rejectedLeadKeys.has(row.candidate.key));
    return fallback ? finish(fallback.candidate.result, clearsFloor(fallback.verdict.scores) ? 'candidate' : 'below_bar', fallback.score) : finish(candidate.result, 'abstained');
  } catch (error) {
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'select', error: error instanceof Error ? error.name : 'unknown' }));
    return keepDraft();
  }
}
