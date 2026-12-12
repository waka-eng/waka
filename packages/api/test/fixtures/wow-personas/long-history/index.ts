/**
 * A YEAR OF SAVES (goal: docs/goals/principles-as-context.md, Phase 7).
 *
 * For four personas, about nine more months of saves after their own, ending
 * by 2027-07-31: mostly ordinary life (recipes, errands, work logistics), with
 * the persona's truths showing again, thinly, in new situations. Appended to
 * the persona's saves by `pnpm eval:context --history=long`. They add no
 * truth and decide none of the persona's context questions.
 */
import type { PersonaSave } from '../types.js';
import { inesLater } from './ines.js';
import { jihoLater } from './jiho.js';
import { marenLater } from './maren.js';
import { rafaLater } from './rafa.js';

export const laterSaves: Readonly<Record<string, readonly PersonaSave[]>> = {
  maren: marenLater,
  jiho: jihoLater,
  ines: inesLater,
  rafa: rafaLater,
};
