import type { SupportedLocale } from './locales.js';
import type { ModelProvider, TopOfMindReviewInput } from './model-provider.js';
import { renderSaveMaterial, type SaveMaterial } from './save-material.js';

/** The sources behind an entry, not the number of signal IDs it names. */
export interface TopOfMindQualityContext {
  locale: SupportedLocale;
  signalOrigins: ReadonlyMap<string, readonly string[]>;
  sourceTexts: ReadonlyMap<string, readonly string[]>;
  /** The saves themselves, so the reviewer reads the same rendering the
   * writer read (`renderSaveMaterial`). Absent: the joined source texts. */
  materials?: ReadonlyMap<string, SaveMaterial>;
}

/** How much of one original the publication reviewer reads. */
export const REVIEW_SOURCE_CHARS = 1600;

export interface ReadingQualityRejection {
  reason: 'language' | 'korean_style' | 'single_source' | 'copied_source' | 'dash' | 'stock_phrase';
  fields: Array<'body' | 'belief' | 'prompt'>;
  distinctOrigins: number;
}

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Cheap script prefilter. The separate publication review checks the actual
 * language, including Latin-script languages and mostly-English Korean text. */
export function readingMatchesLocale(text: string, locale: SupportedLocale): boolean {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const hangul = text.match(/\p{Script=Hangul}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return locale === 'ko-KR'
    ? hangul > 0 && hangul >= letters * 0.2
    : latin > 0 && latin >= letters * 0.8;
}

/** At most one quoted span per entry, of at most this many words. */
export const READING_QUOTE_MAX_WORDS = 8;
/** An entry is a copy when one source sentence makes up more than this share of it. */
export const READING_COPY_MAX_SHARE = 0.6;

const QUOTED_SPAN = /"([^"]+)"|“([^”]+)”|‘([^’]+)’|「([^」]+)」|『([^』]+)』/gu;
/** The quoted spans in an entry, as the person's words it claims to carry. */
export function quotedSpans(text: string): string[] {
  return [...text.matchAll(QUOTED_SPAN)].map(match => (match.slice(1).find(Boolean) ?? '').trim()).filter(Boolean);
}
const wordCount = (text: string) => text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

/** Longest common substring length, prefiltered: a common run of `need`
 * characters must contain one of the candidate's blocks of half that length. */
function sharesRun(candidate: string, passage: string, need: number): boolean {
  if (need <= 0) return true;
  if (passage.length < need) return false;
  const block = Math.max(1, Math.floor(need / 2));
  let hinted = false;
  for (let start = 0; start + block <= candidate.length && !hinted; start += block) {
    hinted = passage.includes(candidate.slice(start, start + block));
  }
  if (!hinted) return false;
  let previous = new Array<number>(passage.length + 1).fill(0);
  for (let i = 1; i <= candidate.length; i++) {
    const row = new Array<number>(passage.length + 1).fill(0);
    for (let j = 1; j <= passage.length; j++) {
      if (candidate[i - 1] === passage[j - 1]) {
        row[j] = previous[j - 1]! + 1;
        if (row[j]! >= need) return true;
      }
    }
    previous = row;
  }
  return false;
}

/**
 * A reading may carry the person's own words once (one quoted span of at
 * most READING_QUOTE_MAX_WORDS words): their exact phrase is often the
 * evidence. What it may not be is mostly one of their sentences: an entry is
 * a copy when a single source sentence (or the whole of a short source)
 * accounts for more than READING_COPY_MAX_SHARE of its normalised length,
 * however it is punctuated, cased or wrapped in new filler. A second quote,
 * or a longer one, is a copy too: that is stitching, not reading.
 *
 * The rule this replaced rejected any 24-letter overlap (about five words),
 * so the person could never be quoted at all. (insight goal, 2026-11-28)
 */
export function copiesSource(text: string, sources: readonly string[]): boolean {
  const candidate = normalize(text);
  if (!candidate) return true;
  const quotes = quotedSpans(text);
  if (quotes.length > 1 || quotes.some(quote => wordCount(quote) > READING_QUOTE_MAX_WORDS)) return true;
  const need = Math.floor(candidate.length * READING_COPY_MAX_SHARE) + 1;
  return sources.some(source => {
    const original = normalize(source);
    if (!original) return false;
    if (original.includes(candidate)) return true;
    return [source, ...source.split(/[.!?。！？\n]+/u)].some(sentence => sharesRun(candidate, normalize(sentence), need));
  });
}

/**
 * THE FORMULA'S TELLS (live eval, 2026-11-28). Readings across eight people
 * kept reaching for the same scaffolding ("These saves suggest", "is taking
 * shape", "is moving from X to Y"). A phrase that fits every reading says
 * nothing about this one, so it sends the entry back for a rewrite.
 */
const STOCK_PHRASES: readonly RegExp[] = [
  /\bthese (saves|inspirations|pulses|signals) (suggest|show|reveal|point)/iu,
  /\bthe possibility taking shape\b/iu,
  /\btaking shape\b/iu,
  /\b(is|are|you're|you are) moving from\b[^.!?]*\bto\b/iu,
  /\bsomething is shifting\b/iu,
  /\ba (quiet|deeper) (thread|pattern) (runs|emerges)\b/iu,
];
export function usesStockPhrase(text: string): boolean {
  return STOCK_PHRASES.some(phrase => phrase.test(text));
}

/**
 * The founder's Korean copy rule: no formal 니다 endings (됩니다, 옮겨갑니다,
 * 있습니다), and none of the product-internal or stiff words people do not
 * say about themselves. Korean readings only; English is untouched.
 */
export const KOREAN_BANNED_WORDS = ['영감', '시그널', '신호', '노트', '간직', '리뷰', '당신', '메모리'] as const;
export function breaksKoreanStyle(text: string): boolean {
  return /니다(?=[\s.!?。,"”’)\]]|$)/u.test(text) || KOREAN_BANNED_WORDS.some(word => text.includes(word));
}

/** Dashes as punctuation: an em or en dash anywhere, or a hyphen standing
 * alone between spaces. Hyphenated words are fine. */
export function usesDash(text: string): boolean {
  return /[—–]|\s-\s|\s--\s?/u.test(text);
}

export function readingSourceFingerprint(texts:readonly string[]):string|null {
  const parts = [...new Set(texts.map(normalize).filter(Boolean))].sort();
  return parts.length ? JSON.stringify(parts) : null;
}

export function distinctReadingOrigins(ids: readonly string[], context: TopOfMindQualityContext): number {
  const originals = new Set<string>();
  for (const id of new Set(ids.flatMap(id => context.signalOrigins.get(id) ?? []))) {
    const fingerprint = readingSourceFingerprint(context.sourceTexts.get(id) ?? []);
    // Re-saving identical material does not supply a different inspiration.
    if (fingerprint) originals.add(fingerprint);
  }
  return originals.size;
}

/** Applied to generated and carried machine text. Human-kept words bypass
 * this check at the caller and always remain byte-identical. */
export function readingQualityIssue(entry: {
  body: string; belief?: string | null; prompt?: string | null; citedSignalIds: string[];
}, context: TopOfMindQualityContext, onRejected?: (detail: ReadingQualityRejection) => void): ReadingQualityRejection['reason'] | null {
  const fields = (['body', 'belief', 'prompt'] as const).filter(field => Boolean(entry[field]?.trim()));
  const reject = (reason: ReadingQualityRejection['reason'], failedFields: ReadingQualityRejection['fields']) => {
    onRejected?.({ reason, fields: failedFields, distinctOrigins: distinctReadingOrigins(entry.citedSignalIds, context) });
    return reason;
  };
  const wrongLanguage = fields.filter(field => !readingMatchesLocale(entry[field]!, context.locale));
  if (wrongLanguage.length) return reject('language', wrongLanguage);
  const stiffKorean = context.locale === 'ko-KR' ? fields.filter(field => breaksKoreanStyle(entry[field]!)) : [];
  if (stiffKorean.length) return reject('korean_style', stiffKorean);
  if (distinctReadingOrigins(entry.citedSignalIds, context) < 2) return reject('single_source', []);
  const sources = [...context.sourceTexts.values()].flat();
  const copied = fields.filter(field => copiesSource(entry[field]!, sources));
  if (copied.length) return reject('copied_source', copied);
  const dashed = fields.filter(field => usesDash(entry[field]!));
  if (dashed.length) return reject('dash', dashed);
  const stock = fields.filter(field => usesStockPhrase(entry[field]!));
  if (stock.length) return reject('stock_phrase', stock);
  return null;
}

/**
 * What a rejection code means, said to the writer on its one retry. Plain
 * instructions, never the rejected words or any source text: the writer
 * already has both, and these lines are built only from controlled codes.
 */
export function readingFeedback(code: string, locale: SupportedLocale): string {
  const language = locale === 'ko-KR' ? 'Korean' : 'English';
  switch (code) {
    case 'no_owned_citations': case 'invalid_citations': case 'foreign_source':
      return 'Cite only signal ids from the supplied list, and only signals whose saves really carry the entry.';
    case 'unresolved_conflict': return 'A contested signal may appear only in a tension that cites both of its sides.';
    case 'human_choice': return 'Do not repeat wording the person dismissed or already kept.';
    case 'language': return `Write every body, belief and prompt in natural ${language}.`;
    case 'single_source': return 'Connect at least two different saves in each entry; signals from one save count as one.';
    case 'copied_source': return 'Do not copy a sentence from a save. Use your own words, with at most one quote of eight words or fewer.';
    case 'dash': return 'Use no dashes as punctuation; use a period or a comma.';
    case 'korean_style': return `End no Korean sentence in 니다 (write 돼요, 옮겨가요, 있어요), and never use these words: ${KOREAN_BANNED_WORDS.join(', ')}.`;
    case 'stock_phrase': return 'Drop the stock phrases ("These saves suggest", "taking shape", "is moving from X to Y"). Say the particular thing plainly, and open differently.';
    case 'grounding': return 'Remove every event, person, action, habit or quote the saves do not show. Interpretation may stay.';
    case 'synthesis': return 'Name what two or more saves share instead of restating one of them.';
    case 'generic': return 'It would be true of almost anyone. Name the particular thing, act, place or phrase these saves share.';
    case 'empty': return 'Return at least the lead entry: the sharpest specific shape across these saves.';
    default: return 'Rewrite the lead so it passes every rule in the instruction.';
  }
}

type ReviewEntry =TopOfMindReviewInput['entries'][number] & { citedSignalIds: string[] };

/** One bounded review for new and carried machine entries together. Original
 * IDs come from current evidence, never from a model-provided citation. */
export async function reviewReadingEntries(
  entries: Array<Omit<ReviewEntry, 'inspirationIds'>>,
  context: TopOfMindQualityContext,
  provider: Pick<ModelProvider, 'reviewTopOfMind'>,
  onRejected?: (index: number, reasons: string[], problem?: string | null) => void,
  comparison?: { proposedCount: number; onCompared: (meaningfullyChanged: boolean) => void },
): Promise<Set<number>> {
  if (comparison && (!Number.isInteger(comparison.proposedCount) || comparison.proposedCount < 1 ||
    comparison.proposedCount > 7 || entries.length - comparison.proposedCount < 1 ||
    entries.length - comparison.proposedCount > 7 || entries.some(entry => !entry.type))) {
    throw new Error('Invalid top of mind comparison input');
  }
  if (!entries.length) return new Set();
  if (entries.length > 14) throw new Error('Top of mind review exceeds entry limit');
  const originals = new Map<string, TopOfMindReviewInput['inspirations'][number]>();
  const input: TopOfMindReviewInput = {
    preferredLocale: context.locale,
    ...(comparison ? { comparison: { proposedCount: comparison.proposedCount } } : {}),
    entries: entries.map(entry => {
      const seen = new Set<string>();
      const inspirationIds: string[] = [];
      const groups = [...new Set(entry.citedSignalIds)].map(id => context.signalOrigins.get(id) ?? []);
      // Give each cited signal a turn before spending the bounded review
      // window on additional witnesses of one signal. Fingerprints still
      // prevent repeated saves from crowding out distinct original material.
      for (let offset = 0; inspirationIds.length < 4 && groups.some(group => offset < group.length); offset++) {
        for (const group of groups) {
          const id = group[offset];
          if (!id) continue;
          const fingerprint = readingSourceFingerprint(context.sourceTexts.get(id) ?? []);
          if (!fingerprint || seen.has(fingerprint)) continue;
          seen.add(fingerprint); inspirationIds.push(id);
          if (inspirationIds.length === 4) break;
        }
      }
      for (const id of inspirationIds) {
        const material = context.materials?.get(id);
        if (material) {
          const full = renderSaveMaterial(material, Number.MAX_SAFE_INTEGER);
          const text = renderSaveMaterial(material, REVIEW_SOURCE_CHARS);
          originals.set(id, { id, text, truncated: full.length > text.length });
          continue;
        }
        const text = context.sourceTexts.get(id)!.join('\n\n');
        originals.set(id, { id, text: text.slice(0, REVIEW_SOURCE_CHARS), truncated: text.length > REVIEW_SOURCE_CHARS });
      }
      return { type: entry.type, body: entry.body, belief: entry.belief, prompt: entry.prompt, inspirationIds };
    }),
    inspirations: [],
  };
  input.inspirations = [...originals.values()];
  const result = await provider.reviewTopOfMind(input);
  const approved = new Set<number>();
  const seen = new Set<number>();
  const coverage = new Map<number, number[]>();
  const leadingCoverage = new Map<number, boolean>();
  const leadingTargets = new Map<number, number>();
  for (const verdict of result.entries) {
    const entry = input.entries[verdict.index];
    if (!Number.isInteger(verdict.index) || !entry || seen.has(verdict.index)) {
      throw new Error('Invalid top of mind review verdict');
    }
    seen.add(verdict.index);
    if (comparison) {
      const matches = verdict.coveredByIndices;
      if (typeof verdict.coveredByLeadingEntry !== 'boolean' || !Array.isArray(matches) || new Set(matches).size !== matches.length ||
        matches.some(index => !Number.isInteger(index) || index < 0 || index >= entries.length ||
          (index < comparison.proposedCount) === (verdict.index < comparison.proposedCount))) {
        throw new Error('Missing or invalid top of mind comparison verdict');
      }
      coverage.set(verdict.index, matches);
      leadingCoverage.set(verdict.index, verdict.coveredByLeadingEntry);
      if (verdict.coveredByLeadingEntry) {
        const target = verdict.leadingEntryIndex;
        if (!Number.isInteger(target) || target! < 0 || target! >= entries.length ||
          (target! < comparison.proposedCount) === (verdict.index < comparison.proposedCount)) {
          throw new Error('Invalid leading comparison target');
        }
        leadingTargets.set(verdict.index, target!);
      }
    }
    // A positive verdict needs actual, distinct cited originals. Invented or
    // unrelated source IDs cannot turn an unsupported conclusion into a pass.
    const ids = verdict.supportingInspirationIds;
    const supporting = new Map([['review', ids]]);
    const reasons = [
      ...(!verdict.languageMatches ? ['language'] : []),
      ...(!verdict.grounded ? ['grounding'] : []),
      ...(!verdict.synthesized ? ['synthesis'] : []),
      /* SPECIFIC OR SILENT (insight goal, phase 2): a line true of anyone
         is a horoscope, and publishing it costs the reading its trust. */
      ...(verdict.specific === false ? ['generic'] : []),
      ...(!ids.every(id => entry.inspirationIds.includes(id)) ? ['foreign_source'] : []),
      ...(distinctReadingOrigins(['review'], { ...context, signalOrigins: supporting }) < 2 ? ['single_source'] : []),
    ];
    if (!reasons.length) approved.add(verdict.index);
    else if (verdict.problem) onRejected?.(verdict.index, reasons, verdict.problem);
    else onRejected?.(verdict.index, reasons);
  }
  if (seen.size !== entries.length) throw new Error('Incomplete top of mind review');
  if (comparison) {
    const proposed = entries.map((_, index) => index).filter(index => index < comparison.proposedCount && approved.has(index));
    const current = entries.map((_, index) => index).filter(index => index >= comparison.proposedCount && approved.has(index));
    if (!proposed.length && !current.length) throw new Error('No approved reading entries for comparison');
    const sameWords = (left: number, right: number) => entries[left]!.body === entries[right]!.body &&
      (entries[left]!.belief ?? null) === (entries[right]!.belief ?? null) &&
      (entries[left]!.prompt ?? null) === (entries[right]!.prompt ?? null);
    const proofs = new Map([...proposed, ...current].map(index => {
      // Exact wording establishes equivalence. Citation order and a display
      // label alone cannot manufacture a new meaning.
      const opposite = index < comparison.proposedCount ? current : proposed;
      const exact = opposite.find(other => sameWords(index, other));
      const proof = coverage.get(index)!;
      if (proof.some(other => !approved.has(other))) throw new Error('Invalid comparison uses rejected content');
      // This is an independent single-entry proof, not a trimmed multi-row
      // proof. Redundant rows in whole-reading coverage cannot change focus.
      const target = leadingTargets.get(index);
      if (leadingCoverage.get(index) && !approved.has(target!)) throw new Error('Invalid comparison uses rejected leading content');
      const leading = leadingCoverage.get(index) ? [target!] : proof;
      return [index, exact === undefined ? leading : [exact]] as const;
    }));
    const sameContent = [...proofs.values()].every(proof => proof.length > 0);
    // Whole-reading coverage may choose an exact duplicate anywhere. Focus
    // compares the actual leading pair, independently of that witness choice.
    const firstProposed = proposed[0], firstCurrent = current[0];
    const sameFocus = firstProposed !== undefined && firstCurrent !== undefined &&
      (sameWords(firstProposed, firstCurrent) ||
        leadingCoverage.get(firstProposed) === true && leadingTargets.get(firstProposed) === firstCurrent &&
        leadingCoverage.get(firstCurrent) === true && leadingTargets.get(firstCurrent) === firstProposed);
    comparison.onCompared(!(sameContent && sameFocus));
  }
  return approved;
}
