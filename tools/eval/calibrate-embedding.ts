/**
 * Where does the eval's embedding put production's judge floor?
 *
 * The match thresholds are calibrated for gemini-embedding-001; the context
 * eval embeds with OpenAI text-embedding-3-small, which scores the same pair
 * lower. This asks production's own match judge about statement pairs from a
 * stored run and reports the lowest cosine the judge still calls "same" —
 * the cosine the eval should treat as production's 0.70
 * (docs/goals/signals-that-gather.md, Phase 0b).
 *
 * Usage (live only; costs judge calls):
 *   WAKA_EVAL_LIVE=1 tsx tools/eval/calibrate-embedding.ts --from=<run.json> --max-calls=220
 */
import { readFileSync, writeFileSync } from 'node:fs';

const flag = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const refuse = (why: string): never => { console.error(`[calibrate] ${why}`); process.exit(2); };
if (process.env.WAKA_EVAL_LIVE !== '1') refuse('live only: set WAKA_EVAL_LIVE=1');
const from = flag('from') ?? refuse('--from=<stored context-eval run .json>');
const cap = Number(flag('max-calls') ?? '220');
const closest = 40, random = 10;

const { default: profile } = await import('../../infra/model-profile.json', { with: { type: 'json' } });
process.env.WAKA_GENERATION_PROVIDER ||= profile.WAKA_GENERATION_PROVIDER;
const { getDefaultModelProvider } = await import('../../packages/api/src/lib/model-provider.js');
const provider = await getDefaultModelProvider();

type Run = { personaId: string; signals: Array<{ statement: string }> };
const runs = (JSON.parse(readFileSync(from, 'utf8')) as { runs: Run[] }).runs;

async function embed(input: string[]) {
  const response = await fetch('https://api.openai.com/v1/embeddings', { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: 'text-embedding-3-small', input, dimensions: 768 }) });
  if (!response.ok) throw new Error(`embedding ${response.status}`);
  return ((await response.json()) as { data: Array<{ embedding: number[] }> }).data.map(d => d.embedding);
}
const cosine = (a: number[], b: number[]) => {
  let d = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { d += a[i]! * b[i]!; x += a[i]! ** 2; y += b[i]! ** 2; }
  return d / Math.sqrt(x * y);
};
/* Seeded, so a rerun asks about the same random pairs. */
let seed = 20261211;
const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

type Pair = { persona: string; kind: 'closest' | 'random'; cosine: number; a: string; b: string; relation?: string };
const pairs: Pair[] = [];
for (const run of runs) {
  const statements = run.signals.map(s => s.statement);
  const vectors = await embed(statements);
  const all: Pair[] = [];
  for (let i = 0; i < statements.length; i++) for (let j = i + 1; j < statements.length; j++)
    all.push({ persona: run.personaId, kind: 'closest', cosine: cosine(vectors[i]!, vectors[j]!), a: statements[i]!, b: statements[j]! });
  all.sort((p, q) => q.cosine - p.cosine);
  pairs.push(...all.slice(0, closest));
  const rest = all.slice(closest);
  for (let k = 0; k < random && rest.length; k++) pairs.push({ ...rest.splice(Math.floor(next() * rest.length), 1)[0]!, kind: 'random' });
}
if (pairs.length > cap) refuse(`${pairs.length} judge calls would pass the cap of ${cap}`);

for (const pair of pairs) {
  const ask = () => provider.judgeSignalMatch({ preferredLocale: 'en-US', candidateStatement: pair.a, existingStatement: pair.b });
  pair.relation = (await ask().catch(ask).catch(() => ({ relation: 'unanswered' }))).relation;
}

const same = pairs.filter(p => p.relation === 'same');
const floor = same.length ? Math.min(...same.map(p => p.cosine)) : null;
const randomSame = pairs.filter(p => p.kind === 'random' && p.relation === 'same').length;
for (const p of same.sort((p, q) => p.cosine - q.cosine))
  console.log(`  same ${p.cosine.toFixed(3)} ${p.persona} | ${p.a.slice(0, 70)} | ${p.b.slice(0, 70)}`);
console.log(`[calibrate] pairs ${pairs.length}; same ${same.length}; opposed ${pairs.filter(p => p.relation === 'opposed').length}; unanswered ${pairs.filter(p => p.relation === 'unanswered').length}`);
console.log(`[calibrate] random low pairs judged same: ${randomSame} of ${pairs.filter(p => p.kind === 'random').length}`);
console.log(`[calibrate] floor c* (lowest same cosine): ${floor?.toFixed(3) ?? 'none'}`);
writeFileSync(flag('out') ?? 'work/context-eval/calibrate-embedding.json', JSON.stringify({ from, floor, pairs }, null, 2));
