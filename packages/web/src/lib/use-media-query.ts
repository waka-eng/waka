import { useEffect, useState } from "react";

/**
 * WHETHER A MEDIA QUERY MATCHES, AND KEEPS MATCHING.
 *
 * One reader for the question so each surface that sizes something in script
 * (a canvas drawn at a size, not scaled) asks it the same way. Falls back to
 * `addListener` for the older WebKit that never shipped `addEventListener` on
 * a `MediaQueryList`, and to `false` where there is no `matchMedia` at all
 * (tests, server rendering).
 */
export function useMediaQuery(query: string): boolean {
  const read = (): boolean => {
    try {
      return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(query);
    const update = (): void => setMatches(list.matches);
    update();
    if (typeof list.addEventListener === "function") {
      list.addEventListener("change", update);
      return () => list.removeEventListener("change", update);
    }
    list.addListener(update);
    return () => list.removeListener(update);
  }, [query]);
  return matches;
}
