/**
 * A SAVE LONGER THAN ITS ROOM begins at what was said of it: from its first letter, the words a line came from were cut
 * off, and with them why this one is here. It begins at the sentence they are in, or near it. Nothing marks them: until
 * 2026-12-30 they were lit, and lit words mostly said nothing.
 */
export function startsNear(shown: string, words: string | null | undefined, most: number): string {
  const first = words ? shown.indexOf(words) : -1;
  if (first < 0 || first + words!.length <= most) return shown;
  const before = shown.slice(0, first), sentence = Math.max(...['. ', '? ', '! ', '\n'].map(mark => { const at = before.lastIndexOf(mark); return at < 0 ? 0 : at + mark.length; }));
  const word = before.lastIndexOf(' ', Math.max(0, first - Math.floor(most / 3))) + 1;
  const at = first - sentence > most / 2 ? word : sentence;
  return at ? `… ${shown.slice(at)}` : shown;
}
