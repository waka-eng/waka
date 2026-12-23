#!/usr/bin/env tsx
/**
 * PODS AND THE ORGANIZER'S CONSOLE, MEASURED (goal `the-week-comes-home`,
 * tasks F4 and G1; goal Phase 4c).
 *
 * The organizer never touches the database: in a browser, at
 * `/cohort-console`, they make the cohort, copy its link, enter the week's
 * talks on Seoul time, read who joined and said yes to the notice, ask for
 * pods, take one member out, write the pod's line and approve. Six students
 * join by the link (four say yes to a pod, one with a city; two do not), and
 * each puts a save in the cohort. Then, measured:
 *
 *   1. the schedule entered on Seoul time is stored as those instants;
 *   2. the roster names every student and their yes to the notice, and the
 *      page carries none of their words;
 *   3. a proposal holds only the students who said yes, and its trace names
 *      only cohort-visible saves; a private save is in no response;
 *   4. nothing is a pod until approved; after approval the members are
 *      seated, and a member opening `/week` sees the pod by name.
 *
 * ── RUNNING IT ──────────────────────────────────────────────────────────────
 *
 *     WAKA_COHORTS=1 WAKA_COHORT_ORGANIZERS=cohort-organizer@e2e.waka.test \
 *       pnpm dev:local                                 # terminal A
 *     DB_CONNECTION_URL=<the same local database> pnpm e2e:pods   # terminal B
 *
 * No model calls.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { launchChromium } from "./browser";
import { DEFAULT_BASE_URL, deleteAccount, health, signUp, type Session } from "./organic";

const ORGANIZER_EMAIL = process.env.WAKA_E2E_ORGANIZER_EMAIL ?? "cohort-organizer@e2e.waka.test";
const ORGANIZER_PASSWORD = `organizer-${randomBytes(12).toString("hex")}`;
const PRIVATE = `PRIVATE-${randomBytes(4).toString("hex")}`;
const SHARED = `shared-${randomBytes(4).toString("hex")}`;
const args = process.argv.slice(2);
const baseUrl = (args.includes("--base-url") ? args[args.indexOf("--base-url") + 1] : undefined) ?? DEFAULT_BASE_URL;
const keepData = args.includes("--keep-data");
const dbUrl = process.env.DB_CONNECTION_URL;

async function call<T>(session: Session, method: string, path: string, body?: unknown): Promise<{ status: number; json: T; text: string }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { accept: "application/json", authorization: `Bearer ${session.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, json: (text ? JSON.parse(text) : null) as T, text };
}
const step = (name: string) => console.log(`  · ${name}`);

async function main() {
  assert.ok(dbUrl, "set DB_CONNECTION_URL to the local stack's database");
  await health(baseUrl);
  const sql = postgres(dbUrl, { max: 2 });
  const made: Session[] = [];
  const browser = await launchChromium();
  try {
    const organizer = await signUp({ baseUrl, email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD, name: "Cohort Organizer" })
      .catch((error) => { throw new Error(`the organizer account already exists: delete ${ORGANIZER_EMAIL} first. ${String(error)}`); });
    made.push(organizer);
    /* The address is proven by the email link in life; here, by the test. */
    await sql`UPDATE accounts SET email_verified_at = now() WHERE id = ${organizer.accountId}`;
    const origin = new URL(baseUrl).origin;
    const desk = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: "ko-KR" });
    await desk.addCookies([{ name: "waka_session", value: organizer.token, url: origin, httpOnly: true, secure: true, sameSite: "Lax" }]);
    const page = await desk.newPage();

    step("the organizer makes the cohort and enters two talks on Seoul time, in the browser");
    await page.goto(`${baseUrl}/cohort-console`);
    await page.locator('[data-act="make"]').waitFor();
    await page.locator('[data-console] input').first().fill("Pods e2e 기수");
    await page.locator('[data-act="make"]').click();
    const link = await page.locator("[data-link] input").inputValue();
    const joinCode = link.split("/join/")[1]!;
    assert.match(joinCode, /^[A-Z0-9]{8}$/, `the join link: ${link}`);
    for (const [title, starts, ends] of [["첫 talk: Founders", "2027-01-24T10:00", "2027-01-24T11:00"], ["Second talk: 두 번째", "2027-01-24T13:00", "2027-01-24T14:00"]] as const) {
      await page.locator('[data-act="add-talk"]').click();
      const talk = page.locator("[data-talk]").last();
      await talk.locator("input").nth(0).fill(title);
      await talk.locator('input[type="datetime-local"]').nth(0).fill(starts);
      await talk.locator('input[type="datetime-local"]').nth(1).fill(ends);
    }
    await page.locator('[data-act="keep-schedule"]').click();
    await page.locator("[data-schedule-said]").waitFor();
    const [cohort] = await sql`SELECT id FROM groups WHERE join_code = ${joinCode}`;
    const stored = await sql`SELECT title, starts_at, ends_at FROM group_moments WHERE group_id = ${cohort!.id} ORDER BY starts_at`;
    assert.deepEqual(stored.map((m) => [m.title, new Date(m.starts_at).toISOString(), new Date(m.ends_at).toISOString()]), [
      ["첫 talk: Founders", "2027-01-24T01:00:00.000Z", "2027-01-24T02:00:00.000Z"],
      ["Second talk: 두 번째", "2027-01-24T04:00:00.000Z", "2027-01-24T05:00:00.000Z"],
    ]);
    console.log("    1. the talks entered on Seoul time are stored as those instants");
    const moments = await call<{ moments: Array<{ id: string }> }>(organizer, "GET", `/api/groups/${cohort!.id}/moments`);

    step("six students join by the link; four say yes to a pod");
    const names = ["지원 Jiwon", "Sam 샘", "민서 Minseo", "Alex 알렉스", "하린 Harin", "Dana 다나"];
    const students: Session[] = [];
    const preview = await fetch(`${baseUrl}/api/groups/join/${joinCode}?locale=ko-KR`).then((r) => r.json()) as { notice: { version: string } };
    for (const [i, name] of names.entries()) {
      const student = await signUp({ baseUrl, name });
      made.push(student); students.push(student);
      assert.equal((await call(student, "POST", "/api/groups/join", { code: joinCode, noticeVersion: preview.notice.version, locale: "ko-KR" })).status, 200);
      const shared = await call<{ inspiration: { id: string } }>(student, "POST", "/api/inspirations", { text: `${SHARED} ${name}`, kind: "note", source: "app" });
      assert.ok(shared.status < 300, shared.text);
      const id = (shared.json as unknown as { inspiration?: { id: string }; id?: string }).inspiration?.id ?? (shared.json as unknown as { id: string }).id;
      assert.equal((await call(student, "PUT", `/api/inspirations/${id}/groups/${cohort!.id}`, { momentId: moments.json.moments[i % 2]!.id })).status, 200);
      assert.ok((await call(student, "POST", "/api/inspirations", { text: `${PRIVATE} ${name}`, kind: "note", source: "app" })).status < 300);
      if (i < 4) assert.equal((await call(student, "PUT", `/api/groups/${cohort!.id}/pod-yes`, { city: i === 0 ? "서울" : null })).status, 200);
    }

    step("the roster, read in the browser");
    await page.reload();
    await page.locator("[data-person]").first().waitFor();
    const roster = await page.locator("[data-roster]").innerText();
    for (const name of names) assert.ok(roster.includes(name), `the roster names ${name}`);
    assert.equal(await page.locator("[data-consented]").count(), 6, "each student's yes to the notice is shown");
    assert.equal(await page.locator("[data-pod-yes]").count(), 4);
    const body = await page.locator("body").innerText();
    assert.ok(!body.includes(SHARED) && !body.includes(PRIVATE), "the console carries none of their words");
    console.log("    2. the roster names all six and their yes to the notice, with none of their words");

    step("pods: propose, take one out, write the line, approve");
    const proposed = page.waitForResponse((r) => r.url().includes("/pod-proposals") && r.request().method() === "POST");
    await page.locator('[data-act="propose"]').click();
    const proposalText = await (await proposed).text();
    assert.ok(!proposalText.includes(PRIVATE) && !proposalText.includes(SHARED), "no words in the proposal");
    const proposal = JSON.parse(proposalText) as { proposals: Array<{ members: Array<{ profileId: string }>; trace: { read: string; members: Array<{ cohortSaves: string[] }> } }> };
    const yes = new Set(students.slice(0, 4).map((s) => s.profileId));
    assert.equal(proposal.proposals.length, 1);
    assert.deepEqual(new Set(proposal.proposals[0]!.members.map((m) => m.profileId)), yes, "only those who said yes");
    const read = proposal.proposals[0]!.trace.members.flatMap((m) => m.cohortSaves);
    const visible = new Set((await sql`SELECT inspiration_id FROM group_inspirations WHERE group_id = ${cohort!.id}`).map((r) => r.inspiration_id as string));
    assert.ok(read.length === 4 && read.every((id) => visible.has(id)), "the trace names only cohort-visible saves");
    assert.equal((await sql`SELECT count(*)::int AS n FROM groups WHERE kind = 'pod' AND parent_group_id = ${cohort!.id}`)[0]!.n, 0, "nothing is a pod before approval");
    console.log("    3. one proposal: the four who said yes; its trace reads only their cohort saves");

    await page.locator('[data-act="take-member-out"]').last().click();
    await page.locator("[data-proposal] input").fill("작게 시작하는 사람들 start small");
    await page.locator('[data-act="approve"]').click();
    await page.locator("[data-decided]").waitFor();
    const [pod] = await sql`SELECT id FROM groups WHERE kind = 'pod' AND parent_group_id = ${cohort!.id}`;
    const seated = (await sql`SELECT profile_id FROM group_members WHERE group_id = ${pod!.id}`).map((r) => r.profile_id as string);
    assert.equal(seated.length, 3);
    assert.ok(seated.every((id) => yes.has(id)));

    step("a member opens the week and sees the pod by name");
    const member = students.find((s) => s.profileId === seated[0])!;
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR", hasTouch: true, isMobile: true });
    await phone.addCookies([{ name: "waka_session", value: member.token, url: origin, httpOnly: true, secure: true, sameSite: "Lax" }]);
    const week = await phone.newPage();
    await week.goto(`${baseUrl}/week`);
    await week.locator('[data-place="cohort"]').click();
    await week.locator("[data-pod]").waitFor();
    const podText = await week.locator("[data-pod]").innerText();
    assert.ok(podText.includes("작게 시작하는 사람들 start small"));
    const seatedNames = names.filter((_, i) => seated.includes(students[i]!.profileId));
    for (const name of seatedNames) assert.ok(podText.includes(name), `the pod names ${name}`);
    console.log("    4. approved: three seated; a member sees the pod's line and its members by name");
    console.log("pods: every step passed");
  } finally {
    await browser.close();
    if (!keepData) for (const session of made) await deleteAccount(session).catch(() => undefined);
    await sql.end();
  }
}

main().catch((error) => { console.error(`pods: FAILED — ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1; });
