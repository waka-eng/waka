/** Real Drizzle wrapper, synthetic values. No database or network. */
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { expect, it } from 'vitest';
import { databaseSqlState, isTransportFailure, safeErrorDiagnostic } from './error-diagnostics.js';

it('unwraps a vetted PostgreSQL conflict without copying the wrapper or driver message', () => {
  const detail = Object.assign(new Error('synthetic driver detail'), {
    code: '23505', constraint_name: 'profiles_public_handle_unique_idx',
  });
  const wrapped = new Error('synthetic outer detail', {
    cause: new DrizzleQueryError('SELECT $1', ['synthetic-bound-value'], detail),
  });
  expect(databaseSqlState(wrapped)).toBe('23505');
  expect(safeErrorDiagnostic(wrapped)).toEqual({
    category: 'database', code: '23505', constraint: 'public_handle',
  });
});

it('does not return caller-provided constraint, code or message text', () => {
  const wrapped = new DrizzleQueryError('SELECT $1', ['synthetic-bound-value'],
    Object.assign(new Error('synthetic driver detail'), { code: '23505', constraint_name: 'private-label' }));
  expect(safeErrorDiagnostic(wrapped)).toEqual({ category: 'database', code: '23505' });
  const unfamiliar = new DrizzleQueryError('SELECT $1', ['synthetic-bound-value'],
    Object.assign(new Error('synthetic driver detail'), { code: 'ABCDE' }));
  expect(safeErrorDiagnostic(unfamiliar)).toEqual({ category: 'database' });
  expect(safeErrorDiagnostic('synthetic secret')).toEqual({ category: 'unexpected' });
  const cycle = new Error('cycle');
  cycle.cause = cycle;
  expect(safeErrorDiagnostic(cycle)).toEqual({ category: 'unexpected' });
});

it('classifies every connection loss postgres.js and the server can report, and nothing else', () => {
  for (const code of ['CONNECTION_ENDED', 'CONNECTION_DESTROYED', 'CONNECTION_CLOSED', 'CONNECT_TIMEOUT', 'ECONNRESET']) {
    const bare = Object.assign(new Error('synthetic'), { code });
    expect(isTransportFailure(safeErrorDiagnostic(bare)), code).toBe(true);
    const wrapped = new DrizzleQueryError('SELECT 1', [], bare);
    expect(isTransportFailure(safeErrorDiagnostic(wrapped)), `wrapped ${code}`).toBe(true);
  }
  for (const code of ['08000', '08001', '08003', '08004', '08006', '08007', '08P01', '57P01', '57P02', '57P03']) {
    const failure = safeErrorDiagnostic(Object.assign(new Error('synthetic'), { code }));
    expect(failure, code).toEqual({ category: 'database', code });
    expect(isTransportFailure(failure), code).toBe(true);
  }
  for (const code of ['57014', '23503', '22P02', 'XX000']) {
    expect(isTransportFailure(safeErrorDiagnostic(Object.assign(new Error('synthetic'), { code }))), code).toBe(false);
  }
  expect(isTransportFailure(safeErrorDiagnostic(new Error('no code')))).toBe(false);
});
