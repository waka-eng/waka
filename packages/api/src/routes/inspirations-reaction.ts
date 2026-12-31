/**
 * GET /api/inspirations/:id/reaction — the creature's line back to a save.
 *
 * Read only: the save itself enqueued the work (`enqueueSaveReaction`), so
 * the web never asks for a model call, it only looks for the line.
 *
 *   pending     a line may still come: its job is queued or running, or
 *               something of the save is still being read. With it,
 *               `candidates`: the cheap check (`readLinkCandidates`), the
 *               nearest earlier saves by meaning. null: not known yet; []:
 *               nothing like it, said at once; some: what the web shows
 *               passing while it looks.
 *   ready       the reaction was written. `outcome` and `link` say what the
 *               moment comes to (`readSaveMoment`): the earlier save with
 *               its one line why, the nearest earlier save alone, or the
 *               first of its kind. The reaction's own line is never sent.
 *   none        no line is coming: the job ended without one, or there is
 *               nothing to ask from. It carries `outcome` and `link` too:
 *               the looking still ends in the nearest save, or says there
 *               is nothing like it.
 *
 * THE PAIR FIRST, AND WHAT IS LIT IN IT (lead, 2026-12-27). Every earlier
 * save sent here is the save itself with all its card needs (`CloseSave`:
 * what it is, its picture or its link's title and host, its day). While
 * `pending` with candidates, `link` is the first of them with `why: null`,
 * so the pair is drawn before the sentence exists. `own.words` is the save
 * itself as shown; `link.save.lit` are spans of `link.save.words` and
 * `link.save.ownLit` spans of `own.words`: what the standing line names in
 * both, else the content words both hold, else absent (`shared-words.ts`).
 *
 * With no link, `ask` may carry one question with two or three one-press
 * options, while it is open; never beside a link (one thing). POST
 * /:id/reaction/answer {pick} answers it.
 *
 * POST /:id/reaction/said {shown?} — what the moment came to was shown. Marks
 * the stored line said when that is what `shown` holds (or it is not sent), and counts the outcome (`save_moment`, no ids).
 * POST /:id/reaction/opened — the person pressed the earlier save. Counted
 * the same way, with the outcome it was shown under. Both are also kept for
 * the save (`save_moments`, `lib/save-moment.ts`): the outcome, the earlier
 * save's id, and when it was shown and pressed, whether or not a line has
 * been written yet or ever is. A link whose earlier save had been the first
 * of its kind carries `keptPromise`.
 *
 * GET /api/inspirations/:id/close — the earlier saves it is close to: those
 * its line cited, then the nearest by meaning. Empty when there are none. With
 * them, `own.words` and each save's `lit` / `ownLit`, as above.
 *
 * GET /api/inspirations/:id/beside — the others WAKA has already written a
 * line about together with this one, each with that line, what is lit in both
 * and the next questions stored for it (`save-beside.ts`). Empty when none.
 *
 * GET /api/inspirations/:id/themes — what the save became: the live signals
 * that cite it as evidence, active first. An opened save shows its line, the
 * saves it connected with and these, so a save is never only its own words
 * (journeys audit, item 7, 2026-12-06).
 */
import { onceMore } from '../lib/while-busy.js';
import { ownWordsIn } from "../lib/save-material.js";
import { hurtJustNow, wearyAmong } from "../lib/weary-words.js";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { z } from "zod";
import { backgroundJobs, inspirations, reflections, saveReactions, signalEvidence, signals } from "../db/index.js";
import { requestSignalDerivation } from "../lib/inspiration-derivation-requests.js";
import { saveReactionJobKey, wakeCommittedBackgroundJobs } from "../lib/queue.js";
import type { getDb } from "../lib/db.js";
import type { AuthEnv } from "../lib/middleware.js";
import { declineTheSameGuess } from "../lib/hunches.js";
import { correctSaveReaction, markReactionAnswered, markReactionSaid, pickedAnswer, readSaveReaction, readUnsaidReactions } from "../lib/save-reactions.js";
import { readReactionAsks } from "../lib/chat-openings.js";
import { recordSaveMoment } from "../lib/save-moment.js";
import { saidNo } from "../lib/said-no.js";
import { readBeside } from "../lib/save-beside.js";
import { readCloseSaves, readLooking, readSaveLink, readSaveMoment, saysNow, standingThought, type SaveMomentOutcome } from "../lib/save-close.js";
import { together } from "../lib/together.js";
import { signalRefused } from "../lib/signal-refusal.js";
import { saveSaysHurt } from "../lib/being-hurt.js";
import { lastToSayHelp } from "../lib/still-days.js";
import { saysTender } from "../lib/tender-words.js";
import { mayGoToAi } from "../lib/ai-answer.js";
import { emitOperationalMetric } from "../lib/operational-metrics.js";
import { reflectionSelection, serializeReflection } from "./inspirations-serialization.js";
import { onTheirOwn, resolveTargetProfile } from "./inspirations-tenancy.js";
import { profileQuerySchema, uuidSchema } from "./inspirations-validation.js";

export function registerReactionRoutes(routes: Hono<AuthEnv>, getDatabase: typeof getDb): void {
  /* A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28): home
     asks for the newest one not yet said, says it once, and marks it. */
  routes.get("/reactions/unsaid", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const query = profileQuerySchema.extend({ today: z.string().datetime().optional() }).safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const [unsaid, no] = await together(() => readUnsaidReactions(db, target.profileId, new Date(), query.data.today ? new Date(query.data.today) : undefined), () => saidNo(db, target.profileId));
    for (const row of unsaid.map(each => ({ ...each, no }))) {
      const held = await readSaveLink(db, target.profileId, row.inspirationId, row);
      const link = held ? { save: held.save, why: held.why } : null;
      const ask = link ? null : row.ask;
      const thought = link ? null : await standingThought(db, target.profileId, row.inspirationId, row);
      /* Nothing to show for it (no link, no thought, no open question): nothing is said. */
      if (!link && !ask && !thought) continue;
      const asks = (thought ?? link?.why) === row.line ? await readReactionAsks(db, target.profileId, row.inspirationId, row.line) : null;
      return c.json({ reaction: { inspirationId: row.inspirationId, text: row.text, link, ask, ...(thought ? { thought } : {}), ...(asks ? { asks } : {}), ...(row.does && (thought ?? link?.why) === row.line ? { does: row.does } : {}), ...(held ? { own: held.own } : {}), ...(row.before ? { before: true } : {}) } }, 200);
    }
    return c.json({ reaction: null }, 200);
  });

  routes.post("/:id/reaction/said", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const body = z.object({ shown: z.string().max(2_000).nullable().optional() }).safeParse(await c.req.json().catch(() => ({})) ?? {});
    if (!body.success) return c.json({ error: "Invalid request" }, 400);
    const id = idCheck.data.toLowerCase();
    const [own] = await db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, target.profileId), eq(inspirations.id, id))).limit(1);
    if (!own) return c.json({ said: false }, 200);
    /* ONLY WHAT WAS ON THE SCREEN IS SAID (review, 2026-12-28): a page that gave
       up looking shows the earlier save alone, and its report marked a line
       written since, which nobody had seen. `shown` is absent from a page of
       before this, whose report is taken as it was. */
    const { shown } = body.data, stored = shown === undefined ? null : await readSaveReaction(db, target.profileId, id);
    const now = stored ? await saysNow(db, target.profileId, id, stored) : null;
    if (now !== null && now !== shown) return c.json({ said: false }, 200);
    const said = await markReactionSaid(db, target.profileId, id, stored?.line);
    const moment = await recordSaveMoment(db, target.profileId, id, 'shown');
    if (moment.outcome) countSaveMoment('shown', moment.outcome);
    return c.json({ said }, 200);
  });

  /* THE LINKED SAVE WAS OPENED (founder, 2026-12-26): whether the moment
     after a save was worth following is measured, not assumed. */
  routes.post("/:id/reaction/opened", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    const moment = await recordSaveMoment(db, target.profileId, id, 'opened');
    if (moment.link) countSaveMoment('opened', moment.outcome!);
    return c.json({ opened: Boolean(moment.link) }, 200);
  });

  /* ONE PRESS ANSWERS THE QUESTION (founder, 2026-12-06). The pick becomes
     the save's reflection and the reading runs again; the question closes.
     Answering twice, or a pick that was never offered, changes nothing. */
  routes.post("/:id/reaction/answer", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    let rawBody: unknown;
    try { rawBody = await c.req.json(); }
    catch { return c.json({ error: "Request body must be valid JSON" }, 400); }
    const body = z.object({ pick: z.number().int().min(0).max(2) }).strict().safeParse(rawBody);
    if (!body.success) return c.json({ error: "A pick is required" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    const answered = await onceMore(() => db.transaction(async (tx) => {
      /* The inspiration first, as everywhere: what judges it holds it and then what stands under it. */
      await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.id, id), eq(inspirations.profileId, target.profileId))).for('no key update');
      const [row] = await tx.select({ question: saveReactions.question, options: saveReactions.options, answeredAt: saveReactions.answeredAt })
        .from(saveReactions).where(and(eq(saveReactions.profileId, target.profileId), eq(saveReactions.inspirationId, id))).for('update').limit(1);
      const open = row?.question && !row.answeredAt ? { question: row.question, options: row.options } : null;
      const picked = pickedAnswer(open, body.data.pick);
      if (!picked) return null;
      const [reflection] = await tx.insert(reflections).values({ profileId: target.profileId, inspirationId: id,
        question: picked.question, answer: picked.answer, skipped: false }).returning(reflectionSelection);
      if (!reflection) throw new Error('Failed to keep the answer');
      await markReactionAnswered(tx, target.profileId, id);
      const processing = await requestSignalDerivation({ profileId: target.profileId, inspirationId: id, reason: "edited" }, tx);
      return { reflection: serializeReflection(reflection), processing: processing.receipt };
    }));
    if (!answered) return c.json({ error: "Nothing open to answer" }, 409);
    await wakeCommittedBackgroundJobs();
    return c.json(answered, 201);
  });

  /* "NOT QUITE", FOR A THOUGHT ABOUT A SAVE (first-week audit, 2026-12-28): the
     act every line of home has. `line` is the sentence they were looking at. */
  routes.post("/:id/reaction/closer", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const body = z.object({ line: z.string().trim().min(1).max(160), closer: z.string().trim().min(1).max(2_000) }).strict().safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "What is closer is required" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "write");
    if (!target.ok) return c.json(target.body, target.status);
    /* Another line stands there now, or it is not theirs: nothing is kept. */
    const id = idCheck.data.toLowerCase(), { line, closer } = body.data;
    if (!await onceMore(() => db.transaction(async (tx) => { await declineTheSameGuess(tx, target.profileId, id, line, closer); return correctSaveReaction(tx, target.profileId, id, body.data); }))) return c.json({ error: "That line is not there any more" }, 409);
    return c.json({ heard: true }, 200);
  });

  routes.get("/:id/reaction", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    /* What is asked of one save of theirs, none waiting on another (each names the owner itself).
       The job is read before the line: a line written in between is found, never missed. */
    const [[save], [job], stored, no, words, [reading]] = await together(() => db.select({ id: inspirations.id, text: inspirations.text, source: inspirations.source, excluded: inspirations.memoryExcludedAt, tender: inspirations.tender }).from(inspirations)
      .where(and(eq(inspirations.profileId, target.profileId), eq(inspirations.id, id))).limit(1),
      () => db.select({ status: backgroundJobs.status, later: reactionIsLater(target.profileId) }).from(backgroundJobs)
        .where(and(eq(backgroundJobs.profileId, target.profileId), eq(backgroundJobs.idempotencyKey, saveReactionJobKey(target.profileId, id)))).limit(1),
      () => readSaveReaction(db, target.profileId, id), () => saidNo(db, target.profileId), () => ownWordsIn(db, target.profileId, id),
      () => db.select({ id: backgroundJobs.id }).from(backgroundJobs).where(and(eq(backgroundJobs.profileId, target.profileId), eq(backgroundJobs.idempotencyKey, `derive_signals:${id}`), inArray(backgroundJobs.status, ["pending", "running"]), sql`${backgroundJobs.runAfter} < now() + interval '1 minute'`)).limit(1));
    const reaction = stored && { ...stored, no };
    if (!save) return c.json({ error: "Inspiration not found" }, 404);
    /* Out of memory: nothing is looked for, and nothing is said. */
    if (save.excluded && !reaction) return c.json({ phase: "none" as const }, 200);
    /* Nothing is looked for over words like these, and nothing clever is said of them (`weary-words.ts`): it is saved, and that is all. */
    const own = [save.text ?? "", ...words], tired = wearyAmong(own);
    /* Or a reader said that it speaks of something WAKA leaves alone (`tender.ts`): the same quiet, and never why. That it is
       quiet, and the way to somebody, are for the person on their own page; anyone else hears only that no line is coming. */
    /* Or somebody is hurting them: the way to somebody who answers is there at once, with no reader asked. */
    const hurt = own.some(saveSaysHurt);
    /* The reader may have answered no, or read it before our lists knew the word: they are asked here too. */
    if (tired || hurt || save.tender === true || own.some(saysTender)) {
      if (!onTheirOwn(c.get("session"), target.profileId)) return c.json({ phase: "none" as const }, 200);
      const help = tired === "plain" || hurt;
      return c.json({ phase: "none" as const, still: true as const, ...(help ? { help: own.some(hurtJustNow) ? "now" as const : "any" as const,
        ...(await lastToSayHelp(db, target.profileId, id) ? { last: true as const } : {}) } : {}) }, 200);
    }
    if (reaction) {
      const [moment, alone, next] = await together(() => readSaveMoment(db, target.profileId, id, reaction),
        () => standingThought(db, target.profileId, id, reaction), () => readReactionAsks(db, target.profileId, id, reaction.line));
      /* ONE THING: a question never stands beside an earlier save. */
      /* A thought about this save alone (founder, 2026-12-28): said when no
         earlier save carries a line of its own. */
      const thought = moment.link?.why ? null : alone;
      /* What they might ask next, under the line it was written after and no other. */
      const asks = (thought ?? moment.link?.why) === reaction.line && !reaction.closer ? next : null;
      /* THEY PUT IT RIGHT: their words are what is said of it now, and `old` is the sentence they answered. */
      if (reaction.closer) return c.json({ phase: "ready" as const, outcome: moment.outcome, link: moment.link?.why ? { ...moment.link, why: reaction.closer } : moment.link,
        ...(moment.link?.why ? {} : { thought: reaction.closer }), old: reaction.closerTo, ask: null, ...(moment.own ? { own: moment.own } : {}) }, 200);
      return c.json({ phase: "ready" as const, outcome: moment.outcome, link: moment.link, ...(thought ? { thought } : {}), ...(asks ? { asks } : {}), ...(reaction.does && (thought ?? moment.link?.why) === reaction.line ? { does: reaction.does } : {}), ask: moment.link ? null : reaction.ask, ...(moment.own ? { own: moment.own } : {}) }, 200);
    }
    /* Nothing of theirs may be read by AI (`ai-answer.ts`): it is saved, no line is coming, and nobody waits for one. */
    if (!await mayGoToAi(db, target.profileId)) return c.json({ phase: "none" as const }, 200);
    /* The save decided at save time whether it gets a line: no job means
       none is coming. A job waiting for its read is still pending. */
    /* What is not known yet is left out, not sent as null. */
    if (job && (job.status === "pending" || job.status === "running")) {
      /* Put off past the time anyone waits, by the hourly count or a ceiling (`model-budget.ts`): said as it is. */
      if (job.status === "pending" && job.later) return c.json({ phase: "pending" as const, later: true as const }, 200);
      /* THE PAIR FIRST (lead, 2026-12-27): with candidates comes the first
         of them as `link` (why null: the sentence is still being written)
         and the new save's own words, so the pair can be drawn now. When the
         line lands, `ready` may name a different earlier save: the one the
         line is about (`link_with_why` comes before `link_only`). */
      const looking = await readLooking(db, target.profileId, id);
      return c.json({ phase: "pending" as const, ...(looking.comparing ? { comparing: true as const } : {}), ...(looking.candidates ? { candidates: looking.candidates } : {}),
        ...(looking.link ? { link: looking.link } : {}), ...(looking.own ? { own: looking.own } : {}) }, 200);
    }
    /* No line came of it, and nobody has judged it yet: the reader that has it next is waited for, under "Saved" and nothing more. */
    if (save.tender === null && reading) return c.json({ phase: "pending" as const, saved: true as const }, 200);
    const moment = await readSaveMoment(db, target.profileId, id, null);
    return c.json({ phase: "none" as const, ...(moment.outcome ? moment : {}) }, 200);
  });

  /* The person's own earlier saves this one is close to, to open from it. */
  routes.get("/:id/close", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    const close = await readCloseSaves(db, target.profileId, idCheck.data.toLowerCase());
    return c.json({ saves: close.saves, ...(close.own ? { own: close.own } : {}) }, 200);
  });

  routes.get("/:id/beside", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    return c.json(await readBeside(db, target.profileId, idCheck.data.toLowerCase()), 200);
  });

  /* At most this many themes: an opened note says what it feeds, it does
     not list a ledger. */
  routes.get("/:id/themes", async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) return c.json({ error: "Invalid inspiration id" }, 400);
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const target = await resolveTargetProfile(db, c.get("session"), query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    const id = idCheck.data.toLowerCase();
    const [save] = await db.select({ excluded: inspirations.memoryExcludedAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, target.profileId), eq(inspirations.id, id))).limit(1);
    if (!save) return c.json({ error: "Inspiration not found" }, 404);
    /* Left out of memory: it feeds nothing, so it names nothing. */
    if (save.excluded) return c.json({ themes: [] }, 200);
    const rows = await db.selectDistinct({ id: signals.id, statement: signals.statement, status: signals.status, updatedAt: signals.updatedAt })
      .from(signalEvidence)
      .innerJoin(signals, and(eq(signals.id, signalEvidence.signalId), eq(signals.profileId, target.profileId)))
      .where(and(eq(signalEvidence.inspirationId, id), eq(signalEvidence.ownerProfileId, target.profileId),
        inArray(signals.status, ["emerging", "active"]), isNull(signals.dismissedAt), sql`NOT ${signalRefused()}`))
      .orderBy(desc(signals.updatedAt)).limit(20);
    const themes = rows
      .sort((a, b) => Number(b.status === "active") - Number(a.status === "active"))
      .slice(0, THEMES_SHOWN)
      .map(row => ({ id: row.id, statement: row.statement, state: row.status as "emerging" | "active" }));
    return c.json({ themes }, 200);
  });
}

const THEMES_SHOWN = 3;

/** How long home waits for the line (`REACTION_WAIT_MS`, `web/src/lib/kept-bubble.ts`). */
const REACTION_WAITED_SECONDS = 60;
/** Whether the line cannot come while they wait: its job is not due by then or, when it waits for a
    picture, a link or a recording to be read first (its own date is a day out), that read is not. */
const reactionIsLater = (profileId: string) => sql<boolean>`(CASE WHEN "background_jobs"."payload"->>'waitingForRead' = 'true'
  THEN (SELECT max(reading.run_after) FROM background_jobs AS reading WHERE reading.profile_id = ${profileId}::uuid AND reading.type = 'enrich_attachment'::background_job_type
    AND reading.status = 'pending'::background_job_status AND reading.payload->>'inspirationId' = "background_jobs"."payload"->>'inspirationId')
  ELSE "background_jobs"."run_after" END) > now() + ${REACTION_WAITED_SECONDS} * interval '1 second'`;

/** What the moment came to was shown, or its save opened: closed fields
    only, never an id. */
function countSaveMoment(act: 'shown' | 'opened', outcome: SaveMomentOutcome): void {
  const stage = ['development', 'dev', 'production', 'local', 'test'].includes(process.env.WAKA_STAGE ?? '') ? process.env.WAKA_STAGE! : 'other';
  emitOperationalMetric({ event: 'save_moment', Stage: stage, act, outcome });
}
