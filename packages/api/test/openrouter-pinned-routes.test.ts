/**
 * NO PERSON'S CONTENT LEAVES ON AN UNPINNED ROUTE (security review,
 * 2026-12-27).
 *
 * OpenRouter serves one model from several hosts, in several countries. A
 * request that names a model and no provider is processed wherever the road
 * sends it, so the privacy policy cannot name the country. Until this gate
 * one image route did exactly that, unnoticed, beside a pinned twin.
 *
 * The gate walks every source file that reaches the road: each call of the
 * shared helper and each direct request to the road's host. Every one is
 * listed here as one of:
 *
 *   - `pinned`: the request names its one reviewed provider and refuses a
 *     fallback (`GOOGLE_AI_STUDIO_ROUTING`). Every hosted call that carries
 *     a person's words, voice or picture is this kind.
 *   - `not hosted`: the generic text road. It is not pinned, and the hosted
 *     stages cannot select it: their generation provider is one of the two
 *     direct ones, held below. It remains for a local machine.
 *   - `operator`: an evaluation judge an operator runs by hand over fixture
 *     material; it serves no request.
 *
 * A new call site, a new file, or one more call in a listed file fails until
 * somebody reads it and writes down which kind it is.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source off disk.
 */
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { hostedModelProfile } from '../../../infra/hosted-generation.mjs';
import { listSourceFiles, readListedFile } from './helpers/source-walk.js';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const PIN = 'GOOGLE_AI_STUDIO_ROUTING';

type Kind = 'pinned' | 'not hosted' | 'operator';
/** Every file that sends a request down the road, how many, and which kind. */
const CALL_SITES: Record<string, { kind: Kind; calls: number }> = {
  'lib/audio-transcription.ts': { kind: 'pinned', calls: 1 },
  'lib/image-description.ts': { kind: 'pinned', calls: 1 },
  'lib/openrouter-media.ts': { kind: 'pinned', calls: 1 },
  /* half a minute put into Korean; the hearing goes through audio-transcription */
  'lib/talk-passage.ts': { kind: 'pinned', calls: 1 },
  'queue/gemini.ts': { kind: 'pinned', calls: 1 },
  'lib/openrouter-model-provider.ts': { kind: 'not hosted', calls: 10 },
  'lib/wow-judge.ts': { kind: 'operator', calls: 1 },
};
/** The helper's own file: it defines the call and the pin, and sends for others. */
const HELPER = 'lib/openrouter-http.ts';

/** The text of each request: from the opening parenthesis to its match. */
function requests(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/\bcallOpenRouter\(|fetchModelWithTimeout\(/g)) {
    let depth = 0;
    let end = match.index + match[0].length - 1;
    for (; end < source.length; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')' && (depth -= 1) === 0) break;
    }
    const text = source.slice(match.index, end + 1);
    if (match[0].startsWith('callOpenRouter') || /openrouter\.ai/.test(text)) found.push(text);
  }
  return found;
}

const sites = listSourceFiles(SRC, (path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
  .map((path) => ({ file: relative(SRC, path).split('\\').join('/'), source: readListedFile(path) ?? '' }))
  .filter(({ file }) => file !== HELPER)
  .map(({ file, source }) => ({ file, source, sent: requests(source) }))
  .filter(({ source, sent }) => sent.length > 0 || /openrouter\.ai\/api/.test(source));

describe('every request down the OpenRouter road', () => {
  it('comes from a listed file, as many times as listed', () => {
    expect(Object.fromEntries(sites.map(({ file, sent }) => [file, sent.length])))
      .toEqual(Object.fromEntries(Object.entries(CALL_SITES).map(([file, { calls }]) => [file, calls])));
  });

  it('names its one provider wherever it is listed as pinned', () => {
    const unpinned = sites
      .filter(({ file }) => CALL_SITES[file]?.kind === 'pinned')
      .flatMap(({ file, sent }) => sent.filter((text) => !text.includes(PIN)).map(() => file));
    expect(unpinned).toEqual([]);
  });

  it('finds a request with no pin (the walk can fail)', () => {
    const [bare] = requests("await callOpenRouter({ model, messages: [{ role: 'user', content: words }] }, 'label');");
    expect(bare).toBeDefined();
    expect(bare!.includes(PIN)).toBe(false);
    expect(requests("fetchModelWithTimeout(fetch, 'https://openrouter.ai/api/v1/embeddings', { body })")).toHaveLength(1);
    expect(requests("fetchModelWithTimeout(fetch, 'https://example.test/', { body })")).toHaveLength(0);
  });

  it('holds the pin itself to one provider with no fallback', async () => {
    const { GOOGLE_AI_STUDIO_ROUTING } = await import('../src/lib/openrouter-http.js');
    expect(GOOGLE_AI_STUDIO_ROUTING).toEqual({
      only: ['google-ai-studio'], order: ['google-ai-studio'], allow_fallbacks: false, require_parameters: true,
    });
  });

  it('cannot be the generation provider of a hosted stage', () => {
    expect(() => hostedModelProfile('openrouter')).toThrow();
    expect(() => hostedModelProfile('gemini')).toThrow();
    expect(hostedModelProfile().WAKA_GENERATION_PROVIDER).toBe('openai');
    expect(hostedModelProfile('anthropic').WAKA_GENERATION_PROVIDER).toBe('anthropic');
  });
});
