/**
 * ═══ WAKA, TURNED INTO WHAT THEY FELT (founder, 2026-12-30: "I think the emojis are kind of
 * ugly, so maybe let's create our own more simple emojis") ═══
 *
 * One family, drawn once: a feeling has WAKA's eyes, a thing to do has none. The colour is the
 * one it stands in; the eyes are the night behind it (`--face-ink`). Each moves once when it is
 * pressed (`data-play`, `styles/faces.css`) and never by itself.
 */
import type { LineReactionKind } from '../lib/line-reactions';

export type Shape = LineReactionKind | 'from' | 'share' | 'talk';

const SHAPES: Record<Shape, JSX.Element> = {
  moved: <><g className="wf-body"><path d="M20 35.5C10 28.5 4 23 4 15.8A8.8 8.8 0 0 1 20 11A8.8 8.8 0 0 1 36 15.8C36 23 30 28.5 20 35.5Z" fill="currentColor"/><g className="wf-eyes"><path d="M10.7 20Q13.5 15.3 16.3 20M23.7 20Q26.5 15.3 29.3 20" fill="none" stroke="var(--face-ink)" strokeWidth="2.3"/></g></g></>,
  me: <><g className="wf-hand"><path d="M28.5 21L33.4 9.4" fill="none" stroke="currentColor" strokeWidth="7.4" strokeLinecap="round"/></g><g className="wf-body"><path d="M3 25C3 16 8.5 11.5 17.7 11.5S32.5 16 32.5 25C32.5 33 27.2 36 17.7 36S3 33 3 25Z" fill="currentColor"/><g className="wf-eyes"><ellipse cx="12.4" cy="22" rx="3.5" ry="4.1" fill="var(--face-ink)"/><ellipse cx="23" cy="22" rx="3.5" ry="4.1" fill="var(--face-ink)"/><circle cx="13.8" cy="20.3" r="1.35" fill="currentColor"/><circle cx="24.4" cy="20.3" r="1.35" fill="currentColor"/></g></g></>,
  try: <><g className="wf-body"><path d="M22.5 3C23 10 34.5 14.5 34.5 25C34.5 32.8 28.5 36 20 36S5.5 32.8 5.5 25C5.5 19 9 16.5 10.5 11.5C13 13 14.3 14.6 15.5 16.5C19.5 13.5 22 8.5 22.5 3Z" fill="currentColor"/><g className="wf-eyes"><ellipse cx="14" cy="24.5" rx="2.5" ry="3.5" fill="var(--face-ink)"/><ellipse cx="26" cy="24.5" rx="2.5" ry="3.5" fill="var(--face-ink)"/><circle cx="14.9" cy="22.9" r="1" fill="currentColor"/><circle cx="26.9" cy="22.9" r="1" fill="currentColor"/></g></g></>,
  think: <><g className="wf-body"><path d="M11 28.5A7.7 7.7 0 0 1 8 13.7A8 8 0 0 1 17 7.3A8.7 8.7 0 0 1 31.6 11.2A8.8 8.8 0 0 1 30 28.5Z" fill="currentColor"/><g className="wf-eyes"><ellipse cx="17.5" cy="15.8" rx="2" ry="2.8" fill="var(--face-ink)"/><ellipse cx="27" cy="15.8" rx="2" ry="2.8" fill="var(--face-ink)"/></g></g><g><circle cx="12.5" cy="32.6" r="2.5" fill="currentColor"/><circle cx="6.7" cy="36" r="1.6" fill="currentColor"/></g></>,
  no: <><g className="wf-body"><path d="M10.5 10.5L29.5 29.5M29.5 10.5L10.5 29.5" fill="none" stroke="currentColor" strokeWidth="13.5" strokeLinecap="round"/><g className="wf-eyes"><path d="M12.8 18.3Q15.3 21.2 17.8 18.3M22.2 18.3Q24.7 21.2 27.2 18.3" fill="none" stroke="var(--face-ink)" strokeWidth="2.2"/></g></g></>,
  from: <><g><rect x="12.5" y="5" width="22" height="20" rx="5.5" fill="currentColor" opacity=".5"/></g><g><rect x="5" y="12" width="24" height="23" rx="6" fill="currentColor" stroke="var(--face-ink)" strokeWidth="1.6"/><path d="M11.5 20.5h11M11.5 26.5h7" fill="none" stroke="var(--face-ink)" strokeWidth="2.4"/></g></>,
  share: <><rect x="5" y="15.5" width="30" height="20" rx="6" fill="currentColor"/><g><path d="M20 25V6.5M13.5 12.5L20 6l6.5 6.5" fill="none" stroke="var(--face-ink)" strokeWidth="8"/><path d="M20 25V6.5M13.5 12.5L20 6l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="4.4"/></g></>,
  talk: <><g><path d="M6 12a6 6 0 0 1 6-6h16a6 6 0 0 1 6 6v11a6 6 0 0 1-6 6H18l-7.5 6v-6A6 6 0 0 1 6 23Z" fill="currentColor"/><path d="M13 14.5h14M13 20.5h9" stroke="var(--face-ink)" strokeWidth="2.4"/></g></>,
};

/** `label`: said aloud when nothing beside it says what it is. `play`: another number, and it moves once. */
export const Face = ({ of, label, play = 0 }: { of: Shape; label?: string; play?: number }) =>
  <svg key={play} className="waka-face" data-face={of} data-play={play ? '' : undefined} viewBox="0 0 40 40" focusable="false"
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{SHAPES[of]}</svg>;
