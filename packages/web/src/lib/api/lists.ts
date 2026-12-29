/**
 * Client for `/api/lists` (and shared wire types for `/api/admin/lists` and
 * `/api/groups/:groupId/lists`) — mirrors `packages/api/src/routes/lists.ts`
 * and `packages/api/src/lib/broadcast-lists.ts` (goal `broadcast-lists`).
 */
import type { ApiWhoElsePerson } from "./cohorts";
import { ApiError, apiPath, getJson, postJson, putJson, requestVoid } from "./http";

export type ApiBroadcastAudience = "everyone" | "cohort";
export type ApiBroadcastStatus = "draft" | "published" | "archived";
export type ApiBroadcastItemKind = "text" | "link";
export type ApiBroadcastSourceKind = "manual" | "tiro" | "captain" | "external";

export interface ApiReaderBroadcastItem {
  id: string;
  position: number;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  saved: {
    inspirationId: string;
    itemRevision: number;
    times: number;
    savedAt: string;
    inCohort?: boolean;
    whoElse?: ApiWhoElsePerson[];
    reflection?: string | null;
  } | null;
  saveTimes: number;
}

export interface ApiReaderBroadcastListSummary {
  id: string;
  audience: ApiBroadcastAudience;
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

export interface ApiReaderBroadcastListDetail extends ApiReaderBroadcastListSummary {
  items: ApiReaderBroadcastItem[];
}

export interface ApiBroadcastItemInput {
  id?: string;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText?: string | null;
  attribution?: string | null;
  url?: string | null;
}

export interface ApiAuthoredBroadcastItem {
  id: string;
  position: number;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  savers: number | null;
}

export interface ApiAuthoredBroadcastList {
  id: string;
  audience: ApiBroadcastAudience;
  groupId: string | null;
  groupMomentId: string | null;
  momentTitle: string | null;
  title: string;
  intro: string | null;
  status: ApiBroadcastStatus;
  sourceKind: ApiBroadcastSourceKind;
  revision: number;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  counts: {
    openers: number | null;
    savers: number | null;
  };
  items: ApiAuthoredBroadcastItem[];
}

/** GET /api/lists — published lists readable by the signed-in human profile. */
export async function fetchReadableLists(signal?: AbortSignal): Promise<ApiReaderBroadcastListSummary[]> {
  try {
    const body = await getJson<{ lists: ApiReaderBroadcastListSummary[] }>(
      apiPath("/lists"),
      "Failed to load shared lists",
      signal,
    );
    return Array.isArray(body.lists) ? body.lists : [];
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return [];
    throw error;
  }
}

/** GET /api/lists/:id — one published list with all items and reader save status. */
export async function fetchReadableList(listId: string, signal?: AbortSignal): Promise<ApiReaderBroadcastListDetail> {
  const body = await getJson<{ list: ApiReaderBroadcastListDetail }>(
    apiPath(`/lists/${encodeURIComponent(listId)}`),
    "Failed to load this list",
    signal,
  );
  if (!body.list) throw new ApiError({ status: 404, message: "List not found" });
  return body.list;
}

/** PUT /api/lists/:id/opened — record that this reader opened the list. */
export async function markListOpened(listId: string, signal?: AbortSignal): Promise<void> {
  await requestVoid(apiPath(`/lists/${encodeURIComponent(listId)}/opened`), "PUT", undefined, "Failed to mark list opened", signal);
}

/** PUT /api/lists/:id/cue-dismissed — hide the home cue for this list. */
export async function dismissListCue(listId: string, signal?: AbortSignal): Promise<void> {
  await requestVoid(apiPath(`/lists/${encodeURIComponent(listId)}/cue-dismissed`), "PUT", undefined, "Failed to dismiss cue", signal);
}

export interface CreateBroadcastListPayload {
  title: string;
  intro?: string | null;
  groupMomentId?: string | null;
  sourceKind?: ApiBroadcastSourceKind;
  items?: ApiBroadcastItemInput[];
}

export interface UpdateBroadcastListPayload {
  expectedRevision: number;
  title: string;
  intro?: string | null;
  groupMomentId?: string | null;
  items: ApiBroadcastItemInput[];
}

export interface BroadcastAuthorApi {
  list(signal?: AbortSignal): Promise<ApiAuthoredBroadcastList[]>;
  create(input: CreateBroadcastListPayload): Promise<ApiAuthoredBroadcastList>;
  update(listId: string, input: UpdateBroadcastListPayload): Promise<ApiAuthoredBroadcastList>;
  publish(listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList>;
  archive(listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList>;
}

/** Admin hub global list authoring (`/api/admin/lists`). */
export async function fetchAdminLists(signal?: AbortSignal): Promise<ApiAuthoredBroadcastList[]> {
  const body = await getJson<{ lists: ApiAuthoredBroadcastList[] }>(apiPath("/admin/lists"), "Failed to load lists", signal);
  return Array.isArray(body.lists) ? body.lists : [];
}

export async function createAdminList(input: CreateBroadcastListPayload): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath("/admin/lists"), input, "Failed to create list")).list;
}

export async function updateAdminList(listId: string, input: UpdateBroadcastListPayload): Promise<ApiAuthoredBroadcastList> {
  return (await putJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/admin/lists/${encodeURIComponent(listId)}`), input, "Failed to update list")).list;
}

export async function publishAdminList(listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/admin/lists/${encodeURIComponent(listId)}/publish`), { expectedRevision }, "Failed to publish list")).list;
}

export async function archiveAdminList(listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/admin/lists/${encodeURIComponent(listId)}/archive`), { expectedRevision }, "Failed to take down list")).list;
}

/** Cohort organizer list authoring (`/api/groups/:groupId/lists`). */
export async function fetchCohortLists(groupId: string, signal?: AbortSignal): Promise<ApiAuthoredBroadcastList[]> {
  const body = await getJson<{ lists: ApiAuthoredBroadcastList[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists`), "Failed to load cohort lists", signal);
  return Array.isArray(body.lists) ? body.lists : [];
}

export async function createCohortList(groupId: string, input: CreateBroadcastListPayload): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists`), input, "Failed to create cohort list")).list;
}

export async function updateCohortList(groupId: string, listId: string, input: UpdateBroadcastListPayload): Promise<ApiAuthoredBroadcastList> {
  return (await putJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}`), input, "Failed to update cohort list")).list;
}

export async function publishCohortList(groupId: string, listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/publish`), { expectedRevision }, "Failed to publish cohort list")).list;
}

export async function archiveCohortList(groupId: string, listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/archive`), { expectedRevision }, "Failed to take down cohort list")).list;
}
