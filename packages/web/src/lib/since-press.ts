/**
 * ═══ HAVE THEY PRESSED ON SINCE? (2026-12-30) ═══ What they read changes only
 * by their press, so what is heard late is said only while they are still where
 * they were when they did it. Taken at the act, asked when the answer comes.
 * This is the one place that asks: words said after a wait go through `say`
 * here, never through home's own setter (`test/never-over.test.ts` reads the
 * source for it).
 */
export type SincePress = {
  /** They are where they were when this was taken. */
  here: () => boolean;
  /** Said if they are, or where nothing is read that it could go over; otherwise not at all. */
  say: (words: string, nothingIsRead?: boolean) => void;
};

export function sincePress(presses: { readonly current: number }, say: (words: string) => void): SincePress {
  const at = presses.current, here = () => presses.current === at;
  return { here, say: (words, nothingIsRead = false) => { if (here() || nothingIsRead) say(words); } };
}
