/**
 * WHO IS NEVER PUT BESIDE WHOM (goal `people-you-share-it-with`, rule 4).
 *
 * One rule, held in the database (`people_apart`): two people of whom one blocked
 * the other, whichever it was, and anybody at all beside somebody who was stopped.
 * Every place where WAKA proposes one person to another asks it: finding people, the
 * older introductions, the program's meeting round, its pods, and who else saved this.
 * Why two people are apart is said to nobody, an organizer included.
 * `people-apart.test.ts` finds those places and fails for a new one that does not ask.
 */
import { sql } from "drizzle-orm";

import type { getDb } from "./db.js";

type Reader = Pick<ReturnType<typeof getDb>, "execute">;
/** Apart, for any two of these. */
export async function apartAmong(db: Reader, ids: readonly string[]): Promise<(one: string, other: string) => boolean> {
  if (ids.length < 2) return () => false;
  const list = sql`ARRAY[${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}]`;
  const rows = await db.execute(sql`SELECT a.id AS one, b.id AS other FROM unnest(${list}) a(id) JOIN unnest(${list}) b(id) ON a.id < b.id WHERE people_apart(a.id, b.id)`) as unknown as Array<{ one: string; other: string }>;
  const apart = new Set(rows.flatMap((row) => [`${row.one} ${row.other}`, `${row.other} ${row.one}`]));
  return (one, other) => apart.has(`${one} ${other}`);
}
