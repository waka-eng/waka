/**
 * HOW WAKA'S BODY ANSWERS A REACTION, AT THE PRESS (founder, 2026-12-31: "depending on the reaction user
 * selects, the character should react similarily"). It becomes the face they pressed: the same words that
 * chose the face choose the move, so the two cannot differ. Under reduced motion it is one still pose.
 */
import { saidAs } from './line-answers';
import type { Answered } from './line-does';
import type { LineReactionKind } from './line-reactions';
import { wakaFeels } from './waka-feels';

/** `to`: what the sentence did that they answered (`answeredBy`). */
export const bodyAnswers = (kind: LineReactionKind, to?: Answered | null): void => wakaFeels(saidAs(kind, to).face);
