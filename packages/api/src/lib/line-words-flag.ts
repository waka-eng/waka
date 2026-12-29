/** Whether a line about two inspirations also names the words it stands on in each (`line-words.ts`), in the same call. OFF unless `WAKA_LINE_WORDS=1`; off, the request is byte for byte what it was, nothing is stored, and what was stored is not read. */
export function lineWordsAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_LINE_WORDS === '1';
}
