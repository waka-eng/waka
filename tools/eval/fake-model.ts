/**
 * THE FAKE CLIENT: a deterministic stand-in for the model, so the reading
 * eval runs in CI with no key and no network (goal: docs/goals/wow-insights.md).
 *
 * It is not a model and does not pretend to be one. Each call answers from
 * the words it was handed with fixed string rules: extraction names a save's
 * longest concrete word, synthesis joins two signals from different saves,
 * the hunch names the two newest saves' words, the reviewer approves, and the
 * candidate judge always asks for one fix so the reading harness runs all of
 * its steps (three candidates, critique, revision, choice). The
 * point is that the CURRENT production code around those calls (derivation,
 * matching, promotion, selection, publication checks, the hunch writer) runs
 * for real on a disposable database, and that the same input gives the same
 * report every time. The readings it writes are deliberately plain; a fake
 * report scoring well would be a bug in the judge.
 *
 * The embedding stand-in hashes stems into 768 dimensions, so saves that
 * share words land near each other and matching has something to do.
 */
import { createHash } from 'node:crypto';

import type { DistillPrinciplesInput, ModelProvider, SignalCandidateExtractionInput, TopOfMindJudgeInput, TopOfMindSynthesisInput } from '../../packages/api/src/lib/model-provider.js';
import { readingWords } from '../../packages/api/src/lib/top-of-mind-quality.js';

export const FAKE_EMBEDDING_MODEL = 'reading-eval-hash-v1';
const DIMENSIONS = 768;

function stem(word: string): string {
  return /\p{Script=Hangul}/u.test(word) ? [...word].slice(0, 2).join('') : word.slice(0, 5);
}

export function hashEmbedding(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  const tokens = readingWords(text).map(stem);
  for (const token of tokens.length ? tokens : [text.normalize('NFKC').trim() || 'empty']) {
    const digest = createHash('sha256').update(token).digest();
    vector[digest.readUInt16BE(0) % DIMENSIONS]! += digest[2]! & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map(value => value / norm);
}

export function createFakeEmbeddingClient() {
  return { model: FAKE_EMBEDDING_MODEL, dimensions: DIMENSIONS, embed: async (input: string) => hashEmbedding(input) };
}

/** The most concrete word: longest, then first in the text. Hangul words
 * lose a trailing particle so the word reads as a noun. */
export function concreteWord(text: string): string | null {
  const words = readingWords(text);
  if (!words.length) return null;
  const best = [...words].sort((a, b) => [...b].length - [...a].length || words.indexOf(a) - words.indexOf(b))[0]!;
  return /\p{Script=Hangul}/u.test(best) ? best.replace(/(?:에서|으로|에게|까지|부터|처럼|이랑|하고|은|는|이|가|을|를|에|의|도|로|와|과|랑|만)$/u, '') || best : best;
}

const korean = (locale: string) => locale === 'ko-KR';

/** A rendered save's own parts: without the rendering's date line and its
 * labels ("their words:"), which are not the person's words. A five-letter
 * label used to outrank a five-syllable Korean word as "the longest", so a
 * Korean save was anchored on the label and its line refused. */
const ownParts = (material: string) => /\n/u.test(material)
  ? material.split('\n').slice(1).map(line => line.replace(/^[^:]{1,24}:\s*/u, '')).join(' ') : material;

function statementFor(word: string, locale: string): string {
  return /\p{Script=Hangul}/u.test(word) || korean(locale) ? `${word} 쪽으로 자꾸 마음이 간다.` : `Keeps returning to ${word}.`;
}

const STATEMENT_WORD = [/^Keeps returning to (.+)\.$/u, /^(.+) 쪽으로 자꾸 마음이 간다\.$/u];

function wordOf(statement: string): string {
  for (const shape of STATEMENT_WORD) { const match = shape.exec(statement); if (match) return match[1]!; }
  return concreteWord(statement) ?? statement;
}

/** Says again an existing statement whose word this save also uses, so
 * matching, evidence and promotion have something real to do; then names
 * this save's own most concrete word. */
function extract(input: SignalCandidateExtractionInput) {
  const material = [input.inspiration.text, ...input.attachments.map(row => row.text)].join('\n')
    .replace(/^(?:Words|Image):\s*/gmu, '');
  const words = readingWords(material).map(stem);
  const again = input.existingStatements
    .filter(row => { const word = wordOf(row.statement); return words.includes(stem(word.toLowerCase())); })
    .slice(0, 2).map(row => ({ statement: row.statement }));
  const word = concreteWord(material);
  const sentence = word ? input.inspiration.text.split(/(?<=[.!?。！？])\s+|\n+/u).find(part => part.includes(word)) : undefined;
  const fresh = word && !again.some(row => wordOf(row.statement) === word)
    ? [{ statement: statementFor(word, input.preferredLocale), ...(sentence ? { quote: sentence.trim() } : {}) }] : [];
  return { statements: [...again, ...fresh], category: null };
}

/* One template per harness angle, so the three candidates differ; a revision
   says the draft's pair again in the revised template. None uses a stock
   phrase, a dash, a 니다 ending or a banned Korean word: the fake has to
   pass the same gates a real reading does. */
const TEMPLATES = {
  en: {
    cross_context: (a: string, b: string) => `${a} and ${b} turn up in the same stretch of your saves. Both are places you keep going back to.`,
    tension: (a: string, b: string) => `${a} pulls one way and ${b} pulls the other, and you keep both.`,
    change: (a: string, b: string) => `First it was ${a}, and lately it is ${b}.`,
    revision: (a: string, b: string) => `${a} and ${b} belong to one thread in your saves.`,
  },
  ko: {
    cross_context: (a: string, b: string) => `${a}와 ${b}가 같은 시기에 함께 나와요. 둘 다 자꾸 다시 찾는 곳이에요.`,
    tension: (a: string, b: string) => `${a} 쪽과 ${b} 쪽이 서로 당기는데, 둘 다 놓지 않아요.`,
    change: (a: string, b: string) => `처음엔 ${a}였고, 요즘은 ${b}예요.`,
    revision: (a: string, b: string) => `${a}와 ${b}는 저장한 것들 속에서 한 줄로 이어져요.`,
  },
} as const;

function synthesize(input: TopOfMindSynthesisInput) {
  const [first, ...rest] = input.signals;
  if (!first) return { entries: [] };
  const firstOrigins = new Set(first.inspirationIds ?? []);
  const others = rest.filter(signal => (signal.inspirationIds ?? []).some(id => !firstOrigins.has(id)));
  // Each angle pairs the lead with a different partner when there is one.
  const offset = input.angle === 'tension' ? 1 : input.angle === 'change' ? 2 : 0;
  const second = others[offset % Math.max(1, others.length)];
  if (!second) return { entries: [], noChange: true };
  const draftIds = input.revision?.draft[0]?.citedSignalIds;
  const pair = draftIds?.length === 2 ? draftIds.map(id => input.signals.find(signal => signal.id === id)).filter(Boolean) as typeof input.signals : [first, second];
  const [left, right] = pair.length === 2 ? pair : [first, second];
  /* A lead written from a chosen pair (`lib/lead-collision.ts`) names each
     save's own most concrete word, a different one for each, as the code
     check asks; the citations are set by the refresh. */
  const own = (material: string) => material.split('\n').slice(1).map(line => line.replace(/^[^:]{1,24}:\s*/u, '')).join(' ');
  const chosen = input.collision?.saves.map(save => own(save.material)) ?? [];
  const firstWord = chosen[0] ? concreteWord(chosen[0]) : null;
  const secondWord = chosen[1] ? concreteWord(readingWords(chosen[1]).filter(word => !firstWord || stem(word) !== stem(firstWord.toLowerCase())).join(' ')) : null;
  const [a, b] = (firstWord && secondWord ? [firstWord, secondWord] : [wordOf(left!.statement), wordOf(right!.statement)])
    .map(word => word.charAt(0).toUpperCase() + word.slice(1)) as [string, string];
  const templates = korean(input.preferredLocale) ? TEMPLATES.ko : TEMPLATES.en;
  const body = templates[input.revision ? 'revision' : input.angle ?? 'cross_context'](a, b);
  return { entries: [{ type: input.angle === 'tension' ? 'tension' as const : 'pattern' as const, body, citedSignalIds: [left!.id, right!.id] }] };
}

/** Prefers the longest lead (more of the person's words) and always asks for
 * one fix, so the harness's critique, revision and choice all run. */
function judgeCandidates(input: TopOfMindJudgeInput) {
  return { candidates: input.candidates.map((candidate, index) => {
    const level = Math.min(5, 1 + Math.floor(readingWords(candidate.body).length / 3));
    return { index, inventsFacts: false, reasons: index === 0 ? ['Name one object the saves share.'] : [],
      scores: { next: level, stance: 3, new: candidate.saveIds.length >= 2 ? 4 : 2, matters: 3, evidenced: 3, clear: 4 } };
  }) };
}

/** The context eval (docs/goals/principles-as-context.md) needs principles to
 * exist: one guide over the three best-evidenced signals, named by their
 * words. Plain on purpose, like every fake reading. */
function distill(input: DistillPrinciplesInput) {
  const top = [...input.signals].sort((a, b) => b.evidenceCount - a.evidenceCount || a.id.localeCompare(b.id)).slice(0, 3);
  if (top.length < 3) return { candidates: [] };
  const [a = 'this', b = a] = top.map(signal => concreteWord(signal.statement)).filter((word): word is string => Boolean(word));
  const statement = korean(input.preferredLocale) ? `${a}와 ${b}을 먼저 지킨다.` : `Keep ${a} and ${b} first.`;
  return { candidates: [{ statement, type: 'maxim' as const, citedSignalIds: top.map(signal => signal.id), over: null, unless: null }] };
}

const unused = (task: string) => async (): Promise<never> => { throw new Error(`the reading eval does not call ${task}`); };

export function createFakeModelProvider(): ModelProvider {
  return {
    name: 'reading-eval-fake',
    extractSignalCandidates: async input => extract(input),
    assessSignalSupport: async input => ({ assessments: input.claims.map(claim => ({
      signalId: claim.signalId, verdict: 'supported' as const, sourceIds: input.sources.slice(0, 1).map(source => source.id) })) }),
    judgeSignalMatch: async input => wordOf(input.candidateStatement) === wordOf(input.existingStatement)
      ? { relation: 'same', ...(input.alternativeStatement !== undefined ? { target: 1 as const } : {}) }
      : { relation: 'independent' },
    synthesizeTopOfMind: async input => synthesize(input),
    judgeTopOfMindCandidates: async input => judgeCandidates(input),
    reviewTopOfMind: async input => ({ entries: input.entries.map((entry, index) => ({
      index, languageMatches: true, grounded: true, synthesized: true, specific: true, supportingInspirationIds: entry.inspirationIds })) }),
    writeHunch: async input => {
      const [newest, next] = input.saves;
      const words = [newest, next].flatMap(save => save ? [concreteWord(save.material ? ownParts(save.material) : save.text)] : []).filter((word): word is string => Boolean(word));
      const [a = korean(input.preferredLocale) ? '처음 저장한 것' : 'what you saved first', b = a] = words;
      const hunch = korean(input.preferredLocale)
        ? `요즘 저장한 것들이 ${a}와 ${b} 주변을 맴돌아요. 맞아요?`
        : `Your first saves keep circling ${a} and ${b}. Am I close?`;
      return { hunch, inspirationIds: [newest, next].flatMap(save => save ? [save.id] : []) };
    },
    /* The week's reading (cohort eval): reads EVERY week save, as the real
       writer is asked to, and names the two words that come back in the
       most saves. Lexical, like every part of this client. */
    writeWeekReading: async input => {
      const counts = new Map<string, { saves: Set<string>; first: number }>();
      input.saves.forEach((save, index) => {
        /* the save's own parts, not the rendering's date line and labels */
        const own = save.material ? save.material.split('\n').slice(1).map(line => line.replace(/^[^:]{1,24}:\s*/u, '')).join(' ') : save.text;
        for (const raw of readingWords(own)) {
          const word = concreteWord(raw);
          if (!word || [...word].length < 2 || !/\p{L}/u.test(word)) continue;
          const entry = counts.get(word) ?? { saves: new Set<string>(), first: index };
          entry.saves.add(save.id);
          counts.set(word, entry);
        }
      });
      const ranked = [...counts.entries()].filter(([, entry]) => entry.saves.size >= 2)
        .sort(([a, x], [b, y]) => y.saves.size - x.saves.size || [...b].length - [...a].length || x.first - y.first);
      const [first, second] = ranked;
      if (!first) return { hunch: '', inspirationIds: [] };
      const [a, b] = [first[0], second?.[0] ?? first[0]];
      const hunch = korean(input.preferredLocale)
        ? `이번 주 저장은 자꾸 ${a}와 ${b} 쪽으로 돌아와요. 맞아요?`
        : `This week your saves keep coming back to ${a} and ${b}. Am I close?`;
      const cited = input.saves.filter(save => first[1].saves.has(save.id) || second?.[1].saves.has(save.id)).map(save => save.id);
      return { hunch, inspirationIds: cited };
    },
    /* The pod's step (cohort eval): the word kept by the most members of
       the pod, and something to make with it. Lexical, like the rest. */
    writePodStep: async input => {
      const counts = new Map<string, { members: Set<string>; saves: Map<string, string> }>();
      for (const save of input.saves) {
        const own = save.material.split('\n').slice(1).map(line => line.replace(/^[^:]{1,24}:\s*/u, '')).join(' ');
        for (const raw of readingWords(own)) {
          const word = concreteWord(raw);
          if (!word || [...word].length < 2 || !/\p{L}/u.test(word)) continue;
          const entry = counts.get(word) ?? { members: new Set<string>(), saves: new Map<string, string>() };
          entry.members.add(save.member);
          if (!entry.saves.has(save.member)) entry.saves.set(save.member, save.id);
          counts.set(word, entry);
        }
      }
      const [best] = [...counts.entries()].filter(([, entry]) => entry.members.size >= 2)
        .sort(([a, x], [b, y]) => y.members.size - x.members.size || [...b].length - [...a].length);
      if (!best) return { step: '', inspirationIds: [] };
      const step = korean(input.preferredLocale)
        ? `이번 주에 ${best[0]}에 대해 다섯 사람에게 물어보고 한 장짜리 결과를 같이 만들어 보세요.`
        : `This week, ask five people about ${best[0]} and make a one-page result together.`;
      return { step, inspirationIds: [...best[1].saves.values()].slice(0, 4) };
    },
    /* The creature's line (context eval only): anchored on the save's
       longest word, and a stance the production gate then checks. */
    reactToSave: async input => {
      const anchor = concreteWord(ownParts(input.save.material)) ?? input.save.material.trim().split(/\s+/u)[0] ?? '';
      return { line: korean(input.preferredLocale) ? `${anchor}, 남겨둘게요.` : `Keeping ${anchor}.`, anchor, connectsTo: [], links: [], readings: [], why: null, stance: 'did' as const, ask: null };
    },
    /* A drawing is judged by eye, never here: it says none, the commonest honest answer. */
    drawSave: async () => ({ drawing: null }),
    /* Whether something answers an old question is for a reader, never for a rule: it says no, the usual answer. */
    answerAsked: async () => ({ answer: null }),
    writeReport: unused('writeReport'),
    answerConversation: unused('answerConversation'),
    askReflectionQuestion: unused('askReflectionQuestion'),
    askReviewQuestion: unused('askReviewQuestion'),
    deriveReviewAnswer: unused('deriveReviewAnswer'),
    distillPrinciples: async input => distill(input),
    assessPrincipleGrounding: async input => ({ assessments: input.candidates.map(candidate => ({ candidateId: candidate.id, supported: true })) }),
    judgePrincipleRelation: async input => ({ relations: input.existingPrinciples.map(principle => ({ principleId: principle.id, relation: 'independent' as const })) }),
    routeDeclaration: unused('routeDeclaration'),
  };
}
