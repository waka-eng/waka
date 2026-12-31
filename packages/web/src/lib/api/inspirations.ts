import { mayBeStill, newestRead, wordsChanged, wordsLanded } from "../still-days";
import { talkOwed } from "../talk-owed";
import { measureJourney } from '../journey-performance';
/**
 * Client for `/api/inspirations` — mirrors `packages/api/src/routes/inspirations.ts`.
 *
 * Layer 1: what a person kept. The archive itself, plus the short Q&A that
 * hangs off one capture, which the server treats as part of the same row
 * rather than a resource of its own — so the reflection verbs live here too,
 * exactly as they do on the route file this mirrors.
 */

import {
  ApiError,
  apiPath,
  getJson,
  patchJson,
  postJson,
  requestVoid,
  type ProfileScoped,
} from "./http";
import type { ApiAttachment, ApiAttachmentSummary } from "./attachments";
import type { ApiInspirationProcessingReceipt } from './inspiration-processing';
import type { ApiInspirationSaveReceipt, InspirationSaveOptions } from './inspiration-save-requests';
import { fetchInspirationSaveRequest } from './inspiration-save-requests';

// ---------------------------------------------------------------------------
// What a capture is
// ---------------------------------------------------------------------------

export type ApiInspirationKind = "note" | "link" | "image" | "mixed" | "audio";

/**
 * Whose initiative the content was: the person's words (typed here, or relayed
 * by an agent on their behalf) versus an agent's own observation. Distinct
 * from which session captured it, which the server audits separately.
 */
export type ApiInspirationSource = "app" | "agent";

/** Whether a capture may appear in the fields of rooms this account is in. */
export type ApiInspirationVisibility = "private" | "public";

/**
 * The short human-authored Q&A hanging off a capture. Layer-1 detail: kept,
 * the person's own words, and input to extraction.
 */
export interface ApiReflection {
  saveRequest?: ApiInspirationSaveReceipt;
  processing?: ApiInspirationProcessingReceipt;
  id: string;
  inspirationId: string;
  question: string;
  answer: string | null;
  skipped: boolean;
  createdAt: string;
}

/** One row of the archive: whatever the list needs, and nothing more. */
export interface ApiInspirationSummary {
  category?: string | null;
  id: string;
  /** Current owned material, including reflections and effective media. */
  materialRevision?:string;
  textPreview: string;
  kind: ApiInspirationKind | null;
  source: ApiInspirationSource;
  /* carried on the summary too: the field marks which of your own memories
     are out in the rooms, and it cannot do that from the detail alone */
  visibility: ApiInspirationVisibility;
  createdAt: string;
  updatedAt: string;
  attachmentSummary: ApiAttachmentSummary[];
  /** Completed answers; offered-but-skipped questions do not mark this reflected. */
  reflectionCount: number;
  /** In a search: made in the time it named, or found by its words apart. Absent
      when the phrase itself was found, and on a list that is not a search. */
  foundBy?: 'time' | 'words';
  /** Added from a program they are in: the session it was said in (`key`), or the list where no session is named. */
  fromProgram?: { key: string; title: string; /** It is a moment of that session, with no words: when it was pressed. */ at?: string };
  /** In a search: the part of a recording that was found. */
  heard?: string;
}

/** One capture, opened: the full text and everything hanging off it. */
export interface ApiInspiration {
  materialRevision?:string;
  /** Whether WAKA may hold it up in a picture others see (`fit-to-show.ts`). Absent, it may not. */
  fitToShow?: boolean;
  /** Whether WAKA may say it back to them by itself on another day. Absent, it may not. */
  mayRecall?: boolean;
  /** The server that kept it knows of talks (`talk-owed.ts`). */
  knowsTalks?: true;
  /** As on a list (`ApiInspirationSummary`). */
  fromProgram?: ApiInspirationSummary['fromProgram'];
  conversationOrigin?:{conversationId:string|null;messageId:string|null;authorship:'user'|'adopted'}|null;
  saveRequest?: ApiInspirationSaveReceipt;
  processing?: ApiInspirationProcessingReceipt;
  id: string;
  profileId: string;
  text: string;
  kind: ApiInspirationKind | null;
  source: ApiInspirationSource;
  /** What this keep is about, in a word or two, read off the keep itself.
      Absent on an older server and null for anything the reading could not
      place — both mean "in all, and in nothing else". */
  category?: string | null;
  /** Whether the rooms this account is in can see it. Never inferred. */
  visibility: ApiInspirationVisibility;
  createdAt: string;
  updatedAt: string;
  attachments: ApiAttachment[];
  reflections: ApiReflection[];
}

export interface CreateReflectionRequest {
  /** Required, trimmed, max 4 KB. */
  question: string;
  /** Optional. Empty / whitespace becomes `null` server-side. */
  answer?: string;
  /** Optional. When `true` the row is recorded as a deliberate "no answer". */
  skipped?: boolean;
}

export interface CreateInspirationRequest {
  fromConversation?:{conversationId:string;messageId:string;selectedText:string;adopted:boolean};
  /** Shared list item origin (goal `broadcast-lists`): saves privately with deterministic idempotency key. */
  fromList?: { itemId: string; revision: number; times: number };
  /** The talk whose page a photo or a voice note was taken from: it stands there afterwards, for them alone. */
  fromMoment?: string;
  /** The question this save answers, when WAKA asked one (onboarding). */
  prompt?: string;
  /* `{ type: 'file' }` (2026-10-15, `FILE_ATTACHMENT_CONTENT_TYPES` in
     `./file-accept`) is in the union now that the note composer has "Add
     file". There is no 'file' KIND, so a note whose attachments are files
     and words is sent as 'note' — see `kind` in `Home.tsx`'s `keepIt`. */
  attachments?: Array<{ type: 'link'; url: string; name?: string } | { type: 'image' | 'audio' | 'file'; key: string; contentType: string; size: number; name?: string; /** `smallPicture` of an image. */ small?: string }>;
  text: string;
  kind?: ApiInspirationKind;
  source?: ApiInspirationSource;
  /** The door it came through, when not typed in WAKA: counted weekly, never shown. */
  arrivedVia?: 'share' | 'import' | 'chat' | 'list';
  /** Brought in with more behind it: the last of them asks for the one thought (`brought-together.ts` on the server). */
  oneOfMany?: true;
  /**
   * Omitted means private. The server's column default decides what unset
   * means, so this stays optional rather than defaulting on the client —
   * one place decides, and it is the one furthest from a mistake.
   */
  visibility?: ApiInspirationVisibility;
  /** Reflections saved with the capture, so a save is never half-recorded. */
  reflections?: CreateReflectionRequest[];
}

export interface UpdateInspirationRequest {
  /** Opening a memory up, or closing it again. Editable in both directions. */
  visibility?: ApiInspirationVisibility;
  text?: string;
  /** The words the edit began from: changed elsewhere since, the server
      refuses with `changed_elsewhere` and writes nothing. */
  was?: string;
  kind?: ApiInspirationKind;
}

export interface FetchInspirationsOptions extends ProfileScoped {
  includeCategories?: boolean;
  q?: string;
  /** The stretches of time `q` names, and what it says beside them (`time-words.ts`). */
  when?: string;
  beside?: string;
  category?: string;
  limit?: number;
  /** Opaque, from a previous page's `nextCursor`. */
  cursor?: string;
}

/** One page, plus the way to ask for the next one. */
export interface ApiInspirationPage {
  categories?: string[];
  inspirations: ApiInspirationSummary[];
  nextCursor?: string;
  /** How many the archive holds under this query — not how many were sent.
      Absent from an older server, which is why every reader treats a missing
      total as "no better information than the length of what arrived". */
  total?: number;
  /** Ids added because they are close to the query in meaning, after the
      word matches (journeys audit, item 8). Absent when words were enough. */
  meaning?: string[];
}

export async function fetchInspirationSnapshot(profileId:string,signal?:AbortSignal):Promise<{profileId:string;total:number;fingerprint:string|null}>{
  const row=await getJson<{profileId:string;total:number;fingerprint:string|null}>(apiPath(`/inspirations/snapshot?profile=${encodeURIComponent(profileId)}`),'Could not validate the archive',signal);
  if(!row||row.profileId!==profileId||!Number.isSafeInteger(row.total)||row.total<0||row.fingerprint!==null&&!/^[a-f0-9]{64}$/.test(row.fingerprint))throw new ApiError({status:200,code:'invalid_snapshot',message:'Could not validate the archive'});
  return row;
}

// ---------------------------------------------------------------------------
// The archive
// ---------------------------------------------------------------------------

/** Reconcile a keyed, explicitly scoped write once. The caller owns the frozen
 * payload and identity; looking up a receipt never authorizes a fresh create. */
async function reconcileInspirationSave<T>(write: () => Promise<T>, options: InspirationSaveOptions,
  operation: 'inspiration' | 'reflection', inspirationId?: string): Promise<T> {
  try { return await write(); }
  catch (original) {
    if (!options.requestId || !options.profile || options.signal?.aborted || !(original instanceof ApiError) ||
      !(original.status === 0 || original.status === 408 || original.status >= 500 || original.code === 'save_in_progress')) throw original;
    let saved;
    try { saved = await fetchInspirationSaveRequest(options.requestId, options, options.signal); }
    catch (check) {
      if (check instanceof ApiError && [401, 403, 410].includes(check.status)) throw check;
      // Missing/in-flight is not proof of failure. Keep the ambiguous outcome
      // so the pending intent can be resumed; never manufacture a fresh key.
      throw original;
    }
    if (saved.operation !== operation || (inspirationId && saved.inspirationId !== inspirationId)) {
      throw new ApiError({ status: 409, code: 'save_request_conflict', message: 'This save request was already used for different content.' });
    }
    // Lookup identifies committed work, but cannot prove its original payload
    // matches this call. One replay with the SAME identity lets the server
    // verify the input hash and return current words, without another create.
    // This is bounded: a second ambiguous response returns to the caller.
    return write();
  }
}

/** First saves return 201; a replay returns the current row without another
 * capture. Processing is separate from either save acknowledgment. */
export async function createInspiration(
  input: CreateInspirationRequest,
  options: InspirationSaveOptions = {},
): Promise<ApiInspiration> {
  const intent = { ...options };
  const payload = JSON.parse(JSON.stringify(input)) as CreateInspirationRequest;
  const path = apiPath(`/inspirations${intent.profile ? `?profile=${encodeURIComponent(intent.profile)}` : ''}`);
  const body = await measureJourney('inspiration_saved', () => reconcileInspirationSave(() => postJson<{ knowsTalks?: true; inspiration: ApiInspiration; processing?: ApiInspirationProcessingReceipt; saveRequest?: ApiInspirationSaveReceipt }>(
    path,
    payload,
    "Failed to save this capture",
    intent.signal,
    intent.requestId,
  ), intent, 'inspiration'));
  wordsLanded();
  /* Kept by a server from before, which knew nothing of the talk: it is put there once a newer one answers. */
  if (payload.fromMoment && !body.knowsTalks && intent.requestId && intent.profile) talkOwed(intent.profile, intent.requestId, payload);
  return { ...body.inspiration, ...(body.knowsTalks ? { knowsTalks: true as const } : {}), ...(body.processing ? { processing: body.processing } : {}), ...(body.saveRequest ? { saveRequest: body.saveRequest } : {}) };
}

/**
 * GET /inspirations — one page WITH its cursor. The old single-page loader
 * threw the cursor away, which silently capped the field at the server's
 * 200-per-page ceiling — a person with three hundred memories saw two hundred
 * and was told nothing. Callers
 * that must see everything use this and follow the cursor.
 */
export async function fetchInspirationPage(
  options: FetchInspirationsOptions = {},
  signal?: AbortSignal,
): Promise<ApiInspirationPage> {
  const params = new URLSearchParams();
  if (options.profile) params.set("profile", options.profile);
  if (options.q) params.set("q", options.q);
  if (options.q && options.when) { params.set("when", options.when); if (options.beside) params.set("beside", options.beside); }
  if (options.category) params.set("category", options.category);
  if (options.includeCategories) params.set("includeCategories", "true");
  if (typeof options.limit === "number") params.set("limit", String(options.limit));
  if (options.cursor) params.set("cursor", options.cursor);
  const query = params.toString();
  const body = await getJson<ApiInspirationPage>(
    apiPath(`/inspirations${query ? `?${query}` : ""}`),
    "Failed to load your captures",
    signal,
  );
  if (!Array.isArray(body.inspirations)) throw new ApiError({ status: 200, code: 'invalid_response', message: 'Could not read your inspirations' });
  return {
    inspirations: body.inspirations,
    categories: Array.isArray(body.categories) ? body.categories : undefined,
    nextCursor: body.nextCursor,
    total: typeof body.total === "number" ? body.total : undefined,
    meaning: Array.isArray(body.meaning) ? body.meaning.filter((id): id is string => typeof id === "string") : undefined,
  };
}

/** GET /inspirations/:id — one capture with its attachments and reflections. */
export async function fetchInspiration(id: string, options: ProfileScoped = {}, signal?: AbortSignal): Promise<ApiInspiration> {
  const body = await getJson<{ inspiration: ApiInspiration }>(
    apiPath(`/inspirations/${encodeURIComponent(id)}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`),
    "Failed to load this capture",
    signal,
  );
  if (!body.inspiration) {
    throw new ApiError({ status: 200, message: "Malformed capture response" });
  }
  return body.inspiration;
}

/**
 * PATCH /inspirations/:id
 *
 * Editing a capture re-derives the signals it supports, which is why this is
 * a plain edit and not a new row: the evidence link is what carries forward.
 */
export async function updateInspiration(
  id: string,
  input: UpdateInspirationRequest,
  /* THE SAME PROFILE THE READ USED. An agent's archive reads with
     `?profile=<agent>`; a write without it resolves to the signed-in human
     and answers 404 for the agent's own note (review, 2026-10-17). */
  options: ProfileScoped = {},
): Promise<ApiInspiration> {
  const body = await patchJson<{ inspiration: ApiInspiration; processing?: ApiInspirationProcessingReceipt }>(
    apiPath(`/inspirations/${encodeURIComponent(id)}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`),
    input,
    "Failed to update this capture",
  );
  wordsChanged();
  return { ...body.inspiration, ...(body.processing ? { processing: body.processing } : {}) };
}

/**
 * DELETE /inspirations/:id
 *
 * Removes the capture, its attachments, its reflections, and its evidence
 * links. A signal that loses all of its evidence is retired unless a human
 * edit locked it, in which case its text stays and it is marked unsupported.
 */
export async function deleteInspiration(id: string, options: ProfileScoped & { sourceRevision?: string; signal?: AbortSignal; keepalive?: boolean } = {}): Promise<void> {
  await requestVoid(
    apiPath(`/inspirations/${encodeURIComponent(id)}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`),
    "DELETE",
    options.sourceRevision ? { sourceRevision: options.sourceRevision } : undefined,
    "Failed to delete this capture",
    options.signal,
    options.keepalive,
  );
  wordsChanged();
}

/** One inspiration on the deleted shelf — held thirty days, then gone. */
export interface ApiDeletedInspiration {
  id: string;
  text: string;
  kind: string | null;
  /** Legacy copies can have lost attachments; a nonzero count means retained media. */
  hadPhoto: boolean;
  attachmentCount?: number;
  attachmentName?: string | null;
  keptAt: string;
  deletedAt: string;
  goneAt: string;
}

/** A page of what is in Trash, newest first. `next`: where the one after it goes on from, when there is one. */
export async function listDeletedInspirations(options: ProfileScoped & { after?: string } = {}, signal?: AbortSignal): Promise<ApiDeletedInspiration[] & { next?: string }> {
  const query = new URLSearchParams({ ...(options.profile ? { profile: options.profile } : {}), ...(options.after ? { cursor: options.after } : {}) }).toString();
  const body = await getJson<{ deleted: ApiDeletedInspiration[]; nextCursor?: string }>(apiPath(`/inspirations/deleted${query ? `?${query}` : ''}`), "Failed to load deleted inspirations", signal);
  return Object.assign(body.deleted, body.nextCursor ? { next: body.nextCursor } : {});
}

/** Back under the same id and its original date; the reading runs again. */
export async function restoreInspiration(id: string, options: ProfileScoped = {}): Promise<void> {
  await requestVoid(apiPath(`/inspirations/deleted/${encodeURIComponent(id)}/restore${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), "POST", undefined, "Failed to bring this back");
  wordsChanged();
}

/** WHAT THE MOMENT AFTER A SAVE COMES TO (founder, 2026-12-26: the earlier
    save itself, with one line why, or plainly that there is nothing like it
    yet). The save itself asked for it; this only looks.
    `pending`: still being written. `candidates` is the server's cheap check:
    absent while it is not known, empty when nothing is like this save, else
    the earlier saves it is looking through.
    `ready` / `none`: settled. `link` is the ONE earlier save, as that save,
    with the line why when one stood (`link_with_why`) or alone (`link_only`);
    `first_of_kind` has none, and is not said. No outcome: nothing is known. */
/* The outcome is also kept on the save by the server (what `markReactionSaid`
   and `markLinkOpened` report), so a first-of-its-kind save can be come back to. */
export type SaveMomentOutcome = "link_with_why" | "link_only" | "first_of_kind";
/** `keptPromise`: the earlier save had been the first of its
    kind, and this save is the one that comes back to it. Served once. */
export type SaveLink = { save: CloseSave; why: string | null; keptPromise?: true };
/** THE PAIR FIRST, THE SENTENCE WHEN IT IS READY (lead, 2026-12-27). While
    `pending`, `link` is the first candidate with `why: null`: the pair can be
    drawn before the line exists. `ready` may then name a DIFFERENT earlier
    save (the one the line is about), so compare `link.save.id`.
    `own.words` is the new save as the server shows it: the string
    `link.save.ownLit` and each candidate's `ownLit` index. */
export type SaveReaction = { phase: "pending"; /** No line came. It is saved, and waits only to hear whether WAKA leaves it alone. */ saved?: true; /** Not within the time anyone waits: it is said another time they are home (2026-12-29). */ later?: true; /** One of their first few: it is being looked at with the ones before (2026-12-29). Never which. */ comparing?: true; candidates?: CloseSave[]; link?: SaveLink | null; own?: OwnShown }
  | { phase: "none"; /** Words of not wanting to live, said plainly: the way to somebody who answers, and nothing else. `now`: something was just done. */ help?: "any" | "now"; /** Nothing they saved after it says so: its page shows the way too. */ last?: true; /** Nothing of theirs is said back over it, and it never says why; home may have to be asked about (`lib/still-days`). */ still?: true; outcome?: SaveMomentOutcome | null; link?: SaveLink | null; own?: OwnShown }
  | { phase: "ready"; /** What the line does, in its writer's own word (`line-answers`). */ does?: string; outcome?: SaveMomentOutcome | null; link?: SaveLink | null; /** WAKA's own thought about this save, when no earlier save carries a line (2026-12-28). */ thought?: string; /** What they might ask next after WAKA's own line, written with it. */ asks?: string[]; ask?: SaveReactionAsk | null; own?: OwnShown;
      /** The sentence they put right: `thought` or the link's `why` is then their own words. */ old?: string };
/** ONE QUESTION, OR NONE (founder, 2026-12-06): asked only when the readings
    of a save genuinely diverge, answered with one press. Null: nothing open. */
export type SaveReactionAsk = { question: string; options: string[] };
export async function fetchSaveReaction(id: string, options: ProfileScoped = {}, signal?: AbortSignal): Promise<SaveReaction> {
  return getJson<SaveReaction>(apiPath(`/inspirations/${encodeURIComponent(id)}/reaction${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), "Failed to read the reaction", signal)
    .then(answer => { if (answer.phase === "none" && answer.still && options.profile) mayBeStill(options.profile);
      else if (answer.phase !== "pending" && options.profile) newestRead(options.profile); return answer; });
}

/** The person's own earlier saves this one is close to: what its line cited,
    then the nearest by meaning, a few at most (founder, 2026-12-26). */
/** WHAT MAY BE LIT (the API's `lib/shared-words.ts`, lead 2026-12-27): a
    span of the string it is served for, as JavaScript string indices, half
    open, so `shown.slice(start, end) === text`. `text` rides along: when the
    string on screen is not the one served (clipped, edited since), that
    equality fails and NOTHING is lit; never search for it or light a near
    match. A span never splits an emoji or a combined character. */
export type LitSpan = { start: number; end: number; text: string };
/** What a span rests on: the person's own quoted words stored for the save
    ('quote'), the words the stored why-line names in both saves ('line'), or
    content words both saves hold, found by code ('overlap'). */
export type LitSource = "quote" | "line" | "overlap";
/** The save the others are shown beside, in the words `ownLit` indexes. */
export type OwnShown = { words: string };
/** An earlier save as the save it is, with all its card needs: no second
    request. `kind`: 'note' when the person typed words; else its picture
    (`photoId`), its link (`link.title`, `link.host`), its recording. `words`
    is what is shown for it (their words; else the words read off the
    picture or its description; the link's title; the transcript), and
    `wordsAre` whose: the person's ('own'), words really in what they saved
    ('read'), or a machine's description of a wordless picture ('scene').
    `lit` are spans of `words`; `ownLit` spans of the response's `own.words`
    (the save this one is shown beside). Both present or both absent: a pair
    with no real basis in the words shown has nothing lit. All optional so an
    older server reads as "nothing lit, a plain card". */
export type CloseSave = { id: string; words: string; photoId: string | null; savedAt: string;
  kind?: "note" | "image" | "link" | "audio" | "file"; wordsAre?: "own" | "read" | "scene"; link?: { title: string | null; host: string | null };
  lit?: LitSpan[]; ownLit?: LitSpan[]; litFrom?: LitSource };
/** GET /inspirations/:id/close as it is served: the saves, and the opened
    save in the words their `ownLit` spans index (absent with no saves). */
export type CloseSavesBeside = { saves: CloseSave[]; own?: OwnShown };
export async function fetchCloseSaves(id: string, options: ProfileScoped = {}, signal?: AbortSignal): Promise<CloseSave[]> {
  return (await getJson<{ saves: CloseSave[] }>(apiPath(`/inspirations/${encodeURIComponent(id)}/close${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), "Failed to read what this is close to", signal)).saves ?? [];
}
/** GET /inspirations/:id/beside: the others WAKA has already written about
    together with this one, one after another. `id` is whose line it is;
    `save.ownLit` indexes `own.words`. A server from before it answers 404. */
export type Beside = { id: string; save: CloseSave; why: string; asks: string[] | null };
export type BesideOwn = { own: OwnShown | null; beside: Beside[] };
export async function fetchBeside(id: string, options: ProfileScoped = {}, signal?: AbortSignal): Promise<BesideOwn> {
  const found = await getJson<BesideOwn>(apiPath(`/inspirations/${encodeURIComponent(id)}/beside${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), "Failed to read what stands beside this", signal);
  return { own: found.own ?? null, beside: found.beside ?? [] };
}
/** A line that landed after the person moved on: the newest not yet said
    (founder, 2026-11-28). `text` is the save's own words, maybe empty. */
export type UnsaidReaction = { inspirationId: string; text: string; link?: SaveLink | null; thought?: string; /** What the line does, in its writer's own word. */ does?: string; asks?: string[]; ask?: SaveReactionAsk | null; own?: OwnShown;
  /** One written before today that nobody saw: what a later day may open on. */ before?: true };
/** `today`: the start of their own day. */
export async function fetchUnsaidReaction(options: ProfileScoped & { today?: string } = {}, signal?: AbortSignal): Promise<UnsaidReaction | null> {
  const read = async (today?: string) => (await getJson<{ reaction: UnsaidReaction | null }>(apiPath(`/inspirations/reactions/unsaid?${new URLSearchParams({ ...(options.profile ? { profile: options.profile } : {}), ...(today ? { today } : {}) })}`), "Failed to read the reaction", signal)).reaction;
  /* A server from before `today` refuses what it does not know: asked once more without it. */
  try { return await read(options.today); }
  catch (error) { if (options.today && error instanceof ApiError && error.status === 400) return read(); throw error; }
}
/** A PAIR TO FIND (founder, 2026-12-28): one of the person's own saves, the
    earlier one its stored line joins it to (what they share lit, and the
    line), and one other earlier save that is not joined to it. Null: none
    today. `day` is their own date; `played` leaves those saves' pairs out. */
export type PairToFind = { own: CloseSave; pair: { save: CloseSave; why: string }; other: CloseSave; asks: string[] | null };
export async function fetchPairToFind(day: string, played: readonly string[], options: ProfileScoped = {}, signal?: AbortSignal): Promise<PairToFind | null> {
  const query = new URLSearchParams({ day, ...(played.length ? { exclude: played.join(',') } : {}), ...(options.profile ? { profile: options.profile } : {}) });
  return (await getJson<{ pair: PairToFind | null }>(apiPath(`/inspirations/pair-to-find?${query}`), "Failed to read a pair", signal)).pair;
}
/** One press answers the reaction's question: the pick is kept as the save's
    reflection and the reading runs again. A second answer is refused (409). */
export async function answerSaveReaction(id: string, pick: number, options: ProfileScoped = {}): Promise<void> {
  await postJson(apiPath(`/inspirations/${encodeURIComponent(id)}/reaction/answer${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), { pick }, "Failed to keep the answer");
}
/** "Not quite" about what WAKA said of a save: `line` is the sentence they were
    shown, `closer` their own words, which stand in its place from then on. */
export async function correctSaveReaction(id: string, line: string, closer: string, options: ProfileScoped = {}): Promise<void> {
  await postJson(apiPath(`/inspirations/${encodeURIComponent(id)}/reaction/closer${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), { line, closer }, "Failed to keep what is closer");
}
/** The creature has said this line, and so never says it again. `shown`: the
    stored words that were on the screen, null when it was none of them; a line
    written since is then not marked as said. */
export async function markReactionSaid(id: string, shown: string | null, options: ProfileScoped = {}): Promise<void> {
  await postJson(apiPath(`/inspirations/${encodeURIComponent(id)}/reaction/said${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), { shown }, "Failed to mark the reaction said");
}
/** The person pressed the earlier save the moment showed: counted, so
    whether that moment is worth following is measured (founder, 2026-12-26). */
export async function markLinkOpened(id: string, options: ProfileScoped = {}): Promise<void> {
  await postJson(apiPath(`/inspirations/${encodeURIComponent(id)}/reaction/opened${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), {}, "Failed to count the open");
}

/* The after-save question (askSaveQuestion, 2026-11-26) went when the
   reaction above took its place (2026-11-28): a survey, not a reaction.
   The API's reflection-question route stays for the follow-ups after an
   answer. */

/** Off the shelf for good, before the thirty days are up. */
export async function forgetDeletedInspiration(id: string, options: ProfileScoped = {}): Promise<void> {
  await requestVoid(apiPath(`/inspirations/deleted/${encodeURIComponent(id)}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ''}`), "DELETE", undefined, "Failed to delete this for good");
}

// ---------------------------------------------------------------------------
// Reflections — the Q&A on one capture
// ---------------------------------------------------------------------------

/**
 * POST /api/inspirations/:id/reflections — add a human reflection line to an
 * already-saved inspiration (used by shared list saves' "Add a line").
 * Carries `Idempotency-Key` via `options.requestId` so retries never duplicate.
 */
export async function addInspirationReflection(
  inspirationId: string,
  input: CreateReflectionRequest,
  options: InspirationSaveOptions = {},
): Promise<ApiReflection> {
  const intent = { ...options };
  const path = apiPath(`/inspirations/${encodeURIComponent(inspirationId)}/reflections${intent.profile ? `?profile=${encodeURIComponent(intent.profile)}` : ''}`);
  const body = await reconcileInspirationSave(
    () => postJson<{ reflection: ApiReflection; processing?: ApiInspirationProcessingReceipt; saveRequest?: ApiInspirationSaveReceipt }>(
      path,
      input,
      "Failed to save this reflection",
      intent.signal,
      intent.requestId,
    ),
    intent,
    'reflection',
    inspirationId,
  );
  wordsChanged();
  return { ...body.reflection, ...(body.processing ? { processing: body.processing } : {}), ...(body.saveRequest ? { saveRequest: body.saveRequest } : {}) };
}

/* THE FOUR VERBS THAT WROTE ONE ARE GONE (2026-10-10): `createReflection`,
   `requestReflectionQuestion`, `fetchReflectionQuestionStatus` and
   `deleteReflection`, with `ApiReflectionQuestionStatus`. Their only caller
   was `components/ReflectionFlow.tsx` — a generated follow-up question, a
   textarea, a device draft and a delete-with-confirmation — which the founder
   folded into the claim queue's one correction field: *"Typing happens in one
   place only: when you correct."*

   A REFLECTION IS STILL A THING, and is still written. `CreateInspirationRequest`
   carries `reflections`, so a photo moment's "why" rides the capture that
   prompted it in a single POST, which is how an answer given at capture time
   should have travelled all along — no second journalled act, no metered
   question, no draft to lose. And `ApiInspiration.reflections` still comes
   back on every read, which is what the save's panel renders.

   The server keeps all four routes. Nothing here claims they are gone; this
   client simply no longer has a screen that needs them. */
