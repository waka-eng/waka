/**
 * HOW SHARP ARE THE PRINCIPLES, FOR FREE (goal `principles-find-people`, phase 1).
 *
 *     pnpm eval:principle-sharpness [--recorded=work/context-eval]
 *
 * Two tables, no model, no database, no network:
 *
 *   1. THE FIXTURE (packages/api/test/fixtures/principle-sharpness.ts): sixty
 *      hand-written statements through the production gate
 *      (`principleVoiceIssue`) and the cheap sharpness check
 *      (packages/api/src/lib/principle-sharpness.ts).
 *   2. WITH `--recorded=<dir>`: every distinct candidate the live writer
 *      returned in earlier paid runs, read from the report files those runs
 *      left on this machine (`distillations[].reply.candidates`, each with
 *      the input it was written from). The directory is local and untracked;
 *      nothing is copied out of it but counts.
 *
 * A GUIDE, NOT A JUDGE. The check reads words. For the recorded runs the
 * owner's words are taken back out of the rendered writer input (their
 * words, a recording, the words in an image, a link's title), which is close
 * to what the production gate was shown and not byte for byte the same.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { principleVoiceIssue, type PrincipleGateSource } from '../../packages/api/src/lib/principle-quality.js';
import { fitsAnyone, hasGroundedTradeoff, principleSharpness } from '../../packages/api/src/lib/principle-sharpness.js';
import type { SupportedLocale } from '../../packages/api/src/lib/locales.js';
import { principleSharpnessFixtures } from '../../packages/api/test/fixtures/principle-sharpness.js';

const count = (rows: string[]) => { const sum = new Map<string, number>(); for (const row of rows) sum.set(row, (sum.get(row) ?? 0) + 1); return sum; };
const said = (sum: Map<string, number>) => [...sum.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key, n]) => `${key} ${n}`).join(', ') || 'none';

const lines: string[] = ['# Principle sharpness, free', '',
  '> The cheap check reads words, not meaning. Read each number as "the cheap check says", never as "a reader says".', '',
  '## The fixture', '', '| Written as | Language | Gate | Cheap check | Why it fits anyone |', '| --- | --- | --- | --- | --- |'];
for (const kind of ['tradeoff', 'one_sided', 'generic'] as const) {
  for (const locale of ['en-US', 'ko-KR'] as const) {
    const rows = principleSharpnessFixtures.filter(row => row.kind === kind && row.locale === locale);
    lines.push(`| ${kind} | ${locale} | ${said(count(rows.map(row => principleVoiceIssue(row.statement, row.saves, row.locale, { over: row.over })?.reason ?? 'pass')))} | ${
      said(count(rows.map(row => principleSharpness({ statement: row.statement, locale: row.locale, sources: row.saves, contrast: { over: row.over } }))))} | ${
      said(count(rows.flatMap(row => fitsAnyone(row.statement, row.saves, row.locale) ?? [])))} |`);
  }
}

const recorded = process.argv.slice(2).find(arg => arg.startsWith('--recorded='))?.slice('--recorded='.length);
if (recorded) {
  interface Candidate { statement?: string; citedSignalIds?: string[]; over?: string | null; unless?: string | null }
  interface Distillation {
    input?: { preferredLocale?: SupportedLocale; signals?: Array<{ id: string; statement: string }>;
      saves?: Array<{ signalIds: string[]; material: string }>; firstSaveExcerpts?: Array<{ signalIds: string[]; text: string }> };
    reply?: { candidates?: Candidate[] };
  }
  /* The owner's own words in one rendered save, as `principleGateTexts` picks them. */
  const ownWords = (material: string): PrincipleGateSource[] => material.split('\n').flatMap((line): PrincipleGateSource[] => {
    const part = /^(their words|their reflection|recording|image words|link): (.*)$/u.exec(line);
    if (!part) return [];
    const text = part[1] === 'their reflection' ? part[2]!.replace(/ \(answering: .*\)$/u, '') : part[2]!;
    return part[1] === 'link' ? [{ text, title: true }] : [{ text }];
  });
  const dir = resolve(recorded);
  const files = readdirSync(dir).filter(name => name.endsWith('.json')).sort();
  const seen = new Map<string, { sharpness: string; gate: string; over: boolean; grounded: boolean; korean: boolean; why: string | null }>();
  let withCandidates = 0, returned = 0;
  /* THE REPLAY (phase 3). Each recorded person's run as a waiting list: the
     candidates the gate lets stand, in the order they were written, which is
     their rank. Of the people holding a grounded trade-off, how many are
     asked it first by rank alone, and how many in the order the product asks
     in (`principleQuestion`, web: a kept trade-off first, then rank). The
     grounding judge cannot be replayed free, so every candidate the
     deterministic gate passes is taken to stand. */
  const asked = { people: 0, holding: 0, byRank: 0, sharperFirst: 0 };
  for (const name of files) {
    let report: { distillations?: Distillation[] };
    try { report = JSON.parse(readFileSync(resolve(dir, name), 'utf8')) as typeof report; } catch { continue; }
    if (!Array.isArray(report?.distillations)) continue;
    let any = false;
    const waiting = new Map<string, boolean[]>();
    for (const { input, reply } of report.distillations) {
      for (const candidate of reply?.candidates ?? []) {
        const statement = candidate.statement?.trim();
        if (!statement) continue;
        any = true;
        returned += 1;
        const cited = new Set(candidate.citedSignalIds ?? []);
        const sources = [
          ...(input?.saves ?? []).filter(save => save.signalIds.some(id => cited.has(id))).flatMap(save => ownWords(save.material)),
          ...(input?.firstSaveExcerpts ?? []).filter(row => row.signalIds.some(id => cited.has(id))).map(row => ({ text: row.text })),
        ];
        const korean = /\p{Script=Hangul}/u.test(statement);
        const locale: SupportedLocale = korean ? 'ko-KR' : 'en-US';
        const contrast = { over: candidate.over, unless: candidate.unless,
          signalStatements: (input?.signals ?? []).filter(row => cited.has(row.id)).map(row => row.statement) };
        if (!principleVoiceIssue(statement, sources, locale, contrast)) {
          const who = (input as { profileId?: string } | undefined)?.profileId ?? '';
          waiting.set(who, [...(waiting.get(who) ?? []), hasGroundedTradeoff(statement, sources, contrast)]);
        }
        if (seen.has(statement)) continue;
        seen.set(statement, {
          sharpness: principleSharpness({ statement, locale, sources, contrast }),
          gate: principleVoiceIssue(statement, sources, locale, contrast)?.reason ?? 'pass',
          over: Boolean(candidate.over?.trim()), grounded: hasGroundedTradeoff(statement, sources, contrast), korean,
          why: fitsAnyone(statement, sources, locale),
        });
      }
    }
    for (const list of waiting.values()) {
      asked.people += 1;
      if (!list.some(Boolean)) continue;
      asked.holding += 1;
      if (list[0]) asked.byRank += 1;
      if ([...list].sort((a, b) => Number(!a) - Number(!b))[0]) asked.sharperFirst += 1;
    }
    if (any) withCandidates += 1;
  }
  const rows = [...seen.values()];
  lines.push('', '## Recorded writer candidates', '',
    `Read ${files.length} report files; ${withCandidates} hold writer candidates; ${returned} candidates returned, ${rows.length} distinct statements (${rows.filter(row => row.korean).length} Korean).`, '',
    '| Number | Value |', '| --- | --- |',
    `| The writer named a passed-over option (\`over\`) | ${rows.filter(row => row.over).length} of ${rows.length} |`,
    `| ...and the gate accepts it as grounded | ${rows.filter(row => row.grounded).length} of ${rows.length} |`,
    `| Gate, on the recovered sources | ${said(count(rows.map(row => row.gate)))} |`,
    `| Cheap check | ${said(count(rows.map(row => row.sharpness)))} |`,
    `| Why it fits anyone | ${said(count(rows.flatMap(row => row.why ?? [])))} |`,
    `| People's runs with a sentence waiting | ${asked.people} |`,
    `| ...holding a grounded trade-off | ${asked.holding} |`,
    `| ...asked it first, by rank alone | ${asked.byRank} of ${asked.holding} |`,
    `| ...asked it first, a kept trade-off before rank | ${asked.sharperFirst} of ${asked.holding} |`);
}
process.stdout.write(`${lines.join('\n')}\n`);
