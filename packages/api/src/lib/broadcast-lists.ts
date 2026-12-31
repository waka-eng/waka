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
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import {
  accounts,
  broadcastItemDismissals,
  broadcastItemSaves,
  broadcastItems,
  broadcastListReads,
  broadcastLists,
  groupInspirations,
  groupMembers,
  groupMoments,
  groups,
  inspirations,
  inspirationSaveRequests,
  profiles,
  reflections,
  type BroadcastAudience,
  type BroadcastItemKind,
  type BroadcastSourceKind,
  type BroadcastStatus,
} from '../db/index.js';
import { getAdminEmailAllowlist } from './admin-auth.js';
import type { getDb } from './db.js';
import { heldBack } from './outcomes-report.js';
import { squeezed } from './pressed-phrase.js';
import { holdTranscript, isSentence, wordsStand, type Hearing } from './said-in-talk.js';
import { SPEAKER_YES_VERSION, speakerSentence } from './speaker-yes.js';
import { together } from './together.js';
import { readWhoElseEach, type WhoElsePerson } from './who-else.js';

type Db = ReturnType<typeof getDb>;
type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

export const BROADCAST_MAX_ITEMS = 50;
export const BROADCAST_MAX_COHORTS = 20;
export const BROADCAST_LIST_LIMIT = 80;

/** Dedicated production-safe gate for the /admin hub (distinct from WAKA_ENABLE_ADMIN_ROUTES). */
export function adminHubAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_ADMIN_HUB === '1';
}

function sha256UuidV5(material: string): string {
  const hex = createHash('sha256').update(material).digest('hex');
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Deterministic UUIDv5-shaped idempotency key for saving a list item,
 * matching `harvestSaveRequestId` in `routes/harvest.ts`.
 * Keyed on `(itemId, revision, times)` so editing an item or deleting and
 * re-saving produces a fresh save request without 409/410 collisions.
 * Keep identical to `listSaveRequestId` in `packages/web/src/lib/broadcast-lists.ts`.
 */
export function listSaveRequestId(itemId: string, revision: number, times: number): string {
  return sha256UuidV5(`list-save\n${itemId.toLowerCase()}\n${revision}\n${times}`);
}

/**
 * Deterministic UUIDv5-shaped list id for an idempotent multi-program broadcast.
 * Keyed on `(authorProfileId, requestId, groupId)` so retrying the same send
 * request never duplicates lists and requires zero schema changes.
 */
export function broadcastListIdFor(authorProfileId: string, requestId: string, groupId: string): string {
  return sha256UuidV5(`broadcast\n${authorProfileId.toLowerCase()}\n${requestId.toLowerCase()}\n${groupId.toLowerCase()}`);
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

/** One phrase is the whole line. */
const breaksOf = (phrases: string[] | null | undefined) => (phrases && phrases.length > 1 ? phrases : null);

export const broadcastItemInputSchema = z
  .object({
    id: uuidSchema.optional(),
    kind: z.enum(['text', 'link']).default('text'),
    body: z.string().trim().min(1).max(2000),
    secondaryText: trimOptional(2000),
    attribution: trimOptional(160),
    url: httpUrlSchema.nullable().optional(),
    /** Chosen from the transcript of the list's talk. Once said it stays said: an edit cannot take it off. */
    fromTalk: z.boolean().optional(),
    /** With `fromTalk`: the words as they were chosen, when the line itself was trimmed, put right or written in Korean. */
    said: trimOptional(2000),
    /** Where the line breaks into phrases, in order: every word of it and no other. */
    phrases: z.array(z.string().max(2000).transform(squeezed).pipe(z.string().min(1))).min(1).max(6).nullable().optional(),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.phrases && (item.kind === 'link' || item.phrases.join(' ') !== squeezed(item.body))) {
      ctx.addIssue({ code: 'custom', path: ['phrases'], message: 'Phrases must be the words of the line, in order' });
    }
    if (item.kind === 'link' && item.fromTalk) {
      ctx.addIssue({ code: 'custom', path: ['fromTalk'], message: 'A link was not said in a talk' });
    }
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

/** The version of the sentence the speaker said yes to (`speaker-yes.ts`), as the page that asked it names it. */
const speakerYesSchema = z.string().max(40).optional();
/** The organizer says the person who said it is the speaker, where the transcript does not. */
const speakerSelfSchema = z.literal(true).optional();

export const updateBroadcastListSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
    title: z.string().trim().min(1).max(160),
    intro: trimOptional(400),
    groupMomentId: uuidSchema.nullable().optional(),
    items: z.array(broadcastItemInputSchema).max(BROADCAST_MAX_ITEMS),
    speakerYes: speakerYesSchema,
    speakerSelf: speakerSelfSchema,
  })
  .strict();

export const revisionActionSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
  })
  .strict();

export const publishBroadcastListSchema = revisionActionSchema.extend({ speakerYes: speakerYesSchema, speakerSelf: speakerSelfSchema }).strict();

export const broadcastNewItemSchema = z
  .object({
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

export type BroadcastNewItemInput = z.infer<typeof broadcastNewItemSchema>;

export const broadcastToCohortsSchema = z
  .object({
    requestId: uuidSchema,
    groupIds: z
      .array(uuidSchema)
      .min(1)
      .max(BROADCAST_MAX_COHORTS)
      .refine((ids) => new Set(ids).size === ids.length, 'Cohort ids must be unique'),
    title: z.string().trim().min(1).max(160),
    intro: trimOptional(400),
    groupMomentId: uuidSchema.nullable().optional(),
    sourceKind: z.enum(['manual', 'tiro', 'captain', 'external']).optional(),
    items: z.array(broadcastNewItemSchema).min(1).max(BROADCAST_MAX_ITEMS),
    publish: z.boolean(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.groupMomentId && data.groupIds.length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['groupMomentId'],
        message: 'A talk can only be attached when sharing with one program',
      });
    }
  });

export type BroadcastToCohortsInput = z.infer<typeof broadcastToCohortsSchema>;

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
  /** True when the calling profile authored this broadcast (never lights Home or enters sitting). */
  own: boolean;
}

export interface ReaderBroadcastFeed {
  shared: ReaderBroadcastFeedItem[];
  archived: ReaderBroadcastFeedItem[];
}

/** One line of a program's place in the saves list: every standing line, added or not. */
export interface ReaderProgramLine extends Omit<ReaderBroadcastFeedItem, 'groupName' | 'dismissedAt' | 'own'> {
  /** The session it came from; null when the list has none, or its session is off the schedule. */
  momentId: string | null;
  /** The reader's own save of it, while there is one. */
  inspirationId: string | null;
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
  /** Chosen from a talk's transcript. */
  fromTalk: boolean;
  /** The words as they were said, and whether the transcript says the speaker said them. */
  said: string | null;
  bySpeaker: boolean | null;
  phrases: string[] | null;
  /** Distinct non-author savers, held back (null) when between 1 and 4. */
  savers: number | null;
}

export interface AuthoredBroadcastList {
  /** A list with lines from a talk: whether the speaker's yes to today's sentence stands. Null when it has none. */
  speakerYes: boolean | null;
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
  /** A site admin at the door, who may not run this program: see `targetFilter`. */
  adminProfileId?: string;
}

/** The cohorts they sit in, as part of another question: asked beside the seats, not after them. */
const seatedIn = (db: Db, profileId: string) => db.select({ id: groupMembers.groupId }).from(groupMembers)
  .innerJoin(groups, eq(groups.id, groupMembers.groupId)).where(and(eq(groupMembers.profileId, profileId), eq(groups.kind, 'cohort')));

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
  const [seatByGroup, rows] = await together(() => listSeatedCohorts(db, input.profileId), () => db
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
        inArray(broadcastLists.groupId, seatedIn(db, input.profileId)),
      ),
    )
    .orderBy(desc(broadcastLists.publishedAt), asc(broadcastLists.id))
    .limit(BROADCAST_LIST_LIMIT));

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
  const [seatByGroup, [row], itemRows] = await together(() => listSeatedCohorts(db, input.profileId), () => db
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
    .limit(1), () => db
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
    .where(and(eq(broadcastItems.listId, input.listId), isNull(broadcastItems.removedAt)))
    .orderBy(asc(broadcastItems.position), asc(broadcastItems.id)));

  /* What is in it is looked at only for somebody who may read it. */
  if (!row || !row.groupId || !seatByGroup.has(row.groupId)) return null;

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
        dismissedAt: (item.dismissedAt ?? (!item.inspirationId ? item.savedAt : null))?.toISOString() ?? null,
      };
    }),
  };
}

/**
 * One line sent to several programs at once is one line: the rows of one send
 * that say the same thing, together, so a person in two of them decides it once.
 */
function twinsOf<Row extends {
  groupId: string | null; createdByProfileId: string | null; publishedAt: Date | null;
  kind: string; body: string; secondaryText: string | null; attribution: string | null; url: string | null;
}>(rows: readonly Row[]): Row[][] {
  const ordered: Row[][] = [], buckets = new Map<string, Row[]>(), seen = new Map<string, number>();
  for (const row of rows) {
    if (!row.createdByProfileId) { ordered.push([row]); continue; }
    const said = JSON.stringify([row.createdByProfileId, row.publishedAt?.toISOString(), row.kind, row.body, row.secondaryText, row.attribution, row.url]);
    const inGroup = `${row.groupId}\0${said}`, nth = seen.get(inGroup) ?? 0;
    seen.set(inGroup, nth + 1);
    const key = `${nth}\0${said}`, bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else { const made = [row]; buckets.set(key, made); ordered.push(made); }
  }
  return ordered;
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
  const [seatByGroup, rows] = await together(() => listSeatedCohorts(db, input.profileId), () => db
    .select({
      id: broadcastItems.id,
      listId: broadcastLists.id,
      listTitle: broadcastLists.title,
      groupId: broadcastLists.groupId,
      createdByProfileId: broadcastLists.createdByProfileId,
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
      savedAt: broadcastItemSaves.savedAt,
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
        inArray(broadcastLists.groupId, seatedIn(db, input.profileId)),
        isNull(broadcastItems.removedAt),
        /* A line said in a talk is brought in the evening (`program-evening.ts`), and is never offered here as well. A link is not. */
        or(isNull(broadcastItems.saidIn), eq(broadcastItems.kind, 'link')),
      ),
    )
    .orderBy(desc(broadcastLists.publishedAt), asc(broadcastLists.id), asc(broadcastItems.position), asc(broadcastItems.id)));

  type FeedRow = (typeof rows)[number];
  const groupsOrdered = twinsOf(rows.filter((row) => row.groupId && row.publishedAt && seatByGroup.has(row.groupId)));

  const toFeedItem = (row: FeedRow, dismissedAt: Date | null): ReaderBroadcastFeedItem => {
    const seat = seatByGroup.get(row.groupId!)!;
    return {
      id: row.id,
      listId: row.listId,
      listTitle: row.listTitle,
      groupId: row.groupId!,
      groupName: seat.groupName,
      position: row.position,
      kind: row.kind,
      body: row.body,
      secondaryText: row.secondaryText,
      attribution: row.attribution,
      url: row.url,
      revision: row.revision,
      saveTimes: row.times ?? 0,
      publishedAt: row.publishedAt!.toISOString(),
      dismissedAt: dismissedAt ? dismissedAt.toISOString() : null,
      own: row.createdByProfileId !== null && row.createdByProfileId === input.profileId,
    };
  };

  const shared: ReaderBroadcastFeedItem[] = [];
  const archived: ReaderBroadcastFeedItem[] = [];
  for (const bucket of groupsOrdered) {
    /* Any live saved inspiration in the set means it already lives in Saved. */
    if (bucket.some((row) => row.inspirationId !== null)) continue;

    /* Any pass or previously-saved-and-deleted item puts the set in Archived, never back on Home. */
    let archivedRep: { row: FeedRow; at: Date } | null = null;
    for (const row of bucket) {
      const at = row.dismissedAt ?? row.savedAt ?? null;
      if (at && (!archivedRep || at.getTime() > archivedRep.at.getTime())) {
        archivedRep = { row, at };
      }
    }
    if (archivedRep) {
      archived.push(toFeedItem(archivedRep.row, archivedRep.at));
      continue;
    }

    shared.push(toFeedItem(bucket[0]!, null));
  }
  archived.sort((a, b) => Date.parse(b.dismissedAt ?? '') - Date.parse(a.dismissedAt ?? ''));
  return { shared, archived };
}

/**
 * Every standing line of every program the reader sits in, for the program's
 * place beside their own saves. Added, passed or neither: it is simply still
 * there. Newest list first, a list in its own order. Only the reader's own
 * save is named; who else added a line is never in it.
 */
export async function readProgramLinesForProfile(
  db: Db,
  input: { profileId: string; cohortsOn: boolean },
): Promise<ReaderProgramLine[]> {
  if (!input.cohortsOn) return [];
  const cohortIds = [...(await listSeatedCohorts(db, input.profileId)).keys()];
  if (!cohortIds.length) return [];
  const rows = await db
    .select({
      id: broadcastItems.id,
      listId: broadcastLists.id,
      listTitle: broadcastLists.title,
      groupId: broadcastLists.groupId,
      createdByProfileId: broadcastLists.createdByProfileId,
      momentId: groupMoments.id,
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
    })
    .from(broadcastItems)
    .innerJoin(broadcastLists, eq(broadcastLists.id, broadcastItems.listId))
    .leftJoin(
      groupMoments,
      and(
        eq(groupMoments.id, broadcastLists.groupMomentId),
        eq(groupMoments.groupId, broadcastLists.groupId),
        isNull(groupMoments.removedAt),
      ),
    )
    .leftJoin(
      broadcastItemSaves,
      and(eq(broadcastItemSaves.itemId, broadcastItems.id), eq(broadcastItemSaves.profileId, input.profileId)),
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
    .orderBy(desc(broadcastLists.publishedAt), asc(broadcastLists.id), asc(broadcastItems.position), asc(broadcastItems.id));
  /* Added in one program, a line sent to both is theirs in the other too. */
  const added = new Map<string, string>();
  for (const twins of twinsOf(rows)) {
    const mine = twins.find((row) => row.inspirationId)?.inspirationId;
    if (mine) for (const row of twins) added.set(row.id, mine);
  }
  return rows.map(({ times, publishedAt, groupId, createdByProfileId: _author, ...row }) => ({
    ...row,
    inspirationId: added.get(row.id) ?? null,
    groupId: groupId!,
    saveTimes: times ?? 0,
    publishedAt: publishedAt!.toISOString(),
  }));
}

/**
 * The sessions of the programs this person is in that had a line once and have
 * none now: every one was taken down. Nothing is said of what it was; only
 * that nothing has come yet is not said of them (2026-12-31).
 */
export async function readEmptiedSessions(db: Db, input: { profileId: string; cohortsOn: boolean }, lines: readonly ReaderProgramLine[]): Promise<string[]> {
  if (!input.cohortsOn) return [];
  const cohortIds = [...(await listSeatedCohorts(db, input.profileId)).keys()];
  if (!cohortIds.length) return [];
  const had = await db.selectDistinct({ id: groupMoments.id }).from(broadcastLists)
    .innerJoin(groupMoments, and(eq(groupMoments.id, broadcastLists.groupMomentId), eq(groupMoments.groupId, broadcastLists.groupId), isNull(groupMoments.removedAt)))
    .where(and(isNotNull(broadcastLists.publishedAt), eq(broadcastLists.audience, 'cohort'), inArray(broadcastLists.groupId, cohortIds)));
  const stands = new Set(lines.map((line) => line.momentId));
  return had.map((moment) => moment.id).filter((id) => !stands.has(id));
}

/** Where a save came from in a program: its session, or the list where no session is named. */
export interface SaveFromProgram { key: string; title: string; /** The words of it that reached them. */ pressed?: string }

/**
 * Which session a save was added from, in a program its owner is still in: a
 * column of the question that reads their saves (`${inspirations.id}` is that
 * question's own row), because everybody asks it and most are in no program.
 * Their own link alone, to nobody but them: `on` is false for an agent, a key,
 * and anybody else's archive. A list taken down still names its session, and
 * so does a line rewritten in their own words: it is where it came from.
 */
export function savedFromProgram(profileId: string, on: boolean) {
  if (!on) return sql<SaveFromProgram | null>`NULL`;
  return sql<SaveFromProgram | null>`(SELECT json_strip_nulls(json_build_object('key', coalesce(talk.id, list.id), 'title', coalesce(talk.title, list.title), 'pressed', added.pressed_phrase))
    FROM broadcast_item_saves added
    JOIN broadcast_items line ON line.id = added.item_id
    JOIN broadcast_lists list ON list.id = line.list_id
    JOIN group_members seat ON seat.group_id = list.group_id AND seat.profile_id = added.profile_id
    LEFT JOIN group_moments talk ON talk.id = list.group_moment_id AND talk.group_id = list.group_id AND talk.removed_at IS NULL
    WHERE added.profile_id = ${profileId}::uuid AND added.inspiration_id = ${inspirations.id}
    ORDER BY added.saved_at LIMIT 1)`;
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

/** The save of this line they hold now, as the ledger of saves knows it; null when they hold none. */
export async function standingListSave(tx: Pick<Db, 'select'>, profileId: string, itemId: string) {
  const [row] = await tx.select({ inspirationId: inspirationSaveRequests.inspirationId, processing: inspirationSaveRequests.processing }).from(broadcastItemSaves)
    .innerJoin(inspirationSaveRequests, and(eq(inspirationSaveRequests.profileId, broadcastItemSaves.profileId), eq(inspirationSaveRequests.inspirationId, broadcastItemSaves.inspirationId), eq(inspirationSaveRequests.operation, 'inspiration')))
    .where(and(eq(broadcastItemSaves.profileId, profileId), eq(broadcastItemSaves.itemId, itemId))).limit(1);
  return row?.inspirationId && row.processing ? { inspirationId: row.inspirationId, reflectionId: null, processing: row.processing } : null;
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
    /** The words of the line that reached them, already known to stand in the save. */
    pressed?: string | null;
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
      pressedPhrase: input.pressed ?? null,
    })
    .onConflictDoUpdate({
      target: [broadcastItemSaves.profileId, broadcastItemSaves.itemId],
      set: {
        inspirationId: input.inspirationId,
        itemRevision: input.revision,
        times: sql`${broadcastItemSaves.times} + 1`,
        savedAt: input.now,
        pressedPhrase: input.pressed ?? null,
      },
    });
  /* Promoting an archived item into Saved clears its passed/archived marker. */
  await tx
    .delete(broadcastItemDismissals)
    .where(and(eq(broadcastItemDismissals.profileId, input.profileId), eq(broadcastItemDismissals.itemId, input.itemId)));
  return true;
}

/* ═══ AUTHORING (shared by /api/admin/cohorts/:groupId/lists & /api/groups/:groupId/lists) ═══ */

/**
 * The lists of one program. While the speaker's sentence is open
 * (`lib/speaker-yes.ts`), a list that holds their words is its organizer's
 * alone: to an admin who does not run the program it is not there at all.
 */
function targetFilter(target: AuthorTarget) {
  return and(eq(broadcastLists.audience, 'cohort'), eq(broadcastLists.groupId, target.groupId),
    target.adminProfileId && !speakerSentence.settled
      ? sql`(${runsProgram(target.groupId, target.adminProfileId)} OR NOT EXISTS (SELECT 1 FROM broadcast_items said WHERE said.list_id = ${broadcastLists.id} AND said.said_in IS NOT NULL))`
      : undefined);
}
const runsProgram = (groupId: string, profileId: string) =>
  sql<boolean>`EXISTS (SELECT 1 FROM group_members mine WHERE mine.group_id = ${groupId}::uuid AND mine.profile_id = ${profileId}::uuid AND mine.role = 'owner')`;

async function checkMomentForTarget(
  tx: Pick<Db, 'select'>,
  target: AuthorTarget,
  groupMomentId: string | null | undefined,
): Promise<boolean> {
  if (!groupMomentId) return true;
  const [moment] = await tx
    .select({ id: groupMoments.id })
    .from(groupMoments)
    .where(and(eq(groupMoments.id, groupMomentId), eq(groupMoments.groupId, target.groupId), isNull(groupMoments.removedAt)))
    .limit(1);
  return Boolean(moment);
}

export interface ListReach {
  couldOpen: number | null;
  opened: number | null;
  saved: number | null;
  couldOpenRaw: number;
  openedRaw: number;
  savedRaw: number;
  itemSavers: Map<string, number | null>;
}

/**
 * Counts how many current eligible students could open, opened (`opened ∪ saved ∪ passed`),
 * and saved from each cohort broadcast list, applying `heldBack` with complement
 * suppression against every containing whole.
 *
 * Population: current non-owner human non-guest members of the list's cohort,
 * excluding the list's author and any allowlisted admin account.
 */
export async function countListReach(
  db: Pick<Db, 'select'>,
  listIds: readonly string[],
  opts?: { before?: Date; floor?: number; note?: (id: 'listMembers' | 'listOpens' | 'listSaves' | 'listDismissals', query: { toSQL: () => { sql: string; params: unknown[] } }) => void },
): Promise<Map<string, ListReach>> {
  const unfloored = opts?.floor !== undefined && opts.floor <= 0;
  const uniqueIds = [...new Set(listIds)];
  const result = new Map<string, ListReach>();
  if (!uniqueIds.length) return result;

  const listRows = await db
    .select({
      id: broadcastLists.id,
      groupId: broadcastLists.groupId,
      createdByProfileId: broadcastLists.createdByProfileId,
    })
    .from(broadcastLists)
    .where(and(inArray(broadcastLists.id, uniqueIds), eq(broadcastLists.audience, 'cohort')));

  const groupIds = [...new Set(listRows.flatMap((row) => (row.groupId ? [row.groupId] : [])))];
  if (!groupIds.length) return result;

  const adminEmails = getAdminEmailAllowlist();

  const memberRowsAsked = db
    .select({
      groupId: groupMembers.groupId,
      profileId: groupMembers.profileId,
      role: groupMembers.role,
      email: accounts.email,
      guestExpiresAt: accounts.guestExpiresAt,
      profileType: profiles.type,
    })
    .from(groupMembers)
    .innerJoin(profiles, eq(profiles.id, groupMembers.profileId))
    .innerJoin(accounts, eq(accounts.id, profiles.accountId))
    .where(
      opts?.before
        ? and(inArray(groupMembers.groupId, groupIds), lt(groupMembers.createdAt, opts.before))
        : inArray(groupMembers.groupId, groupIds),
    );
  opts?.note?.('listMembers', memberRowsAsked);
  const memberRows = await memberRowsAsked;

  const studentsByGroup = new Map<string, Set<string>>();
  for (const row of memberRows) {
    if (row.role === 'owner' || row.profileType !== 'human' || row.guestExpiresAt !== null) continue;
    if (row.email && adminEmails.has(row.email.trim().toLowerCase())) continue;
    const set = studentsByGroup.get(row.groupId) ?? new Set<string>();
    set.add(row.profileId);
    studentsByGroup.set(row.groupId, set);
  }

  const eligibleByList = new Map<string, Set<string>>();
  for (const row of listRows) {
    const base = row.groupId ? studentsByGroup.get(row.groupId) : undefined;
    const eligible = new Set<string>();
    if (base) {
      for (const profileId of base) {
        if (profileId !== row.createdByProfileId) eligible.add(profileId);
      }
    }
    eligibleByList.set(row.id, eligible);
  }

  const readRowsAsked = db
    .select({ listId: broadcastListReads.listId, profileId: broadcastListReads.profileId })
    .from(broadcastListReads)
    .where(
      opts?.before
        ? and(
            inArray(broadcastListReads.listId, uniqueIds),
            isNotNull(broadcastListReads.firstOpenedAt),
            lt(broadcastListReads.firstOpenedAt, opts.before),
          )
        : and(inArray(broadcastListReads.listId, uniqueIds), isNotNull(broadcastListReads.firstOpenedAt)),
    );
  opts?.note?.('listOpens', readRowsAsked);
  const readRows = await readRowsAsked;

  const openedByList = new Map<string, Set<string>>();
  for (const row of readRows) {
    const eligible = eligibleByList.get(row.listId);
    if (!eligible?.has(row.profileId)) continue;
    const set = openedByList.get(row.listId) ?? new Set<string>();
    set.add(row.profileId);
    openedByList.set(row.listId, set);
  }

  const saveRowsAsked = db
    .select({
      listId: broadcastItems.listId,
      itemId: broadcastItemSaves.itemId,
      profileId: broadcastItemSaves.profileId,
    })
    .from(broadcastItemSaves)
    .innerJoin(broadcastItems, eq(broadcastItems.id, broadcastItemSaves.itemId))
    .where(
      opts?.before
        ? and(inArray(broadcastItems.listId, uniqueIds), lt(broadcastItemSaves.savedAt, opts.before))
        : inArray(broadcastItems.listId, uniqueIds),
    );
  opts?.note?.('listSaves', saveRowsAsked);
  const saveRows = await saveRowsAsked;

  const savedByList = new Map<string, Set<string>>();
  const savedByListItem = new Map<string, Map<string, Set<string>>>();
  for (const row of saveRows) {
    const eligible = eligibleByList.get(row.listId);
    if (!eligible?.has(row.profileId)) continue;
    const oset = openedByList.get(row.listId) ?? new Set<string>();
    oset.add(row.profileId);
    openedByList.set(row.listId, oset);

    const lset = savedByList.get(row.listId) ?? new Set<string>();
    lset.add(row.profileId);
    savedByList.set(row.listId, lset);

    const listItemMap = savedByListItem.get(row.listId) ?? new Map<string, Set<string>>();
    const iset = listItemMap.get(row.itemId) ?? new Set<string>();
    iset.add(row.profileId);
    listItemMap.set(row.itemId, iset);
    savedByListItem.set(row.listId, listItemMap);
  }

  const dismissalRowsAsked = db
    .select({
      listId: broadcastItems.listId,
      profileId: broadcastItemDismissals.profileId,
    })
    .from(broadcastItemDismissals)
    .innerJoin(broadcastItems, eq(broadcastItems.id, broadcastItemDismissals.itemId))
    .where(
      opts?.before
        ? and(inArray(broadcastItems.listId, uniqueIds), lt(broadcastItemDismissals.dismissedAt, opts.before))
        : inArray(broadcastItems.listId, uniqueIds),
    );
  opts?.note?.('listDismissals', dismissalRowsAsked);
  const dismissalRows = await dismissalRowsAsked;

  for (const row of dismissalRows) {
    const eligible = eligibleByList.get(row.listId);
    if (!eligible?.has(row.profileId)) continue;
    const oset = openedByList.get(row.listId) ?? new Set<string>();
    oset.add(row.profileId);
    openedByList.set(row.listId, oset);
  }

  for (const row of listRows) {
    const couldOpenRaw = eligibleByList.get(row.id)?.size ?? 0;
    const openedRaw = openedByList.get(row.id)?.size ?? 0;
    const savedRaw = savedByList.get(row.id)?.size ?? 0;
    const itemMap = new Map<string, number | null>();
    const rawItems = savedByListItem.get(row.id);
    if (rawItems) {
      for (const [itemId, set] of rawItems) {
        itemMap.set(itemId, unfloored ? set.size : heldBack(set.size, savedRaw, openedRaw, couldOpenRaw));
      }
    }
    result.set(row.id, {
      couldOpenRaw,
      openedRaw,
      savedRaw,
      couldOpen: unfloored ? couldOpenRaw : heldBack(couldOpenRaw),
      opened: unfloored ? openedRaw : heldBack(openedRaw, couldOpenRaw),
      saved: unfloored ? savedRaw : heldBack(savedRaw, openedRaw, couldOpenRaw),
      itemSavers: itemMap,
    });
  }

  return result;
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
      speakerYesWording: broadcastLists.speakerYesWording,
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

  const [itemRows, reachByList] = await Promise.all([
    db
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
        saidIn: broadcastItems.saidIn,
        saidWords: broadcastItems.saidWords,
        saidBySpeaker: broadcastItems.saidBySpeaker,
        phrases: broadcastItems.phrases,
      })
      .from(broadcastItems)
      .where(and(inArray(broadcastItems.listId, ids), isNull(broadcastItems.removedAt)))
      .orderBy(asc(broadcastItems.listId), asc(broadcastItems.position), asc(broadcastItems.id)),
    countListReach(db, ids),
  ]);

  const itemsByList = new Map<string, AuthoredBroadcastItem[]>();
  for (const item of itemRows) {
    const reach = reachByList.get(item.listId);
    const savers = reach
      ? (reach.itemSavers.has(item.id)
          ? reach.itemSavers.get(item.id)!
          : heldBack(0, reach.savedRaw, reach.openedRaw, reach.couldOpenRaw))
      : 0;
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
      fromTalk: item.saidIn !== null,
      said: item.saidWords,
      bySpeaker: item.saidBySpeaker,
      phrases: item.phrases,
      savers,
    });
    itemsByList.set(item.listId, arr);
  }

  return rows.map((row) => {
    const reach = reachByList.get(row.id);
    return {
      id: row.id,
      audience: row.audience,
      groupId: row.groupId,
      groupMomentId: row.groupMomentId,
      momentTitle: row.momentTitle ?? null,
      title: row.title,
      intro: row.intro,
      status: row.status,
      sourceKind: row.sourceKind,
      speakerYes: (itemsByList.get(row.id) ?? []).some((item) => item.fromTalk) ? row.speakerYesWording === SPEAKER_YES_VERSION : null,
      revision: row.revision,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      counts: {
        openers: reach ? reach.opened : 0,
        savers: reach ? reach.saved : 0,
      },
      items: itemsByList.get(row.id) ?? [],
    };
  });
}

export async function listAuthoredLists(db: Db, target: AuthorTarget): Promise<AuthoredBroadcastList[]> {
  return hydrateAuthoredLists(db, target);
}

/** What a line says of the talk it is under. */
interface Said { saidWords: string; saidBySpeaker: boolean }
type NotTheirs = 'not_said' | 'another_voice' | 'said_in_title';

const runsIt = async (tx: Pick<Db, 'execute'>, target: AuthorTarget) => !target.adminProfileId
  || Boolean((await tx.execute<{ runs: boolean }>(sql`SELECT ${runsProgram(target.groupId, target.adminProfileId)} AS runs`))[0]?.runs);

/**
 * What was said, for one line that is new, or was typed. Marked as said, its
 * words have to stand in the transcript. Typed by the organizer, a line with a
 * sentence of the talk in it counts as said too, a link's as well; another's
 * sentence is refused either way, wherever on the line it is. A line nobody
 * said is their own (null). What is kept is how the transcript has the words.
 */
type Shown = Pick<BroadcastItemInput, 'body' | 'secondaryText' | 'attribution'>;
const heardOn = (item: Shown, heard: Hearing) => [...[item.body, item.secondaryText].map((words) => words && heard.heardIn(words)), /* a name is said by whoever introduces them */ item.attribution && heard.within(item.attribution)].flatMap((one) => one || []);
/** A title is no line: it could not be taken back when its speaker asks. The talk's own name is nobody's words. */
const saidAbove = (list: { title: string; intro?: string | null }, heard: (Hearing & { talk: string }) | null) => Boolean(heard
  && [list.title.trim() === heard.talk.trim() ? null : list.title, list.intro].some((words) => words && heard.within(words)));
function saidOf(item: Shown & Pick<BroadcastItemInput, 'fromTalk' | 'said'>, heard: Hearing | null): Said | NotTheirs | null {
  const shown = heard ? heardOn(item, heard) : [];
  if (item.fromTalk) {
    const said = heard?.said(item.said ?? item.secondaryText ?? item.body);
    /* a student reads the second line as the words that were said */
    if (!said || (item.secondaryText && !wordsStand(item.secondaryText, said.words))) return 'not_said';
    shown.unshift(said);
    return shown.some((one) => one.voice === 'another') ? 'another_voice' : { saidWords: said.words, saidBySpeaker: shown.every((one) => one.voice === 'speaker') };
  }
  if (shown.some((one) => one.voice === 'another')) return 'another_voice';
  return shown.length ? { saidWords: [...new Set(shown.map((one) => one.words))].join(' … '), saidBySpeaker: shown.every((one) => one.voice === 'speaker') } : null;
}

async function insertBroadcastItemsForList(
  tx: Pick<Db, 'insert'>,
  listId: string,
  items: ReadonlyArray<Omit<BroadcastItemInput, 'said'>>,
  now: Date,
  momentId: string | null = null,
  said: ReadonlyArray<Said | null> = [],
): Promise<void> {
  if (!items.length) return;
  await tx.insert(broadcastItems).values(
    items.map((item, position) => ({
      listId,
      position,
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText ?? null,
      attribution: item.attribution ?? null,
      url: item.kind === 'link' ? item.url ?? null : null,
      ...(said[position] ? { saidIn: momentId, ...said[position] } : {}),
      phrases: breaksOf(item.phrases),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })),
  );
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
): Promise<{ ok: true; list: AuthoredBroadcastList } | { ok: false; reason: 'invalid_moment' | NotTheirs }> {
  const momentId = input.groupMomentId ?? null;
  const outcome = await db.transaction(async (tx) => {
    if (!(await checkMomentForTarget(tx, input.target, momentId))) return 'invalid_moment' as const;
    const marked = input.items?.some((item) => item.fromTalk), runs = await runsIt(tx, input.target);
    if (marked && (!momentId || (!runs && !speakerSentence.settled))) return 'invalid_moment' as const;
    const heard = await holdTranscript(tx, { groupId: input.target.groupId, momentId });
    if (runs && saidAbove(input, heard)) return 'said_in_title' as const;
    const said = (input.items ?? []).map((item) => (item.fromTalk || runs ? saidOf(item, heard) : null));
    const refused = said.find((one) => typeof one === 'string');
    if (refused) return refused as NotTheirs;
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
    await insertBroadcastItemsForList(tx, listId, input.items ?? [], now, momentId, said as Array<Said | null>);
    return { listId };
  });

  if (typeof outcome === 'string') return { ok: false, reason: outcome };
  const [list] = await hydrateAuthoredLists(db, input.target, outcome.listId);
  return { ok: true, list: list! };
}

export interface BroadcastToCohortsResult {
  requestId: string;
  replayed: boolean;
  /** Distinct non-owner cohort members across all targeted cohorts. */
  people: number;
  results: Array<{
    groupId: string;
    groupName: string;
    listId: string;
    status: BroadcastStatus;
    people: number;
  }>;
}

class BroadcastConflictRollback extends Error {
  constructor() {
    super('broadcast_conflict_rollback');
  }
}

function sameBroadcastContent(
  existing: {
    groupId: string | null;
    createdByProfileId: string | null;
    title: string;
    intro: string | null;
    groupMomentId: string | null;
    sourceKind: BroadcastSourceKind;
    publishedAt: Date | null;
  },
  existingItems: ReadonlyArray<{
    kind: BroadcastItemKind;
    body: string;
    secondaryText: string | null;
    attribution: string | null;
    url: string | null;
  }>,
  targetGroupId: string,
  input: {
    authorProfileId: string;
    title: string;
    intro?: string | null;
    groupMomentId?: string | null;
    sourceKind?: BroadcastSourceKind;
    items: readonly BroadcastNewItemInput[];
    publish: boolean;
  },
): boolean {
  if (existing.groupId !== targetGroupId) return false;
  if (existing.createdByProfileId !== input.authorProfileId) return false;
  if (existing.title !== input.title) return false;
  if ((existing.intro ?? null) !== (input.intro ?? null)) return false;
  if ((existing.groupMomentId ?? null) !== (input.groupMomentId ?? null)) return false;
  if (existing.sourceKind !== (input.sourceKind ?? 'manual')) return false;
  if (Boolean(existing.publishedAt) !== input.publish) return false;
  if (existingItems.length !== input.items.length) return false;
  for (let i = 0; i < input.items.length; i += 1) {
    const a = existingItems[i]!;
    const b = input.items[i]!;
    if (a.kind !== b.kind) return false;
    if (a.body !== b.body) return false;
    if ((a.secondaryText ?? null) !== (b.secondaryText ?? null)) return false;
    if ((a.attribution ?? null) !== (b.attribution ?? null)) return false;
    if ((a.url ?? null) !== (b.kind === 'link' ? b.url ?? null : null)) return false;
  }
  return true;
}

/**
 * Atomically creates (and optionally publishes) one independent cohort list per
 * targeted cohort in a single transaction, using deterministic list ids so
 * retries with the same `requestId` are idempotent and content mismatches fail
 * with 409 (`already_sent`). Never writes an `audience = 'everyone'` row.
 */
export async function broadcastToCohorts(
  db: Db,
  input: {
    authorProfileId: string;
    requestId: string;
    groupIds: string[];
    title: string;
    intro?: string | null;
    groupMomentId?: string | null;
    sourceKind?: BroadcastSourceKind;
    items: BroadcastNewItemInput[];
    publish: boolean;
  },
): Promise<
  | { ok: true; data: BroadcastToCohortsResult }
  | { ok: false; reason: 'missing_cohorts'; missing: string[] }
  | { ok: false; reason: 'invalid_moment' | 'already_sent' }
> {
  const momentId = input.groupMomentId ?? null;
  const sortedGroupIds = [...input.groupIds].sort();
  try {
    return await db.transaction(async (tx) => {
      const lockedRows = rowsOf<{ id: string; name: string; kind: string }>(
        await tx.execute(sql`
          SELECT id, name, kind
          FROM groups
          WHERE id = ANY(ARRAY[${sql.join(sortedGroupIds.map((id) => sql`${id}::uuid`), sql`, `)}])
          ORDER BY id
          FOR SHARE
        `),
      );

      const cohortNameById = new Map<string, string>();
      for (const row of lockedRows) {
        if (row.kind === 'cohort') cohortNameById.set(row.id, row.name);
      }

      const missing = input.groupIds.filter((id) => !cohortNameById.has(id));
      if (missing.length > 0) {
        return { ok: false as const, reason: 'missing_cohorts' as const, missing };
      }

      if (momentId) {
        if (input.groupIds.length !== 1 || !(await checkMomentForTarget(tx, { groupId: input.groupIds[0]! }, momentId))) {
          return { ok: false as const, reason: 'invalid_moment' as const };
        }
      }

      const now = new Date();
      const targetsSorted = sortedGroupIds.map((groupId) => ({
        groupId,
        groupName: cohortNameById.get(groupId)!,
        listId: broadcastListIdFor(input.authorProfileId, input.requestId, groupId),
      }));

      const inserted = await tx
        .insert(broadcastLists)
        .values(
          targetsSorted.map((t) => ({
            id: t.listId,
            audience: 'cohort' as const,
            groupId: t.groupId,
            groupMomentId: momentId,
            createdByProfileId: input.authorProfileId,
            title: input.title,
            intro: input.intro ?? null,
            status: (input.publish ? 'published' : 'draft') as BroadcastStatus,
            sourceKind: input.sourceKind ?? 'manual',
            revision: 1,
            publishedAt: input.publish ? now : null,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing({ target: broadcastLists.id })
        .returning({ id: broadcastLists.id, status: broadcastLists.status });

      let replayed = false;
      const statusByListId = new Map<string, BroadcastStatus>();

      if (inserted.length === targetsSorted.length) {
        for (const t of targetsSorted) {
          await insertBroadcastItemsForList(tx, t.listId, input.items, now);
        }
        for (const row of inserted) {
          statusByListId.set(row.id, row.status);
        }
      } else if (inserted.length === 0) {
        const listIds = targetsSorted.map((t) => t.listId);
        const existingLists = await tx
          .select({
            id: broadcastLists.id,
            groupId: broadcastLists.groupId,
            createdByProfileId: broadcastLists.createdByProfileId,
            title: broadcastLists.title,
            intro: broadcastLists.intro,
            groupMomentId: broadcastLists.groupMomentId,
            sourceKind: broadcastLists.sourceKind,
            status: broadcastLists.status,
            publishedAt: broadcastLists.publishedAt,
          })
          .from(broadcastLists)
          .where(inArray(broadcastLists.id, listIds));

        if (existingLists.length !== targetsSorted.length) {
          throw new BroadcastConflictRollback();
        }

        const existingItems = await tx
          .select({
            listId: broadcastItems.listId,
            position: broadcastItems.position,
            kind: broadcastItems.kind,
            body: broadcastItems.body,
            secondaryText: broadcastItems.secondaryText,
            attribution: broadcastItems.attribution,
            url: broadcastItems.url,
          })
          .from(broadcastItems)
          .where(and(inArray(broadcastItems.listId, listIds), isNull(broadcastItems.removedAt)))
          .orderBy(asc(broadcastItems.listId), asc(broadcastItems.position), asc(broadcastItems.id));

        const existingById = new Map(existingLists.map((row) => [row.id, row]));
        const itemsByListId = new Map<string, typeof existingItems>();
        for (const item of existingItems) {
          const arr = itemsByListId.get(item.listId) ?? [];
          arr.push(item);
          itemsByListId.set(item.listId, arr);
        }

        for (const t of targetsSorted) {
          const existing = existingById.get(t.listId);
          if (!existing || !sameBroadcastContent(existing, itemsByListId.get(t.listId) ?? [], t.groupId, input)) {
            throw new BroadcastConflictRollback();
          }
          statusByListId.set(t.listId, existing.status);
        }
        replayed = true;
      } else {
        /* Partial conflict: roll back the inserted subset so nothing partial persists. */
        throw new BroadcastConflictRollback();
      }

      const memberRows = await tx
        .select({ groupId: groupMembers.groupId, profileId: groupMembers.profileId })
        .from(groupMembers)
        .where(and(inArray(groupMembers.groupId, sortedGroupIds), sql`${groupMembers.role} <> 'owner'`));

      const distinctPeople = new Set<string>();
      const peopleByGroup = new Map<string, number>();
      for (const row of memberRows) {
        distinctPeople.add(row.profileId);
        peopleByGroup.set(row.groupId, (peopleByGroup.get(row.groupId) ?? 0) + 1);
      }

      const targetByGroupId = new Map(targetsSorted.map((t) => [t.groupId, t]));
      return {
        ok: true as const,
        data: {
          requestId: input.requestId,
          replayed,
          people: distinctPeople.size,
          results: input.groupIds.map((groupId) => {
            const t = targetByGroupId.get(groupId)!;
            return {
              groupId,
              groupName: t.groupName,
              listId: t.listId,
              status: statusByListId.get(t.listId)!,
              people: peopleByGroup.get(groupId) ?? 0,
            };
          }),
        },
      };
    });
  } catch (error) {
    if (error instanceof BroadcastConflictRollback) {
      return { ok: false, reason: 'already_sent' };
    }
    throw error;
  }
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
    speakerYes?: string;
    speakerSelf?: boolean;
  },
): Promise<
  | { ok: true; list: AuthoredBroadcastList }
  | { ok: false; reason: 'not_found' | 'conflict' | 'archived' | 'invalid_moment' | 'unknown_item' | 'empty_published' | 'speaker_yes' | 'speaker_self' | NotTheirs }
> {
  const outcome = await db.transaction(async (tx) => {
    const under = input.groupMomentId === undefined ? await talkOfList(tx, input) : input.groupMomentId;
    const heard = await holdTranscript(tx, { groupId: input.target.groupId, momentId: under });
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

    /* One list holds one talk's words, and stands under that talk. A talk that came off the schedule
       took its name from the list; what was said in it stands, but nothing more is added. */
    const said = input.items.flatMap((item) => (item.id && existingById.get(item.id)!.saidIn) || (item.fromTalk ? momentId ?? 'nowhere' : []));
    if (new Set(said).size > 1 || (said.length && said[0] !== momentId && momentId !== current.groupMomentId)) return 'invalid_moment' as const;
    if (said[0] === 'nowhere') return 'invalid_moment' as const;
    const runs = await runsIt(tx, input.target);
    if (said.length && !runs && !speakerSentence.settled) return 'invalid_moment' as const;
    if (runs && (input.title !== current.title || (input.intro !== undefined && input.intro !== current.intro) || momentId !== current.groupMomentId) && saidAbove(input, heard)) return 'said_in_title' as const;
    /* What each line says of the talk: what was said once stays with it, and a new or rewritten one is asked. A name put on it, or changed, is new. */
    const spoken: Array<Said | null> = [], unseen: Said[] = [];
    for (const item of input.items) {
      const prev = item.id ? existingById.get(item.id)! : null, changed = !prev || prev.body !== item.body || prev.secondaryText !== (item.secondaryText ?? null) || prev.attribution !== (item.attribution ?? null);
      if (prev?.saidIn) {
        const before = { saidWords: prev.saidWords ?? prev.body, saidBySpeaker: prev.saidBySpeaker ?? false };
        if (item.secondaryText && item.secondaryText !== prev.secondaryText && !wordsStand(item.secondaryText, before.saidWords)) {
          const said = heard?.said(item.secondaryText);
          if (!said) return 'not_said' as const;
          if (said.voice === 'another') return 'another_voice' as const;
          Object.assign(before, { saidWords: said.words, saidBySpeaker: said.voice === 'speaker' });
        }
        /* put into other words of the talk, it is those that were said */
        const shown = changed && heard ? heardOn(item, heard) : [], other = shown.find((one) => !wordsStand(one.words, before.saidWords));
        if (shown.some((one) => one.voice === 'another')) return 'another_voice' as const;
        if (other) before.saidWords = other.words;
        if (shown.some((one) => one.voice !== 'speaker')) before.saidBySpeaker = false;
        /* nobody was named for it, and now all of it is words the speaker is named for */
        else if (changed && heard && [item.body, item.secondaryText, before.saidWords].every((words) => !words || (isSentence(words) && heard.said(words)?.voice === 'speaker'))) before.saidBySpeaker = true;
        spoken.push(before);
        if (changed) unseen.push(before);
        continue;
      }
      const found = item.fromTalk || (runs && (changed || momentId !== current.groupMomentId)) ? saidOf(item, heard) : null;
      if (typeof found === 'string') return found;
      spoken.push(found);
      if (found) unseen.push(found);
    }
    /* Read by everyone the moment it is saved. The speaker said yes to the words they were shown: any others,
       new or rewritten, need a yes said with this very save. */
    const yes = speakerSentence.settled && input.speakerYes === SPEAKER_YES_VERSION;
    if (current.status === 'published' && unseen.length) {
      if (!yes) return 'speaker_yes' as const;
      if (!input.speakerSelf && unseen.some((one) => !one.saidBySpeaker)) return 'speaker_self' as const;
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
        /* Where a line breaks is not what it says: no new revision, so a save of it stays the one save. */
        const said = spoken[position];
        const marked = said && (!prev.saidIn || said.saidWords !== prev.saidWords || said.saidBySpeaker !== prev.saidBySpeaker) ? { saidIn: prev.saidIn ?? momentId, ...said } : {};
        const phrases = item.phrases === undefined ? (prev.body === item.body ? prev.phrases : null) : breaksOf(item.phrases);
        const broken = JSON.stringify(phrases) !== JSON.stringify(prev.phrases);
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
              ...marked,
              phrases,
              revision: prev.revision + 1,
              updatedAt: now,
            })
            .where(and(eq(broadcastItems.id, prev.id), eq(broadcastItems.listId, current.id)));
        } else if (prev.position !== position || broken || 'saidIn' in marked) {
          await tx
            .update(broadcastItems)
            .set({ position, phrases, ...marked, updatedAt: now })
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
          ...(spoken[position] ? { saidIn: momentId, ...spoken[position] } : {}),
          phrases: breaksOf(item.phrases),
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
        ...(current.status === 'published' && unseen.length ? { speakerYesAt: now, speakerYesWording: SPEAKER_YES_VERSION } : {}),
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

/** The talk a list stands under now, read before anything is locked. */
async function talkOfList(tx: Pick<Db, 'select'>, input: { target: AuthorTarget; listId: string }): Promise<string | null> {
  const [row] = await tx.select({ momentId: broadcastLists.groupMomentId }).from(broadcastLists).where(and(targetFilter(input.target), eq(broadcastLists.id, input.listId)));
  return row?.momentId ?? null;
}

export async function publishBroadcastList(
  db: Db,
  input: { target: AuthorTarget; listId: string; expectedRevision: number; speakerYes?: string; speakerSelf?: boolean },
): Promise<
  | { ok: true; list: AuthoredBroadcastList }
  | { ok: false; reason: 'not_found' | 'conflict' | 'not_draft' | 'empty_list' | 'speaker_yes' | 'speaker_self' | 'another_voice' | 'said_in_title' }
> {
  const outcome = await db.transaction(async (tx) => {
    const momentId = await talkOfList(tx, input), heard = await holdTranscript(tx, { groupId: input.target.groupId, momentId });
    const [current] = await tx
      .select()
      .from(broadcastLists)
      .where(and(targetFilter(input.target), eq(broadcastLists.id, input.listId)))
      .for('update');
    if (!current) return 'not_found' as const;
    if (current.revision !== input.expectedRevision) return 'conflict' as const;
    /* Supports both initial Publish (draft -> published) and Put back (archived -> published). */
    if (current.status !== 'draft' && current.status !== 'archived') return 'not_draft' as const;

    const items = await tx.select().from(broadcastItems).where(and(eq(broadcastItems.listId, current.id), isNull(broadcastItems.removedAt)));
    if (!items.length) return 'empty_list' as const;
    /* Typed before the transcript came, a line can be the speaker's all the same. It is marked whether or not this
       press goes through, so the page reads the list again and asks. */
    if (heard && momentId === current.groupMomentId && await runsIt(tx, input.target)) {
      if (saidAbove(current, heard)) return 'said_in_title' as const;
      for (const item of items) {
        const found = item.saidIn ? null : saidOf({ ...item, fromTalk: false, said: null }, heard);
        if (typeof found === 'string') return 'another_voice' as const;
        if (found) await tx.update(broadcastItems).set(Object.assign(item, { saidIn: momentId, ...found })).where(eq(broadcastItems.id, item.id));
      }
    }
    /* A speaker's words are shown only with their yes to the sentence asked today, said with this very press. */
    const said = items.filter((item) => item.saidIn);
    if (said.length && !(speakerSentence.settled && input.speakerYes === SPEAKER_YES_VERSION)) return 'speaker_yes' as const;
    if (!input.speakerSelf && said.some((item) => !item.saidBySpeaker)) return 'speaker_self' as const;

    const now = new Date();
    await tx
      .update(broadcastLists)
      .set({
        status: 'published',
        archivedAt: null,
        ...(said.length ? { speakerYesAt: now, speakerYesWording: SPEAKER_YES_VERSION } : {}),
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
        /* it may be the speaker who asked: putting it back asks them again */
        speakerYesAt: null,
        speakerYesWording: null,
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

/**
 * The speaker took their words back, with the recording (`DELETE …/recording`),
 * or the talk came off the schedule (`replaceMoments`):
 * every line chosen from that talk leaves every list, and a list left with
 * nothing is taken down. A line somebody saved keeps its row, unseen, because
 * their own copy and the session's name on it hang from it; the rest are gone.
 * Sending another transcript is not this: it leaves the lists alone.
 */
export async function takeBackWhatWasSaid(db: Pick<Db, 'transaction'>, input: { groupId: string; momentId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const lists = await tx.select({ id: broadcastLists.id, status: broadcastLists.status }).from(broadcastLists)
      .where(and(targetFilter(input), inArray(broadcastLists.id, tx.select({ id: broadcastItems.listId }).from(broadcastItems).where(eq(broadcastItems.saidIn, input.momentId)))))
      .orderBy(asc(broadcastLists.id)).for('update');
    if (!lists.length) return;
    const now = new Date(), ids = lists.map((list) => list.id), said = and(inArray(broadcastItems.listId, ids), eq(broadcastItems.saidIn, input.momentId));
    await tx.delete(broadcastItems).where(and(said, sql`NOT EXISTS (SELECT 1 FROM ${broadcastItemSaves} WHERE ${broadcastItemSaves.itemId} = ${broadcastItems.id})`));
    await tx.update(broadcastItems).set({ removedAt: sql`COALESCE(${broadcastItems.removedAt}, ${now.toISOString()}::timestamptz)`, saidWords: null, saidBySpeaker: null, updatedAt: now }).where(said);
    const standing = new Set((await tx.selectDistinct({ id: broadcastItems.listId }).from(broadcastItems)
      .where(and(inArray(broadcastItems.listId, ids), isNull(broadcastItems.removedAt)))).map((row) => row.id));
    for (const list of lists) {
      await tx.update(broadcastLists).set({ speakerYesAt: null, speakerYesWording: null, revision: sql`${broadcastLists.revision} + 1`, updatedAt: now,
        ...(list.status === 'published' && !standing.has(list.id) ? { status: 'archived' as const, archivedAt: now } : {}) }).where(eq(broadcastLists.id, list.id));
    }
  });
}
