/**
 * DOES THE PRINCIPLE WRITER ABSTAIN BECAUSE OF THE MATERIAL OR THE MODEL?
 * (goal: docs/goals/principles-as-context.md)
 *
 *     WAKA_EVAL_LIVE=1 WAKA_MODEL_PRINCIPLES=gpt-6.1-sol pnpm -s eval:distill-replay \
 *       --from=work/context-eval/deeds-….json --inputs=3,4,5 --samples=3 --max-calls=20
 *
 * Replays the exact inputs an earlier eval:context run handed the principle
 * writer (its report keeps them under `distillations`) through the production
 * provider, `--samples` times each, and prints each reply. No database, no
 * grounding: this measures only whether the writer proposes, and what.
 * Every call counts against --max-calls; tokens are the provider's own count.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const refuse = (why: string): never => { console.error(`[distill-replay] ${why}`); process.exit(2); };
if (process.env.WAKA_EVAL_LIVE !== '1') refuse('set WAKA_EVAL_LIVE=1: every call is paid');
const from = flag('from') ?? refuse('--from=report.json is required');
const samples = Number(flag('samples') ?? '3');
const cap = Number(flag('max-calls') ?? '20');
if (!Number.isInteger(samples) || samples < 1 || !Number.isInteger(cap) || cap < 1) refuse('--samples and --max-calls must be positive integers');

const usage: Record<string, { calls: number; input: number; output: number }> = {};
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = ((chunk: unknown, ...rest: unknown[]) => {
  const text = typeof chunk === 'string' ? chunk : '';
  if (text.startsWith('{"event":"model_result"')) return true;
  if (text.startsWith('{"event":"model_usage"')) {
    try {
      const row = JSON.parse(text) as { model?: string; inputTokens?: number | null; outputTokens?: number | null };
      const entry = usage[row.model ?? 'other'] ??= { calls: 0, input: 0, output: 0 };
      entry.calls += 1; entry.input += row.inputTokens ?? 0; entry.output += row.outputTokens ?? 0;
    } catch { /* not ours */ }
    return true;
  }
  return (write as (...a: unknown[]) => boolean)(chunk, ...rest);
}) as typeof process.stdout.write;
console.info = () => {};

process.env.NODE_ENV = 'test';
const { default: profile } = await import('../../infra/model-profile.json', { with: { type: 'json' } });
process.env.WAKA_GENERATION_PROVIDER ||= profile.WAKA_GENERATION_PROVIDER;
const { getDefaultModelProvider } = await import('../../packages/api/src/lib/model-provider.js');
const provider = await getDefaultModelProvider();
const report = JSON.parse(readFileSync(resolve(from), 'utf8')) as { distillations: Array<{ input: Parameters<typeof provider.distillPrinciples>[0] }> };

/* JSON keeps dates as strings; the request builder expects Date objects. */
const revive = (value: unknown, key = ''): unknown => {
  if (typeof value === 'string' && /At$/u.test(key) && !Number.isNaN(Date.parse(value))) return new Date(value);
  if (Array.isArray(value)) return value.map(item => revive(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v, k)]));
  return value;
};
let calls = 0;
let proposed = 0;
/* --inputs=3,4,5: which of the report's writer inputs to replay, counted from 1. */
const only = flag('inputs')?.split(',').map(Number);
replay: for (const [index, { input }] of report.distillations.entries()) {
  if (only && !only.includes(index + 1)) continue;
  for (let sample = 0; sample < samples; sample += 1) {
    if (calls >= cap) { console.log(`[distill-replay] call cap of ${cap} reached`); break replay; }
    calls += 1;
    try {
      const reply = await provider.distillPrinciples(revive(input) as typeof input);
      if (reply.candidates.length) proposed += 1;
      console.log(`[distill-replay] input ${index + 1}, sample ${sample + 1}: ${reply.candidates.map(row => row.statement).join(' | ') || '(abstained)'}`);
    } catch (error) {
      console.log(`[distill-replay] input ${index + 1}, sample ${sample + 1}: failed (${error instanceof Error ? error.message.slice(0, 120) : 'error'})`);
    }
  }
}
console.log(`[distill-replay] model ${process.env.WAKA_MODEL_PRINCIPLES ?? profile.WAKA_MODEL_PRINCIPLES}: proposed in ${proposed} of ${calls}`);
console.log(`[distill-replay] tokens: ${Object.entries(usage).map(([model, u]) => `${model}: ${u.calls} calls, ${u.input} in, ${u.output} out`).join('; ') || 'none'}`);
