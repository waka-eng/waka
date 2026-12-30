/**
 * ═══ WHICH WORDS OF A SAVE MAY BE LIT (founder law: light is the only
 * meaning channel; ruling of 2026-12-27) ═══════════════════════════════════
 *
 * When the saves a sentence stands on are opened, the words they share are
 * lit in each. The server decides which words (`packages/api/src/lib/
 * shared-words.ts`) and sends them as spans of the string it served. A lit
 * word is a claim ("this is where they meet"), so a span is lit ONLY when it
 * is really there: `shown.slice(start, end) === text`. A screen that shows a
 * different string (a first line, an edit since) lights nothing for that
 * span, never a near one.
 */
import type { LitSpan } from './api/inspirations';

export type { LitSpan };
export interface LitPart { text: string; lit: boolean }

/** `shown` cut into lit and unlit runs; joined, they are exactly `shown`. */
export function litParts(shown: string, spans?: readonly LitSpan[] | null): LitPart[] {
  const held = (spans ?? [])
    .filter(span => Number.isInteger(span.start) && Number.isInteger(span.end) && span.start >= 0 && span.end > span.start
      && span.end <= shown.length && shown.slice(span.start, span.end) === span.text)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const parts: LitPart[] = [];
  let at = 0;
  for (const span of held) {
    /* Two spans over the same words: the first stands, the other is dropped. */
    if (span.start < at) continue;
    if (span.start > at) parts.push({ text: shown.slice(at, span.start), lit: false });
    parts.push({ text: span.text, lit: true });
    at = span.end;
  }
  if (at < shown.length || !parts.length) parts.push({ text: shown.slice(at), lit: false });
  return parts;
}

/** Whether any of the spans would be lit in `shown`. */
export const anyLit = (shown: string, spans?: readonly LitSpan[] | null) => litParts(shown, spans).some(part => part.lit);

/** The part of `shown` to begin with, where only its first `most` letters have room: a lit
    word past them would be cut off, and with it why this one is here. It begins at the
    sentence the first lit one is in, or near it, and the spans go along. */
export function fromLit(shown: string, spans: readonly LitSpan[] | null | undefined, most: number): { words: string; lit?: readonly LitSpan[] } {
  const stands = (spans ?? []).filter(span => span.end > span.start && shown.slice(span.start, span.end) === span.text);
  const first = stands.length ? Math.min(...stands.map(span => span.start)) : 0;
  const end = stands.find(span => span.start === first)?.end ?? 0;
  if (end <= most) return { words: shown, ...(spans ? { lit: spans } : {}) };
  const before = shown.slice(0, first), sentence = Math.max(...['. ', '? ', '! ', '\n'].map(mark => { const at = before.lastIndexOf(mark); return at < 0 ? 0 : at + mark.length; }));
  const word = before.lastIndexOf(' ', Math.max(0, first - Math.floor(most / 3))) + 1;
  const at = first - sentence > most / 2 ? word : sentence;
  if (!at) return { words: shown, lit: spans! };
  return { words: `… ${shown.slice(at)}`, lit: stands.filter(span => span.start >= at).map(span => ({ ...span, start: span.start - at + 2, end: span.end - at + 2 })) };
}
