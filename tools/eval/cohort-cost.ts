/**
 * WHAT A STUDENT COSTS, measured without spending (the week comes home, B3).
 *
 *     DB_CONNECTION_URL=postgres://localhost:5432/waka_test pnpm tsx tools/eval/cohort-cost.ts
 *
 * Every wow persona goes through the current production path
 * (tools/eval/pipeline.ts) with the fake model deciding what happens next.
 * Alongside each fake answer, the production provider for the configured route
 * (infra/model-profile.json) BUILDS the request it would have sent: the exact
 * system and user text and the output cap. The request is captured and never
 * sent: the provider's call function throws before any network, and global
 * fetch throws too. So the call counts are the production pipeline's and the
 * prompt sizes are the production prompts', for these fixtures.
 *
 * Prints, per model operation: calls per save, mean input characters, mean
 * estimated input tokens (Hangul ~1 token a character, other text ~4
 * characters a token), the output cap, and the model. Prices are not here:
 * they are applied in the goal's Log from the provider's published rates.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const url = new URL(process.env.DB_CONNECTION_URL ?? 'postgres://invalid');
if (!LOCAL_HOSTS.has(url.hostname)) { console.error('[cohort-cost] refused: DB_CONNECTION_URL must point at localhost'); process.exit(2); }

const profile = JSON.parse(readFileSync(resolve('infra/model-profile.json'), 'utf8')) as Record<string, string>;
for (const [key, value] of Object.entries(profile)) process.env[key] = value;
for (const key of Object.keys(process.env)) if (/API_KEY$/u.test(key)) delete process.env[key];
process.env.OPENAI_API_KEY = 'captured-never-sent';
globalThis.fetch = (() => { throw new Error('cohort-cost: no network'); }) as typeof fetch;
const quiet = () => undefined;
const log = console.log;
console.log = quiet; console.info = quiet; console.warn = quiet;

const { createTestDatabase } = await import('../../packages/api/test/helpers/db.js');
const { personas } = await import('../../packages/api/test/fixtures/wow-personas/index.js');
const { runPersonaPipeline } = await import('./pipeline.js');
const { createFakeEmbeddingClient, createFakeModelProvider } = await import('./fake-model.js');
const { createDirectModelProvider } = await import('../../packages/api/src/lib/direct-model-provider.js');
const { nativeGptTask } = await import('../../packages/api/src/lib/model-routing.js');
type ModelProvider = import('../../packages/api/src/lib/model-provider.js').ModelProvider;

interface Captured { label: string; model: string; system: string; user: string; maxOutput: number }
let captured: Captured | null = null;
class Captured_ extends Error {}
const capture = createDirectModelProvider('openai', nativeGptTask, async (task, request, _schema, label) => {
  const system = (request.systemInstruction?.parts ?? []).map(part => part.text).join('\n');
  const user = request.contents.flatMap(content => content.parts.map(part => part.text ?? '')).join('\n');
  captured = { label, model: nativeGptTask(task).model, system, user, maxOutput: request.generationConfig.maxOutputTokens ?? 8192 };
  throw new Captured_('captured');
});

const tokens = (text: string) => {
  const hangul = (text.match(/\p{Script=Hangul}/gu) ?? []).length;
  return Math.round(hangul + (text.length - hangul) / 4);
};
interface Tally { calls: number; chars: number; tokens: number; maxOutput: number; model: string }
const tally = new Map<string, Tally>();

function measured(fake: ModelProvider): ModelProvider {
  return new Proxy(fake, {
    get(target, key: string) {
      const real = (target as unknown as Record<string, unknown>)[key];
      const shadow = (capture as unknown as Record<string, unknown>)[key];
      if (typeof real !== 'function' || typeof shadow !== 'function') return real;
      return async (...args: unknown[]) => {
        captured = null;
        try { await (shadow as (...a: unknown[]) => Promise<unknown>).apply(capture, args); } catch { /* captured or refused */ }
        const seen = captured as Captured | null;
        const name = seen?.label ?? key;
        const row = tally.get(name) ?? { calls: 0, chars: 0, tokens: 0, maxOutput: 0, model: seen?.model ?? 'unrouted' };
        row.calls += 1;
        if (seen) {
          row.chars += seen.system.length + seen.user.length;
          row.tokens += tokens(seen.system) + tokens(seen.user);
          row.maxOutput = Math.max(row.maxOutput, seen.maxOutput);
        }
        tally.set(name, row);
        return (real as (...a: unknown[]) => Promise<unknown>).apply(target, args);
      };
    },
  });
}

const database = await createTestDatabase();
const scoped = new URL(url.toString());
scoped.searchParams.set('options', `-c search_path=${database.schemaName}`);
process.env.DB_CONNECTION_URL = scoped.toString();
let saves = 0; let embeddings = 0;
const embeddingClient = createFakeEmbeddingClient();
const countingEmbeddings = new Proxy(embeddingClient, { get(target, key: string) {
  const value = (target as unknown as Record<string, unknown>)[key];
  return typeof value === 'function' ? (...args: unknown[]) => { embeddings += 1; return (value as (...a: unknown[]) => unknown).apply(target, args); } : value;
} });
const provider = measured(createFakeModelProvider());
const perPersona: string[] = [];
try {
  for (const persona of personas) {
    saves += persona.saves.length;
    const before = [...tally.values()].reduce((n, row) => n + row.calls, 0);
    await runPersonaPipeline(database, persona, { provider, embeddingClient: countingEmbeddings as never, reactions: true });
    const after = [...tally.values()].reduce((n, row) => n + row.calls, 0);
    perPersona.push(`${persona.id} (${persona.locale}): ${persona.saves.length} saves, ${after - before} generation calls`);
  }
} finally {
  await database.cleanup();
}

const lines = [`cohort-cost: ${personas.length} personas, ${saves} saves, ${embeddings} embedding calls (${(embeddings / saves).toFixed(2)} per save)`,
  '', '| operation | model | calls | calls per save | mean input chars | mean input tokens (est.) | output cap |', '| --- | --- | --- | --- | --- | --- | --- |'];
for (const [name, row] of [...tally.entries()].sort((a, b) => b[1].calls - a[1].calls)) {
  lines.push(`| ${name} | ${row.model} | ${row.calls} | ${(row.calls / saves).toFixed(2)} | ${row.calls ? Math.round(row.chars / row.calls) : 0} | ${row.calls ? Math.round(row.tokens / row.calls) : 0} | ${row.maxOutput} |`);
}
lines.push('', ...perPersona);
log(lines.join('\n'));
process.exit(0);
