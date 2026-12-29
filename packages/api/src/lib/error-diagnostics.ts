import { DrizzleQueryError } from 'drizzle-orm/errors';

const sqlStates = new Set([
  '08000', '08001', '08003', '08004', '08006', '08007', '08P01',
  '22001', '22003', '22007', '22008', '22P02', '23502', '23503', '23505', '23514', '23P01',
  '40001', '40P01', '42501', '42703', '42P01', '53300', '55P03', '57014', '57P01', '57P02', '57P03', 'P0001',
]);
const constraints = new Map([
  ['accounts_email_unique_idx', 'account_email'],
  ['accounts_google_sub_unique_idx', 'google_identity'],
  ['accounts_apple_sub_unique_idx', 'apple_identity'],
  ['profiles_public_handle_unique_idx', 'public_handle'],
] as const);
/* Node's socket errors and every connection error postgres.js throws
   (CONNECT_TIMEOUT, CONNECTION_CLOSED, CONNECTION_DESTROYED, CONNECTION_ENDED). */
const systemCodes = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN',
  'CONNECT_TIMEOUT', 'CONNECTION_CLOSED', 'CONNECTION_DESTROYED', 'CONNECTION_ENDED']);
/* The server going away: admin shutdown, crash shutdown, cannot connect now. */
const shutdownStates = new Set(['57P01', '57P02', '57P03']);

export type Failure = { category: 'database' | 'transport' | 'unexpected'; code?: string; constraint?: string };

/** Only fixed diagnostic values may cross a logger or persistence boundary.
 * Drizzle puts a SQL statement and its values in the wrapper message. Both
 * that message and the PostgreSQL detail/cause can contain user data. */
export function safeErrorDiagnostic(error: unknown): Failure {
  let current = error;
  let database = false;
  let transport: string | undefined;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
    try {
      database ||= current instanceof DrizzleQueryError;
      const next = current as { code?: unknown; constraint_name?: unknown; constraint?: unknown; cause?: unknown };
      const code = next.code;
      if (typeof code === 'string' && sqlStates.has(code)) {
        const identifier = next.constraint_name ?? next.constraint;
        const constraint = typeof identifier === 'string'
          ? (constraints as ReadonlyMap<string, string>).get(identifier) : undefined;
        return { category: 'database', code, ...(constraint ? { constraint } : {}) };
      }
      if (typeof code === 'string' && systemCodes.has(code)) transport = code;
      current = next.cause;
    } catch {
      break;
    }
  }
  if (database) return { category: 'database', ...(transport ? { code: transport } : {}) };
  if (transport) return { category: 'transport', code: transport };
  return { category: 'unexpected' };
}

/** Which known unique index a failure hit (`account_email`, `apple_identity`, ...), if any. */
export function databaseConstraint(error: unknown): string | undefined {
  return safeErrorDiagnostic(error).constraint;
}

export function databaseSqlState(error: unknown): string | undefined {
  const failure = safeErrorDiagnostic(error);
  return failure.category === 'database' && failure.code && sqlStates.has(failure.code) ? failure.code : undefined;
}

/** Whether a diagnosed failure is the connection to the database itself
 * (a socket or driver connection error, wrapped or not; a class 08 state; or
 * the server shutting down), as opposed to a failure of the work. A
 * statement timeout (57014) is the work's. */
export function isTransportFailure(failure: Failure): boolean {
  if (failure.category === 'transport') return true;
  const code = failure.code;
  if (failure.category !== 'database' || !code) return false;
  return systemCodes.has(code) || code.startsWith('08') || shutdownStates.has(code);
}

/**
 * The SHAPE of a schema failure, for a log: which check failed and where.
 * A validation issue's message, and for some checks its listed keys or
 * values, can repeat what a model wrote, and a model writes with the
 * person's words in front of it. A path step is kept only when it is an
 * index or a plain field name (security review, 2026-12-27).
 */
export function issueShapes(issues: ReadonlyArray<{ code?: unknown; path?: ReadonlyArray<unknown> }>): Array<{ code: string; path: string }> {
  return issues.slice(0, 20).map((issue) => ({
    code: typeof issue.code === 'string' && /^[a-z_]{1,40}$/.test(issue.code) ? issue.code : 'invalid',
    path: (issue.path ?? []).map((step) => typeof step === 'number' ? String(step)
      : typeof step === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(step) ? step : '?').join('.'),
  }));
}
