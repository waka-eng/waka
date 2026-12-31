/**
 * THERE IS ONE ROAD TO AN AI COMPANY, AND THE GATE STANDS ON IT (`ai-answer.ts`).
 *
 * The gate asks for a person's yes in `fetchModelWithTimeout`. That holds only while
 * nothing goes round it, so the source is read here: whatever names an AI company sends by
 * that road, and whatever reaches the outside in its own way is on the list below with what
 * it sends. A new one fails until somebody has read it and written it down.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the database, which only answers whether a yes was
 * given, and the transport, which must not be called. The road and the gate are real.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rows: [] as unknown[], asked: 0 }));
vi.mock('./db.js', () => ({ getDb: () => ({ execute: async () => { state.asked += 1; return state.rows; } }) }));
import { AiNotAgreed, alsoWordsOf, withWordsOf } from './ai-answer.js';
import { fetchModelWithTimeout } from './gemini-http.js';

const source = resolve(__dirname, '..');
const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts') && !/\.(test|d)\.ts$/.test(name)).map((name) => join(source, name));
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const AI = /openrouter\.ai|generativelanguage|aiplatform\.googleapis|api\.openai\.com|api\.anthropic\.com|api\.(?:mistral|deepseek|groq|x|together|cohere|perplexity|elevenlabs|deepgram|assemblyai)\.|bedrock|replicate\.com|huggingface/i;
const OUTWARD = /(?<![.\w'"])fetch\s*\(|(?:\?\?|=)\s*(?:globalThis\.)?fetch\b(?!\w)|from\s+['"](?:undici|axios|got|node-fetch|ws|(?:node:)?https?2?|(?:node:)?tls)['"]/;
const AI_PACKAGES = /openai|anthropic|genai|generative-ai|mistral|cohere|bedrock|vertexai|langchain|^ai$|^@ai-sdk/;

/** Reaches the outside by itself. None of these is an AI company, and what each sends is said. */
const ITS_OWN_WAY: Record<string, string> = {
  'lib/signal-enrichment.ts': 'asks the page behind a saved link for itself: only the address',
  'lib/tiro-client.ts': 'reads a recording service by an organizer’s key: nothing is sent to be read',
  'lib/push-sender.ts': 'a notice to a phone, by its maker',
  'lib/apple-sign-in.ts': 'Apple’s public keys',
  'lib/signup-admission.ts': 'whether a sign-up is a person',
  'routes/auth-google.ts': 'signing in',
  'monitoring/uptime.ts': 'whether WAKA answers', 'monitoring/relay.ts': 'an alarm to the operator', 'monitoring/job-alert.ts': 'an alarm to the operator', 'monitoring/budget-alert.ts': 'an alarm to the operator',
};

export function goesRound(name: string, text: string): string[] {
  const said = code(text), wrong: string[] = [];
  const byTheRoad = name === 'lib/gemini-http.ts' || /\bfetchModelWithTimeout\s*\(/.test(said);
  if (AI.test(said) && !byTheRoad) wrong.push(`${name} names an AI company and does not send by fetchModelWithTimeout`);
  /* Handing the transport to the road is not going round it. */
  const alone = said.split('\n').filter((line) => OUTWARD.test(line) && !(byTheRoad && !/(?<![.\w])(?:await|return)\s+fetch\s*\(/.test(line)));
  if (alone.length && !(name in ITS_OWN_WAY)) wrong.push(`${name} reaches the outside by itself: ${alone[0]!.trim().slice(0, 100)}`);
  return wrong;
}

describe('one road to AI', () => {
  it('nothing in the server goes round it', () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files.flatMap((file) => goesRound(relative(source, file), readFileSync(file, 'utf8')))).toEqual([]);
  });
  it('the list names files that are there, and none of them names an AI company', () => {
    for (const name of Object.keys(ITS_OWN_WAY)) expect(AI.test(code(readFileSync(join(source, name), 'utf8'))), name).toBe(false);
  });
  it('a new road is seen', () => {
    expect(goesRound('lib/new.ts', "const said = await fetch('https://api.openai.com/v1/responses', { method: 'POST' });")).toHaveLength(2);
    expect(goesRound('lib/new.ts', "export const send = (url: string, fetcher = fetch) => fetcher(url);")).toHaveLength(1);
    expect(goesRound('lib/new.ts', "import { request } from 'https';")).toHaveLength(1);
    expect(goesRound('lib/new.ts', "await fetchModelWithTimeout(options.fetchFn ?? fetch, URL, {});\nconst sent = await fetch(URL);")).toHaveLength(1);
    expect(goesRound('lib/new.ts', "await fetchModelWithTimeout(options.fetchFn ?? fetch, 'https://openrouter.ai/x', {});")).toEqual([]);
  });
  it('no AI company’s own client is installed, which would bring its own road', () => {
    const { dependencies } = JSON.parse(readFileSync(resolve(source, '../package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(dependencies).filter((name) => AI_PACKAGES.test(name))).toEqual([]);
  });
});

describe('the gate on it', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); state.rows = []; state.asked = 0; });
  const send = () => { const transport = vi.fn(async () => new Response('{}')); return { transport, sent: fetchModelWithTimeout(transport as never, 'https://example.test/model') }; };
  const me = { accountId: 'a' };

  it('switched off it reads nothing and sends in the same tick, named or not', async () => {
    const { transport, sent } = send();
    expect(transport).toHaveBeenCalledTimes(1);
    await sent;
    await withWordsOf(me, () => send().sent);
    expect(state.asked).toBe(0);
  });
  it('switched on, work that names nobody is not sent', async () => {
    vi.stubEnv('WAKA_ASK_AI', '1'); vi.spyOn(console, 'error').mockImplementation(() => {});
    state.rows = [{ ok: true }];
    const { transport, sent } = send();
    await expect(sent).rejects.toBeInstanceOf(AiNotAgreed);
    expect(transport).not.toHaveBeenCalled();
  });
  it('is asked again for every request, so a no in between stops the next', async () => {
    vi.stubEnv('WAKA_ASK_AI', '1');
    await withWordsOf(me, async () => {
      state.rows = [{ ok: true }]; await send().sent;
      state.rows = [{ ok: false }]; await expect(send().sent).rejects.toBeInstanceOf(AiNotAgreed);
    });
    expect(state.asked).toBe(2);
  });
  it('an answer that cannot be read is not a yes', async () => {
    vi.stubEnv('WAKA_ASK_AI', '1');
    state.rows = [];
    await withWordsOf(me, () => expect(send().sent).rejects.toBeInstanceOf(AiNotAgreed));
  });
  it('words of others are asked about too', async () => {
    vi.stubEnv('WAKA_ASK_AI', '1');
    state.rows = [{ ok: true }];
    await withWordsOf(me, () => alsoWordsOf(['b', 'c'], () => expect(send().sent).rejects.toBeInstanceOf(AiNotAgreed)));
    expect(state.asked).toBe(2);
  });
});
