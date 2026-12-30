#!/usr/bin/env tsx
/**
 * THE WEEK ON A PHONE, MEASURED (goal `the-week-comes-home`, gate E).
 *
 * A cohort with a talk on now, a student on a 390-wide phone in Korean,
 * against the real stack (uploads go to the local object-store stub that
 * `pnpm dev:local` starts). Each criterion is measured, not assumed:
 *
 *   1. open the week during the talk, press its note and be typing in it in
 *      under 3 s (the caret is the person's to place since 2026-12-28);
 *   2. a marked line is a save; an unmarked line is in no table but `notes`
 *      (every text and JSON column of every other table is searched);
 *   3. from home, a screenshot is kept in under 5 s (from choosing it to the
 *      save and its picture being in the database);
 *   4. ten screenshots import at once: choosing them is all, ten saves, a
 *      picture each (a save holds at most six; a screenshot is a thing that moved you);
 *   5. a save made with the network cut waits, says so on home, and arrives by
 *      itself when it returns, staying private (nothing saved on home enters
 *      the cohort automatically);
 *   6. a line marked publicly during the talk enters the cohort, can be taken
 *      out from the talk page, and put back in;
 *   7. text reflows at 200%: at half the width, no place scrolls sideways.
 *
 * Saves are made on home's one note screen (the week's own bar went on
 * 2026-12-28), so 3 to 5 start there. `saves-wait.ts` holds what waiting must
 * survive, with a stand-in for the server; this is once through the real one.
 *
 * ── RUNNING IT ──────────────────────────────────────────────────────────────
 *
 *     WAKA_COHORTS=1 WAKA_COHORT_ORGANIZERS=cohort-organizer@e2e.waka.test \
 *       pnpm dev:local                                 # terminal A
 *     DB_CONNECTION_URL=<the same local database> \
 *       pnpm e2e:week [--base-url <url>] [--keep-data]   # terminal B
 *
 * The flag is on only in that local process. It spends no model calls that
 * this suite waits for.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import postgres from "postgres";
import { launchChromium } from "./browser";
import { DEFAULT_BASE_URL, deleteAccount, health, signUp, type Session } from "./organic";

const ORGANIZER_EMAIL = process.env.WAKA_E2E_ORGANIZER_EMAIL ?? "cohort-organizer@e2e.waka.test";
const ORGANIZER_PASSWORD = `organizer-${randomBytes(12).toString("hex")}`;
const UNMARKED = `e2e-unmarked-${randomBytes(4).toString("hex")}`;
const KEEP = `KEEP 작은 팀 ${randomBytes(3).toString("hex")}`;
const SHARED = `SHARED 함께 보는 문장 ${randomBytes(3).toString("hex")}`;
const OFFLINE = `offline 지하 강의실 ${randomBytes(3).toString("hex")}`;

/* Home's bar and its note screen, as `saves-wait.ts` presses them. */
const HOME_FIELD = ".waka-home-bar-field", NOTE_FIELD = "textarea.jar-composer-text", SAVE = ".waka-dock-save", WAITING = ".waka-home-bar-notice[data-waiting]";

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

/** A real PNG, `n` pixels wide, so each screenshot is a distinct file. */
function png(n: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(n, 0); header.writeUInt32BE(1, 4); header[8] = 8; header[9] = 2;
  const raw = Buffer.concat([Buffer.from([0]), Buffer.alloc(n * 3, 120)]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const step = (name: string) => console.log(`  · ${name}`);
const verdict = (name: string, measured: number, limit: number) => {
  console.log(`    ${name}: ${measured}ms (criterion < ${limit}ms) — ${measured < limit ? "pass" : "FAIL"}`);
  assert.ok(measured < limit, `${name} took ${measured}ms`);
};

async function until<T>(read: () => Promise<T | null | undefined | false>, timeoutMs: number, what: string): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error(`waited ${timeoutMs}ms for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function main() {
  assert.ok(dbUrl, "set DB_CONNECTION_URL to the local stack's database");
  await health(baseUrl);
    const sql = postgres(dbUrl, { max: 2 });
    const made: Session[] = [];
    let createdCohortId: string | null = null;
  const browser = await launchChromium();
  try {
    step("an organizer makes a cohort with a talk on now; a student joins");
    const organizer = await signUp({ baseUrl, email: ORGANIZER_EMAIL, password: ORGANIZER_PASSWORD, name: "Cohort Organizer" })
      .catch((error) => { throw new Error(`the organizer account already exists (a run that did not finish?): delete ${ORGANIZER_EMAIL} first. ${String(error)}`); });
    made.push(organizer);
    await sql`UPDATE accounts SET email_verified_at = now() WHERE id = ${organizer.accountId}`;
    const created = await call<{ cohort: { id: string; joinCode: string } }>(organizer, "POST", "/api/groups", { name: "Week e2e 기수", timezone: "Asia/Seoul" });
    assert.equal(created.status, 201, created.text);
    const { id: cohortId, joinCode } = created.json.cohort;
    createdCohortId = cohortId;
    const now = Date.now();
    const schedule = await call<{ moments: Array<{ id: string; title: string }> }>(organizer, "PUT", `/api/groups/${cohortId}/moments`, {
      moments: [{ title: "지금 talk: Building small", speaker: null, startsAt: new Date(now - 10 * 60_000).toISOString(), endsAt: new Date(now + 50 * 60_000).toISOString() }],
    });
    assert.equal(schedule.status, 200, schedule.text);
    const momentId = schedule.json.moments[0]!.id;
    const student = await signUp({ baseUrl, name: "지민 Jimin" });
    made.push(student);
    const preview = await fetch(`${baseUrl}/api/groups/join/${joinCode}?locale=ko-KR`).then((r) => r.json()) as { notice: { version: string } };
    assert.equal((await call(student, "POST", "/api/groups/join", { code: joinCode, noticeVersion: preview.notice.version, locale: "ko-KR" })).status, 200);

    await sql`UPDATE profiles SET preferred_locale = 'ko-KR' WHERE id = ${student.profileId}`;

    const origin = new URL(baseUrl).origin;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ko-KR", hasTouch: true, isMobile: true });
    await context.addCookies([{ name: "waka_session", value: student.token, url: origin, httpOnly: true, secure: true, sameSite: "Lax" }]);
    const page = await context.newPage();

    step("1. open during the talk and be typing in its note");
    const opened = Date.now();
    await page.goto(`${baseUrl}/week`);
    await page.locator("[data-now-talk]").click();
    const note = page.locator("[data-note] textarea");
    await note.click();
    await page.keyboard.type("첫");
    await until(async () => (await note.inputValue()).includes("첫"), 10_000, "the typed syllable");
    verdict("open to typing in the note", Date.now() - opened, 3_000);

    step("2. a marked line is a save; an unmarked line is nowhere but the note");
    await note.fill(`첫 talk notes\n${KEEP}\n${UNMARKED} 이건 남기지 않음`);
    await note.evaluate((area: HTMLTextAreaElement) => { const at = area.value.indexOf("\n") + 3; area.setSelectionRange(at, at); });
    await page.locator('[data-act="mark"]').click();
    await page.locator("[data-kept]").waitFor();
    const marked = await sql`SELECT i.id, i.text FROM inspirations i JOIN inspiration_note_origins o ON o.inspiration_id = i.id WHERE i.profile_id = ${student.profileId}`;
    assert.deepEqual(marked.map((row) => row.text), [KEEP], "the marked line became the save, and only it");
    const [noteRow] = await sql`SELECT text FROM notes WHERE profile_id = ${student.profileId} AND group_moment_id = ${momentId}`;
    assert.ok(String(noteRow?.text).includes(UNMARKED), "the unmarked line is in the note");
    const columns = await sql`SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name <> 'notes' AND data_type IN ('text', 'character varying', 'jsonb', 'json', 'ARRAY')`;
    const leaks: string[] = [];
    for (const { table_name: table, column_name: column } of columns) {
      const [row] = await sql.unsafe(`SELECT count(*)::int AS n FROM "${table}" WHERE "${column}"::text LIKE '%' || $1 || '%'`, [UNMARKED]);
      if (row!.n) leaks.push(`${table}.${column}`);
    }
    assert.deepEqual(leaks, [], "an unmarked line reached another table");
    console.log(`    searched ${columns.length} columns outside notes: the unmarked line is in none`);
    const [noteId] = await sql`SELECT id FROM notes WHERE profile_id = ${student.profileId} AND group_moment_id = ${momentId}`;
    assert.equal(await page.locator('[data-act="export"]').getAttribute("href"), `/api/notes/${noteId!.id}/export?as=${student.profileId}`);
    const exported = await fetch(`${baseUrl}/api/notes/${noteId!.id}/export`, { headers: { authorization: `Bearer ${student.token}` } });
    const markdown = await exported.text();
    assert.ok(exported.headers.get("content-type")?.includes("text/markdown") && markdown.startsWith("# 지금 talk: Building small") && markdown.includes(`> ${KEEP}`), "export is the note as Markdown, the marked line quoted");
    console.log("    export: one link, the note as Markdown with the marked line quoted");

    const picturesOf = async (since: Date) => sql`SELECT i.id, count(a.id)::int AS pictures FROM inspirations i
      JOIN attachments a ON a.inspiration_id = i.id WHERE i.profile_id = ${student.profileId} AND i.created_at >= ${since} GROUP BY i.id`;

    step("3. a screenshot is kept");
    await page.goto(`${baseUrl}/`);
    await page.locator(HOME_FIELD).waitFor();
    const choose = async (files: Array<{ name: string; mimeType: string; buffer: Buffer }>) => {
      const choosing = page.waitForEvent("filechooser");
      await page.locator(".waka-home-bar-glyph").first().click();
      await (await choosing).setFiles(files);
    };
    const before3 = new Date(Date.now() - 1);
    const chosen = Date.now();
    await choose([{ name: "screenshot-1.png", mimeType: "image/png", buffer: png(3) }]);
    await page.locator(SAVE).click();
    const one = await until(async () => { const rows = await picturesOf(before3); return rows.length ? rows : null; }, 15_000, "the screenshot's save");
    verdict("screenshot to kept", Date.now() - chosen, 5_000);
    assert.deepEqual(one.map((row) => row.pictures), [1]);

    step("4. ten screenshots at once");
    const before4 = new Date();
    const pressed = Date.now();
    await choose(Array.from({ length: 10 }, (_, i) => ({ name: `화면 ${i + 1}.png`, mimeType: "image/png", buffer: png(4 + i) })));
    const ten = await until(async () => { const rows = await picturesOf(before4); return rows.length === 10 ? rows : null; }, 30_000, "ten saves");
    assert.deepEqual(ten.map((row) => row.pictures), Array(10).fill(1), "each screenshot is its own save");
    console.log(`    ten screenshots: ten saves, a picture each, all in ${Date.now() - pressed}ms`);

    step("5. a save made with the network cut arrives by itself and stays private");
    await context.setOffline(true);
    await page.locator(HOME_FIELD).click();
    await page.locator(NOTE_FIELD).fill(OFFLINE);
    await page.locator(SAVE).click();
    await page.locator(NOTE_FIELD).waitFor({ state: "detached" });
    await page.locator(WAITING).waitFor();
    const [early] = await sql`SELECT count(*)::int AS n FROM inspirations WHERE profile_id = ${student.profileId} AND text = ${OFFLINE}`;
    assert.equal(early!.n, 0, "nothing reached the server while offline");
    const restored = Date.now();
    await context.setOffline(false);
    await until(async () => { const [row] = await sql`SELECT count(*)::int AS n FROM inspirations WHERE profile_id = ${student.profileId} AND text = ${OFFLINE}`; return row!.n === 1; }, 15_000, "the offline save");
    console.log(`    arrived ${Date.now() - restored}ms after the network returned, with no press`);
    await page.locator(WAITING).waitFor({ state: "detached" });
    const inCohort = async () => (await sql`SELECT i.id, i.text, g.group_moment_id AS talk FROM group_inspirations g JOIN inspirations i ON i.id = g.inspiration_id WHERE g.group_id = ${cohortId}`)
      .map((row) => [row.text, row.talk]);
    assert.deepEqual(await inCohort(), [], "home saves stay private unless placed explicitly");

    step("6. a line marked publicly enters the cohort, comes out with one press, and goes back in");
    await page.goto(`${baseUrl}/week`);
    await page.locator("[data-now-talk]").click();
    const liveNote = page.locator("[data-note] textarea");
    await liveNote.waitFor();
    const existing = await liveNote.inputValue();
    await liveNote.fill(`${existing}\n${SHARED}`);
    await liveNote.evaluate((area: HTMLTextAreaElement) => {
      const at = area.value.lastIndexOf("\n") + 3;
      area.setSelectionRange(at, at);
    });
    await page.locator('[data-note] [data-act="in-cohort"]').click();
    const confirmPublic = page.locator('[data-act="public-yes"]');
    await confirmPublic.waitFor();
    await confirmPublic.click();
    await page.locator('[data-act="mark"]').click();
    await until(async () => (await inCohort()).length === 1, 15_000, "public mark in cohort");
    assert.deepEqual(await inCohort(), [[SHARED, momentId]]);
    const mineToggle = page.locator('[data-mine] [data-act="in-cohort"]').first();
    await mineToggle.waitFor();
    await mineToggle.click();
    await page.locator('[data-mine] [data-act="in-cohort"]:not([data-in])').first().waitFor();
    await until(async () => (await inCohort()).length === 0, 10_000, "removed from cohort");
    assert.deepEqual(await inCohort(), []);
    await page.locator('[data-mine] [data-act="in-cohort"]:not([data-in])').first().click();
    await page.locator('[data-mine] [data-act="in-cohort"][data-in]').first().waitFor();
    await until(async () => (await inCohort()).length === 1, 10_000, "re-added to cohort");
    assert.deepEqual(await inCohort(), [[SHARED, momentId]]);
    console.log("    in with a public mark, out with one press, back in with the next");

    step("7. text reflows at 200%: no place scrolls sideways at half the width");
    /* Against the screen, not the page's own idea of its width: a phone's
       page grows to fit what sticks out of it, and then agrees with itself. */
    const places = {
      home: ["/", HOME_FIELD],
      "the week": ["/week", "[data-now-talk]"],
      "the live talk": [`/together/c/${cohortId}/t/${momentId}`, "[data-note] textarea"],
      "an opened inspiration": [`/?open=saves&note=${marked[0]!.id}`, ".waka-note-page"],
    } as const;
    for (const width of [390, 195]) for (const [place, [path, there]] of Object.entries(places)) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 422 });
      await page.goto(`${baseUrl}${path}`);
      await page.locator(there).waitFor();
      await page.waitForTimeout(200);
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(scroll <= width + 1, `${place} scrolls sideways on a ${width}px screen: ${scroll}`);
    }
    console.log(`    ${Object.keys(places).join(", ")} fit the screen, at full size and at 200%`);
    await context.close();
  } finally {
    await browser.close();
    if (!keepData) {
      if (createdCohortId) await sql`DELETE FROM groups WHERE id = ${createdCohortId}`.catch(() => undefined);
      for (const session of made) await deleteAccount(session).catch(() => undefined);
    }
    await sql.end();
  }
  console.log("week: every step passed");
}

main().catch((error) => {
  console.error(`week: FAILED — ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
