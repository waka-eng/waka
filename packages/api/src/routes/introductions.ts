/**
 * /api/introductions — the door to introductions. The privacy model is in
 * `lib/introductions.ts`; every rule there is enforced behind these routes.
 *
 *   GET  /api/introductions                    what this person may see now
 *   POST /api/introductions/consent            { enabled }   turn on / off
 *   POST /api/introductions/:id/hello          Say hello on the light only visit
 *   GET  /api/introductions/:id/preview        exactly what the other side will see (only once both said hello)
 *   POST /api/introductions/:id/answer         { answer: "yes", line } (Send) | { answer: "no" } (Not now, silent)
 *   POST /api/introductions/:id/end            { off? }   Not now on the line, or End and turn off introductions
 *   POST /api/introductions/:id/dismiss        the ended state was read
 *   GET  /api/introductions/:id/messages       the anonymous chat
 *   POST /api/introductions/:id/messages       { body }
 *
 * A PERSON'S OWN, NEVER AN AGENT'S. Every route sits behind
 * `humanSessionsOnly`, which refuses agent-bound and key-scoped (MCP, keeper
 * key) sessions alike, and the keeper key's allowlist does not name this
 * path either. There is no `?profile=` and no search: the session's own
 * profile is the only one these routes act for, and a handle that is not
 * this person's answers 404, as a missing one does.
 */
import { Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";

import { getDb } from "../lib/db.js";
import {
  answerIntroduction,
  dismissIntroduction,
  endIntroduction,
  introductionsAvailable,
  listIntroductionMessages,
  MESSAGE_MAX_LENGTH,
  previewIntroduction,
  readIntroductionState,
  sayHello,
  sendIntroductionMessage,
  setIntroductionConsent,
  type FollowUp,
} from "../lib/introductions.js";
import { humanSessionsOnly, requireAuth, type AuthEnv } from "../lib/middleware.js";
import { peopleAvailable } from "../lib/people-base.js";
import { localeOf } from "../lib/people-chats.js";
import { atDoor, finderOffer } from "../lib/people-found.js";
import { enqueueIntroductionMatch } from "../lib/queue.js";

const consentSchema = z.object({ enabled: z.boolean() }).strict();
const answerSchema = z.union([
  z.object({ answer: z.literal("yes"), line: z.string().max(400).nullable() }).strict(),
  z.object({ answer: z.literal("no") }).strict(),
]);
const endSchema = z.object({ off: z.boolean().optional() }).strict();
const messageSchema = z.object({ body: z.string().min(1).max(MESSAGE_MAX_LENGTH * 2) }).strict();
const NOT_AVAILABLE = { error: "Introductions are not available" } as const;
const NOT_FOUND = { error: "Introduction not found" } as const;

export interface IntroductionRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  available?: () => boolean;
  /** Finding people is on: it asks in the place of the older offer. */
  people?: () => boolean;
  requestMatch?: (followUp: FollowUp) => Promise<unknown>;
}

export function createIntroductionRoutes(deps: IntroductionRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const available = deps.available ?? (() => introductionsAvailable());
  const people = deps.people ?? (() => peopleAvailable());
  const requestMatch = deps.requestMatch ?? ((followUp: FollowUp) => enqueueIntroductionMatch(followUp));
  routes.use("*", deps.authMiddleware ?? requireAuth);
  routes.use("*", humanSessionsOnly);
  routes.use("*", async (c, next) => { c.header("Cache-Control", "private, no-store"); await next(); });

  const readBody = async <T>(c: { req: { json: () => Promise<unknown> } }, schema: z.ZodType<T>): Promise<T | null> => {
    try { const parsed = schema.safeParse(await c.req.json()); return parsed.success ? parsed.data : null; } catch { return null; }
  };
  /* Asking for a match never fails the person's own act. */
  const askForMatch = async (followUps: FollowUp[]) => {
    if (!available()) return;
    for (const followUp of followUps) await requestMatch(followUp).catch(() => null);
  };
  const handleOf = (c: { req: { param: (name: string) => string } }) => {
    const id = z.string().uuid().safeParse(c.req.param("id"));
    return id.success ? id.data : null;
  };
  const me = (c: { get: (key: "session") => AuthEnv["Variables"]["session"] }) => c.get("session").profile.id;

  routes.get("/", async (c) => {
    const state = await readIntroductionState(getDatabase(), me(c), available());
    if (!people()) return c.json(state);
    /* One question about other people, not two: the older offer gives way. */
    return c.json({ ...state, offerConsent: false, people: { offer: await finderOffer(getDatabase(), me(c)), found: await atDoor(getDatabase(), me(c), await localeOf(getDatabase(), me(c))) } });
  });

  routes.post("/consent", async (c) => {
    const body = await readBody(c, consentSchema);
    if (!body) return c.json({ error: "Invalid introduction consent" }, 400);
    /* Turning it off is always possible, even where the feature is not
       offered: withdrawing consent must never depend on a flag. */
    if (body.enabled && !available()) return c.json(NOT_AVAILABLE, 404);
    await askForMatch(await setIntroductionConsent(getDatabase(), me(c), body.enabled));
    return c.json({ enabled: body.enabled });
  });

  routes.post("/:id/hello", async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const handle = handleOf(c);
    if (!handle) return c.json({ error: "Invalid introduction" }, 400);
    const outcome = await sayHello(getDatabase(), me(c), handle);
    if (!outcome.ok) return outcome.status === 404 ? c.json(NOT_FOUND, 404) : c.json({ error: "That introduction is no longer open" }, 409);
    return c.json(outcome.result);
  });

  routes.get("/:id/preview", async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const handle = handleOf(c);
    if (!handle) return c.json({ error: "Invalid introduction" }, 400);
    const preview = await previewIntroduction(getDatabase(), me(c), handle);
    if (!preview.ok) return preview.status === 404 ? c.json(NOT_FOUND, 404) : c.json({ error: "That introduction is no longer open" }, 409);
    return c.json({ line: preview.line });
  });

  routes.post("/:id/answer", async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const handle = handleOf(c);
    const body = await readBody(c, answerSchema);
    if (!handle || !body) return c.json({ error: "Invalid introduction answer" }, 400);
    const outcome = await answerIntroduction(getDatabase(), me(c), handle, body.answer, body.answer === "yes" ? body.line : null);
    if (!outcome.ok) return outcome.status === 404 ? c.json(NOT_FOUND, 404) : c.json({ error: "That introduction is no longer open" }, 409);
    await askForMatch(outcome.followUps);
    return c.json(outcome.result);
  });

  /* Ending, dismissing and turning off never depend on the flag either. */
  routes.post("/:id/end", async (c) => {
    const handle = handleOf(c);
    const body = await readBody(c, endSchema);
    if (!handle || !body) return c.json({ error: "Invalid introduction" }, 400);
    const outcome = await endIntroduction(getDatabase(), me(c), handle, Boolean(body.off));
    if (!outcome.ok) return outcome.status === 404 ? c.json(NOT_FOUND, 404) : c.json({ error: "That introduction is no longer open" }, 409);
    await askForMatch(outcome.followUps);
    return c.json(outcome.result);
  });

  routes.post("/:id/dismiss", async (c) => {
    const handle = handleOf(c);
    if (!handle) return c.json({ error: "Invalid introduction" }, 400);
    const result = await dismissIntroduction(getDatabase(), me(c), handle);
    if (result === "missing") return c.json(NOT_FOUND, 404);
    if (available()) await askForMatch([{ profileId: me(c), key: "now" }]);
    return c.json({ dismissed: true });
  });

  routes.get("/:id/messages", async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const handle = handleOf(c);
    if (!handle) return c.json({ error: "Invalid introduction" }, 400);
    const messages = await listIntroductionMessages(getDatabase(), me(c), handle);
    if (!messages) return c.json(NOT_FOUND, 404);
    return c.json({ messages });
  });

  routes.post("/:id/messages", async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const handle = handleOf(c);
    const body = await readBody(c, messageSchema);
    if (!handle || !body) return c.json({ error: "Invalid message" }, 400);
    const sent = await sendIntroductionMessage(getDatabase(), me(c), handle, body.body);
    if (!sent.ok) {
      if (sent.status === 429) return c.json({ error: "Too many messages. Wait a moment." }, 429);
      if (sent.status === 400) return c.json({ error: "Invalid message" }, 400);
      return c.json(NOT_FOUND, 404);
    }
    return c.json(sent.message, 201);
  });

  return routes;
}

export const introductionRoutes = createIntroductionRoutes();
