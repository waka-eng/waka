/**
 * ═══ A PAGE YOU CAN DUMP ANYTHING ONTO, HELD IN PLAIN TEXT ════════════════
 *
 * Founder, 2026-11-30: "the save inspiration experience should feel even more
 * like a notion page where I really want to fill it in with good content",
 * and then "make it easy to dump anything": pictures where they were added,
 * several pictures as a grid, a pasted link as a quiet card, a quote in the
 * reading serif, a "/" menu.
 *
 * THE DATA MODEL WAS NOT CHANGED FOR ANY OF IT. An inspiration is text plus
 * attachments. Everything the page draws is read back out of the draft's
 * text by the conventions below, so the server, the models that read a
 * save and every other surface see exactly what they saw before:
 *
 *   the first line            the title, drawn large, if it is plain words
 *   a line starting "> "      a quote
 *   a line that is one url    a link card
 *   a line starting U+FFFC    WHERE PICTURES, RECORDINGS OR FILES WERE ADDED.
 *                             The ids after the mark name draft media. These
 *                             lines exist only in the DEVICE DRAFT, so a
 *                             draft reopened tomorrow puts the pictures back
 *                             where they were; `withoutMediaMarks` takes them
 *                             out before a save, so no saved inspiration ever
 *                             carries one. The saved inspiration does not
 *                             remember where a picture sat: that would need
 *                             an attachment position the schema does not have.
 */

/** U+FFFC OBJECT REPLACEMENT CHARACTER: "an object stands here". */
const MEDIA_MARK = '￼';

export type ComposeBlock =
  | { kind: 'title'; start: number; end: number; value: string }
  | { kind: 'text'; start: number; end: number; value: string }
  | { kind: 'quote'; start: number; end: number; value: string; prefix: number }
  | { kind: 'link'; start: number; end: number; url: string }
  | { kind: 'media'; start: number; end: number; ids: string[] }
  /** Where the next words go when the page ends on something that is not
      words. It has no text of its own yet: typing into it adds a new line. */
  | { kind: 'tail'; start: number; end: number; value: '' };

export type EditableBlock = Extract<ComposeBlock, { kind: 'title' | 'text' | 'quote' | 'tail' }>;

const LINK_LINE = /^\s*(https?:\/\/[^\s<>"']+)\s*$/i;
const QUOTE_LINE = /^> ?/;

function isMediaLine(line: string): boolean { return line.startsWith(MEDIA_MARK); }
function mediaLineIds(line: string): string[] { return line.slice(MEDIA_MARK.length).split(/\s+/).filter(Boolean); }
function mediaLine(ids: readonly string[]): string { return MEDIA_MARK + ids.join(' '); }

/** The url a line consists of, or null. */
export function linkLineUrl(line: string): string | null {
  const match = LINK_LINE.exec(line);
  if (!match) return null;
  try { const url = new URL(match[1]!); return ['http:', 'https:'].includes(url.protocol) ? match[1]! : null; } catch { return null; }
}

export function isEditable(block: ComposeBlock): block is EditableBlock {
  return block.kind === 'title' || block.kind === 'text' || block.kind === 'quote' || block.kind === 'tail';
}

/**
 * The page, read out of the text. Every block knows where it sits in the
 * text (`start`..`end`, the line break after it excluded), so an edit in any
 * block is an edit to the one string the draft stores.
 *
 * Consecutive plain lines after the title are ONE block: they are a
 * paragraph run, and one field for them keeps typing, selection and the
 * Korean IME inside a single element.
 */
export function composeBlocks(text: string): ComposeBlock[] {
  const blocks: ComposeBlock[] = [];
  const lines = text.split('\n');
  let at = 0;
  lines.forEach((line, index) => {
    const start = at, end = at + line.length;
    at = end + 1;
    const url = linkLineUrl(line);
    if (isMediaLine(line)) { blocks.push({ kind: 'media', start, end, ids: mediaLineIds(line) }); return; }
    if (url) { blocks.push({ kind: 'link', start, end, url }); return; }
    if (QUOTE_LINE.test(line)) {
      const prefix = line.startsWith('> ') ? 2 : 1;
      blocks.push({ kind: 'quote', start, end, value: line.slice(prefix), prefix }); return;
    }
    if (index === 0) { blocks.push({ kind: 'title', start, end, value: line }); return; }
    const last = blocks[blocks.length - 1];
    if (last?.kind === 'text') { last.end = end; last.value = text.slice(last.start, end); return; }
    blocks.push({ kind: 'text', start, end, value: line });
  });
  /* A PAGE ALWAYS HAS SOMEWHERE TO WRITE NEXT. After a picture, a link, a
     quote or a title alone, a field follows that is not yet a line. */
  const last = blocks[blocks.length - 1];
  if (!last || last.kind !== 'text') blocks.push({ kind: 'tail', start: text.length, end: text.length, value: '' });
  return blocks;
}

/** Where block text begins in the stored text (a quote's "> " is not shown). */
function blockOffset(block: EditableBlock): number {
  return block.start + (block.kind === 'quote' ? block.prefix : 0);
}

/** The whole text after `block` was edited to `value`, and where the caret is. */
export function editBlock(text: string, block: EditableBlock, value: string, caret: number): { text: string; caret: number } {
  if (block.kind === 'tail') {
    /* The tail is always a new line: on an empty page line one is the
       title's, and words typed under it are body, not title. */
    return { text: text + '\n' + value, caret: text.length + 1 + caret };
  }
  const offset = blockOffset(block);
  return { text: text.slice(0, offset) + value + text.slice(block.end), caret: offset + caret };
}

/** The editable block holding a caret, and the caret inside it. */
export function blockAt(blocks: ComposeBlock[], caret: number): { index: number; local: number } | null {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]!;
    if (!isEditable(block)) continue;
    if (block.kind === 'tail') { if (caret >= block.start) return { index, local: 0 }; continue; }
    const offset = blockOffset(block);
    if (caret >= offset && caret <= block.end) return { index, local: caret - offset };
  }
  return null;
}

/** Media ids a draft text places somewhere. */
export function placedMediaIds(text: string): Set<string> {
  const ids = new Set<string>();
  for (const line of text.split('\n')) if (isMediaLine(line)) for (const id of mediaLineIds(line)) ids.add(id);
  return ids;
}

/**
 * Newly added media, placed on the line after the caret: several added at
 * once share one line, which the page draws as a grid.
 */
export function placeMedia(text: string, caret: number, ids: readonly string[]): { text: string; caret: number } {
  if (!ids.length) return { text, caret };
  const at = Math.max(0, Math.min(caret, text.length));
  const lineEnd = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  const line = text.slice(lineStart, lineEnd);
  const mark = mediaLine(ids);
  if (!text.length) return { text: mark, caret: mark.length };
  /* An empty line takes the pictures itself, rather than leaving a gap. */
  if (!line.length) {
    const next = text.slice(0, lineStart) + mark + text.slice(lineEnd);
    return { text: next, caret: lineStart + mark.length };
  }
  const next = text.slice(0, lineEnd) + '\n' + mark + text.slice(lineEnd);
  return { text: next, caret: lineEnd + 1 + mark.length };
}

/** The text with ids that no longer name draft media taken out of their
    lines, and lines left naming nothing removed. Unchanged when nothing is. */
export function pruneMediaMarks(text: string, live: ReadonlySet<string>): string {
  if (!text.includes(MEDIA_MARK)) return text;
  const lines = text.split('\n');
  const kept: string[] = [];
  let changed = false;
  for (const line of lines) {
    if (!isMediaLine(line)) { kept.push(line); continue; }
    const ids = mediaLineIds(line).filter(id => live.has(id));
    if (!ids.length) { changed = true; continue; }
    const next = mediaLine(ids);
    if (next !== line) changed = true;
    kept.push(next);
  }
  return changed ? kept.join('\n') : text;
}

/** What is saved: the words, without the device-only placement lines. */
export function withoutMediaMarks(text: string): string {
  if (!text.includes(MEDIA_MARK)) return text;
  return text.split('\n').filter(line => !isMediaLine(line)).join('\n').replace(/\n{3,}/g, '\n\n');
}

/** "/" alone at the start of a line opens the menu: the line it is on. */
export function slashAt(text: string, caret: number): { start: number; end: number } | null {
  const lineStart = text.lastIndexOf('\n', caret - 1) + 1;
  const lineEnd = text.indexOf('\n', caret) === -1 ? text.length : text.indexOf('\n', caret);
  return text.slice(lineStart, lineEnd) === '/' && caret === lineStart + 1 ? { start: lineStart, end: lineEnd } : null;
}

/** The site a link is from, said plainly ("slowmornings.blog"). */
export function linkSite(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}
