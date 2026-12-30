/**
 * /api/admin/people-reports: what was reported between people, for the two who read
 * it (`lib/people-reports.ts`).
 *
 *   GET  /        { reports: [ReportView], more, unreadable }     what waits, oldest first
 *   GET  /waiting { waiting, late, unreadable }        whether any does, with no words
 *                 (unreadable: one waits that no named reader may see)
 *   POST /:id     { act: "nothing" | "ended" | "stopped" }     { ok: true }
 *
 * TO ANYBODY ELSE THERE IS NO SUCH ADDRESS: 404, whatever they are (an admin who is
 * not a reader, an organizer, a reader's own agent or key), and with `WAKA_PEOPLE`
 * off for the readers too. Only no session at all is a 401, as at every other door.
 */
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import { peopleReportActs } from "../db/index.js";
import { getDb } from "../lib/db.js";
import { requireAuth, type AuthEnv } from "../lib/middleware.js";
import { peopleAvailable } from "../lib/people-base.js";
import { dealWithReport, mayReadReports, readReports, reportsWaiting } from "../lib/people-reports.js";

const ACT = z.object({ act: z.enum(peopleReportActs) }).strict();
const SAID: Record<string, string> = { not_found: "Not found", dealt_already: "Somebody dealt with this already", nothing_to_end: "This talk is over already", person_gone: "They erased their account", words_gone: "Its words are gone" };

export interface PeopleReportRouteDependencies { getDatabase?: typeof getDb; authMiddleware?: MiddlewareHandler<AuthEnv>; available?: () => boolean }
export function createPeopleReportRoutes(deps: PeopleReportRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>(), db = () => (deps.getDatabase ?? getDb)(), available = deps.available ?? (() => peopleAvailable());
  routes.use("*", deps.authMiddleware ?? requireAuth);
  routes.use("*", async (c, next) => {
    const session = c.get("session");
    if (!available() || session.guest || session.keyScoped || session.profile.type !== "human" || !mayReadReports(session.account)) return c.notFound();
    await next();
  });
  routes.get("/", async (c) => c.json(await readReports(db(), { accountId: c.get("session").account.id, profileId: c.get("session").profile.id })));
  routes.get("/waiting", async (c) => c.json(await reportsWaiting(db(), c.get("session").account.id)));
  routes.post("/:id", async (c) => {
    const id = z.string().uuid().safeParse(c.req.param("id")), body = ACT.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid request", code: "invalid" }, 400);
    if (!id.success) return c.json({ error: SAID.not_found, code: "not_found" }, 404);
    const session = c.get("session"), done = await dealWithReport(db(), { accountId: session.account.id, profileId: session.profile.id }, id.data, body.data.act);
    return done.ok ? c.json({ ok: true }) : c.json({ error: SAID[done.code], code: done.code }, done.status);
  });
  return routes;
}
