/**
 * `GET /api/export` — everything visible, one door, the person's own hand.
 *
 * goal: no-quiet-corners, Phase 3 (register item 6). The whole human
 * profile as one deterministic bundle — see `lib/profile-export.ts` for
 * what "everything" means and what is deliberately excluded.
 *
 * IN PARTS (2026-12-29). `?after=` asks for the first part and `?after=<next>`
 * for each one after it, until `next` is null; the page puts them together
 * into one file. No profile is too large that way. Without `after` the answer
 * is the whole bundle or a 413, as it always was: never a part that looks like
 * the whole.
 *
 * HUMAN-SESSION-ONLY, and only the session's own profile. An agent-bound
 * credential is refused outright. A human may also select a retained profile
 * from their own account using the existing profile query.
 *
 * The export is itself a consultation (surface `export`): the largest
 * serve there is goes on the record like the smallest. An export of many parts
 * is one entry: a part adds one only when none stands from the last minutes, so
 * no part is served off the record either.
 */

import { recordConsultation } from "../lib/consultations.js";
import { and, eq, gt, sql } from "drizzle-orm";
import { Hono, type MiddlewareHandler } from "hono";

import { consultations } from "../db/index.js";
import { getDb } from "../lib/db.js";
import { humanSessionsOnly, onlyWhoPressed, requireAuth, type AuthEnv } from "../lib/middleware.js";
import { ProfileExportError, readExportPart } from "../lib/profile-export.js";
import { databaseSqlState } from "../lib/error-diagnostics.js";
import { resolveTargetProfile } from './inspirations-tenancy.js';
import { profileQuerySchema } from './inspirations-validation.js';

export interface ExportRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
}

export function createExportRoute(deps: ExportRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  routes.use("*", deps.authMiddleware ?? requireAuth);
  /*
   * EGRESS IS STRICTER THAN ANY SERVE, and the inline check that used to say
   * so said less than it looked. It read `profile.type !== "human"`, which a
   * keeper key passes: the key is bound to the human profile and marked
   * `keyScoped`. So the one route whose whole purpose is handing over every
   * inspiration, signal, and top of mind the person has was openable by a
   * standing credential in a config file — a shape that leaks by being copied
   * to a laptop, not by anyone deciding to leave with their archive.
   *
   * It also matters that this sits BEHIND an injectable `authMiddleware`. The
   * door's own keeper-key allowlist is the real reason this was unreachable in
   * production, and the suite replaces that door wholesale — so without a gate
   * on the route itself there is no test anywhere that can state the rule.
   */
  routes.use("*", humanSessionsOnly);
  /* Every part of one file is one person's (`lib/whole-export` in web). */
  routes.use("*", onlyWhoPressed);

  routes.get("/", async (c) => {
    const session = c.get("session");
    const db = getDatabase();
    const { after, as: _whose, ...asked } = c.req.query();
    const query = profileQuerySchema.safeParse(asked);
    if (!query.success) return c.json({ error: 'Invalid profile' }, 400);
    const target = await resolveTargetProfile(db, session, query.data.profile, 'read');
    if (!target.ok) return c.json(target.body, target.status);
    c.header("Cache-Control", "private, no-store");
    if (after !== undefined && after.length > 2_000) return c.json({ error: "Invalid place", code: "export_cursor_invalid" }, 400);
    let part;
    try {
      part = await readExportPart(db, target.profileId, after || null);
    } catch (error) {
      if (error instanceof ProfileExportError && error.code === "export_busy") {
        c.header("Retry-After", "2");
        return c.json({ error: "A part of this export is already being read", code: error.code }, 429);
      }
      /* 22xxx: a key in the place is not what the column holds. */
      if (error instanceof ProfileExportError || databaseSqlState(error)?.startsWith("22")) {
        return c.json({ error: "Invalid place", code: "export_cursor_invalid" }, 400);
      }
      if (databaseSqlState(error) === "57014") {
        return c.json({ error: "Export did not finish", code: "export_timed_out" }, 503);
      }
      throw error;
    }
    if (after === undefined && part.next) return c.json({ error: "This profile is too large to download here", code: "export_too_large" }, 413);
    const [standing] = after === undefined ? [] : await db.select({ id: consultations.id }).from(consultations)
      .where(and(eq(consultations.profileId, target.profileId), eq(consultations.surface, "export"), eq(consultations.readerProfileId, session.profile.id), gt(consultations.servedAt, sql`now() - interval '15 minutes'`))).limit(1);
    if (!standing) await recordConsultation(db, {
      profileId: target.profileId,
      session,
      surface: "export",
    });
    return c.json(after === undefined ? { export: part.export } : part, 200);
  });

  return routes;
}
