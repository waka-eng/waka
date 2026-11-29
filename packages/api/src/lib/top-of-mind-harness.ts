/**
 * WRITING A READING THAT CAN LAND (insight goal, 2026-11-28).
 *
 * One synthesis call at temperature 0, reviewed by a cheaper model told to be
 * conservative, retried with the same input and no reasons, produced readings
 * that were safe or silent. This harness spends a bounded handful of calls to
 * write something worth reading instead:
 *
 *   1. three candidates from the strongest configured model (the synthesize
 *      route), each looking first from a different angle: the connection,
 *      the tension, the change;
 *   2. one judge call scores every candidate that passed the deterministic
 *      checks on the six criteria and says concretely what each gets wrong;
 *   3. one revision of the best candidate, given that critique;
 *   4. one judge call chooses between the best candidate and its revision.
 *
 * The publication reviewer and the one retry with its rejection reasons
 * happen in the refresh, after this returns, and count against the same
 * budget. Nothing here publishes; every gate downstream still applies.
 *
 * A provider without a judge (the recorded/fake clients most tests use)
 * writes one candidate and no revision, which is the old shape.
 */
import type {
  ModelProvider,
  TopOfMindCandidateAngle,
  TopOfMindJudgeInput,
  TopOfMindJudgeResult,
  TopOfMindSynthesisEntry,
  TopOfMindSynthesisInput,
  TopOfMindSynthesisResult,
} from './model-provider.js';

/** Candidate readings written per refresh before the judge chooses. */
export const TOP_OF_MIND_CANDIDATES = 3;
/**
 * The most model calls one refresh may make: three candidates, the critique,
 * the revision, the choice, the publication review, and one retry with the
 * review's reasons (a write and its review).
 */
export const TOP_OF_MIND_MAX_MODEL_CALLS = 9;

/* The first angle hunts across contexts (live eval, 2026-11-28): the hidden
   truths the readings missed were pairings of saves from different parts of
   a life or months apart, so one candidate always looks for exactly that. */
const CROSS_CONTEXT_ANGLE: TopOfMindCandidateAngle = 'cross_context';
const ANGLES: readonly TopOfMindCandidateAngle[] = [CROSS_CONTEXT_ANGLE, 'tension', 'change'];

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
}

export interface WrittenReading {
  result: TopOfMindSynthesisResult;
  /** Which path produced the result, for the refresh's log line. */
  chosen: 'single' | 'candidate' | 'revision';
  candidates: number;
  viable: number;
  /** Totals of the six scores of the published lead, when a judge scored it. */
  score: number | null;
}

const total = (verdict: TopOfMindJudgeResult['candidates'][number]) =>
  verdict.inventsFacts ? 0 : Object.values(verdict.scores).reduce((sum, value) => sum + value, 0);

interface Viable { result: TopOfMindSynthesisResult; lead: TopOfMindSynthesisEntry; reasons: string[]; angle?: TopOfMindCandidateAngle }

export async function writeReading(options: WriteReadingOptions): Promise<WrittenReading> {
  const { provider, input, check, savesFor, budget } = options;
  const judge = provider.judgeTopOfMindCandidates?.bind(provider);
  if (!judge) {
    const result = await budget.spend('candidate', () => provider.synthesizeTopOfMind(input));
    return { result, chosen: 'single', candidates: 1, viable: check(result).lead ? 1 : 0, score: null };
  }

  const settled = await Promise.allSettled(ANGLES.slice(0, TOP_OF_MIND_CANDIDATES)
    .map(angle => budget.spend('candidate', () => provider.synthesizeTopOfMind({ ...input, angle }))));
  const angled = settled.flatMap((row, index) => row.status === 'fulfilled' ? [{ result: row.value, angle: ANGLES[index]! }] : []);
  const written = angled.map(row => row.result);
  if (!written.length) throw (settled.find((row): row is PromiseRejectedResult => row.status === 'rejected')!.reason);
  const viable: Viable[] = angled.flatMap(({ result, angle }) => {
    const verdict = check(result);
    return verdict.lead ? [{ result, lead: verdict.lead, reasons: verdict.reasons, angle }] : [];
  });
  // Nothing passed the checks: hand back the first draft so the refresh
  // records why and spends its one retry on those reasons.
  if (!viable.length) return { result: written[0]!, chosen: 'candidate', candidates: written.length, viable: 0, score: null };

  const judgeInput = (rows: Viable[]): TopOfMindJudgeInput => {
    const ids = [...new Set(rows.flatMap(row => savesFor(row.lead)))];
    const material = new Map((input.saves ?? []).map(save => [save.id, save.material]));
    return {
      preferredLocale: input.preferredLocale,
      candidates: rows.map(row => ({ body: row.lead.body, belief: row.lead.belief ?? null, prompt: row.lead.prompt ?? null, saveIds: savesFor(row.lead) })),
      saves: ids.flatMap(id => material.has(id) ? [{ id, material: material.get(id)! }] : []),
    };
  };

  // Without a judge verdict the cross-context draft still leads when it
  // passed the deterministic gates; the reviewer checks its facts later.
  let best = viable.find(row => row.angle === CROSS_CONTEXT_ANGLE) ?? viable[0]!;
  let bestScore: number | null = null;
  try {
    const critique = await budget.spend('critique', () => judge(judgeInput(viable)));
    let bestIndex = 0;
    for (const verdict of critique.candidates) {
      if (bestScore === null || total(verdict) > bestScore) { bestScore = total(verdict); bestIndex = verdict.index; }
    }
    /* PREFER THE CROSS-CONTEXT PAIRING. When it passed the gates and the
       judge finds no invented fact, it is the reading to revise and publish,
       even when a same-context candidate scored a little higher: that pairing
       is the depth the readings were missing. */
    const across = viable.findIndex(row => row.angle === CROSS_CONTEXT_ANGLE);
    const acrossVerdict = critique.candidates.find(row => row.index === across);
    if (across >= 0 && acrossVerdict && !acrossVerdict.inventsFacts) { bestIndex = across; bestScore = total(acrossVerdict); }
    best = { ...viable[bestIndex]!, reasons: [...viable[bestIndex]!.reasons, ...critique.candidates.find(row => row.index === bestIndex)!.reasons] };
  } catch (error) {
    // A judge outage costs the revision, not the reading.
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'critique', error: error instanceof Error ? error.name : 'unknown' }));
    return { result: best.result, chosen: 'candidate', candidates: written.length, viable: viable.length, score: null };
  }
  if (!best.reasons.length) return { result: best.result, chosen: 'candidate', candidates: written.length, viable: viable.length, score: bestScore };

  let revised: Viable | null = null;
  try {
    const result = await budget.spend('revise', () => provider.synthesizeTopOfMind({ ...input, revision: { draft: best.result.entries, reasons: best.reasons } }));
    const verdict = check(result);
    if (verdict.lead) revised = { result, lead: verdict.lead, reasons: verdict.reasons };
  } catch (error) {
    console.warn('[top-of-mind] revision unavailable', JSON.stringify({ step: 'revise', error: error instanceof Error ? error.name : 'unknown' }));
  }
  if (!revised) return { result: best.result, chosen: 'candidate', candidates: written.length, viable: viable.length, score: bestScore };

  try {
    const choice = await budget.spend('select', () => judge(judgeInput([best, revised!])));
    const [original, revision] = [0, 1].map(index => choice.candidates.find(row => row.index === index)!);
    // A tie goes to the revision: it was written to fix named problems.
    if (total(revision!) >= total(original!)) {
      return { result: revised.result, chosen: 'revision', candidates: written.length, viable: viable.length, score: total(revision!) };
    }
    return { result: best.result, chosen: 'candidate', candidates: written.length, viable: viable.length, score: total(original!) };
  } catch (error) {
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'select', error: error instanceof Error ? error.name : 'unknown' }));
    return { result: best.result, chosen: 'candidate', candidates: written.length, viable: viable.length, score: bestScore };
  }
}
