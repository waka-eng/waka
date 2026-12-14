/**
 * AN UNSTREAMED ANSWER'S HEADERS COME WITH THE WHOLE ANSWER, so its header
 * deadline caps generation. Live (2026-12-09) the top-of-mind synthesis hit
 * the 25 s default on 5 of 19 calls; unstreamed calls now default to 90 s.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only `fetch`, as a transport that
 * answers after a delay, and the clock, so the deadline is read without
 * waiting it out.
 */
import { afterEach, expect, it, vi } from 'vitest';

import { getModelRequestTimeoutMs, getUnstreamedModelTimeoutMs } from './gemini-http.js';
import { callOpenAi } from './openai-http.js';

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('gives an unstreamed call ninety seconds by default, and an explicit setting wins', () => {
  vi.stubEnv('WAKA_MODEL_TIMEOUT_MS', '');
  vi.stubEnv('WAKA_MODEL_EXCHANGE_TIMEOUT_MS', '');
  expect(getModelRequestTimeoutMs()).toBe(25_000);
  expect(getUnstreamedModelTimeoutMs()).toBe(90_000);
  vi.stubEnv('WAKA_MODEL_TIMEOUT_MS', '30000');
  expect(getUnstreamedModelTimeoutMs()).toBe(30_000);
  vi.stubEnv('WAKA_MODEL_TIMEOUT_MS', '');
  vi.stubEnv('WAKA_MODEL_EXCHANGE_TIMEOUT_MS', '60000');
  expect(getUnstreamedModelTimeoutMs(), 'the exchange deadline still bounds it').toBe(60_000);
});

it('lets an OpenAI answer that takes forty seconds arrive', async () => {
  vi.stubEnv('WAKA_MODEL_TIMEOUT_MS', '');
  vi.stubEnv('WAKA_MODEL_EXCHANGE_TIMEOUT_MS', '');
  vi.useFakeTimers();
  const body = { status: 'completed', model: 'gpt-6.1-sol', output: [{ type: 'message', role: 'assistant',
    content: [{ type: 'output_text', text: '{"ok":true}' }] }] };
  const fetchFn = vi.fn(() => new Promise<Response>(done => setTimeout(() => done(Response.json(body)), 40_000)));
  const pending = callOpenAi({ model: 'gpt-6.1-sol', store: false, stream: false, reasoning: { effort: 'medium' }, max_output_tokens: 256,
    text: { format: { type: 'json_object' } }, input: [{ role: 'user', content: [{ type: 'input_text', text: 'hi' }] }] } as never,
    'synthesis', { apiKey: 'synthetic-no-network', fetchFn: fetchFn as unknown as typeof fetch });
  await vi.advanceTimersByTimeAsync(41_000);
  await expect(pending).resolves.toBeDefined();
});
