/**
 * The reading report: per persona, per criterion, averages, the readings
 * themselves and every failure (goal: docs/goals/wow-insights.md).
 *
 * Pure: given judged runs it returns numbers and markdown, so the unit suite
 * pins the arithmetic without a model or a database.
 *
 * A persona whose pipeline produced no reading is not skipped: it is counted,
 * listed, and scores zero recall. "Nothing to say yet" after months of saves
 * is the most important failure this report can show.
 */
import {
  READING_CRITERIA, READING_HARD_FAILS, readingFailed,
  type JudgedReading, type ReadingCriterion, type ReadingHardFail, type ReadingJudgement,
} from './wow-judge.js';

export interface JudgedReadingRow {
  reading: JudgedReading;
  judgement: ReadingJudgement;
}

export interface PersonaRun {
  personaId: string;
  name: string;
  locale: string;
  saveCount: number;
  truths: Array<{ id: string; claim: string }>;
  readings: JudgedReadingRow[];
  /**
   * Readings the pipeline wrote that the judge could not score (an outage, a
   * reply outside the rubric). They were produced, so they are counted and
   * shown, and kept out of every score mean rather than scored as zero.
   */
  unjudged?: Array<{ reading: JudgedReading; error: string }>;
  /** What the production path did instead of producing a reading, and errors. */
  pipelineNotes: string[];
  /** Signals the derivation left behind, for diagnosis. */
  signals?: Array<{ statement: string; status: string; evidence: number }>;
}

export type CriterionMeans = Record<ReadingCriterion, number | null>;

export interface PersonaSummary {
  personaId: string;
  name: string;
  locale: string;
  saveCount: number;
  /** Judged readings: the ones every mean below is taken over. */
  readingCount: number;
  /** Produced but not judged; never in a mean. */
  unjudgedCount: number;
  passedCount: number;
  criteria: CriterionMeans;
  /** Mean of the 0 to 12 totals over this persona's readings, null with none. */
  meanTotal: number | null;
  /** Distinct hidden truths any reading hit, over the persona's truths. */
  recallAtTruth: number;
  truthsHit: string[];
  hardFails: Record<ReadingHardFail, number>;
  pipelineNotes: string[];
}

export interface ReadingReportSummary {
  personas: PersonaSummary[];
  readingCount: number;
  unjudgedCount: number;
  passedCount: number;
  /** Over readings, not personas: each reading weighs the same. */
  criteria: CriterionMeans;
  meanTotal: number | null;
  /** Mean over personas, so a persona with no reading pulls it down. */
  recallAtTruth: number;
  /** Personas the pipeline wrote nothing for: no reading, judged or not. */
  personasWithoutReading: string[];
  /** Personas whose readings exist but none could be judged. */
  personasUnjudged: string[];
  hardFails: Record<ReadingHardFail, number>;
  byPath: Record<JudgedReading['path'], { readingCount: number; unjudgedCount: number; meanTotal: number | null; passedCount: number }>;
}

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null;

function zeroFails(): Record<ReadingHardFail, number> {
  return Object.fromEntries(READING_HARD_FAILS.map(fail => [fail, 0])) as Record<ReadingHardFail, number>;
}

function criterionMeans(rows: readonly JudgedReadingRow[]): CriterionMeans {
  return Object.fromEntries(READING_CRITERIA.map(criterion =>
    [criterion, mean(rows.map(row => row.judgement.scores[criterion]))])) as CriterionMeans;
}

function countFails(rows: readonly JudgedReadingRow[]): Record<ReadingHardFail, number> {
  const counts = zeroFails();
  for (const row of rows) for (const fail of new Set(row.judgement.hardFails.map(finding => finding.fail))) counts[fail] += 1;
  return counts;
}

export function summarizePersona(run: PersonaRun): PersonaSummary {
  const hits = [...new Set(run.readings.flatMap(row => row.judgement.truthHits))]
    .filter(id => run.truths.some(truth => truth.id === id));
  return {
    personaId: run.personaId, name: run.name, locale: run.locale, saveCount: run.saveCount,
    readingCount: run.readings.length,
    unjudgedCount: run.unjudged?.length ?? 0,
    passedCount: run.readings.filter(row => !readingFailed(row.judgement)).length,
    criteria: criterionMeans(run.readings),
    meanTotal: mean(run.readings.map(row => row.judgement.total)),
    recallAtTruth: run.truths.length ? round(hits.length / run.truths.length) : 0,
    truthsHit: hits,
    hardFails: countFails(run.readings),
    pipelineNotes: run.pipelineNotes,
  };
}

export function summarizeRuns(runs: readonly PersonaRun[]): ReadingReportSummary {
  const personas = runs.map(summarizePersona);
  const rows = runs.flatMap(run => run.readings);
  const unjudged = runs.flatMap(run => run.unjudged ?? []);
  const byPath = Object.fromEntries((['top_of_mind', 'hunch'] as const).map(path => {
    const subset = rows.filter(row => row.reading.path === path);
    return [path, { readingCount: subset.length, unjudgedCount: unjudged.filter(row => row.reading.path === path).length,
      meanTotal: mean(subset.map(row => row.judgement.total)),
      passedCount: subset.filter(row => !readingFailed(row.judgement)).length }];
  })) as ReadingReportSummary['byPath'];
  return {
    personas,
    readingCount: rows.length,
    unjudgedCount: unjudged.length,
    personasUnjudged: personas.filter(persona => persona.readingCount === 0 && persona.unjudgedCount > 0).map(persona => persona.personaId),
    passedCount: rows.filter(row => !readingFailed(row.judgement)).length,
    criteria: criterionMeans(rows),
    meanTotal: mean(rows.map(row => row.judgement.total)),
    recallAtTruth: mean(personas.map(persona => persona.recallAtTruth)) ?? 0,
    personasWithoutReading: personas.filter(persona => persona.readingCount === 0 && persona.unjudgedCount === 0).map(persona => persona.personaId),
    hardFails: countFails(rows),
    byPath,
  };
}

export interface ReadingReportMeta {
  label: string;
  mode: 'fake' | 'live';
  judge: string;
  pipeline: string;
  startedAt: string;
  finishedAt: string;
  gitHead?: string | null;
}

const cell = (value: number | null) => value === null ? 'n/a' : value.toFixed(2);
const escapeCell = (text: string) => text.replace(/\|/gu, '\\|').replace(/\s*\n\s*/gu, ' ');

export function renderReadingReport(meta: ReadingReportMeta, runs: readonly PersonaRun[], summary = summarizeRuns(runs)): string {
  const lines: string[] = [];
  lines.push(`# Reading eval: ${meta.label}`, '');
  lines.push(`Mode: **${meta.mode}**. Pipeline: ${meta.pipeline}. Judge: ${meta.judge}.`);
  lines.push(`Run ${meta.startedAt} to ${meta.finishedAt}${meta.gitHead ? `, at ${meta.gitHead}` : ''}.`, '');
  if (meta.mode === 'fake') {
    lines.push('> Fake mode: a deterministic stand-in wrote these readings and a lexical judge scored them.',
      '> The numbers prove the harness runs end to end. They say nothing about whether a real reading is good.', '');
  }
  lines.push('## Overall', '');
  lines.push(`- Readings judged: ${summary.readingCount}, passed hard fails: ${summary.passedCount}`);
  lines.push(`- Unjudged (written, but the judge could not score them; excluded from every mean): ${summary.unjudgedCount}`);
  lines.push(`- Mean total (0 to 12): ${cell(summary.meanTotal)}`);
  lines.push(`- Recall@truth (mean over personas): ${summary.recallAtTruth.toFixed(2)}`);
  const pathLine = (row: ReadingReportSummary['byPath']['hunch']) => `${row.readingCount} judged${row.unjudgedCount ? ` (+${row.unjudgedCount} unjudged)` : ''}, mean ${cell(row.meanTotal)}`;
  lines.push(`- Top of mind: ${pathLine(summary.byPath.top_of_mind)}; hunch: ${pathLine(summary.byPath.hunch)}`);
  if (summary.personasWithoutReading.length) lines.push(`- **No reading at all:** ${summary.personasWithoutReading.join(', ')}`);
  if (summary.personasUnjudged.length) lines.push(`- **Readings written, none judged:** ${summary.personasUnjudged.join(', ')}`);
  lines.push('');
  lines.push(`| criterion | mean |`, `| --- | --- |`);
  for (const criterion of READING_CRITERIA) lines.push(`| ${criterion} | ${cell(summary.criteria[criterion])} |`);
  lines.push('');
  lines.push(`| hard fail | readings |`, `| --- | --- |`);
  for (const fail of READING_HARD_FAILS) lines.push(`| ${fail} | ${summary.hardFails[fail]} |`);
  lines.push('');
  lines.push('## Per persona', '');
  lines.push(`| persona | locale | saves | judged | unjudged | passed | ${READING_CRITERIA.join(' | ')} | total | recall@truth |`);
  lines.push(`| ${['---', '---', '---', '---', '---', '---', ...READING_CRITERIA.map(() => '---'), '---', '---'].join(' | ')} |`);
  for (const persona of summary.personas) {
    lines.push(`| ${persona.name} (${persona.personaId}) | ${persona.locale} | ${persona.saveCount} | ${persona.readingCount} | ${persona.unjudgedCount} | ${persona.passedCount} | ${READING_CRITERIA.map(criterion => cell(persona.criteria[criterion])).join(' | ')} | ${cell(persona.meanTotal)} | ${persona.recallAtTruth.toFixed(2)} |`);
  }
  lines.push('');
  for (const run of runs) {
    const persona = summary.personas.find(row => row.personaId === run.personaId)!;
    lines.push(`### ${run.name} (${run.personaId}, ${run.locale})`, '');
    if (run.pipelineNotes.length) {
      lines.push('Pipeline notes:', ...run.pipelineNotes.map(note => `- ${note}`), '');
    }
    if (!run.readings.length && !run.unjudged?.length) lines.push('_No reading was produced._', '');
    for (const row of run.unjudged ?? []) {
      lines.push(`**${row.reading.path === 'hunch' ? 'Hunch' : `Reading (${row.reading.entryType ?? 'entry'})`}**, UNJUDGED (${escapeCell(row.error)})`, '');
      lines.push(`> ${escapeCell(row.reading.text)}`, '');
      lines.push(`Cites: ${row.reading.citedRefs.join(', ') || 'nothing'}. Not scored, and in no mean.`, '');
    }
    for (const row of run.readings) {
      const { judgement, reading } = row;
      const verdict = readingFailed(judgement) ? `FAILED (${judgement.hardFails.map(finding => `${finding.fail}${finding.detail ? `: ${finding.detail}` : ''} [${finding.by}]`).join('; ')})` : 'passed';
      lines.push(`**${reading.path === 'hunch' ? 'Hunch' : `Reading (${reading.entryType ?? 'entry'})`}**, total ${judgement.total}/12, ${verdict}`, '');
      lines.push(`> ${escapeCell(reading.text)}`, '');
      lines.push(`Cites: ${reading.citedRefs.join(', ') || 'nothing'}. Scores: ${READING_CRITERIA.map(criterion => `${criterion} ${judgement.scores[criterion]}`).join(', ')}.`);
      lines.push(`Truths hit: ${judgement.truthHits.join(', ') || 'none'}. ${judgement.rationale ? `Judge: ${escapeCell(judgement.rationale)}` : ''}`.trim(), '');
    }
    const missed = run.truths.filter(truth => !persona.truthsHit.includes(truth.id));
    if (missed.length) lines.push('Truths no reading found:', ...missed.map(truth => `- ${truth.id}: ${truth.claim}`), '');
    if (run.signals?.length) {
      lines.push('<details><summary>Signals derived</summary>', '');
      for (const signal of run.signals) lines.push(`- [${signal.status}, ${signal.evidence}] ${escapeCell(signal.statement)}`);
      lines.push('', '</details>', '');
    }
  }
  return lines.join('\n');
}
