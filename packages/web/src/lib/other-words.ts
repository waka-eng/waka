/**
 * TWO DOTS NEVER STAND FOR THE SAME WORDS (founder, 2026-12-28: "아직도 밑에
 * .. 두개임 두번째로 가다가 1번으로 돌아가 둘이 같은거라서").
 *
 * The same words are the same whatever their case, their spacing or the stop
 * at their end: read aloud, no one could tell them apart.
 */
const plainWords = (text: string | null | undefined): string =>
  (text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[\s.!?…。~"'“”‘’]+$/u, '').replace(/^["'“”‘’\s]+/u, '').toLocaleLowerCase();

/** A different one each day, among those that say something the standing lines do not. */
export function otherWords<Row extends { statement: string }>(rows: readonly Row[], standing: ReadonlyArray<string | null | undefined>, day = Math.floor(Date.now() / 86_400_000)): Row | null {
  const said = new Set(standing.map(plainWords));
  const other = rows.filter(row => plainWords(row.statement) && !said.has(plainWords(row.statement)));
  return other.length ? other[day % other.length]! : null;
}
