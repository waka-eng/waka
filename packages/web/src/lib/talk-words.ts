/**
 * WHAT WAS SAID, IN PIECES SMALL ENOUGH TO PRESS (goal `broadcast-lists`,
 * "Lines from a talk"). A transcript's line may be four words or a paragraph:
 * each sentence becomes its own piece, and one with no end in sight is cut at
 * a space. Pieces chosen side by side are one quote.
 */
const PIECE_CHARS = 300;
/** The most one shared line holds. */
const QUOTE_CHARS = 2000;

export function piecesOf(lines: readonly string[]): string[] {
  return lines.flatMap((line) => line.trim().split(/(?<=[.?!…。][”"’')]?)\s+/u)).flatMap((sentence) => {
    const pieces: string[] = [];
    let rest = sentence.trim();
    while (rest.length > PIECE_CHARS) {
      const space = rest.lastIndexOf(" ", PIECE_CHARS), end = space > 0 ? space : [...rest].slice(0, PIECE_CHARS / 2).join("").length;
      pieces.push(rest.slice(0, end).trim());
      rest = rest.slice(end).trim();
    }
    return rest ? [...pieces, rest] : pieces;
  });
}

export function quotesFrom(pieces: readonly string[], chosen: ReadonlySet<number>): string[] {
  const quotes: string[] = [];
  let last = -2;
  for (const at of [...chosen].sort((a, b) => a - b)) {
    const joined = at === last + 1 ? `${quotes.at(-1)} ${pieces[at]}` : "";
    if (joined && joined.length <= QUOTE_CHARS) quotes[quotes.length - 1] = joined;
    else quotes.push(pieces[at]!);
    last = at;
  }
  return quotes;
}
