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
export function isMarked(marks: ReadonlyArray<{ lineStart: number; lineEnd: number }>, line: number): boolean {
  return marks.some((mark) => mark.lineStart <= line && line <= mark.lineEnd);
}
