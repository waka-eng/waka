/** A stored spec, read back as strictly as it was written: words and relations
 * the layout knows, or nothing. A row from before a change of grammar is
 * simply not shown. */
import { z } from 'zod';
import { drawable } from '../../../web/src/lib/drawing-layout.js';
import { DRAWING_ARRANGEMENTS, DRAWING_PLACES, DRAWING_RELATIONS, type DrawingSpec } from '../../../web/src/lib/drawing-spec.js';
import type { StoredDrawingSource } from '../db/index.js';

const words = z.string().min(1).max(80), id = z.string().min(1).max(4), ends = z.tuple([words, words]).optional();
const schema = z.object({ arrange: z.enum(DRAWING_ARRANGEMENTS), lit: id, ends, sides: ends,
  things: z.array(z.object({ id, words, from: z.number().int().optional(), state: z.enum(['not_taken', 'not_yet']).optional(), at: z.enum(DRAWING_PLACES).optional(), way: z.enum(['rises', 'fades']).optional() }).strict()).min(1).max(7),
  links: z.array(z.object({ from: id, how: z.enum(DRAWING_RELATIONS), to: id }).strict()).max(8) }).strict();
export function usableDrawingSpec(value: unknown, sources: readonly StoredDrawingSource[]): DrawingSpec | null {
  const read = schema.safeParse(value);
  return read.success && drawable(read.data, new Map(sources.map(row => [row.thing, row.kind]))) ? read.data : null;
}
