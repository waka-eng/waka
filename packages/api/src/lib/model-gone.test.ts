/** WHAT THIS MOCKS, AND WHY (gate G6): the provider's answer, given by a local
 * fetch, so no request leaves. The road to every provider is the real one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchModelWithTimeout } from './gemini-http.js';
import { modelIsGone, noteModelGone } from './model-gone.js';

const url = 'https://openrouter.ai/api/v1/audio/transcriptions';
let lines: string[] = [], warned: string[] = [];
beforeEach(() => {
  lines = []; warned = []; vi.stubEnv('WAKA_STAGE', 'production');
  vi.spyOn(process.stdout, 'write').mockImplementation(line => { lines.push(String(line)); return true; });
  vi.spyOn(console, 'warn').mockImplementation((...said) => { warned.push(said.join(' ')); });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const ask = (status: number, model: string, error: unknown = { message: 'private words' }) =>
  fetchModelWithTimeout(async () => Response.json({ error }, { status }), url, { method: 'POST', body: JSON.stringify({ model, input: 'private words' }) });
const faults = () => lines.filter(line => line.includes('"code":"model_gone"')).length;

it('says once a day that a model is gone, by its name, however many people it fails', async () => {
  for (let n = 0; n < 3; n++) expect((await ask(404, 'maker/voice-one')).status).toBe(404);
  expect(faults()).toBe(1); expect(warned).toEqual(['[model-gone] {"model":"maker/voice-one"}']);
  await ask(410, 'maker/words-two'); expect(faults()).toBe(2); // Another model is its own news.
  noteModelGone(url, JSON.stringify({ model: 'maker/voice-one' }), new Date(Date.now() + 86_400_000)); expect(faults()).toBe(3);
  expect([...lines, ...warned].join()).not.toContain('private');
});

it('is silent about a bad day, and about one person\'s own request', async () => {
  for (const status of [200, 400, 401, 402, 429, 500, 503]) await ask(status, `maker/fine-${status}`);
  expect(faults()).toBe(0); expect(warned).toEqual([]);
});

it.each([[400, { message: 'maker/voice-one is not a valid model ID' }, true], [400, { message: 'The model `x` has been retired.' }, true], [400, { code: 'model_not_found' }, true],
  [400, { message: 'Input is too long for this model.' }, false], [500, { message: 'The model has been retired.' }, false]])('reads a refusal of %s: %o', (status, error, gone) => {
  expect(modelIsGone(status, JSON.stringify({ error }))).toBe(gone);
});
