/**
 * IS A PRINCIPLE THE BEST CONTEXT? (goal: docs/goals/principles-as-context.md)
 *
 *     pnpm eval:context                                     # fake client, deterministic, no network
 *     WAKA_EVAL_LIVE=1 pnpm eval:context --live --personas=maren,jiho --max-calls=350
 *
 * Each persona goes through the production path (tools/eval/pipeline.ts),
 * then the production principle refresh, then `principles.md` is rendered
 * as WAKA serves it. For each of the persona's questions
 * (test/fixtures/wow-personas/context-questions.ts) an answerer replies three
 * times: with the principles (P), with the newest saves cut to P's length
 * (R), and with nothing (N). A blind judge compares P with R and P with N,
 * each pair twice in swapped order (packages/api/src/lib/context-eval.ts).
 *
 * Flags: --live, --personas=a,b, --label=name, --max-calls=n (live, default 350),
 * --stop-after=pipeline (live: run Phase 1 only), --embeddings=openai (live: match saves
 * by meaning, text-embedding-3-small), --out=dir (default work/context-eval),
 * --form=beside-saves (P is the principles with the newest saves in the rest of its
 * length), --form=beside-relevant (Talk's shape: P is the principles with the saves
 * most relevant to each question, R those saves alone), --form=talk (P is what Talk's own
 * builder read for the question: principles, top of mind, retrieved saves; R those
 * saves alone; needs a run that recorded it), --form=portrait (P is a few lines
 * written once from every save, R the newest saves at its length), --form=talk-portrait
 * (Talk's context with the portrait in place of its principles, R the same saves
 * alone), --budget=n (characters for
 * P and R alike; default P's own length), --embeddings=openai-remapped (as openai,
 * cosines moved to 0.6c + 0.4), --history=long (each persona's saves plus about
 * nine more months of them, test/fixtures/wow-personas/long-history/).
 *
 * SAFETY: as eval:wow. Localhost database only, its own schema, dropped at the
 * end; no env file; keys never printed; fake mode removes keys and replaces
 * fetch with one that throws. Every paid call counts against --max-calls and
 * the report carries the token counts the provider returned.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const live = args.includes('--live');
const refuse = (message: string): never => { console.error(`[eval:context] refused: ${message}`); process.exit(2); };

if (live && process.env.WAKA_EVAL_LIVE !== '1') refuse('--live spends model calls. Set WAKA_EVAL_LIVE=1 to confirm.');
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
let databaseUrl: URL;
try { databaseUrl = new URL(process.env.DB_CONNECTION_URL ?? ''); } catch { refuse('set DB_CONNECTION_URL to a local disposable Postgres.'); }
if (!LOCAL_HOSTS.has(databaseUrl!.hostname)) refuse('DB_CONNECTION_URL must point at localhost.');
if (databaseUrl!.searchParams.has('options')) refuse('DB_CONNECTION_URL must not carry options; the run sets its own schema.');

/* TOKENS, FROM THE PROVIDER'S OWN COUNT. `recordModelUsage` writes one JSON
   line per call to stdout; the run sums them by model and keeps them off
   the console. */
const usage: Record<string, { calls: number; input: number; output: number; reasoning: number }> = {};
{
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: unknown, ...rest: unknown[]) => {
    const text = typeof chunk === 'string' ? chunk : '';
    if (text.startsWith('{"event":"model_result"')) return true;
    if (text.startsWith('{"event":"model_usage"')) {
      try {
        const row = JSON.parse(text) as { model?: string; Provider?: string; inputTokens?: number | null; outputTokens?: number | null; reasoningTokens?: number | null };
        const key = row.model ?? row.Provider ?? 'other';
        const entry = usage[key] ??= { calls: 0, input: 0, output: 0, reasoning: 0 };
        entry.calls += 1; entry.input += row.inputTokens ?? 0; entry.output += row.outputTokens ?? 0; entry.reasoning += row.reasoningTokens ?? 0;
      } catch { /* not ours */ }
      return true;
    }
    return (write as (...a: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof process.stdout.write;
  const verbose = args.includes('--verbose');
  const quiet = (out: (...line: unknown[]) => void) => (...line: unknown[]) => {
    if (!verbose && typeof line[0] === 'string' && /^\[(?:performance-stage|top-of-mind|openrouter|model-usage|principle|principles|signal|hunch)/u.test(line[0])) return;
    out(...line);
  };
  console.log = quiet(console.log.bind(console));
  console.info = quiet(console.info.bind(console));
}

process.env.NODE_ENV = 'test';
process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
delete process.env.WAKA_BACKGROUND_WORKER_FUNCTION;
delete process.env.AWS_LAMBDA_FUNCTION_NAME;
if (!live) {
  for (const key of ['OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) delete process.env[key];
  globalThis.fetch = (async () => { throw new Error('fake mode makes no network calls'); }) as typeof fetch;
}

const { createTestDatabase } = await import('../../packages/api/test/helpers/db.js');
const { personas, saveWords } = await import('../../packages/api/test/fixtures/wow-personas/index.js');
const { contextQuestions } = await import('../../packages/api/test/fixtures/wow-personas/context-questions.js');
const eval_ = await import('../../packages/api/src/lib/context-eval.js');
const { refreshPrinciplesForProfile } = await import('../../packages/api/src/lib/principle-generation.js');
const { loadPrincipleViews, renderPrinciplesMarkdown } = await import('../../packages/api/src/routes/principles.js');
const { errorLine, runPersonaPipeline } = await import('./pipeline.js');
const { readConversationContext } = await import('../../packages/api/src/lib/conversation-context.js');
const { createFakeEmbeddingClient, createFakeModelProvider } = await import('./fake-model.js');
type ModelProvider = import('../../packages/api/src/lib/model-provider.js').ModelProvider;
type Prompt = import('../../packages/api/src/lib/context-eval.js').Prompt;
type ComparisonResult = import('../../packages/api/src/lib/context-eval.js').ComparisonResult;
type ContextPersonaRun = import('../../packages/api/src/lib/context-eval.js').ContextPersonaRun;
type TalkSources = import('../../packages/api/src/lib/context-eval.js').TalkSources;

const requested = flag('personas')?.split(',').filter(Boolean);
if (requested?.some(id => !personas.some(persona => persona.id === id))) refuse(`unknown persona; known: ${personas.map(p => p.id).join(', ')}`);
/* --history=long (principles-as-context, Phase 7): each persona's saves
   followed by about nine more months of them (long-history/), most of them
   ordinary life, so Talk must find the person in a year of saves rather than
   twenty. */
if (flag('history') && flag('history') !== 'long') refuse('--history may only be long');
const { laterSaves } = await import('../../packages/api/test/fixtures/wow-personas/long-history/index.js');
const chosen = requested ? personas.filter(persona => requested.includes(persona.id)) : [...personas];
if (flag('history') === 'long' && chosen.some(persona => !laterSaves[persona.id])) refuse(`--history=long has saves for ${Object.keys(laterSaves).join(', ')} only`);
const selected = flag('history') === 'long' ? chosen.map(persona => ({ ...persona, saves: [...persona.saves, ...laterSaves[persona.id]!] })) : chosen;
const label = flag('label') ?? (live ? 'live' : 'fake');
if (!/^[a-z0-9-]+$/u.test(label)) refuse('--label may use a to z, 0 to 9 and hyphens only');
const pipelineOnly = flag('stop-after') === 'pipeline';
if (flag('form') && !['beside-saves', 'beside-relevant', 'talk', 'portrait', 'talk-portrait'].includes(flag('form')!)) refuse('--form may be beside-saves, beside-relevant, talk, portrait or talk-portrait');
if (flag('budget') && !(Number.isInteger(Number(flag('budget'))) && Number(flag('budget')) > 0)) refuse('--budget must be a positive integer');
/* --contexts-from=report.json: the principles and raw contexts an earlier run built. */
const savedContexts = flag('contexts-from')
  ? new Map((JSON.parse((await import('node:fs')).readFileSync(resolve(flag('contexts-from')!), 'utf8')) as { runs: ContextPersonaRun[] }).runs.map(run => [run.personaId, run]))
  : null;

let calls = 0;
let callLimit = Number.POSITIVE_INFINITY;
const spend = () => { if (calls >= callLimit) throw new Error(`call cap of ${callLimit} reached`); calls += 1; };
const capped = (provider: ModelProvider): ModelProvider => new Proxy(provider, { get(target, key, receiver) {
  const value = Reflect.get(target, key, receiver);
  if (typeof value !== 'function') return value;
  return async (...input: unknown[]) => {
    spend();
    const reply = await (value as (...a: unknown[]) => unknown).apply(target, input);
    /* What the principle writer was handed and what it said, kept for the
       report: a run with no principle is read, not guessed at. */
    if (key === 'distillPrinciples') distillations.push({ input: input[0], reply });
    if (key === 'assessPrincipleGrounding') groundings.push({ input: input[0], reply });
    /* Each save's line as the model wrote it, before the gate: the log keeps
       only a refusal's code (production never keeps the words), so the
       report is where a refused line can be read. Personas are synthetic. */
    if (key === 'reactToSave') reactions.push({ input: input[0], reply });
    return reply;
  };
} });
const distillations: Array<{ input: unknown; reply: unknown }> = [];
const groundings: Array<{ input: unknown; reply: unknown }> = [];
const reactions: Array<{ input: unknown; reply: unknown }> = [];
let embeddingTokens = 0;

let provider: ModelProvider;
let embeddingClient: ReturnType<typeof createFakeEmbeddingClient> | { model: string; dimensions: number; embed(input: string): Promise<number[]> };
let ask: (role: 'answer' | 'judge', prompt: Prompt) => Promise<unknown>;
let pipelineName: string;

if (live) {
  callLimit = Number(flag('max-calls') ?? '350');
  if (!Number.isInteger(callLimit) || callLimit < 1) refuse('--max-calls must be a positive integer');
  const { default: profile } = await import('../../infra/model-profile.json', { with: { type: 'json' } });
  process.env.WAKA_GENERATION_PROVIDER ||= profile.WAKA_GENERATION_PROVIDER;
  if (process.env.WAKA_GENERATION_PROVIDER !== 'openai') refuse('this eval speaks to the OpenAI road only (infra/model-profile.json)');
  const { getDefaultModelProvider } = await import('../../packages/api/src/lib/model-provider.js');
  const { callOpenAi } = await import('../../packages/api/src/lib/openai-http.js');
  const { GPT_SOL, GPT_TERRA } = await import('../../packages/api/src/lib/model-routing.js');
  provider = capped(await getDefaultModelProvider().catch((error: unknown) => refuse(error instanceof Error ? error.message : "no model provider")));
  /* --embeddings=openai: match saves into signals by meaning, as production
     does; hash matching only joins saves that share word stems, which starves
     signals of evidence and so starves principles. */
  /* --embeddings=openai-remapped (signals-that-gather, Phase 1C): the same
     model, with every cosine c moved to 0.6c + 0.4 (a constant last
     component of sqrt(0.4) on each unit vector of 767 dimensions scaled by
     sqrt(0.6)), so the eval's 0.50 lands on production's 0.70 judge floor and
     identical wording still scores 1. An instrument choice for the eval
     only; production's numbers are untouched. */
  const remapped = flag('embeddings') === 'openai-remapped';
  embeddingClient = flag('embeddings') === 'openai' || remapped ? {
    model: 'context-eval-openai-proxy', dimensions: 768,
    async embed(input: string) {
      spend();
      const response = await fetch('https://api.openai.com/v1/embeddings', { method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({ model: 'text-embedding-3-small', input, dimensions: remapped ? 767 : 768 }) });
      if (!response.ok) throw new Error(`embedding ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const body = await response.json() as { data: Array<{ embedding: number[] }>; usage?: { total_tokens?: number } };
      embeddingTokens += body.usage?.total_tokens ?? 0;
      const vector = body.data[0]!.embedding;
      if (!remapped) return vector;
      const norm = Math.hypot(...vector) || 1;
      return [...vector.map(x => x / norm * Math.sqrt(0.6)), Math.sqrt(0.4)];
    } } : createFakeEmbeddingClient();
  /* The answerer is the everyday model; the judge the strongest. */
  /* A dropped connection or a provider 429/5xx is asked once more: a
     network blip must not decide a comparison (2026-12-11: one question
     lost to "fetch failed" counted as not a win). */
  const once = async (role: 'answer' | 'judge', prompt: Prompt) => {
    spend();
    return callOpenAi({ model: role === 'judge' ? GPT_SOL : GPT_TERRA, store: false, stream: false,
      reasoning: { effort: role === 'judge' ? 'medium' : 'low' }, max_output_tokens: role === 'judge' ? 1024 : 768,
      text: { format: { type: 'json_object' } },
      input: [{ role: 'system', content: [{ type: 'input_text', text: prompt.system }] },
        { role: 'user', content: [{ type: 'input_text', text: prompt.user }] }] }, role === 'judge' ? 'context judge' : 'context answer');
  };
  ask = async (role, prompt) => {
    try { return await once(role, prompt); }
    catch (error) {
      const status = (error as { status?: unknown }).status;
      const transient = (error instanceof TypeError && /fetch failed|network|ECONNRESET|socket/i.test(`${error.message} ${String((error as { cause?: unknown }).cause ?? '')}`))
        || (typeof status === 'number' && (status === 429 || (status >= 500 && status <= 599)));
      if (!transient) throw error;
      return once(role, prompt);
    }
  };
  /* The match thresholds (SIGNAL_MERGE_JUDGE_MIN_COSINE, SIGNAL_MATCH_MIN_COSINE)
     are calibrated for gemini-embedding-001. Under text-embedding-3-small the
     same pair scores lower (2026-12-11: two statements of one pattern at 0.53
     against a 0.70 judge floor), so signals gather less here than in
     production. The report says so, so its signal counts are not read as
     production's. */
  pipelineName = `production provider (openai), embeddings: ${flag('embeddings') === 'openai' ? 'openai text-embedding-3-small (NOT production\'s gemini-embedding-001: signal gathering here understates production)' : remapped ? 'openai text-embedding-3-small, cosines remapped to 0.6c + 0.4 (eval-only, Phase 1C)' : 'hash'}; answerer terra, judge sol`;
} else {
  provider = createFakeModelProvider();
  embeddingClient = createFakeEmbeddingClient();
  /* Fake answers repeat the first line of their context; the fake judge
     prefers the answer sharing more of the hidden truths' marker words. */
  ask = async (role, prompt) => {
    if (role === 'answer' && prompt.system.includes('short portrait')) {
      return { portrait: prompt.user.split('\n').filter(line => line.startsWith('- ')).slice(-3).map(line => line.slice(14)).join('\n') };
    }
    if (role === 'answer') {
      const context = /<<<\n([\s\S]*?)\n>>>/u.exec(prompt.user)?.[1];
      const line = context?.split('\n').find(text => /\p{L}{3}/u.test(text) && !text.startsWith('>') && !text.startsWith('#'));
      return { answer: line ? `Thinking of what you shared (${line.trim().slice(0, 160)}), I would say yes.` : 'It depends on what matters most to you.' };
    }
    const truthWords = new Set((/What you know about them:\n([\s\S]*?)\n\n/u.exec(prompt.user)?.[1] ?? '').toLowerCase().match(/\p{L}{4,}/gu) ?? []);
    const score = (text: string) => (text.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter(word => truthWords.has(word)).length;
    const a = score(/Answer A:\n([\s\S]*?)\n\nAnswer B:/u.exec(prompt.user)?.[1] ?? '');
    const b = score(/Answer B:\n([\s\S]*)$/u.exec(prompt.user)?.[1] ?? '');
    return { winner: a > b ? 'A' : b > a ? 'B' : 'tie', why: `shared truth words ${a} against ${b}` };
  };
  pipelineName = 'fake client (tools/eval/fake-model.ts), embeddings: hash';
}

const database = await createTestDatabase();
const scoped = new URL(databaseUrl!.toString());
scoped.searchParams.set('options', `-c search_path=${database.schemaName}`);
process.env.DB_CONNECTION_URL = scoped.toString();

const startedAt = new Date().toISOString();
const runs: ContextPersonaRun[] = [];
const tradeoffs = { minted: 0, stored: 0 };
const results: ComparisonResult[] = [];
let planned = 0;
const stances: { gated: number; read: number } = { gated: 0, read: 0 };
try {
  for (const persona of selected) {
    console.log(`[eval:context] ${persona.id}: ${persona.saves.length} saves`);
    const questions = contextQuestions[persona.id] ?? [];
    planned += questions.length;
    const dated = persona.saves.map(save => ({ at: save.at, words: saveWords(save) }));
    const saved = savedContexts?.get(persona.id);
    let run: ContextPersonaRun;
    if (saved) {
      /* Phase 2 judges the contexts Phase 1 built: same principles, no second pipeline bill. */
      run = { ...saved, answers: [], notes: [...saved.notes, 'contexts reused from an earlier run'] };
    } else {
      const notes: string[] = [];
      const pipeline = await runPersonaPipeline(database, persona, { provider, embeddingClient, reactions: true });
      notes.push(...pipeline.notes);
      const active = pipeline.signals.filter(signal => signal.status === 'active').length;
      const most = Math.max(0, ...pipeline.signals.map(signal => signal.evidence));
      notes.push(`signals ${pipeline.signals.length}, active ${active}, most evidence ${most}`);
      const [profile] = await database.sql`SELECT p.id FROM profiles p JOIN accounts a ON a.id = p.account_id WHERE a.email = ${`${persona.id}@reading-eval.test`}`;
      const profileId = profile!.id as string;
      /* Signals as choices (signals-that-gather, Phase 1C): every statement as
         written, and each signal on two or more saves with the saves it cites,
         to read the gates by hand. */
      const written = await database.sql`SELECT s.statement, count(ev.id)::int AS n FROM signals s JOIN signal_evidence ev ON ev.signal_id = s.id WHERE s.profile_id = ${profileId} GROUP BY s.id, s.statement ORDER BY n DESC, s.statement`;
      for (const row of written) notes.push(`signal ${row.n}: "${row.statement}"`);
      const cited = await database.sql`SELECT s.statement, left(regexp_replace(i.text, '\\s+', ' ', 'g'), 140) AS save FROM signals s JOIN signal_evidence ev ON ev.signal_id = s.id JOIN inspirations i ON i.id = ev.inspiration_id WHERE s.profile_id = ${profileId} AND s.id IN (SELECT signal_id FROM signal_evidence GROUP BY signal_id HAVING count(*) >= 2) ORDER BY s.statement, i.created_at`;
      for (const row of cited) notes.push(`  cites "${row.statement}" <= "${row.save}"`);
      const last = [...persona.saves].sort((a, b) => b.at.localeCompare(a.at))[0]!;
      try {
        /* Live, a refresh follows each save, so deed principles arrive one at
           a time; here, refresh until one mints nothing (at most five). */
        let minted = 0;
        let refreshed: Awaited<ReturnType<typeof refreshPrinciplesForProfile>> | null = null;
        for (let round = 0; round < 5; round += 1) {
          refreshed = await refreshPrinciplesForProfile({ profileId }, { db: database.db as never, modelProvider: provider,
            now: new Date(new Date(last.at).getTime() + 2 * 3_600_000) });
          minted += refreshed.minted;
          if (!refreshed.minted) break;
        }
        notes.push(`principles: ${refreshed!.status}, minted ${minted}`);
        /* How many minted principles kept a grounded trade-off (goal principles-find-people, phase 2). Counts only. */
        const [kept] = await database.sql`SELECT count(*)::int AS minted, count(chosen_over) FILTER (WHERE NOT chosen_over_by_owner)::int AS tradeoff FROM principles WHERE profile_id = ${profileId} AND origin = 'minted'`;
        tradeoffs.minted += Number(kept!.minted); tradeoffs.stored += Number(kept!.tradeoff);
        notes.push(`stored trade-off: ${kept!.tradeoff} of ${kept!.minted} minted`);
      } catch (error) {
        notes.push(`principles failed: ${errorLine(error)}`);
      }
      /* The save stance (save-stance.ts), live check of the Phase 1 gate: does a reaction
         record one where the person wrote three or more of their own words? */
      const [stanceRow] = await database.sql`SELECT count(*)::int AS reactions, count(stance)::int AS read FROM save_reactions WHERE profile_id = ${profileId}`;
      notes.push(`save reactions ${stanceRow?.reactions ?? 0}, with a stance ${stanceRow?.read ?? 0}`);
      const views = await loadPrincipleViews(database.db as never, profileId);
      const principlesMarkdown = renderPrinciplesMarkdown({ name: persona.name, type: 'human' }, views, new Date(last.at));
      const rawContext = eval_.rawSavesContext(dated, principlesMarkdown.length);
      /* What Talk itself would read for each question: its own builder, with the
         question's embedding as the reply path does (--form=talk judges it). */
      const talk: TalkSources[] = [];
      for (const question of questions) {
        try {
          const vector = await embeddingClient.embed(question);
          const context = await readConversationContext(database.db as never, profileId, question, undefined, null, null, vector);
          talk.push({ question, principles: context.principles.map(row => row.text), reading: context.reading.map(row => row.text),
            saves: context.inspirations.map(row => row.text) });
        } catch (error) {
          notes.push(`talk context failed (${question.slice(0, 40)}…): ${errorLine(error)}`);
        }
      }
      run = { personaId: persona.id, name: persona.name, principles: views.length, principlesMarkdown, rawContext, answers: [], notes, signals: pipeline.signals, talk };
    }
    const budget = flag('budget') ? Number(flag('budget')) : run.principlesMarkdown.length;
    const besideSaves = flag('form') === 'beside-saves';
    /* The P arm's text, and R cut to the same length. */
    /* --form=portrait (Phase 7c): P is a few lines written once from every
       save, never the truths; R the newest saves cut to the same length. */
    let portrait: string | null = null;
    const portraitForm = flag('form') === 'portrait' || flag('form') === 'talk-portrait';
    if (portraitForm && !pipelineOnly) {
      try {
        portrait = eval_.parsePortrait(await ask('answer', eval_.portraitPrompt(dated)));
        run.notes.push(`portrait (${portrait.length} characters):`, ...portrait.split('\n').map(line => `  ${line}`));
      } catch (error) {
        run.notes.push(`portrait failed: ${errorLine(error)}`);
      }
    }
    const principlesMarkdown = (flag('form') === 'portrait' ? portrait : null) ?? (besideSaves ? eval_.principlesBesideSaves(run.principlesMarkdown, dated, budget) : run.principlesMarkdown);
    const rawContext = flag('form') === 'portrait' && portrait || flag('budget') || besideSaves ? eval_.rawSavesContext(dated, principlesMarkdown.length) : run.rawContext;
    const views = { length: run.principles };
    const notes = run.notes;
    runs.push(run);
    if (pipelineOnly) continue;
    if (portraitForm && !portrait) { notes.push('no portrait: its comparisons count against P'); continue; }
    if (!views.length && !portrait) { notes.push('no principle: its comparisons count against P'); continue; }
    for (const question of questions) {
      try {
        const answers = {} as Record<'principles' | 'raw' | 'none', string>;
        /* Talk's shape: what each arm reads depends on what was asked. */
        const relevant = flag('form') === 'beside-relevant';
        const talkForm = flag('form') === 'talk' || flag('form') === 'talk-portrait';
        const talkSources = talkForm ? run.talk?.find(entry => entry.question === question) : undefined;
        if (talkForm && !talkSources) throw new Error('no Talk context recorded for this question');
        /* --form=talk-portrait (Phase 7d): Talk's context with the portrait
           where its principles were, at the same budget. */
        const pContext = talkSources && flag('form') === 'talk-portrait' && portrait
          ? `Who they are:\n${portrait}\n\n${eval_.talkContext({ ...talkSources, principles: [] }, budget)}`.slice(0, budget)
          : talkSources ? eval_.talkContext(talkSources, budget)
          : relevant ? eval_.principlesBesideRelevantSaves(run.principlesMarkdown, dated, question, budget) : principlesMarkdown;
        const rContext = talkSources ? eval_.talkSavesContext(talkSources, pContext.length)
          : relevant ? eval_.relevantSavesContext(dated, question, pContext.length) : rawContext;
        for (const [arm, context] of [['principles', pContext], ['raw', rContext], ['none', null]] as const) {
          answers[arm] = eval_.parseAnswer(await ask('answer', eval_.answerPrompt(context, question)));
          run.answers.push({ question, arm, text: answers[arm] });
        }
        for (const against of ['raw', 'none'] as const) {
          const material = { question, truths: persona.truths.map(truth => truth.claim), saves: dated };
          const first = await ask('judge', eval_.judgePrompt({ ...material, a: answers.principles, b: answers[against] }));
          const second = await ask('judge', eval_.judgePrompt({ ...material, a: answers[against], b: answers.principles }));
          const said: [ReturnType<typeof eval_.parseWinner>, ReturnType<typeof eval_.parseWinner>] = [eval_.parseWinner(first), eval_.parseWinner(second)];
          const why = [first, second].map(reply => String((reply as { why?: unknown })?.why ?? '')) as [string, string];
          results.push({ personaId: persona.id, question, against, outcome: eval_.pairOutcome(said[0], said[1]), said, why });
        }
      } catch (error) {
        notes.push(`question failed (${question.slice(0, 40)}…): ${errorLine(error)}`);
      }
    }
  }
} finally {
  await database.cleanup();
}

let gitHead: string | null = null;
try { gitHead = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }
const summary = eval_.summarizeContext(results, pipelineOnly ? 0 : planned);
const usageLine = Object.entries(usage).map(([model, u]) => `${model}: ${u.calls} calls, ${u.input} in, ${u.output} out (${u.reasoning} reasoning)`).join('; ') || 'none';
const meta = { label, mode: live ? 'live' : 'fake', pipeline: pipelineName, startedAt, finishedAt: new Date().toISOString(), gitHead,
  calls: `${calls}${Number.isFinite(callLimit) ? ` of a cap of ${callLimit}` : ''}`, tokens: usageLine };
const outDir = resolve(flag('out') ?? 'work/context-eval');
mkdirSync(outDir, { recursive: true });
const base = resolve(outDir, `${label}${live ? `-${startedAt.replace(/[:.]/gu, '-')}` : ''}`);
writeFileSync(`${base}.json`, `${JSON.stringify({ meta, summary, runs, results, usage, stances, distillations, groundings, reactions }, null, 2)}\n`);
writeFileSync(`${base}.md`, eval_.renderContextReport(meta, runs, results, summary));
if (embeddingTokens) console.log(`[eval:context] embedding tokens ${embeddingTokens}`);
for (const run of runs) console.log(`[eval:context] ${run.personaId}: ${run.principles} principle(s); ${run.notes.join(' | ')}`);
console.log(`[eval:context] minted principles with a stored grounded trade-off: ${tradeoffs.stored} of ${tradeoffs.minted}`);
console.log(`[eval:context] P against raw: ${summary.raw.wins} wins, ${summary.raw.losses} losses, ${summary.raw.ties} ties of ${summary.raw.n} (needs ${summary.gate.rawNeeded})`);
console.log(`[eval:context] P against none: ${summary.none.wins} wins, ${summary.none.losses} losses, ${summary.none.ties} ties of ${summary.none.n} (needs ${summary.gate.noneNeeded})`);
console.log(`[eval:context] verdict: ${summary.gate.verdict}. Calls ${meta.calls}. Tokens: ${usageLine}`);
console.log(`[eval:context] report: ${base}.md`);
