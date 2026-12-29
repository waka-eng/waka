/**
 * Shared lists of quotes and links published to cohorts
 * (goal `broadcast-lists`).
 *
 * Security & privacy invariants:
 * - Cohort lists (`audience = 'cohort'`) require `WAKA_COHORTS=1` and an
 *   active seat in `group_id`. Drafts, archived lists, global (`everyone`)
 *   rows, and unseated cohort lists return null so callers respond 404 without
 *   confirming existence.
 * - Authoring callers bind `groupId` from the route context — never from the
 *   request body.
 * - Counts count distinct profiles excluding `created_by_profile_id` and
 *   program owners (`group_members.role = 'owner'`), passing through
 *   `heldBack()` from `lib/outcomes-report.ts` (floor of 5).
 * - Never returns `createdByProfileId` or any reader/saver profile id.
 */
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';

import {
  broadcastItemDismissals,
  broadcastItemSaves,
  broadcastItems,
  broadcastListReads,
  broadcastLists,
  groupInspirations,
  groupMembers,
  groupMoments,
  groups,
  reflections,
  type BroadcastAudience,
  type BroadcastItemKind,
  type BroadcastSourceKind,
  type BroadcastStatus,
} from '../db/index.js';
import type { getDb } from './db.js';
import { heldBack } from './outcomes-report.js';
import { readWhoElseEach, type WhoElsePerson } from './who-else.js';

type Db = ReturnType<typeof getDb>;
type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;

export const BROADCAST_MAX_ITEMS = 50;
export const BROADCAST_LIST_LIMIT = 80;

/** Dedicated production-safe gate for the /admin hub (distinct from WAKA_ENABLE_ADMIN_ROUTES). */
export function adminHubAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_ADMIN_HUB === '1';
}

/**
 * Deterministic UUIDv5-shaped idempotency key for saving a list item,
 * matching `harvestSaveRequestId` in `routes/harvest.ts`.
 * Keyed on `(itemId, revision, times)` so editing an item or deleting and
 * re-saving produces a fresh save request without 409/410 collisions.
 * Keep identical to `listSaveRequestId` in `packages/web/src/lib/broadcast-lists.ts`.
 */
export function listSaveRequestId(itemId: string, revision: number, times: number): string {
  const hex = createHash('sha256')
    .update(`list-save\n${itemId.toLowerCase()}\n${revision}\n${times}`)
    .digest('hex');
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const uuidSchema = z.string().uuid();
const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !/\s/.test(value);
    } catch {
      return false;
    }
  }, 'URL must be a valid http or https address');

const trimOptional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

export const broadcastItemInputSchema = z
  .object({
    id: uuidSchema.optional(),
    kind: z.enum(['text', 'link']).default('text'),
    body: z.string().trim().min(1).max(2000),
    secondaryText: trimOptional(2000),
    attribution: trimOptional(160),
    url: httpUrlSchema.nullable().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.kind === 'link' && !item.url) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'A link item requires a valid http(s) URL' });
    }
    if (item.kind === 'text' && item.url) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'A text item may not carry a URL' });
    }
  });

export type BroadcastItemInput = z.infer<typeof broadcastItemInputSchema>;

export const createBroadcastListSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    intro: trimOptional(400),
    groupMomentId: uuidSchema.nullable().optional(),
    sourceKind: z.enum(['manual', 'tiro', 'captain', 'external']).optional(),
    items: z.array(broadcastItemInputSchema).max(BROADCAST_MAX_ITEMS).optional(),
  })
  .strict();

export const updateBroadcastListSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
    title: z.string().trim().min(1).max(160),
    intro: trimOptional(400),
    groupMomentId: uuidSchema.nullable().optional(),
    items: z.array(broadcastItemInputSchema).max(BROADCAST_MAX_ITEMS),
  })
  .strict();

export const revisionActionSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
  })
  .strict();

export interface ReaderBroadcastItem {
  id: string;
  position: number;
  kind: BroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  /** Non-null while this item's saved copy still exists in the reader's archive. */
  saved: {
    inspirationId: string;
    itemRevision: number;
    times: number;
    savedAt: string;
    /** True when this cohort list save is currently placed in the list's cohort. */
    inCohort: boolean;
    /** Classmates who also placed similar saves; populated ONLY when `inCohort` is true. */
    whoElse: WhoElsePerson[];
    /** Reader's latest non-skipped "Add a line" reflection on this save, if any. */
    reflection: string | null;
  } | null;
  /** Number of previous saves of this item (even if later deleted); next save uses `saveTimes + 1`. */
  saveTimes: number;
  /** Non-null when the reader passed/archived this item without saving. */
  dismissedAt: string | null;
}

export interface ReaderBroadcastFeedItem {
  id: string;
  listId: string;
  listTitle: string;
  groupId: string;
  groupName: string;
  position: number;
  kind: BroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  saveTimes: number;
  publishedAt: string;
  dismissedAt: string | null;
}

export interface ReaderBroadcastFeed {
  shared: ReaderBroadcastFeedItem[];
  archived: ReaderBroadcastFeedItem[];
}

export interface ReaderBroadcastListSummary {
  id: string;
  audience: BroadcastAudience;
  groupId: string | null;
  groupName: string | null;
  groupMomentId: string | null;
  momentTitle: string | null;
  title: string;
  intro: string | null;
  revision: number;
  publishedAt: string;
  preview: string | null;
  itemCount: number;
  isNew: boolean;
  cueEligible: boolean;
  openedAt: string | null;
}

export interface ReaderBroadcastListDetail extends ReaderBroadcastListSummary {
  items: ReaderBroadcastItem[];
}

export interface AuthoredBroadcastItem {
  id: string;
  position: number;
  kind: BroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  /** Distinct non-author savers, held back (null) when between 1 and 4. */
  savers: number | null;
}

export interface AuthoredBroadcastList {
  id: string;
  audience: BroadcastAudience;
  groupId: string | null;
  groupMomentId: string | null;
  momentTitle: string | null;
  title: string;
  intro: string | null;
  status: BroadcastStatus;
  sourceKind: BroadcastSourceKind;
  revision: number;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  counts: {
    /** Distinct non-author openers, held back (null) when between 1 and 4. */
    openers: number | null;
    /** Distinct non-author savers across items, held back (null) when between 1 and 4. */
    savers: number | null;
  };
  items: AuthoredBroadcastItem[];
}

export interface AuthorTarget {
  groupId: string;
}

async function listSeatedCohorts(db: Db, profileId: string) {
  const seats = await db
    .select({
      groupId: groupMembers.groupId,
      groupName: groups.name,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort')));
  return new Map(seats.map((s) => [s.groupId, s]));
}

function computeListReadSignals(input: {
  profileId: string;
  createdByProfileId: string | null;
  updatedAt: Date;
  firstOpenedAt: Date | null;
  cueDismissedAt: Date | null;
}): { isNew: boolean; cueEligible: boolean } {
  /* Authors already know about the list they published. */
  if (input.createdByProfileId === input.profileId) {
    return { isNew: false, cueEligible: false };
  }
  if (input.firstOpenedAt !== null) {
    /* Re-light the quiet dot if the list was updated after the reader last opened it;
       never re-trigger the Home banner cue for an edit. */
    return { isNew: input.updatedAt.getTime() > input.firstOpenedAt.getTime(), cueEligible: false };
  }
  /* Cohort lists stay unread for late joiners (e.g. scanning a code at the opening talk). */
  return {
    isNew: true,
    cueEligible: input.cueDismissedAt === null,
  };
}

/**
 * All published cohort lists readable by `profileId` for cohorts `profileId`
 * currently sits in when `cohortsOn`. Global (`everyone`) rows are never served.
 */
export async function readListsForProfile(
  db: Db,
  input: { profileId: string; cohortsOn: boolean },
): Promise<ReaderBroadcastListSummary[]> {
  if (!input.cohortsOn) return [];
  const seatByGroup = await listSeatedCohorts(db, input.profileId);
  const cohortIds = [...seatByGroup.keys()];
  if (!cohortIds.length) return [];

  const rows = await db
    .select({
      id: broadcastLists.id,
      audience: broadcastLists.audience,
      groupId: broadcastLists.groupId,
      groupMomentId: broadcastLists.groupMomentId,
      createdByProfileId: broadcastLists.createdByProfileId,
      momentTitle: groupMoments.title,
      title: broadcastLists.title,
      intro: broadcastLists.intro,
      revision: broadcastLists.revision,
      publishedAt: broadcastLists.publishedAt,
      updatedAt: broadcastLists.updatedAt,
      firstOpenedAt: broadcastListReads.firstOpenedAt,
      cueDismissedAt: broadcastListReads.cueDismissedAt,
    })
    .from(broadcastLists)
    .leftJoin(groupMoments, and(eq(groupMoments.id, broadcastLists.groupMomentId), eq(groupMoments.groupId, broadcastLists.groupId)))
    .leftJoin(
      broadcastListReads,
      and(eq(broadcastListReads.listId, broadcastLists.id), eq(broadcastListReads.profileId, input.profileId)),
    )
    .where(
      and(
        eq(broadcastLists.status, 'published'),
        isNotNull(broadcastLists.publishedAt),
        eq(broadcastLists.audience, 'cohort'),
        inArray(broadcastLists.groupId, cohortIds),
      ),
    )
    .orderBy(desc(broadcastLists.publishedAt), asc(broadcastLists.id))
    .limit(BROADCAST_LIST_LIMIT);

  if (!rows.length) return [];

  const listIds = rows.map((row) => row.id);
  const activeItems = await db
    .select({
      listId: broadcastItems.listId,
      body: broadcastItems.body,
      position: broadcastItems.position,
    })
    .from(broadcastItems)
    .where(and(inArray(broadcastItems.listId, listIds), isNull(broadcastItems.removedAt)))
    .orderBy(asc(broadcastItems.listId), asc(broadcastItems.position), asc(broadcastItems.id));

  const previewByList = new Map<string, string>();
  const countByList = new Map<string, number>();
  for (const item of activeItems) {
    if (!previewByList.has(item.listId)) previewByList.set(item.listId, item.body);
    countByList.set(item.listId, (countByList.get(item.listId) ?? 0) + 1);
  }

  return rows.map((row) => {
    const publishedAt = row.publishedAt!;
    const seat = row.groupId ? seatByGroup.get(row.groupId) : null;
    const { isNew, cueEligible } = computeListReadSignals({
      profileId: input.profileId,
      createdByProfileId: row.createdByProfileId,
      updatedAt: row.updatedAt,
      firstOpenedAt: row.firstOpenedAt,
      cueDismissedAt: row.cueDismissedAt,
    });
    return {
      id: row.id,
      audience: row.audience,
      groupId: row.groupId,
      groupName: seat?.groupName ?? null,
      groupMomentId: row.groupMomentId,
      momentTitle: row.momentTitle ?? null,
      title: row.title,
      intro: row.intro,
      revision: row.revision,
      publishedAt: publishedAt.toISOString(),
      preview: previewByList.get(row.id) ?? null,
      itemCount: countByList.get(row.id) ?? 0,
      isNew,
      cueEligible,
      openedAt: row.firstOpenedAt?.toISOString() ?? null,
    };
  });
}

/**
 * Single published cohort list with its active items and the reader's save state
 * (including batched cohort placement, whoElse for placed saves, and latest
 * reflection line so the reader never fans out per-card HTTP requests).
 * Returns null if draft, archived, global, missing, or cohort seat absent.
 */
export async function readListDetailForProfile(
  db: Db,
  input: { profileId: string; listId: string; cohortsOn: boolean },
): Promise<ReaderBroadcastListDetail | null> {
  if (!input.cohortsOn) return null;
  const seatByGroup = await listSeatedCohorts(db, input.profileId);

  const [row] = await db
    .select({
      id: broadcastLists.id,
      audience: broadcastLists.audience,
      groupId: broadcastLists.groupId,
      groupMomentId: broadcastLists.groupMomentId,
      createdByProfileId: broadcastLists.createdByProfileId,
      momentTitle: groupMoments.title,
      title: broadcastLists.title,
      intro: broadcastLists.intro,
      revision: broadcastLists.revision,
      publishedAt: broadcastLists.publishedAt,
      updatedAt: broadcastLists.updatedAt,
      firstOpenedAt: broadcastListReads.firstOpenedAt,
      cueDismissedAt: broadcastListReads.cueDismissedAt,
    })
    .from(broadcastLists)
    .leftJoin(groupMoments, and(eq(groupMoments.id, broadcastLists.groupMomentId), eq(groupMoments.groupId, broadcastLists.groupId)))
    .leftJoin(
      broadcastListReads,
      and(eq(broadcastListReads.listId, broadcastLists.id), eq(broadcastListReads.profileId, input.profileId)),
    )
    .where(
      and(
        eq(broadcastLists.id, input.listId),
        eq(broadcastLists.audience, 'cohort'),
        eq(broadcastLists.status, 'published'),
        isNotNull(broadcastLists.publishedAt),
      ),
    )
    .limit(1);

  if (!row || !row.groupId || !seatByGroup.has(row.groupId)) return null;

  const itemRows = await db
    .select({
      id: broadcastItems.id,
      position: broadcastItems.position,
      kind: broadcastItems.kind,
      body: broadcastItems.body,
      secondaryText: broadcastItems.secondaryText,
      attribution: broadcastItems.attribution,
      url: broadcastItems.url,
      revision: broadcastItems.revision,
      inspirationId: broadcastItemSaves.inspirationId,
      itemRevision: broadcastItemSaves.itemRevision,
      times: broadcastItemSaves.times,
      savedAt: broadcastItemSaves.savedAt,
      dismissedAt: broadcastItemDismissals.dismissedAt,
    })
    .from(broadcastItems)
    .leftJoin(
      broadcastItemSaves,
      and(eq(broadcastItemSaves.itemId, broadcastItems.id), eq(broadcastItemSaves.profileId, input.profileId)),
    )
    .leftJoin(
      broadcastItemDismissals,
      and(eq(broadcastItemDismissals.itemId, broadcastItems.id), eq(broadcastItemDismissals.profileId, input.profileId)),
    )
    .where(and(eq(broadcastItems.listId, row.id), isNull(broadcastItems.removedAt)))
    .orderBy(asc(broadcastItems.position), asc(broadcastItems.id));

  const savedInspirationIds = itemRows
    .map((item) => item.inspirationId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  const placedIds = new Set<string>();
  const reflectionByInsp = new Map<string, string>();
  let whoElseByInsp = new Map<string, WhoElsePerson[]>();

  if (savedInspirationIds.length > 0) {
    const [placementRows, reflectionRows] = await Promise.all([
      db
        .select({ inspirationId: groupInspirations.inspirationId })
        .from(groupInspirations)
        .where(
          and(
            eq(groupInspirations.groupId, row.groupId),
            eq(groupInspirations.profileId, input.profileId),
            inArray(groupInspirations.inspirationId, savedInspirationIds),
          ),
        ),
      db
        .select({
          inspirationId: reflections.inspirationId,
          answer: reflections.answer,
        })
        .from(reflections)
        .where(
          and(
            eq(reflections.profileId, input.profileId),
            inArray(reflections.inspirationId, savedInspirationIds),
            eq(reflections.skipped, false),
            isNotNull(reflections.answer),
          ),
        )
        .orderBy(desc(reflections.createdAt), desc(reflections.id)),
    ]);

    for (const p of placementRows) placedIds.add(p.inspirationId);
    for (const r of reflectionRows) {
      if (!reflectionByInsp.has(r.inspirationId) && r.answer?.trim()) {
        reflectionByInsp.set(r.inspirationId, r.answer.trim());
      }
    }

    if (placedIds.size > 0) {
      whoElseByInsp = await readWhoElseEach(db, {
        inspirationIds: [...placedIds],
        profileId: input.profileId,
        groupId: row.groupId,
      });
    }
  }

  const publishedAt = row.publishedAt!;
  const seat = seatByGroup.get(row.groupId)!;
  const { isNew, cueEligible } = computeListReadSignals({
    profileId: input.profileId,
    createdByProfileId: row.createdByProfileId,
    updatedAt: row.updatedAt,
    firstOpenedAt: row.firstOpenedAt,
    cueDismissedAt: row.cueDismissedAt,
  });

  return {
    id: row.id,
    audience: row.audience,
    groupId: row.groupId,
    groupName: seat.groupName,
    groupMomentId: row.groupMomentId,
    momentTitle: row.momentTitle ?? null,
    title: row.title,
    intro: row.intro,
    revision: row.revision,
    publishedAt: publishedAt.toISOString(),
    preview: itemRows[0]?.body ?? null,
    itemCount: itemRows.length,
    isNew,
    cueEligible,
    openedAt: row.firstOpenedAt?.toISOString() ?? null,
    items: itemRows.map((item) => {
      const inCohort = item.inspirationId ? placedIds.has(item.inspirationId) : false;
      return {
        id: item.id,
        position: item.position,
        kind: item.kind,
        body: item.body,
        secondaryText: item.secondaryText,
        attribution: item.attribution,
        url: item.url,
        revision: item.revision,
        saved: item.inspirationId
          ? {
              inspirationId: item.inspirationId,
              itemRevision: item.itemRevision ?? item.revision,
              times: item.times ?? 1,
              savedAt: (item.savedAt ?? new Date()).toISOString(),
              inCohort,
              whoElse: inCohort ? (whoElseByInsp.get(item.inspirationId) ?? []) : [],
              reflection: reflectionByInsp.get(item.inspirationId) ?? null,
            }
          : null,
        saveTimes: item.times ?? 0,
        dismissedAt: item.dismissedAt ? item.dismissedAt.toISOString() : null,
      };
    }),
  };
}

/**
 * Flat feed of unconfirmed (`shared`) and passed (`archived`) broadcasted items
 * across all cohorts `profileId` currently sits in. Items already promoted into
 * a live personal inspiration are excluded (they live in Saved).
 */
export async function readBroadcastFeedForProfile(
  db: Db,
  input: { profileId: string; cohortsOn: boolean },
): Promise<ReaderBroadcastFeed> {
  if (!input.cohortsOn) return { shared: [], archived: [] };
  const seatByGroup = await listSeatedCohorts(db, input.profileId);
  const cohortIds = [...seatByGroup.keys()];
  if (!cohortIds.length) return { shared: [], archived: [] };

  const rows = await db
    .select({
      id: broadcastItems.id,
      listId: broadcastLists.id,
      listTitle: broadcastLists.title,
      groupId: broadcastLists.groupId,
      position: broadcastItems.position,
      kind: broadcastItems.kind,
      body: broadcastItems.body,
      secondaryText: broadcastItems.secondaryText,
      attribution: broadcastItems.attribution,
      url: broadcastItems.url,
      revision: broadcastItems.revision,
      publishedAt: broadcastLists.publishedAt,
      inspirationId: broadcastItemSaves.inspirationId,
      times: broadcastItemSaves.times,
      dismissedAt: broadcastItemDismissals.dismissedAt,
    })
    .from(broadcastItems)
    .innerJoin(broadcastLists, eq(broadcastLists.id, broadcastItems.listId))
    .leftJoin(
      broadcastItemSaves,
      and(eq(broadcastItemSaves.itemId, broadcastItems.id), eq(broadcastItemSaves.profileId, input.profileId)),
    )
    .leftJoin(
      broadcastItemDismissals,
      and(eq(broadcastItemDismissals.itemId, broadcastItems.id), eq(broadcastItemDismissals.profileId, input.profileId)),
    )
    .where(
      and(
        eq(broadcastLists.status, 'published'),
        isNotNull(broadcastLists.publishedAt),
        eq(broadcastLists.audience, 'cohort'),
        inArray(broadcastLists.groupId, cohortIds),
        isNull(broadcastItems.removedAt),
      ),
    )
    .orderBy(desc(broadcastLists.publishedAt), asc(broadcastItems.position), asc(broadcastItems.id));

  const shared: ReaderBroadcastFeedItem[] = [];
  const archived: ReaderBroadcastFeedItem[] = [];
  for (const row of rows) {
    if (!row.groupId || !row.publishedAt) continue;
    /* Already promoted into a live saved inspiration — lives in Saved. */
    if (row.inspirationId) continue;
    const seat = seatByGroup.get(row.groupId);
    if (!seat) continue;
    const entry: ReaderBroadcastFeedItem = {
      id: row.id,
      listId: row.listId,
      listTitle: row.listTitle,
      groupId: row.groupId,
      groupName: seat.groupName,
      position: row.position,
      kind: row.kind,
      body: row.body,
      secondaryText: row.secondaryText,
      attribution: row.attribution,
      url: row.url,
      revision: row.revision,
      saveTimes: row.times ?? 0,
      publishedAt: row.publishedAt.toISOString(),
      dismissedAt: row.dismissedAt ? row.dismissedAt.toISOString() : null,
    };
    if (row.dismissedAt) archived.push(entry);
    else shared.push(entry);
  }
  archived.sort((a, b) => Date.parse(b.dismissedAt ?? '') - Date.parse(a.dismissedAt ?? ''));
  return { shared, archived };
}

export async function dismissBroadcastItem(
  db: Db,
  input: { profileId: string; itemId: string; cohortsOn: boolean },
): Promise<boolean> {
  const [item] = await db
    .select({ id: broadcastItems.id, listId: broadcastItems.listId, removedAt: broadcastItems.removedAt })
    .from(broadcastItems)
    .where(eq(broadcastItems.id, input.itemId))
    .limit(1);
  if (!item || item.removedAt !== null) return false;
  if (!(await isListReadable(db, { profileId: input.profileId, listId: item.listId, cohortsOn: input.cohortsOn }))) {
    return false;
  }
  const now = new Date();
  await db
    .insert(broadcastItemDismissals)
    .values({ profileId: input.profileId, itemId: input.itemId, dismissedAt: now })
    .onConflictDoUpdate({
      target: [broadcastItemDismissals.profileId, broadcastItemDismissals.itemId],
      set: { dismissedAt: now },
    });
  return true;
}

export async function undismissBroadcastItem(
  db: Db,
  input: { profileId: string; itemId: string; cohortsOn: boolean },
): Promise<boolean> {
  const [item] = await db
    .select({ id: broadcastItems.id, listId: broadcastItems.listId, removedAt: broadcastItems.removedAt })
    .from(broadcastItems)
    .where(eq(broadcastItems.id, input.itemId))
    .limit(1);
  if (!item || item.removedAt !== null) return false;
  if (!(await isListReadable(db, { profileId: input.profileId, listId: item.listId, cohortsOn: input.cohortsOn }))) {
    return false;
  }
  await db
    .delete(broadcastItemDismissals)
    .where(and(eq(broadcastItemDismissals.profileId, input.profileId), eq(broadcastItemDismissals.itemId, input.itemId)));
  return true;
}

async function isListReadable(
  db: Pick<Db, 'select'>,
  input: { profileId: string; listId: string; cohortsOn: boolean },
): Promise<boolean> {
  if (!input.cohortsOn) return false;
  const [list] = await db
    .select({ audience: broadcastLists.audience, groupId: broadcastLists.groupId })
    .from(broadcastLists)
    .where(
      and(
        eq(broadcastLists.id, input.listId),
        eq(broadcastLists.audience, 'cohort'),
        eq(broadcastLists.status, 'published'),
        isNotNull(broadcastLists.publishedAt),
      ),
    )
    .limit(1);
  if (!list || !list.groupId) return false;
  const [seat] = await db
    .select({ profileId: groupMembers.profileId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.groupId, list.groupId), eq(groupMembers.profileId, input.profileId), eq(groups.kind, 'cohort')))
    .limit(1);
  return Boolean(seat);
}

export async function markListOpened(
  db: Db,
  input: { profileId: string; listId: string; cohortsOn: boolean },
): Promise<boolean> {
  if (!(await isListReadable(db, input))) return false;
  const now = new Date();
  /* Advances opened timestamp on re-open so an edited list's unread dot clears cleanly. */
  await db
    .insert(broadcastListReads)
    .values({ profileId: input.profileId, listId: input.listId, firstOpenedAt: now })
    .onConflictDoUpdate({
      target: [broadcastListReads.profileId, broadcastListReads.listId],
      set: { firstOpenedAt: sql`GREATEST(COALESCE(${broadcastListReads.firstOpenedAt}, ${now.toISOString()}::timestamptz), ${now.toISOString()}::timestamptz)` },
    });
  return true;
}

export async function dismissListCue(
  db: Db,
  input: { profileId: string; listId: string; cohortsOn: boolean },
): Promise<boolean> {
  if (!(await isListReadable(db, input))) return false;
  const now = new Date();
  /* Dismiss ALL currently cue-eligible lists together so Home cues never drip one per visit. */
  const readable = await readListsForProfile(db, { profileId: input.profileId, cohortsOn: input.cohortsOn });
  const idsToDismiss = new Set<string>([input.listId]);
  for (const row of readable) {
    if (row.cueEligible) idsToDismiss.add(row.id);
  }
  await db
    .insert(broadcastListReads)
    .values([...idsToDismiss].map((listId) => ({ profileId: input.profileId, listId, cueDismissedAt: now })))
    .onConflictDoUpdate({
      target: [broadcastListReads.profileId, broadcastListReads.listId],
      set: { cueDismissedAt: sql`COALESCE(${broadcastListReads.cueDismissedAt}, ${now.toISOString()}::timestamptz)` },
    });
  return true;
}

/**
 * Called inside `POST /api/inspirations` transaction when `fromList` is present.
 * Links `(profileId, itemId) -> inspirationId` with `times + 1` ONLY if the
 * item is still readable by this profile; otherwise returns quietly so the
 * person's save still succeeds even if access was lost offline.
 */
export async function recordBroadcastItemSaveInTx(
  tx: Tx,
  input: {
    profileId: string;
    inspirationId: string;
    itemId: string;
    revision: number;
    cohortsOn: boolean;
    now: Date;
  },
): Promise<boolean> {
  const [item] = await tx
    .select({
      id: broadcastItems.id,
      listId: broadcastItems.listId,
      removedAt: broadcastItems.removedAt,
    })
    .from(broadcastItems)
    .where(eq(broadcastItems.id, input.itemId))
    .limit(1);
  if (!item || item.removedAt !== null) return false;
  if (!(await isListReadable(tx, { profileId: input.profileId, listId: item.listId, cohortsOn: input.cohortsOn }))) {
    return false;
  }
  await tx
    .insert(broadcastItemSaves)
    .values({
      profileId: input.profileId,
      itemId: input.itemId,
      inspirationId: input.inspirationId,
      itemRevision: input.revision,
      times: 1,
      savedAt: input.now,
    })
    .onConflictDoUpdate({
      target: [broadcastItemSaves.profileId, broadcastItemSaves.itemId],
      set: {
        inspirationId: input.inspirationId,
        itemRevision: input.revision,
        times: sql`${broadcastItemSaves.times} + 1`,
        savedAt: input.now,
      },
    });
  /* Promoting an archived item into Saved clears its passed/archived marker. */
  await tx
    .delete(broadcastItemDismissals)
    .where(and(eq(broadcastItemDismissals.profileId, input.profileId), eq(broadcastItemDismissals.itemId, input.itemId)));
  return true;
}

/* ═══ AUTHORING (shared by /api/admin/cohorts/:groupId/lists & /api/groups/:groupId/lists) ═══ */

function targetFilter(target: AuthorTarget) {
  return and(eq(broadcastLists.audience, 'cohort'), eq(broadcastLists.groupId, target.groupId));
}

async function checkMomentForTarget(
  tx: Pick<Db, 'select'>,
  target: AuthorTarget,
  groupMomentId: string | null | undefined,
): Promise<boolean> {
  if (!groupMomentId) return true;
  const [moment] = await tx
    .select({ id: groupMoments.id })
    .from(groupMoments)
    .where(and(eq(groupMoments.id, groupMomentId), eq(groupMoments.groupId, target.groupId)))
    .limit(1);
  return Boolean(moment);
}

async function hydrateAuthoredLists(db: Db, target: AuthorTarget, listId?: string): Promise<AuthoredBroadcastList[]> {
  const rows = await db
    .select({
      id: broadcastLists.id,
      audience: broadcastLists.audience,
      groupId: broadcastLists.groupId,
      groupMomentId: broadcastLists.groupMomentId,
      momentTitle: groupMoments.title,
      createdByProfileId: broadcastLists.createdByProfileId,
      title: broadcastLists.title,
      intro: broadcastLists.intro,
      status: broadcastLists.status,
      sourceKind: broadcastLists.sourceKind,
      revision: broadcastLists.revision,
      publishedAt: broadcastLists.publishedAt,
      archivedAt: broadcastLists.archivedAt,
      createdAt: broadcastLists.createdAt,
      updatedAt: broadcastLists.updatedAt,
    })
    .from(broadcastLists)
    .leftJoin(groupMoments, and(eq(groupMoments.id, broadcastLists.groupMomentId), eq(groupMoments.groupId, broadcastLists.groupId)))
    .where(listId ? and(targetFilter(target), eq(broadcastLists.id, listId)) : targetFilter(target))
    .orderBy(desc(broadcastLists.createdAt), desc(broadcastLists.id))
    .limit(BROADCAST_LIST_LIMIT);

  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const authorByList = new Map(rows.map((row) => [row.id, row.createdByProfileId]));

  /* Program owners are excluded from reader counts just like the list's own author,
     so an owner inspecting an admin-published list never counts as a student. */
  const ownerRows = await db
    .select({ profileId: groupMembers.profileId })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, target.groupId), eq(groupMembers.role, 'owner')));
  const ownerIds = new Set(ownerRows.map((r) => r.profileId));

  const itemRows = await db
    .select({
      id: broadcastItems.id,
      listId: broadcastItems.listId,
      position: broadcastItems.position,
      kind: broadcastItems.kind,
      body: broadcastItems.body,
      secondaryText: broadcastItems.secondaryText,
      attribution: broadcastItems.attribution,
      url: broadcastItems.url,
      revision: broadcastItems.revision,
    })
    .from(broadcastItems)
    .where(and(inArray(broadcastItems.listId, ids), isNull(broadcastItems.removedAt)))
    .orderBy(asc(broadcastItems.listId), asc(broadcastItems.position), asc(broadcastItems.id));

  /* Distinct openers per list, excluding the list author and program owners. */
  const readRows = await db
    .select({ listId: broadcastListReads.listId, profileId: broadcastListReads.profileId })
    .from(broadcastListReads)
    .where(and(inArray(broadcastListReads.listId, ids), isNotNull(broadcastListReads.firstOpenedAt)));

  const openersByList = new Map<string, Set<string>>();
  for (const row of readRows) {
    if (authorByList.get(row.listId) === row.profileId || ownerIds.has(row.profileId)) continue;
    const set = openersByList.get(row.listId) ?? new Set<string>();
    set.add(row.profileId);
    openersByList.set(row.listId, set);
  }

  /* Distinct savers per list and per item, excluding the list author and program owners. */
  const saveRows = await db
    .select({
      listId: broadcastItems.listId,
      itemId: broadcastItemSaves.itemId,
      profileId: broadcastItemSaves.profileId,
    })
    .from(broadcastItemSaves)
    .innerJoin(broadcastItems, eq(broadcastItems.id, broadcastItemSaves.itemId))
    .where(inArray(broadcastItems.listId, ids));

  const saversByList = new Map<string, Set<string>>();
  const saversByItem = new Map<string, Set<string>>();
  for (const row of saveRows) {
    if (authorByList.get(row.listId) === row.profileId || ownerIds.has(row.profileId)) continue;
    const lset = saversByList.get(row.listId) ?? new Set<string>();
    lset.add(row.profileId);
    saversByList.set(row.listId, lset);
    const iset = saversByItem.get(row.itemId) ?? new Set<string>();
    iset.add(row.profileId);
    saversByItem.set(row.itemId, iset);
  }

  const itemsByList = new Map<string, AuthoredBroadcastItem[]>();
  for (const item of itemRows) {
    const arr = itemsByList.get(item.listId) ?? [];
    arr.push({
      id: item.id,
      position: item.position,
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText,
      attribution: item.attribution,
      url: item.url,
      revision: item.revision,
      savers: heldBack(saversByItem.get(item.id)?.size ?? 0),
    });
    itemsByList.set(item.listId, arr);
  }

  return rows.map((row) => ({
    id: row.id,
    audience: row.audience,
    groupId: row.groupId,
    groupMomentId: row.groupMomentId,
    momentTitle: row.momentTitle ?? null,
    title: row.title,
    intro: row.intro,
    status: row.status,
    sourceKind: row.sourceKind,
    revision: row.revision,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    counts: {
      openers: heldBack(openersByList.get(row.id)?.size ?? 0),
      savers: heldBack(saversByList.get(row.id)?.size ?? 0),
    },
    items: itemsByList.get(row.id) ?? [],
  }));
}

export async function listAuthoredLists(db: Db, target: AuthorTarget): Promise<AuthoredBroadcastList[]> {
  return hydrateAuthoredLists(db, target);
}

export async function createBroadcastList(
  db: Db,
  input: {
    target: AuthorTarget;
    authorProfileId: string;
    title: string;
    intro?: string | null;
    groupMomentId?: string | null;
    sourceKind?: BroadcastSourceKind;
    items?: BroadcastItemInput[];
  },
): Promise<{ ok: true; list: AuthoredBroadcastList } | { ok: false; reason: 'invalid_moment' }> {
  const momentId = input.groupMomentId ?? null;
  const createdId = await db.transaction(async (tx) => {
    if (!(await checkMomentForTarget(tx, input.target, momentId))) return null;
    const now = new Date();
    const [inserted] = await tx
      .insert(broadcastLists)
      .values({
        audience: 'cohort',
        groupId: input.target.groupId,
        groupMomentId: momentId,
        createdByProfileId: input.authorProfileId,
        title: input.title,
        intro: input.intro ?? null,
        status: 'draft',
        sourceKind: input.sourceKind ?? 'manual',
        revision: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: broadcastLists.id });
    const listId = inserted!.id;
    const items = input.items ?? [];
    if (items.length) {
      await tx.insert(broadcastItems).values(
        items.map((item, position) => ({
          listId,
          position,
          kind: item.kind,
          body: item.body,
          secondaryText: item.secondaryText ?? null,
          attribution: item.attribution ?? null,
          url: item.kind === 'link' ? item.url ?? null : null,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }
    return listId;
  });

  if (!createdId) return { ok: false, reason: 'invalid_moment' };
  const [list] = await hydrateAuthoredLists(db, input.target, createdId);
  return { ok: true, list: list! };
}

export async function updateBroadcastList(
  db: Db,
  input: {
    target: AuthorTarget;
    listId: string;
    expectedRevision: number;
    title: string;
    intro?: string | null;
    groupMomentId?: string | null;
    items: BroadcastItemInput[];
  },
): Promise<
  | { ok: true; list: AuthoredBroadcastList }
  | { ok: false; reason: 'not_found' | 'conflict' | 'archived' | 'invalid_moment' | 'unknown_item' | 'empty_published' }
> {
  const outcome = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(broadcastLists)
      .where(and(targetFilter(input.target), eq(broadcastLists.id, input.listId)))
      .for('update');
    if (!current) return 'not_found' as const;
    if (current.status === 'archived') return 'archived' as const;
    if (current.revision !== input.expectedRevision) return 'conflict' as const;
    if (current.status === 'published' && input.items.length === 0) return 'empty_published' as const;

    const momentId = input.groupMomentId === undefined ? current.groupMomentId : input.groupMomentId;
    if (!(await checkMomentForTarget(tx, input.target, momentId))) return 'invalid_moment' as const;

    const existing = await tx
      .select()
      .from(broadcastItems)
      .where(and(eq(broadcastItems.listId, current.id), isNull(broadcastItems.removedAt)));
    const existingById = new Map(existing.map((row) => [row.id, row]));

    const keptIds = new Set<string>();
    for (const item of input.items) {
      if (item.id) {
        if (!existingById.has(item.id) || keptIds.has(item.id)) return 'unknown_item' as const;
        keptIds.add(item.id);
      }
    }

    const now = new Date();
    const removedIds = existing.filter((row) => !keptIds.has(row.id)).map((row) => row.id);
    if (removedIds.length) {
      if (current.status === 'draft') {
        await tx.delete(broadcastItems).where(and(eq(broadcastItems.listId, current.id), inArray(broadcastItems.id, removedIds)));
      } else {
        /* Never hard-delete items after publish: soft-remove so prior saves keep their row. */
        await tx
          .update(broadcastItems)
          .set({ removedAt: now, updatedAt: now })
          .where(and(eq(broadcastItems.listId, current.id), inArray(broadcastItems.id, removedIds)));
      }
    }

    for (let position = 0; position < input.items.length; position += 1) {
      const item = input.items[position]!;
      const nextUrl = item.kind === 'link' ? item.url ?? null : null;
      const nextSecondary = item.secondaryText ?? null;
      const nextAttribution = item.attribution ?? null;

      if (item.id) {
        const prev = existingById.get(item.id)!;
        const contentChanged =
          prev.kind !== item.kind ||
          prev.body !== item.body ||
          prev.secondaryText !== nextSecondary ||
          prev.attribution !== nextAttribution ||
          prev.url !== nextUrl;
        if (contentChanged) {
          await tx
            .update(broadcastItems)
            .set({
              position,
              kind: item.kind,
              body: item.body,
              secondaryText: nextSecondary,
              attribution: nextAttribution,
              url: nextUrl,
              revision: prev.revision + 1,
              updatedAt: now,
            })
            .where(and(eq(broadcastItems.id, prev.id), eq(broadcastItems.listId, current.id)));
        } else if (prev.position !== position) {
          await tx
            .update(broadcastItems)
            .set({ position, updatedAt: now })
            .where(and(eq(broadcastItems.id, prev.id), eq(broadcastItems.listId, current.id)));
        }
      } else {
        await tx.insert(broadcastItems).values({
          listId: current.id,
          position,
          kind: item.kind,
          body: item.body,
          secondaryText: nextSecondary,
          attribution: nextAttribution,
          url: nextUrl,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await tx
      .update(broadcastLists)
      .set({
        title: input.title,
        intro: input.intro === undefined ? current.intro : input.intro,
        groupMomentId: momentId,
        revision: current.revision + 1,
        updatedAt: now,
      })
      .where(eq(broadcastLists.id, current.id));

    return 'ok' as const;
  });

  if (outcome !== 'ok') return { ok: false, reason: outcome };
  const [list] = await hydrateAuthoredLists(db, input.target, input.listId);
  return { ok: true, list: list! };
}

export async function publishBroadcastList(
  db: Db,
  input: { target: AuthorTarget; listId: string; expectedRevision: number },
): Promise<
  | { ok: true; list: AuthoredBroadcastList }
  | { ok: false; reason: 'not_found' | 'conflict' | 'not_draft' | 'empty_list' }
> {
  const outcome = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(broadcastLists)
      .where(and(targetFilter(input.target), eq(broadcastLists.id, input.listId)))
      .for('update');
    if (!current) return 'not_found' as const;
    if (current.revision !== input.expectedRevision) return 'conflict' as const;
    /* Supports both initial Publish (draft -> published) and Put back (archived -> published). */
    if (current.status !== 'draft' && current.status !== 'archived') return 'not_draft' as const;

    const [firstItem] = await tx
      .select({ id: broadcastItems.id })
      .from(broadcastItems)
      .where(and(eq(broadcastItems.listId, current.id), isNull(broadcastItems.removedAt)))
      .limit(1);
    if (!firstItem) return 'empty_list' as const;

    const now = new Date();
    await tx
      .update(broadcastLists)
      .set({
        status: 'published',
        archivedAt: null,
        publishedAt: sql`COALESCE(${broadcastLists.publishedAt}, ${now.toISOString()}::timestamptz)`,
        revision: current.revision + 1,
        updatedAt: now,
      })
      .where(eq(broadcastLists.id, current.id));

    return 'ok' as const;
  });

  if (outcome !== 'ok') return { ok: false, reason: outcome };
  const [list] = await hydrateAuthoredLists(db, input.target, input.listId);
  return { ok: true, list: list! };
}

export async function archiveBroadcastList(
  db: Db,
  input: { target: AuthorTarget; listId: string; expectedRevision: number },
): Promise<
  | { ok: true; list: AuthoredBroadcastList }
  | { ok: false; reason: 'not_found' | 'conflict' | 'already_archived' }
> {
  const outcome = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(broadcastLists)
      .where(and(targetFilter(input.target), eq(broadcastLists.id, input.listId)))
      .for('update');
    if (!current) return 'not_found' as const;
    if (current.revision !== input.expectedRevision) return 'conflict' as const;
    if (current.status === 'archived') return 'already_archived' as const;

    const now = new Date();
    await tx
      .update(broadcastLists)
      .set({
        status: 'archived',
        archivedAt: sql`COALESCE(${broadcastLists.archivedAt}, ${now.toISOString()}::timestamptz)`,
        revision: current.revision + 1,
        updatedAt: now,
      })
      .where(eq(broadcastLists.id, current.id));

    return 'ok' as const;
  });

  if (outcome !== 'ok') return { ok: false, reason: outcome };
  const [list] = await hydrateAuthoredLists(db, input.target, input.listId);
  return { ok: true, list: list! };
}
