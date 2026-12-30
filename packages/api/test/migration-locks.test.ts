/**
 * A MIGRATION TAKES ITS LOCKS TOGETHER, OR NOT AT ALL (2026-12-30).
 *
 * The migrator runs every new migration in one transaction, so each keeps what it locked
 * until the last is done. One index locked the jobs, the next file wanted the inspirations,
 * and a save under way had it the other way round: the save failed. A RESET of the limit in
 * one file also took it from those after it.
 *
 * So each file that touches a table it did not make names that table in a block that waits
 * a moment and lets everything go when it cannot have it all; and its limit is SET
 * LOCAL, which ends with the transaction and never before. And it is sent in one go: every
 * breakpoint is one more trip to the database while home waits for the tables.
 * NOT SEEN HERE: a file that may run in one transaction with earlier ones needs its tables in
 * the FIRST one's list too, or it waits while holding theirs. Read from the files themselves:
 * that the block works was rehearsed on a real database with saves under way.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = resolve(__dirname, '../../../drizzle/migrations');
/** Up to 0163 were written before the rule. 0164 (`join_link_closed`) has no lock block: it adds one column and is
    deployed on its own, first. From 0165 on every file is held to all of it. */
const FIRST = 165;
const files = readdirSync(folder).filter(name => name.endsWith('.sql') && Number(name.slice(0, 4)) >= FIRST);
const NAME = String.raw`(?:"public"\.)?"?(\w+)"?`;
const all = (sql: string, shape: string) => [...sql.matchAll(new RegExp(shape, 'gi'))].map(found => found[1]!);

export function locksMissing(text: string): string[] {
  /* what a function will do later locks nothing now, and a comment never does */
  const sql = text.replace(/^\s*--(?!>).*$/gm, ''), now = sql.replace(/CREATE (?:OR REPLACE )?FUNCTION[\s\S]*?AS \$\$[\s\S]*?\$\$/gi, '');
  const asked = all(now, String.raw`LOCK TABLE ([^;]*?) IN [A-Z ]+ MODE`).flatMap(names => names.split(',').map(one => one.trim().replace(/"/g, '')));
  const made = all(now, String.raw`CREATE TABLE (?:IF NOT EXISTS )?${NAME}`);
  const touched = [String.raw`(?:ALTER|DROP) TABLE (?:IF EXISTS |ONLY )*${NAME}`, String.raw`CREATE (?:UNIQUE )?INDEX [^;]*? ON ${NAME}`, String.raw`REFERENCES ${NAME}`, String.raw`TRIGGER [^;]*? ON ${NAME}`,
    String.raw`^\s*(?:UPDATE|DELETE FROM|INSERT INTO) ${NAME}`].flatMap(shape => [...now.matchAll(new RegExp(shape, 'gim'))].map(found => found[1]!));
  const wrong = [...new Set(touched)].filter(name => !made.includes(name) && !asked.includes(name)).map(name => `${name} is touched and not asked for`);
  if (/\bRESET\s+lock_timeout/i.test(now)) wrong.push('RESET takes the limit from the files after it');
  if (/\bSET\s+lock_timeout/i.test(now)) wrong.push('SET without LOCAL');
  if (/LOCK TABLE/i.test(now.replace(/DO \$\$[\s\S]*?EXCEPTION WHEN lock_not_available[\s\S]*?\$\$/gi, ''))) wrong.push('LOCK TABLE that keeps what it has while it waits');
  if (asked.length && !/\bSET LOCAL lock_timeout/i.test(now.slice(0, now.search(/LOCK TABLE/i)))) wrong.push('no limit before the locks');
  if (asked.length && text.includes('statement-breakpoint')) wrong.push('a trip for each statement while the locks are held');
  return wrong;
}

describe('a migration takes its locks together', () => {
  it('there are some to read', () => { expect(files.length).toBeGreaterThanOrEqual(3); });
  it.each(files)('%s', name => { expect(locksMissing(readFileSync(resolve(folder, name), 'utf8'))).toEqual([]); });
  it('is seen when it does not', () => {
    expect(locksMissing(`SET lock_timeout = '5s';--> statement-breakpoint\nCREATE INDEX "turn_idx" ON "background_jobs" USING btree ("type");--> statement-breakpoint\nRESET lock_timeout;`)).toHaveLength(3);
    expect(locksMissing(readFileSync(resolve(folder, files[0]!), 'utf8').replace('CREATE INDEX', '--> statement-breakpoint\nCREATE INDEX'))).toEqual(['a trip for each statement while the locks are held']);
    expect(locksMissing('CREATE TABLE "a" ("id" uuid);--> statement-breakpoint\nALTER TABLE "a" ADD CONSTRAINT "fk" FOREIGN KEY ("id") REFERENCES "public"."profiles"("id");')).toEqual(['profiles is touched and not asked for']);
    expect(locksMissing('CREATE TABLE "a" ("id" uuid);')).toEqual([]);
    expect(locksMissing(`SET LOCAL lock_timeout = '5s';--> statement-breakpoint\nLOCK TABLE profiles IN SHARE ROW EXCLUSIVE MODE;`)).toEqual(['LOCK TABLE that keeps what it has while it waits', 'a trip for each statement while the locks are held']);
  });
});
