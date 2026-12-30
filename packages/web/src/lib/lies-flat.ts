/**
 * WHETHER THE PHONE LIES FLAT, where a page is told it without asking.
 *
 * It always listens and never asks. Android's browsers say how the phone is held to any page
 * on https. An iPhone and an iPad (13 and later) say it only after a question in the phone's own
 * box, and a question in the middle of handing somebody the phone is worse than a press: there
 * nothing is ever heard. A computer sends nothing either. That a browser HAS the question
 * says nothing of whether it needs an answer (newer ones have it on every phone), so it is not looked at.
 */
/** Lying: less than this from level. Held: more than that. Between the two it stays what it was, so a shaking hand does not turn it over and back. */
const LIES = 22, HELD = 40;

/** Degrees between the screen's face and straight up. */
export const tiltOf = (beta: number, gamma: number): number => {
  const up = Math.cos((beta * Math.PI) / 180) * Math.cos((gamma * Math.PI) / 180);
  return (Math.acos(Math.max(-1, Math.min(1, up))) * 180) / Math.PI;
};
export const liesNow = (before: boolean | null, tilt: number): boolean => tilt < LIES ? true : tilt > HELD ? false : before ?? true;

/** `says` is called only by a phone that tells. Gives back how to stop. */
export function watchFlat(says: (lies: boolean) => void): () => void {
  let before: boolean | null = null;
  const hear = (event: DeviceOrientationEvent) => {
    if (event.beta === null || event.gamma === null) return;
    const now = liesNow(before, tiltOf(event.beta, event.gamma));
    if (now !== before) { before = now; says(now); }
  };
  window.addEventListener("deviceorientation", hear);
  return () => window.removeEventListener("deviceorientation", hear);
}
