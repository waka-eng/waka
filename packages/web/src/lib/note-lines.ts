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
    if ([at, at - moved].some((from) => was[from] === line && isMarked(marks, from))) lit.add(at);
  });
  return lit;
}
