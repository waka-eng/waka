/**
 * ═══ ONE SKELETON FOR EVERY PAGE BEFORE HOME ════════════════════════════
 *
 * Founder, 2026-12-26, of the first-run pages and sign-in: "I took
 * screenshots of all the things that look 'off'" and "The experience just
 * isnt too great imo". What was off was that no two pages shared a frame:
 * the creature stood at three sizes in four places, a headline spoke beside
 * its bubble, the dots filled up instead of marking a place, and the button
 * changed width and height from one page to the next.
 *
 * So the hello, the account page, sign-in and the name are ONE frame, and
 * only the words change:
 *
 *   the creature   one size (`large`), one place, measured from the top
 *   its bubble     the only voice: one sentence, at most one short line
 *                  under it. It stands on a fixed floor above the creature
 *                  and grows upward, so its size never moves anything.
 *   the pebble     the one act, one width, one place
 *   a quiet line   one row under the pebble for what is secondary; its row
 *                  is kept when it is empty
 *   fine print     one row under that (the legal links); kept when empty
 *
 * Nothing here counts pages: there are too few to count.
 */
import { Children, Fragment, useEffect, useRef, useState, type ReactNode } from "react";

import { caretAtADesk } from "../../lib/desk-focus";
import { focusQuietly, pressedLately } from "../../lib/press-origin";

import { CreatureSlot } from "./CreatureStage";
import { SayBubble } from "./SayBubble";

/** The creature and the one thing it says. `over` stands above its bubble, on
    the night: what the sentence was made from (the hello's example). */
export function Said({ over, line, lineLang, lineRole, note, sayKey, titleId, noteRole = "status", under }: {
  over?: ReactNode;
  line: string;
  /** the language of the line when it is a name somebody else wrote */
  lineLang?: string;
  /** when the line itself is the news (something could not be done), it is announced */
  lineRole?: "alert";
  note?: string | null;
  /** What it is saying: a change of this is a change of words, and of size. */
  sayKey: string;
  titleId?: string;
  noteRole?: "status" | "alert";
  /** What the creature sits on. It takes no place, so nothing moves for it. */
  under?: ReactNode;
}): JSX.Element {
  /* A STEP IS A NEW PAGE TO THE EAR (2026-12-29): the button that was pressed
     went with the old one and focus with it, so a screen reader stood on
     nothing and what the creature said next was never heard. Only after a
     press, and only when focus is nowhere: a field keeps it. */
  const says = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body && pressedLately() && says.current) focusQuietly(says.current);
  }, [sayKey]);
  return (
    <div className="onb-entry-top">
      <div className="onb-entry-say">
        {over}
        <SayBubble say={sayKey} className="onb-entry-bubble">
          <h1 ref={says} tabIndex={-1} id={titleId} lang={lineLang}>{lineRole ? <span role={lineRole}>{line}</span> : line}</h1>
          {note ? <p className="onb-say-note" role={noteRole}>{note}</p> : null}
        </SayBubble>
      </div>
      <div className="onb-tail-gap" />
      <CreatureSlot size="large" />
      {under ? <div className="onb-under">{under}</div> : null}
    </div>
  );
}

/** What is secondary, as one row of plain words with a dot between them. */
export function QuietLine({ children }: { children?: ReactNode }): JSX.Element {
  const words = Children.toArray(children);
  return (
    <div className="onb-foot-line">
      {words.map((word, at) => (
        <Fragment key={at}>
          {at > 0 ? <span className="onb-line-dot" aria-hidden="true">·</span> : null}
          {word}
        </Fragment>
      ))}
    </div>
  );
}

/** The fine print's row, kept when there is none so the pebble never moves. */
export function Fine({ children }: { children?: ReactNode }): JSX.Element {
  return <div className="onb-fine">{children}</div>;
}

/** Email and password (and, signing in, a passkey): folded until asked for. */
/* Once unfolded the fields stay mounted while folded (hidden), so folding
   never throws away what was typed. The word that unfolds them is one of the
   quiet line's two (`QuietLine`), and becomes the word that folds them. */
export function Unfolding({ open, children }: { open: boolean; children: ReactNode }): JSX.Element | null {
  const [ever, setEver] = useState(open);
  useEffect(() => { if (open) setEver(true); }, [open]);
  /* At a desk the caret is in the first field; a phone's keyboard stays down. */
  const fields = useRef<HTMLDivElement>(null), began = useRef(open);
  useEffect(() => { if (open && !began.current) caretAtADesk(fields.current); began.current = open; }, [open, ever]);
  return open || ever ? <div ref={fields} className="onb-unfold" hidden={!open}>{children}</div> : null;
}
