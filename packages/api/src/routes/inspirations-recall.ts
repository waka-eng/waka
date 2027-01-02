/**
 * GET /api/inspirations and GET /api/inspirations/:id — reading the archive.
 *
 * The two reads, plus the paging and search machinery only they use. Both
 * resolve the target profile as "read" and then put that profile id into every
 * `where` on this page — the list, the attachment fan-out, the reflection
 * counts, the detail row and its two child queries. A read here answers a
 * question about one person's private material, so "the parent belongs to you"
 * is never taken as sufficient for a child: each child query carries the
 * tenant predicate itself.
 */

import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";

import { attachments, experiences, inspirations, inspirationRevisions, reflections } from "../db/index.js";
import {readInspirationSnapshot} from '../lib/inspiration-snapshots.js';
import { foundInspirations, FOUND } from '../lib/inspiration-find.js';
import { whereFound } from '../lib/find-words.js';
import { findByMeaning, MEANING_FALLBACK } from '../lib/meaning-search.js';
import type { GeminiEmbeddingClient } from '../lib/inspiration-embeddings.js';
import { getDb } from "../lib/db.js";
import { together } from '../lib/together.js';
import { savedFromProgram } from '../lib/broadcast-lists.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { readEmbeddingIndexPolicy } from '../lib/embedding-index-coordination.js';
import type { AuthEnv } from "../lib/middleware.js";
import { validationDetails } from "../lib/validation.js";
import { effectiveAttachmentStatus, effectiveAttachmentText } from '../lib/attachment-material.js';
import { attachmentSelection, serializeAttachment } from "./attachments.js";
import {readConversationOrigin} from '../lib/conversation-capture.js';
import { fitToShow } from '../lib/fit-to-show.js';
import { clearOfTender, notTender } from '../lib/tender.js';
import {
  loadAttachmentSummaries,
  inspirationSelection,
  PREVIEW_SOURCE_CHARS,
  reflectionSelection,
  serializeInspirationDetail,
  serializeInspirationSummary,
  type AttachmentSummaryEntry,
} from "./inspirations-serialization.js";
import { onTheirOwn, resolveTargetProfile } from "./inspirations-tenancy.js";
import {
  DEFAULT_LIST_LIMIT,
  listQuerySchema,
  profileQuerySchema,
  uuidSchema,
} from "./inspirations-validation.js";

interface ListCursor {
  createdAt: string;
  id: string;
  /** How a search found the last row (`FOUND`): its results come in that order first. */
  found: number;
}

/**
 * Keyset, not offset: the archive is written to while it is being read, and an
 * offset would quietly skip or repeat rows whenever a capture lands mid-scroll.
 * Opaque so the ordering can change without breaking a client that stored one.
 */
function encodeCursor(row: { createdAt: Date; cursorCreatedAt: string; id: string; found: number | null }): string {
  return Buffer.from(`${row.found === null ? "" : `${row.found}~`}${row.cursorCreatedAt}|${row.id}`, "utf8").toString("base64url");
}

function decodeCursor(raw: string): ListCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const separator = decoded.lastIndexOf("|");
  if (separator <= 0) return null;
  const [, found, createdAt] = /^(?:([012])~)?(.*)$/s.exec(decoded.slice(0, separator))!;
  const id = decoded.slice(separator + 1);
  if (!uuidSchema.safeParse(id).success) return null;
  if (!createdAt || Number.isNaN(Date.parse(createdAt))) return null;
  return { createdAt, id, found: Number(found ?? FOUND.exact) };
}

export function registerRecallRoutes(
  routes: Hono<AuthEnv>,
  getDatabase: typeof getDb,
  /** Hermetic tests inject a query embedder; production reads the policy's. */
  meaningClient?: GeminiEmbeddingClient,
): void {
  routes.get('/snapshot',async c=>{
    const query=profileQuerySchema.safeParse(c.req.query());if(!query.success)return c.json({error:'Invalid query'},400);
    const db=getDatabase(),target=await resolveTargetProfile(db,c.get('session'),query.data.profile,'read');
    if(!target.ok)return c.json(target.body,target.status);
    return c.json(await readInspirationSnapshot(db,target.profileId));
  });
  /**
   * GET /api/inspirations
   *
   * The archive, newest first, and the search over it.
   *
   * Search runs in Postgres over capture text, owned saved answers and ready
   * effective attachment material. EXISTS keeps one source per result even
   * when multiple passages match; a correction replaces the old transcript.
   * Filtering a fetched window in application memory is the same feature only
   * for as long as the archive is small: past the window, recall silently stops
   * finding things that are there — which is indistinguishable, from the
   * outside, from the memory not holding them.
   *
   * What finds an inspiration, and in what order they come, is
   * `lib/inspiration-find.ts`.
   */
  routes.get("/", async (c) => {
    const query = listQuerySchema.safeParse(c.req.query());
    if (!query.success) {
      return c.json(
        { error: "Invalid query", details: validationDetails(query.error) },
        400,
      );
    }

    const session = c.get("session");
    const db = getDatabase();
    const target = await resolveTargetProfile(db, session, query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);

    const limit = query.data.limit ?? DEFAULT_LIST_LIMIT;
    const search = query.data.q && query.data.q.length > 0 ? query.data.q : null;

    const filters = [eq(inspirations.profileId, target.profileId)];
    if (query.data.category) filters.push(eq(inspirations.category, query.data.category));

    /* Which of theirs it finds, and how: `inspiration-find.ts`. */
    const talks = onTheirOwn(session, target.profileId) && cohortsAvailable();
    const matched = search ? foundInspirations(db, target.profileId, { query: search, times: query.data.when, beside: query.data.beside, talks }) : null;
    if (matched) filters.push(sql`${matched.found} is not null`);

    /* THE NAMED GROUND AS A LENS (meeting, 2026-08-17). By name, because a
       name is how the caller — usually an agent mid-task — refers to the
       stretch of work; resolved under the target profile so one profile's
       "NixOS PR" can never read another's. An unknown name matches nothing,
       which is the honest answer rather than an error: the ground exists
       the moment a memory is kept on it, and not before. */
    if (query.data.experience !== undefined) {
      filters.push(
        inArray(
          inspirations.experienceId,
          db
            .select({ id: experiences.id })
            .from(experiences)
            .where(
              and(
                eq(experiences.profileId, target.profileId),
                eq(experiences.name, query.data.experience),
              ),
            ),
        ),
      );
    }

    /* WHAT THE WHOLE ARCHIVE HOLDS, BEFORE THE CURSOR NARROWS IT.
       Snapshotted here on purpose: everything above describes *which* memories
       the caller is asking for, and the cursor below describes *where in them
       this page starts*. Counting after the cursor was pushed would answer
       "how many are left", which is a fact about a scroll position and not
       about the archive. */
    const contentFilters = [...filters];

    if (query.data.cursor) {
      const cursor = decodeCursor(query.data.cursor);
      if (!cursor) return c.json({ error: "Invalid cursor" }, 400);
      const older = sql`(${inspirations.createdAt}, ${inspirations.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`;
      filters.push(matched ? sql`(${matched.found} > ${cursor.found} or (${matched.found} = ${cursor.found} and ${older}))` : older);
    }

    /* The session a line was added from, for the person themselves: no agent, no key, nobody else. */
    const own = target.profileId === session.profile.id && session.profile.type === 'human' && !session.keyScoped;
    const selection={
        fromProgram: savedFromProgram(target.profileId, own && cohortsAvailable()),
        id: inspirations.id,
        kind: inspirations.kind,
        /* The shelf, so the archive page can group without a second read. */
        category: inspirations.category,
        source: inspirations.source,
        createdAt: inspirations.createdAt,
        cursorCreatedAt:sql<string>`to_char(${inspirations.createdAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        updatedAt: inspirations.updatedAt,
        visibility: inspirations.visibility,
        previewSource: sql<string>`left(${inspirations.text}, ${sql.raw(String(PREVIEW_SOURCE_CHARS))})`,
        textLength: sql<number>`char_length(${inspirations.text})`,
        materialRevision: sql<string|null>`${inspirationRevisions.personalRevision}::text`,
        /* A RECORDING THAT WAS FOUND SAYS WHERE (2026-12-29): the row said only
           "녹음", so what was found in it had to be opened to be seen. Only for
           a search; the list itself still never carries what was said. */
        spoken: search ? sql<string|null>`(select string_agg(${effectiveAttachmentText}, E'\n' order by ${attachments.createdAt}, ${attachments.id}) from ${attachments}
          where ${attachments.profileId}=${target.profileId} and ${attachments.inspirationId}=${inspirations.id} and ${attachments.type}='audio' and ${effectiveAttachmentStatus}='ready')` : sql<string|null>`NULL`,
      };
    // Matching identities are found and, on a first page, counted once, before
    // LIMIT; only the page's previews and revisions are fetched. WindowAgg is a
    // subquery barrier: long text and child summaries are not materialized for
    // the entire matching archive.
    const first=!query.data.cursor;
    const page=matched?db.select({id:inspirations.id,found:sql<number>`${matched.found}`.as('how'),
      total:(first?sql<number|null>`cast(count(*) over() as int)`:sql<number|null>`NULL::int`).as('total')}).from(inspirations)
      .innerJoin(matched,eq(matched.id,inspirations.id))
      .where(and(...filters)).orderBy(asc(matched.found),desc(inspirations.createdAt),desc(inspirations.id)).limit(limit).as('matched_inspirations'):null;
    /* A first page asks for everything it needs that is not about its own rows in one trip.
       Guest sessions never trigger paid query-embedding fallback (security review, H10). */
    const mayAskMeaning=Boolean(page)&&first&&!session.guest&&!query.data.category&&query.data.experience===undefined
      /* A time alone is not something to be near to. */
      &&!(query.data.when&&!query.data.beside);
    const readRows=async()=>page?await db.select({...selection,total:page.total,found:sql<number|null>`${page.found}`}).from(page)
      .innerJoin(inspirations,and(eq(inspirations.profileId,target.profileId),eq(inspirations.id,page.id)))
      .leftJoin(inspirationRevisions,and(eq(inspirationRevisions.profileId,inspirations.profileId),eq(inspirationRevisions.inspirationId,inspirations.id)))
      .orderBy(asc(page.found),desc(inspirations.createdAt),desc(inspirations.id))
      :await db.select({...selection,total:sql<number|null>`NULL`,found:sql<number|null>`NULL`})
      .from(inspirations)
      .leftJoin(inspirationRevisions,and(eq(inspirationRevisions.profileId,inspirations.profileId),eq(inspirationRevisions.inspirationId,inspirations.id)))
      .where(and(...filters))
      // The id breaks ties so the keyset cursor cannot loop on captures that
      // share a timestamp.
      .orderBy(desc(inspirations.createdAt), desc(inspirations.id))
      .limit(limit);
    // Category choices describe the whole owned archive, even when only its
    // first page is rendered. Opt-in avoids this work for later pages/search.
    const [rows,totals,policy,categoryRows]=await together(readRows,
      ()=>first&&!page?db.select({total:sql<number>`cast(count(*) as int)`}).from(inspirations).where(and(...contentFilters)):null,
      ()=>mayAskMeaning?readEmbeddingIndexPolicy(db,target.profileId).catch(()=>undefined):undefined,
      ()=>query.data.includeCategories?db.select({category:inspirations.category})
        .from(inspirations).where(and(eq(inspirations.profileId,target.profileId),isNotNull(inspirations.category)))
        .groupBy(inspirations.category).orderBy(desc(sql`count(*)`),asc(inspirations.category)):undefined);

    /**
     * HOW MANY THERE ARE, WHICH IS NOT HOW MANY WERE SENT.
     *
     * A client that follows the cursor still stops somewhere — the web field
     * stops at ten pages, deliberately, so that one very old account cannot
     * stall the world's first paint. Until this existed there was no way for
     * it to know it had stopped short, so the count under the door read the
     * length of what had arrived: at two and a half thousand memories the
     * product said it held two thousand and said nothing about the rest.
     *
     * An archive that quietly understates itself is the worst direction for
     * this failure to run in — the person has every reason to read it as
     * memories lost. So the size of the archive is served as a fact about the
     * archive, and the surface decides how to say it.
     *
     * Cheap: `inspirations_profile_created_idx` leads with `profile_id`, so
     * the unsearched case is an index-only scan.
     */
    /* ON THE FIRST PAGE ONLY. The web field follows the cursor through up to
       ten pages per pour, and counting on every one of them is ten identical
       answers to a question that was answered before the walk began — the
       count runs over `contentFilters`, which the cursor never enters, so no
       later page can change it. A follower that wants the total has it from
       page one; a page asked for with a cursor is by definition not the first.
       This matters because the route was fast before the total existed, and
       an addition has no business taxing a walk that predates it. */
    const total: number | undefined=page&&first?Number(rows[0]?.total??0):totals?Number(totals[0]?.total??rows.length):undefined;
    /* WHEN WORDS FAIL, MEANING (journeys audit, item 8): a first page of a
       plain search with too few word matches adds the saves nearest the
       query in meaning, after the word matches and marked as such
       (`meaning`), so the page says what they are. `total` stays the word
       count; the cursor stays the words' own. */
    const last = rows.length === limit ? rows[rows.length - 1] : undefined;
    /* The words that are looked for, beside any time that was named. */
    const looked = query.data.when ? query.data.beside : search;
    let meaning: string[] = [];
    /* A time and a word that found something is an answer; near in meaning is for one that did not. */
    if (mayAskMeaning && rows.length < (query.data.when ? 1 : MEANING_FALLBACK.belowWordMatches)) {
      meaning = await findByMeaning(db, { profileId: target.profileId, accountId: session.account.id, query: looked!,
        exclude: rows.map(row => row.id), client: meaningClient, policy });
    }
    /* The pictures and links a row leads with: one read shared with the saves
       a top-of-mind entry rests on (`loadAttachmentSummaries`). Read beside
       the rows meaning found, which name the same ids. */
    const ids = [...rows.map((row) => row.id), ...meaning];
    const [found, summaryByInspiration, reflectionCountRows] = await together(
      () => meaning.length ? db.select({ ...selection, total: sql<number | null>`NULL`, found: sql<number | null>`NULL` }).from(inspirations)
          .leftJoin(inspirationRevisions, and(eq(inspirationRevisions.profileId, inspirations.profileId), eq(inspirationRevisions.inspirationId, inspirations.id)))
          .where(and(eq(inspirations.profileId, target.profileId), inArray(inspirations.id, meaning))) : [],
      () => ids.length ? loadAttachmentSummaries(db, target.profileId, ids) : new Map<string, AttachmentSummaryEntry[]>(),
      () => ids.length ? db
              .select({
                inspirationId: reflections.inspirationId,
                count: sql<number>`cast(count(*) as int)`,
              })
              .from(reflections)
              .where(
                and(
                  eq(reflections.profileId, target.profileId),
                  inArray(reflections.inspirationId, ids),
                  eq(reflections.skipped, false),
                  isNotNull(reflections.answer),
                ),
              )
              .groupBy(reflections.inspirationId) : []);
    const heardIn = (row: { spoken: string | null }) => row.spoken && looked ? whereFound(row.spoken, looked) : null;
    const byId = new Map(found.map(row => [row.id, row]));
    meaning = meaning.filter(id => byId.has(id));
    rows.push(...meaning.map(id => byId.get(id)!) as typeof rows);

    const reflectionCounts = new Map(
      reflectionCountRows.map((row) => [row.inspirationId, Number(row.count)]),
    );

    return c.json(
      {
        inspirations: rows.map((row) => ({
          ...serializeInspirationSummary(row, {
            attachments: summaryByInspiration.get(row.id) ?? [],
            reflectionCount: reflectionCounts.get(row.id) ?? 0,
          }),
          ...(row.found === FOUND.time ? { foundBy: "time" as const } : row.found === FOUND.words ? { foundBy: "words" as const } : {}),
          ...(row.fromProgram ? { fromProgram: row.fromProgram } : {}),
          ...(heardIn(row) ? { heard: heardIn(row) } : {}),
        })),
        ...(total !== undefined ? { total } : {}),
        ...(categoryRows ? { categories: categoryRows.map(row => row.category!).filter(Boolean) } : {}),
        ...(last ? { nextCursor: encodeCursor(last) } : {}),
        ...(meaning.length ? { meaning } : {}),
      },
      200,
    );
  });

  /**
   * GET /api/inspirations/:id
   *
   * The whole capture: its text, what was attached (with whatever enrichment
   * has been derived from it), and the reflections written on it.
   */
  routes.get("/:id", async (c) => {
    const idCheck = uuidSchema.safeParse(c.req.param("id"));
    if (!idCheck.success) {
      return c.json({ error: "Invalid inspiration id" }, 400);
    }

    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) {
      return c.json(
        { error: "Invalid query", details: validationDetails(query.error) },
        400,
      );
    }

    const session = c.get("session");
    const db = getDatabase();
    const target = await resolveTargetProfile(db, session, query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);

    return db.transaction(async tx => {
    const db=tx,id=idCheck.data;
    /* One snapshot in one trip. Each read names the owner itself; nothing is
       returned unless the first says this person holds it. */
    const [,[row],attachmentRows,reflectionRows,conversationOrigin]=await together(
      ()=>db.setTransaction({isolationLevel:'repeatable read',accessMode:'read only'}),
      ()=>db
      .select({...inspirationSelection,fromProgram:savedFromProgram(target.profileId,onTheirOwn(session,target.profileId)&&cohortsAvailable()),materialRevision:inspirationRevisions.personalRevision,mayShow:notTender(),mayRecall:clearOfTender()})
      .from(inspirations)
      .leftJoin(inspirationRevisions,and(eq(inspirationRevisions.inspirationId,inspirations.id),eq(inspirationRevisions.profileId,inspirations.profileId)))
      .where(
        and(
          eq(inspirations.id, id),
          eq(inspirations.profileId, target.profileId),
        ),
      )
      .limit(1),
      ()=>db
        .select(attachmentSelection)
        .from(attachments)
        .where(
          and(
            eq(attachments.inspirationId, id),
            eq(attachments.profileId, target.profileId),
          ),
        )
        .orderBy(asc(attachments.createdAt), asc(attachments.id)),
      ()=>db
        .select(reflectionSelection)
        .from(reflections)
        .where(
          and(
            eq(reflections.inspirationId, id),
            eq(reflections.profileId, target.profileId),
          ),
        )
        .orderBy(asc(reflections.createdAt), asc(reflections.id)),
      ()=>readConversationOrigin(db,target.profileId,id));
    if (!row) return c.json({ error: "Inspiration not found" }, 404);

    return c.json(
      {
        inspiration: {materialRevision:row.materialRevision?.toString()??null,...serializeInspirationDetail(row, {
          attachments: attachmentRows.map(serializeAttachment),
          reflections: reflectionRows,
        }),conversationOrigin,...(row.fromProgram?{fromProgram:row.fromProgram}:{}),
          /* Whether WAKA may say it back to them by itself on another day: a reader said no of these very words (`tender.ts`). Told to the person's own page only, never why. */
          ...(onTheirOwn(session,target.profileId)?{mayRecall:row.mayRecall===true}:{}),
          /* Whether it is among the rows THEY may press for a picture (`fit-to-show.ts`). They press it, so one nobody has judged goes by the lists; one judged to speak of what WAKA leaves alone is not offered (`tender.ts`). Read by the picture and shown nowhere. */
          fitToShow:row.mayShow===true&&fitToShow({text:row.text,answers:[...reflectionRows.map(one=>one.answer),...attachmentRows.map(one=>one.transcriptCorrection)],readings:attachmentRows.map(one=>one.type==='image'?one.enrichmentText:null)})},
      },
      200,
    );
    });
  });
}
