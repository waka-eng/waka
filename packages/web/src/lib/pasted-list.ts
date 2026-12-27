/**
 * ═══ A PASTED LIST IS PLAIN BULLETS (founder, 2026-12-27) ═════════════════
 *
 * The founder pasted a bulleted list and every bullet stood as a little grey
 * box. The marks were "▪" (often with the emoji selector after it, as posts
 * on the web write it), which a phone or a Mac draws as a glossy emoji
 * square; a list out of a word processor carries private-use marks that no
 * face here has at all, and those are drawn as empty boxes.
 *
 * So a line that BEGINS with such a mark gets the plain bullet in its place,
 * in the reading face like the words after it. The indent before the mark is
 * kept exactly; a tab between a mark and its words (how a notes app copies a
 * list) becomes one space. Nothing else in the words is touched: a hyphen
 * stays a hyphen, a mark in the middle of a line stays what it was.
 */
const ODD_MARK = '[\u25AA\u25AB\u25FE\u25FD\u25FC\u25FB\u25A0\u25A1\u2B1B\u2B1C\u25B8\u25B9\u25BA\u25BB\u2023\u2043\u2219\u00B7\u25CF\u25CB\u25C6\u25C7\u27A2\u27A3\u27A4\uE000-\uF8FF]';
const ODD_LINE = new RegExp(`^([ \\t]*)${ODD_MARK}[\\uFE0E\\uFE0F]?[ \\t]*(?=\\S)`);
const PLAIN_LINE = /^([ \t]*)([\u2022\u25E6\-\u2013*])[ \t]*\t[ \t]*(?=\S)/;

/** The same words with every line's odd list mark as a plain bullet. */
export function plainListText(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').map(line =>
    line.replace(ODD_LINE, '$1\u2022 ').replace(PLAIN_LINE, '$1$2 ')).join('\n');
}
