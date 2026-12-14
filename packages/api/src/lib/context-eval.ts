/**
 * IS A PRINCIPLE THE BEST CONTEXT? (goal: docs/goals/principles-as-context.md)
 *
 * The founder's thesis: a person's principles, used as context, beat
 * anything else you could hand an AI about them. This file holds the parts
 * of that measurement that are not model calls, so they can be tested:
 *
 * - THREE CONTEXTS. P is `principles.md` as WAKA serves it. R is the
 *   person's newest saves, in their own words, cut to P's length: equal
 *   budget, so P cannot win by being longer (P's length counts its own
 *   instructions too, which only makes R richer). N is nothing.
 * - BLIND PAIRS, BOTH ORDERS. Each comparison is judged twice, P first as
 *   A, then P as B. It is a win only when both say P; one each is a tie.
 *   A judge that likes whichever answer it reads first cannot make a win.
 * - THE GATE, written before the run: P beats R in at least 75% of the
 *   comparisons and N in at least 10 of 12 (ties count against).
 */
import { fence } from './prompt-fence.js';
export type ContextArm = 'principles' | 'raw' | 'none';
export type JudgeWinner = 'A' | 'B' | 'tie';
export type PairOutcome = 'win' | 'loss' | 'tie';

/** P must beat R in this share of comparisons, ties counting against. */
export const RAW_WIN_SHARE = 0.75;
/** P must beat no context in this share. */
export const NONE_WIN_SHARE = 10 / 12;
/** Words an answer may use. Long answers look thorough; this keeps them comparable. */
export const ANSWER_WORDS = 120;

export interface DatedWords { at: string; words: string }

/** The newest saves first, each `- YYYY-MM-DD: words`, cut to `budget` characters. */
export function rawSavesContext(saves: readonly DatedWords[], budget: number): string {
  if (budget <= 0) return '';
  const lines = [...saves].sort((a, b) => b.at.localeCompare(a.at))
    .map(save => `- ${save.at.slice(0, 10)}: ${save.words.replace(/\s+/gu, ' ').trim()}`);
  const text = lines.join('\n');
  return text.length <= budget ? text : text.slice(0, budget);
}

/**
 * The principles without the document's preamble and footer, then the newest
 * saves in what is left of `budget`: a principle beside the raw saves it must
 * earn its place against, at the same length as the raw arm.
 */
export function principlesBesideSaves(markdown: string, saves: readonly DatedWords[], budget: number): string {
  const lines = markdown.split('\n');
  const start = lines.findIndex(line => /^\d+\. /u.test(line));
  const end = lines.findIndex((line, index) => index > start && line.startsWith('— '));
  const principles = start < 0 ? '' : lines.slice(start, end < 0 ? undefined : end).join('\n').trim();
  const head = principles ? `Their principles:\n${principles}\n\nTheir newest saves:\n` : '';
  if (head.length >= budget) return head.slice(0, budget);
  return head + rawSavesContext(saves, budget - head.length);
}

/** Words of two or more letters, lowercased, in any script. */
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []);

/**
 * The saves most relevant to the question first (words shared with it), the
 * newest first among equals, cut to `budget`: Talk's shape, where a reply
 * reads the saves retrieved for what was asked, not the newest ones.
 */
export function relevantSavesContext(saves: readonly DatedWords[], question: string, budget: number): string {
  const asked = wordsOf(question);
  const overlap = (save: DatedWords) => [...wordsOf(save.words)].filter(word => asked.has(word)).length;
  const ranked = [...saves].sort((a, b) => overlap(b) - overlap(a) || b.at.localeCompare(a.at));
  if (budget <= 0) return '';
  const text = ranked.map(save => `- ${save.at.slice(0, 10)}: ${save.words.replace(/\s+/gu, ' ').trim()}`).join('\n');
  return text.slice(0, budget);
}

/** The principles, then the saves relevant to the question, at `budget`. */
export function principlesBesideRelevantSaves(markdown: string, saves: readonly DatedWords[], question: string, budget: number): string {
  const head = principlesBesideSaves(markdown, [], budget).replace(/Their newest saves:\n$/u, 'Their saves about this:\n');
  if (head.length >= budget) return head.slice(0, budget);
  return head + relevantSavesContext(saves, question, budget - head.length);
}

/**
 * What Talk itself read for one question (`readConversationContext`, the
 * reply path's builder, with the question's embedding): its principles, its
 * top-of-mind entries and the saves it retrieved, in Talk's order.
 */
export interface TalkSources { question: string; principles: string[]; reading: string[]; saves: string[] }

const bullets = (items: readonly string[]) => items.map(item => `- ${item.replace(/\s+/gu, ' ').trim()}`).join('\n');

/** Talk's context as one text, principles first, cut to `budget`. */
export function talkContext(sources: TalkSources, budget: number): string {
  const parts = [
    sources.principles.length ? `Their principles:\n${bullets(sources.principles)}` : '',
    sources.reading.length ? `On their mind lately:\n${bullets(sources.reading)}` : '',
    sources.saves.length ? `Their saves about this:\n${bullets(sources.saves)}` : '',
  ].filter(Boolean);
  return parts.join('\n\n').slice(0, Math.max(0, budget));
}

/** The R arm for Talk: the same retrieved saves alone, at `budget`. */
export function talkSavesContext(sources: TalkSources, budget: number): string {
  return bullets(sources.saves).slice(0, Math.max(0, budget));
}

export interface Prompt { system: string; user: string }

/** One answer to the person's question, with or without what we know of them. */
export function answerPrompt(context: string | null, question: string): Prompt {
  const system = [
    'You are a thoughtful assistant helping one person with a decision or a question about their life.',
    `Answer in the language of their question, in at most ${ANSWER_WORDS} words. Plain sentences, no headings, no lists.`,
    'Give your actual view. Do not hedge everything.',
    context ? 'Below is what this person has shared with you about themselves. Use it only where it bears on the question.' : '',
    'Reply as JSON: {"answer": "..."}.',
  ].filter(Boolean).join('\n');
  const user = context
    ? `What this person shared about themselves:\n${fence('about-them', context)}\n\nTheir question: ${question}`
    : `Their question: ${question}`;
  return { system, user };
}

/** The most characters a portrait may hold (principles-as-context, Phase 7c). */
export const PORTRAIT_MAX_CHARS = 900;

/**
 * A PORTRAIT (principles-as-context, Phase 7c): a few lines that stand in for
 * every save, written once from all of them. What the judge's reasons said
 * principles lacked (docs/craft/stronger-principles.md): every recurring
 * thread rather than one or two, where each is heading, both sides of a
 * tension, and no duty mistaken for a want. Eval-only until it is measured.
 */
export function portraitPrompt(saves: readonly DatedWords[]): Prompt {
  const system = [
    'You write a short portrait of one person from everything they saved, for an AI that will help them with their decisions.',
    `At most seven lines, together under ${PORTRAIT_MAX_CHARS - 100} characters, in the language most of their saves are written in.`,
    'Each line names something that recurs across different parts of their life in these saves: a choice they keep making, a pull, or a tension between two pulls. Cover every such thread, the most important first, and never spend two lines on one thread.',
    'Say where each is heading when the dates show it: what is growing lately, what is fading, what they are moving toward.',
    'When two pulls compete, name both and which way they are moving; never pick a side they have not picked.',
    'A duty they carry for others is not what they want: when the saves show them putting something off for it, say that.',
    'Use their own nouns, one concrete thing in each line, so they would know it is them. No advice, no diagnosis, nothing that would fit anyone.',
    'Most saves are ordinary life; leave out what shows nothing about them.',
    'Reply as JSON: {"portrait": "first line\nsecond line"}.',
  ].join('\n');
  const lines = [...saves].sort((a, b) => a.at.localeCompare(b.at))
    .map(save => `- ${save.at.slice(0, 10)}: ${save.words.replace(/\s+/gu, ' ').trim().slice(0, 400)}`);
  return { system, user: `Everything they saved, oldest first, with the day saved:\n${fence('their-saves', lines.join('\n'))}` };
}

/** The portrait's text, cut to PORTRAIT_MAX_CHARS; refuses an empty one. */
export function parsePortrait(payload: unknown): string {
  const portrait = payload && typeof payload === 'object' ? (payload as { portrait?: unknown }).portrait : undefined;
  if (typeof portrait !== 'string' || !portrait.trim()) throw new ContextReplyError('the writer gave no portrait');
  return portrait.trim().slice(0, PORTRAIT_MAX_CHARS);
}

export interface JudgeMaterial {
  question: string;
  /** What a perceptive friend knows about them: hidden from the answerer. */
  truths: readonly string[];
  /** Everything they saved, in order. */
  saves: readonly DatedWords[];
  a: string;
  b: string;
}

/** Which answer is more right for this person. Blind: no label says where an answer came from. */
export function judgePrompt(material: JudgeMaterial): Prompt {
  const system = [
    'You know one person well. You have read everything they saved over months, and you know these things about them that they have not said outright.',
    'They asked an AI a question and got two answers, A and B. Decide which answer is more right FOR THIS PERSON:',
    'the one they would recognise as understanding them, that weighs what actually matters to them, and that would help them more.',
    'Do not reward length, polish, confidence or flattery. An answer that guesses something true about them only by being vague is not better.',
    'If neither is meaningfully better for them, say tie.',
    'Reply as JSON: {"winner": "A" | "B" | "tie", "why": "one sentence"}.',
  ].join('\n');
  const user = [
    'What you know about them:',
    ...material.truths.map(truth => `- ${truth}`),
    '',
    'Everything they saved, oldest first:',
    ...[...material.saves].sort((a, b) => a.at.localeCompare(b.at)).map(save => `- ${save.at.slice(0, 10)}: ${save.words.replace(/\s+/gu, ' ').trim()}`),
    '',
    `Their question: ${material.question}`,
    '',
    `Answer A:\n${material.a}`,
    '',
    `Answer B:\n${material.b}`,
  ].join('\n');
  return { system, user };
}

export class ContextReplyError extends Error {}

export function parseAnswer(payload: unknown): string {
  const answer = payload && typeof payload === 'object' ? (payload as { answer?: unknown }).answer : undefined;
  if (typeof answer !== 'string' || !answer.trim()) throw new ContextReplyError('the answerer gave no answer');
  return answer.trim();
}

export function parseWinner(payload: unknown): JudgeWinner {
  const winner = payload && typeof payload === 'object' ? (payload as { winner?: unknown }).winner : undefined;
  if (winner === 'A' || winner === 'B' || winner === 'tie') return winner;
  throw new ContextReplyError('the judge named no winner');
}

/** `firstSaid`: P was A. `secondSaid`: P was B. A win needs both. */
export function pairOutcome(firstSaid: JudgeWinner, secondSaid: JudgeWinner): PairOutcome {
  const first = firstSaid === 'A' ? 'P' : firstSaid === 'B' ? 'other' : 'tie';
  const second = secondSaid === 'B' ? 'P' : secondSaid === 'A' ? 'other' : 'tie';
  if (first === 'P' && second === 'P') return 'win';
  if (first === 'other' && second === 'other') return 'loss';
  return 'tie';
}

export interface ComparisonResult {
  personaId: string;
  question: string;
  against: Exclude<ContextArm, 'principles'>;
  outcome: PairOutcome;
  /** The two judgements, P as A then P as B. */
  said: [JudgeWinner, JudgeWinner];
  why: [string, string];
}

export interface Tally { wins: number; losses: number; ties: number; n: number }

export interface ContextSummary {
  raw: Tally;
  none: Tally;
  gate: { rawNeeded: number; noneNeeded: number; rawPassed: boolean; nonePassed: boolean; verdict: 'pass' | 'fail' | 'no data' };
}

function tally(results: readonly ComparisonResult[], against: ComparisonResult['against']): Tally {
  const mine = results.filter(result => result.against === against);
  return {
    wins: mine.filter(result => result.outcome === 'win').length,
    losses: mine.filter(result => result.outcome === 'loss').length,
    ties: mine.filter(result => result.outcome === 'tie').length,
    n: mine.length,
  };
}

/** `expected`: comparisons planned per arm, so a persona with no principle
 * (its comparisons never run) still counts against the gate. */
export function summarizeContext(results: readonly ComparisonResult[], expected?: number): ContextSummary {
  const raw = tally(results, 'raw');
  const none = tally(results, 'none');
  const rawN = Math.max(raw.n, expected ?? 0);
  const noneN = Math.max(none.n, expected ?? 0);
  const rawNeeded = Math.ceil(RAW_WIN_SHARE * rawN - 1e-9);
  const noneNeeded = Math.ceil(NONE_WIN_SHARE * noneN - 1e-9);
  const rawPassed = rawN > 0 && raw.wins >= rawNeeded;
  const nonePassed = noneN > 0 && none.wins >= noneNeeded;
  return {
    raw: { ...raw, n: rawN }, none: { ...none, n: noneN },
    gate: { rawNeeded, noneNeeded, rawPassed, nonePassed, verdict: rawN === 0 ? 'no data' : rawPassed && nonePassed ? 'pass' : 'fail' },
  };
}

export interface ContextPersonaRun {
  personaId: string;
  name: string;
  principles: number;
  principlesMarkdown: string;
  rawContext: string;
  answers: Array<{ question: string; arm: ContextArm; text: string }>;
  notes: string[];
  /** Each signal the pipeline left, with its evidence count: why signals do or do not gather. */
  signals?: Array<{ statement: string; status: string; evidence: number }>;
  /** Talk's own context per question (`--form=talk` reads it); runs before it have none. */
  talk?: TalkSources[];
}

export function renderContextReport(meta: Record<string, unknown>, runs: readonly ContextPersonaRun[],
  results: readonly ComparisonResult[], summary: ContextSummary): string {
  const lines = ['# Is a principle the best context?', ''];
  for (const [key, value] of Object.entries(meta)) lines.push(`- ${key}: ${String(value)}`);
  const row = (label: string, t: Tally, needed: number, passed: boolean) =>
    `| ${label} | ${t.wins} | ${t.losses} | ${t.ties} | ${t.n} | ${needed} | ${passed ? 'pass' : 'fail'} |`;
  lines.push('', '## The gate', '', '| P against | Wins | Losses | Ties | Comparisons | Wins needed | |', '|---|---|---|---|---|---|---|',
    row('raw saves, same length', summary.raw, summary.gate.rawNeeded, summary.gate.rawPassed),
    row('no context', summary.none, summary.gate.noneNeeded, summary.gate.nonePassed),
    '', `Verdict: **${summary.gate.verdict}**.`);
  for (const run of runs) {
    lines.push('', `## ${run.name} (${run.personaId}): ${run.principles} principle${run.principles === 1 ? '' : 's'}`);
    for (const note of run.notes) lines.push(`- ${note}`);
    lines.push('', '<details><summary>P: principles.md</summary>', '', '```', run.principlesMarkdown.trim(), '```', '</details>');
    for (const question of [...new Set(run.answers.map(answer => answer.question))]) {
      lines.push('', `### ${question}`);
      const talk = run.talk?.find(entry => entry.question === question);
      if (talk) lines.push('', `<details><summary>What Talk read: ${talk.principles.length} principle(s), ${talk.reading.length} on their mind, ${talk.saves.length} save(s)</summary>`, '', '```', talkContext(talk, 3000), '```', '</details>');
      for (const answer of run.answers.filter(item => item.question === question)) lines.push('', `**${answer.arm}**: ${answer.text}`);
      for (const result of results.filter(item => item.personaId === run.personaId && item.question === question)) {
        lines.push('', `P against ${result.against}: **${result.outcome}** (P as A: ${result.said[0]}; P as B: ${result.said[1]}). ${result.why.filter(Boolean).join(' / ')}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
