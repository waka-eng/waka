/**
 * HOW GOOD ARE THE CARDS A TALK IS TURNED INTO (2026-12-30).
 *
 *     pnpm eval:talk-cards                                 # hand-written answers, free, no network
 *     WAKA_EVAL_LIVE=1 pnpm eval:talk-cards --live         # the configured model, keys from YOUR shell
 *
 * Made-up talks whose good lines are known
 * (packages/api/test/fixtures/talk-cards.ts) go through the production path:
 * reading the text, asking, checking, choosing. The report says which good
 * lines were found, which lines that should never be cards became cards, how
 * much of the talk was covered, and what a reader would have to put right.
 *
 * Flags:
 *   --live            ask the configured model; refused unless WAKA_EVAL_LIVE=1. One call for each talk.
 *   --file=path       a talk of your own instead of the made-up ones. The cards are printed, and nothing is scored.
 *   --language=ko     source, ko, en or en_ko; the talk's own by default
 *   --speaker=name    who is speaking, for --file
 *   --out=dir         report directory (default work/talk-cards-eval, untracked)
 *
 * A GUIDE, NOT A JUDGE. It counts known lines. Whether a card is worth
 * reading is for a person, so every card is written out in the report.
 * No env file is loaded and no key is printed. Without --live, model keys are
 * taken out of this process and fetch throws.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const live = args.includes('--live');
const refuse = (why: string): never => { console.error(`[eval:talk-cards] refused: ${why}`); process.exit(2); };

if (live && process.env.WAKA_EVAL_LIVE !== '1') refuse('--live spends model calls. Set WAKA_EVAL_LIVE=1 to confirm.');
if (!live) {
  if (flag('file')) refuse('a talk of your own has no hand-written answer. Add --live.');
  for (const key of ['OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) delete process.env[key];
  globalThis.fetch = () => { throw new Error('no network without --live'); };
}
const LANGUAGES = ['source', 'ko', 'en', 'en_ko'] as const;
const language = LANGUAGES.find((one) => one === flag('language'));
if (flag('language') && !language) refuse(`--language is one of ${LANGUAGES.join(', ')}.`);

const { BroadcastExtractionError, extractBroadcastCards, normalizeSource } = await import('../../packages/api/src/lib/broadcast-extraction.js');
const { scoreTalk, TALKS_FOR_CARDS } = await import('../../packages/api/test/fixtures/talk-cards.js');
const { getDefaultModelProvider } = await import('../../packages/api/src/lib/model-provider.js');
type Provider = Awaited<ReturnType<typeof getDefaultModelProvider>>;
type Talk = (typeof TALKS_FOR_CARDS)[number];

const file = flag('file');
const talks: ReadonlyArray<Pick<Talk, 'id' | 'text' | 'language'> & Partial<Talk>> = file
  ? [{ id: basename(file), text: readFileSync(resolve(file), 'utf8'), language: 'source' }]
  : TALKS_FOR_CARDS;

const provider = live ? await getDefaultModelProvider() : null;
const rows: string[] = [], pages: string[] = [];
let wrong = 0;

await Promise.all(talks.map(async (talk) => {
  const source = normalizeSource(talk.text, file ? basename(file) : undefined, flag('speaker'));
  const answers = provider ?? { name: 'hand-written', extractBroadcastCards: async () => talk.answer! } as unknown as Provider;
  const started = performance.now();
  const outcome = await extractBroadcastCards(
    { passages: source.passages, detected: source.detected, language: language ?? talk.language, speaker: flag('speaker') ?? null },
    { provider: answers },
  ).catch((error: unknown) => (error instanceof BroadcastExtractionError ? error.code : Promise.reject(error)));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);

  if (typeof outcome === 'string') {
    const right = outcome === 'nothing_found' && talk.ideas?.length === 0;
    if (!right) wrong++;
    rows.push(`| ${talk.id} | ${right ? 'nothing, as it should be' : `FAILED: ${outcome}`} | | | | | ${seconds} |`);
    return;
  }
  const score = talk.ideas ? scoreTalk(talk as Talk, outcome) : null;
  if (score && (talk.ideas!.length === 0 || score.trapped.length > 0 || score.missed.length > score.found.length)) wrong++;
  rows.push(`| ${talk.id} | ${outcome.items.length} shown, ${outcome.spare.length} spare, ${outcome.leftOut.notInTalk + outcome.leftOut.unusable} left out | ${
    score ? `${score.found.length} of ${talk.ideas!.length}${score.missed.length ? ` (not: ${score.missed.join(', ')})` : ''}` : ''} | ${
    score ? score.trapped.join(', ') || 'none' : ''} | ${score ? `${score.thirds} of 3` : ''} | ${score ? score.faults.join('; ') || 'none' : ''} | ${seconds} |`);
  const written = (item: (typeof outcome.items)[number], check: (typeof outcome.checks)[number]) =>
    `- ${item.body}${item.secondaryText ? `\n  ${item.secondaryText}` : ''}\n  ${item.attribution ?? 'nobody named'}${check.look.length ? `, to check: ${check.look.join(', ')}` : ''}\n  > ${check.quote}`;
  pages.push([`## ${talk.id}: ${outcome.title}`, outcome.intro ?? '', ...outcome.items.map((item, index) => written(item, outcome.checks[index]!)),
    ...(outcome.spare.length ? ['### Spare', ...outcome.spare.map(({ item, check }) => written(item, check))] : [])].filter(Boolean).join('\n\n'));
}));

const report = [`# Cards from talks: ${live ? `${provider!.name}, live` : 'hand-written answers, no model'}`, '',
  '| Talk | Cards | Good lines found | Should never be cards | Parts of the talk | To put right | Seconds |', '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows.sort(), '', ...pages.sort().flatMap((page) => [page, ''])].join('\n');
const out = resolve(flag('out') ?? 'work/talk-cards-eval');
mkdirSync(out, { recursive: true });
const path = resolve(out, `${live ? `live-${new Date().toISOString().replace(/[:.]/gu, '-')}` : 'hand-written'}.md`);
writeFileSync(path, report);
console.log(report);
console.log(`Written to ${path}`);
process.exit(wrong > 0 ? 1 : 0);
