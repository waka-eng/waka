/**
 * `/api/admin/cohorts` — cohort shared-list authoring for verified WAKA admins.
 *
 * Allows an allowlisted admin to pick any cohort (`groups.kind = 'cohort'`)
 * and manage shared lists for that cohort without needing a seat in it.
 *
 * Middleware order is strict:
 *   1. `requireAuth` (401 before any flag check)
 *   2. `humanSessionsOnly` (refuses agent profiles, keeper keys, and guests)
 *   3. `WAKA_ADMIN_HUB=1` and `cohortsAvailable()` (404 when switched off)
 *   4. `requireAdminUser` (403 unless account email is verified & allowlisted)
 *
 * Target cohort always comes from `:groupId` in the URL, never the body.
 * List endpoints return counts only; temporary SNU member endpoints under
 * `/:groupId/members` manage seat membership by email for existing accounts and
 * never return private inspirations, signals, or readings.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';

import { requireAdminUser } from '../lib/admin-auth.js';
import {
  adminHubAvailable,
  archiveBroadcastList,
  broadcastToCohorts,
  broadcastToCohortsSchema,
  createBroadcastList,
  createBroadcastListSchema,
  listAuthoredLists,
  publishBroadcastList,
  publishBroadcastListSchema,
  revisionActionSchema,
  updateBroadcastList,
  updateBroadcastListSchema,
} from '../lib/broadcast-lists.js';
import {
  addCohortMembersByEmail,
  addCohortMembersByProfileIds,
  ADMIN_BULK_ADD_MAX_EMAILS,
  cohortsAvailable,
  createCohort,
  listCohortMembersForAdmin,
  listCohortsForAdmin,
  loadCohortForAdmin,
  removeCohortMemberForAdmin,
  setJoinLink,
  type AdminCohortSummary,
} from '../lib/cohorts.js';
import { cohortSpendStep } from '../lib/cohort-spend.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import type { ModelProvider } from '../lib/model-provider.js';
import { ADMIN_READ_DOORS, readLedger } from '../lib/read-ledger.js';
import type { TiroClientDeps } from '../lib/tiro-client.js';
import { createAdminBroadcastExtractRoutes } from './admin-broadcast-extract.js';

const uuid = z.string().uuid();
const isTimezone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};
const createAdminCohortSchema = z.object({
  name: z.string().trim().min(1).max(120),
  timezone: z.string().trim().min(1).max(64).refine(isTimezone, 'Unknown timezone'),
}).strict();

const joinLinkSchema = z.object({ open: z.boolean() }).strict();

const addMembersSchema = z.union([
  z.object({
    emails: z
      .array(z.string().trim().min(1).max(320))
      .min(1)
      .max(ADMIN_BULK_ADD_MAX_EMAILS),
  }).strict(),
  z.object({
    profileIds: z
      .array(z.string().trim().min(1).max(64))
      .min(1)
      .max(ADMIN_BULK_ADD_MAX_EMAILS),
  }).strict(),
]);

export interface AdminCohortRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  hubAvailable?: () => boolean;
  cohortsOn?: () => boolean;
  adminAuthorization?: MiddlewareHandler<AuthEnv>;
  extractProvider?: ModelProvider;
  extractTimeoutMs?: number;
  extractTiro?: TiroClientDeps;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const parsed = schema.safeParse(await c.req.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createAdminCohortRoutes(deps: AdminCohortRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const auth = deps.authMiddleware ?? requireAuth;
  const hubAvailable = deps.hubAvailable ?? (() => adminHubAvailable());
  const cohortsOn = deps.cohortsOn ?? (() => cohortsAvailable());
  const adminAuthorization = deps.adminAuthorization ?? requireAdminUser;

  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'private, no-store');
    await next();
  });
  routes.use('*', auth);
  routes.use('*', humanSessionsOnly);
  routes.use('*', async (c, next) => {
    if (!hubAvailable() || !cohortsOn()) return c.json({ error: 'Not found' }, 404);
    await next();
  });
  routes.use('*', adminAuthorization);
  routes.use(
    '*',
    readLedger({
      getDatabase,
      readerOf: (c) => c.get('session').profile.id,
      doors: ADMIN_READ_DOORS,
    }),
  );

  const requireCohort = async (c: Context<AuthEnv>) => {
    const parsed = uuid.safeParse(c.req.param('groupId'));
    if (!parsed.success) return null;
    return loadCohortForAdmin(getDatabase(), parsed.data, c.get('session').profile.id);
  };

  routes.get('/', async (c) => {
    const cohorts = await listCohortsForAdmin(getDatabase(), c.get('session').profile.id), now = new Date();
    /* For whoever runs it, as in the console's roster, but from an answer that names nobody. The programs
       are never late or missing for a line about the month. */
    const spent = await Promise.all(cohorts.map((one) => one.runs ? cohortSpendStep(getDatabase(), one.id, now).catch(() => null) : null));
    return c.json({ cohorts: cohorts.map((one, at) => ({ ...one, spent: spent[at] })) });
  });

  routes.post('/', async (c) => {
    const body = await readBody(c, createAdminCohortSchema);
    if (!body) return c.json({ error: 'Invalid cohort' }, 400);
    const created = await createCohort(getDatabase(), {
      name: body.name,
      timezone: body.timezone,
      ownerProfileId: c.get('session').profile.id,
    });
    const cohort: AdminCohortSummary = {
      id: created.id,
      name: created.name,
      timezone: created.timezone ?? body.timezone,
      joinCode: created.joinCode,
      joinOpen: true,
      people: 0,
      seated: true,
      runs: true,
      createdAt: created.createdAt.toISOString(),
      drafts: 0,
      talks: [],
    };
    return c.json({ cohort }, 201);
  });

  routes.post('/broadcast', async (c) => {
    const body = await readBody(c, broadcastToCohortsSchema);
    if (!body) return c.json({ error: 'Invalid broadcast request', code: 'invalid' }, 400);
    const result = await broadcastToCohorts(getDatabase(), {
      authorProfileId: c.get('session').profile.id,
      requestId: body.requestId,
      groupIds: body.groupIds,
      title: body.title,
      intro: body.intro ?? null,
      groupMomentId: body.groupMomentId ?? null,
      sourceKind: body.sourceKind,
      items: body.items,
      publish: body.publish,
    });
    if (!result.ok) {
      if (result.reason === 'missing_cohorts') {
        return c.json({ error: 'Cohort not found', code: 'missing_cohorts', missing: result.missing }, 404);
      }
      if (result.reason === 'invalid_moment') {
        return c.json({ error: 'Invalid talk for this cohort', code: 'invalid_moment' }, 400);
      }
      return c.json({ error: 'This broadcast was already sent with different details', code: 'already_sent' }, 409);
    }
    return c.json(result.data, result.data.replayed ? 200 : 201);
  });

  routes.route(
    '/broadcast',
    createAdminBroadcastExtractRoutes({
      provider: deps.extractProvider,
      timeoutMs: deps.extractTimeoutMs,
      tiro: deps.extractTiro,
    }),
  );

  /* Close one program's link, or open it again. Everybody in it stays. */
  routes.put('/:groupId/join-link', async (c) => {
    const cohort = await requireCohort(c);
    if (!cohort) return c.json({ error: 'Cohort not found' }, 404);
    const body = await readBody(c, joinLinkSchema);
    if (!body) return c.json({ error: 'Invalid join link' }, 400);
    const said = await setJoinLink(getDatabase(), cohort.id, body.open);
    return said ? c.json(said) : c.json({ error: 'Cohort not found' }, 404);
  });

  /* Temporary SNU one-time manual & bulk member placement (existing accounts only).
     Requires the calling admin to hold a seat in the cohort so every read of named
     people is recorded in the read ledger before the response leaves. */
  routes.get('/:groupId/members', async (c) => {
    const cohort = await requireCohort(c);
    if (!cohort) return c.json({ error: 'Cohort not found' }, 404);
    if (!cohort.seated) {
      return c.json({ error: 'Join this program first so member reads are recorded', code: 'seat_required' }, 403);
    }
    const members = await listCohortMembersForAdmin(getDatabase(), cohort.id);
    return c.json({ cohort, members });
  });

  routes.post('/:groupId/members', async (c) => {
    const cohort = await requireCohort(c);
    if (!cohort) return c.json({ error: 'Cohort not found' }, 404);
    if (!cohort.seated) {
      return c.json({ error: 'Join this program first so member reads are recorded', code: 'seat_required' }, 403);
    }
    const body = await readBody(c, addMembersSchema);
    if (!body) return c.json({ error: 'Invalid member list', code: 'invalid' }, 400);
    const result = 'profileIds' in body
      ? await addCohortMembersByProfileIds(getDatabase(), {
          groupId: cohort.id,
          profileIds: body.profileIds,
        })
      : await addCohortMembersByEmail(getDatabase(), {
          groupId: cohort.id,
          emails: body.emails,
        });
    if (!result) return c.json({ error: 'Cohort not found' }, 404);
    if (result.added.length === 0 && result.alreadyIn.length === 0 && result.notFound.length === 0) {
      return c.json(
        {
          error: 'profileIds' in body ? 'No valid profile ids' : 'No valid email addresses',
          code: 'invalid',
          invalid: result.invalid,
        },
        400,
      );
    }
    return c.json(result);
  });

  routes.delete('/:groupId/members/:profileId', async (c) => {
    const cohort = await requireCohort(c);
    const profileId = uuid.safeParse(c.req.param('profileId'));
    if (!cohort || !profileId.success) return c.json({ error: 'Member not found' }, 404);
    if (!cohort.seated) {
      return c.json({ error: 'Join this program first so member reads are recorded', code: 'seat_required' }, 403);
    }
    const removed = await removeCohortMemberForAdmin(getDatabase(), {
      groupId: cohort.id,
      profileId: profileId.data,
    });
    if (!removed.ok) {
      if (removed.reason === 'owner') {
        return c.json({ error: 'Cannot remove the program owner', code: 'owner' }, 409);
      }
      return c.json({ error: 'Member not found' }, 404);
    }
    return c.json({ removed: true, people: removed.people });
  });

  routes.get('/:groupId/lists', async (c) => {
    const cohort = await requireCohort(c);
    if (!cohort) return c.json({ error: 'Cohort not found' }, 404);
    const lists = await listAuthoredLists(getDatabase(), { groupId: cohort.id, adminProfileId: c.get('session').profile.id });
    return c.json({ cohort, lists });
  });

  routes.post('/:groupId/lists', async (c) => {
    const cohort = await requireCohort(c);
    if (!cohort) return c.json({ error: 'Cohort not found' }, 404);
    const body = await readBody(c, createBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list' }, 400);
    const created = await createBroadcastList(getDatabase(), {
      target: { groupId: cohort.id, adminProfileId: c.get('session').profile.id },
      authorProfileId: c.get('session').profile.id,
      title: body.title,
      intro: body.intro ?? null,
      groupMomentId: body.groupMomentId ?? null,
      sourceKind: body.sourceKind,
      items: body.items,
    });
    if (!created.ok) return c.json({ error: created.reason === 'invalid_moment' ? 'Invalid talk for this cohort' : 'The speaker did not say this in the talk', code: created.reason }, 400);
    return c.json({ list: created.list }, 201);
  });

  routes.put('/:groupId/lists/:listId', async (c) => {
    const cohort = await requireCohort(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!cohort || !listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, updateBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list update' }, 400);
    const updated = await updateBroadcastList(getDatabase(), {
      target: { groupId: cohort.id, adminProfileId: c.get('session').profile.id },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
      title: body.title,
      intro: body.intro,
      groupMomentId: body.groupMomentId,
      items: body.items,
      speakerYes: body.speakerYes,
      speakerSelf: body.speakerSelf,
    });
    if (!updated.ok) {
      if (updated.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      if (updated.reason === 'conflict' || updated.reason === 'archived') {
        return c.json(
          { error: updated.reason === 'archived' ? 'List has been taken down' : 'List has changed', code: updated.reason },
          409,
        );
      }
      if (updated.reason === 'speaker_self') return c.json({ error: 'Nobody has said the speaker said this', code: 'speaker_self' }, 409);
      if (updated.reason === 'speaker_yes') return c.json({ error: 'The speaker has not said yes to this', code: 'speaker_yes' }, 409);
      return c.json({ error: 'Invalid list update', code: updated.reason }, 400);
    }
    return c.json({ list: updated.list });
  });

  routes.post('/:groupId/lists/:listId/publish', async (c) => {
    const cohort = await requireCohort(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!cohort || !listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, publishBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid publish request' }, 400);
    const result = await publishBroadcastList(getDatabase(), {
      target: { groupId: cohort.id, adminProfileId: c.get('session').profile.id },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
      speakerYes: body.speakerYes,
      speakerSelf: body.speakerSelf,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      if (result.reason === 'empty_list') {
        return c.json({ error: 'Add at least one item before publishing', code: 'empty_list' }, 400);
      }
      return c.json({ error: 'List cannot be published in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  routes.post('/:groupId/lists/:listId/archive', async (c) => {
    const cohort = await requireCohort(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!cohort || !listId.success) return c.json({ error: 'List not found' }, 404);
    const body = await readBody(c, revisionActionSchema);
    if (!body) return c.json({ error: 'Invalid take-down request' }, 400);
    const result = await archiveBroadcastList(getDatabase(), {
      target: { groupId: cohort.id, adminProfileId: c.get('session').profile.id },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json({ error: 'List not found' }, 404);
      return c.json({ error: 'List cannot be taken down in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  return routes;
}
