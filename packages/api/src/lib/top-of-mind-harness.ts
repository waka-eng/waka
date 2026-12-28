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
import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { readingWords, sameStem } from '../../../web/src/lib/same-thought.js';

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
/* NO FLOOR ON THE TOTAL. One was tried (23 of 30) and dropped the same day:
 * a second scorer gave the same quality of line half a point less on every
 * criterion, and the cut-off silenced most of it. The total only ranks. */
export const lineTotal = (scores: Record<TopOfMindJudgeCriterion, number>) => Object.values(scores).reduce((sum, value) => sum + value, 0);

/** Whether two lines are about the same thing: nearly half of the shorter
 * one's own words are in the other. Two lines a person reads one after the
 * other must be two thoughts. */
export const SAME_THOUGHT_SHARE = 0.45;
export function sameThought(a: string, b: string): boolean {
  const [left, right] = [a, b].map(text => [...new Set(readingWords(text))]) as [string[], string[]];
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  if (!short.length) return true;
  return short.filter(word => long.some(other => sameStem(word, other))).length / short.length >= SAME_THOUGHT_SHARE;
}

/** Good enough on each, and a sentence someone would say and get in one
 * reading: the second is not traded against anything (founder, 2026-12-28). */
export const clearsFloor = (verdict: { scores: Record<TopOfMindJudgeCriterion, number>; readsOnce?: boolean }) =>
  verdict.readsOnce !== false && Object.values(verdict.scores).every(score => score >= LINE_FLOOR);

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
  /** Every entry WAKA wrote (not one the person kept) that passed, lead first. */
  written?: TopOfMindSynthesisEntry[];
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
  /** Every line that cleared the bar AND may lead, in today's order: the
   * first is the lead of `result`. Empty when nothing was scored or nothing
   * stands. Read only by the shadow record (`line-landing.ts`). */
  couldLead: Array<{ entry: TopOfMindSynthesisEntry; score: number }>;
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

/**
 * EVERY LINE IS SCORED, NOT ONLY THE FIRST (2026-12-28; round two of
 * docs/goals/lines-worth-reading.md). The scoring call compared the two
 * leads and the lines under the winner were published unread. The same call
 * now also reads each draft's second line, and what is published is the best
 * lead plus the other lines that clear the same floor: the losing draft's
 * lead among them when it says something else. No call is added.
 */
export const SCORED_LINES = 4;
/** The other lines a reading may carry after its lead: the questions and
 * claims that make the person think (founder, 2026-12-28; it was 1). Each has
 * cleared the same floor in a call that is made anyway. */
export const READING_OTHER_LINES = 2;
/**
 * THE FIRST LINE IS THEIR TOP OF MIND, SO IT STATES (founder, 2026-12-28:
 * "확실히 질문이 아닌 top of mind가 있어야하고"). Among lines good enough to show,
 * one that states leads before one that asks or offers. A preference, not a
 * gate: when only a question is good enough it is still said, behind the first
 * line: home then says the pattern it was written from (`stated-for`, 2026-12-29).
 */
const asksLast = (a: TopOfMindSynthesisEntry, b: TopOfMindSynthesisEntry) => Number(asksOrOffers(a.body)) - Number(asksOrOffers(b.body));
const LEAD_STATES = 'The first line is their top of mind and must state it: what their mind is on and what that turns on. Move the question or the offer to an entry of its own after it.';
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
  /** The other lines WAKA wrote in this draft that passed the checks. */
  others: TopOfMindSynthesisEntry[];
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
      surfaced: { angle: null, revised: false, scores: null, beat: [], saveIds: lead ? [...new Set(savesFor(lead))] : [] }, couldLead: [] };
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
    const { lead, reasons, written: mine } = check(result);
    return lead ? { result, lead, reasons: asksOrOffers(lead.body) && !reasons.includes(LEAD_STATES) ? [...reasons, LEAD_STATES] : reasons, others: (mine ?? []).filter(entry => entry !== lead), key: readingLeadKey(lead, savesFor) } : null;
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
  /** Every line whose LATEST reading cleared the floor, losing leads included, by key. */
  const cleared = new Map<string, { entry: TopOfMindSynthesisEntry; from: TopOfMindSynthesisResult; score: number; scores: Record<TopOfMindJudgeCriterion, number> }>();
  /** The winning draft with only lines that were read against the bar: what
   * the person kept stays, its own unread lines go, the best others join. A
   * lead under the bar is not published; the best line that cleared it leads,
   * IF THE CHECKS TAKE IT AS A LEAD. A line written to stand second can fail
   * there (with a pair chosen, only the line written from the pair may lead),
   * and publishing it anyway set off the unscored repair. Null: nothing stands. */
  const onlyScored = (row: Viable, result: TopOfMindSynthesisResult) => {
    const mine = new Set([row.lead, ...row.others].map(entry => entry.body));
    const pool = [...cleared.values()].sort((a, b) => b.score - a.score);
    const own = cleared.get(row.key);
    const rivals = new Set(viable.map(each => each.lead));
    const stood: Array<{ published: TopOfMindSynthesisResult; lead: (typeof pool)[number] }> = [];
    for (const lead of (own ? [own, ...pool.filter(line => line !== own)] : pool).sort((a, b) => asksLast(a.entry, b.entry))) {
      const lines = [lead.entry];
      /* The questions and claims first: another draft's own top of mind, which
         may be this one in other words, only fills a place they leave. */
      for (const { entry } of [...pool].sort((a, b) => Number(rivals.has(a.entry) && !asksOrOffers(a.entry.body)) - Number(rivals.has(b.entry) && !asksOrOffers(b.entry.body)))) if (lines.length <= READING_OTHER_LINES && !lines.some(line => sameThought(line.body, entry.body))) lines.push(entry);
      const published = { ...result, entries: [...result.entries.filter(entry => !mine.has(entry.body)), ...lines] };
      if (check(published).lead?.body === lead.entry.body) stood.push({ published, lead });
    }
    /* The first that may lead is what is published, as before; the rest are
       only named beside it. */
    return stood[0] ? { ...stood[0], couldLead: stood.map(({ lead }) => ({ entry: lead.entry, score: lead.score })) } : null;
  };
  const finish = (result: TopOfMindSynthesisResult, chosen: WrittenReading['chosen'], score: number | null = null): WrittenReading => {
    const winner = decided.find(row => row.candidate.result === result), row = winner?.candidate ?? viable.find(each => each.result === result);
    const label = (row: TopOfMindSynthesisResult) => ({ angle: angleOf.get(row) ?? null, revised: revisions.has(row) });
    /* A lead under the bar is replaced by a line that cleared it and may lead, when one did. */
    const stands = row && (chosen === 'below_bar' || winner && chosen !== 'abstained') ? onlyScored(row, result) : undefined;
    const outcome = stands === undefined ? chosen : stands === null ? 'below_bar' : chosen === 'below_bar' ? 'candidate' : chosen;
    const lead = stands?.lead.entry ?? row?.lead ?? check(result).lead;
    return { result: stands?.published ?? result, chosen: outcome, candidates: written.length, viable: viable.length, score: stands?.lead.score ?? score, rejectedLeadKeys,
      surfaced: { ...label(stands?.lead.from ?? result), scores: stands ? { ...stands.lead.scores } : winner ? { ...winner.verdict.scores } : null,
        beat: decided.filter(each => stands ? each.candidate.lead !== stands.lead.entry : each !== winner).map(row => ({ ...label(row.candidate.result), scores: { ...row.verdict.scores } })),
        saveIds: lead ? [...new Set(savesFor(lead))] : [] }, couldLead: stands?.couldLead ?? [] };
  };
  // Preserve the deterministic reasons for the existing publication repair.
  if (!viable.length) return finish(written[0]!, 'candidate');

  /** Each draft's best other line, while the call has room for it. */
  const secondLines = (rows: Viable[]) => rows.flatMap(row => row.others.slice(0, 1))
    .filter(entry => { const key = readingLeadKey(entry, savesFor); return !cleared.has(key) && !rejectedLeadKeys.has(key); }).slice(0, SCORED_LINES - rows.length);
  const judgeInput = (rows: Viable[], seconds: TopOfMindSynthesisEntry[]): TopOfMindJudgeInput => {
    const candidates = [...rows.map(row => row.lead), ...seconds].map(entry => judgeCandidate(entry, savesFor));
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

  const rank = (rows: Viable[], seconds: TopOfMindSynthesisEntry[], result: TopOfMindJudgeResult): Ranked[] => {
    for (const verdict of result.candidates) {
      const line = verdict.index < rows.length ? rows[verdict.index]!.lead : seconds[verdict.index - rows.length]!;
      const key = readingLeadKey(line, savesFor);
      /* The latest reading is the one that counts: under the floor now, a line
         that cleared it before is no longer cleared. */
      cleared.delete(key);
      if (verdict.inventsFacts) rejectedLeadKeys.add(key);
      else if (clearsFloor(verdict)) cleared.set(key, { entry: line, from: rows.find(row => row.lead === line || row.others.includes(line))!.result,
        score: lineTotal(verdict.scores), scores: verdict.scores });
    }
    return result.candidates.filter(verdict => verdict.index < rows.length).flatMap(verdict => {
      const candidate = rows[verdict.index]!;
      return rejectedLeadKeys.has(candidate.key) ? [] : [{ candidate, verdict,
        score: lineTotal(verdict.scores) }];
    }).sort((a, b) => Number(clearsFloor(b.verdict)) - Number(clearsFloor(a.verdict)) || asksLast(a.candidate.lead, b.candidate.lead) || b.score - a.score || a.verdict.index - b.verdict.index);
  };
  let ranked;
  try {
    const seconds = secondLines(viable);
    ranked = rank(viable, seconds, await budget.spend('critique', () => judgeNow(judgeInput(viable, seconds))));
    decided = ranked;
  } catch (error) {
    // A judge outage costs the revision, not the reading.
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'critique', error: error instanceof Error ? error.name : 'unknown' }));
    return finish(viable[0]!.result, 'candidate');
  }
  const [best] = ranked;
  /* No lead has a verdict: all invented a fact, or theirs could not be read.
     Unread is not passed, so nothing is said. */
  if (!best) return finish(viable[0]!.result, viable.every(row => rejectedLeadKeys.has(row.key)) ? 'abstained' : 'below_bar');
  const { candidate, score } = best;
  /** The best draft, or nothing when even it leaves the person nowhere to go. */
  const keepDraft = () => finish(candidate.result, clearsFloor(best.verdict) ? 'candidate' : 'below_bar', score);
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
    const seconds = secondLines([revised]);
    const selected = rank(compared, seconds, await budget.spend('select', () => judgeNow(judgeInput(compared, seconds))));
    const [winner] = selected;
    if (winner) decided = selected;
    if (winner) return finish(winner.candidate.result, !clearsFloor(winner.verdict) ? 'below_bar' : winner.candidate === revised ? 'revision' : 'candidate', winner.score);
    const fallback = ranked.find(row => !rejectedLeadKeys.has(row.candidate.key));
    return fallback ? finish(fallback.candidate.result, clearsFloor(fallback.verdict) ? 'candidate' : 'below_bar', fallback.score) : finish(candidate.result, 'abstained');
  } catch (error) {
    console.warn('[top-of-mind] candidate judge unavailable', JSON.stringify({ step: 'select', error: error instanceof Error ? error.name : 'unknown' }));
    return keepDraft();
  }
}
