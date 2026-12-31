/**
 * Client for `/api/lists`, `/api/admin/cohorts`, and `/api/groups/:groupId/lists`
 * — mirrors `packages/api/src/routes/lists.ts`, `admin-cohorts.ts`, and
 * `lib/broadcast-lists.ts` (goal `broadcast-lists`).
 */
import type { ApiWhoElsePerson } from "./cohorts";
import { ApiError, apiPath, getJson, postJson, putJson, requestVoid } from "./http";

export type ApiBroadcastAudience = "cohort";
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
  dismissedAt: string | null;
}

export interface ApiReaderBroadcastFeedItem {
  id: string;
  listId: string;
  listTitle: string;
  groupId: string;
  groupName: string;
  position: number;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  saveTimes: number;
  publishedAt: string;
  dismissedAt: string | null;
  own?: boolean;
}

export interface ApiReaderBroadcastFeed {
  shared: ApiReaderBroadcastFeedItem[];
  archived: ApiReaderBroadcastFeedItem[];
}

/** One line in a program's place beside the person's own saves. */
export interface ApiProgramLine {
  id: string;
  listId: string;
  listTitle: string;
  groupId: string;
  momentId: string | null;
  position: number;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  saveTimes: number;
  publishedAt: string;
  inspirationId: string | null;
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
  /** Chosen from the transcript of the list's talk. */
  fromTalk?: boolean;
  /** With it: the words as they were chosen, when the line itself was changed since. */
  said?: string | null;
  /** Where a chosen line breaks into pieces a student can press; one, or null, is the whole line. */
  phrases?: string[] | null;
}

/** A line of a transcript, and whether the talk's speaker said it; null when the file did not say who spoke. */
export interface TalkLine { position: number; text: string; bySpeaker: boolean | null }

export interface ApiAuthoredBroadcastItem {
  id: string;
  position: number;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  revision: number;
  fromTalk?: boolean;
  /** With it: the words as they were said, and whether the transcript says the speaker said them. */
  said?: string | null;
  bySpeaker?: boolean | null;
  /** Where a chosen line breaks into pieces a student can press; one, or null, is the whole line. */
  phrases?: string[] | null;
  savers: number | null;
}

export interface ApiAuthoredBroadcastList {
  /** With lines from a talk: whether the speaker's yes to today's sentence stands. Null or absent without any. */
  speakerYes?: boolean | null;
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

/** How far WAKA is into what it may do for a program this month. */
export type ApiProgramSpent = "half" | "most" | "all";

export interface ApiAdminCohort {
  id: string;
  name: string;
  timezone: string;
  joinCode: string;
  /** Whether the link still lets new people in; left out, it does. */
  joinOpen?: boolean;
  people: number;
  seated: boolean;
  runs: boolean;
  /** Only for one they run. */
  spent?: ApiProgramSpent | null;
  createdAt?: string;
  /** Lists written for it and not shared yet. */
  drafts?: number;
  /** `shared`: a list from this talk has been shared. */
  talks: Array<{ id: string; title: string; speaker: string | null; startsAt: string; endsAt: string; shared?: boolean }>;
}

export interface BroadcastToCohortsPayload {
  requestId: string;
  groupIds: string[];
  title: string;
  intro?: string | null;
  groupMomentId?: string | null;
  sourceKind?: ApiBroadcastSourceKind;
  items: Array<{
    kind: ApiBroadcastItemKind;
    body: string;
    secondaryText?: string | null;
    attribution?: string | null;
    url?: string | null;
  }>;
  publish: boolean;
}

export interface ApiBroadcastToCohortsResult {
  requestId: string;
  replayed: boolean;
  people: number;
  results: Array<{
    groupId: string;
    groupName: string;
    listId: string;
    status: ApiBroadcastStatus;
    people: number;
  }>;
}

/** GET /api/lists — published cohort lists readable by the signed-in human profile. */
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

/** GET /api/lists/:id — one published cohort list with all items and reader save status. */
/** PUT /api/lists/:id/opened — record that this reader opened the list. */
export async function markListOpened(listId: string, signal?: AbortSignal): Promise<void> {
  await requestVoid(apiPath(`/lists/${encodeURIComponent(listId)}/opened`), "PUT", undefined, "Failed to mark list opened", signal);
}

/** GET /api/lists/items — flat unconfirmed (shared) and passed (archived) broadcasted inspirations. */
export async function fetchBroadcastFeed(signal?: AbortSignal): Promise<ApiReaderBroadcastFeed> {
  try {
    const body = await getJson<Partial<ApiReaderBroadcastFeed>>(
      apiPath("/lists/items"),
      "Failed to load shared inspirations",
      signal,
    );
    return {
      shared: Array.isArray(body.shared) ? body.shared : [],
      archived: Array.isArray(body.archived) ? body.archived : [],
    };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
      return { shared: [], archived: [] };
    }
    throw error;
  }
}

/** GET /api/lists/lines — every standing line of the programs this person is in, added or not. `emptied`: sessions whose every line was taken down. */
export async function fetchProgramLines(signal?: AbortSignal): Promise<{ lines: ApiProgramLine[]; emptied: string[] }> {
  try {
    const body = await getJson<{ lines?: ApiProgramLine[]; emptied?: string[] }>(apiPath("/lists/lines"), "Failed to load the program's lines", signal);
    return { lines: Array.isArray(body.lines) ? body.lines : [], emptied: Array.isArray(body.emptied) ? body.emptied : [] };
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return { lines: [], emptied: [] };
    throw error;
  }
}

/** PUT /api/lists/items/:itemId/dismiss — pass/archive a broadcasted inspiration. */
export async function dismissBroadcastItem(itemId: string, signal?: AbortSignal): Promise<void> {
  await requestVoid(
    apiPath(`/lists/items/${encodeURIComponent(itemId)}/dismiss`),
    "PUT",
    undefined,
    "Failed to archive item",
    signal,
  );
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
  /** The version of the sentence the speaker said yes to (`lib/speaker-yes.ts`). */
  speakerYes?: string;
  /** The organizer says the person who said it is the speaker, where the transcript does not. */
  speakerSelf?: true;
}

export interface BroadcastAuthorApi {
  list(signal?: AbortSignal): Promise<ApiAuthoredBroadcastList[]>;
  create(input: CreateBroadcastListPayload): Promise<ApiAuthoredBroadcastList>;
  update(listId: string, input: UpdateBroadcastListPayload): Promise<ApiAuthoredBroadcastList>;
  publish(listId: string, expectedRevision: number, speakerYes?: string, speakerSelf?: true): Promise<ApiAuthoredBroadcastList>;
  archive(listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList>;
  /** What was said in a talk, line by line; null when there is no transcript, or its week is over. Its organizer's alone. */
  words?(momentId: string, signal?: AbortSignal): Promise<TalkLine[] | null>;
  /** The organizer says a line the file put under another name is the speaker's. */
  speakers?(momentId: string, position: number): Promise<void>;
}

export async function sayLineIsTheSpeakers(groupId: string, momentId: string, position: number): Promise<void> {
  await putJson(apiPath(`/groups/${encodeURIComponent(groupId)}/moments/${encodeURIComponent(momentId)}/recording/lines/${position}/speaker`), {}, "Failed to mark a line as the speaker's");
}

export async function fetchTalkWords(groupId: string, momentId: string, signal?: AbortSignal): Promise<TalkLine[] | null> {
  try {
    const { lines } = await getJson<{ lines?: TalkLine[] }>(
      apiPath(`/groups/${encodeURIComponent(groupId)}/moments/${encodeURIComponent(momentId)}/recording/lines`),
      "Failed to read what was said",
      signal,
    );
    return Array.isArray(lines) && lines.length ? lines : null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return null;
    throw error;
  }
}

/** Admin hub cohort list & cohort-targeted broadcast authoring (`/api/admin/cohorts`). */
export async function fetchAdminCohorts(signal?: AbortSignal): Promise<ApiAdminCohort[]> {
  const body = await getJson<{ cohorts: ApiAdminCohort[] }>(apiPath("/admin/cohorts"), "Failed to load programs", signal);
  return Array.isArray(body.cohorts) ? body.cohorts : [];
}

/** Close one program's link, or open the same one again. Everybody in it stays. */
export async function setAdminJoinLink(groupId: string, open: boolean): Promise<boolean> {
  return (await putJson<{ joinOpen: boolean }>(apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/join-link`), { open }, "Failed to change the link")).joinOpen;
}

export async function createAdminCohort(name: string, timezone: string): Promise<ApiAdminCohort> {
  return (
    await postJson<{ cohort: ApiAdminCohort }>(
      apiPath("/admin/cohorts"),
      { name, timezone },
      "Failed to create program",
    )
  ).cohort;
}

export type ApiBroadcastExtractionLanguage = "source" | "ko" | "en" | "en_ko";

/** What a card was made from. For the admin's eyes, never shared or stored. */
export interface ApiBroadcastCardCheck {
  quote: string;
  speaker: string | null;
  look: Array<"number" | "speaker" | "name" | "alone">;
}

export interface ApiBroadcastExtractionResult {
  title: string;
  intro: string | null;
  items: ApiBroadcastItemInput[];
  /** One for each item, in the same order. */
  checks?: ApiBroadcastCardCheck[];
  /** Good cards that were not chosen, best first. */
  spare?: Array<{ item: ApiBroadcastItemInput; check: ApiBroadcastCardCheck }>;
  leftOut?: { notInTalk: number; repeated: number; unusable: number };
  /** Parts Tiro would not hand over. */
  locked?: number;
  sourceKind: "tiro" | "external";
}

export interface ApiBroadcastSources {
  tiro: boolean;
}

export interface ApiTiroWorkspace {
  id: string;
  name: string;
}

export interface ApiTiroRecording {
  id: string;
  title: string;
  recordedAt: string | null;
  seconds: number | null;
}

export interface ApiTiroRecordingPage {
  workspaceId: string;
  recordings: ApiTiroRecording[];
  nextCursor: string | null;
}

export async function broadcastToAdminCohorts(
  input: BroadcastToCohortsPayload,
): Promise<ApiBroadcastToCohortsResult> {
  return postJson<ApiBroadcastToCohortsResult>(
    apiPath("/admin/cohorts/broadcast"),
    input,
    "Failed to share list",
  );
}

/** GET /api/admin/cohorts/broadcast/sources — whether Tiro API is connected on this stage. */
export async function fetchAdminBroadcastSources(signal?: AbortSignal): Promise<ApiBroadcastSources> {
  try {
    const body = await getJson<Partial<ApiBroadcastSources>>(
      apiPath("/admin/cohorts/broadcast/sources"),
      "Failed to check talk sources",
      signal,
    );
    return { tiro: body.tiro === true };
  } catch {
    return { tiro: false };
  }
}

/** GET /api/admin/cohorts/broadcast/tiro/workspaces — list connected Tiro workspaces. */
export async function fetchTiroWorkspaces(signal?: AbortSignal): Promise<ApiTiroWorkspace[]> {
  const body = await getJson<{ workspaces: ApiTiroWorkspace[] }>(
    apiPath("/admin/cohorts/broadcast/tiro/workspaces"),
    "Failed to load Tiro workspaces",
    signal,
  );
  return Array.isArray(body.workspaces) ? body.workspaces : [];
}

/** GET /api/admin/cohorts/broadcast/tiro/recordings — list recordings in a Tiro workspace. */
export async function fetchTiroRecordings(
  input: { workspace?: string; cursor?: string } = {},
  signal?: AbortSignal,
): Promise<ApiTiroRecordingPage> {
  const params = new URLSearchParams();
  if (input.workspace) params.set("workspace", input.workspace);
  if (input.cursor) params.set("cursor", input.cursor);
  const query = params.toString();
  const path = query
    ? `/admin/cohorts/broadcast/tiro/recordings?${query}`
    : "/admin/cohorts/broadcast/tiro/recordings";
  const body = await getJson<Partial<ApiTiroRecordingPage>>(
    apiPath(path),
    "Failed to load Tiro recordings",
    signal,
  );
  return {
    workspaceId: typeof body.workspaceId === "string" ? body.workspaceId : "",
    recordings: Array.isArray(body.recordings) ? body.recordings : [],
    nextCursor: typeof body.nextCursor === "string" && body.nextCursor ? body.nextCursor : null,
  };
}

export async function extractAdminBroadcastCards(
  input: {
    source:
      | { kind: "text"; text: string; fileName?: string }
      | { kind: "tiro"; id: string; title?: string };
    language: ApiBroadcastExtractionLanguage;
    speaker?: string | null;
  },
  signal?: AbortSignal,
): Promise<ApiBroadcastExtractionResult> {
  return postJson<ApiBroadcastExtractionResult>(
    apiPath("/admin/cohorts/broadcast/extract"),
    input,
    "Failed to make cards from talk",
    signal,
  );
}

export async function fetchAdminCohortLists(
  groupId: string,
  signal?: AbortSignal,
): Promise<{ cohort: ApiAdminCohort; lists: ApiAuthoredBroadcastList[] }> {
  const body = await getJson<{ cohort: ApiAdminCohort; lists: ApiAuthoredBroadcastList[] }>(
    apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/lists`),
    "Failed to load lists",
    signal,
  );
  return { cohort: body.cohort, lists: Array.isArray(body.lists) ? body.lists : [] };
}

export async function createAdminCohortList(
  groupId: string,
  input: CreateBroadcastListPayload,
): Promise<ApiAuthoredBroadcastList> {
  return (
    await postJson<{ list: ApiAuthoredBroadcastList }>(
      apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/lists`),
      input,
      "Failed to create list",
    )
  ).list;
}

export async function updateAdminCohortList(
  groupId: string,
  listId: string,
  input: UpdateBroadcastListPayload,
): Promise<ApiAuthoredBroadcastList> {
  return (
    await putJson<{ list: ApiAuthoredBroadcastList }>(
      apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}`),
      input,
      "Failed to update list",
    )
  ).list;
}

export async function publishAdminCohortList(
  groupId: string,
  listId: string,
  expectedRevision: number,
  speakerYes?: string,
  speakerSelf?: true,
): Promise<ApiAuthoredBroadcastList> {
  return (
    await postJson<{ list: ApiAuthoredBroadcastList }>(
      apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/publish`),
      { expectedRevision, ...(speakerYes ? { speakerYes } : {}), ...(speakerSelf ? { speakerSelf } : {}) },
      "Failed to publish list",
    )
  ).list;
}

export async function archiveAdminCohortList(
  groupId: string,
  listId: string,
  expectedRevision: number,
): Promise<ApiAuthoredBroadcastList> {
  return (
    await postJson<{ list: ApiAuthoredBroadcastList }>(
      apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/archive`),
      { expectedRevision },
      "Failed to take down list",
    )
  ).list;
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

export async function publishCohortList(groupId: string, listId: string, expectedRevision: number, speakerYes?: string, speakerSelf?: true): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/publish`), { expectedRevision, ...(speakerYes ? { speakerYes } : {}), ...(speakerSelf ? { speakerSelf } : {}) }, "Failed to publish cohort list")).list;
}

export async function archiveCohortList(groupId: string, listId: string, expectedRevision: number): Promise<ApiAuthoredBroadcastList> {
  return (await postJson<{ list: ApiAuthoredBroadcastList }>(apiPath(`/groups/${encodeURIComponent(groupId)}/lists/${encodeURIComponent(listId)}/archive`), { expectedRevision }, "Failed to take down cohort list")).list;
}
