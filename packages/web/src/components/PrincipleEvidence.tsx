import type { ApiPrinciple } from "../lib/api/principles";
import type { SupportedLocale } from "../lib/i18n";
import { GroundSaves, type GroundSaveCard } from "./GroundSaves";
import {ReviewEvidence} from './ReviewEvidence';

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
 * shared save card (`GroundSaves`, the one the creature's bubble draws under
 * a line), each a press away from the save itself. Three things never show:
 *
 *   the pattern's sentence   a machine note;
 *   the statement again      a save whose words are the statement adds
 *                            nothing the eye does not already hold (Law 4);
 *   an empty card            a save with no words of its own (a picture, a
 *                            link) is drawn as its picture or its title when
 *                            the caller can say which (`cardFor`), and is
 *                            left out when it cannot.
 *
 * No heading, no "based on", no date: a save under a sentence says what it
 * is, and its day is on the save. REPLACED: the pattern excerpt over each
 * quote, the ruled quote, and its "An inspiration you saved · date" footer.
 */
export function principleSaves(row: Pick<ApiPrinciple, "statement" | "citedSignals">,
  cardFor?: (inspirationId: string) => Pick<GroundSaveCard, "words" | "photoId"> | null): GroundSaveCard[] {
  const said = bare(row.statement);
  const seen = new Set<string>();
  const cards: GroundSaveCard[] = [];
  for (const signal of row.citedSignals) for (const example of signal.examples ?? []) {
    const id = example.inspirationId ?? `words:${example.text}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const own = principleEvidenceExcerpt(example.text, 180);
    const known = example.inspirationId ? cardFor?.(example.inspirationId) ?? null : null;
    const words = own || known?.words || "";
    const photoId = known?.photoId ?? null;
    if (!words && !photoId) continue;
    if (words && bare(words) === said) continue;
    cards.push({ id, words, photoId, savedAt: example.createdAt });
  }
  return cards;
}

export function PrincipleEvidence({ row, locale, onOpenSave, cardFor }: {
  row: Pick<ApiPrinciple, "statement" | "citedSignals">; locale: SupportedLocale;
  /** A press on a save opens that save. */
  onOpenSave?: (inspirationId: string) => void;
  /** What a save with no words of its own is drawn as: its picture, or a link's title. */
  cardFor?: (inspirationId: string) => Pick<GroundSaveCard, "words" | "photoId"> | null;
}) {
  const saves = principleSaves(row, cardFor);
  const shownAnswers = new Set<string>();
  const reviews = row.citedSignals.flatMap(signal => signal.reviewExamples ?? [])
    .filter(answer => { if (shownAnswers.has(answer.answerId)) return false; shownAnswers.add(answer.answerId); return true; });
  if (!saves.length && !reviews.length) return null;
  /* Only a save that names itself can be opened; words alone (an older
     server) are still shown, and are not a door. */
  const doors = saves.every(save => !save.id.startsWith("words:"));
  return <div className="jar-principle-evidence">
    <GroundSaves saves={saves} locale={locale} onOpen={doors ? onOpenSave : undefined} />
    {/* What the person wrote in an answer, not a save: it keeps its own quote
        and label, so it never passes for one (`ReviewEvidence`). */}
    <ReviewEvidence rows={reviews} locale={locale}/>
  </div>;
}
