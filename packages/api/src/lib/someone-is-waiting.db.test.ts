/**
 * THE LAST STARTS OF AN HOUR ARE FOR SOMEBODY WHO IS LOOKING AT THE SCREEN
 * (January 10 walked, 2026-12-30: two of five said something to WAKA right after
 * ten pictures, and were answered an hour later).
 *
 * What is real here: the drain, the queue's SQL, its meter and its fence, on
 * Postgres. What is not: the work itself. No model is asked; each job does what
 * the real one does to the queue, and no more (a picture read asks for its
 * patterns and wakes the thought about it; a reply is charged when it is sent).
 * The clock is handed in, so an hour takes no hour.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import type { BackgroundJob } from "../db/index.js";
import { MODEL_BUDGET_JOBS_PER_ACCOUNT as HOUR, MODEL_BUDGET_WINDOW_MS, modelBudgetStarts } from "./model-budget.js";
import { drainBackgroundJobs, postgresBackgroundJobStore as store } from "./queue.js";

const MINUTE = 60_000;
const UNATTENDED = modelBudgetStarts(false);
const START = new Date("2027-01-10T05:00:00Z").getTime();
let t: TestDatabase;
let now = START;
let ran: Array<{ type: string; at: number; of: string }> = [];
let seq = 0;
const iso = (at = now) => new Date(at).toISOString();
const count = (type: string) => ran.filter((job) => job.type === type).length;

async function person(madeAt = START - 30 * 24 * 60 * MINUTE): Promise<{ account: string; profile: string }> {
  seq += 1;
  const [a] = await t.sql`INSERT INTO accounts (email, created_at, onboarding_completed_at)
    VALUES (${`waiting-${seq}@example.test`}, ${iso(madeAt)}, ${iso(START)}) RETURNING id`;
  const [p] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${a!.id}, 'human', 'Owner') RETURNING id`;
  return { account: a!.id as string, profile: p!.id as string };
}
async function ask(profile: string, type: string, payload: Record<string, unknown> = {}): Promise<string> {
  const [row] = await t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, run_after, created_at)
    VALUES (${profile}, ${type}::background_job_type, ${JSON.stringify(payload)}::text::jsonb, 'pending', ${iso()}, ${iso()}) ON CONFLICT DO NOTHING RETURNING id`;
  /* One reading waits per profile, so a second ask joins it. */
  return row?.id as string;
}
/** A message to WAKA, as the chat's own route leaves it: a request and the job that answers it. */
async function say(profile: string): Promise<string> {
  const chat = randomUUID(), request = randomUUID();
  await t.sql`INSERT INTO conversations(id, profile_id) VALUES (${chat}, ${profile})`;
  await t.sql`INSERT INTO conversation_reply_requests(id, profile_id, conversation_id, conversation_revision, context_hash) VALUES (${request}, ${profile}, ${chat}, 1, 'x')`;
  return ask(profile, "generate_conversation_reply", { conversationId: chat, replyRequestId: request });
}
async function save(profile: string, picture: boolean): Promise<string> {
  seq += 1;
  const [row] = await t.sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${profile}, ${`An invented line ${seq}`}, 'app', ${iso(now + seq)}) RETURNING id`;
  const inspirationId = row!.id as string;
  if (picture) await ask(profile, "enrich_attachment", { inspirationId });
  else for (const type of ["react_to_save", "derive_signals", "index_embedding"]) await ask(profile, type, { inspirationId });
  return inspirationId;
}
const spend = (profile: string, starts: number, at = now - 10 * MINUTE) => t.sql`
  INSERT INTO background_jobs (profile_id, type, payload, status, started_at)
  SELECT ${profile}, 'index_embedding', '{}'::jsonb, 'succeeded', ${iso(at)}::timestamptz + (n || ' seconds')::interval FROM generate_series(1, ${starts}::int) n`;

async function work(job: BackgroundJob): Promise<void> {
  ran.push({ type: job.type, at: now, of: job.profileId });
  const payload = job.payload as { inspirationId?: string; replyRequestId?: string };
  if (job.type === "generate_conversation_reply") {
    await t.sql`UPDATE conversation_reply_requests SET dispatched_at = ${iso()}, status = 'ready' WHERE id = ${payload.replyRequestId!}`;
  }
  if (job.type === "enrich_attachment") for (const type of ["react_to_save", "derive_signals", "index_embedding"]) await ask(job.profileId, type, payload);
  if (job.type === "derive_signals") for (const type of ["index_embedding", "refresh_top_of_mind"]) await ask(job.profileId, type, payload);
}
const drain = (limit = 100) => drainBackgroundJobs({ limit, now: new Date(now), processor: work });
/** Every wake-up of the minutes that follow. */
async function minutes(howMany: number, each?: () => Promise<void>): Promise<void> {
  for (let i = 0; i < howMany; i += 1) { now += MINUTE; await each?.(); await drain(); }
}
const used = async (account: string) => (await store.usageForAccount(account, new Date(now - MODEL_BUDGET_WINDOW_MS))).startedInWindow;

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(process.env.DB_CONNECTION_URL!);
  url.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  vi.stubEnv("WAKA_BACKGROUND_JOB_AUTODRAIN", "0");
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(async () => { vi.unstubAllEnvs(); vi.restoreAllMocks(); await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); now = START; ran = []; });

describe("ten pictures, and then something is said to WAKA", () => {
  it("answers in the same minute, and goes on answering for the three minutes of a talk", async () => {
    const { account, profile } = await person();
    await spend(profile, 20);
    for (let i = 0; i < 10; i += 1) await save(profile, true);
    await drain(); await minutes(1);
    expect(await used(account), "the pictures took all they may").toBeGreaterThanOrEqual(UNATTENDED);
    expect(await t.sql`SELECT id FROM background_jobs WHERE status = 'pending'`, "and there is more of them").not.toHaveLength(0);

    for (let turn = 1; turn <= 8; turn += 1) {
      const reply = await say(profile);
      await drain();
      expect((await t.sql`SELECT status::text FROM background_jobs WHERE id = ${reply}`)[0]!.status, `turn ${turn} was not answered`).toBe("succeeded");
      now += 20_000;
    }
    expect(await used(account)).toBeLessThanOrEqual(HOUR);
  });

  it("says something about the newest inspiration, and does not spend the rest on the nine before it", async () => {
    const { account, profile } = await person();
    await spend(profile, UNATTENDED);
    const all: string[] = [];
    for (let i = 0; i < 10; i += 1) all.push(await save(profile, false));
    await drain();
    expect(ran.map((job) => job.type)).toEqual(["react_to_save"]);
    expect((await t.sql`SELECT payload->>'inspirationId' AS id FROM background_jobs WHERE status = 'succeeded' AND type = 'react_to_save'`)[0]!.id).toBe(all[9]);
    expect(await used(account)).toBe(UNATTENDED + 1);
  });

  it("writes the week somebody pressed for, and the evening's line", async () => {
    const { profile } = await person();
    await spend(profile, UNATTENDED);
    for (const type of ["write_tonight_line", "refresh_top_of_mind", "write_week_reading"]) await ask(profile, type);
    await drain();
    expect(ran.map((job) => job.type)).toEqual(["write_tonight_line", "write_week_reading"]);
  });
});

describe("five students, ten pictures each, at ten to nine", () => {
  it("moves the pictures and not the evening's line, and every picture is read that night", async () => {
    const TEN_TO_NINE = new Date("2027-01-10T20:50:00+09:00").getTime(), NINE = TEN_TO_NINE + 10 * MINUTE;
    now = TEN_TO_NINE;
    const five = [];
    for (let i = 0; i < 5; i += 1) five.push(await person());
    for (const { profile } of five) {
      for (let i = 0; i < 10; i += 1) await save(profile, true);
      await t.sql`INSERT INTO background_jobs (profile_id, type, payload, status, run_after, created_at, max_attempts)
        VALUES (${profile}, 'write_tonight_line', '{}'::jsonb, 'pending', ${iso(NINE)}, ${iso()}, 1)`;
    }
    await drain(); await minutes(9);
    for (const { account } of five) expect(await used(account), "the pictures took all they may").toBeGreaterThanOrEqual(UNATTENDED);
    expect(count("write_tonight_line"), "a line before nine").toBe(0);
    /* The five of them are answered about what they save now, too. */
    const last = [];
    for (const { profile } of five) last.push(await save(profile, false));
    await drain();
    expect(await t.sql`SELECT id FROM background_jobs WHERE type = 'react_to_save' AND status = 'succeeded' AND payload->>'inspirationId' = ANY(${last}::text[])`).toHaveLength(5);

    ran = []; await minutes(1);
    expect(ran.slice(0, 5).map((job) => job.type), "nine o'clock").toEqual(Array(5).fill("write_tonight_line"));
    await minutes(3 * 60 - 1);
    expect(await t.sql`SELECT type FROM background_jobs WHERE type = 'enrich_attachment' AND status <> 'succeeded'`, "a picture was not read by midnight").toHaveLength(0);
    expect(await t.sql`SELECT type FROM background_jobs WHERE status = 'pending'`, "something of theirs was still waiting at midnight").toHaveLength(0);
    for (const { account } of five) expect(await used(account)).toBeLessThanOrEqual(HOUR);
  }, 120_000);

  it("keeps the line's place with a hundred of other people's jobs due first", async () => {
    const mine = await person(), theirs = await person();
    for (let i = 0; i < 100; i += 1) await ask(theirs.profile, i % 2 ? "enrich_attachment" : "index_embedding");
    now += MINUTE; await ask(mine.profile, "write_tonight_line");
    await drain(1);
    expect(ran.map((job) => job.type)).toEqual(["write_tonight_line"]);
  });
});

/* A cohort's lines are due at nine at once, and whoever is on the page then must not wait behind all of them. */
describe("nine o'clock, when everybody's line is due", () => {
  const lines = async (howMany: number) => { for (let i = 0; i < howMany; i += 1) await ask((await person()).profile, "write_tonight_line"); };

  it("answers what was just saved before sixty-one lines, for a minute; then in its turn among them", async () => {
    await lines(61);
    const { profile } = await person();
    now += 5_000; await save(profile, false);
    await drain(1);
    expect(ran.map((job) => job.type)).toEqual(["react_to_save"]);

    ran = []; const late = await person();
    await save(late.profile, false);
    now += 61_000; await drain(1);
    expect(ran.map((job) => job.type), "it is still first after a minute").toEqual(["write_tonight_line"]);
    await drain(61);
    expect(count("react_to_save"), "it lost its place altogether").toBe(1);
  });

  it("reads the first of somebody who has just joined before them too, for the same minute", async () => {
    await lines(61);
    const joined = await person(now - 5 * MINUTE), before = await person();
    now += 5_000;
    for (const one of [before, joined]) await ask(one.profile, "derive_signals");
    await drain(1);
    expect(ran).toMatchObject([{ type: "derive_signals", of: joined.profile }]);
    ran = []; await ask(joined.profile, "refresh_top_of_mind");
    now += 61_000; await drain(1);
    expect(ran.map((job) => job.type)).toEqual(["write_tonight_line"]);
    await drain(60);
    expect(count("refresh_top_of_mind"), "a while longer it stood before the backlog").toBe(0);
  });

  it("a hundred and fifty lines are written in minutes, with twenty people saving through it, ten of them new", async () => {
    /* Four at a time (the hosted limit), six seconds each. */
    const NINE = now, TURN = 6_000;
    await lines(150);
    const twenty = [];
    for (let i = 0; i < 20; i += 1) twenty.push(await person(i % 2 ? now - 5 * MINUTE : undefined));
    const waits: number[] = []; let turns = 0, saved = 0;
    while (count("write_tonight_line") < 150 && turns < 300) {
      /* One of them saves every six seconds for six minutes: three each. */
      if (saved < 60) { await save(twenty[saved % 20]!.profile, saved % 3 === 0); saved += 1; }
      await drain(4); turns += 1; now += TURN;
    }
    const last = (Math.max(...ran.filter((job) => job.type === "write_tonight_line").map((job) => job.at)) + TURN - NINE) / MINUTE;
    for (const row of await t.sql`SELECT extract(epoch FROM started_at - created_at)::float AS waited FROM background_jobs WHERE type = 'react_to_save' AND started_at IS NOT NULL`) waits.push(row.waited as number);
    expect(saved).toBe(60);
    expect(last, `the last line was written ${last} minutes after nine`).toBeLessThanOrEqual(10);
    expect(Math.max(...waits), "somebody who saved waited").toBeLessThanOrEqual(60);
  }, 240_000);
});

it("stops somebody who only ever talks at the same sixty", async () => {
  const { account, profile } = await person();
  for (let i = 0; i < HOUR + 15; i += 1) await say(profile);
  for (let pass = 0; pass < 4; pass += 1) await drain();
  expect(count("generate_conversation_reply")).toBe(HOUR);
  expect(await used(account)).toBe(HOUR);
});

describe("everything else goes on", () => {
  it("runs what was put off when the window frees, not an hour from the asking", async () => {
    const { profile } = await person();
    /* Fifty-five gone, a second apart: five more than unattended work may see must leave first. */
    await spend(profile, UNATTENDED + 5);
    await ask(profile, "derive_signals");
    expect((await drain()).deferred).toBe(1);
    const [row] = await t.sql`SELECT run_after FROM background_jobs WHERE status = 'pending'`;
    expect(new Date(row!.run_after as string).getTime()).toBe(now - 10 * MINUTE + 6_000 + MODEL_BUDGET_WINDOW_MS + 1_000);
    now = new Date(row!.run_after as string).getTime();
    await drain();
    expect(count("derive_signals")).toBe(1);
  });

  /* Twenty replies an hour is the chat's own limit, so this is the most talk there can be. */
  it("is never starved: beside the most anybody can talk, it gets most of every hour and is finished", async () => {
    const { profile } = await person();
    const backlog = 150;
    for (let i = 0; i < backlog; i += 1) await ask(profile, "tend_signal_garden");
    let minute = 0;
    const perHour: number[] = [];
    for (let hour = 0; hour < 5; hour += 1) {
      const before = count("tend_signal_garden");
      await minutes(60, async () => { minute += 1; if (minute % 3 === 0) await say(profile); });
      perHour.push(count("tend_signal_garden") - before);
    }
    expect(count("generate_conversation_reply"), "a reply waited").toBe(100);
    expect(count("tend_signal_garden"), `an hour at a time: ${perHour.join(", ")}`).toBe(backlog);
    expect(Math.min(...perHour.slice(0, 4))).toBeGreaterThanOrEqual(UNATTENDED - 20 - 1);
  }, 120_000);

  /* The hardest an hour can be pressed: the line about each new inspiration goes first, as it did before. */
  it("is finished after somebody who saved every minute for two hours stops", async () => {
    const { profile } = await person();
    await minutes(120, async () => { await save(profile, false); });
    const during = ran.length;
    await minutes(12 * 60);
    expect(await t.sql`SELECT type FROM background_jobs WHERE status = 'pending'`, `${during} ran while they saved`).toHaveLength(0);
    expect(count("derive_signals")).toBe(120);
  }, 240_000);
});

describe("two workers at once", () => {
  it.each(["a", "b", "c", "d", "e"])("never both take the last start (%s)", async () => {
    const { account, profile } = await person();
    await spend(profile, HOUR - 1);
    for (let i = 0; i < 6; i += 1) await say(profile);
    const taken = await Promise.all([1, 2, 3, 4].map(() => store.claimNext(new Date(now))));
    expect(taken.filter(Boolean)).toHaveLength(1);
    /* Claimed and not sent yet: it holds its place all the same. */
    expect(await used(account)).toBe(HOUR);
  });

  it("never both take the last one of what nobody waits on, and the loser serves somebody else", async () => {
    const mine = await person(), theirs = await person();
    await spend(mine.profile, UNATTENDED - 1);
    for (let i = 0; i < 6; i += 1) await ask(mine.profile, "derive_signals");
    now += 1_000;
    await ask(theirs.profile, "reembed_signal");
    await Promise.all([drain(), drain()]);
    expect(count("derive_signals")).toBe(1);
    expect(count("reembed_signal")).toBe(1);
    expect(await used(mine.account)).toBeLessThanOrEqual(UNATTENDED + 1);
  });
});
