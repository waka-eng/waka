/**
 * ═══ WHETHER A NOTE CAN BE KEPT, AND WHY NOT ═════════════════════════════
 *
 * Founder: "the save button is very hard to see. Maybe the save button should
 * be in the bottom bar as well. And then it should have save or save as
 * draft." Moving Save out of the note and into the dock is what made this
 * file necessary, and the reason is worth stating because it is not the move
 * itself.
 *
 * THE CONDITION USED TO BE WRITTEN TWICE. `InspirationComposer` decided
 * whether its button was disabled, and `keepIt` in `Home.tsx` re-decided the
 * same question on press and returned silently on its first line if it
 * disagreed. Two copies of one rule, in two files, neither aware of the
 * other — so a Save could look pressable and do nothing, which is the exact
 * failure `whyNoSend` was written for on the chat composer after it happened
 * there.
 *
 * With the button in a third place, a third copy was the obvious next step.
 * One function instead, returning the REASON rather than a boolean, for the
 * same two gains the chat's version named: the control can say why it cannot
 * be pressed, and a test can enumerate the causes rather than probing a
 * disabled attribute through the DOM.
 *
 * IT IS NOT A VALIDATOR. Nothing here reads a file or parses a link; it reads
 * state that other code has already settled. The link's own parse stays in
 * `inspirationWithPendingLink`, where the error belongs to the field.
 */

/** Every reason a kept note is not ready to leave, as message keys. */
export type WhyNotKept =
  | "worldComposerOpening"
  | "worldComposerRecoveryUnavailable"
  | "worldComposerUploading"
  | "worldComposerChooseRecording"
  | "worldComposerFixFiles"
  | "worldComposerTooManyFiles"
  | "worldComposerTooLong"
  | "worldComposerFinishRecording"
  | "worldComposerDictateSavedWaiting";

export interface KeepReadiness {
  /** Anything to keep at all: words, a file, or a link in the open field. */
  hasWords: boolean;
  /** The draft store has opened; before that there is nowhere to write. */
  ready: boolean;
  /** A save is already in flight or awaiting acknowledgement. */
  saving: boolean;
  /** Files are going up right now. */
  uploading: boolean;
  /** A recording is running, so the material is not final. */
  recording: boolean;
  /** A retained utterance on the new notepad needs a choice before committing
   * the draft. Existing saved-note edits do not retire the note identity. */
  waitingDictation?: boolean;
  recoveryUnavailable?: boolean;
  /** Two recordings exist and nobody has said which one to keep. */
  undecidedRecording: boolean;
  /** How many attachments carry a validation error of their own. */
  invalidFiles: number;
  /** How many attachments there are in total. */
  files: number;
  /** How long the words are. */
  letters: number;
}

/** Up to this many attachments in one inspiration. */
export const KEEP_FILE_LIMIT = 6;
/** And this much text: the server's own bound on one (`routes/inspirations-validation.ts`). */
export const KEEP_WORDS_LIMIT = 8_192;

/**
 * The first reason this note cannot be kept, or `null` when it can.
 *
 * ORDERED BY WHAT A PERSON SHOULD DO FIRST, not by cheapness to check: a
 * recording that is still running is the thing to stop before thinking about
 * anything else, and a count of files is the last thing worth mentioning to
 * somebody who also has an unreadable one. Only the first is ever shown, so
 * the order IS the message.
 *
 * AN EMPTY NOTE RETURNS `null`, NOT A REASON. There is nothing wrong with a
 * blank page — it simply has no Save on it, which the caller decides with
 * `hasWords`. A reason here would be a complaint about not having written
 * anything yet.
 */
export function whyNotKept(state: KeepReadiness): WhyNotKept | null {
  if (!state.hasWords) return null;
  if (state.recording) return "worldComposerFinishRecording";
  if (state.waitingDictation) return "worldComposerDictateSavedWaiting";
  if (state.recoveryUnavailable) return "worldComposerRecoveryUnavailable";
  if (state.undecidedRecording) return "worldComposerChooseRecording";
  if (!state.ready) return "worldComposerOpening";
  if (state.uploading || state.saving) return "worldComposerUploading";
  if (state.invalidFiles > 0) return "worldComposerFixFiles";
  if (state.files > KEEP_FILE_LIMIT) return "worldComposerTooManyFiles";
  if (state.letters > KEEP_WORDS_LIMIT) return "worldComposerTooLong";
  return null;
}

/**
 * Whether the bar's Save may be pressed.
 *
 * `Home` CALLS THIS NOW, which it did not for a while: `composerCanKeep` was
 * `composerHasWords && whyNotKept(...) === null` written out at the call
 * site, so this function was exported, correct, covered by its own test, and
 * reached by nothing — while the condition it states lived a second time in
 * the one file that had just argued the rule is written once. The lesson is
 * the file header's, one level down: a helper nobody calls does not stop a
 * copy being made, it only makes the copy harder to notice.
 */
export function canKeep(state: KeepReadiness): boolean {
  return state.hasWords && whyNotKept(state) === null;
}
