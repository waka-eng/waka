/**
 * ═══ A PAGE YOU CAN DUMP ANYTHING ONTO, READ OUT OF ITS WORDS ══════════════
 *
 * Founder, 2026-11-30: "the save inspiration experience should feel even more
 * like a notion page where I really want to fill it in with good content",
 * and then "make it easy to dump anything": pictures where they were added,
 * several pictures as a grid, a pasted link as a quiet card, a quote in the
 * reading serif, a "/" menu.
 *
 * THE DATA MODEL WAS NOT CHANGED FOR ANY OF IT. An inspiration is text plus
 * attachments. What the page draws is read out of the words by these
 * conventions, so the server and every reader see exactly what was written:
 *
 *   (the first line is words like every other line: founder, 2026-12-27,
 *    "i dont want first sentence to be big title like this")
 *   a line starting "> "      a quote
 *   a line that is one url    a link card
 *
 * ═══ WHERE A PICTURE SITS IS NOT IN THE WORDS (code review, 2026-11-30) ════
 * The first version marked a picture's place with a U+FFFC line inside the
 * draft's text. That put something that is not the person's words into the
 * one field every other path treats as their words: dictation appended
 * after it, a pasted U+FFFC was eaten as a mark, the home box could show it.
 * So the TEXT is only ever what was written, and where pictures, recordings
 * and files sit is a separate, device-only list on the draft
 * (`InspirationDraft.placements`): each entry names an offset in the text
 * and the media drawn after the line holding it. `remapPlacements` moves
 * those offsets through every edit, wherever the edit came from, so the
 * draft store applies it on each `setText`. A saved inspiration does not
 * remember where a picture sat; that would need an attachment position the
 * schema does not have.
 */

/** Media drawn after the line holding `afterChar` (-1: before the first line). */
export interface Placement { afterChar: number; ids: string[] }

export type ComposeBlock =
  | { kind: 'text'; start: number; end: number; value: string }
  | { kind: 'quote'; start: number; end: number; value: string; prefix: number }
  | { kind: 'link'; start: number; end: number; url: string }
  | { kind: 'media'; start: number; end: number; ids: string[] }
  /** Where the next words go when the page ends on something that is not
      words. It has no text of its own yet: typing into it adds a new line. */
  | { kind: 'tail'; start: number; end: number; value: '' };

export type EditableBlock = Extract<ComposeBlock, { kind: 'text' | 'quote' | 'tail' }>;

const LINK_LINE = /^\s*(https?:\/\/[^\s<>"']+)\s*$/i;
const QUOTE_LINE = /^> ?/;

/** The words as they are saved: an empty quote, and the "https://" a link starts
    with, are places to write and not text. Save lit up over them (2026-12-29).
    Taken off the end only, so a picture's place in the words stays right. */
export function writing(text: string): string {
  const lines = text.split('\n');
  const empty = (line: string) => /^(?:https?:\/\/)?$/i.test(line.replace(QUOTE_LINE, '').trim());
  if (lines.every(empty)) return '';
  while (empty(lines[lines.length - 1]!)) lines.pop();
  return lines.join('\n').trim();
}

/** The url a line consists of, or null. */
export function linkLineUrl(line: string): string | null {
  const match = LINK_LINE.exec(line);
  if (!match) return null;
  try { const url = new URL(match[1]!); return ['http:', 'https:'].includes(url.protocol) ? match[1]! : null; } catch { return null; }
}

/**
 * Link starts the line with "https://" when the clipboard holds none, and an
 * address is pasted whole: "https://https://…" was saved, and opened nowhere.
 * The first one goes, and the caret stays on the letter it was on.
 */
export function oneScheme(text: string, caret: number): { text: string; caret: number } {
  const start = text.lastIndexOf('\n', caret - 1) + 1;
  const twice = /^https?:\/\/(?=https?:\/\/)/i.exec(text.slice(start))?.[0].length ?? 0;
  return twice ? { text: text.slice(0, start) + text.slice(start + twice), caret: Math.max(start, caret - twice) } : { text, caret };
}

export function isEditable(block: ComposeBlock): block is EditableBlock {
  return block.kind === 'text' || block.kind === 'quote' || block.kind === 'tail';
}

/** The line a character offset is on (an offset on a line break belongs to
    the line it ends). */
function lineOf(text: string, offset: number): number {
  if (offset < 0) return -1;
  let line = 0;
  for (let at = 0; at < Math.min(offset, text.length); at += 1) if (text[at] === '\n') line += 1;
  return line;
}

/**
 * The page, read out of the words and where the media sit. Every block knows
 * where it is in the text (`start`..`end`, the line break after it
 * excluded), so an edit in any block is an edit to the one string the draft
 * stores. A media block has no text: it stands between lines.
 *
 * Consecutive plain lines are ONE block, the first line included, unless media stand
 * between them: one field for a paragraph run keeps typing, selection and
 * the Korean IME inside a single element.
 */
export function composeBlocks(text: string, placements: readonly Placement[] = [], asWords: number | null = null): ComposeBlock[] {
  const after = new Map<number, string[]>();
  for (const placement of placements) {
    if (!placement.ids.length) continue;
    const line = lineOf(text, Math.min(placement.afterChar, text.length));
    after.set(line, [...(after.get(line) ?? []), ...placement.ids]);
  }
  const blocks: ComposeBlock[] = [];
  const media = (line: number, offset: number) => {
    const ids = after.get(line);
    if (ids?.length) blocks.push({ kind: 'media', start: offset, end: offset, ids });
  };
  media(-1, 0);
  const lines = text.split('\n');
  let at = 0;
  lines.forEach((line, index) => {
    const start = at, end = at + line.length;
    at = end + 1;
    /* `asWords`: the line being typed, which is never a card under the fingers. */
    const url = start === asWords ? null : linkLineUrl(line);
    if (url) blocks.push({ kind: 'link', start, end, url });
    else if (QUOTE_LINE.test(line)) {
      const prefix = line.startsWith('> ') ? 2 : 1;
      blocks.push({ kind: 'quote', start, end, value: line.slice(prefix), prefix });
    } else {
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'text') { last.end = end; last.value = text.slice(last.start, end); }
      else blocks.push({ kind: 'text', start, end, value: line });
    }
    media(index, end);
  });
  /* A PAGE ALWAYS HAS SOMEWHERE TO WRITE NEXT. After a picture, a link, a
     quote, a field follows that is not yet a line. */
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
    /* The tail is always a new line under what the page ends on. */
    return { text: text + '\n' + value, caret: text.length + 1 + caret };
  }
  const offset = blockOffset(block);
  return { text: text.slice(0, offset) + value + text.slice(block.end), caret: offset + caret };
}

/** The editable block holding a caret, and the caret inside it. */
export function blockAt(blocks: ComposeBlock[], caret: number): { index: number; local: number } | null {
  let tail: number | null = null;
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]!;
    if (block.kind === 'tail') { tail = index; continue; }
    if (!isEditable(block)) continue;
    const offset = blockOffset(block);
    if (caret >= offset && caret <= block.end) return { index, local: caret - offset };
  }
  /* The tail holds no text of its own: only a caret no line holds is its. */
  return tail !== null && caret >= blocks[tail]!.start ? { index: tail, local: 0 } : null;
}

/**
 * The placements after the text changed from `before` to `after`, wherever
 * the change came from (a keystroke, dictation, a paste, a share).
 *
 * The change is the span between the common start and the common end. An
 * offset before it stays; one after it moves by the change in length; one
 * inside text that was removed lands where the removal was. An insertion
 * at a picture's own offset carries the picture along (typing at the end of
 * its line keeps it after that line), EXCEPT a new line: words that begin a
 * new line there go under the picture, which is what the field under a
 * picture is for.
 */
export function remapPlacements(before: string, after: string, placements: readonly Placement[] | undefined): Placement[] {
  if (!placements?.length || before === after) return placements ? [...placements] : [];
  let head = 0;
  const limit = Math.min(before.length, after.length);
  while (head < limit && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < limit - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const removedEnd = before.length - tail, insertedEnd = after.length - tail;
  const inserted = after.slice(head, insertedEnd);
  return placements.map(placement => {
    const at = placement.afterChar;
    if (at < 0) return placement;
    let next: number;
    if (at < head) next = at;
    else if (at === head && removedEnd === head && inserted.startsWith('\n')) next = at;
    else if (at >= removedEnd) next = at + (after.length - before.length);
    else next = head;
    return { ...placement, afterChar: Math.max(0, Math.min(next, after.length)) };
  });
}

/**
 * Newly added media, placed at the caret: after the line being written, with
 * the caret left on it. On an empty line they go above it, so the empty line
 * stays where the caret is and the next words follow the pictures. All of
 * one arrival share one placement, which the page draws as a grid.
 */
export function placeMedia(text: string, caret: number, ids: readonly string[], placements: readonly Placement[] = []): Placement[] {
  if (!ids.length) return [...placements];
  const at = Math.max(0, Math.min(caret, text.length));
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
  const afterChar = lineStart === lineEnd && lineStart > 0 ? lineStart - 1 : lineStart === lineEnd ? -1 : lineEnd;
  return [...placements, { afterChar, ids: [...ids] }];
}

/** Media ids the placements name. */
export function placedMediaIds(placements: readonly Placement[] | undefined): Set<string> {
  return new Set((placements ?? []).flatMap(placement => placement.ids));
}

/** Placements without ids that no longer name draft media, and none empty. */
export function prunePlacements(placements: readonly Placement[] | undefined, live: ReadonlySet<string>): Placement[] {
  const list = (placements ?? []) as Placement[];
  /* The same list back when nothing was removed, so nothing is rewritten. */
  if (list.every(placement => placement.ids.length && placement.ids.every(id => live.has(id)))) return list;
  return list.map(placement => ({ ...placement, ids: placement.ids.filter(id => live.has(id)) }))
    .filter(placement => placement.ids.length > 0);
}

/** Two lists of placements say the same thing (absent and empty alike). */
export function samePlacements(a: readonly Placement[] | undefined, b: readonly Placement[] | undefined): boolean {
  const x = a ?? [], y = b ?? [];
  return x.length === y.length && x.every((placement, index) => placement.afterChar === y[index]!.afterChar
    && placement.ids.length === y[index]!.ids.length && placement.ids.every((id, at) => id === y[index]!.ids[at]));
}

/**
 * A draft written by the first version of this page carried its picture
 * places as lines of U+FFFC followed by media ids. Read on load, once: the
 * mark lines leave the words and become placements.
 */
export function liftLegacyMarks(text: string, mediaIds: ReadonlySet<string>): { text: string; placements: Placement[] } {
  const MARK = '￼';
  if (!text.includes(MARK)) return { text, placements: [] };
  const kept: string[] = [];
  const placements: Placement[] = [];
  let length = -1;
  for (const line of text.split('\n')) {
    const ids = line.startsWith(MARK) ? line.slice(1).split(/\s+/).filter(id => id && mediaIds.has(id)) : null;
    /* Only a line that names this draft's own media was a mark; anything
       else is the person's words, U+FFFC included, and stays. */
    if (ids && ids.length && line.slice(1).split(/\s+/).filter(Boolean).every(id => mediaIds.has(id))) {
      placements.push({ afterChar: length < 0 ? -1 : length, ids });
      continue;
    }
    kept.push(line);
    length += line.length + 1;
  }
  return { text: kept.join('\n'), placements };
}

/**
 * "Open as a page", for a while, made room for a title by writing a bare
 * line break at the start of the words. Read on load, once: that one
 * leading empty line goes, and what sat after it moves up with it.
 */
export function dropLeadingBlankLine(text: string, placements: readonly Placement[] = []): { text: string; placements: Placement[] } {
  if (!text.startsWith('\n')) return { text, placements: [...placements] };
  return { text: text.slice(1), placements: placements.map(placement => ({ ...placement, afterChar: placement.afterChar <= 0 ? -1 : placement.afterChar - 1 })) };
}

/** The text journal (`localStorage`) has no media to check marks against:
    a line that is U+FFFC and nothing but media ids (UUIDs) is a mark. */
export function forgetLegacyMarks(text: string): string {
  if (!text.includes('\uFFFC')) return text;
  return text.split('\n').filter(line => !/^\uFFFC[0-9a-f-]{36}(?: [0-9a-f-]{36})*$/i.test(line)).join('\n');
}

/**
 * What a pending caret move does on this render: it was asked for when the
 * words were `from`, with the words `to` (the same when it changes none).
 * Applied when the page shows `to`; while the page still shows `from` it
 * waits, up to `budget` renders, for the owner's words; anything else (the
 * owner dropped them, or other words came) forgets it.
 */
export function caretMove(text: string, from: string | null, to: string | null, waited: number, budget: number): 'apply' | 'wait' | 'forget' {
  if (to === null || text === to) return 'apply';
  if (text === from && waited < budget) return 'wait';
  return 'forget';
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
