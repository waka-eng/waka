/** The eight people the reading is measured against. See `types.ts`. */
import { daniel } from './daniel.js';
import { hana } from './hana.js';
import { ines } from './ines.js';
import { jiho } from './jiho.js';
import { maren } from './maren.js';
import { rafa } from './rafa.js';
import { seoyeon } from './seoyeon.js';
import { teo } from './teo.js';
import type { Persona } from './types.js';

export type { Persona, PersonaSave, PersonaSaveKind, PersonaTruth } from './types.js';
export { saveWords } from './types.js';

export const personas: readonly Persona[] = [maren, jiho, hana, daniel, teo, ines, seoyeon, rafa];
