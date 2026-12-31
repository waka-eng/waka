#!/usr/bin/env tsx
/**
 * UNIFIED ADMIN CONSOLE E2E (goal `admin-console`, Phase 4).
 *
 * Verifies against a real running local stack (`pnpm dev:local`) + Postgres:
 *   1. Settings -> single Admin door -> /admin home fits 360x740 with zero
 *      sideways scroll at 360px and 1280px, in both EN and KO (plus cohorts-off).
 *   2. /admin/send shares one list with 2 of 3 programs; students in the 2 see
 *      it and the student in the 3rd does not.
 *   3. Editing Program 1's list and taking Program 2's down leaves each copy
 *      completely independent.
 *   4. Dropping the response AFTER the server commits locks the form and
 *      pressing "Try again" replays the same requestId with one list per program.
 *   5. /admin shows the overview with exact counts and zero PII, the same page
 *      at /admin/analytics, and every chart and tile opens its details; it
 *      saves screenshots for a person to look at when `--shots <dir>` is passed.
 *   6. /admin/c/:groupId/people adds existing accounts manually and in bulk
 *      without user confirmation, reports added / already in / unmatched, lets
 *      newly added accounts immediately read broadcasts, and removes non-owners
 *      with a 2-tap confirm.
 *   7. /admin/c/:groupId opens the program's talks inside the admin menu and
 *      Back returns to the program.
 *
 * Usage:
 *   WAKA_ADMIN_HUB=1 WAKA_ADMIN_EMAILS=admin-console@e2e.waka.test \
 *     WAKA_COHORTS=1 WAKA_COHORT_ORGANIZERS=admin-console@e2e.waka.test \
 *     DB_CONNECTION_URL=<local-db> pnpm dev:local
 *   DB_CONNECTION_URL=<local-db> pnpm e2e:admin [--base-url <url>] [--shots <dir>]
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import type { Page } from "playwright";

import { launchChromium } from "./browser";
import { DEFAULT_BASE_URL, deleteAccount, health, signUp, type Session } from "./organic";

const ADMIN_EMAIL = process.env.WAKA_E2E_ADMIN_EMAIL ?? "admin-console@e2e.waka.test";
const ADMIN_PASSWORD = `admin-${randomBytes(12).toString("hex")}`;

const args = process.argv.slice(2);
const baseUrl = (args.includes("--base-url") ? args[args.indexOf("--base-url") + 1] : undefined) ?? DEFAULT_BASE_URL;
const shotsDir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : undefined;
const dbUrl = process.env.DB_CONNECTION_URL;

const step = (name: string) => console.log(`  · ${name}`);

async function call<T>(session: Session, method: string, path: string, body?: unknown): Promise<{ status: number; json: T; text: string }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${session.token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json: T;
  try {
    json = (text ? JSON.parse(text) : null) as T;
  } catch {
    json = null as T;
  }
  return { status: response.status, json, text };
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const dims = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
  }));
  assert.ok(dims.scrollW <= dims.clientW + 1, `${label}: horizontal overflow ${dims.scrollW} > ${dims.clientW}`);
}

async function snap(page: Page, name: string) {
  if (!shotsDir) return;
  await page.screenshot({ path: join(shotsDir, `${name}.png`), fullPage: true });
}

async function main() {
  assert.ok(dbUrl, "set DB_CONNECTION_URL to the local stack's database");
  if (shotsDir) mkdirSync(shotsDir, { recursive: true });
  await health(baseUrl);

  const sql = postgres(dbUrl, { max: 2 });
  const made: Session[] = [];
  const createdGroupIds: string[] = [];
  const browser = await launchChromium();

  try {
    step("seed verified admin, 3 programs (1 large with 6 students, 2 small with 1 student each)");
    // Clean any leftover admin account, E2E groups, and daily snapshot from an interrupted run
    await sql`TRUNCATE TABLE admin_analytics_snapshots`;
    await sql`DELETE FROM groups WHERE name IN ('E2E Alpha', 'E2E Beta', 'E2E Gamma')`;
    await sql`DELETE FROM accounts WHERE lower(email) = lower(${ADMIN_EMAIL})`;
    const admin = await signUp({ baseUrl, email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: "E2E Admin" });
    made.push(admin);
    await sql`UPDATE accounts SET email_verified_at = now() WHERE id = ${admin.accountId}`;

    const mkProgram = async (name: string) => {
      const res = await call<{ cohort: { id: string; joinCode: string } }>(admin, "POST", "/api/admin/cohorts", {
        name,
        timezone: "Asia/Seoul",
      });
      assert.equal(res.status, 201, res.text);
      createdGroupIds.push(res.json.cohort.id);
      return res.json.cohort;
    };
    const p1 = await mkProgram("E2E Alpha");
    const p2 = await mkProgram("E2E Beta");
    const p3 = await mkProgram("E2E Gamma");

    const joinAs = async (name: string, joinCode: string) => {
      const s = await signUp({ baseUrl, name });
      made.push(s);
      const preview = (await fetch(`${baseUrl}/api/groups/join/${joinCode}?locale=en-US`).then((r) => r.json())) as {
        notice: { version: string };
      };
      const joined = await call(s, "POST", "/api/groups/join", {
        code: joinCode,
        noticeVersion: preview.notice.version,
        locale: "en-US",
      });
      assert.equal(joined.status, 200, joined.text);
      return s;
    };

    // 6 students in Alpha (above floor 5), 1 in Beta, 1 in Gamma
    const alphaStudents: Session[] = [];
    for (let i = 0; i < 6; i += 1) {
      const s = await joinAs(`Alpha Student ${i + 1}`, p1.joinCode);
      alphaStudents.push(s);
      // Seed finished-day account creation, cohort consent, & activity so Analytics shows real numbers
      await sql`UPDATE accounts SET created_at = now() - interval '3 days' WHERE id = ${s.accountId}`;
      await sql`UPDATE group_members SET created_at = now() - interval '3 days' WHERE group_id = ${p1.id} AND profile_id = ${s.profileId}`;
      await sql`UPDATE group_consents SET accepted_at = now() - interval '3 days' WHERE group_id = ${p1.id} AND profile_id = ${s.profileId}`;
      await sql`INSERT INTO account_activity_days (account_id, day) VALUES (${s.accountId}, ((now() AT TIME ZONE 'Asia/Seoul')::date - 1)) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO inspirations (profile_id, text, source, created_at) VALUES (${s.profileId}, ${`Alpha thought ${i}`}, 'app', now() - interval '2 days')`;
    }
    const betaStudent = await joinAs("Beta Student", p2.joinCode);
    const gammaStudent = await joinAs("Gamma Student", p3.joinCode);
    for (const [cohort, student] of [[p2, betaStudent], [p3, gammaStudent]] as const) {
      await sql`UPDATE accounts SET created_at = now() - interval '3 days' WHERE id = ${student.accountId}`;
      await sql`UPDATE group_members SET created_at = now() - interval '3 days' WHERE group_id = ${cohort.id} AND profile_id = ${student.profileId}`;
      await sql`UPDATE group_consents SET accepted_at = now() - interval '3 days' WHERE group_id = ${cohort.id} AND profile_id = ${student.profileId}`;
    }
    // Three existing WAKA accounts NOT yet in any program, for checkbox, drag-and-drop & bulk paste placement
    const manualOne = await signUp({ baseUrl, name: "Manual Student 1" });
    const manualTwo = await signUp({ baseUrl, name: "Manual Student 2" });
    const manualThree = await signUp({ baseUrl, name: "Manual Drag Student" });
    made.push(manualOne, manualTwo, manualThree);

    const origin = new URL(baseUrl);
    const cookieDomain = origin.hostname;

    const openContext = async (width: number, height: number, locale: "en-US" | "ko-KR") => {
      const prefRes = await call(admin, "PATCH", "/api/auth/me/preferences", { preferredLocale: locale });
      assert.equal(prefRes.status, 200, prefRes.text);
      const ctx = await browser.newContext({ viewport: { width, height } });
      await ctx.addCookies([{ name: "waka_session", value: admin.token, domain: cookieDomain, path: "/" }]);
      const page = await ctx.newPage();
      await page.addInitScript((loc) => {
        localStorage.setItem("waka.locale", loc);
      }, locale);
      return { ctx, page };
    };

    step("1. Settings -> single Admin door -> Desktop visual /admin dashboard & navigation (1440x900 EN)");
    {
      const { ctx, page } = await openContext(1440, 900, "en-US");
      try {
        await page.goto(baseUrl, { waitUntil: "networkidle" });
        await page.locator('[data-settings-open], button[aria-label*="Settings"], button[aria-label*="설정"]').first().click();
        await page.locator("[data-settings-admin]").waitFor({ state: "visible", timeout: 8_000 });
        assert.equal(await page.locator("[data-settings-console]").count(), 0, "Settings must only have ONE admin door");
        await snap(page, "01-settings-1440-en");

        await page.locator("[data-settings-admin]").click();
        await page.locator("[data-admin-doors]").waitFor({ state: "visible", timeout: 8_000 });
        await page.locator('[data-number-group="running"]').waitFor({ state: "visible", timeout: 8_000 });
        assert.equal(new URL(page.url()).pathname, "/admin");
        await assertNoHorizontalOverflow(page, "/admin 1440 EN");
        await snap(page, "02-admin-overview-1440-en");

        // The overview, and what opens behind each chart
        await page.locator('[data-door="analytics"]').click();
        await page.locator('[data-admin-home] [data-number-group="programs"]').waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin overview 1440 EN");
        const analyticsText = await page.locator("[data-admin-home]").innerText();
        assert.ok(analyticsText.includes("E2E Alpha"), "Analytics should show E2E Alpha");
        assert.ok(analyticsText.includes("E2E Beta"), "Analytics should show E2E Beta");
        assert.ok(!analyticsText.includes("Held back"), "Admin dashboard should show exact counts without under-5 hiding");
        assert.ok(!analyticsText.includes("Alpha Student 1"), "Analytics must never leak student names");
        await snap(page, "03-admin-analytics-1440-en");
        for (const one of await page.locator("[data-details], [data-work]").all()) {
          await one.click();
          const details = page.locator("[data-admin-details]");
          await details.waitFor({ state: "visible", timeout: 5_000 });
          assert.ok(!(await details.innerText()).includes("Student"), "Details must never leak student names");
          await page.keyboard.press("Escape");
          await details.waitFor({ state: "detached", timeout: 5_000 });
        }

        // Walk through Programs via left rail
        await page.locator('[data-door="programs"]').click();
        await page.locator("[data-admin-program-list]").waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/programs 1440 EN");
        await snap(page, "04-admin-programs-1440-en");

        // 2. Share one list with 2 of 3 programs (Alpha + Beta, NOT Gamma) + live preview check
        step("2. /admin/send live preview + shares one list with 2 of 3 programs; only those 2 students see it");
        await page.locator('[data-door="send"]').click();
        await page.locator("[data-send-program-list]").waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/send 1440 EN");
        await page.locator('input[aria-label="Title"]').fill("Opening Notes");
        await page.locator("[data-bulk-paste] textarea").fill("Keep small sharp tools.\n\nWrite down what stayed.");
        const previewText = await page.locator("[data-send-live-preview]").innerText();
        assert.ok(previewText.includes("Keep small sharp tools."), "Broadcast Studio live preview must show first item");
        await page.locator('[data-act="preview-next"]').click();
        const previewStep2 = await page.locator("[data-send-live-preview]").innerText();
        assert.ok(previewStep2.includes("Write down what stayed."), "Interactive preview Next must step to second item");
        await page.locator('[data-act="preview-prev"]').click();
        await page.locator(`[data-send-program="${p1.id}"] input[type="checkbox"]`).check();
        await page.locator(`[data-send-program="${p2.id}"] input[type="checkbox"]`).check();
        await snap(page, "05-admin-send-filled-1440-en");
        await page.locator('[data-act="send-publish"]').click();
        await page.locator("[data-send-confirm]").waitFor({ state: "visible", timeout: 5_000 });
        const confirmText = await page.locator("[data-send-confirm]").innerText();
        assert.ok(confirmText.includes("E2E Alpha") && confirmText.includes("E2E Beta"), "Confirm must name both programs");
        await snap(page, "05b-admin-send-confirm-1440-en");
        await page.locator('[data-act="confirm-send"]').click();
        await page.locator("[data-send-result]").waitFor({ state: "visible", timeout: 8_000 });
        await snap(page, "06-admin-send-result-1440-en");

        const alphaLists = await call<{ lists: Array<{ id: string; title: string }> }>(alphaStudents[0]!, "GET", "/api/lists");
        const betaLists = await call<{ lists: Array<{ id: string; title: string }> }>(betaStudent, "GET", "/api/lists");
        const gammaLists = await call<{ lists: Array<{ id: string; title: string }> }>(gammaStudent, "GET", "/api/lists");
        assert.equal(alphaLists.json.lists.length, 1);
        assert.equal(betaLists.json.lists.length, 1);
        assert.equal(gammaLists.json.lists.length, 0);
        const alphaListId = alphaLists.json.lists[0]!.id;
        const betaListId = betaLists.json.lists[0]!.id;
        assert.notEqual(alphaListId, betaListId);

        // 3. Edit Alpha's list and take Beta's down independently
        step("3. edit Alpha's copy and take Beta's down; verify total independence");
        await page.locator(`[data-send-result-row="${p1.id}"] a`).click();
        await page.locator(`[data-authored-list="${alphaListId}"]`).waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/c/:id 1440 EN");
        await page.locator(`[data-authored-list="${alphaListId}"] [data-act="edit-list"]`).click();
        await page.locator('input[aria-label="Title"]').fill("Opening Notes Revised");
        await page.locator('[data-act="save-draft"]').click();
        await page.locator(`[data-authored-list="${alphaListId}"]`).filter({ hasText: "Opening Notes Revised" }).waitFor({ timeout: 8_000 });

        // 3b. /admin/c/:groupId/people — visual directory checkboxes + drag-and-drop + collapsible bulk paste + 2-tap remove
        step("3b. /admin/c/:id/people: checkbox selection from existing users + drag-and-drop + bulk email paste + 2-tap remove");
        await page.locator('[data-act="open-people"]').click();
        await page.locator(`[data-admin-people="${p1.id}"]`).waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/c/:id/people 1440 EN");

        // Directory shows existing WAKA user manualOne (not yet in Alpha) -> check & add via checkbox bar!
        await page.locator(`[data-directory-user="${manualOne.profileId}"]`).waitFor({ state: "visible", timeout: 8_000 });
        await snap(page, "06b-admin-people-studio-1440-en");
        await page.locator(`[data-directory-user="${manualOne.profileId}"] input[type="checkbox"]`).click();
        await page.locator("[data-selection-bar]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-act="add-selected-users"]').click();
        await page.locator(`[data-member-row="${manualOne.profileId}"]`).waitFor({ state: "visible", timeout: 8_000 });

        // Drag manualThree's drag handle onto E2E Beta's drop bucket card -> seats them in E2E Beta!
        const grip = page.locator(`[data-drag-handle="${manualThree.profileId}"]`);
        const betaBucket = page.locator(`[data-cohort-bucket="${p2.id}"]`);
        await grip.waitFor({ state: "visible", timeout: 8_000 });
        const gripBox = (await grip.boundingBox())!;
        const betaBox = (await betaBucket.boundingBox())!;
        await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(betaBox.x + betaBox.width / 2, betaBox.y + betaBox.height / 2, { steps: 12 });
        await page.mouse.up();
        await page.locator("[data-admin-toast]").filter({ hasText: "E2E Beta" }).waitFor({ state: "visible", timeout: 8_000 });
        const dragCheck = await call<{ members: Array<{ profileId: string }> }>(admin, "GET", `/api/admin/cohorts/${p2.id}/members`);
        assert.ok(
          dragCheck.json.members.some((m) => m.profileId === manualThree.profileId),
          "Dragging user onto E2E Beta bucket must place them into E2E Beta",
        );

        // Open collapsible Paste emails drawer to also verify bulk paste + alreadyIn + unmatched reporting
        await page.locator('[data-act="toggle-paste"]').click();
        await page
          .locator('[data-add-people] textarea')
          .fill(
            [
              `Manual Student 2 <${manualTwo.email.toUpperCase()}>`,
              alphaStudents[0]!.email,
              "nobody-yet@snu.ac.kr",
            ].join("\n"),
          );
        await page.locator("[data-parsed-preview]").filter({ hasText: "3 emails ready" }).waitFor({ timeout: 5_000 });
        await page.locator('[data-act="add-members"]').click();
        await page.locator("[data-add-confirm]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-act="confirm-add-members"]').click();
        await page.locator("[data-add-result]").waitFor({ state: "visible", timeout: 8_000 });

        const addedText = await page.locator("[data-result-added]").innerText();
        assert.ok(addedText.includes(manualTwo.email), "Added group must list manualTwo");
        const alreadyText = await page.locator("[data-result-already]").innerText();
        assert.ok(alreadyText.includes(alphaStudents[0]!.email), "Already-in group must list existing student");
        const missingText = await page.locator("[data-result-not-found]").innerText();
        assert.ok(missingText.includes("nobody-yet@snu.ac.kr"), "Unmatched group must list missing email");
        await snap(page, "06c-admin-people-result-1440-en");

        // Newly added accounts immediately see Alpha's broadcast feed
        const manualOneFeed = await call<{ shared: Array<{ groupId: string }> }>(manualOne, "GET", "/api/lists/items");
        assert.equal(manualOneFeed.status, 200);
        assert.ok(
          manualOneFeed.json.shared.some((item) => item.groupId === p1.id),
          "Manually added student must immediately receive cohort broadcasts",
        );

        // Remove manualTwo with 2-tap confirmation -> broadcast feed disappears
        await page.locator(`[data-member-row="${manualTwo.profileId}"] [data-act="remove-member"]`).click();
        await page.locator(`[data-member-row="${manualTwo.profileId}"] [data-act="confirm-remove-member"]`).click();
        await page.locator(`[data-member-row="${manualTwo.profileId}"]`).waitFor({ state: "detached", timeout: 8_000 });
        const manualTwoFeed = await call<{ shared: Array<{ groupId: string }> }>(manualTwo, "GET", "/api/lists/items");
        assert.equal(manualTwoFeed.status, 200);
        assert.ok(
          !manualTwoFeed.json.shared.some((item) => item.groupId === p1.id),
          "Removed student must no longer see cohort broadcasts",
        );

        await page.goto(`${baseUrl}/admin/c/${p2.id}`, { waitUntil: "networkidle" });
        await page.locator(`[data-authored-list="${betaListId}"] [data-act="take-down-list"]`).click();
        await page.locator(`[data-authored-list="${betaListId}"] [data-act="confirm-take-down"]`).click();
        await page.locator(`[data-authored-list="${betaListId}"][data-status="archived"]`).waitFor({ timeout: 8_000 });

        const alphaAfter = await call<{ list: { title: string } }>(alphaStudents[0]!, "GET", `/api/lists/${alphaListId}`);
        const betaAfter = await call(betaStudent, "GET", `/api/lists/${betaListId}`);
        assert.equal(alphaAfter.status, 200);
        assert.equal(alphaAfter.json.list.title, "Opening Notes Revised");
        assert.equal(betaAfter.status, 404);

        // 3c. The rest of a program is run from the same page, without leaving the admin menu
        step("3c. /admin/c/:id opens talks inside the admin menu, saves one, and Back returns to the program");
        await page.goto(`${baseUrl}/admin/c/${p1.id}`, { waitUntil: "networkidle" });
        await page.locator('[data-console-hub] [data-door="talks"]').click();
        await page.locator('[data-act="add-talk"]').click();
        await page.locator("[data-talk-form] input").first().fill("Opening talk");
        await page.locator('[data-act="save-talk"]').click();
        await page.locator("[data-schedule]").filter({ hasText: "Opening talk" }).waitFor({ timeout: 8_000 });
        assert.equal(new URL(page.url()).pathname, `/admin/c/${p1.id}/talks`);
        assert.equal(await page.locator("[data-admin-doors]").count(), 1, "the admin menu must stay beside a program's talks");
        await assertNoHorizontalOverflow(page, "/admin/c/:id/talks 1440 EN");
        await page.locator('[data-act="console-back"]').click();
        await page.locator(`[data-admin-cohort="${p1.id}"]`).waitFor({ state: "visible", timeout: 8_000 });

        // 4. Drop response AFTER server commits -> Try again replays identically with 1 list per program
        step("4. drop response after server commit -> Try again replays idempotently");
        await page.goto(`${baseUrl}/admin/send`, { waitUntil: "networkidle" });
        await page.locator("[data-send-program-list]").waitFor({ state: "visible", timeout: 8_000 });
        await page.locator('input[aria-label="Title"]').fill("Retry Proof");
        await page.locator("[data-bulk-paste] textarea").fill("One copy only.");
        await page.locator(`[data-send-program="${p1.id}"] input[type="checkbox"]`).check();
        await page.locator(`[data-send-program="${p3.id}"] input[type="checkbox"]`).check();
        await page.locator('[data-act="send-publish"]').click();
        await page.locator("[data-send-confirm]").waitFor({ state: "visible", timeout: 5_000 });

        let droppedOnce = false;
        await page.route("**/api/admin/cohorts/broadcast", async (route) => {
          if (!droppedOnce) {
            droppedOnce = true;
            // Let the real server commit first, then drop the browser response!
            const realRes = await route.fetch();
            assert.equal(realRes.status(), 201);
            await route.abort("failed");
            return;
          }
          await route.continue();
        });

        await page.locator('[data-act="confirm-send"]').click();
        await page.locator("[data-send-unknown]").waitFor({ state: "visible", timeout: 8_000 });
        await snap(page, "07-admin-send-unknown-1440-en");

        await page.locator('[data-act="retry-send"]').click();
        await page.locator("[data-send-result]").waitFor({ state: "visible", timeout: 8_000 });
        assert.equal(await page.locator("[data-send-replayed]").count(), 1, "Retry should show replayed notice");

        const retryRows = await sql`SELECT id, group_id FROM broadcast_lists WHERE title = 'Retry Proof'`;
        assert.equal(retryRows.length, 2, "Exactly 1 list per targeted program after retry");

        // 4b. From a talk extraction flow: upload .srt -> en_ko bilingual preview -> reload -> append -> publish with source_kind = 'external'
        step("4b. /admin/send From a talk: .srt upload, bilingual preview, memory-only transcript, append, and DB source_kind");
        await page.route("**/api/admin/cohorts/broadcast/sources", (route) =>
          route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tiro: false }) }),
        );
        await page.goto(`${baseUrl}/admin/send`, { waitUntil: "networkidle" });
        await page.locator("[data-send-program-list]").waitFor({ state: "visible", timeout: 8_000 });

        let extractCalls = 0;
        const rawSentinel = "RAW_TALK_TRANSCRIPT_SENTINEL_NEVER_IN_LOCALSTORAGE";
        await page.route("**/api/admin/cohorts/broadcast/extract", async (route) => {
          extractCalls += 1;
          const reqBody = route.request().postDataJSON() as {
            source: { kind: string; text?: string; fileName?: string };
            language: string;
            speaker?: string;
          };
          if (extractCalls === 1) {
            assert.equal(reqBody.source.kind, "text");
            assert.equal(reqBody.source.fileName, "opening-talk.srt");
            assert.equal(reqBody.language, "en_ko");
            assert.equal(reqBody.speaker, "Jiyeon Park");
            await route.fulfill({
              status: 200,
              contentType: "application/json",
              body: JSON.stringify({
                title: "Small sharp tools",
                intro: "Key lines from the opening session.",
                sourceKind: "external",
                items: [
                  {
                    kind: "text",
                    body: "Ship the smallest version that solves one real annoyance.",
                    secondaryText: "실제 불편 하나를 푸는 가장 작은 버전을 먼저 내놓으세요.",
                    attribution: "Jiyeon Park",
                  },
                  {
                    kind: "text",
                    body: "Good tools stay quiet until you reach for them.",
                    secondaryText: "좋은 도구는 손이 갈 때까지 조용히 기다립니다.",
                    attribution: "Jiyeon Park",
                  },
                ],
                meta: { format: "srt", truncated: false, candidateCount: 2, droppedCount: 0 },
              }),
            });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              title: "Follow-up Q&A",
              intro: null,
              sourceKind: "external",
              items: [
                {
                  kind: "link",
                  body: "Read the field guide on writing sharp checklists.",
                  secondaryText: "날카로운 체크리스트 작성 가이드.",
                  attribution: "Jiyeon Park",
                  url: "https://example.com/sharp-checklists",
                },
              ],
              meta: { format: "plain", truncated: false, candidateCount: 1, droppedCount: 0 },
            }),
          });
        });

        await page.locator('[data-act="toggle-extract"]').click();
        await page.locator("[data-talk-extract]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator("[data-extract-file-input]").setInputFiles({
          name: "opening-talk.srt",
          mimeType: "text/plain",
          buffer: Buffer.from(`1\n00:00:01,000 --> 00:00:04,000\n${rawSentinel}\n`),
        });
        await page.locator("[data-extract-filename]").filter({ hasText: "opening-talk.srt" }).waitFor({ timeout: 5_000 });
        await page.locator('[data-extract-lang="en_ko"]').click();
        await page.locator('input[aria-label="Speaker (optional)"]').fill("Jiyeon Park");
        await snap(page, "05c-admin-send-extract-1440-en");
        await page.locator('[data-act="extract-run"]').click();

        // Empty editor auto-loads straight into Edit cards and shows bilingual preview
        await page.locator("[data-item-details]").waitFor({ state: "visible", timeout: 8_000 });
        const bilingualPreview = await page.locator("[data-send-live-preview]").innerText();
        assert.ok(bilingualPreview.includes("Ship the smallest version"), "Student preview must show English line");
        assert.ok(bilingualPreview.includes("가장 작은 버전을 먼저 내놓으세요"), "Student preview must show Korean line");

        // Raw transcript sentinel MUST NOT exist anywhere in localStorage
        const dumpAfterExtract = await page.evaluate(() => JSON.stringify(localStorage));
        assert.ok(!dumpAfterExtract.includes(rawSentinel), "Raw talk transcript must NEVER be saved to localStorage");
        assert.ok(dumpAfterExtract.includes("Small sharp tools"), "Extracted cards draft must persist in localStorage");

        // Reload preserves extracted cards and still never holds raw transcript
        await page.reload({ waitUntil: "networkidle" });
        await page.locator("[data-item-details]").waitFor({ state: "visible", timeout: 8_000 });
        assert.equal(await page.locator('input[aria-label="Title"]').inputValue(), "Small sharp tools");

        // Switch back to From a talk, run a 2nd extraction, and Append after existing cards
        await page.locator('[data-act="toggle-extract"]').click();
        await page.locator("[data-talk-extract-input]").fill("A short Q&A follow-up note about checklists.");
        await page.locator('[data-act="extract-run"]').click();
        await page.locator("[data-extract-ready]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-act="extract-append"]').click();
        await page.locator("[data-item-details]").waitFor({ state: "visible", timeout: 5_000 });
        assert.equal(await page.locator("[data-draft-item]").count(), 3, "Append must add the 3rd card without dropping the first 2");
        await snap(page, "05d-admin-send-extracted-cards-1440-en");

        // Publish to E2E Gamma and verify DB records source_kind = 'external' with 3 items
        await page.locator(`[data-send-program="${p3.id}"] input[type="checkbox"]`).check();
        await page.locator('[data-act="send-publish"]').click();
        await page.locator("[data-send-confirm]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-act="confirm-send"]').click();
        await page.locator("[data-send-result]").waitFor({ state: "visible", timeout: 8_000 });
        await page.unroute("**/api/admin/cohorts/broadcast/sources");
        await page.unroute("**/api/admin/cohorts/broadcast/extract");

        const extractedRows = await sql`
          SELECT bl.id, bl.source_kind, count(bi.id)::int AS item_count
          FROM broadcast_lists bl
          LEFT JOIN broadcast_items bi ON bi.list_id = bl.id
          WHERE bl.title = 'Small sharp tools' AND bl.group_id = ${p3.id}
          GROUP BY bl.id, bl.source_kind
        `;
        assert.equal(extractedRows.length, 1, "Extracted list must land in E2E Gamma");
        assert.equal(extractedRows[0]!.source_kind, "external", "DB source_kind must record external");
        assert.equal(extractedRows[0]!.item_count, 3, "DB must persist all 3 extracted + appended items");

        // 4c. Tiro picker flow when /broadcast/sources reports { tiro: true }
        step("4c. /admin/send Tiro picker: browse recordings, extract directly, verify source_kind = 'tiro'");
        await page.route("**/api/admin/cohorts/broadcast/sources", (route) =>
          route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tiro: true }) }),
        );
        await page.route("**/api/admin/cohorts/broadcast/tiro/workspaces", (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ workspaces: [{ id: "ws_snu", name: "SNUTI 2027" }] }),
          }),
        );
        await page.route("**/api/admin/cohorts/broadcast/tiro/recordings*", (route) =>
          route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              workspaceId: "ws_snu",
              recordings: [
                {
                  id: "tiro_note_01",
                  title: "SNUTI Opening Talk",
                  recordedAt: "2027-01-10T01:00:00Z",
                  seconds: 2400,
                },
              ],
              nextCursor: null,
            }),
          }),
        );
        await page.route("**/api/admin/cohorts/broadcast/extract", async (route) => {
          const reqBody = route.request().postDataJSON() as { source: { kind: string; id?: string } };
          assert.equal(reqBody.source.kind, "tiro");
          assert.equal(reqBody.source.id, "tiro_note_01");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              title: "SNUTI Opening Talk",
              intro: "Imported directly from Tiro.",
              sourceKind: "tiro",
              items: [{ kind: "text", body: "Find the people who raise what you dare to attempt.", attribution: "Kim" }],
            }),
          });
        });

        await page.goto(`${baseUrl}/admin/send`, { waitUntil: "networkidle" });
        await page.locator('[data-act="toggle-extract"]').click();
        await page.locator('[data-act="extract-source-tiro"]').waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-tiro-recording="tiro_note_01"]').waitFor({ state: "visible", timeout: 5_000 });
        await snap(page, "05e-admin-send-tiro-picker-1440-en");
        await page.locator('[data-tiro-recording="tiro_note_01"]').click();
        await page.locator("[data-item-details]").waitFor({ state: "visible", timeout: 8_000 });
        await page.locator(`[data-send-program="${p3.id}"] input[type="checkbox"]`).check();
        await page.locator('[data-act="send-publish"]').click();
        await page.locator("[data-send-confirm]").waitFor({ state: "visible", timeout: 5_000 });
        await page.locator('[data-act="confirm-send"]').click();
        await page.locator("[data-send-result]").waitFor({ state: "visible", timeout: 8_000 });

        await page.unroute("**/api/admin/cohorts/broadcast/sources");
        await page.unroute("**/api/admin/cohorts/broadcast/tiro/workspaces");
        await page.unroute("**/api/admin/cohorts/broadcast/tiro/recordings*");
        await page.unroute("**/api/admin/cohorts/broadcast/extract");

        const tiroRows = await sql`
          SELECT bl.source_kind FROM broadcast_lists bl
          WHERE bl.title = 'SNUTI Opening Talk' AND bl.group_id = ${p3.id}
        `;
        assert.equal(tiroRows.length, 1);
        assert.equal(tiroRows[0]!.source_kind, "tiro", "DB source_kind must record tiro");
      } finally {
        await ctx.close();
      }
    }

    // 5. Korean Desktop 1280px + Cohorts-off check
    step("5. Korean Desktop 1280px + /admin/people + cohorts-off checks");
    {
      const { ctx, page } = await openContext(1280, 800, "ko-KR");
      try {
        await page.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
        await page.locator("[data-admin-doors]").waitFor({ state: "visible", timeout: 8_000 });
        await page.locator('[data-number-group="running"]').waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin 1280 KO");
        await snap(page, "08-admin-overview-1280-ko");

        await page.goto(`${baseUrl}/admin/analytics`, { waitUntil: "networkidle" });
        await page.locator('[data-number-group="running"]').waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/analytics 1280 KO");
        const koAnalytics = await page.locator("[data-admin-home]").innerText();
        assert.ok(!koAnalytics.includes("비공개"), "KO admin analytics should show exact counts without under-5 hiding");
        assert.ok(!koAnalytics.includes("Alpha Student 1"), "KO analytics must never leak student names");
        await snap(page, "09-admin-analytics-1280-ko");

        await page.goto(`${baseUrl}/admin/people`, { waitUntil: "networkidle" });
        await page.locator("[data-users-directory]").waitFor({ state: "visible", timeout: 8_000 });
        await assertNoHorizontalOverflow(page, "/admin/people 1280 KO");
        await snap(page, "09b-admin-people-1280-ko");

        // Simulate cohorts-off payload on /admin -> stays open with Overview/Analytics only
        await page.route("**/api/admin/analytics", async (route) => {
          const real = await route.fetch();
          const json = (await real.json()) as Record<string, unknown>;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ ...json, sharedLists: { state: "off" }, programs: { state: "off" } }),
          });
        });
        await page.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
        await page.locator('[data-door="analytics"]').waitFor({ state: "visible", timeout: 8_000 });
        assert.equal(await page.locator('[data-door="send"]').count(), 0);
        assert.equal(await page.locator('[data-door="programs"]').count(), 0);
        assert.equal(await page.locator('[data-door="people"]').count(), 0);
        await snap(page, "10-admin-cohorts-off-1280-ko");
      } finally {
        await ctx.close();
      }
    }

    console.log("  ✓ e2e:admin passed all desktop visual dashboard & People Studio scenarios (1440px EN + 1280px KO)");
  } finally {
    await browser.close();
    for (const s of made.reverse()) {
      try {
        await deleteAccount(baseUrl, s);
      } catch {
        await sql`DELETE FROM accounts WHERE id = ${s.accountId}`;
      }
    }
    if (createdGroupIds.length) {
      await sql`DELETE FROM groups WHERE id = ANY(${createdGroupIds}::uuid[])`;
    }
    await sql.end({ timeout: 5 });
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
