#!/usr/bin/env tsx
/**
 * THE COHORT, END TO END (goal `the-week-comes-home`, gate C).
 *
 * Two students and an organizer, against the real stack:
 *
 *   1. the organizer makes a cohort and its schedule;
 *   2. student A opens the link IN A KAKAOTALK BROWSER, signed out, makes an
 *      account with email, comes back to the link and joins;
 *   3. student B joins by the code over HTTP, with a KakaoTalk user agent;
 *   4. A keeps two saves, puts ONE in the cohort under a moment;
 *   5. B reads the field and finds A's save by A's name, under the moment;
 *   6. A's private save — its id and its words — is in NO group response
 *      either student or the organizer receives;
 *   7. B leaves: B's reads are refused and B's put-in save is gone;
 *   8. A erases the account: A's save is gone from the organizer's field.
 *
 * ── RUNNING IT ──────────────────────────────────────────────────────────────
 *
 *     WAKA_COHORTS=1 WAKA_COHORT_ORGANIZERS=cohort-organizer@e2e.waka.test \
 *       pnpm dev:local                                 # terminal A
 *     DB_CONNECTION_URL=<the same local database> \
 *       pnpm e2e:groups [--base-url <url>] [--keep-data] # terminal B
 *
 * The flag is on only in that local process. It spends no model calls: the
 * saves are read by nothing this suite waits for.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { launchChromium } from "./browser";
import { DEFAULT_BASE_URL, capture, deleteAccount, generateTestEmail, health, login, signUp, statusOf, type Session } from "./organic";

const KAKAO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5";
const ORGANIZER_EMAIL = process.env.WAKA_E2E_ORGANIZER_EMAIL ?? "cohort-organizer@e2e.waka.test";
/* Fresh each run and never written down: the organizer is deleted at the end. */
const ORGANIZER_PASSWORD = `organizer-${randomBytes(12).toString("hex")}`;
const STUDENT_PASSWORD = `student-${randomBytes(12).toString("hex")}`;

const args = process.argv.slice(2);
const baseUrl = (args.includes("--base-url") ? args[args.indexOf("--base-url") + 1] : undefined) ?? DEFAULT_BASE_URL;
const keepData = args.includes("--keep-data");

async function call<T>(session: Session | null, method: string, path: string, body?: unknown, userAgent?: string): Promise<{ status: number; json: T; text: string }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      accept: "application/json",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(session ? { authorization: `Bearer ${session.token}` } : {}),
      ...(userAgent ? { "user-agent": userAgent } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : null) as T, text };
}

const step = (name: string) => console.log(`  · ${name}`);

/* An organizer's email must be verified before the allow-list counts it. A
   password sign-up has no way to prove it over HTTP here, so the suite marks
   it in the local database it was pointed at (DB_CONNECTION_URL). */
async function organizerSession(): Promise<Session> {
  const dbUrl = process.env.DB_CONNECTION_URL;
  assert.ok(dbUrl, "set DB_CONNECTION_URL to the local stack's database: the organizer's email is marked verified there");
  const organizer = await signUp({ baseUrl, email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD, name: "Cohort Organizer" })
    .catch((error) => { throw new Error(`the organizer account already exists (a run that did not finish?): delete ${ORGANIZER_EMAIL} first. ${String(error)}`); });
  const sql = postgres(dbUrl, { max: 1 });
  try { await sql`UPDATE accounts SET email_verified_at = now() WHERE id = ${organizer.accountId}`; } finally { await sql.end(); }
  return organizer;
}

async function main() {
  await health(baseUrl);
  const made: Session[] = [];
  const responses: string[] = [];
  const keep = <T,>(r: { status: number; json: T; text: string }) => { responses.push(r.text); return r; };

  step("the organizer makes a cohort and its schedule");
  const organizer = await organizerSession();
  const created = await call<{ cohort: { id: string; joinCode: string; name: string } }>(organizer, "POST", "/api/groups", { name: "창업 캠프 Winter e2e", timezone: "Asia/Seoul" });
  assert.equal(created.status, 201, `create: ${created.text}`);
  const { id: cohortId, joinCode } = created.json.cohort;
  const start = new Date(Date.now() - 60 * 60_000);
  const schedule = await call<{ moments: Array<{ id: string; title: string }> }>(organizer, "PUT", `/api/groups/${cohortId}/moments`, {
    moments: [{ title: "첫 번째 talk: Why we build", speaker: "Guest 연사", startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 2 * 60 * 60_000).toISOString() }],
  });
  assert.equal(schedule.status, 200, `schedule: ${schedule.text}`);
  const momentId = schedule.json.moments[0]!.id;

  step("student A opens the link inside KakaoTalk, signed out, signs up with email, gives a name and joins");
  const emailA = generateTestEmail();
  const browser = await launchChromium();
  try {
    const context = await browser.newContext({ userAgent: KAKAO, locale: "ko-KR" });
    const page = await context.newPage();
    await page.goto(`${baseUrl}/join/${joinCode}`);
    await page.getByRole("heading", { name: "창업 캠프 Winter e2e" }).waitFor();
    assert.ok(await page.locator("[data-kakao-hint]").isVisible(), "inside KakaoTalk the page says how to reach a real browser");
    await page.locator('[data-act="sign-up"]').click();
    await page.waitForURL(/\/login\?signup=1/);
    await page.locator('input[type="email"]').fill(emailA);
    await page.locator('input[type="password"]').first().fill(STUDENT_PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(new RegExp(`/join/${joinCode}$`), { timeout: 30_000 });
    /* signed up by email with no name: the door asks for the one classmates will see */
    await page.locator('[data-field="name"]').fill("지민 Jimin");
    await page.locator('[data-act="join"]').click();
    await page.locator('[data-act="continue"]').waitFor();
    await context.close();
  } finally {
    await browser.close();
  }
  const a = await login({ baseUrl, email: emailA, password: STUDENT_PASSWORD });
  made.push(a);

  step("student B joins by the code with a KakaoTalk user agent");
  const b = await signUp({ baseUrl, password: STUDENT_PASSWORD, name: "학생 B" });
  made.push(b);
  const preview = keep(await call<{ name: string; notice: { version: string } }>(null, "GET", `/api/groups/join/${joinCode}?locale=ko-KR`, undefined, KAKAO));
  assert.equal(preview.status, 200);
  assert.deepEqual(Object.keys(preview.json).sort(), ["name", "notice"], "the signed-out preview carries the name and the notice only");
  const joined = await call(b, "POST", "/api/groups/join", { code: joinCode, noticeVersion: preview.json.notice.version, locale: "ko-KR" }, KAKAO);
  assert.equal(joined.status, 200, `join: ${joined.text}`);

  step("A keeps two saves and puts one in the cohort");
  const shared = await capture(a, { text: "Shipping small every day beats one big launch. 매일 조금씩." });
  const secret = await capture(a, { text: "Private: 아직 아무에게도 말하지 않은 계획 e2e-secret-7f3a" });
  const placed = await call(a, "PUT", `/api/inspirations/${shared.id}/groups/${cohortId}`, { momentId });
  assert.equal(placed.status, 200, `place: ${placed.text}`);
  assert.equal((await call(b, "PUT", `/api/inspirations/${secret.id}/groups/${cohortId}`, { momentId })).status, 404, "B cannot put A's save in");

  step("B reads the field and finds A's save under the moment");
  const field = keep(await call<{ saves: Array<{ inspirationId: string; text: string; momentId: string | null; mine: boolean; saver: { name: string } }> }>(b, "GET", `/api/groups/${cohortId}/field?moment=${momentId}`));
  assert.equal(field.status, 200);
  assert.deepEqual(field.json.saves.map((s) => [s.inspirationId, s.momentId, s.mine]), [[shared.id, momentId, false]]);
  for (const viewer of [a, b, organizer]) {
    keep(await call(viewer, "GET", "/api/groups"));
    keep(await call(viewer, "GET", `/api/groups/${cohortId}/moments`));
    keep(await call(viewer, "GET", `/api/groups/${cohortId}/field`));
  }

  step("B keeps the same moment: each is named to the other, the private keeper never (task D)");
  const bKept = await capture(b, { text: "Same talk, 같은 순간: small every day." });
  const organizerPrivate = await capture(organizer, { text: "Shipping small every day beats one big launch. 매일 조금씩." });
  const keptAt = Date.now();
  assert.equal((await call(b, "PUT", `/api/inspirations/${bKept.id}/groups/${cohortId}`, { momentId })).status, 200);
  type WhoElse = { people: Array<{ profileId: string; name: string; hue: number }> };
  const toA = keep(await call<WhoElse>(a, "GET", `/api/inspirations/${shared.id}/who-else`));
  const toB = keep(await call<WhoElse>(b, "GET", `/api/inspirations/${bKept.id}/who-else`));
  const namedWithin = Date.now() - keptAt;
  assert.equal(toA.status, 200, `who-else: ${toA.text}`);
  const aName = field.json.saves[0]!.saver.name;
  assert.equal(aName, "지민 Jimin", "A is named by the name given at the door");
  assert.equal(toA.json.people.length, 1, "A sees exactly B");
  assert.equal(toB.json.people.length, 1, "B sees exactly A");
  assert.equal(toB.json.people[0]!.name, aName, "B is told A's name");
  assert.equal(toA.json.people[0]!.name, "학생 B", "A is told B's name");
  for (const reply of [toA, toB]) {
    assert.ok(!reply.text.includes(organizerPrivate.id), "a private keeper's save reached who-else");
    assert.deepEqual(Object.keys(reply.json).sort(), ["people"], "who-else carries names, never a count");
  }
  assert.ok(namedWithin < 20_000, `named after ${namedWithin}ms, past KEPT_STAY_MS`);
  console.log(`    named to each other ${namedWithin}ms after B kept it`);

  step("the private save is in no group response");
  for (const text of responses) {
    assert.ok(!text.includes(secret.id), "a private save's id reached a group response");
    assert.ok(!text.includes("e2e-secret-7f3a"), "a private save's words reached a group response");
  }

  step("the organizer cannot leave: the schedule would have nobody");
  assert.equal((await call(organizer, "POST", `/api/groups/${cohortId}/leave`)).status, 409);

  step("B leaves: B's reads are refused");
  const bSave = await capture(b, { text: "B was here, 잠깐." });
  assert.equal((await call(b, "PUT", `/api/inspirations/${bSave.id}/groups/${cohortId}`, {})).status, 200);
  assert.equal((await call(b, "POST", `/api/groups/${cohortId}/leave`)).status, 200);
  assert.equal(await statusOf({ baseUrl, token: b.token, path: `/api/groups/${cohortId}/field` }), 404);
  const afterLeave = await call<{ saves: Array<{ inspirationId: string }> }>(organizer, "GET", `/api/groups/${cohortId}/field`);
  assert.ok(!afterLeave.json.saves.some((s) => s.inspirationId === bSave.id), "a leaver's save stayed in the cohort");

  step("A erases the account: A's save is gone from the field");
  await deleteAccount(a);
  made.splice(made.indexOf(a), 1);
  const afterErase = await call<{ saves: Array<{ inspirationId: string }> }>(organizer, "GET", `/api/groups/${cohortId}/field`);
  assert.deepEqual(afterErase.json.saves, []);

  if (!keepData) for (const session of [...made, organizer]) await deleteAccount(session).catch(() => undefined);
  console.log("groups: every step passed");
}

main().catch((error) => {
  console.error(`groups: FAILED — ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
