/**
 * THE LEDGER OF EVERY READ OF A PERSON'S DATA BY SOMEONE ELSE (goal
 * `the-week-comes-home`, "What has to be true", assumption 4: WAKA can be
 * paid for without selling the people in it). The only writer of
 * `group_read_ledger` (`db/schema-read-ledger.ts`).
 *
 * WRITTEN AT THE DOOR, FROM WHAT WAS ACTUALLY SERVED. `readLedger` stands in
 * front of every cohort route. When a route has answered, it looks at the
 * answer itself: every person in it other than the one who asked gets a line
 * (whose data, who read, in which seat, which door, which day) BEFORE the
 * answer leaves. So a route cannot name somebody and forget the ledger:
 *
 *   - a door that names a person but is not in `READ_DOORS` is refused (500)
 *     and nothing is served;
 *   - a line that cannot be written means the answer is not served either.
 *     A read nobody can answer for does not happen.
 *
 * A person is found in an answer by a `profileId`: every cohort payload that
 * names someone carries theirs beside the name
 * (`read-ledger.db.test.ts` holds that no name is served without one).
 *
 * ONE LINE PER PERSON, READER, DOOR AND DAY. The first read of a day is the
 * line; reading the same person through the same door again that day adds
 * nothing. The ledger says who read whom, where and on which day, not how
 * many times.
 *
 * NOBODY ELSE IS SERVED THIS. No route returns a line; the readers are the
 * person's own export and the counts in `cohort-assumptions.ts`.
 */
import type { Context, MiddlewareHandler } from 'hono';
import { baseRoutePath, routePath } from 'hono/route';
import { sql } from 'drizzle-orm';
import { safeErrorDiagnostic } from './error-diagnostics.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

/**
 * Every cohort door whose answer may hold another person, by the name its
 * lines carry. Keyed by method and the route as it is declared. The
 * organizer's doors and a classmate's are both here: a read by "anyone other
 * than that person" is a line, whoever the reader is.
 */
export const READ_DOORS: Record<string, string> = {
  /* the organizer's console */
  'GET /:groupId/roster': 'roster',
  'GET /:groupId/pod-proposals': 'pod_proposals',
  'POST /:groupId/pod-proposals': 'pod_proposals',
  'POST /:groupId/pod-proposals/:proposalId/decision': 'pod_proposals',
  /* a member's cohort place */
  'GET /:groupId/people': 'people',
  'GET /:groupId/field': 'field',
  'GET /:groupId/principles': 'principles',
  'GET /:groupId/moments/:momentId/after': 'talk_after',
  'GET /:groupId/pod': 'pod',
  'PUT /:groupId/pod-yes': 'pod',
  'DELETE /:groupId/pod-yes': 'pod',
  'PUT /:groupId/pod-step/answer': 'pod',
  'PUT /:groupId/pod-met': 'pod',
  'GET /:groupId/meetings': 'meetings',
  'PUT /:groupId/meetings/:meetingId/answer': 'meetings',
  'GET /:id/who-else': 'who_else',
};

/**
 * Admin cohort doors whose answer may hold another person (`routes/admin-cohorts.ts`).
 * Kept separate from `READ_DOORS` so `read-ledger-scope.test.ts` verifies both routers
 * explicitly against their own declared routes.
 */
export const ADMIN_READ_DOORS: Record<string, string> = {
  'GET /:groupId/members': 'admin_members',
  'POST /:groupId/members': 'admin_members',
};

/**
 * Shared-list reader doors whose answer may name classmates (`routes/lists.ts`,
 * security review 2027-01-02 H12). Kept separate so `read-ledger-scope.test.ts`
 * verifies every list route explicitly.
 */
export const LIST_READ_DOORS: Record<string, string> = {
  'GET /:id': 'list_detail',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every person an answer holds, other than the one who asked: each `profileId` in it, however deep. */
export function peopleIn(payload: unknown, readerProfileId: string): string[] {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'profileId' && typeof inner === 'string' && UUID.test(inner)) found.add(inner.toLowerCase());
      else walk(inner);
    }
  };
  walk(payload);
  found.delete(readerProfileId.toLowerCase());
  return [...found].sort();
}

/**
 * Write the lines for one answer. With `groupId` the reader's seat in that
 * cohort is the line's seat; without one (a door under a save, not a cohort)
 * every cohort the reader shares with the person gets the line. Throws when
 * a person in the answer ends with no line: the caller must not serve it.
 */
export async function noteReads(db: Executor, input: { readerProfileId: string; door: string; readProfileIds: readonly string[]; groupId?: string }): Promise<void> {
  const read = [...new Set(input.readProfileIds)].filter((id) => id !== input.readerProfileId);
  if (!read.length) return;
  const people = sql`(SELECT unnest(ARRAY[${sql.join(read.map((id) => sql`${id}::uuid`), sql`, `)}]) AS profile_id)`;
  const [row] = rowsOf<{ lines: number }>(await db.execute(sql`
    WITH wrote AS (
      INSERT INTO group_read_ledger (group_id, read_profile_id, reader_profile_id, reader_seat, door)
      SELECT g.id, p.profile_id, me.profile_id, CASE WHEN me.role = 'owner' THEN 'organizer' ELSE 'member' END, ${input.door}
      FROM group_members me
      JOIN groups g ON g.id = me.group_id AND g.kind = 'cohort'
      JOIN ${people} p ON true
      WHERE me.profile_id = ${input.readerProfileId}::uuid
        ${input.groupId
          ? sql`AND g.id = ${input.groupId}::uuid`
          : sql`AND EXISTS (SELECT 1 FROM group_members them WHERE them.group_id = g.id AND them.profile_id = p.profile_id)`}
      ON CONFLICT DO NOTHING
      RETURNING read_profile_id),
    stood AS (
      SELECT l.read_profile_id FROM group_read_ledger l
      WHERE l.reader_profile_id = ${input.readerProfileId}::uuid AND l.door = ${input.door}
        AND l.day = (now() AT TIME ZONE 'UTC')::date
        AND l.read_profile_id IN (SELECT profile_id FROM ${people} p)
        ${input.groupId ? sql`AND l.group_id = ${input.groupId}::uuid` : sql``})
    SELECT count(*)::int AS lines FROM (SELECT read_profile_id FROM wrote UNION SELECT read_profile_id FROM stood) both_`));
  if (Number(row?.lines ?? 0) >= read.length) return;
  /* The same reader at the same door in two windows, on the first read of the day: this insert waited for the
     other's lines and added none, and its own snapshot is from before they stood. They are there now, so look
     once more, in a new statement. Still no line for somebody: still not served. */
  const [now] = rowsOf<{ lines: number }>(await db.execute(sql`
    SELECT count(DISTINCT l.read_profile_id)::int AS lines FROM group_read_ledger l
    WHERE l.reader_profile_id = ${input.readerProfileId}::uuid AND l.door = ${input.door}
      AND l.day = (now() AT TIME ZONE 'UTC')::date
      AND l.read_profile_id IN (SELECT profile_id FROM ${people} p)
      ${input.groupId ? sql`AND l.group_id = ${input.groupId}::uuid` : sql``}`));
  if (Number(now?.lines ?? 0) < read.length) throw new Error('read ledger: a person in the answer has no line');
}

const REFUSED = { error: 'Not available right now' } as const;

/**
 * The door itself. Mount it on a cohort router after the session is known.
 * `readerOf` gives the profile that asked, or null when nobody is signed in
 * (the join preview), in which case an answer may hold no person at all.
 */
export function readLedger(deps: {
  getDatabase: () => Executor;
  readerOf: (c: Context) => string | null;
  doors?: Record<string, string>;
}): MiddlewareHandler {
  const doors = deps.doors ?? READ_DOORS;
  return async (c, next) => {
    await next();
    const response = c.res;
    if (!response || response.status >= 400 || !(response.headers.get('content-type') ?? '').includes('application/json')) return;
    let payload: unknown;
    try { payload = await response.clone().json(); } catch { return; }
    const reader = deps.readerOf(c);
    const read = peopleIn(payload, reader ?? '');
    if (!read.length) return;
    /* after `next()` the request's route index stands at the handler that answered, not at this middleware */
    const route = routePath(c), base = baseRoutePath(c);
    const declared = base !== '/' && route.startsWith(base) ? route.slice(base.length) || '/' : route;
    const door = doors[`${c.req.method} ${declared}`];
    const groupId = c.req.param('groupId');
    try {
      if (!reader || !door) throw new Error(`read ledger: ${c.req.method} ${declared} names a person and is not a listed door`);
      await noteReads(deps.getDatabase(), { readerProfileId: reader, door, readProfileIds: read, groupId: groupId && UUID.test(groupId) ? groupId : undefined });
    } catch (error) {
      /* A database failure's own message carries the statement and its values. */
      console.error('a read was not served because its ledger line was not written', !reader || !door ? `unlisted door ${c.req.method} ${declared}` : safeErrorDiagnostic(error));
      c.res = undefined;
      c.res = c.json(REFUSED, 500);
    }
  };
}
