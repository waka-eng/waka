/**
 * `/api/principles` — layer 4: how the profile chooses.
 *
 *   GET    /api/principles           the ranked set (?profile= under the matrix)
 *   GET    /api/principles.md        the canonical machine rendering (same matrix)
 *   POST   /api/principles           declare — routed internally, never refused
 *   PATCH  /api/principles/:id       edit a statement (locks it)
 *   DELETE /api/principles/:id       remove one
 *   POST   /api/principles/reorder   the owner's order — sticky against generation
 *
 * There is deliberately NO refresh endpoint: generation belongs to the
 * nightly cron alone (owner decision; a source-scan test enforces it).
 *
 * Declarations are routed, never refused: validation (context, directive,
 * completion) runs internally, and words that are really a rule or a goal are
 * kept as an inspiration — where they already belong, as evidence. The
 * response states what was created; no test verdict travels with it.
 *
 * When the tests cannot RUN, that is not a routing outcome and is not
 * reported as one: POST answers 503 `retryable` and writes nothing, so an
 * outage can never be mistaken — by a person or by a later screen — for a
 * judgment that their words were not a principle.
 *
 * The matrix: curation is owner-side (the human session, who is admin of
 * every profile in the account; an agent session only on its own profile).
 * An agent session READS its human's principles — the conditioning use case —
 * but never writes them: principles are curation, and capture does not
 * extend to curation.
 */

import { safeErrorDiagnostic } from '../lib/error-diagnostics.js';
import { recordConsultation } from "../lib/consultations.js";
import { and, asc, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { personalPrincipleReadable, personalPrincipleShown, personalPrincipleSupportCurrent, personalSignalReadable } from '../lib/personal-output.js';
import { isRefused, saidNo } from '../lib/said-no.js';
import { signalRefused } from '../lib/signal-refusal.js';
import { contestOnConfirmation, isPrincipleProposed, principleProposed } from '../lib/principle-proposal.js';
import { directFirstPrincipleCitationCurrent, directFirstPrincipleSourceMatches, isDirectFirstPrinciple, ownWords } from '../lib/first-principle-evidence.js';
import { citationBodyCurrent, citationStatementCurrent, evidenceSupportCurrent } from '../lib/signal-support-state.js';
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import {
  inspirations,
  feedback,
  profiles,
  type Principle,
  principles,
  principleSignals,
  principleStatements,
  principleTypeValues,
  signals,
} from "../db/index.js";
import { PRINCIPLE_DECLARATION_QUOTA, reserveAccountAction, type AccountActionVerdict } from "../lib/account-action-limit.js";
import { getDb } from "../lib/db.js";
import { feedbackWordingCurrent } from '../lib/feedback-revisions.js';
import type { DeclarationRoute } from "../lib/model-provider.js";
import { requireAuth, humanSessionsOnly, type AuthEnv } from "../lib/middleware.js";
import {
  revertPrincipleStatement,
  writePrincipleStatementChain,
} from "../lib/statement-chains.js";
import {
  getDefaultModelProvider,
  type ModelProvider,
} from "../lib/model-provider.js";
import { PRINCIPLE_OVER_MAX_CHARS } from "../lib/principle-quality.js";
import { forgetPrincipleOpenings, principleOpenings } from "../lib/chat-openings.js";
import { unsharePrincipleEverywhere } from "../lib/cohort-principles.js";
import {
  PRINCIPLE_MAX_STATEMENT_LENGTH,
  PRINCIPLE_MIN_SIGNALS,
  refreshPrinciplesForProfile,
} from "../lib/principle-generation.js";
import { normalizeSupportedLocale } from "../lib/locales.js";
import { validationDetails } from "../lib/validation.js";
import { loadProfileTarget, resolveProfileScope } from "./signals.js";
import { loadPrincipleStatus, requestPrincipleRefresh } from "../lib/principle-status.js";
import { linkTitle, quotedText } from "../lib/quoted-save.js";
import { litGroup, type LitSource, type LitSpan } from "../lib/shared-words.js";

type WakaDb = ReturnType<typeof getDb>;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const scopeQuerySchema = z
  .object({ profile: z.string().uuid("profile must be a uuid").optional() })
  .strict();

/** The person's own screen also asks for what is still asked of them. */
const listQuerySchema = scopeQuerySchema.extend({ proposed: z.literal("1").optional() }).strict();

const principleParamsSchema = z.object({
  principleId: z.string().uuid("principleId must be a uuid"),
});

const declareSchema = z
  .object({
    statement: z
      .string()
      .trim()
      .min(1, "statement is required")
      .max(PRINCIPLE_MAX_STATEMENT_LENGTH, "statement is too long"),
  })
  .strict();

/* WHAT IT IS CHOSEN OVER, IN THEIR OWN WORDS (principles-find-people, phase
   4). Optional beside a sentence the person is writing themselves. Absent:
   the caller said nothing about it. Empty or null: they hold it over nothing
   they care to name. It is never checked against anything, never judged by a
   model and never written by WAKA: only its length is bounded, by the same
   bound the gate puts on a minted option. */
const editSchema = declareSchema.extend({expectedStatementRevision:z.string().regex(/^[1-9][0-9]{0,18}$/).optional(),
  chosenOver:z.string().trim().max(PRINCIPLE_OVER_MAX_CHARS,"chosenOver is too long").nullable().optional()});

const MAX_PRINCIPLES_PER_PROFILE = 100;
const MAX_REORDER_PRINCIPLES = 200;

const reorderSchema = z
  .object({
    order: z.array(z.string().uuid()).min(1, "order cannot be empty").max(MAX_REORDER_PRINCIPLES, "Too many principles to reorder"),
  })
  .strict();

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export interface PrincipleView {
  id: string;
  statement: string;
  statementRevision?: string;
  type: (typeof principleTypeValues)[number];
  state: "held" | "aspirational" | "contested";
  origin: "minted" | "declared";
  rank: number;
  locked: boolean;
  /** Previously demonstrated support was withdrawn; human wording remains. */
  unsupported?: boolean;
  supportChanged?: boolean;
  heldSince: string | null;
  conflictsWithId: string | null;
  /** `examples[].lit` (`lib/shared-words.ts`, lead 2026-12-27): spans of that
      example's `text`, as JavaScript string indices. The person's own words
      the signal quoted from the save, when they stand verbatim in `text`
      (`litFrom` 'quote'), and the content words it shares with another
      example under this principle ('overlap'). Absent when neither is there. */
  citedSignals: Array<{ id: string; statement: string; examples?: Array<{ text: string; createdAt: string; inspirationId?: string; did?: boolean; lit?: LitSpan[]; litFrom?: LitSource }>; reviewExamples?: Array<{answerId:string;sessionId:string;preview:string;createdAt:string}> }>;
  createdAt: string;
  /** What the statement is chosen over and its exception, as the mint
      stored them. Only on the person's own list read (`tradeoff`); absent
      from every other serve, and never in the context pack. */
  chosenOver?: string | null;
  unlessWhen?: string | null;
  /** True when the person typed `chosenOver` themselves (phase 4), false
      when the mint grounded it in their saves. Served only with it. */
  chosenOverByOwner?: boolean;
  disputeId?: string | null;
  /** "Is this you?" has not been answered (principle-proposal.ts). Only ever
   * true on a list read with `proposed`; absent from every other serve. */
  proposed?: boolean;
  /** What the person might ask next about it, written ahead, and the chat that
      already stands on it (`principleOpenings`). Added by the list route to the
      owner's own human session alone; no other serve has them. */
  asks?: string[];
  chatId?: string;
}

/**
 * `proposed` adds the sentences still asked of the person. Only the person's
 * own screen passes it (`GET /api/principles?proposed=1` on a human session);
 * every other caller gets what they hold and nothing else.
 */
export async function loadPrincipleViews(db: WakaDb, profileId: string, options: { proposed?: boolean; tradeoff?: boolean } = {}): Promise<PrincipleView[]> {
  // One statement owns wording, support, verdict and examples. Besides saving
  // round trips, this cannot stamp old wording with newer citations.
  // Personal and agent profiles only (group_id IS NULL). A room mind's
  // principles were served by the room engine's predicates, retired with it;
  // a mind never resolves through this scope, and is refused here regardless.
  const support=sql<boolean>`(${profiles.groupId} IS NULL AND ${personalPrincipleSupportCurrent(profileId,PRINCIPLE_MIN_SIGNALS)})`;
  const readable=sql<boolean>`(${profiles.groupId} IS NULL AND ${options.proposed?personalPrincipleShown(profileId,PRINCIPLE_MIN_SIGNALS):personalPrincipleReadable(profileId,PRINCIPLE_MIN_SIGNALS)})`;
  const direct=isDirectFirstPrinciple();
  type Citation={id:string;statement:string;current:boolean|null;examples:Array<{text:string;createdAt:string;inspirationId:string;did?:boolean;quote?:string|null;title?:string|null}>;
    reviewExamples:Array<{answerId:string;sessionId:string;preview:string;createdAt:string}>};
  const rows=await db.select({...getTableColumns(principles),supportCurrent:support,proposed:principleProposed(),
    disputeId:sql<string|null>`(SELECT CASE WHEN ${feedback.value}='not_true' THEN ${feedback.id} END
      FROM ${feedback} WHERE ${feedback.profileId}=${profileId}::uuid AND ${feedback.targetType}='principle'
        AND ${feedback.targetId}=${principles.id} AND ${feedbackWordingCurrent()}
      ORDER BY ${feedback.createdAt} DESC,${feedback.id} DESC LIMIT 1)`,
    citations:sql<Citation[]>`COALESCE((SELECT jsonb_agg(c) FROM (
      SELECT ${signals.id} AS id,${signals.statement} AS statement,
        (${citationStatementCurrent('principle_signals')} AND
          ${personalSignalReadable(profileId)} AND NOT ${signalRefused()}
          AND (NOT ${direct} OR ${directFirstPrincipleCitationCurrent(profileId)})
          AND ${citationBodyCurrent('principle_signals','principles','principle_statement_revision','statement_revision')}) AS current,
        COALESCE((SELECT jsonb_agg(x) FROM (
          SELECT left(${ownWords('i')},240) AS text,i.created_at AS "createdAt",i.id AS "inspirationId",
            ${linkTitle('i')} AS title,
            /* Their own words the signal quoted, verified when stored: what
               may be lit in this example. Never sent as it is. */
            CASE WHEN e.quote_source='own' THEN e.quote END AS quote,
            /* A save that records what they did is the strongest reason a
               rule can show (save-stance.ts): it leads, never labeled. */
            EXISTS (SELECT 1 FROM save_reactions r WHERE r.profile_id=i.profile_id AND r.inspiration_id=i.id AND r.stance='did') AS did
          FROM signal_evidence e JOIN inspirations i ON i.id=e.inspiration_id AND i.profile_id=e.owner_profile_id
          WHERE e.profile_id=${profileId}::uuid AND i.profile_id=${profileId}::uuid
            AND e.signal_id=${signals.id} AND ${evidenceSupportCurrent('e')}
            AND (NOT ${direct} OR ${directFirstPrincipleSourceMatches(sql`e.signal_id`,sql`i.id`,sql`i.profile_id`)})
          ORDER BY did DESC,i.created_at DESC,i.id LIMIT 2
        ) x),'[]'::jsonb) AS examples,
        COALESCE((SELECT jsonb_agg(x) FROM (
          SELECT a.id AS "answerId",a.session_id AS "sessionId",
            CASE WHEN length(a.answer)>240 THEN left(a.answer,237)||'…' ELSE a.answer END AS preview,a.created_at AS "createdAt"
          FROM signal_review_evidence e JOIN review_answers a ON a.profile_id=e.profile_id AND a.id=e.answer_id
          WHERE e.profile_id=${profileId}::uuid AND e.signal_id=${signals.id} AND NOT ${direct}
            AND review_evidence_current(e.profile_id,e.signal_id,e.answer_id)
          ORDER BY a.created_at DESC,a.id LIMIT 2
        ) x),'[]'::jsonb) AS "reviewExamples"
      FROM ${principleSignals} JOIN ${signals} ON ${signals.id}=${principleSignals.signalId}
      WHERE ${principleSignals.principleId}=${principles.id}
    ) c),'[]'::jsonb)`,
  }).from(principles).innerJoin(profiles,eq(profiles.id,principles.profileId))
    .where(and(eq(principles.profileId,profileId),readable)).orderBy(asc(principles.rank));
  /* One still asked of them is not asked once they said no to it, or put it right, under another name. */
  const no=rows.some(row=>row.proposed)?await saidNo(db,profileId):[];
  return rows.filter(row=>!row.proposed||!isRefused(row.statement,no)).map(row=>{
    const changed=row.citations.some(c=>c.current!==true);
    /* What is lit, over every example this principle shows, each save once. */
    for(const c of row.citations)for(const x of c.examples)x.text=quotedText(x.text??'',x.title);
    const shown=changed?[]:row.citations.flatMap(c=>c.examples);
    const lit=litGroup(shown.map(x=>({displayed:x.text??'',quote:x.quote??null})));
    const litOf=(x:(typeof shown)[number])=>{const found=lit[shown.indexOf(x)];return found?.from?{lit:found.lit,litFrom:found.from}:{};};
    return {
      id:row.id,statement:row.statement,statementRevision:row.statementRevision.toString(),
      type:row.type,state:row.state,origin:row.origin,rank:row.rank,locked:row.lockedAt!==null,
      unsupported:row.unsupportedAt!=null,supportChanged:changed||(!row.supportCurrent&&row.heldSince!==null),
      heldSince:row.heldSince?.toISOString()??null,conflictsWithId:row.conflictsWithId,
      citedSignals:(changed?[]:row.citations).map(c=>({id:c.id,statement:c.statement,
        examples:c.examples.map(full=>{const {did,quote:_quote,title:_title,...x}=full;
          return {...x,createdAt:new Date(x.createdAt).toISOString(),...(did?{did:true}:{}),...litOf(full)};}),
        reviewExamples:c.reviewExamples.map(x=>({...x,createdAt:new Date(x.createdAt).toISOString()}))})),
      createdAt:row.createdAt.toISOString(),disputeId:row.disputeId,
      ...(options.tradeoff?{chosenOver:row.chosenOver,unlessWhen:row.unlessWhen,chosenOverByOwner:row.chosenOverByOwner}:{}),
      ...(row.proposed?{proposed:true}:{}),
    };
  });
}

/** Undo exactly the selected user verdict, preserving model-detected conflicts. */
export async function undoPrincipleDispute(db: WakaDb, profileId: string, principleId: string, disputeId: string) {
  return db.transaction(async (tx) => {
    const [principle] = await tx.select().from(principles)
      .where(and(eq(principles.id, principleId), eq(principles.profileId, profileId))).for("update").limit(1);
    if (!principle) return false;
    const predicate = and(eq(feedback.profileId, profileId), eq(feedback.targetType, "principle"), eq(feedback.targetId, principleId));
    const [latest] = await tx.select().from(feedback).where(predicate)
      .orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(1);
    if (latest?.id !== disputeId || latest.value !== "not_true") return true;
    await tx.delete(feedback).where(and(predicate, eq(feedback.id, disputeId)));
    const [previous] = await tx.select().from(feedback).where(and(predicate, feedbackWordingCurrent()))
      .orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(1);
    /* A sentence still asked of them only remembers what it was judged
       against; it is contested by nothing until it is answered. */
    const state = (principle.conflictsWithId && !isPrincipleProposed(principle)) || previous?.value === "not_true" ? "contested"
      : principle.unsupportedAt !== null || (principle.origin === "declared" && !principle.heldSince) ? "aspirational" : "held";
    await tx.update(principles).set({ state, updatedAt: new Date() })
      .where(and(eq(principles.id, principleId), eq(principles.profileId, profileId)));
    return true;
  });
}

/**
 * The canonical machine rendering — ONE deterministic markdown document,
 * byte-identical for every consumer. The preamble IS the consumption
 * contract; ids are stable short handles for citing; contested pairs name
 * each other; the trailing line pins the generation stamp to day precision
 * so two same-day renders of the same set are the same bytes.
 */
export function renderPrinciplesMarkdown(
  profile: { name: string; type: "human" | "agent" },
  views: PrincipleView[],
  renderedAt: Date,
): string {
  const shortId = (id: string) => `p-${id.slice(0, 8)}`;
  const lines: string[] = [];
  lines.push(`# Principles — ${profile.name} (${profile.type} profile)`);
  lines.push("");
  lines.push("> This document bounds decisions made on this person's behalf.");
  lines.push("> Principles constrain and veto; they do not pick answers — reason");
  lines.push("> freely inside them. One written as \"X over Y\" is the exception:");
  lines.push("> when both options are in play, it picks X. When two conflict, the");
  lines.push("> higher-ranked wins.");
  lines.push("> Cite principle ids in any decision that leaned on them.");
  lines.push("> States: held = demonstrated by this person's history.");
  lines.push("> aspirational = declared in their own words, not yet demonstrated —");
  lines.push("> still binding as their word. contested = under review; rank decides");
  lines.push("> meanwhile.");
  lines.push("> Under a principle, \"From these saves\" lists what it rests on: the");
  lines.push("> reason behind the rule, in the person's own saved words.");
  lines.push("");
  if (views.length === 0) {
    lines.push("No principles yet. They are earned from history, or declared.");
  }
  for (const view of views) {
    const marker =
      view.state === "contested" && view.conflictsWithId
        ? `contested, in tension with ${shortId(view.conflictsWithId)}`
        : view.supportChanged && !view.unsupported ? `${view.state}; current support unconfirmed` : view.state;
    lines.push(`${view.rank}. \`${shortId(view.id)}\` (${marker}) — ${view.statement}`);
    /* THE SAVES BEHIND IT (founder, 2026-11-26, agent to agent): an agent
       gets the reason with the rule, not a bare label. Up to four distinct
       saves, newest first, by their full id (for waka_get_inspiration), the
       day saved and their own words, cut short. Never when support changed. */
    const saves = new Map<string, { text: string; createdAt: string; did?: boolean }>();
    for (const cited of view.citedSignals) for (const example of cited.examples ?? []) {
      if (example.inspirationId && !saves.has(example.inspirationId)) saves.set(example.inspirationId, example);
    }
    /* What they did leads, then newest (save-stance.ts); never labeled. */
    const newest = [...saves].sort((a, b) => Number(Boolean(b[1].did)) - Number(Boolean(a[1].did))
      || b[1].createdAt.localeCompare(a[1].createdAt) || a[0].localeCompare(b[0])).slice(0, 4);
    if (newest.length) {
      lines.push("   From these saves:");
      for (const [id, save] of newest) {
        const words = save.text.replace(/\s+/g, " ").trim();
        lines.push(`   - ${save.createdAt.slice(0, 10)} \`${id}\` “${words.length > 200 ? `${words.slice(0, 199)}…` : words}”`);
      }
    }
    if (view.unsupported) {
      lines.push("   Supporting evidence has been withdrawn. Preserve the owner's wording; do not describe it as demonstrated by their history or as rejected by them.");
    } else if (view.supportChanged) {
      lines.push("   Current support is not confirmed. Preserve the owner's wording; do not treat the earlier citations as current proof.");
    }
  }
  lines.push("");
  lines.push(
    `— ${views.length} principle${views.length === 1 ? "" : "s"} · generated from patterns · this rendering ${renderedAt.toISOString().slice(0, 10)}`,
  );
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export interface PrincipleRouteDependencies {
  getDatabase?: typeof getDb;
  getModelProvider?: () => Promise<ModelProvider>;
  loadProfile?: typeof loadProfileTarget;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  reserveDeclaration?: (db: WakaDb, accountId: string) => Promise<AccountActionVerdict>;
}

export function createPrincipleRoutes(deps: PrincipleRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const getProvider = deps.getModelProvider ?? getDefaultModelProvider;
  const loadProfile = deps.loadProfile ?? loadProfileTarget;
  const reserveDeclaration = deps.reserveDeclaration ?? ((db, accountId) => reserveAccountAction(db, accountId, "principles_declare", PRINCIPLE_DECLARATION_QUOTA));

  routes.use("*", deps.authMiddleware ?? requireAuth);

  /* WHO IS SHOWN A QUESTION. Only the person at their own app: a human
     session that is not a key in a config file. An agent session, a keeper
     key and the MCP client read what the person holds, whatever they send. */
  const asksThePerson = (c: Parameters<MiddlewareHandler<AuthEnv>>[0], proposed: unknown) => {
    const session = c.get("session");
    return proposed === "1" && session.profile.type === "human" && !session.keyScoped;
  };

  const resolveRead = async (c: Parameters<MiddlewareHandler<AuthEnv>>[0], schema: typeof scopeQuerySchema | typeof listQuerySchema = scopeQuerySchema) => {
    const parsed = schema.safeParse(c.req.query());
    if (!parsed.success) return { error: c.json({ error: "Invalid query" }, 400 as const) };
    const scope = await resolveProfileScope(
      getDatabase(),
      c.get("session"),
      parsed.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return { error: c.json(scope.body, scope.status) };
    /* The stored trade-off goes to the person at their own app and to
       nobody else: the same test as a question, whatever the query says. */
    const session = c.get("session");
    return { profileId: scope.profileId, proposed: asksThePerson(c, (parsed.data as { proposed?: string }).proposed),
      tradeoff: session.profile.type === "human" && !session.keyScoped && scope.profileId === session.profile.id };
  };

  routes.get("/", async (c) => {
    const resolved = await resolveRead(c, listQuerySchema);
    if ("error" in resolved) return resolved.error;
    const db = getDatabase();
    const views = await loadPrincipleViews(db, resolved.profileId, { proposed: resolved.proposed, tradeoff: resolved.tradeoff });
    /* the read side answers for itself: the JSON list is the serve the MCP
       client actually reads, so it is on the record like the rendering */
    await recordConsultation(db, {
      profileId: resolved.profileId,
      session: c.get("session"),
      surface: "principles",
    });
    /* The same door as the trade-off: the person, at their own app, on their own profile. */
    const ahead = resolved.tradeoff ? await principleOpenings(db, resolved.profileId, views) : null;
    return c.json({ principles: ahead ? views.map((view) => ({ ...view, ...ahead.get(view.id) })) : views });
  });

  routes.get("/status", async (c) => {
    const resolved = await resolveRead(c);
    if ("error" in resolved) return resolved.error;
    return c.json({ status: await loadPrincipleStatus(getDatabase(), resolved.profileId) });
  });

  routes.get('/:principleId/statements',humanSessionsOnly,async c=>{
    c.header('Cache-Control','private, no-store');
    const id=z.string().uuid().safeParse(c.req.param('principleId'));
    if(!id.success)return c.json({error:'Invalid principle'},400);
    const resolved=await resolveRead(c);if('error' in resolved)return resolved.error;
    const result=await getDatabase().transaction(async tx=>{
      const [owned]=await tx.select({statement:principles.statement}).from(principles)
        .innerJoin(profiles,eq(profiles.id,principles.profileId))
        .where(and(eq(principles.id,id.data),eq(principles.profileId,resolved.profileId),eq(profiles.accountId,c.get('session').account.id)));
      if(!owned)return null;
      const rows=await tx.select({id:principleStatements.id,statement:principleStatements.statement,createdAt:principleStatements.createdAt,supersededAt:principleStatements.supersededAt,supersededById:principleStatements.supersededById})
        .from(principleStatements).where(and(eq(principleStatements.profileId,resolved.profileId),eq(principleStatements.principleId,id.data)))
        .orderBy(sql`(${principleStatements.supersededAt} IS NULL) DESC`,desc(principleStatements.supersededAt),desc(principleStatements.createdAt),desc(principleStatements.id)).limit(50);
      const currentStatementId=rows.find(row=>row.supersededAt===null&&row.statement===owned.statement)?.id??null;
      return {profileId:resolved.profileId,principleId:id.data,currentStatementId,previousStatementId:currentStatementId?rows.find(row=>row.id!==currentStatementId&&row.supersededById===currentStatementId)?.id??null:null,
        statements:rows.map(row=>({id:row.id,statement:row.statement,createdAt:row.createdAt.toISOString()}))};
    },{isolationLevel:'repeatable read',accessMode:'read only'});
    return result?c.json(result):c.json({error:'Principle not found'},404);
  });

  routes.post("/refresh", async (c) => {
    // Generation may only be requested for the session's own profile.
    const profileId = c.get("session").profile.id;
    const status = await requestPrincipleRefresh(getDatabase(), profileId, c.req.query("retry") === "1");
    return c.json({ status }, 202);
  });

  routes.delete("/:principleId/disputes/:disputeId", async (c) => {
    const params = z.object({ principleId: z.string().uuid(), disputeId: z.string().uuid() }).safeParse(c.req.param());
    if (!params.success) return c.json({ error: "Invalid dispute" }, 400);
    const query = scopeQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const scope = await resolveProfileScope(getDatabase(), c.get("session"), query.data.profile, "write", loadProfile);
    if (!scope.ok) return c.json(scope.body, scope.status);
    const undone = await undoPrincipleDispute(getDatabase(), scope.profileId, params.data.principleId, params.data.disputeId);
    return undone ? c.json({ ok: true }) : c.json({ error: "Principle not found" }, 404);
  });

  /**
   * Declare. Curation is owner-side: the session writes only into its own
   * profile (the human session may also curate its agents' profiles — the
   * admin half of the matrix — via ?profile=).
   */
  routes.post("/", async (c) => {
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const rawBody = await c.req.json().catch(() => null);
    const parsed = declareSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid declaration", details: validationDetails(parsed.error) },
        400,
      );
    }

    const session = c.get("session");
    const quota = await reserveDeclaration(db, session.account.id);
    if (!quota.allowed) {
      c.header("Retry-After", String(quota.retryAfter));
      return c.json({ error: "Too many declarations right now. Please try again later.", retryAfter: quota.retryAfter }, 429);
    }
    /* Internal routing — the tests run, the outcome is a destination, and no
       verdict travels back with the response.

       WHAT THIS USED TO DO, AND WHY IT WAS WRONG. It ended
       `.catch(() => ({ route: "inspiration" }))`. Every failure of the
       provider — a missing key, a rate limit, a timeout, a malformed
       response — became the same row and the same 201 as a considered
       rejection. A person told WAKA how they choose, WAKA said nothing, and
       their words were filed as a note. Nothing distinguished that from a
       judgment, so no screen built later could distinguish it either.

       The product rule is that no REFUSAL is ever shown. It is not that
       nothing is ever said. "We could not consider this yet" is the other
       sentence, and it is the honest one when the judge never sat. The
       statement is not written anywhere on this path: a declaration the
       person can send again is better than a note they did not ask for. */
    let route: DeclarationRoute;
    try {
      /* Inside, because a missing key fails HERE: outside, it was a 500. */
      const provider = await getProvider();
      route = await provider.routeDeclaration({
        preferredLocale: normalizeSupportedLocale(session.profile.preferredLocale),
        statement: parsed.data.statement,
      });
    } catch (err) {
      console.warn("[principles] declaration could not be routed", safeErrorDiagnostic(err));
      return c.json(
        {
          error: "Not considered yet",
          /* The client's cue to offer the words back rather than report a
             verdict. Named as a state, not as a reason — the reason is an
             infrastructure detail and is nobody's business on this side. */
          retryable: true,
        },
        503,
      );
    }

    if (route.route === "inspiration") {
      const [row] = await db
        .insert(inspirations)
        .values({
          profileId: scope.profileId,
          text: parsed.data.statement,
          kind: "note",
          source: "app",
        })
        .returning({ id: inspirations.id });
      return c.json({ created: "inspiration", inspirationId: row!.id }, 201);
    }

    const created = await db.transaction(async (tx) => {
      // Serialize a declaration with the first generated Principle before
      // taking a rank or history row.
      await tx.execute(sql`SELECT profile_id FROM generation_revisions
        WHERE profile_id=${scope.profileId}::uuid FOR UPDATE`);
      const ranks = await tx
        .select({ rank: principles.rank })
        .from(principles)
        .where(eq(principles.profileId, scope.profileId));
      if (ranks.length >= MAX_PRINCIPLES_PER_PROFILE) {
        return null;
      }
      const nextRank = ranks.length === 0 ? 1 : Math.max(...ranks.map((r) => r.rank)) + 1;
      const [row] = await tx
        .insert(principles)
        .values({
          profileId: scope.profileId,
          statement: parsed.data.statement,
          type: route.type,
          state: "aspirational",
          origin: "declared",
          rank: nextRank,
          // The owner's words, locked from birth.
          lockedAt: new Date(),
        })
        .returning();
      // Chained from birth too — as the owner's words, so revert has
      // nothing machine-side to reach for on a declaration, by design.
      await writePrincipleStatementChain(tx, {
        profileId: scope.profileId,
        principleId: row!.id,
        statement: parsed.data.statement,
        reason: "declared",
      });
      return row!;
    });
    if (!created) {
      return c.json({ error: `You can keep up to ${MAX_PRINCIPLES_PER_PROFILE} principles.` }, 409);
    }
    const [view] = await loadPrincipleViews(db, scope.profileId).then((views) =>
      views.filter((v) => v.id === created.id),
    );
    return c.json({ created: "principle", principle: view }, 201);
  });

  routes.patch("/:principleId", async (c) => {
    const params = principleParamsSchema.safeParse(c.req.param());
    if (!params.success) return c.json({ error: "Principle not found" }, 404);
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) return c.json({ error: "Invalid query" }, 400);
    const rawBody = await c.req.json().catch(() => null);
    const parsed = editSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid edit", details: validationDetails(parsed.error) }, 400);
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

    /* The edit joins the statement chain, and the sentence it replaces is
       seeded first when the machine was still its author (unlocked) and
       nothing recorded it yet — the machine's original survives the very
       edit that would have destroyed it (no-quiet-corners Phase 2). */
    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const [before] = await tx
        .select({ statement: principles.statement, lockedAt: principles.lockedAt,statementRevision:principles.statementRevision,
          state: principles.state, proposed: principleProposed(), chosenOver: principles.chosenOver, chosenOverByOwner: principles.chosenOverByOwner })
        .from(principles)
        .where(
          and(
            eq(principles.id, params.data.principleId),
            eq(principles.profileId, scope.profileId),
          ),
        )
        .limit(1).for('update');
      if (!before) return 'missing';
      const expected=parsed.data.expectedStatementRevision?BigInt(parsed.data.expectedStatementRevision):null;
      /* Their own option beside their own words: what they typed, or
         nothing. `undefined` is a caller that did not speak of it. */
      const ownOver=parsed.data.chosenOver===undefined?undefined:parsed.data.chosenOver||null;
      const sameWords=before.statement===parsed.data.statement&&before.lockedAt!==null;
      /* The sentence is already theirs and unchanged: only what it is chosen
         over can differ. That is not a new wording, so the chain, the lock
         and the revision stay as they are. A replayed save changes nothing. */
      const overOnly=sameWords&&ownOver!==undefined&&(ownOver!==before.chosenOver||(ownOver!==null&&!before.chosenOverByOwner));
      if(expected!==null&&before.statementRevision!==expected){
        if(before.statementRevision===expected+1n&&sameWords&&!overOnly)return 'saved';
        return 'conflict';
      }
      if(overOnly){
        /* What crosses with a shared sentence changed: the yes was not for this. */
        await unsharePrincipleEverywhere(tx,{profileId:scope.profileId,principleId:params.data.principleId});
        await tx.update(principles).set({chosenOver:ownOver,unlessWhen:null,chosenOverByOwner:ownOver!==null,updatedAt:now})
          .where(and(eq(principles.id,params.data.principleId),eq(principles.profileId,scope.profileId)));
        return 'saved';
      }
      if(sameWords)return 'saved';

      /* A REWRITE UN-SHARES IT (principles-find-people, phase 5): the yes
         was for the old sentence. The read would refuse it by revision
         anyway; the row goes too, so nothing stale waits to come back. */
      await unsharePrincipleEverywhere(tx,{profileId:scope.profileId,principleId:params.data.principleId});
      await forgetPrincipleOpenings(tx, scope.profileId, params.data.principleId);
      await writePrincipleStatementChain(tx, {
        profileId: scope.profileId,
        principleId: params.data.principleId,
        statement: parsed.data.statement,
        reason: "edited",
        seedStatement: before.lockedAt === null ? before.statement : null,
        now,
      });
      await tx
        .update(principles)
        /* NOT QUITE, SAID IN THEIR OWN WORDS, IS A YES (founder, 2026-12-26):
           saving the edit of a sentence still asked of them makes it one
           they hold, from now. A no said first is answered by the edit too. */
        /* THE TRADE-OFF BELONGED TO THE OLD SENTENCE: the words it was
           about are gone, so it goes with them (principles-find-people,
           phase 2). Never carried onto words the person wrote, and a later
           revert does not bring it back: only a mint writes a grounded one.
           What stands beside the new words is what the person typed with
           them, marked as theirs, or nothing (phase 4). */
        .set({ statement: parsed.data.statement, lockedAt: now, updatedAt: now, chosenOver: ownOver ?? null, unlessWhen: null,
          chosenOverByOwner: Boolean(ownOver),
          ...(before.proposed ? { heldSince: now, ...(before.state === "contested" ? { state: "held" as const } : {}) } : {}) })
        .where(
          and(
            eq(principles.id, params.data.principleId),
            eq(principles.profileId, scope.profileId),
          ),
        );
      if (before.proposed) await contestOnConfirmation(tx, scope.profileId, params.data.principleId, now);
      return 'saved';
    });
    if (updated==='missing') return c.json({ error: "Principle not found" }, 404);
    if (updated==='conflict') return c.json({error:'This principle changed. Review its current wording before saving.',code:'principle_revision_conflict'},409);

    const [view] = await loadPrincipleViews(db, scope.profileId).then((views) =>
      views.filter((v) => v.id === params.data.principleId),
    );
    return c.json({ principle: view });
  });

  /**
   * The lock's third verb, at layer 4. Restores the machine's minted
   * sentence byte-for-byte from the chain and clears the lock. A declared
   * principle has no machine original — the chain holds only the owner's
   * words — and the verb says so rather than inventing one.
   */
  routes.post("/:principleId/revert", async (c) => {
    const params = principleParamsSchema.safeParse(c.req.param());
    if (!params.success) return c.json({ error: "Principle not found" }, 404);
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) return c.json({ error: "Invalid query" }, 400);

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const result = await revertPrincipleStatement(db, {
      profileId: scope.profileId,
      principleId: params.data.principleId,
    });
    if (result.outcome === "not_found") return c.json({ error: "Principle not found" }, 404);
    if (result.outcome === "nothing_to_revert") {
      return c.json(
        { error: "No machine statement to return to. The chain holds only your own words" },
        409,
      );
    }

    const [view] = await loadPrincipleViews(db, scope.profileId).then((views) =>
      views.filter((v) => v.id === params.data.principleId),
    );
    return c.json({ principle: view });
  });

  routes.delete("/:principleId", async (c) => {
    const params = principleParamsSchema.safeParse(c.req.param());
    if (!params.success) return c.json({ error: "Principle not found" }, 404);
    const parsedQuery = scopeQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) return c.json({ error: "Invalid query" }, 400);

    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsedQuery.data.profile,
      "write",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const deleted = await db.transaction(async (tx) => {
      // A conflict partner keeps its contested state (the dispute was real)
      // but must not point at a row that no longer exists.
      await tx
        .update(principles)
        .set({ conflictsWithId: null })
        .where(
          and(
            eq(principles.profileId, scope.profileId),
            eq(principles.conflictsWithId, params.data.principleId),
          ),
        );
      await forgetPrincipleOpenings(tx, scope.profileId, params.data.principleId);
      return tx
        .delete(principles)
        .where(
          and(
            eq(principles.id, params.data.principleId),
            eq(principles.profileId, scope.profileId),
          ),
        )
        .returning({ id: principles.id });
    });
    if (deleted.length === 0) return c.json({ error: "Principle not found" }, 404);
    return c.json({ deleted: true });
  });

  /**
   * The owner's order. Sticky: every listed row gets owner_ranked_at, and
   * generation thereafter only appends. Two-pass rank write because the
   * per-profile unique index would reject a permutation applied in place.
   */
  routes.post("/reorder", async (c) => {
    const parsedQuery = listQuerySchema.safeParse(c.req.query());
    if (!parsedQuery.success) return c.json({ error: "Invalid query" }, 400);
    const rawBody = await c.req.json().catch(() => null);
    const parsed = reorderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: "Invalid order", details: validationDetails(parsed.error) }, 400);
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

    /* THE ORDER IS OF WHAT THE PERSON CAN SEE. It must name every principle
       they hold exactly once; a sentence still asked of them may be in it or
       not, and one they refused never is (it is kept only as memory). What
       the order leaves out follows what it names, in the order it had. */
    const proposed = asksThePerson(c, parsedQuery.data.proposed);
    const rows = await db
      .select({ id: principles.id, proposed: principleProposed() })
      .from(principles)
      .where(eq(principles.profileId, scope.profileId))
      .orderBy(asc(principles.rank));
    const known = new Set(rows.map((row) => row.id));
    const listed = new Set(parsed.data.order);
    if (listed.size !== parsed.data.order.length || !parsed.data.order.every((id) => known.has(id))
      || !rows.every((row) => row.proposed || listed.has(row.id))) {
      return c.json({ error: "Order must list every principle exactly once" }, 400);
    }
    const order = [...parsed.data.order, ...rows.filter((row) => !listed.has(row.id)).map((row) => row.id)];

    const now = new Date();
    await db.transaction(async (tx) => {
      for (let i = 0; i < order.length; i += 1) {
        await tx
          .update(principles)
          .set({ rank: -(i + 1) })
          .where(and(eq(principles.id, order[i]!), eq(principles.profileId, scope.profileId)));
      }
      for (let i = 0; i < order.length; i += 1) {
        await tx
          .update(principles)
          .set({ rank: i + 1, ownerRankedAt: now, updatedAt: now })
          .where(and(eq(principles.id, order[i]!), eq(principles.profileId, scope.profileId)));
      }
    });

    return c.json({ principles: await loadPrincipleViews(db, scope.profileId, { proposed }) });
  });

  /**
   * E2e-only: run generation for the acting profile, now. Registered ONLY
   * when WAKA_ENABLE_PRINCIPLES_TEST_TRIGGER=1 — absent in deployed stages,
   * where the nightly cron is the sole path into generation. Calls
   * refreshPrinciplesForProfile directly rather than enqueueing, so the
   * source-scan pin ("the cron is the sole enqueuer") holds even here.
   */
  if (process.env.WAKA_ENABLE_PRINCIPLES_TEST_TRIGGER === "1") {
    routes.post("/refresh-test-trigger", async (c) => {
      const session = c.get("session");
      void refreshPrinciplesForProfile({ profileId: session.profile.id })
        .then((result) => console.log("[principles] test trigger ran", result))
        .catch((err) => {
          console.warn("[principles] test trigger failed", {
            error: safeErrorDiagnostic(err),
          });
        });
      return c.json({ status: "running" }, 202);
    });
  }

  return routes;
}

/**
 * `GET /api/principles.md` — mounted as a sibling of the JSON routes because
 * the canonical URL is a document, not a collection member. Same matrix as
 * the list; one renderer, no second shape.
 */
export function createPrincipleMarkdownRoute(
  deps: PrincipleRouteDependencies = {},
): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const loadProfile = deps.loadProfile ?? loadProfileTarget;

  routes.use("*", deps.authMiddleware ?? requireAuth);

  routes.get("/", async (c) => {
    const parsed = scopeQuerySchema.safeParse(c.req.query());
    if (!parsed.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase();
    const scope = await resolveProfileScope(
      db,
      c.get("session"),
      parsed.data.profile,
      "read",
      loadProfile,
    );
    if (!scope.ok) return c.json(scope.body, scope.status);

    const [profileRaw] = await db
      .select({ name: profiles.name, type: profiles.type })
      .from(profiles)
      .where(eq(profiles.id, scope.profileId))
      .limit(1);
    // Room principles are served through group membership, never personal scope.
    if (!profileRaw || profileRaw.type === "group") {
      return c.json({ error: "Profile not found" }, 404);
    }
    const profileRow = { name: profileRaw.name, type: profileRaw.type };

    const views = await loadPrincipleViews(db, scope.profileId);
    const renderedAt = new Date();
    const markdown = renderPrinciplesMarkdown(profileRow, views, renderedAt);
    /* the read side answers for itself: the canonical document is a daily
       rendering, so the day-stamp is its version receipt */
    await recordConsultation(db, {
      profileId: scope.profileId,
      session: c.get("session"),
      surface: "principles",
      renderedOn: renderedAt,
    });
    return c.text(markdown, 200, { "Content-Type": "text/markdown; charset=utf-8" });
  });

  return routes;
}

export const principlesRoutes = createPrincipleRoutes();
export const principlesMarkdownRoutes = createPrincipleMarkdownRoute();
export type { Principle };
