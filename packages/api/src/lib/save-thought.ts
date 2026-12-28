/**
 * WHETHER A STORED LINE IS SHOWN AFTER A SAVE. One rule, used twice: when the
 * line is read (`save-close.ts`), and when one is chosen to be stored
 * (`save-reactions.ts`). They were two rules until 2026-12-28, and a line
 * could be stored that the read then refused every time, with the link it had
 * replaced gone for good. Pure: the saves as loaded, and the line.
 */
import { lineBarIssue } from './line-bar.js';
import { judgeSaveLink, linkTier } from './save-link.js';
import type { SaveMaterial } from './save-material.js';
import { AGO, plainEnough, TIME_APART, wordsFrom } from './save-reaction-gates.js';
import { saveGround, saveVoice } from './save-reaction-material.js';

/** The stored line, as far as it still stands between these two saves. */
export function linkStands(own: SaveMaterial, earlier: SaveMaterial, line: string): string | null {
  const judged = judgeSaveLink({ to: earlier.id, line }, { ground: saveGround(own), voice: saveVoice(own), savedAt: own.createdAt,
    candidates: [{ id: earlier.id, savedAt: earlier.createdAt, ground: saveGround(earlier), near: true, sharesSignal: null }] });
  return 'refused' in judged ? null : judged.line;
}

/**
 * ═══ THE THOUGHT, OVER THE SAVE IT JOINS (founder, 2026-12-28) ═══
 * The founder saved something and the bubble said only "Saved" with "Chat
 * about this": WAKA has to bring the thought. A line that puts one on the
 * table ("maybe the drummer waiting is why the band lasted") is not a
 * statement of what two saves have in common, so the link's own checks
 * refuse it. It stands here when it is plain, passes the bar every line is
 * held to (`line-bar.ts`) and comes from another sitting. It was held to
 * the reaction's gates when it was written, and a trigger removes it when
 * either save's words change.
 */
function thoughtJoins(own: SaveMaterial, earlier: SaveMaterial, line: string): string | null {
  if (linkTier({ savedAt: earlier.createdAt, sharesSignal: null }, own.createdAt) === null) return null;
  /* It names something of the earlier save, or says when it was saved in the
     words it was given: otherwise that save is not what it is about. */
  if (!wordsFrom(line, saveGround(earlier)).length && !AGO.test(line)) return null;
  return thoughtHolds([own, earlier], line);
}
export function thoughtHolds(saves: SaveMaterial[], line: string): string | null {
  if (!plainEnough(line, saves.map(saveGround).join('\n'))) return null;
  if (TIME_APART.test(line) && !saves.some(save => TIME_APART.test(saveGround(save)))) return null;
  const issue = lineBarIssue(line, saves.map(save => ({ id: save.id, texts: [saveGround(save)] })));
  return issue && issue !== 'names_no_save' ? null : line;
}

/** The line as it is shown over the earlier save it is about, or null. */
export const lineOverEarlier = (own: SaveMaterial, earlier: SaveMaterial, line: string): string | null =>
  linkStands(own, earlier, line) ?? thoughtJoins(own, earlier, line);

/** Whether a line resting on these saves will be shown at all: over the first
    it cites, or alone. `cited` in the order they are stored. */
export function isShown(own: SaveMaterial, cited: readonly SaveMaterial[], line: string): boolean {
  return Boolean(cited[0] && lineOverEarlier(own, cited[0], line)) || thoughtHolds([own, ...cited], line) !== null;
}
