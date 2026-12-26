/**
 * List prices for the models called directly (goal `the-week-comes-home`,
 * task H2). OpenRouter reports what a request cost; OpenAI and Anthropic
 * report only tokens, so a cohort's ceiling prices those here.
 *
 * AN ESTIMATE THAT HOLDS WORK BACK, NEVER AN INVOICE. It feeds the spend
 * meter alone; the usage log still says `costStatus: unknown`. Where sources
 * disagreed the higher price is used, so the ceiling is reached early rather
 * than late. Read 2026-12-25: Anthropic from its own price list; OpenAI from
 * price trackers, its own page being unreachable from there.
 */
import { CLAUDE_HAIKU, CLAUDE_OPUS, CLAUDE_SONNET, GPT_SOL, GPT_TERRA } from './model-routing.js';

/** US dollars per million tokens. */
interface Price { input: number; cached: number; output: number; /** above this prompt size every token costs more */ longPrompt?: { over: number; times: number } }
const PRICES: Readonly<Record<string, Price>> = {
  [GPT_TERRA]: { input: 1, cached: 0.05, output: 5 },
  [GPT_SOL]: { input: 2, cached: 0.1, output: 10 },
  [CLAUDE_HAIKU]: { input: 0.1, cached: 0.1, output: 0.5, longPrompt: { over: 100_000, times: 5 } },
  [CLAUDE_SONNET]: { input: 2, cached: 0.1, output: 10 },
  [CLAUDE_OPUS]: { input: 4, cached: 0.2, output: 20 },
};
/** Anthropic charges a quarter more to put a prompt in its cache. */
const CACHE_WRITE = 1.25;

/** `uncached`, `cached` and `cacheWritten` are separate parts of one prompt. */
export interface PricedTokens { uncached: number; cached: number; cacheWritten: number; output: number }

/** Null when the model has no known price: the meter then charges its flat rate. */
export function estimatedCostUsd(model: string | undefined, tokens: PricedTokens): number | null {
  const price = model && Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) return null;
  const prompt = tokens.uncached + tokens.cached + tokens.cacheWritten;
  const times = price.longPrompt && prompt > price.longPrompt.over ? price.longPrompt.times : 1;
  return times * (tokens.uncached * price.input + tokens.cached * price.cached + tokens.cacheWritten * price.input * CACHE_WRITE + tokens.output * price.output) / 1_000_000;
}
