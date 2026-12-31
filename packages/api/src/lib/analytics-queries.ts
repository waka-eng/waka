/**
 * THE QUERY BEHIND A NUMBER, as it was run (goal `admin-console`).
 *
 * The dashboard shows each number's SQL. A copy kept beside the code would
 * drift from it, so nothing here is written by hand: a section asks its
 * questions through `ask`, and what `ask` sent is what the page shows.
 *
 * The text can be pasted into a database console: every value stands in its
 * place. The addresses of WAKA's admins are the one thing left out, because
 * the page says nothing about any person.
 */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

export const analyticsQueryIds = [
  'waiting', 'failed', 'lineTime', 'replyTime', 'hourlyLimit', 'signups', 'spend',
  'journeyWeeks', 'journeyStays', 'journeyFirstWeek', 'journeyAnswers', 'journeyWays', 'journeyTimes',
  'accounts', 'opened', 'activity', 'guests', 'inspirations', 'ownSaves', 'layers', 'chats', 'mcp', 'weekReadings', 'putRight', 'lineDays', 'workDays',
  'listMembers', 'listOpens', 'listSaves', 'listDismissals', 'afterSaving',
  'programs',
] as const;
export type AnalyticsQueryId = (typeof analyticsQueryIds)[number];
export interface AnalyticsQuery { id: AnalyticsQueryId; sql: string }

/** What stands in the text where an admin's address was. */
export const ADMIN_ADDRESS = "'(admin address)'";

const dialect = new PgDialect();

function literal(value: unknown, hidden: ReadonlySet<string>): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return `'${value.toISOString()}'`;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return hidden.has(text) ? ADMIN_ADDRESS : `'${text.replaceAll("'", "''")}'`;
}

/** The query builder writes one long line: a new one for each clause. */
const inClauses = (text: string) => text.replace(/ (?=(?:from|inner join|where|order by|limit) )/g, '\n');

/** Taken in as far as its least indented line, with no empty line left where a condition was not used. */
function trimmed(text: string): string {
  const [first = '', ...rest] = text.split('\n').map((line) => line.trimEnd()).filter(Boolean);
  const indent = (line: string) => line.length - line.trimStart().length;
  const inset = Math.min(...rest.map(indent));
  return [first.trimStart(), ...rest.map((line) => line.slice(inset))].join('\n');
}

export function writtenOut(query: { sql: string; params: unknown[] }, adminEmails: readonly string[]): string {
  const hidden = new Set(adminEmails);
  const text = query.sql.includes('\n') ? query.sql : inClauses(query.sql);
  return trimmed(text.replace(/\$(\d+)/g, (_, at: string) => literal(query.params[Number(at) - 1], hidden)));
}

/** What a section asks its questions through. A question asked once for each program is kept once. */
export interface Asker {
  ask: (id: AnalyticsQueryId, query: SQL) => Promise<unknown>;
  /** For a query built and run elsewhere. */
  note: (id: AnalyticsQueryId, query: { toSQL: () => { sql: string; params: unknown[] } }) => void;
}

export function asker(
  tx: { execute: (query: SQL) => Promise<unknown> },
  asked: Map<AnalyticsQueryId, string>,
  adminEmails: readonly string[],
): Asker {
  return {
    ask: (id, query) => {
      if (!asked.has(id)) asked.set(id, writtenOut(dialect.sqlToQuery(query), adminEmails));
      return tx.execute(query);
    },
    note: (id, query) => { if (!asked.has(id)) asked.set(id, writtenOut(query.toSQL(), adminEmails)); },
  };
}
