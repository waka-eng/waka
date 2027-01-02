/**
 * "EVERYTHING" IS EVERY TABLE (review, 2026-12-29). The export said it was
 * everything while WAKA's lines and the answers to them, the week's readings,
 * the evenings, the introductions and a dozen more were not in it: each table
 * was added to the schema and nobody was asked. Now each one is: it is in the
 * file, or it is in `LEFT_OUT` with the reason, or this fails.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It compares two lists with the
 * schema. That the rows are all there, and only theirs, is proven on a real
 * database in `routes/export.db.test.ts`.
 */
import { getTableColumns, getTableName, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';

import * as schema from '../db/index.js';
import { EXPORTED_COLUMNS, EXPORTED_TABLES, LEFT_OUT } from './profile-export.js';

const tables = (Object.entries(schema) as Array<[string, unknown]>).filter((entry): entry is [string, PgTable] => is(entry[1], PgTable));

it('every table is in the file or left out with a reason, and never both', () => {
  expect(tables.length).toBeGreaterThan(100);
  const unsaid = tables.filter(([name, table]) => !EXPORTED_TABLES.has(table) && !LEFT_OUT[name]?.trim()).map(([name]) => name);
  expect(unsaid, 'a new table: give it a section in SECTIONS, or a reason in LEFT_OUT').toEqual([]);
  expect(tables.filter(([name, table]) => EXPORTED_TABLES.has(table) && name in LEFT_OUT).map(([name]) => name)).toEqual([]);
  expect(Object.keys(LEFT_OUT).filter((name) => !tables.some(([one]) => one === name)), 'no longer a table').toEqual([]);
});

it('a table left out holds no person\'s own words, or says whose they are', () => {
  /* every left out table that carries free text and a profile: read once, and written down */
  const read = ['adminDirectoryReads', 'adminPushSends', 'agentKeys', 'attachmentObjects', 'backgroundJobs', 'cliLoginCodes', 'embeddingIndexAttempts', 'embeddingIndexWork', 'inspirationEmbeddings', 'inspirationProcessing', 'inspirationSaveRequests', 'keeperKeys', 'mobileLoginCodes', 'oauthGrants',
    'peopleTellings', 'podProposals', 'profileEmbeddingIndexes', 'sessions', 'signalEmbeddings'];
  const carrying = tables.filter(([name, table]) => name in LEFT_OUT && Object.keys(getTableColumns(table)).some((column) => /profileId$/i.test(column))
    && Object.values(getTableColumns(table)).some((column) => /^(text|jsonb)$/.test(column.getSQLType()))).map(([name]) => name).sort();
  expect(carrying).toEqual(read);
});

it('no hash, key or number made from words is in the file', () => {
  for (const [section, columns] of Object.entries(EXPORTED_COLUMNS)) expect(columns.filter((column) => /passwordHash|tokenHash|credential|publicKey|embedding|searchVector|googleSub|appleSub|joinCode/i.test(column)), section).toEqual([]);
  expect(tables.map(([, table]) => getTableName(table)).length).toBe(new Set(tables.map(([, table]) => getTableName(table))).size);
});
