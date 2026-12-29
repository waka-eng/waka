/**
 * THE DOOR, FOR A PAGE THAT IS NOT SIGN-IN: a cohort's link, saving from the
 * share button. 150 students meet WAKA here first.
 *
 * ON THE ONE SKELETON (founder, 2026-12-26: "I took screenshots of all the
 * things that look 'off'"; "Every single text and design component must earn
 * its place"). This page drew its own creature at its own size with a
 * headline under it, and its button was wider and lower than the one the
 * next press led to. Now it is `onboarding/Skeleton.tsx`'s frame, the same
 * as the hello and sign-in:
 *
 *   the creature and its bubble   what the page says, in one voice
 *   OR words to read              a notice, whole, in the creature's place:
 *                                 a bubble cannot hold a notice, so it is the
 *                                 one block on its page and scrolls inside
 *                                 itself, and the act under it never moves
 *   the pebble                    the one act, the skeleton's width and place
 *   a quiet line                  the other way, one row
 *
 * What a page adds (a name to give, what went wrong) stacks above the
 * pebble, as on the name page.
 */
import type { ReactNode } from "react";

import { CreatureSlot, CreatureStage } from "./onboarding/CreatureStage";
import { Fine, QuietLine, Said } from "./onboarding/Skeleton";

export function Door({ lang, say, under, above, act, quiet, children }: {
  lang: string;
  /** what the creature says; without it (and without words to read) it only stands there */
  say?: { key: string; line: string; lineLang?: string; note?: string | null; titleId?: string };
  /** what the creature sits on; it takes no place of its own */ under?: ReactNode;
  /** what stacks above the one act */ above?: ReactNode;
  /** the one act */ act?: ReactNode;
  /** the other way, as quiet words */ quiet?: ReactNode;
  /** words to read, in the creature's place */ children?: ReactNode;
}) {
  return (
    <CreatureStage>
      <main className="onb onb--lift onb-entry" lang={lang}>
        <div className="onb-stage">
          {children ? <div className="onb-read">{children}</div>
            : say ? <Said sayKey={say.key} line={say.line} lineLang={say.lineLang} note={say.note} titleId={say.titleId} under={under} />
            : <div className="onb-entry-top"><div className="onb-entry-say" /><div className="onb-tail-gap" /><CreatureSlot size="large" /></div>}
          <div className="onb-ways">
            {above}
            {act}
            <QuietLine>{quiet}</QuietLine>
            <Fine />
          </div>
        </div>
      </main>
    </CreatureStage>
  );
}
