/** The SQL shown beside a number: values in their place, admins' addresses never. */
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { ADMIN_ADDRESS, asker, writtenOut, type AnalyticsQueryId } from './analytics-queries.js';

describe('writtenOut', () => {
  it('puts every value in its place, tenth and later ones too', () => {
    const params = Array.from({ length: 11 }, (_, at) => `v${at + 1}`);
    expect(writtenOut({ sql: 'SELECT $1, $10, $11', params }, [])).toBe("SELECT 'v1', 'v10', 'v11'");
  });

  it('writes numbers bare, nothing as NULL, and closes a quote inside a value', () => {
    expect(writtenOut({ sql: 'SELECT $1, $2, $3, $4', params: [80, null, "it's", true] }, [])).toBe("SELECT 80, NULL, 'it''s', true");
    expect(writtenOut({ sql: 'SELECT $1', params: [new Date('2027-01-20T03:00:00.000Z')] }, [])).toBe("SELECT '2027-01-20T03:00:00.000Z'");
  });

  it('never writes the address of a WAKA admin', () => {
    const text = writtenOut({ sql: 'SELECT 1 WHERE email IN ($1, $2)', params: ['boss@waka.test', 'other'] }, ['boss@waka.test']);
    expect(text).toBe(`SELECT 1 WHERE email IN (${ADMIN_ADDRESS}, 'other')`);
  });

  it('leaves a value that looks like a place alone', () => {
    expect(writtenOut({ sql: 'SELECT $1, $2', params: ['US$2', 'x'] }, [])).toBe("SELECT 'US$2', 'x'");
  });

  it('takes the text in to its least indented line and drops empty ones', () => {
    expect(writtenOut({ sql: '\n      SELECT 1\n        FROM a\n\n      WHERE b\n    ', params: [] }, [])).toBe('SELECT 1\n  FROM a\nWHERE b');
  });
});

describe('asker', () => {
  it('runs what it keeps, and keeps a question asked for many programs once', async () => {
    const ran: unknown[] = [], asked = new Map<AnalyticsQueryId, string>();
    const { ask } = asker({ execute: async (query) => { ran.push(query); return []; } }, asked, []);
    await ask('programs', sql`SELECT ${'first'}`);
    await ask('programs', sql`SELECT ${'second'}`);
    expect(ran).toHaveLength(2);
    expect([...asked]).toEqual([['programs', "SELECT 'first'"]]);
  });
});
