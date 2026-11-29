/**
 * WHETHER THE PERSON HAS ASKED FOR LESS MOTION.
 *
 * One answer for every surface that animates in script — the claim slip's
 * throw, the walk to the timeless page, the sky that streams behind it. They
 * each carried their own copy of this check, and three copies of a question
 * are three chances to answer it differently. Read at the moment of asking,
 * not cached: the setting can change while the page is open.
 */
const STILLNESS = "(prefers-reduced-motion: reduce)";

function stillnessQuery(): MediaQueryList | null {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(STILLNESS) : null;
  } catch {
    return null;
  }
}

export function prefersStillness(): boolean {
  try {
    return stillnessQuery()?.matches ?? false;
  } catch {
    return false;
  }
}

/**
 * Tells `changed` the new answer whenever the person changes the setting,
 * for a loop that asks every frame and would rather hold the answer than ask
 * the browser sixty times a second. Returns the unsubscribe.
 */
export function onStillnessChange(changed: (still: boolean) => void): () => void {
  const list = stillnessQuery();
  if (!list) return () => undefined;
  const told = () => changed(prefersStillness());
  if (typeof list.addEventListener === "function") {
    list.addEventListener("change", told);
    return () => list.removeEventListener("change", told);
  }
  list.addListener?.(told);
  return () => list.removeListener?.(told);
}
