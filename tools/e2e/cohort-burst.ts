#!/usr/bin/env tsx
/**
 * 150 STUDENTS SAVE AT ONCE (goal `the-week-comes-home`, task H1).
 *
 * A talk ends and everyone keeps something in the same moment. 150 students
 * each keep one save with a picture and put it in the cohort, through the
 * steps the phone takes: ask for an upload address, send the picture, keep
 * the save, place it in the cohort.
 *
 * The plan allows two minutes. This spreads the starts over `--seconds`
 * (default 20), which is six times harder and lets it finish in a minute.
 *
 *   zero lost      every student's save, picture and placement is in the
 *                  database, once, with its reading queued
 *   acknowledged   every "kept" answer comes back in under 3 s
 *   once           sending the same save again adds nothing
 *
 * WHAT IT DOES NOT SHOW. It runs a local API process, a local Postgres and
 * the object-store stub, so it proves our code under the load and not AWS
 * Lambda's or Neon's limits. The queue's drain is off: no model is reached
 * and nothing is spent. The same burst on dev would start about 600 real
 * model jobs, so that run waits for the founder's yes (ruling 4).
 *
 *     DB_CONNECTION_URL=<a local Postgres> pnpm e2e:cohort-burst [--students 150] [--seconds 20]
 *
 * It makes its own database on that server and drops it at the end. It
 * refuses any server that is not on this machine.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

import { renderTextPng } from "./fixture-server";
import { startS3Stub } from "./s3-stub";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const flag = (name: string, fallback: number) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : Number(process.argv[at + 1]);
};
const STUDENTS = flag("students", 150);
const SECONDS = flag("seconds", 20);
const ACK_LIMIT_MS = 3_000;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const share = (sorted: number[], p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]!);

async function main() {
  const given = new URL(process.env.DB_CONNECTION_URL ?? "");
  assert.ok(["127.0.0.1", "localhost"].includes(given.hostname), "this makes and drops a database: only on a local server");
  const database = `waka_burst_${randomBytes(4).toString("hex")}`;
  const admin = postgres(given.href, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE "${database}"`);
  const url = new URL(given.href);
  url.pathname = `/${database}`;
  const secret = randomBytes(32).toString("hex");
  const objects = await startS3Stub();
  /* the stub says every upload; here only the measurements are worth reading */
  const log = console.log.bind(console);
  console.log = (...line) => { if (!String(line[0]).startsWith("[s3-stub]")) log(...line); };
  const port = 3900 + Math.floor(Math.random() * 90);
  const base = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH, HOME: process.env.HOME, DB_CONNECTION_URL: url.href, JWT_SECRET: secret, PORT: String(port), WAKA_STAGE: "test",
    WAKA_COHORTS: "1", WAKA_BACKGROUND_JOB_AUTODRAIN: "0", WAKA_API_DOTENV_PATH: "/dev/null",
    ATTACHMENTS_BUCKET: "waka-burst", ATTACHMENTS_ENDPOINT: objects.url, AWS_REGION: "us-west-2", AWS_ACCESS_KEY_ID: "stub", AWS_SECRET_ACCESS_KEY: "stub",
  };
  const migrated = spawnSync("pnpm", ["-s", "db:migrate"], { cwd: root, env, encoding: "utf8" });
  assert.equal(migrated.status, 0, `migrations failed: ${migrated.stdout.slice(-600)}${migrated.stderr.slice(-600)}`);
  const sql = postgres(url.href, { max: 4, onnotice: () => {} });
  let said = "";
  const api = spawn(resolve(root, "node_modules/.bin/tsx"), ["src/server.ts"], { cwd: resolve(root, "packages/api"), env });
  api.stdout.on("data", (chunk) => { said += chunk; });
  api.stderr.on("data", (chunk) => { said += chunk; });
  try {
    for (let tries = 0; ; tries += 1) {
      if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
      assert.ok(tries < 120 && api.exitCode === null, `the API did not start: ${said.slice(-800)}`);
      await wait(250);
    }
    process.env.JWT_SECRET = secret;
    const { signSessionToken } = await import("../../packages/api/src/lib/auth.js");
    const { hashSessionToken } = await import("../../packages/api/src/lib/session.js");

    const [group] = await sql`INSERT INTO groups (name, kind, join_code) VALUES ('Burst 기수', 'cohort', ${randomBytes(6).toString("hex")}) RETURNING id`;
    const [moment] = await sql`INSERT INTO group_moments (group_id, title, starts_at, ends_at)
      VALUES (${group!.id}, '지금 talk', now() - interval '1 hour', now() + interval '10 minutes') RETURNING id`;
    const students = await Promise.all(Array.from({ length: STUDENTS }, async (_, i) => {
      const [account] = await sql`INSERT INTO accounts (email, email_verified_at) VALUES (${`burst-${i}@e2e.waka.test`}, now()) RETURNING id`;
      const [profile] = await sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', ${`학생 ${i}`}, 'ko-KR') RETURNING id`;
      const token = await signSessionToken({ profileId: profile!.id as string, email: `burst-${i}@e2e.waka.test` });
      await sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${await hashSessionToken(token)}, now() + interval '1 hour')`;
      await sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${profile!.id})`;
      return { i, token, profileId: profile!.id as string, text: `저장 ${i}: a small team, 작은 팀`, requestId: randomUUID(), picture: renderTextPng(`SAVE ${i}`) };
    }));

    type Student = (typeof students)[number];
    const call = async (who: Student, method: string, path: string, body: unknown, headers: Record<string, string> = {}) => {
      const from = performance.now();
      const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${who.token}`, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
      const text = await response.text();
      return { status: response.status, ms: performance.now() - from, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
    };
    const acks: number[] = [], whole: number[] = [], wrong: string[] = [];
    const bodies = new Map<string, unknown>();
    const keep = async (who: Student) => {
      const pressed = performance.now();
      const ticket = await call(who, "POST", "/api/attachments/presign", { filename: "screenshot.png", contentType: "image/png", size: who.picture.byteLength });
      if (ticket.status !== 200) return void wrong.push(`upload address ${ticket.status}: ${ticket.text.slice(0, 120)}`);
      const headers = new Headers(ticket.json.headers ?? {});
      headers.delete("content-length");
      headers.set("content-type", "image/png");
      const put = await fetch(ticket.json.uploadUrl, { method: "PUT", headers, body: new Uint8Array(who.picture) });
      if (!put.ok) return void wrong.push(`picture ${put.status}`);
      const body = { text: who.text, kind: "image", source: "app", attachments: [{ type: "image", key: ticket.json.key, contentType: "image/png", size: who.picture.byteLength }] };
      bodies.set(who.profileId, body);
      const kept = await call(who, "POST", "/api/inspirations", body, { "Idempotency-Key": who.requestId });
      acks.push(kept.ms);
      if (kept.status !== 201) return void wrong.push(`save ${kept.status}: ${kept.text.slice(0, 160)}`);
      const placed = await call(who, "PUT", `/api/inspirations/${kept.json.inspiration.id}/groups/${group!.id}`, { momentId: moment!.id });
      if (placed.status >= 300) wrong.push(`placement ${placed.status}: ${placed.text.slice(0, 120)}`);
      whole.push(performance.now() - pressed);
    };

    console.log(`${STUDENTS} students, one save with a picture each, started over ${SECONDS} s`);
    const began = performance.now();
    await Promise.all(students.map(async (who) => { await wait((who.i / STUDENTS) * SECONDS * 1_000); await keep(who); }));
    const took = performance.now() - began;

    const again = await Promise.all(students.slice(0, 20).map((who) => call(who, "POST", "/api/inspirations", bodies.get(who.profileId), { "Idempotency-Key": who.requestId })));
    const [count] = await sql`SELECT
      (SELECT count(*)::int FROM inspirations) AS saves,
      (SELECT count(DISTINCT profile_id)::int FROM inspirations) AS savers,
      (SELECT count(*)::int FROM attachments WHERE inspiration_id IS NOT NULL) AS pictures,
      (SELECT count(*)::int FROM group_inspirations WHERE group_id = ${group!.id} AND group_moment_id = ${moment!.id}) AS placed,
      (SELECT count(DISTINCT profile_id)::int FROM background_jobs WHERE type = 'enrich_attachment') AS readings,
      (SELECT count(*)::int FROM background_jobs) AS jobs`;
    acks.sort((a, b) => a - b); whole.sort((a, b) => a - b);

    console.log(`  all done in ${(took / 1000).toFixed(1)} s`);
    console.log(`  kept:       ${count!.saves} saves by ${count!.savers} students, ${count!.pictures} pictures, ${count!.placed} in the cohort, ${count!.readings} waiting to be read (${count!.jobs} jobs)`);
    if (acks.length) console.log(`  answered:   half in ${share(acks, 0.5)} ms, 95% in ${share(acks, 0.95)} ms, slowest ${share(acks, 1)} ms (limit ${ACK_LIMIT_MS} ms)`);
    if (whole.length) console.log(`  press to in the cohort: half in ${share(whole, 0.5)} ms, slowest ${share(whole, 1)} ms`);
    if (wrong.length) console.log(`  refused:    ${wrong.length}\n    ${[...new Set(wrong)].slice(0, 5).join("\n    ")}`);
    assert.deepEqual([wrong.length, count!.saves, count!.savers, count!.pictures, count!.placed, count!.readings], [0, STUDENTS, STUDENTS, STUDENTS, STUDENTS, STUDENTS], "a save was lost, doubled or refused");
    assert.ok(again.every((r) => r.status === 200), `a repeated save was not recognised: ${again.map((r) => r.status)}`);
    assert.ok(acks.at(-1)! < ACK_LIMIT_MS, `the slowest answer took ${share(acks, 1)} ms`);
    console.log("  pass: none lost, none doubled, every answer in time");
  } finally {
    api.kill();
    await sql.end({ timeout: 5 }).catch(() => {});
    await objects.close();
    await admin.unsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin.end({ timeout: 5 });
  }
}

main().then(() => process.exit(0), (error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
