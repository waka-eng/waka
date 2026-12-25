/**
 * WHAT THIS MOCKS, AND WHY (gate G6): only `process.stdout.write`, to keep the
 * usage log quiet. The usage recorder, the prices and the meter are real; the
 * usage bodies are synthetic and no provider is called.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import modelProfile from '../../../../infra/model-profile.json';
import anthropicProfile from '../../../../infra/anthropic-model.json';
import { estimatedCostUsd } from './model-prices.js';
import { meterModelSpend, UNPRICED_REQUEST_MICROS } from './model-spend-meter.js';
import { recordModelUsage } from './model-usage.js';

beforeEach(() => { vi.spyOn(process.stdout, 'write').mockImplementation(() => true); });
afterEach(() => { vi.restoreAllMocks(); });
const charged = async (provider: 'openai' | 'anthropic', model: string, usage: unknown, outcome: 'received' | 'http_error' | 'unknown' = 'received') => {
  let micros = 0;
  await meterModelSpend(async () => recordModelUsage(provider, 'hunch', usage ? { usage } : null, 1, outcome, { model, reasoning: 'low', result: 'json_decoded' }), async (spent) => { micros = spent; });
  return micros;
};

it('every model a deployed stage may call has a price', () => {
  const pinned = [...Object.entries(modelProfile).filter(([key]) => key.startsWith('WAKA_MODEL_')).map(([, model]) => model), ...Object.values(anthropicProfile.tasks)];
  expect(pinned.length).toBeGreaterThan(20);
  for (const model of pinned) expect(estimatedCostUsd(model, { uncached: 1, cached: 0, cacheWritten: 0, output: 1 }), model).toBeGreaterThan(0);
});
it('a direct call is charged by its tokens, cached ones once and at their own price', async () => {
  expect(await charged('openai', 'gpt-6.1-terra', { input_tokens: 1000, output_tokens: 100 })).toBe(1500);
  expect(await charged('openai', 'gpt-6.1-terra', { input_tokens: 1000, output_tokens: 100, input_tokens_details: { cached_tokens: 800 } })).toBe(740);
  expect(await charged('anthropic', 'claude-opus-5-5', { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 1000 })).toBe(11_200);
  expect(await charged('anthropic', 'claude-haiku-5-5', { input_tokens: 1000, output_tokens: 100 })).toBe(150);
  expect(await charged('anthropic', 'claude-haiku-5-5', { input_tokens: 200_000, output_tokens: 0 })).toBe(100_000);
});
it('no tokens, or a model with no price, is still not free; a refused request is', async () => {
  expect(await charged('openai', 'gpt-6.1-terra', null, 'unknown')).toBe(UNPRICED_REQUEST_MICROS);
  expect(await charged('openai', 'some-new-model', { input_tokens: 1, output_tokens: 1 })).toBe(UNPRICED_REQUEST_MICROS);
  expect(await charged('openai', 'constructor', { input_tokens: 1, output_tokens: 1 })).toBe(UNPRICED_REQUEST_MICROS);
  expect(await charged('openai', 'gpt-6.1-terra', null, 'http_error')).toBe(0);
});
