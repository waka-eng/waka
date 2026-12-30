/** People for the tests of `/api/people`: invented, each with a top of mind whose
 * patterns point along given themes. Used by `routes/people*.db.test.ts`. */
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { Hono, type MiddlewareHandler } from "hono";
import postgres from "postgres";

import * as schema from "../../src/db/index.js";
import { EMBEDDING_2_SPACE, hashEmbedding2Input } from "../../src/lib/embedding-2-space.js";
import type { AuthEnv } from "../../src/lib/middleware.js";
import type { ChanceFor } from "../../src/lib/people-answers.js";
import { lookForPeople } from "../../src/lib/people-found.js";
import { createPeopleRoutes } from "../../src/routes/people.js";
import type { TestDatabase } from "./db.js";
import { enableFixtureEmbedding2 } from "./embedding2.js";

export type Person = { accountId: string; profileId: string; name: string; sessionId: string };
export interface Said { status: number; text: string; json: any }

/** Noon in Seoul, a Wednesday. */
export const NOON = new Date("2027-03-03T03:00:00Z");
export const SEOUL = 13 * 60;

export function peopleOf(t: () => TestDatabase) {
  let n = 0;
  const along = (i: number) => { const v = new Array<number>(EMBEDDING_2_SPACE.dimensions).fill(0); v[i] = 1; return v; };
  async function person(name = `Invented ${++n}`, options: { type?: "human" | "agent"; accountId?: string; locale?: string } = {}): Promise<Person> {
    const sql = t().sql;
    const accountId = options.accountId ?? (await sql`INSERT INTO accounts(email) VALUES (${`people-${randomUUID()}@example.test`}) RETURNING id`)[0]!.id as string;
    const profileId = (await sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${accountId},${options.type ?? "human"},${name},${options.locale ?? "ko-KR"}) RETURNING id`)[0]!.id as string;
    const sessionId = (await sql`INSERT INTO sessions(profile_id,token_hash,expires_at) VALUES (${profileId},${randomUUID()},now() + interval '30 days') RETURNING id`)[0]!.id as string;
    return { accountId, profileId, name, sessionId };
  }
  /** A live top of mind of one thought, on three patterns along the first three dimensions, each with its inspirations. */
  async function mind(p: Person, thought = `Thought of ${p.profileId.slice(0, 8)}`, dims = [0, 1, 2]) {
    const sql = t().sql;
    await enableFixtureEmbedding2(t(), p.profileId);
    const tom = (await sql`INSERT INTO top_of_minds(profile_id) VALUES (${p.profileId}) RETURNING id`)[0]!.id as string;
    const signals: string[] = [], saves: string[] = [];
    for (const [i, dim] of dims.entries()) {
      const statement = `Pattern ${i} of ${p.profileId.slice(0, 8)}`;
      const s = (await sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},${statement}) RETURNING id`)[0]!.id as string;
      for (let k = 0; k < 3; k += 1) {
        const save = (await sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},${`Private words ${i}.${k} ${p.profileId.slice(0, 8)}`}) RETURNING id`)[0]!.id as string;
        await sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${p.profileId},${p.profileId},${s},${save})`;
        saves.push(save);
      }
      await sql`UPDATE signals SET status='active' WHERE id=${s}`;
      await sql`INSERT INTO signal_embeddings(profile_id,signal_id,model,dimensions,input_hash,embedding) VALUES (${p.profileId},${s},${EMBEDDING_2_SPACE.id},${EMBEDDING_2_SPACE.dimensions},${hashEmbedding2Input(statement, "RETRIEVAL_DOCUMENT")},${JSON.stringify(along(dim))}::jsonb)`;
      signals.push(s);
    }
    const entry = (await sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,ground_save_ids) VALUES (${tom},'pattern',${thought},${JSON.stringify([saves[0], saves[3]])}::jsonb) RETURNING id`)[0]!.id as string;
    for (const s of signals) await sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry},${s},${p.profileId})`;
    /* Read, and nothing WAKA leaves alone (`tender.ts`). */
    await sql`UPDATE inspirations i SET tender = false, tender_revision = r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id = i.id AND i.id = ANY(${saves}::uuid[])`;
    return { tom, entry, signals, saves, thought };
  }
  function as(p: Person, options: { available?: boolean; type?: string; keyScoped?: boolean; now?: () => Date; db?: unknown; chanceFor?: ChanceFor; signedOut?: boolean } = {}) {
    const auth: MiddlewareHandler<AuthEnv> = async (c, next) => {
      if (options.signedOut) return c.json({ error: "Authentication required" }, 401);
      c.set("session", { sessionId: p.sessionId, account: { id: p.accountId, email: "x@example.test" }, keyScoped: options.keyScoped ?? false,
        profile: { id: p.profileId, accountId: p.accountId, type: options.type ?? "human", name: p.name, preferredLocale: "ko-KR" } } as never);
      return next();
    };
    const looks: string[] = [];
    const app = new Hono().route("/", createPeopleRoutes({ getDatabase: () => (options.db ?? t().db) as never, available: () => options.available ?? true, authMiddleware: auth, requestLook: async (id) => { looks.push(id); },
      whoOpens: async () => (options.signedOut ? null : { profileId: p.profileId, human: (options.type ?? "human") === "human" }), now: options.now ?? (() => NOON), ...(options.chanceFor ? { chanceFor: options.chanceFor } : {}) }));
    const send = (method: string) => async (path: string, body?: unknown): Promise<Said> => {
      const res = await app.request(path, { method, headers: { "Content-Type": "application/json" }, ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }) });
      const text = await res.text();
      let json: unknown = null; try { json = JSON.parse(text); } catch { /* a page that is not there */ }
      return { status: res.status, text, json };
    };
    const get = send("GET"), post = send("POST"), put = send("PUT"), del = send("DELETE");
    return { looks, get, post, put, del, state: async () => (await get("/")).json, chat: async (id: string) => (await get(`/chats/${id}`)).json?.chat,
      on: async (line: string | null = null, extra: Record<string, unknown> = {}) => put("/finding", { on: true, line, revision: (await get("/")).json.finding.revision, night: SEOUL, ...extra }) };
  }
  const look = (p: Person, options: { k?: number } = {}) => lookForPeople(t().db as never, p.profileId, { available: true, k: options.k ?? 3 });
  /** Two people who turned it on, and whom WAKA found for each other. */
  async function foundTwo(lines: [string | null, string | null] = ["a line of mine", "another line"], options: { names?: [string, string]; program?: boolean } = {}) {
    const a = await person(options.names?.[0] ?? "Haneul Seo"), b = await person(options.names?.[1] ?? "Doyun Baek");
    const ma = await mind(a), mb = await mind(b);
    const program = options.program ? await cohort([a, b]) : null;
    const ra = as(a), rb = as(b);
    await ra.on(lines[0]); await rb.on(lines[1]);
    if (await look(a) !== "two") throw new Error("not found");
    return { a, b, ra, rb, ma, mb, program, fa: (await ra.state()).found[0].id as string, fb: (await rb.state()).found[0].id as string };
  }
  async function chatOfTwo(options: { program?: boolean; names?: [string, string] } = {}) {
    const f = await foundTwo(undefined, options);
    await f.ra.post(`/found/${f.fa}/answer`, { answer: "yes" });
    const opened = await f.rb.post(`/found/${f.fb}/answer`, { answer: "yes" });
    return { ...f, id: opened.json.chat.id as string };
  }
  async function cohort(people: Person[]) {
    const sql = t().sql, id = (await sql`INSERT INTO groups (name, join_code, created_by_profile_id, kind, timezone) VALUES ('Invented program', ${randomUUID().slice(0, 12)}, ${people[0]!.profileId}, 'cohort', 'Asia/Seoul') RETURNING id`)[0]!.id as string;
    for (const p of people) await sql`INSERT INTO group_members (group_id, profile_id) VALUES (${id}, ${p.profileId})`;
    return id;
  }
  /** Several connections, so two acts really are at once. */
  function many() {
    const url = new URL(process.env.DB_CONNECTION_URL!); url.searchParams.set("options", `-c search_path=${t().schemaName}`);
    const client = postgres(url.toString(), { max: 6, prepare: false, onnotice: () => {} });
    return { db: drizzle(client, { schema }), end: () => client.end({ timeout: 5 }) };
  }
  return { person, mind, as, look, foundTwo, chatOfTwo, cohort, many };
}
export const say = (body: string) => ({ id: randomUUID(), body });
