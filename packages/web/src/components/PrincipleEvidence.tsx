import type { ApiPrinciple } from "../lib/api/principles";
import { linkCalls } from "../lib/inspiration-preview";
import { readingWords, sameStem } from "../lib/same-thought";
import type { GroundSaveCard } from "./GroundSaves";

/** A display excerpt, never a rewrite of the saved statement or its evidence. */
export function principleEvidenceExcerpt(value: string, limit = 150): string {
  const clean = value
    .split(new RegExp("\\s*\\((?:this is a pattern|this pattern|i also see)\\b", "i"))[0]!
    .split(/\s*(?:[—–]\s*)?(?:grounded in|earlier witness|evidence ids?|source ids?)\s*:/i)[0]!
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{8,12}\b/gi, "")
    .replace(/\b[0-9a-f]{32,64}\b/gi, "")
    .replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const sentence = clean.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim();
  if (sentence && sentence.length <= limit) return sentence;
  const slice = clean.slice(0, limit);
  const boundary = slice.lastIndexOf(" ");
  return `${slice.slice(0, boundary > limit / 2 ? boundary : limit).trim()}…`;
}

/** Letters and digits only, so a save that IS the statement is caught whatever its punctuation. */
const bare = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * ═══ WHAT A PRINCIPLE STANDS ON, AS SAVES (founder, 2026-12-27) ═══════════
 *
 * "이것도 진짜 못생겼고" (the opened principle); "이것도 진짜 못생김.." (the
 * first one). Under the Korean statement stood an English sentence in small
 * grey, then a quote behind a rule with a caption in a third size. The grey
 * sentence was the PATTERN's own statement (`citedSignals[].statement`): the
 * system's working note, in whatever language it was written in, never the
 * person's words. And on the arrival screen the statement itself was printed
 * a second time under "From your inspirations".
 *
 * So what a principle stands on is the person's SAVES and nothing else: the
 * page every line of WAKA's opens (`LinePage`), each a press away from the
 * save itself. Three things never show:
 *
 *   the pattern's sentence   a machine note;
 *   the statement again      a save whose words are the statement adds
 *                            nothing the eye does not already hold (Law 4);
 *   an empty card            a save with no words of its own (a picture, a
 *                            link) is drawn as its picture or its title when
 *                            the caller can say which (`cardFor`), and is
 *                            left out when it cannot.
 *
 * No "based on": the page's own small title says whose they are, and each
 * says its day. REPLACED: the pattern excerpt over each
 * quote, the ruled quote, and its "An inspiration you saved · date" footer.
 */
export function principleSaves(row: Pick<ApiPrinciple, "statement" | "citedSignals">,
  cardFor?: (inspirationId: string) => (Pick<GroundSaveCard, "words" | "photoId" | "kind"> & { attachments?: Parameters<typeof linkCalls>[1] }) | null): GroundSaveCard[] {
  const said = bare(row.statement);
  const seen = new Set<string>();
  const cards: GroundSaveCard[] = [];
  for (const signal of row.citedSignals) for (const example of signal.examples ?? []) {
    const id = example.inspirationId ?? `words:${example.text}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const known = example.inspirationId ? cardFor?.(example.inspirationId) ?? null : null;
    /* An address is nobody's words: its title, else its site. */
    const own = principleEvidenceExcerpt(linkCalls(example.text, known?.attachments), 180);
    const words = own || known?.words || "";
    const photoId = known?.photoId ?? null;
    if (!words && !photoId) continue;
    if (words && bare(words) === said) continue;
    cards.push({ id, words, photoId, savedAt: example.createdAt, ...(own && photoId ? { theirs: true as const } : {}), ...(!own && known?.kind ? { kind: known.kind } : {}) });
  }
  return cards;
}

/**
 * A DAY OF THEIR OWN THAT WENT ANOTHER WAY (first-week audit, 2026-12-28).
 * WAKA never argues against a principle: "it reveals, it never prescribes".
 * What it may do is show one of their own inspirations that is an exception to
 * it. That is known only where the sentence was written with one
 * (`unlessWhen`), which the writer may name only when a cited inspiration
 * shows it, and which code and a second reader both checked. This finds the
 * one that says it, by the exception's own words. Not said when no single one
 * does, when the words were theirs to begin with, or once it is rewritten.
 */
export function strainingSave(row: Pick<ApiPrinciple, "unlessWhen" | "chosenOverByOwner" | "supportChanged">, saves: readonly GroundSaveCard[]): GroundSaveCard | null {
  const words = [...new Set(readingWords(row.unlessWhen ?? ""))];
  if (!words.length || row.chosenOverByOwner || row.supportChanged) return null;
  const says = saves.filter(save => {
    const own = readingWords(save.words), shared = words.filter(word => own.some(other => sameStem(word, other))).length;
    return shared === words.length || shared >= 2 && shared / words.length >= 0.6;
  });
  return says.length === 1 && !says[0]!.id.startsWith("words:") ? says[0]! : null;
}

/** What the person wrote in an answer, not an inspiration: it keeps its own
    quote and label, so it never passes for one. Each once (`ReviewEvidence`). */
export const principleAnswers = (row: Pick<ApiPrinciple, "citedSignals">) => row.citedSignals.flatMap(signal => signal.reviewExamples ?? []);
