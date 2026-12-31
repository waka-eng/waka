/** Which lines of a note a caret or a selection covers (task E2): the lines a tap marks. */
export function linesAt(text: string, start: number, end: number): { lineStart: number; lineEnd: number } {
  const before = (at: number) => text.slice(0, Math.max(0, Math.min(at, text.length))).split("\n").length - 1;
  const first = before(Math.min(start, end));
  let last = before(Math.max(start, end));
  /* a selection that ends at the start of a line does not take that line */
  if (end > start && text[end - 1] === "\n" && last > first) last -= 1;
  return { lineStart: first, lineEnd: last };
}

/** Is this line already a save? */
function isMarked(marks: ReadonlyArray<{ lineStart: number; lineEnd: number }>, line: number): boolean {
  return marks.some((mark) => mark.lineStart <= line && line <= mark.lineEnd);
}

/**
 * The lines of the page as typed now that are saves, though the marks were
 * read from an earlier copy of it: a marked line is lit while its words are
 * unchanged, counted from the top, or from the end when lines were added or
 * taken out above it. Typing never puts a saved line out.
 */
export function litLines(marked: string, marks: ReadonlyArray<{ lineStart: number; lineEnd: number }>, now: string): Set<number> {
  const was = marked.split("\n"), is = now.split("\n"), moved = is.length - was.length;
  const lit = new Set<number>();
  is.forEach((line, at) => {
    if (!line.trim()) return;
    const marked = (from: number) => was[from] === line && isMarked(marks, from);
    /* The same words again further down are another line: the saved one still stands where it was. */
    if (marked(at) || moved && marked(at - moved) && is[at - moved] !== line) lit.add(at);
  });
  return lit;
}

/** A line with only the mark a list or a break begins with. */
const NOTHING_YET = /^\s*(?:\d+[.)]|[\s\-–—_=*•·#>]*)\s*$/u;

/**
 * WHAT A PRESS SAVES (2026-12-31). A line written and then Enter left the caret on
 * nothing: the press said "저장했어요" and their words were in no save. On an empty
 * line it is the last line they wrote: the nearest above it, or, with none above,
 * the last of the page. One already saved (`had`) is not saved again: past it there
 * is nothing new, and what is saved is the moment alone (`words: false`).
 */
export function linesToSave(text: string, at: { lineStart: number; lineEnd: number }, had: ReadonlySet<number>): { lineStart: number; lineEnd: number; words: boolean } {
  const lines = text.split("\n"), written = (line: number) => !NOTHING_YET.test(lines[line] ?? "");
  for (let line = at.lineStart; line <= at.lineEnd; line += 1) if (written(line)) return { ...at, words: true };
  let last = at.lineStart - 1;
  while (last >= 0 && !written(last)) last -= 1;
  if (last < 0) { last = lines.length - 1; while (last > at.lineEnd && !written(last)) last -= 1; if (last <= at.lineEnd) last = -1; }
  return last >= 0 && !had.has(last) ? { lineStart: last, lineEnd: last, words: true } : { ...at, words: false };
}
