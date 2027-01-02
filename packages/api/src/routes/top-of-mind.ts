/**
 * `/api/top-of-mind` — layer 3: the profile's single synthesized artifact.
 *
 * One artifact per profile, one live version at a time, a linear chain behind
 * it. Regeneration never mutates: it writes a new version and points the old
 * one forward, which is why the read here is always "the live row" and the
 * history is a separate endpoint rather than a diff someone has to reconstruct.
 *
 * Reads may cross profiles under the permission matrix — an agent-bound
 * session reading its human's top of mind is the conditioning case. Edits may
 * not, beyond what the matrix already allows, and every edit **locks** the
 * entry: from that point the generator may keep the entry's citations current
 * but never rewrites its words.
 *
 * Refresh is asynchronous on purpose. A synthesis is a model call over the
 * whole artifact; making a reader wait for one would put a multi-second
 * provider round-trip in the middle of a page load, and the debounce in the
 * queue means a burst of captures still costs one synthesis.
 */

import { openingSubjectHash, readStandingOpenings, standingChatFor, type ServedOpening } from "../lib/chat-openings.js";
import { recordConsultation } from "../lib/consultations.js";
import { and, asc, desc, eq, inArray, sql, getTableColumns, type SQL } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import { asksOrOffers } from "../../../web/src/lib/line-asks.js";
import { statedFor } from "../../../web/src/lib/stated-for.js";
import {
  topOfMindEntries,
  topOfMinds,
  type TopOfMindEntryType,
  type TopOfMindRevisionReason,
  type TopOfMindStatus,
} from "../db/index.js";
import { TOP_OF_MIND_REFRESH_QUOTA, reserveAccountAction, type AccountActionVerdict } from "../lib/account-action-limit.js";
import { getDb } from "../lib/db.js";
import { requireAuth, type AuthEnv } from "../lib/middleware.js";
import { readLiveLead } from "../lib/live-lead.js";
import { enqueueTopOfMindRefresh, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import { loadTopOfMindRefreshStatus } from "../lib/top-of-mind-refresh-status.js";
import { projectPersonalEntries } from "../lib/personal-output.js";
import { readGenerationRevision } from "../lib/generation-revision.js";
import { acquireTopOfMindArtifactLock } from "../lib/top-of-mind-family-lock.js";
import { validationDetails } from "../lib/validation.js";
import { together } from "../lib/together.js";
import { leavesForeignWord, pointsAtNothing } from "../lib/line-bar.js";
import { confirmedPrinciples, earlierStatements, putRight, standingSignals } from "../lib/earlier-statement.js";
import { hiddenLineIds } from "../lib/hidden-lines.js";
import { notBehind as saidTheOldWay } from "../lib/old-form.js";
import { butTheFirst, notBehindIds } from "../lib/unshown-lines.js";
import { pastThoughts } from "../lib/past-thoughts.js";
import { feltElsewhere, type FeltElsewhere } from "../lib/felt-near.js";
import { asFelt, keptByReaction, readLineReactions } from "../lib/felt-thoughts.js";
import { feltGuesses } from "../lib/hunches.js";
import type { LineReaction } from "../../../web/src/lib/line-reactions.js";
import { refusedSignals } from "../lib/refused-signals.js";
import { askForNewFromOld, newFromOldAvailable } from "../lib/new-from-old.js";
import { loadPersonAnswers, theirWordsFor } from "../lib/person-answers.js";
import { isRefused, saidNo } from "../lib/said-no.js";
import { askForHiddenLineRewrite } from "../lib/hidden-line-rewrite.js";
import { safeErrorDiagnostic } from "../lib/error-diagnostics.js";
import { lineLandingAvailable, markHomeLine } from "../lib/line-landing.js";
import { askedBeforeAvailable, correctAsked, markAskedSaid, markQuestionShown, readAsked } from "../lib/asked-before.js";
import { loadGroundSaves, sharedLines, type GroundSave } from "../lib/ground-saves.js";
import { loadProfileTarget, resolveProfileScope } from "./signals.js";
import { createLineReactionRoutes } from "./line-reactions.js";

type WakaDb = ReturnType<typeof getDb>;
type WakaTx = Parameters<Parameters<WakaDb["transaction"]>[0]>[0];

const MAX_ENTRY_BODY_LENGTH = 1_000;
const DEFAULT_VERSION_LIMIT = 20;
const MAX_VERSION_LIMIT = 100;

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

const booleanFlagSchema = z.enum(["true", "false"]).transform((value) => value === "true");

const readArtifactQuerySchema = z
  .object({
    profile: z.string().uuid("profile must be a uuid").optional(),
    includeDismissed: booleanFlagSchema.optional(),
    /** What stands first on the asker's device (`lib/earlier-statement.ts`); read, never kept. */
    stands: z.string().uuid().optional(),
  })
  .strict();

const versionsQuerySchema = z
  .object({
    profile: z.string().uuid("profile must be a uuid").optional(),
    limit: z
      .string()
      .regex(/^\d+$/, "limit must be an integer")
      .transform((value) => Number.parseInt(value, 10))
      .pipe(z.number().int().min(1).max(MAX_VERSION_LIMIT))
      .optional(),
  })
  .strict();

const pastQuerySchema = z
  .object({ profile: z.string().uuid("profile must be a uuid").optional(), before: z.string().uuid().optional() })
  .strict();

const scopeQuerySchema = z
  .object({ profile: z.string().uuid("profile must be a uuid").optional() })
  .strict();

const entryParamsSchema = z.object({
  entryId: z.string().uuid("entryId must be a uuid"),
});

const updateEntryBodySchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, "body cannot be empty")
      .max(MAX_ENTRY_BODY_LENGTH, `body must be <= ${MAX_ENTRY_BODY_LENGTH} characters`),
  })
  .strict();

const askedCloserSchema = z.object({ line: z.string().trim().min(1).max(MAX_ENTRY_BODY_LENGTH), closer: z.string().trim().min(1).max(MAX_ENTRY_BODY_LENGTH) }).strict();
const metBodySchema = z.object({ act: z.enum(["seen", "opened"]) }).strict();
const allReadBodySchema = z.object({ readingId: z.string().uuid(), tomorrow: z.string().datetime() }).strict();

// ---------------------------------------------------------------------------
// Response shapes
// ---------------------------------------------------------------------------

export interface TopOfMindEntryView {
  id: string;
  type: TopOfMindEntryType;
  body: string;
  /** What the person last said is closer, about this line. It is the truth
      about them and the line above is not: say these words, not that one. */
  closer?: string;
  belief: string | null;
  prompt: string | null;
  /** What the person might ask next under this line, written ahead (`chat_openings`). */
  opening?: ServedOpening | null;
  /** The chat that already stands on this line: a press continues it. */
  chatId?: string | null;
  /** The owner edited this entry; regeneration will not rewrite it. */
  locked: boolean;
  pinned: boolean;
  dismissed: boolean;
  sortOrder: number;
  /** What the entry rests on. Every id here is a signal the profile holds.
      `answered` is the RATIFIED standing of that ground: true when the owner
      has spoken to it — a verdict (any feedback on the signal) or a star
      (their own locked words) — false while only the machine believes it.
      Computed from the feedback and lock records at serve time, never
      stored: the light must move the moment the person answers
      (goals/the-legible-loop.md Phase 4). */
  citedSignals: Array<{ id: string; statement: string; statementRevision?: string; answered: boolean; locked: boolean; contested: boolean }>;
  /** The two or three of the person's own saves this entry rests on: the
      pair it was written from when one is stored and still stands, else
      chosen at serve time from the cited signals' standing evidence
      (`lib/ground-saves.ts`, founder 2026-12-26). Empty when fewer than two
      stand: the sentence is then shown alone. */
  groundSaves: GroundSave[];
  /** For a line that asks: the pattern it rests on, said as a statement, with that
      pattern's own saves. Home says it first when no line of the reading states
      (`web/src/lib/stated-for.ts`, founder 2026-12-29). When every line asks and none
      has one, the first of them carries a line of an earlier reading, or a principle
      they said yes to (`earlier-statement.ts`). Null when nothing can be said. */
  states?: { signalId?: string; entryId?: string; principleId?: string; text: string;
    /** `text` is what they said is closer, and this is the pattern or the earlier line they said it of. */
    old?: string; /** The chat that stands on it. */ chatId?: string; /** As on the line itself. */ inCommon?: string | null; does?: string; groundSaves: GroundSave[]; reaction?: LineReaction } | null;
  /** It states, said the old way: home does not show it behind the first (`old-form.ts`, 2026-12-30). */
  notBehind?: true;
  /** What they felt at it (`lib/line-reactions.ts`); on what home reads only. */
  reaction?: LineReaction;
  /** What the saves under it share, in one line (`sharedLines`); on their own reads only, null when it cannot be said. */
  inCommon?: string | null;
  /** What the sentence does, in its writer's word; on their own reads only. */
  does?: string;
  /** On the first line of what home reads: what else of theirs can be said first, once what the
      reading states was read on an earlier day (`earlier-statement.ts`): what they put right, then newest first. */
  also?: Array<{ signalId?: string; entryId?: string; principleId?: string; guessId?: string; text: string; notBehind?: true; old?: string; /** The chat that stands on it. */ chatId?: string; inCommon?: string | null; does?: string; groundSaves: GroundSave[]; /** What a guess rests on. */ saveIds?: string[]; reaction?: LineReaction }>;
  createdAt: string;
  supportChanged?: boolean;
}

export interface TopOfMindView {
  contentUpdatedAt?: string;
  id: string;
  version: number;
  reason: TopOfMindRevisionReason;
  createdAt: string;
  entries: TopOfMindEntryView[];
  supportChanged?: boolean;
  /** Orders private read snapshots; not the artifact's version or completion. */
  generationRevision?: string;
  profileId?: string;
  /** On their own home only: what they felt at everything WAKA says there that is no line of a reading (`lib/felt-near.ts`). */
  felt?: FeltElsewhere;
}

export interface TopOfMindVersionView {
  id: string;
  version: number;
  status: TopOfMindStatus;
  reason: TopOfMindRevisionReason;
  entryCount: number;
  replacedById: string | null;
  replacedAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

function toIso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

async function loadEntries(
  db: WakaDb | WakaTx,
  profileId: string,
  topOfMindId: string,
  includeDismissed: boolean,
  includeWithheld = false,
  /** The artifact's own rows, when the caller read them in its first trip. */
  rows?: Array<typeof topOfMindEntries.$inferSelect>,
  /** Whether this is what home reads: only then is anything looked for beyond the reading. */
  forHome = false,
  /** What stands first on the device that asks. */
  stands?: string,
  /** Read by somebody else they let in (an agent of theirs, a key): how they felt is not told. */
  forOthers = false,
  /** Home checks the reading on its screen every half minute: how they felt goes with it, or their face goes from the page. */
  felts = forHome && !forOthers,
): Promise<{ entries: TopOfMindEntryView[]; supportChanged: boolean; hasHiddenLines: boolean; felt?: FeltElsewhere }> {
  const entryRows = rows ?? await entriesOf(db, topOfMindId);

  const selected = includeDismissed
    ? entryRows
    : entryRows.filter((row) => row.dismissedAt === null);
  /* Asked of every line here at once, whether or not it ends up said: which
     still stand, which are hidden, and what a press on each opens. Fetch
     `saidNo` once and reuse it across `hiddenLineIds` and `earlierStatements`
     rather than repeating the 9-branch UNION ALL four times per Home load. */
  const subjects = selected.map((row) => ({ kind: "top_of_mind_entry" as const, id: row.id, text: row.body }));
  const no = includeWithheld ? [] : await saidNo(db, profileId);
  const [projected, hidden, old, openings, chats, theirs, felt] = await together(
    () => projectPersonalEntries(db, profileId, selected, includeWithheld, true),
    () => includeWithheld ? new Set<string>() : hiddenLineIds(db, profileId, selected, new Date(), { refused: no }),
    () => includeWithheld ? new Set<string>() : notBehindIds(db, profileId, selected),
    () => readStandingOpenings(db, profileId, subjects.map((row) => openingSubjectHash(row.kind, row.id, row.text))),
    () => standingChatFor(db, profileId, subjects),
    () => theirWordsFor(db, profileId, selected),
    () => felts ? readLineReactions(db, profileId) : new Map() as Awaited<ReturnType<typeof readLineReactions>>);
  const reactionTo = (body: string) => { const one = felt.get(body); return one ? { reaction: asFelt(one) } : {}; };
  /* A line WAKA wrote under the old rule, or with an English word left in
     its Korean, is not said (`hidden-lines.ts`, founder 2026-12-28); the next
     reading replaces it. Nothing is deleted, and a line the person kept,
     rewrote or said yes to is theirs. */
  const saidNow = projected.entries.filter((row) => !hidden.has(row.id));
  /* Home is told which it does not show behind the first; whoever else they let in is not told the line. */
  const unshown = forOthers ? butTheFirst(saidNow, old) : new Set<string>();
  const visible = saidNow.filter((row) => !unshown.has(row.id));
  if (visible.length === 0) return { entries: [], supportChanged: projected.supportChanged, hasHiddenLines: hidden.size > 0 };

  const citationRows=projected.citations;

  const citationsByEntry = new Map<
    string,
    Array<{ id: string; statement: string; answered: boolean; locked: boolean; contested: boolean }>
  >();
  for (const row of citationRows) {
    // The inner join already excludes citations whose signal was deleted;
    // this narrows the type to match.
    if (row.signalId === null||row.statement===null||row.statementRevision===null) continue;
    if (!projected.citationsByEntry.get(row.entryId)?.includes(row.signalId)) continue;
    const cited = {
      id: row.signalId,
      statement: row.statement,
      statementRevision: row.statementRevision.toString(),
      answered: row.lockedAt !== null || row.answered===true,
      /* `answered` CONFLATES TWO DIFFERENT THINGS, deliberately — a verdict and
         a rewrite both mean the person has dealt with this sentence, and the
         poster only asks about the ones they have not. But the WORLD needs to
         tell them apart: rewriting a signal locks its words against
         regeneration, and only a locked one has anything to hand back. Sent
         separately so the client can offer the way out of a door it was
         letting people walk through in one direction. The value is already in
         hand a line above; nothing extra is read for it. */
      locked: row.lockedAt !== null,
      contested: row.contested===true,
    };
    const bucket = citationsByEntry.get(row.entryId);
    if (bucket) bucket.push(cited);
    else citationsByEntry.set(row.entryId, [cited]);
  }

  const asking = visible.filter((row) => asksOrOffers(row.body));
  const refused = await refusedSignals(db, profileId, asking.flatMap((row) => (citationsByEntry.get(row.id) ?? []).map((cited) => cited.id)));
  const states = new Map(asking.flatMap((row) => {
    const said = statedFor({ body: row.body, belief: row.belief, citedSignals: citationsByEntry.get(row.id) ?? [] },
      /* Nor the words of a line they took away, or of one that is not said. */
      entryRows.map((each) => each.body),
      (cited) => !refused.has(cited.id) && !isRefused(cited.statement, no) && !leavesForeignWord(cited.statement) && !pointsAtNothing(cited.statement));
    return said ? [[row.id, said] as const] : [];
  }));
  /* What else can be said first: what they put right here, in their words, before anything they have said
     nothing of; then, on a day when what the reading states was read before, an earlier line or a principle
     (`earlier-statement.ts`). None of those says again what stands here, what they put right, or what they
     said no to. One they pinned gives its place to nothing. */
  const turns = forHome && !visible.some((row) => row.pinnedAt !== null && !asksOrOffers(row.body));
  const answers = turns ? await loadPersonAnswers(db, profileId, new Date()) : null;
  const right = answers && await putRight(db, profileId, entryRows.map((row) => row.body), answers);
  const standing = [...asking.map((row) => row.body), ...entryRows.map((row) => row.body), ...theirs.values(), ...(right ? [right.after] : [])];
  const said = answers ? [...no.map((row) => row.words), ...answers.corrected.map((row) => row.after)] : [];
  const heldHere = !stands || visible.some((row) => row.id === stands) || [...states.values()].some((row) => row.id === stands) || right?.id === stands;
  const [earliers, principlesHeld, held, guesses] = turns ? await together(
    () => earlierStatements(db, profileId, standing, said, new Date(), [...(heldHere ? [] : [stands!]), ...keptByReaction(felt, "line")], false, no), () => confirmedPrinciples(db, profileId, standing, said, stands, keptByReaction(felt, "principle")),
    () => standingSignals(db, profileId, [...new Set([...(heldHere ? [] : [stands!]), ...keptByReaction(felt, "pattern")])], standing[0]!),
    () => feltGuesses(db, profileId, felt, no)) : [[], [], [], []];
  const refusedHeld = await refusedSignals(db, profileId, held.map((row) => row.id));
  const signalsStand = held.filter((row) => !standing.includes(row.statement) && ![...states.values()].some((one) => one.id === row.id) && !refusedHeld.has(row.id)
    && !isRefused(row.statement, no) && !leavesForeignWord(row.statement) && !pointsAtNothing(row.statement));
  const rightWords = right && { ...(right.kind === "signal" ? { signalId: right.id } : { entryId: right.id }), text: right.after, old: right.before };
  /* Every line asks: their words take the first one's place, over the pattern it rests on. */
  const rightFirst = Boolean(right) && visible.every((row) => asksOrOffers(theirs.get(row.body) ?? row.body));
  if (rightFirst) states.delete(visible[0]!.id);
  /* Nothing in the reading states, nor under it: the first of them stands in for its first line. */
  const alone = !rightFirst && asking.length === visible.length && !states.size;
  const earlier = alone ? earliers.find((row) => !asksOrOffers(row.body)) : undefined, principle = alone && !earlier ? principlesHeld[0] : undefined;
  const instead = new Map(visible.flatMap((row, index): Array<[string, { signalId?: string; entryId?: string; principleId?: string; text: string; notBehind?: true; old?: string; reaction?: LineReaction }]> => {
    if (rightFirst && !index) return [[row.id, rightWords!]];
    const said = states.get(row.id);
    /* A pattern they have said nothing of is held to the same. */
    if (said) return [[row.id, { signalId: said.id, text: said.statement, ...(saidTheOldWay(said.statement) && !felt.has(said.statement) && !(citationsByEntry.get(row.id) ?? []).some((cited) => cited.id === said.id && cited.answered) ? { notBehind: true as const } : {}), ...reactionTo(said.statement) }]];
    if (index || !(earlier || principle)) return [];
    return [[row.id, earlier ? { entryId: earlier.id, text: earlier.body, ...(felts && earlier.does ? { does: earlier.does } : {}), ...reactionTo(earlier.body) } : { principleId: principle!.id, text: principle!.statement, ...reactionTo(principle!.statement) }]];
  }));
  const groundSaves = await loadGroundSaves(db, profileId, [...[...states].map(([id, said]) => ({ id: `states:${id}`, signalIds: [said.id], min: 1 })),
    ...(right ? [{ id: "right", signalIds: [...right.signalIds], storedSaveIds: right.kind === "line" ? [...right.saveIds] : null, min: 1 }] : []),
    ...(earlier ? [{ id: `states:${visible[0]!.id}`, signalIds: earlier.signalIds, storedSaveIds: earlier.groundSaveIds, min: 1 }] : []),
    ...signalsStand.map((row) => ({ id: `also:${row.id}`, signalIds: [row.id], min: 1 })),
    ...earliers.map((row) => ({ id: `also:${row.id}`, signalIds: row.signalIds, storedSaveIds: row.groundSaveIds, min: 1 })), ...visible.map((row) => ({
    id: row.id, signalIds: row.lockedAt ? citationRows.flatMap((cited) => cited.entryId === row.id && cited.came && cited.signalId ? [cited.signalId] : []) : (citationsByEntry.get(row.id) ?? []).map((cited) => cited.id),
    storedSaveIds: Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === "string") : null }))]);

  /* WHAT A PRESS ON THE LINE OPENS, CARRIED WITH THE LINE (founder,
     2026-12-28: "체팅 경험 너무 느리고", "이거 누르면 대화 이어가는줄
     알았는데 아니라 좀 놀랐도"): their next questions, written ahead, and the
     chat that already stands on it, so home decides at the press with
     nothing to ask. Two reads for the whole reading. */
  const common = felts ? await sharedLines(db, profileId, [...visible.filter((row) => !theirs.has(row.body)), ...earliers.map((row) => ({ ...row, id: `also:${row.id}` }))], (id) => groundSaves.get(id) ?? []) : new Map<string, string>();
  const inCommon = (id: string | undefined) => felts ? { inCommon: (id && common.get(id)) || null } : {};
  const openingFor = (row: { id: string; body: string }) => { const found = openings.find((opening) => opening.subjectHash === openingSubjectHash("top_of_mind_entry", row.id, row.body)); return found?.asks.length ? { id: found.id, asks: found.asks } : null; };

  /* And the chat on what stands in their place, or it would be brought as new every day. Never on
     words they put there themselves: no chat begins from what they crossed out. */
  const placed: Array<{ signalId?: string; entryId?: string; guessId?: string; text: string }> = [...[...instead.values()].filter((row) => !("old" in row)), ...signalsStand.map((row) => ({ signalId: row.id, text: row.statement })),
    ...earliers.map((row) => ({ entryId: row.id, text: row.body })), ...guesses.map((row) => ({ guessId: row.id, text: row.body }))];
  const placedChats = forHome ? await standingChatFor(db, profileId, placed.filter((row) => row.signalId || row.entryId || row.guessId)
    .map((row) => ({ kind: row.entryId ? "top_of_mind_entry" as const : "hunch" as const, id: (row.signalId ?? row.entryId ?? row.guessId)!, text: row.text }))) : new Map<string, string>();
  const chatAt = (id: string | undefined) => { const chat = id && placedChats.get(id); return chat ? { chatId: chat } : {}; };

  const also = [...(rightWords && !rightFirst ? [{ ...rightWords, ...inCommon(undefined), groundSaves: groundSaves.get("right") ?? [] }] : []),
    ...signalsStand.map((row) => ({ signalId: row.id, text: row.statement, ...reactionTo(row.statement), ...chatAt(row.id), ...inCommon(undefined), groundSaves: groundSaves.get(`also:${row.id}`) ?? [] })),
    ...earliers.map((row) => ({ entryId: row.id, text: row.body, ...(row.notBehind ? { notBehind: true as const } : {}), ...(felts && row.does ? { does: row.does } : {}), ...reactionTo(row.body), ...chatAt(row.id), ...inCommon(`also:${row.id}`), groundSaves: groundSaves.get(`also:${row.id}`) ?? [] })),
    /* A guess from before there was a reading, that they asked to keep near or to hear again. */
    ...guesses.filter((row) => !standing.includes(row.body)).map((row) => ({ guessId: row.id, text: row.body, ...(felts && row.does ? { does: row.does } : {}), ...reactionTo(row.body), ...chatAt(row.id), saveIds: row.inspirationIds, ...inCommon(undefined), groundSaves: [] })),
    ...principlesHeld.map((row) => ({ principleId: row.id, text: row.statement, ...reactionTo(row.statement), ...inCommon(undefined), groundSaves: [] }))];
  const elsewhere = felt.size ? await feltElsewhere(db as WakaDb, profileId, felt, no) : null;
  return { supportChanged: projected.supportChanged, hasHiddenLines: hidden.size > 0, ...(elsewhere ? { felt: elsewhere } : {}), entries: visible.map((row, index) => ({
    opening: openingFor(row),
    chatId: chats.get(row.id) ?? null,
    id: row.id,
    type: row.type,
    body: row.body,
    ...(theirs.has(row.body) && !row.lockedAt && !row.pinnedAt ? { closer: theirs.get(row.body)! } : {}),
    belief: row.belief,
    prompt: row.prompt,
    locked: row.lockedAt !== null,
    pinned: row.pinnedAt !== null,
    dismissed: row.dismissedAt !== null,
    sortOrder: row.sortOrder,
    citedSignals: citationsByEntry.get(row.id) ?? [],
    groundSaves: groundSaves.get(row.id) ?? [],
    ...(old.has(row.id) && !theirs.has(row.body) ? { notBehind: true as const } : {}),
    ...inCommon(row.id),
    ...(asksOrOffers(row.body) ? { states: instead.has(row.id) ? { ...instead.get(row.id)!, ...chatAt(instead.get(row.id)!.signalId ?? instead.get(row.id)!.entryId), ...inCommon(rightFirst && !index ? undefined : `also:${instead.get(row.id)!.entryId}`), groundSaves: groundSaves.get(rightFirst && !index ? "right" : `states:${row.id}`) ?? [] } : null } : {}),
    ...reactionTo(row.body),
    ...(felts && row.does ? { does: row.does } : {}),
    ...(index === 0 && also.length ? { also } : {}),
    createdAt: row.createdAt.toISOString(),
    supportChanged: row.supportChanged,
  })) };
}

const entriesOf = (db: WakaDb | WakaTx, topOfMindId: string | SQL) => db.select().from(topOfMindEntries)
  .where(eq(topOfMindEntries.topOfMindId, topOfMindId)).orderBy(asc(topOfMindEntries.sortOrder));

export async function getLiveTopOfMind(
  db: WakaDb,
  input: { profileId: string; includeDismissed?: boolean; stands?: string; forOthers?: boolean },
): Promise<TopOfMindView | null> {
  return readProfileArtifact(db, input);
}

export async function getTopOfMindVersion(db: WakaDb, input: { profileId: string; artifactId: string; /** Asked by the person themselves. */ own?: boolean }): Promise<TopOfMindView | null> {
  return readProfileArtifact(db, input);
}

/** Non-serialized side channel from `readProfileArtifact` to `GET /` so
 * `askForHiddenLineRewrite` skips re-running `hiddenLiveLines` (and `saidNo`)
 * when the read already established whether live lines are hidden. */
const liveHiddenLinesPresence = new WeakMap<TopOfMindView, boolean>();

async function readProfileArtifact(db: WakaDb, input: { profileId: string; artifactId?: string; includeDismissed?: boolean; stands?: string; forOthers?: boolean; own?: boolean }): Promise<TopOfMindView | null> {
  // The token and its projected data must come from one snapshot. Stamping
  // an old projection with a newer token would defeat client stale-read guards.
  return db.transaction(async (tx) => {
  const which = and(eq(topOfMinds.profileId, input.profileId), input.artifactId
    ? eq(topOfMinds.id, input.artifactId) : eq(topOfMinds.status, "live"));
  /* One trip opens the snapshot and reads the reading and its lines from it. */
  const [, revision, [artifact], entryRows] = await together(
    () => tx.setTransaction({ isolationLevel: "repeatable read", accessMode: "read only" }),
    () => readGenerationRevision(tx, { profileId: input.profileId }),
    () => tx
    .select({ ...getTableColumns(topOfMinds), contentUpdatedAt: sql<string>`greatest(
      coalesce((SELECT max(v.created_at) FROM top_of_minds v WHERE v.profile_id=top_of_minds.profile_id
        AND v.created_at<=top_of_minds.created_at AND v.reason::text<>'no_change'), top_of_minds.created_at),
      (SELECT max(greatest(e.locked_at, CASE WHEN e.updated_at>e.created_at THEN e.updated_at END))
        FROM top_of_mind_entries e JOIN top_of_minds v ON v.id=e.top_of_mind_id
        WHERE v.profile_id=top_of_minds.profile_id AND v.created_at<=top_of_minds.created_at))::text` })
    .from(topOfMinds)
    .where(which)
    .limit(1),
    () => entriesOf(tx, sql`(${tx.select({ id: topOfMinds.id }).from(topOfMinds).where(which).limit(1)})`));
  if (!revision || !artifact) return null;

  const { hasHiddenLines, ...loaded } = await loadEntries(tx, input.profileId, artifact.id, input.includeDismissed === true, false, entryRows, !input.artifactId, input.stands, input.forOthers === true, input.own);
  const view: TopOfMindView = {
    id: artifact.id,
    version: artifact.version,
    reason: artifact.reason,
    createdAt: artifact.createdAt.toISOString(),
    contentUpdatedAt: new Date(artifact.contentUpdatedAt ?? artifact.createdAt).toISOString(),
    profileId: input.profileId,
    generationRevision: revision.revision.toString(),
    ...loaded,
  };
  if (!input.artifactId) liveHiddenLinesPresence.set(view, hasHiddenLines);
  return view;
  });
}

export async function listTopOfMindVersions(
  db: WakaDb,
  input: { profileId: string; limit: number },
): Promise<TopOfMindVersionView[]> {
  const rows = await db
    .select()
    .from(topOfMinds)
    .where(eq(topOfMinds.profileId, input.profileId))
    .orderBy(desc(topOfMinds.version))
    .limit(input.limit);
  if (rows.length === 0) return [];

  const countRows = await db
    .select({
      topOfMindId: topOfMindEntries.topOfMindId,
      entryCount: sql<number>`count(*)::int`,
    })
    .from(topOfMindEntries)
    .where(
      inArray(
        topOfMindEntries.topOfMindId,
        rows.map((row) => row.id),
      ),
    )
    .groupBy(topOfMindEntries.topOfMindId);

  const countByArtifact = new Map<string, number>();
  for (const row of countRows) {
    countByArtifact.set(row.topOfMindId, row.entryCount);
  }

  return rows.map((row) => ({
    id: row.id,
    version: row.version,
    status: row.status,
    reason: row.reason,
    entryCount: countByArtifact.get(row.id) ?? 0,
    replacedById: row.replacedById,
    replacedAt: toIso(row.replacedAt),
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Entry state changes apply to the live version only. An older version is the
 * record of what the artifact said then; editing it would rewrite history and
 * leave the chain describing something that never happened.
 */
export async function updateLiveEntry(
  db: WakaDb,
  input: {
    profileId: string;
    entryId: string;
    patch: Partial<
      Pick<typeof topOfMindEntries.$inferInsert, "body" | "lockedAt" | "pinnedAt" | "dismissedAt">
    >;
  },
): Promise<TopOfMindEntryView | null> {
  // Under the artifact lock, and resolving the live entry *inside* the lock.
  // A synthesis holds the same lock while it reads entries and writes the next
  // version, so without this an edit could land on the row of a version being
  // superseded — the person's own words silently dropped from the new live
  // artifact. Taking the lock makes the edit wait for any in-flight synthesis,
  // then apply to whatever version is live once it does.
  const topOfMindId = await db.transaction(async (tx) => {
    await acquireTopOfMindArtifactLock(tx, { profileId: input.profileId });

    const [entry] = await tx
      .select({ id: topOfMindEntries.id, topOfMindId: topOfMindEntries.topOfMindId })
      .from(topOfMindEntries)
      .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
      .where(
        and(
          eq(topOfMindEntries.id, input.entryId),
          eq(topOfMinds.profileId, input.profileId),
          eq(topOfMinds.status, "live"),
        ),
      )
      .limit(1);

    const target = entry ?? (await resolveSupersededEntry(tx, input));
    if (!target) return null;

    /* DISMISSING THE LINE ON THE HOME SCREEN ASKS FOR THE NEXT ONE NOW
       (the whole journey's walk, 2026-12-26). Dismissing asked for nothing,
       so home said nothing until the next save or the daily refresh. The
       person moved it, so it may move: the same manual refresh "not quite"
       asks for, queued in this transaction, inside the reading's ordinary
       spend ceiling. Fading never deletes: the dismissed line is kept on
       its row and carried into every later version, and it is never said
       again in other words (`paraphrasesRefusedLine`). Only for the lead:
       dismissing a line under it leaves the home line where it is. */
    const wasLead = input.patch.dismissedAt instanceof Date && (await readLiveLead(tx, input.profileId))?.id === target.id;
    await tx
      .update(topOfMindEntries)
      .set({ ...input.patch, ...("body" in input.patch ? { does: null, common: null } : {}), updatedAt: new Date() })
      .where(eq(topOfMindEntries.id, target.id));
    if (wasLead) await enqueueTopOfMindRefresh(input.profileId, "manual", tx);
    return { topOfMindId: target.topOfMindId, entryId: target.id, wasLead };
  });

  if (topOfMindId === null) return null;
  if (topOfMindId.wasLead) await wakeCommittedBackgroundJobs();
  // The owner may release/dismiss a now-withheld entry. Returning its mutation
  // receipt is not the same as serving it as a current generated conclusion.
  const { entries } = await loadEntries(db, input.profileId, topOfMindId.topOfMindId, true, true);
  return entries.find((row) => row.id === topOfMindId.entryId) ?? null;
}

/**
 * Follow an entry id forward into the live version.
 *
 * Every regeneration writes new entry rows, so an id goes stale the moment a
 * synthesis lands — and synthesis lands within seconds of a capture. A reader
 * looking at their board, who dismisses a line while a regeneration completes
 * underneath them, would otherwise have their own click answered with "no such
 * entry". The entry is right there on their screen.
 *
 * Identity across versions is the text, which is exactly what carry-forward
 * preserves byte-for-byte. If the live version no longer says it, the entry
 * genuinely went away and a 404 is the honest answer — so this resolves only
 * within the same profile's own artifact family, and only to a line that is
 * still there.
 */
async function resolveSupersededEntry(
  tx: WakaTx,
  input: { profileId: string; entryId: string },
): Promise<{ id: string; topOfMindId: string } | null> {
  const [stale] = await tx
    .select({ body: topOfMindEntries.body })
    .from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(
      and(
        eq(topOfMindEntries.id, input.entryId),
        eq(topOfMinds.profileId, input.profileId),
      ),
    )
    .limit(1);
  if (!stale) return null;

  const [live] = await tx
    .select({ id: topOfMindEntries.id, topOfMindId: topOfMindEntries.topOfMindId })
    .from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(
      and(
        eq(topOfMinds.profileId, input.profileId),
        eq(topOfMinds.status, "live"),
        eq(topOfMindEntries.body, stale.body),
      ),
    )
    .orderBy(asc(topOfMindEntries.sortOrder))
    .limit(1);
  return live ?? null;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export interface TopOfMindRouteDependencies {
  getDatabase?: typeof getDb;
  getTopOfMind?: typeof getLiveTopOfMind;
  getVersion?: typeof getTopOfMindVersion;
  listVersions?: typeof listTopOfMindVersions;
  updateEntry?: typeof updateLiveEntry;
  requestRefresh?: typeof enqueueTopOfMindRefresh;
  loadRefreshStatus?: typeof loadTopOfMindRefreshStatus;
  loadProfile?: typeof loadProfileTarget;
  askForRewrite?: typeof askForHiddenLineRewrite;
  reserveRefresh?: (db: WakaDb, accountId: string) => Promise<AccountActionVerdict>;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
}

export function createTopOfMindRoutes(
  deps: TopOfMindRouteDependencies = {},
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const getTopOfMind = deps.getTopOfMind ?? getLiveTopOfMind;
  const listVersions = deps.listVersions ?? listTopOfMindVersions;
  const updateEntry = deps.updateEntry ?? updateLiveEntry;
  const requestRefresh = deps.requestRefresh ?? enqueueTopOfMindRefresh;
  const loadProfile = deps.loadProfile ?? loadProfileTarget;
  const reserveRefresh = deps.reserveRefresh ?? ((db, accountId) => reserveAccountAction(db, accountId, "top_of_mind_refresh", TOP_OF_MIND_REFRESH_QUOTA));

  routes.use("*", deps.authMiddleware ?? requireAuth);

  routes.get("/", async (c) => {
    const parsedQuery = readArtifactQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        {
          error: "Invalid top of mind query",
          details: validationDetails(parsedQuery.error),
        },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const session = c.get("session");
    const theirOwn = session.profile.type === "human" && !session.keyScoped && !session.guest && scope.profileId === session.profile.id;
    const topOfMind = await getTopOfMind(db, {
      profileId: scope.profileId,
      ...(theirOwn ? {} : { forOthers: true }),
      includeDismissed: parsedQuery.data.includeDismissed === true,
      ...(parsedQuery.data.stands ? { stands: parsedQuery.data.stands } : {}),
    });
    /* the read side answers for itself — the version served is the receipt,
       and "nothing synthesized yet" is a serve worth recording too */
    const receipt = () => recordConsultation(db, {
      profileId: scope.profileId,
      session: c.get("session"),
      surface: "top_of_mind",
      artifactVersion: topOfMind?.version ?? null,
    });
    /* THE PERSON OPENED THEIR OWN HOME and a line of it is no longer said:
       ask for the next one, once (`hidden-line-rewrite.ts`). Never for a
       key, an agent, a first visit or another profile, and never at the cost
       of the read. Awaited: the process may freeze once this responds. */
    /* A question of theirs from months ago that something they saved since
       answers (`asked-before.ts`): their own session only, read apart from the
       reading so no other reader of it can carry it, and never at its cost. */
    const looksBack = topOfMind !== null && theirOwn && askedBeforeAvailable();
    const knownHasHidden = topOfMind ? liveHiddenLinesPresence.get(topOfMind) : undefined;
    const [, , asked] = await together(receipt, () => topOfMind && theirOwn ? (deps.askForRewrite ?? askForHiddenLineRewrite)(
      db,
      scope.profileId,
      undefined,
      knownHasHidden !== undefined ? { hasHidden: knownHasHidden } : undefined,
    ).catch((error: unknown) => {
      console.warn("[top-of-mind] rewrite of a hidden line not asked for", { profileId: scope.profileId, error: safeErrorDiagnostic(error) });
    }) : null, () => looksBack ? readAsked(db, scope.profileId).catch((error: unknown) => {
      console.warn("[top-of-mind] an old question not read", { profileId: scope.profileId, error: safeErrorDiagnostic(error) });
      return null;
    }) : null);
    // Null rather than an empty artifact: "nothing has been synthesized yet"
    // is a different state from "the synthesis found nothing to say", and a
    // reader deserves to be able to tell them apart.
    /* The page reports a line seen or opened only when it is told to: the
       field is absent while `WAKA_LINE_LANDING` is off (docs/what-lands.md). */
    /* So is `allReadReports`, while `WAKA_NEW_FROM_OLD` is off (lib/new-from-old.ts). */
    return c.json({ topOfMind: topOfMind && theirOwn ? { ...topOfMind, ...(lineLandingAvailable() ? { lineReports: true } : {}),
      ...(newFromOldAvailable() ? { allReadReports: true } : {}),
      ...(looksBack ? { questionReports: true, asked } : {}) } : topOfMind }, 200);
  });

  /* How their thoughts changed (`lib/past-thoughts.ts`): a page of them, newest first. */
  routes.get("/past", async (c) => {
    const query = pastQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid past thoughts query", details: validationDetails(query.error) }, 400);
    const db = getDatabase();
    const scope = await resolveProfileScope(db, c.get("session"), query.data.profile, "read", loadProfile);
    if (!scope.ok) return c.json(scope.body, scope.status);
    const session = c.get("session"), past = await pastThoughts(db, scope.profileId, query.data.before);
    /* How they felt is theirs alone. */
    const theirOwn = session.profile.type === "human" && !session.keyScoped && !session.guest && scope.profileId === session.profile.id;
    return c.json(theirOwn ? past : { ...past, thoughts: past.thoughts.map(({ reaction: _, reactionTo: __, inCommon: ___, mayShare: ____, ...thought }) => thought) }, 200);
  });

  routes.get("/versions", async (c) => {
    const parsedQuery = versionsQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid version query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const versions = await listVersions(db, {
      profileId: scope.profileId,
      limit: parsedQuery.data.limit ?? DEFAULT_VERSION_LIMIT,
    });
    return c.json({ versions }, 200);
  });

  routes.get("/versions/:artifactId", async (c) => {
    const id = z.string().uuid().safeParse(c.req.param("artifactId"));
    const query = scopeQuerySchema.safeParse(c.req.query());
    if (!id.success || !query.success) return c.json({ error: "Invalid reading version request" }, 400);
    const db = getDatabase();
    const scope = await resolveProfileScope(db, c.get("session"), query.data.profile, "read", loadProfile);
    if (!scope.ok) return c.json(scope.body, scope.status);
    const session = c.get("session"), own = session.profile.type === "human" && !session.keyScoped && !session.guest && scope.profileId === session.profile.id;
    const topOfMind = await (deps.getVersion ?? getTopOfMindVersion)(db, { profileId: scope.profileId, artifactId: id.data, ...(own ? { own } : {}) });
    if (!topOfMind) return c.json({ error: "Reading version not found" }, 404);
    return c.json({ topOfMind });
  });

  routes.post("/refresh", async (c) => {
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid refresh query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const quota = await reserveRefresh(db, c.get("session").account.id);
    if (!quota.allowed) {
      c.header("Retry-After", String(quota.retryAfter));
      return c.json({ error: "Please wait before refreshing again.", retryAfter: quota.retryAfter }, 429);
    }

    const { jobId, requestVersion } = await requestRefresh(scope.profileId, "manual");
    // 202: the artifact a caller reads back now is still the current version.
    // The queue collapses concurrent requests into one synthesis.
    return c.json({ status: "queued", jobId, requestVersion }, 202);
  });

  routes.get("/refresh/:jobId", async (c) => {
    const jobId = z.string().uuid().safeParse(c.req.param("jobId"));
    const query = scopeQuerySchema.extend({ requestVersion: z.string().regex(/^[1-9]\d{0,18}$/).optional() }).safeParse(c.req.query());
    if (!jobId.success || !query.success) return c.json({ error: "Invalid refresh status request" }, 400);
    const db = getDatabase();
    const scope = await resolveProfileScope(db, c.get("session"), query.data.profile, "read", loadProfile);
    if (!scope.ok) return c.json(scope.body, scope.status);
    const status = await (deps.loadRefreshStatus ?? loadTopOfMindRefreshStatus)(db, scope.profileId, jobId.data, query.data.requestVersion);
    if (!status) return c.json({ error: "Reading request not found" }, 404);
    return c.json(status);
  });

  routes.patch("/entries/:entryId", async (c) => {
    const parsedParams = entryParamsSchema.safeParse(c.req.param());
    if (!parsedParams.success) {
      return c.json(
        { error: "Invalid entry id", details: validationDetails(parsedParams.error) },
        400,
      );
    }
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) {
      return c.json(
        { error: "Invalid entry query", details: validationDetails(parsedQuery.error) },
        400,
      );
    }

    const rawBody = await c.req.json().catch(() => null);
    const parsedBody = updateEntryBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return c.json(
        { error: "Invalid entry update", details: validationDetails(parsedBody.error) },
        400,
      );
    }

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    // Body and lock move together. An edit that left the entry unlocked for
    // even one refresh would be an edit the next synthesis silently undid.
    const entry = await updateEntry(db, {
      profileId: scope.profileId,
      entryId: parsedParams.data.entryId,
      patch: { body: parsedBody.data.body, lockedAt: new Date() },
    });
    if (!entry) return c.json({ error: "Entry not found" }, 404);
    return c.json({ entry }, 200);
  });

  /* What they felt at a line, given and taken back by one press. */
  routes.route("/entries/:entryId/reaction", createLineReactionRoutes(getDatabase as typeof getDb));

  const entryStateRoute = (
    path: "/entries/:entryId/pin" | "/entries/:entryId/dismiss" | "/entries/:entryId/restore" | "/entries/:entryId/release",
    patch: () => Parameters<typeof updateLiveEntry>[1]["patch"],
  ) => {
    routes.post(path, async (c) => {
      const parsedParams = entryParamsSchema.safeParse(c.req.param());
      if (!parsedParams.success) {
        return c.json(
          { error: "Invalid entry id", details: validationDetails(parsedParams.error) },
          400,
        );
      }
      const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
      if (!parsedQuery.success) {
        return c.json(
          { error: "Invalid entry query", details: validationDetails(parsedQuery.error) },
          400,
        );
      }

      const db = getDatabase();
      const scope = await resolveProfileScope(
        db,
        c.get("session"),
        parsedQuery.data.profile,
        "write",
        loadProfile,
      );
      if (!scope.ok) return c.json(scope.body, scope.status);

      const entry = await updateEntry(db, {
        profileId: scope.profileId,
        entryId: parsedParams.data.entryId,
        patch: patch(),
      });
      if (!entry) return c.json({ error: "Entry not found" }, 404);
      return c.json({ entry }, 200);
    });
  };

  /* THE LINE WAS ON SCREEN, OR WAS OPENED (docs/what-lands.md): the two
     reactions nothing else keeps. Sent by the page after the line is up, so
     opening home waits for nothing. The person's own session on their own
     line only; anyone else is told nothing was kept. While
     `WAKA_LINE_LANDING` and `WAKA_ASKED_BEFORE` are both off the door is not
     there; the second keeps only that a question was on screen, and when. */
  routes.post("/entries/:entryId/met", async (c) => {
    if (!lineLandingAvailable() && !askedBeforeAvailable()) return c.json({ error: "Line reports are not available" }, 404);
    const params = entryParamsSchema.safeParse(c.req.param());
    const body = metBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!params.success || !body.success) return c.json({ error: "Invalid line report" }, 400);
    const session = c.get("session");
    if (session.profile.type !== "human" || session.keyScoped || session.guest) return c.json({ kept: false }, 200);
    const db = getDatabase(), line = { profileId: session.profile.id, entryId: params.data.entryId };
    const kept = lineLandingAvailable() && await markHomeLine(db, { ...line, act: body.data.act });
    return c.json({ kept: askedBeforeAvailable() && await markQuestionShown(db, line.profileId, line.entryId) || kept }, 200);
  });

  /* HOME SAID WHAT ANSWERED AN OLD QUESTION, OR THEY SAID IT IS NOT QUITE THAT
     (`asked-before.ts`). Their own session, their own row; for anyone else the
     door is not there. */
  const ownAsked = (c: Parameters<MiddlewareHandler<AuthEnv>>[0]) => { const session = c.get("session"), params = entryParamsSchema.safeParse(c.req.param());
    return askedBeforeAvailable() && params.success && session.profile.type === "human" && !session.keyScoped && !session.guest ? { profileId: session.profile.id, entryId: params.data.entryId } : null; };
  routes.post("/asked/:entryId/said", async (c) => {
    const own = ownAsked(c);
    return own ? c.json({ said: await markAskedSaid(getDatabase(), own.profileId, own.entryId) }, 200) : c.json({ error: "Not found" }, 404);
  });
  routes.post("/asked/:entryId/closer", async (c) => {
    const own = ownAsked(c), body = askedCloserSchema.safeParse(await c.req.json().catch(() => null));
    if (!own) return c.json({ error: "Not found" }, 404);
    if (!body.success) return c.json({ error: "Invalid correction" }, 400);
    return await correctAsked(getDatabase(), own.profileId, own.entryId, { sentence: body.data.line, closer: body.data.closer }) ? c.json({ kept: true }, 200) : c.json({ error: "Not found" }, 404);
  });

  /* They have read all of this reading before today: another may be written for tomorrow
     (lib/new-from-old.ts). Nothing of what they read is said or kept. */
  routes.post("/all-read", async (c) => {
    if (!newFromOldAvailable()) return c.json({ error: "Not available" }, 404);
    const body = allReadBodySchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid reading report" }, 400);
    const session = c.get("session");
    if (session.profile.type !== "human" || session.keyScoped || session.guest) return c.json({ asked: false }, 200);
    return c.json({ asked: await askForNewFromOld(getDatabase(), session.profile.id, { readingId: body.data.readingId, tomorrow: new Date(body.data.tomorrow) }) === "asked" }, 200);
  });

  // Pin, dismiss, and restore are entry state rather than feedback: the
  // generator reads them on every pass, and carries them into the version it
  // writes, which is what makes any of the three survive a regeneration.
  entryStateRoute("/entries/:entryId/pin", () => ({ pinnedAt: new Date() }));
  entryStateRoute("/entries/:entryId/dismiss", () => ({ dismissedAt: new Date() }));
  entryStateRoute("/entries/:entryId/restore", () => ({ dismissedAt: null }));
  // Release is the unlock the canon promised ("unlocking is an explicit human
  // act"): the words stay exactly as the person left them, and from the next
  // synthesis on the generator may reword or retire them like any generated
  // entry. The act is the owner handing the sentence back — nothing is
  // rewritten at release time.
  entryStateRoute("/entries/:entryId/release", () => ({ lockedAt: null }));

  return routes;
}

export const topOfMindRoutes = createTopOfMindRoutes();
