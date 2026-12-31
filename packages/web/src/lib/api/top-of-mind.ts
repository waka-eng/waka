/**
 * Client for `/api/top-of-mind` — mirrors `packages/api/src/routes/top-of-mind.ts`.
 *
 * Layer 3: the one artifact that says who you are becoming. It is versioned
 * rather than mutated — a regeneration writes a new version and supersedes the
 * old one — so there is a history endpoint here as well as a current one.
 *
 * Six of these helpers were physically stranded in the middle of the
 * connections section of the single-file client, several hundred lines from
 * `fetchTopOfMind`, purely because that is where they were appended. Nothing
 * about them changed in the move; they had simply never been filed.
 */

import type { ApiFelt } from "../felt-near";
import type { Answered } from "../line-does";
import type { LineReaction, LineReactionKind } from "../line-reactions";
import type { ApiAttachmentSummary } from "./attachments";
import type { LitSource, LitSpan } from "./inspirations";
import {
  ApiError,
  apiPath,
  deleteJson,
  getJson,
  patchJson,
  postJson,
  putJson,
  type ProfileScoped,
} from "./http";

// ---------------------------------------------------------------------------
// What the artifact is
// ---------------------------------------------------------------------------

export type ApiTopOfMindEntryType =
  | "pattern"
  | "tension"
  | "question"
  | "hypothesis"
  | "action";

export type ApiTopOfMindReason =
  | "initial"
  | "regenerated"
  | "no_change"
  | "member_proposal"
  | "human_edit";

/** One save under a top-of-mind entry: its own words and what it carries. */
export interface ApiGroundSave {
  inspirationId: string;
  /** A bounded excerpt of the save's text; empty for a wordless save. */
  preview: string;
  /** The person's own words a cited signal quoted from it, when it did. */
  quote: string | null;
  attachments: ApiAttachmentSummary[];
  savedAt: string;
  /** What may be lit in this save: spans of `preview` (see `LitSpan`). The
      person's own quoted words where they stand in the preview ('quote'),
      and the words it shares with another save under the same entry
      ('overlap' when there is no quote). Absent: nothing is lit. */
  lit?: LitSpan[];
  litFrom?: LitSource;
}

/** What is said first on home in place of a line that asks, with its own saves:
    a pattern it rests on, a line of an earlier reading that still holds, or a
    principle they said yes to. Exactly one of the ids is set. */
export interface ApiStates { signalId?: string; entryId?: string; principleId?: string;
  /** The early guess, from before there was a reading; `saveIds`: what it rests on. */ guessId?: string; saveIds?: string[]; text: string; /** As on a line. */ notBehind?: boolean; /** `text` is their words, put where this was. */ old?: string; /** The chat that stands on it. */ chatId?: string; groundSaves?: ApiGroundSave[]; inCommon?: string | null; /** What they felt at it. */ reaction?: LineReaction; /** Its writer's own word for what the sentence does (`line-answers`); absent on one from before. */ does?: string | null }

/**
 * One statement inside the artifact. `locked` is the same rule as a signal's:
 * a human edit freezes the words and the server works around them.
 */
export interface ApiTopOfMindEntry {
  id: string;
  type: ApiTopOfMindEntryType;
  body: string;
  /** What the person last said is closer, about this line; absent from an older server. */
  closer?: string;
  belief: string | null;
  prompt: string | null;
  locked: boolean;
  pinned: boolean;
  dismissed: boolean;
  sortOrder: number;
  /** What the entry rests on: signals this profile holds, named. `answered`
      is the ground's ratified standing — the owner has spoken to it (a
      verdict or their own locked words) — computed server-side from the
      feedback and lock records at serve time, never stored. */
  citedSignals: Array<{ id: string; statement: string; statementRevision?: string; answered: boolean; locked: boolean; contested: boolean }>;
  /** The two or three of the person's own saves the entry rests on, chosen by
      the server each time it is served (founder, 2026-12-26). Empty when
      fewer than two stand; absent on an older server. */
  groundSaves?: ApiGroundSave[];
  /** What those saves have in common, in one plain sentence, as its writer said it (2026-12-30); absent on an older line. */
  inCommon?: string | null;
  /** What the person might ask next under this line, written ahead (2026-12-28); null or absent when none stands. */
  opening?: { id: string; asks: string[] } | null;
  /** The chat that already stands on this line, as of this read (`chat-subjects.ts`). */
  chatId?: string | null;
  /** Set on a line that asks when one of its patterns can be said (2026-12-29); absent on an older server. */
  states?: ApiStates | null;
  /** On the first entry: what else can be said first once what states was read on an earlier day; absent on an older server. */
  also?: ApiStates[];
  /** It states, said the old way: not shown behind the first (2026-12-30); absent on an older server. */
  notBehind?: boolean;
  /** What they felt at it (`line-reactions`). */
  reaction?: LineReaction;
  /** Its writer's own word for what the sentence does (`line-answers`); absent on one from before. */ does?: string | null;
  createdAt: string;
  supportChanged?: boolean;
}

/**
 * The single synthesized artifact for a profile. (It was "for a profile or a
 * group" until rooms were removed on 2026-10-12.) Entries compose
 * it, but the artifact is the unit: one identity, one current version, a
 * linear history. A regeneration writes a new version rather than mutating
 * this one.
 */
export interface ApiTopOfMind {
  contentUpdatedAt?: string;
  id: string;
  version: number;
  reason: ApiTopOfMindReason;
  createdAt: string;
  entries: ApiTopOfMindEntry[];
  supportChanged?: boolean;
  generationRevision?: string;
  profileId?: string;
  /** Present only while the server keeps which lines were seen and opened. */
  lineReports?: boolean;
  /** Set while home may say that all of it was read (`all-read`). */
  allReadReports?: boolean;
  /** Present only while the server keeps which questions were on screen (`WAKA_ASKED_BEFORE`). */
  questionReports?: boolean;
  asked?: ApiAsked | null;
  /** What they felt outside the lines above, and what of it stands near (`lib/felt-near`). Their own home only. */
  felt?: ApiFelt;
}
/** A question WAKA asked months ago, and what they saved since that answers it (`asked-before.ts`). */
export interface ApiAsked {
  id: string; askedAt: string; question: string; sentence: string;
  save: { id: string; words: string; photoId: string | null; savedAt: string };
  /** The words of the inspiration that answer. */
  span: string;
  next: string | null;
  /** What they said is closer; it stands over the sentence. */
  closer?: string;
}

export type ApiTopOfMindStatus = "live" | "superseded";

/** A row of the version history — the artifact without its entries. */
export interface ApiTopOfMindVersion {
  id: string;
  version: number;
  status: ApiTopOfMindStatus;
  reason: ApiTopOfMindReason;
  entryCount: number;
  replacedById: string | null;
  replacedAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// The current reading, and the ones it replaced
// ---------------------------------------------------------------------------

/**
 * GET /top-of-mind
 *
 * Null until the first synthesis lands, which is a real state rather than an
 * error: a profile with nothing to read has nothing on its board.
 */
export async function fetchTopOfMind(
  options: ProfileScoped & {
    /** The line that stands first on this device (`lines-read`), so it is sent
        even when a newer reading no longer holds it. The server keeps nothing. */
    stands?: string;
  } = {},
  signal?: AbortSignal,
): Promise<ApiTopOfMind | null> {
  const query = new URLSearchParams();
  if (options.profile) query.set("profile", options.profile);
  if (options.stands) query.set("stands", options.stands);
  const asked = query.toString();
  const body = await getJson<{ topOfMind: ApiTopOfMind | null }>(
    apiPath(`/top-of-mind${asked && `?${asked}`}`),
    "Failed to load your top of mind",
    signal,
  ).catch((error: unknown) => {
    /* A server from before `stands` refuses the whole question: ask as before. */
    if (options.stands && error instanceof ApiError && error.status === 400) return { topOfMind: null, again: true };
    throw error;
  });
  if ("again" in body) return fetchTopOfMind({ profile: options.profile }, signal);
  return body.topOfMind ?? null;
}

/** GET /top-of-mind/versions — newest first. */
export async function fetchTopOfMindVersions(options: ProfileScoped = {}, signal?: AbortSignal): Promise<ApiTopOfMindVersion[]> {
  const query=options.profile?`?profile=${encodeURIComponent(options.profile)}`:'';
  const body = await getJson<{ versions: ApiTopOfMindVersion[] }>(
    apiPath(`/top-of-mind/versions${query}`),
    "Failed to load earlier versions",signal,
  );
  return Array.isArray(body.versions) ? body.versions : [];
}

export async function fetchTopOfMindVersion(artifactId: string, options: ProfileScoped = {}, signal?: AbortSignal): Promise<ApiTopOfMind> {
  const query = options.profile ? `?profile=${encodeURIComponent(options.profile)}` : "";
  const body = await getJson<{ topOfMind: ApiTopOfMind }>(
    apiPath(`/top-of-mind/versions/${encodeURIComponent(artifactId)}${query}`), "Failed to check this reading", signal);
  return body.topOfMind;
}

/** One thought of theirs, and what they saved between the one before it and this one. */
export interface ApiPastThought {
  id: string;
  text: string;
  /** When it was first said. */
  at: string;
  /** It is in the reading that stands now. */
  live: boolean;
  /** It came after the next one in the list: the two share something. */
  follows: boolean;
  /** Their own words over a line they put right. */
  theirs?: true;
  /** It may be on a picture made to be shown: nothing under it is painful, or not read yet. */
  mayShare?: true;
  /** What they felt at it, as it stands now. */
  reaction?: LineReactionKind;
  /** What the line did when they felt it (`line-answers`). */
  reactionTo?: Answered;
  /** `talk`: the talk whose note it was marked in. */
  movedBy: Array<ApiGroundSave & { talk?: string }>;
  groundSaves: ApiGroundSave[];
  inCommon?: string | null;
}

/** How their thoughts changed, newest first, a page at a time; empty when there is only one. */
/** Which day a thought came. */
export type PastDay = Pick<ApiPastThought, 'id' | 'at'>;

export async function fetchPastThoughts(options: ProfileScoped & { before?: string } = {}): Promise<{ thoughts: ApiPastThought[]; next: string | null;
  /** With the first page, the day of every one of them; a server from before 2026-12-31 has none. */ days?: PastDay[] }> {
  const query = new URLSearchParams();
  if (options.profile) query.set("profile", options.profile);
  if (options.before) query.set("before", options.before);
  const asked = query.toString();
  return getJson(apiPath(`/top-of-mind/past${asked && `?${asked}`}`), "Failed to read what was on your mind");
}

/**
 * POST /top-of-mind/refresh
 *
 * Accepted, not done: synthesis runs in the background and the caller polls
 * `fetchTopOfMind` for the version that replaces the current one.
 */
export interface ApiTopOfMindRefreshResult {
  kind: "top_of_mind";
  topOfMindId: string | null;
  version: number;
  outcome: "changed" | "unchanged" | "empty";
}

export interface ApiTopOfMindRefreshStatus {
  status: "pending" | "running" | "succeeded" | "failed" | "unknown";
  runAfter: string | null;
  result: ApiTopOfMindRefreshResult | null;
  requestVersion?: string;
  completedVersion?: string;
}

export interface ApiTopOfMindRefreshReceipt { jobId: string; requestVersion: string }

export async function refreshTopOfMind(): Promise<ApiTopOfMindRefreshReceipt> {
  const receipt = await postJson<ApiTopOfMindRefreshReceipt>(
    apiPath("/top-of-mind/refresh"),
    {},
    "Failed to start a new reading",
  );
  if (typeof receipt?.jobId !== "string" || !receipt.jobId || typeof receipt.requestVersion !== "string" ||
    !/^[1-9]\d{0,18}$/.test(receipt.requestVersion)) throw new Error("The reading request did not return a versioned receipt");
  return { jobId: receipt.jobId, requestVersion: receipt.requestVersion };
}

export function fetchTopOfMindRefresh(jobId: string, signal?: AbortSignal, requestVersion?: string): Promise<ApiTopOfMindRefreshStatus> {
  const query = requestVersion ? `?requestVersion=${encodeURIComponent(requestVersion)}` : "";
  return getJson(apiPath(`/top-of-mind/refresh/${encodeURIComponent(jobId)}${query}`), "Failed to check your reading", signal);
}

// ---------------------------------------------------------------------------
// One entry at a time
// ---------------------------------------------------------------------------

/** PATCH /top-of-mind/entries/:entryId — rewriting an entry locks it. */
export async function updateTopOfMindEntry(
  entryId: string,
  input: { body: string },
  options: ProfileScoped = {},
): Promise<ApiTopOfMindEntry> {
  const body = await patchJson<{ entry: ApiTopOfMindEntry }>(
    apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`),
    input,
    "Failed to update this entry",
  );
  return body.entry;
}

/**
 * POST /top-of-mind/entries/:entryId/pin
 *
 * Holding is one-directional by design: the generator reads a held entry on
 * every pass and carries it into the version it writes, so releasing it is
 * dismissing it rather than a second state to toggle back through.
 */
export async function holdTopOfMindEntry(
  entryId: string,
): Promise<ApiTopOfMindEntry> {
  const body = await postJson<{ entry: ApiTopOfMindEntry }>(
    apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/pin`),
    {},
    "Failed to hold that entry",
  );
  return body.entry;
}

/** POST /top-of-mind/entries/:entryId/dismiss */
export async function dismissTopOfMindEntry(
  entryId: string,
): Promise<ApiTopOfMindEntry> {
  const body = await postJson<{ entry: ApiTopOfMindEntry }>(
    apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/dismiss`),
    {},
    "Failed to take that entry down",
  );
  return body.entry;
}

/**
 * POST /top-of-mind/entries/:entryId/release
 *
 * Hands an edited entry back to the generator: the words stand until the
 * next synthesis, which may then reword or retire them like any generated
 * line. Nothing is rewritten at release time.
 */
export async function releaseTopOfMindEntry(
  entryId: string,
): Promise<ApiTopOfMindEntry> {
  const body = await postJson<{ entry: ApiTopOfMindEntry }>(
    apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/release`),
    {},
    "Failed to hand this line back",
  );
  return body.entry;
}

/**
 * POST /top-of-mind/entries/:entryId/met: this line was on screen, or was
 * opened. Nothing waits for it and nothing shows it (`lib/line-met.ts`).
 */
export async function reportLineMet(entryId: string, act: "seen" | "opened"): Promise<void> {
  await postJson(apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/met`), { act }, "Failed to note this line");
}

/** What they felt at a line, given or changed; null takes it back. `line`: the words in front of them.
    `days`: the days it already stood first here. */
export async function reactToLine(entryId: string, line: string, kind: LineReactionKind | null, days?: readonly string[], to?: Answered,
  /** Pressed when WAKA was last open: so many ms ago, over one that was on its way. In the address, where a server from before lets it be. */
  before?: { ago: number; over?: LineReactionKind | null }): Promise<LineReaction | null> {
  const since = before ? `?ago=${Math.max(0, Math.round(before.ago))}${before.over === undefined ? '' : `&over=${before.over ?? 'none'}`}` : '';
  const at = apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/reaction${since}`), failed = "Failed to keep that";
  return (kind ? await putJson<{ reaction: LineReaction | null }>(at, { kind, line, ...(days?.length ? { days } : {}), ...(to ? { to } : {}) }, failed)
    : await deleteJson<{ reaction: LineReaction | null }>(at, { line }, failed)).reaction;
}
/** They have left a principle they said no to: only now is it theirs no more. True when this did it. */
export async function leftPrinciple(id: string): Promise<boolean> {
  return (await postJson<{ left: boolean }>(apiPath(`/top-of-mind/entries/${encodeURIComponent(id)}/reaction/left`), {}, "Failed to note that")).left;
}
/** A line a reaction keeps, or brought back, stood first on this day of theirs. */
export async function reportReactionDay(entryId: string, day: string): Promise<void> {
  await postJson(apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/reaction/day`), { day }, "Failed to note this day");
}

/** Home said what answered an old question: it is not said again after today. */
export async function markAskedSaid(entryId: string): Promise<void> {
  await postJson(apiPath(`/top-of-mind/asked/${encodeURIComponent(entryId)}/said`), {}, "Failed to note this line");
}
/** What is closer than the sentence that was said. */
export async function correctAsked(entryId: string, line: string, closer: string): Promise<void> {
  await postJson(apiPath(`/top-of-mind/asked/${encodeURIComponent(entryId)}/closer`), { line, closer }, "Failed to keep what is closer");
}

/** POST /top-of-mind/all-read: they had read all of this reading before today. Asked only while the
    reading carries `allReadReports`. `tomorrow`: when their next day begins. */
export async function reportAllRead(readingId: string, tomorrow: string): Promise<void> {
  await postJson(apiPath("/top-of-mind/all-read"), { readingId, tomorrow }, "Failed to note this reading");
}

/** POST /top-of-mind/entries/:entryId/restore */
export async function restoreTopOfMindEntry(
  entryId: string,
): Promise<ApiTopOfMindEntry> {
  const body = await postJson<{ entry: ApiTopOfMindEntry }>(
    apiPath(`/top-of-mind/entries/${encodeURIComponent(entryId)}/restore`),
    {},
    "Failed to put that entry back",
  );
  return body.entry;
}
