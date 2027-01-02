/**
 * /api/people: the door to people who find each other, and what they say
 * (docs/goals/people-you-share-it-with.md; every rule there is behind this door).
 *
 *   GET    /                         finding, what was found, and my talks
 *   PUT    /finding                  { on, line?, from?, revision, night? }
 *   POST   /found/:id/answer         { answer: "yes" | "no" }
 *   POST   /found/:id/report         { reason, words? }            blocks at once
 *   POST   /chats                    { topic, as, night? }         a group, and its link once
 *   GET    /chats/:id?before=        one talk, a page of its words
 *   POST   /chats/:id/messages       { id, body }
 *   POST   /chats/:id/messages/back { message }                 mine, off both pages
 *   POST   /chats/:id/read           { upTo? }
 *   POST   /chats/:id/muted          { muted }
 *   POST   /chats/:id/name           { shown }                     a group: my own name
 *   POST   /chats/:id/answers        { ask, value }
 *   POST   /chats/:id/answers/back  { ask }                     mine, while nobody has met it
 *   POST   /chats/:id/plan           { plan, did: "met" | "cannot" }
 *   POST   /chats/:id/leave
 *   POST   /chats/:id/block          { person }                    also a week after it ended
 *   POST   /chats/:id/report         { person, reason, words?, message? } blocks at once; the same week
 *   DELETE /lines/:id                 a line of mine that a meeting left
 *   POST   /chats/:id/link           a new link; the one before stops
 *   DELETE /chats/:id/link
 *   POST   /links/open               { token }                     with or without an account
 *   POST   /links/join               { token, as, night?, answer? }   the answer to its question, given as they come in
 *   PUT    /device                   { installation, platform, token, night? }
 *   DELETE /device                   { installation }
 *
 * WITH `WAKA_PEOPLE` OFF every one of them answers somebody signed in as an address
 * nobody made. Signed out, all but `/links/open` ask for a sign-in first (401), on or off.
 *
 * A PERSON AT THEIR OWN SESSION, NEVER AN AGENT OR A KEY (`humanSessionsOnly`); a
 * first visit is refused where every other door refuses it (`guestMayPass`). There
 * is no way to name a profile here, and none is ever named back: people are ids of
 * a talk. What is not mine, not there, left, or not for me is one 404.
 *
 * A LINK'S TOKEN TRAVELS IN A BODY, never in an address, so it is in no log.
 * WHAT IS WRITTEN is read before it is saved (`people-held.ts`). Held: 400 with `say`, in
 * the writer's language, and nothing is saved. When they wrote that they want to die or
 * are being hurt it is sent as any other, and `help` comes back beside it, for the
 * writer alone: it is not kept, and no other answer has it.
 *
 * SOMEBODY WHO WAS STOPPED (`people-reports.ts`) reads `{ stopped: { text, writeTo } }`
 * alone from every GET (with the lines that are theirs alone at the first, which they may still delete), and 403 `stopped` from every act.
 * `night` is the UTC minute at which it is 22:00 where they are, worked out on the
 * phone; the time zone itself is not asked for.
 */
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

import { peopleReportReasons } from "../db/index.js";
import { getDb } from "../lib/db.js";
import { cookieSession, requestSource } from "../lib/first-visit.js";
import { humanSessionsOnly, requireAuth, type AuthEnv } from "../lib/middleware.js";
import { answerValueSchema, dropOwnLine, giveAnswer, ownLines, sayOfPlan, takeAnswerBack, type ChanceFor } from "../lib/people-answers.js";
import { peopleAvailable, type Refusal } from "../lib/people-base.js";
import { beginGroup, changeLink, changeMine, countTry, joinByLink, leaveChat, LINK_TRIES_PER_HOUR, listChats, localeOf, markRead, openLink, readChat, sendMessage, takeBack, turnAway } from "../lib/people-chats.js";
import { answerFound, readFinding, readFound, reportFound, setFinding } from "../lib/people-found.js";
import { readWords } from "../lib/people-held.js";
import { readStopped, refusedAsStopped } from "../lib/people-reports.js";
import { forgetDevice, registerDevice } from "../lib/people-tellings.js";
import { weekChance } from "../lib/people-week.js";
import { helpText, PEOPLE_HELD, peopleLocale } from "../lib/people-words.js";
import { enqueueLookForPeople } from "../lib/queue.js";

const night = z.number().int().min(0).max(1439).nullish().transform((value) => value ?? null);
const as = z.enum(["name", "colour"]);
const report = { reason: z.enum(peopleReportReasons), words: z.string().max(2000).nullish().transform((value) => value?.trim() || null) };
const BODIES = {
  finding: z.object({ on: z.boolean(), line: z.string().max(1000).nullable().optional(), from: z.string().uuid().nullable().optional(), revision: z.number().int().min(0), night }).strict(),
  answerFound: z.object({ answer: z.enum(["yes", "no"]) }).strict(),
  reportFound: z.object(report).strict(),
  begin: z.object({ topic: z.string().min(1).max(500), as, night }).strict(),
  message: z.object({ id: z.string().uuid(), body: z.string().min(1).max(4000) }).strict(),
  read: z.object({ upTo: z.string().uuid().nullish().transform((value) => value ?? null) }).strict(),
  muted: z.object({ muted: z.boolean() }).strict(),
  name: z.object({ shown: z.boolean() }).strict(),
  answer: z.object({ ask: z.string().uuid(), value: answerValueSchema }).strict(),
  back: z.object({ message: z.string().uuid() }).strict(),
  answerBack: z.object({ ask: z.string().uuid() }).strict(),
  plan: z.object({ plan: z.string().uuid(), did: z.enum(["met", "cannot"]) }).strict(),
  block: z.object({ person: z.string().uuid() }).strict(),
  report: z.object({ person: z.string().uuid(), message: z.string().uuid().nullish().transform((value) => value ?? null), ...report }).strict(),
  open: z.object({ token: z.string().max(200) }).strict(),
  join: z.object({ token: z.string().max(200), as, night, answer: z.string().max(1000).nullish().transform((value) => value?.trim() || null) }).strict(),
  device: z.object({ installation: z.string().uuid(), platform: z.enum(["ios", "android"]), token: z.string().min(8).max(512), night }).strict(),
  forget: z.object({ installation: z.string().uuid() }).strict(),
};
const NOT_FOUND = { error: "Not found", code: "not_found" } as const;
const LINK_CLOSED = { error: "This link is not open", code: "link_closed" } as const;
const SAID: Record<string, string> = { not_found: NOT_FOUND.error, link_closed: LINK_CLOSED.error, over: "This talk is over", slow_down: "Too many messages. Wait a little.", too_many_today: "Too many today. Try again tomorrow.",
  line_changed_elsewhere: "The line was changed on another device", both_choose: "Names are shown when both choose" };

export interface PeopleRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  available?: () => boolean;
  requestLook?: (profileId: string) => Promise<unknown>;
  /** Who, if anybody, opened a link's page. */
  whoOpens?: (c: Context) => Promise<{ profileId: string; human: boolean } | null>;
  now?: () => Date;
  chanceFor?: ChanceFor;
}

export function createPeopleRoutes(deps: PeopleRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const db = () => (deps.getDatabase ?? getDb)(), now = deps.now ?? (() => new Date());
  const available = deps.available ?? (() => peopleAvailable());
  const requestLook = deps.requestLook ?? ((profileId: string) => enqueueLookForPeople(profileId, "on"));
  const turn = () => ({ now: now(), chanceFor: deps.chanceFor ?? weekChance });
  const whoOpens = deps.whoOpens ?? (async (c: Context) => {
    const found = await cookieSession(c);
    return found && !found.session.guest ? { profileId: found.session.profile.id, human: found.session.profile.type === "human" && !found.session.keyScoped } : null;
  });
  const body = async <T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.output<T> | null> => {
    try { const parsed = schema.safeParse(await c.req.json()); return parsed.success ? parsed.data as z.output<T> : null; } catch { return null; }
  };
  const invalid = (c: Context) => c.json({ error: "Invalid request", code: "invalid" }, 400);
  /** `wrote`: what they had written, if this act had words. Whatever it was refused for, somebody in pain is shown where help is. */
  const refuse = async (c: Context<AuthEnv>, refusal: Refusal, wrote?: string | null) => {
    const said = refusal.code === "words_held" || refusal.code === "link_held" ? PEOPLE_HELD[refusal.code] : null;
    return c.json({ error: said?.en ?? SAID[refusal.code] ?? "Invalid request", code: refusal.code, ...(said ? { say: said[await localeOf(db(), me(c))] } : {}), ...(wrote ? await helpFor(c, readWords(wrote), wrote) : {}) }, refusal.status);
  };
  const helpFor = async (c: Context<AuthEnv>, done: { help?: boolean }, wrote: string | null | undefined) => (done.help ? { help: helpText(wrote ?? "", await localeOf(db(), me(c))) } : {});
  const me = (c: Context<AuthEnv>) => c.get("session").profile.id;
  const refuseStopped = (c: Context, stopped: { text: string; writeTo: string }) => c.json({ error: stopped.text, code: "stopped", writeTo: stopped.writeTo }, 403);
  const UUID = z.string().uuid();
  const id = (c: Context): string | null => { const parsed = UUID.safeParse(c.req.param("id")); return parsed.success ? parsed.data : null; };

  /* THE ONE OPEN DOOR: what a link is about, for somebody with no account yet. */
  routes.post("/links/open", async (c) => {
    if (!available()) return c.notFound();
    const input = await body(c, BODIES.open);
    if (!input) return invalid(c);
    const who = await whoOpens(c), source = who ? `profile:${who.profileId}` : requestSource(c)?.hash;
    if (who && !who.human) return c.json(LINK_CLOSED, 404);
    const stopped = who && await readStopped(db(), who.profileId, () => localeOf(db(), who.profileId));
    if (stopped) return refuseStopped(c, stopped);
    /* A stage that cannot tell one caller from another counts them all as one. */
    if (!(await countTry(db(), `open:${source ?? "unknown"}`, now(), who || source ? LINK_TRIES_PER_HOUR : LINK_TRIES_PER_HOUR * 20))) return c.json({ error: "Too many tries. Wait a little.", code: "slow_down" }, 429);
    const locale = who ? await localeOf(db(), who.profileId) : peopleLocale(c.req.header("Accept-Language"));
    const link = await openLink(db(), input.token, who?.profileId ?? null, locale, now());
    return link ? c.json({ link }) : c.json(LINK_CLOSED, 404);
  });

  routes.use("*", deps.authMiddleware ?? requireAuth);
  routes.use("*", async (c, next) => (available() ? next() : c.notFound()));
  routes.use("*", humanSessionsOnly);
  /* Somebody who was stopped reads that, at the page and at every act; nothing else is done or shown. */
  routes.use("*", async (c, next) => {
    const stopped = await readStopped(db(), me(c), () => localeOf(db(), me(c)));
    if (!stopped) {
      await next();
      /* Stopped while their own press was on its way: said as it is, not as an error or a closed door. */
      if (c.error ? refusedAsStopped(c.error) : c.req.method !== "GET" && c.res.status >= 400) { const late = await readStopped(db(), me(c), () => localeOf(db(), me(c))); if (late) c.res = refuseStopped(c, late); }
      return;
    }
    /* What a meeting left with them is theirs still: they read it here, and may take it away. */
    if (c.req.method === "DELETE" && /\/lines\/[^/]+$/.test(c.req.path)) return next();
    if (c.req.method === "GET" && /\/people\/?$|^\/$/.test(c.req.path)) return c.json({ stopped, lines: await ownLines(db(), me(c)) });
    return c.req.method === "GET" ? c.json({ stopped }) : refuseStopped(c, stopped);
  });

  routes.get("/", async (c) => {
    const locale = await localeOf(db(), me(c));
    return c.json({ ...await readFinding(db(), me(c), locale), found: await readFound(db(), me(c), locale), chats: await listChats(db(), me(c), locale, now()), lines: await ownLines(db(), me(c)) });
  });
  routes.put("/finding", async (c) => {
    const input = await body(c, BODIES.finding);
    if (!input) return invalid(c);
    const done = await setFinding(db(), me(c), { on: input.on, ...(input.line === undefined ? {} : { line: input.line }), from: input.from ?? null, revision: input.revision, nightFrom: input.night });
    if (!done.ok) return refuse(c, done, input.line);
    /* Looking never fails the person's own press. */
    if (done.look) await requestLook(me(c)).catch(() => null);
    return c.json({ ...await readFinding(db(), me(c), await localeOf(db(), me(c))), ...await helpFor(c, done, input.line) });
  });
  routes.post("/found/:id/answer", async (c) => {
    const handle = id(c), input = await body(c, BODIES.answerFound);
    if (!input) return invalid(c);
    if (!handle) return c.json(NOT_FOUND, 404);
    const done = await answerFound(db(), me(c), handle, input.answer, await localeOf(db(), me(c)), now());
    if (!done.ok) return refuse(c, done);
    return c.json({ found: done.found, chat: done.chatId ? await readChat(db(), me(c), done.chatId, null, now()) : null });
  });
  routes.post("/found/:id/report", async (c) => {
    const handle = id(c), input = await body(c, BODIES.reportFound);
    if (!input) return invalid(c);
    if (!handle) return c.json(NOT_FOUND, 404);
    const done = await reportFound(db(), me(c), handle, input);
    return done.ok ? c.json({ ok: true }) : refuse(c, done);
  });

  routes.post("/chats", async (c) => {
    const input = await body(c, BODIES.begin);
    if (!input) return invalid(c);
    const done = await beginGroup(db(), me(c), { topic: input.topic, as: input.as, nightFrom: input.night }, now());
    return done.ok ? c.json({ chat: await readChat(db(), me(c), done.chatId, null, now()), link: { token: done.token, until: done.until }, ...await helpFor(c, done, input.topic) }, 201) : refuse(c, done, input.topic);
  });
  const chat = async (c: Context<AuthEnv>, chatId: string, before: string | null = null, beside: { help?: string } = {}) => {
    const view = await readChat(db(), me(c), chatId, before, now());
    return view ? c.json({ chat: view, ...beside }) : c.json(NOT_FOUND, 404);
  };
  routes.get("/chats/:id", async (c) => {
    const chatId = id(c), before = c.req.query("before") ?? null;
    if (!chatId || (before !== null && !UUID.safeParse(before).success)) return c.json(NOT_FOUND, 404);
    return chat(c, chatId, before);
  });
  /** An act on one talk: read its body, do it, and answer with the talk as it now is. */
  const act = <T extends z.ZodTypeAny>(path: string, schema: T | null, work: (chatId: string, input: z.output<T>, c: Context<AuthEnv>) => Promise<{ ok: true; help?: boolean } | Refusal>, answer: "chat" | "ok" = "chat", wrote: (input: z.output<T>) => string | undefined = () => undefined) =>
    routes.post(`/chats/:id/${path}`, async (c) => {
      const chatId = id(c), input = schema ? await body(c, schema) : null;
      if (schema && !input) return invalid(c);
      if (!chatId) return c.json(NOT_FOUND, 404);
      const done = await work(chatId, input as z.output<T>, c);
      return !done.ok ? refuse(c, done, wrote(input as z.output<T>)) : answer === "ok" ? c.json({ ok: true }) : chat(c, chatId, null, await helpFor(c, done, wrote(input as z.output<T>)));
    });
  act("read", BODIES.read, (chatId, input, c) => markRead(db(), me(c), chatId, input.upTo), "ok");
  act("muted", BODIES.muted, (chatId, input, c) => changeMine(db(), me(c), chatId, { muted: input.muted }));
  act("name", BODIES.name, (chatId, input, c) => changeMine(db(), me(c), chatId, { showsName: input.shown }));
  act("answers", BODIES.answer, (chatId, input, c) => giveAnswer(db(), me(c), chatId, input.ask, input.value, turn()), "chat", (input) => ("text" in input.value ? input.value.text : undefined));
  act("plan", BODIES.plan, (chatId, input, c) => sayOfPlan(db(), me(c), chatId, input.plan, input.did, turn()));
  act("leave", null, (chatId, _none, c) => leaveChat(db(), me(c), chatId), "ok");
  act("block", BODIES.block, (chatId, input, c) => turnAway(db(), me(c), chatId, input.person, null), "ok");
  act("report", BODIES.report, (chatId, input, c) => turnAway(db(), me(c), chatId, input.person, { reason: input.reason, words: input.words, message: input.message }), "ok");
  act("messages/back", BODIES.back, (chatId, input, c) => takeBack(db(), me(c), chatId, input.message));
  act("answers/back", BODIES.answerBack, (chatId, input, c) => takeAnswerBack(db(), me(c), chatId, input.ask));
  routes.post("/chats/:id/messages", async (c) => {
    const chatId = id(c), input = await body(c, BODIES.message);
    if (!input) return invalid(c);
    if (!chatId) return c.json(NOT_FOUND, 404);
    const done = await sendMessage(db(), me(c), chatId, { requestId: input.id, body: input.body }, turn());
    return done.ok ? c.json({ message: done.message, ...await helpFor(c, done, input.body) }, 201) : refuse(c, done, input.body);
  });
  for (const [method, what] of [["POST", "renew"], ["DELETE", "off"]] as const) routes.on(method, "/chats/:id/link", async (c) => {
    const chatId = id(c), done = chatId ? await changeLink(db(), me(c), chatId, what, now()) : null;
    if (!done) return c.json(NOT_FOUND, 404);
    return done.ok ? c.json({ link: done.token ? { token: done.token, until: done.until } : null }) : refuse(c, done);
  });

  routes.post("/links/join", async (c) => {
    const input = await body(c, BODIES.join);
    if (!input) return invalid(c);
    if (!(await countTry(db(), `open:profile:${me(c)}`, now(), LINK_TRIES_PER_HOUR))) return c.json({ error: "Too many tries. Wait a little.", code: "slow_down" }, 429);
    const done = await joinByLink(db(), me(c), { token: input.token, as: input.as, nightFrom: input.night, answer: input.answer }, now());
    if (!done.ok) return refuse(c, done, input.answer);
    /* They are in. An answer that was not taken after all is said, and is still theirs to press again. */
    const given = input.answer && done.ask ? await giveAnswer(db(), me(c), done.chatId, done.ask, { text: input.answer }, turn()) : null;
    return chat(c, done.chatId, null, given?.ok ? await helpFor(c, given, input.answer) : {});
  });

  routes.delete("/lines/:id", async (c) => {
    const line = id(c), done = line ? await dropOwnLine(db(), me(c), line) : null;
    return done?.ok ? c.json({ ok: true }) : c.json(NOT_FOUND, 404);
  });

  routes.put("/device", bodyLimit({ maxSize: 8 * 1024 }), async (c) => {
    const input = await body(c, BODIES.device);
    if (!input) return invalid(c);
    const saved = await registerDevice(db(), { profileId: me(c), sessionId: c.get("session").sessionId, installationId: input.installation, platform: input.platform, token: input.token, nightFrom: input.night });
    if (!saved) return c.json({ error: "Installation is active on another account", code: "installation_conflict" }, 409);
    return c.json({ ok: true });
  });
  routes.delete("/device", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const input = await body(c, BODIES.forget);
    if (!input) return invalid(c);
    await forgetDevice(db(), me(c), input.installation);
    return c.json({ ok: true });
  });
  return routes;
}

export const peopleRoutes = createPeopleRoutes();
