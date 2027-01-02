/**
 * GET /api/inspirations/pair-to-find — one of the person's own saves with two
 * earlier ones, one of them joined to it (`lib/save-pair.ts`), or null.
 *
 *   day      the person's own date, YYYY-MM-DD: today's pair is today's all
 *            day where they are. Within a day of the server's; absent, the
 *            server's.
 *   exclude  the saves whose pair this device has played, comma separated.
 *
 * The browser session of the person themselves, and only for their own
 * profile: an agent, a key or a first visit is refused, and so is a wall of
 * an agent of theirs, which has nothing the person saved to remember.
 */
import type { Hono } from "hono";
import { z } from "zod";
import type { getDb } from "../lib/db.js";
import { humanSessionsOnly, type AuthEnv } from "../lib/middleware.js";
import { together } from "../lib/together.js";
import { combinedSpendHold } from "../lib/account-spend.js";
import { homeIsStill, newestOfTheirs, savedSomethingHard } from "../lib/still-days.js";
import { PAIR_PLAYED_MAX, readPairToFind } from "../lib/save-pair.js";
import { resolveTargetProfile } from "./inspirations-tenancy.js";
import { profileQuerySchema, uuidSchema } from "./inspirations-validation.js";

const querySchema = profileQuerySchema.extend({
  day: z.string().date().optional(),
  exclude: z.string().max(PAIR_PLAYED_MAX * 37).transform(value => value.split(",")).pipe(z.array(uuidSchema).max(PAIR_PLAYED_MAX)).optional(),
}).strict();

export function registerPairRoutes(routes: Hono<AuthEnv>, getDatabase: typeof getDb, now: () => Date): void {
  routes.get("/pair-to-find", humanSessionsOnly, async (c) => {
    c.header("Cache-Control", "private, no-store");
    const query = querySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const at = now().getTime(), day = query.data.day ?? new Date(at).toISOString().slice(0, 10);
    /* No clock on earth is further from the server's than this. */
    if (Math.abs(Date.parse(`${day}T12:00:00Z`) - at) > 36 * 3_600_000) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase(), session = c.get("session");
    const target = await resolveTargetProfile(db, session, query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    if (target.profileId !== session.profile.id) return c.json({ pair: null }, 200);
    return c.json({ pair: await readPairToFind(db, target.profileId, day, query.data.exclude ?? []) }, 200);
  });
  /* Whether home asks for nothing just now (`lib/still-days.ts`). Yes or no, and never why.
     `calm`: it opens on none of what WAKA thought, until they press; `ago` is how long, so that a press answers only what was there. `later`: it goes on as it is, and only leaves asking for more of theirs to another day. `hello`: a new chat only greets.
     `unread`: the save they made just now has not been read yet, and for how much longer home stays with it. */
  routes.get("/still", humanSessionsOnly, async (c) => {
    c.header("Cache-Control", "private, no-store");
    const query = profileQuerySchema.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "Invalid query" }, 400);
    const db = getDatabase(), session = c.get("session"), target = await resolveTargetProfile(db, session, query.data.profile, "read");
    if (!target.ok) return c.json(target.body, target.status);
    if (target.profileId !== session.profile.id) return c.json({ still: false }, 200);
    const [still, later, { hardAt: calm, unread }, hold] = await together(() => homeIsStill(db, target.profileId), () => savedSomethingHard(db, target.profileId), () => newestOfTheirs(db, target.profileId),
      () => combinedSpendHold(db, session.account.id, now()));
    /* `resting`: nothing new is written for them just now. For this person alone, and never why. */
    return c.json({ still, ...(calm && !still ? { calm: true, ago: Math.max(0, Date.now() - calm.getTime()) } : {}), ...(later && !still ? { later: true, ...(later === "only" ? { hello: true } : {}) } : {}), ...(hold && !still ? { resting: true } : {}), ...(unread && !still ? { unread } : {}) }, 200);
  });
}
