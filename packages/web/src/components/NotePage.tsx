/**
 * ═══ A NOTE, WHICHEVER NOTE IT IS ═══════════════════════════════════════
 *
 * Founder, after opening a saved inspiration and comparing it to a new one:
 * "when clicking on a saved inspiration, it should go to the same exact UI
 * as when I'm creating a new inspiration. So the title should be the same
 * position at like middle center as when I'm creating a new inspiration.
 * And the bottom bar should also change. Remove the all inspirations thing
 * here — actually, maybe just have a back button. But just make sure that
 * when I'm entering from create new inspiration or my past inspiration,
 * it's using the exact same component, and I'm liking the new inspiration
 * component a lot more."
 *
 * ── WHAT WAS ACTUALLY DIFFERENT, AND IT WAS NOT STYLING ──────────────────
 *
 * Two pages for one object, built in two places, that had drifted into
 * disagreeing about every corner:
 *
 *   THE WAY BACK. A chevron top-left on a new note, inside the archive's
 *   own header on a saved one — a different element, in a different place,
 *   at a different size.
 *
 *   WHEN IT IS. Centred at the top of a new note, left-aligned in a row
 *   with Delete on a saved one. The same fact, in two positions, so the eye
 *   had to re-find it depending on how you arrived.
 *
 *   ATTACHING. In the dock on a new note; a floating pair in the
 *   bottom-left corner on a saved one. That corner is the one the founder
 *   has asked about three times — "I don't like this thing on the left",
 *   "this double layer is so weird", and then, with a screenshot of a saved
 *   note, reading the stray pair as a bug. It WAS a bug, of the kind a
 *   duplicated layout always eventually produces: the corner was vacated on
 *   one of the two pages and left standing on the other.
 *
 * None of that is a theme a stylesheet could have fixed. It is two
 * components, so this is one.
 *
 * ── WHAT THIS OWNS, AND WHAT IT DOES NOT ─────────────────────────────────
 *
 * It owns the CHROME — the way back, when it is, the one slot for a verb
 * about the note, and the column the words sit in. It owns no state, no
 * save, no textarea: a new note's field is bound to a draft store and a
 * saved one's to a row, and pretending those are one thing is how a shared
 * component becomes a switch statement wearing a disguise.
 *
 * THE TRAILING SLOT IS FOR A VERB ABOUT THE NOTE, NOT A SECOND WAY OUT.
 * Delete goes there on a saved note; nothing goes there on a new one,
 * because a thing that does not exist yet cannot be destroyed. It is
 * deliberately one slot: a row of verbs at the top of a page you are
 * reading is the form this page exists not to be.
 */
import type { ReactNode } from "react";

import { noteStamp } from "../lib/words";
import type { SupportedLocale } from "../lib/locales";
import { useNativeBack, type SurfaceBack } from "./SurfaceHeader";

export interface NotePageProps {
  locale: SupportedLocale;
  /** When this note is, in milliseconds. */
  whenMs: number;
  /** The way out. Its press is the bar's Back (`NoteTools`); this keeps the
      native back gestures pointed at it. */
  back: SurfaceBack;
  /** A page's address, for the native back gestures. */
  gesture?: string | null;
  /** Whose note: the name on a saved one. */
  owner?: string;
  /** A quiet choice about the note at the end of the day's line, where the
      save page has it. Null keeps its place while it is not known yet. */
  aside?: ReactNode;
  /** The page has a place of its own for the day (`NoteDay`): beside a picture it stands with what is said of it. */
  dayWithin?: boolean;
  children: ReactNode;
}

/** When it is, and whose. */
export function NoteDay({ locale, whenMs, owner, aside }: Pick<NotePageProps, "locale" | "whenMs" | "owner" | "aside">): JSX.Element {
  const when = noteStamp(whenMs, Date.now(), locale), title = owner ? `${owner} · ${when}` : when;
  return aside === undefined ? <h2 className="waka-note-day">{title}</h2> : <div className="waka-note-day waka-compose-top"><h2>{title}</h2>{aside}</div>;
}

/** THE SAVE PAGE'S LAYOUT (founder, 2026-11-30: a saved inspiration "should
    match" the save page). Nothing in the corners: when it is stands quiet
    above the words in their column, as on a new save, and Back and the ⋯
    are in the bar at the foot with the tools and Save. */
export function NotePage({ locale, whenMs, owner, aside, back, gesture = null, dayWithin = false, children }: NotePageProps): JSX.Element {
  const distance = useNativeBack(back.onBack, gesture);
  return (
    <>
      {dayWithin ? null : <NoteDay locale={locale} whenMs={whenMs} owner={owner} aside={aside} />}
      {distance > 0 ? <span className="waka-back-swipe" aria-hidden="true" style={{ opacity: distance / 100, transform: `translateX(${distance / 3}px)` }}>‹</span> : null}
      {children}
    </>
  );
}
