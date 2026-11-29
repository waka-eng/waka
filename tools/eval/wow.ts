/**
 * THE READING EVAL (goal: docs/goals/wow-insights.md, phase 0).
 *
 *     pnpm eval:wow                                   # fake client, deterministic, no network
 *     WAKA_EVAL_LIVE=1 pnpm eval:wow --live           # the configured models, keys from YOUR shell
 *
 * Every persona in `packages/api/test/fixtures/wow-personas` goes through the
 * current production path (tools/eval/pipeline.ts), every reading and hunch
 * it writes is judged (packages/api/src/lib/wow-judge.ts), and a markdown and
 * a JSON report land in `work/wow-eval/` (gitignored).
 *
 * Flags:
 *   --live                 use the configured model provider; refused unless WAKA_EVAL_LIVE=1
 *   --personas=a,b         only these persona ids
 *   --label=name           report name (default: fake or live)
 *   --judge=heuristic      force the lexical judge (live default is the model judge)
 *   --embeddings=hash      live only: skip the live embedding road
 *   --max-calls=n          live only: refuse to make more than n model calls (default 800)
 *   --out=dir              report directory (default work/wow-eval)
 *
 * SAFETY, in order:
 *   - DB_CONNECTION_URL must point at localhost. Anything else is refused
 *     before a connection opens. The run makes its own schema and drops it.
 *   - Nothing loads an env file. Keys are read from the environment of the
 *     person running this, and are never printed.
 *   - Fake mode deletes model keys from its own process and replaces fetch
 *     with one that throws, so a missed injection fails instead of spending.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const live = args.includes('--live');

function refuse(message: string): never {
  console.error(`[eval:wow] refused: ${message}`);
  process.exit(2);
}

if (live && process.env.WAKA_EVAL_LIVE !== '1') refuse('--live spends model calls. Set WAKA_EVAL_LIVE=1 to confirm.');
if (!live && process.env.WAKA_EVAL_LIVE === '1') console.log('[eval:wow] WAKA_EVAL_LIVE=1 is set but --live was not passed: running the fake client.');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
let databaseUrl: URL;
try { databaseUrl = new URL(process.env.DB_CONNECTION_URL ?? ''); } catch { refuse('set DB_CONNECTION_URL to a local disposable Postgres (postgres://localhost:5432/waka_wow_test).'); }
if (!LOCAL_HOSTS.has(databaseUrl.hostname)) refuse('DB_CONNECTION_URL must point at localhost. This eval never touches a remote database.');
if (databaseUrl.searchParams.has('options')) refuse('DB_CONNECTION_URL must not carry options; the run sets its own schema.');

/* The production path narrates every stage on stdout; the report is the
   output here. --verbose keeps it. */
/* The refresh reports how its reading harness ran (candidates, viable, which
   one was chosen, model calls) only on this log line, which carries counts
   and labels, never wording. Kept per profile for the report. */
const assessments = new Map<string, Record<string, unknown>>();
const ASSESSMENT = '[top-of-mind] publication assessment';
{
  const verbose = args.includes('--verbose');
  const quiet = (write: (...line: unknown[]) => void) => (...line: unknown[]) => {
    if (line[0] === ASSESSMENT && typeof line[1] === 'string') {
      try { const row = JSON.parse(line[1]) as Record<string, unknown>; assessments.set(String(row.profileId), row); } catch { /* not ours */ }
    }
    if (!verbose && typeof line[0] === 'string' && /^\[(?:performance-stage|top-of-mind|openrouter|model-usage)\]/u.test(line[0])) return;
    write(...line);
  };
  console.log = quiet(console.log.bind(console));
  console.info = quiet(console.info.bind(console));
}

process.env.NODE_ENV = 'test';
process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
delete process.env.WAKA_BACKGROUND_WORKER_FUNCTION;
delete process.env.AWS_LAMBDA_FUNCTION_NAME;

if (!live) {
  for (const key of ['OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY']) delete process.env[key];
  globalThis.fetch = (async () => { throw new Error('fake mode makes no network calls'); }) as typeof fetch;
}

const { createTestDatabase } = await import('../../packages/api/test/helpers/db.js');
const { personas } = await import('../../packages/api/test/fixtures/wow-personas/index.js');
const { createHeuristicReadingJudge, createStrongestReadingJudge } = await import('../../packages/api/src/lib/wow-judge.js');
const { renderReadingReport, summarizeRuns } = await import('../../packages/api/src/lib/wow-report.js');
const { errorLine, runPersonaPipeline } = await import('./pipeline.js');
const { createFakeEmbeddingClient, createFakeModelProvider } = await import('./fake-model.js');
type ModelProvider = import('../../packages/api/src/lib/model-provider.js').ModelProvider;
type PersonaRun = import('../../packages/api/src/lib/wow-report.js').PersonaRun;

const requested = flag('personas')?.split(',').filter(Boolean);
if (requested?.some(id => !personas.some(persona => persona.id === id))) refuse(`unknown persona in --personas; known: ${personas.map(p => p.id).join(', ')}`);
const selected = requested ? personas.filter(persona => requested.includes(persona.id)) : [...personas];
const label = flag('label') ?? (live ? 'live' : 'fake');
if (!/^[a-z0-9-]+$/u.test(label)) refuse('--label may use a to z, 0 to 9 and hyphens only');

/** Counts and caps every model call in live mode. A Proxy, so an optional
 * method the provider lacks stays absent: the reading harness only runs its
 * three candidates when `judgeTopOfMindCandidates` exists. */
function capped(provider: ModelProvider, limit: number): { provider: ModelProvider; calls: () => number } {
  let calls = 0;
  const wrapped = new Proxy(provider, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver);
    if (typeof value !== 'function') return value;
    return async (...input: unknown[]) => {
      if (++calls > limit) throw new Error(`model call cap of ${limit} reached`);
      return (value as (...a: unknown[]) => unknown).apply(target, input);
    };
  } });
  return { provider: wrapped, calls: () => calls };
}

async function liveEmbeddingClient() {
  if (flag('embeddings') === 'hash' || !process.env.OPENROUTER_API_KEY?.trim()) {
    return { client: createFakeEmbeddingClient(), name: 'hash (no live embedding road)' };
  }
  const { OpenRouterEmbedding2Candidate } = await import('../../packages/api/src/lib/openrouter-media.js');
  const real = new OpenRouterEmbedding2Candidate();
  /* Renamed so derivation takes the plain matching path: the Model2 path needs
     a claimed queue request, which is the enrollment this eval steps around. */
  return { client: { model: 'reading-eval-embedding2-proxy', dimensions: real.dimensions, embed: (input: string) => real.embed(input) },
    name: 'embedding2 via OpenRouter (proxy space)' };
}

const startedAt = new Date().toISOString();
let pipelineName: string, judgeName: string;
let provider: ModelProvider, calls: () => number = () => 0;
let embedding: { client: ReturnType<typeof createFakeEmbeddingClient> | { model: string; dimensions: number; embed(input: string): Promise<number[]> }; name: string };
let judge: Awaited<ReturnType<typeof createStrongestReadingJudge>>;

if (live) {
  const { getDefaultModelProvider } = await import('../../packages/api/src/lib/model-provider.js');
  const { configuredGenerationProvider } = await import('../../packages/api/src/lib/model-routing.js');
  const limit = Number(flag('max-calls') ?? '800');
  if (!Number.isInteger(limit) || limit < 1) refuse('--max-calls must be a positive integer');
  /* Production's road unless the runner chose another: deployed stages take
     WAKA_GENERATION_PROVIDER and the task models from infra/model-profile.json. */
  const { default: profile } = await import('../../infra/model-profile.json', { with: { type: 'json' } });
  process.env.WAKA_GENERATION_PROVIDER ||= profile.WAKA_GENERATION_PROVIDER;
  let real: ModelProvider;
  try { real = await getDefaultModelProvider(); } catch (error) { refuse(error instanceof Error ? error.message : 'the model provider is not configured'); }
  const wrapped = capped(real, limit);
  provider = wrapped.provider; calls = wrapped.calls;
  embedding = await liveEmbeddingClient();
  judge = flag('judge') === 'heuristic' ? createHeuristicReadingJudge() : await createStrongestReadingJudge();
  pipelineName = `production provider (${configuredGenerationProvider()}), embeddings: ${embedding.name}`;
} else {
  provider = createFakeModelProvider();
  embedding = { client: createFakeEmbeddingClient(), name: 'hash' };
  judge = createHeuristicReadingJudge();
  pipelineName = 'fake client (tools/eval/fake-model.ts), embeddings: hash';
}
judgeName = judge.name;
const harnessPath = provider.judgeTopOfMindCandidates ? "3-candidate reading harness (candidate judge present)" : "single write (no candidate judge on this provider)";
pipelineName = `${pipelineName}; ${harnessPath}`;
if (live && !provider.judgeTopOfMindCandidates) console.warn("[eval:wow] the configured provider has no candidate judge: live readings will not use the 3-candidate harness");

const database = await createTestDatabase();
const scoped = new URL(databaseUrl.toString());
scoped.searchParams.set('options', `-c search_path=${database.schemaName}`);
process.env.DB_CONNECTION_URL = scoped.toString();

const runs: PersonaRun[] = [];
let judgeCalls = 0;
try {
  for (const persona of selected) {
    console.log(`[eval:wow] ${persona.id}: ${persona.saves.length} saves`);
    const result = await runPersonaPipeline(database, persona, { provider, embeddingClient: embedding.client, assessments });
    const readings = [];
    for (const reading of result.readings) {
      try {
        judgeCalls += 1;
        const judgement = await judge.judge({ locale: persona.locale, saves: result.saves, reading, truths: persona.truths, phrases: persona.phrases });
        readings.push({ reading, judgement });
      } catch (error) {
        result.notes.push(`judge failed on a ${reading.path}: ${errorLine(error)}`);
      }
    }
    runs.push({ personaId: persona.id, name: persona.name, locale: persona.locale, saveCount: persona.saves.length,
      truths: persona.truths.map(({ id, claim }) => ({ id, claim })), readings, pipelineNotes: result.notes, signals: result.signals });
  }
} finally {
  await database.cleanup();
}

let gitHead: string | null = null;
try { gitHead = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
const meta = { label, mode: live ? 'live' as const : 'fake' as const, judge: judgeName, pipeline: pipelineName,
  startedAt, finishedAt: new Date().toISOString(), gitHead };
const summary = summarizeRuns(runs);
const outDir = resolve(flag('out') ?? 'work/wow-eval');
mkdirSync(outDir, { recursive: true });
const stamp = live ? `-${startedAt.replace(/[:.]/gu, '-')}` : '';
const base = resolve(outDir, `${label}${stamp}`);
writeFileSync(`${base}.json`, `${JSON.stringify({ meta, summary, runs, modelCalls: calls(), judgeCalls }, null, 2)}\n`);
writeFileSync(`${base}.md`, `${renderReadingReport(meta, runs, summary)}\n`);

console.log(`[eval:wow] ${summary.readingCount} readings, ${summary.passedCount} passed hard fails, mean total ${summary.meanTotal ?? 'n/a'}, recall@truth ${summary.recallAtTruth}`);
if (summary.personasWithoutReading.length) console.log(`[eval:wow] no reading for: ${summary.personasWithoutReading.join(', ')}`);
if (live) console.log(`[eval:wow] model calls: ${calls()} pipeline, ${judgeCalls} judge`);
console.log(`[eval:wow] report: ${base}.md`);
