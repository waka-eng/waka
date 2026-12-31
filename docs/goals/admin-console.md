# Goal: admin console

Status: done (2026-12-29) — Phases 0–4 and all final gates passed on `feat/admin-console` (PR targeting `dev`).
Branch: `feat/admin-console` (cut from `origin/dev`)
Owner: founder direction (2026-12-29) + Claude Opus 5.6 (high effort) architecture plan; coding agent implements and verifies every phase gate.

## Outcome

One PR targeting `dev` delivering a unified, Moonlight-calm `/admin` console:
- Calm `/admin` home with one live status line and three doors (`Analytics`, `Share a list`, `Programs`) that stays open with `Analytics` alone when `WAKA_COHORTS` is off.
- Privacy-safe `/admin/analytics` (`GET /api/admin/analytics` and `GET /api/admin/analytics/status`, gated by `WAKA_ADMIN_HUB=1` + `requireAdminUser`, independent of `WAKA_COHORTS=1`) covering Running, People, Memory, Shared lists, and Programs, with strict small-group suppression (`OUTCOMES_FLOOR = 5`, complement suppression, `allOrNone`) and fault-isolated sequential read-only transactions.
- One-pass multi-program broadcast authoring at `/admin/send` (`POST /api/admin/cohorts/broadcast`, all-or-nothing transaction with deterministic retryable list IDs and explicit per-program confirmation), plus unified `/admin/programs` and `/admin/c/:groupId` with `runs: boolean` owner detection and one `Admin / 관리자` door in Settings while keeping every `/cohort-console*` route working.
- Zero schema migrations, zero changes to `sst.config.ts`, `.github/workflows/`, `cohort-notice.ts`, or `packages/web/src/pages/legal/`, and nothing pushed to `main` or production.

## Locked decisions

- **No schema changes in V1.** Deterministic list IDs (`sha256('broadcast\n' + authorProfileId + '\n' + requestId + '\n' + groupId)` shaped as UUID v5) give safe idempotent retries without adding tables or columns.
- **No global broadcast lists.** Every list created by `/api/admin/cohorts/broadcast` has `audience: 'cohort'` and its own `groupId`; after creation each program's list is independent.
- **Privacy & suppression.** Every people figure applies `OUTCOMES_FLOOR = 5` with `heldBack` / `allOrNone`, excludes guests, agents, allowlisted admins, and cohort owners, and counts finished `Asia/Seoul` days only. No names, emails, profile IDs, private text, passed/untouched counts, date pickers, or filters ever appear in analytics.
- **Shared-list reach accuracy.** `countListReach(db, listIds)` scopes to current non-owner cohort members minus author and allowlisted admins, counts `opened ∪ saved` as opened, and passes total student count to `heldBack` for complement suppression.
- **Fault & pool isolation.** `readAdminAnalytics` executes its five sections sequentially (matching Lambda pool max 1), each inside a read-only transaction with a 3-second statement timeout and isolated error catch.
- **Copy & vocabulary.** English noun for saved items is `inspiration` (never `saves` as a noun); Korean noun is `메모` with 해요체; cohorts are `Program / 프로그램`; no dashes in UI copy; no forbidden identifier stems (`capture`, `pattern`, `room`, `world`) or `organizer` in new non-cohort route files.

## Phases and gates

- **Phase 0: Goal record** — Create `docs/goals/admin-console.md` and index it in `docs/goals/README.md`.
  - Gate: `pnpm --filter @waka/web exec vitest run test/goal-index.test.ts`
- **Phase 1: List counts & multi-program sharing API** — Add `countListReach` in `lib/broadcast-lists.ts`, add `runs: boolean` in `lib/cohorts.ts`, and implement `broadcastToCohorts` + `POST /api/admin/cohorts/broadcast` in `routes/admin-cohorts.ts`.
  - Gate: `@waka/api typecheck`, `broadcast-lists.test.ts`, `broadcast-lists.db.test.ts`, `organizer-reads.test.ts` (complement suppression 5/6 held back, 5/5 shown, saver counts as opener, excluded roles ignored, 3-program atomic broadcast, bad ID atomic rollback, concurrent duplicate replay, content conflict 409, talk+multi-program 400, zero `audience='everyone'` rows).
- **Phase 2: Admin analytics API** — Implement `lib/admin-analytics.ts` and `routes/admin-analytics.ts`, mount at `/api/admin/analytics` in `index.ts`.
  - Gate: `@waka/api typecheck`, new `lib/admin-analytics.test.ts` and `routes/admin-analytics.db.test.ts`, `organizer-reads.test.ts`, `read-ledger-scope.test.ts`, `pod-lasting.test.ts` (401/403/404 matrix, cohorts-off 200 with cohort sections `off`, per-section fault isolation, 0/4/5/whole-1 floor tests, role exclusions, Seoul midnight boundaries, zero PII / allow-listed response keys, `WAKA_DB_POOL_MAX=1` pass).
- **Phase 3: Unified Admin Console UI** — Split `AdminHub.tsx` into `AdminHome`, `AdminPrograms`, `AdminProgram`; add `AdminAnalytics`, `AdminSend`, `BroadcastEditor`, lifted `NumberGroup`, `lib/api/admin-analytics.ts`; update `main.tsx`, `lib/api/lists.ts`, `SettingsPanel.tsx`, `Home.tsx`, `en-US.json`, `ko-KR.json`, and tests (`admin-console.test.tsx`, `broadcast-lists.test.tsx`, `cohort-console.test.tsx`, `home-cohort-door.test.tsx`, `verb-pairs.test.ts`, `draft-eviction.ts`).
  - Gate: `@waka/web typecheck`, `@waka/web test` (including `copy`, `orphans`, `reachable`, `verb-pairs`, `i18n`, `walk-two`, `device-keys`, `week-page-calm`, `no-dashes-in-copy`), `@waka/web build`.
- **Phase 4: Final gates, Playwright verification & PR** — Run full verification suite, run `tools/e2e/admin.ts` (`pnpm e2e:admin`) at 360px and 1280px in EN and KO with cohorts on and off, visually inspect every screenshot, rerun `e2e:week` and `e2e:saves-wait`, confirm zero diff on forbidden files, record measurements in this log, update `progress.txt`, and open PR targeting `dev`.

## Final gates

- `pnpm typecheck`
- `pnpm --filter @waka/api test:unit`
- `DB_CONNECTION_URL="postgres://localhost/waka_test" pnpm --filter @waka/api test -- --maxWorkers=4`
- `TZ=UTC pnpm --filter @waka/web test && pnpm --filter @waka/web build`
- `pnpm --filter @waka/admin test`
- `DB_CONNECTION_URL=postgres://localhost/unused pnpm db:check`
- `git diff --stat origin/dev -- drizzle sst.config.ts .github packages/web/src/pages/legal` (empty)
- `git diff --stat origin/dev -- '*cohort-notice.ts'` (empty)
- `pnpm e2e:admin`, `pnpm e2e:week`, `pnpm e2e:saves-wait`

## Log

- 2026-12-29 — Goal doc created from founder instruction and Claude Opus 5.6 (high effort) architecture plan (`feat/admin-console` off `origin/dev` `a528c775`).
- 2026-12-29 — **Phase 0 (Pass)**: Added `docs/goals/admin-console.md` and indexed it in `docs/goals/README.md`. Gate `pnpm --filter @waka/web exec vitest run test/goal-index.test.ts`: 1 file passed, 5/5 tests passed (123ms).
- 2026-12-29 — **Phase 1 (Pass)**: Added `runs: boolean` (`role = 'owner'`) to `AdminCohortSummary` in `lib/cohorts.ts`; added `broadcastListIdFor`, `broadcastToCohortsSchema`, `countListReach` (scoping to current non-owner human non-guest members excluding author & allowlisted admins, counting `opened ∪ saved`, applying complement-suppressed `heldBack`), and atomic transactional `broadcastToCohorts` in `lib/broadcast-lists.ts`; mounted `POST /api/admin/cohorts/broadcast` in `routes/admin-cohorts.ts`. Gate: `@waka/api typecheck` passed; unit & scope guardrails (`broadcast-lists.test.ts`, `organizer-reads.test.ts`, `read-ledger-scope.test.ts`, `pod-lasting.test.ts`): 4/4 files, 20/20 tests passed (609ms); DB contract suite (`broadcast-lists.db.test.ts`): 1/1 file, 8/8 tests passed (4.10s).
- 2026-12-29 — **Phase 2 (Pass)**: Implemented sequential read-only fault-isolated analytics in `lib/admin-analytics.ts` (`readAdminAnalytics`, `readAdminAnalyticsStatus`) and mounted `routes/admin-analytics.ts` at `/api/admin/analytics` (`GET /` and `GET /status`, gated by `WAKA_ADMIN_HUB=1` + `requireAdminUser`, independent of `WAKA_COHORTS`). Gate: `@waka/api typecheck` passed; unit & scope guardrails (`admin-analytics.test.ts`, `organizer-reads.test.ts`, `read-ledger-scope.test.ts`, `pod-lasting.test.ts`): 4/4 files, 21/21 tests passed (1.59s); DB contract suite (`admin-analytics.db.test.ts`, including 401/403/404, cohorts-off 200, per-section failure isolation, Seoul midnight boundary, role exclusions, zero-PII allow-list, and `max: 1` pool): 1/1 file, 3/3 tests passed (3.55s).
- 2026-12-29 — **Phase 3 (Pass)**: Built unified `/admin*` UI (`AdminHome`, `AdminAnalytics`, `AdminSend`, `AdminPrograms`, `AdminProgram`, thin `AdminHub` router), lifted shared `NumberGroup` and `BroadcastEditor` (reused by `ConsoleNumbers` and `BroadcastComposer`), added `lib/api/admin-analytics.ts` and `broadcastToAdminCohorts` in `lib/api/lists.ts`, unified Settings to a single `Admin / 관리자` row while preserving all 11 `/cohort-console*` routes, added EN/KO copy and Moonlight styles, and registered `broadcastToAdminCohorts` in `verb-pairs.test.ts`. Gate: `@waka/web typecheck` passed; `check-vocabulary.mjs` clean; 13 targeted + guardrail suites (`admin-console`, `broadcast-lists`, `cohort-console`, `home-cohort-door`, `copy`, `orphans`, `reachable`, `verb-pairs`, `i18n`, `walk-two`, `device-keys`, `week-page-calm`, `no-dashes-in-copy`): 13/13 files, 64/64 tests passed; `@waka/web build` passed (313ms; `AdminHub` 6.95 kB gzip).
- 2026-12-29 — **Phase 4 & Final Gates (Pass)**: Added Playwright harness `tools/e2e/admin.ts` (`pnpm e2e:admin`) and fixed five static/UI polish catches found by the full suites (`broadcast-lists.db.test.ts` vocabulary rename, `generation-doc.test.ts` week wording in EN/KO catalogs, `check-seams.mjs` header in `admin-console.test.tsx`, `capitalized.test.ts` EN sentence-case labels, and stable `spend-${groupId}` row keys in `NumberGroup`/`AdminAnalytics` plus test-group cleanup in `tools/e2e/admin.ts`).
  - `pnpm typecheck` (`@waka/api`, `@waka/web`, `@waka/admin`): passed.
  - `pnpm --filter @waka/api test:unit -- --maxWorkers=4`: 228 passed | 5 skipped (233 files), 2885 passed | 24 skipped (2909 tests); vocabulary check clean.
  - `DB_CONNECTION_URL="postgres://localhost/waka_test" pnpm --filter @waka/api test -- --maxWorkers=4`: 431 passed | 7 skipped (438 files), 5221 passed | 28 skipped (5249 tests).
  - `TZ=UTC pnpm --filter @waka/web test`: 398/398 files, 3569/3569 tests passed (vocabulary, seams, and all copy/i18n/orphan/reachable/verb-pairs/capitalized/generation-doc/walk-two/no-dashes-in-copy gates clean).
  - `pnpm --filter @waka/web build`: passed (402ms; `AdminHub` lazy chunk 6.96 kB gzip).
  - `pnpm --filter @waka/admin test`: 1/1 file, 6/6 tests passed.
  - `DB_CONNECTION_URL=postgres://localhost/unused pnpm db:check`: passed (`Everything's fine`).
  - Forbidden diffs (`drizzle`, `sst.config.ts`, `.github`, `packages/web/src/pages/legal`, `*cohort-notice.ts`): empty.
  - `pnpm e2e:admin` (against `pnpm dev:local`, Chrome via `WAKA_CHROMIUM_PATH`): 5/5 scenarios passed across 360×740 & 1280×800, EN & KO, `WAKA_COHORTS=1` and `WAKA_COHORTS=0`; visually inspected all 13 screenshots (zero horizontal overflow, `/admin` home fits 360px, single `Admin` door in Settings, no PII or suppressed small counts rendered).
  - `pnpm e2e:saves-wait`: 6/6 steps passed.
  - `pnpm e2e:week`: 7/7 steps passed (updated steps 5–7 for PR #925's private Home compose and `/week` talk placement; cleaned up created `groups`).
  - Follow-up UI fix: fixed Shared/Archived shelf cards in `claims.css` (`.waka-bl-shelf` now applies `--days-gutter` horizontal padding and `overflow-wrap: anywhere` so cards never collide with the `<` back button on desktop or hug the screen edge on phone, and `.waka-days-top--held > .waka-days-tools` holds `min-height: var(--sp-44)` so the `Saved / Shared / Archived` tabs stay aligned on desktop instead of pulling off-screen). Verified visually via Playwright across 1280px, 1000px, and 390px.
  - Legacy `e2e:phone` and `e2e:holds-still` remain pre-existing follow-ups (removed `#login-tab-signup` selector). No migrations, no merge/deploy, no paid model calls.
- 2026-12-30 — **One flow** (founder: *"i want to improve the admin flow"*). Walked with 140 students and 20 talks at 1440 and 390, Korean.
  - A program was run in two places. `/admin/c/:id` had its link, people and lists; one button there led out of the menu to `/cohort-console/c/:id` for everything else, whose Back went to WAKA's home. Talks, groupings, meetings, pods and numbers now also answer under `/admin/c/:id/`, the same components in the same menu (`console-base.ts`). `/cohort-console` stays, for a site whose admin hub is off.
  - Two windows making a day's first read of the same roster: one was always refused (20 of 20), because its privacy line was looked for in a snapshot older than the other's. `noteReads` looks once more before refusing. A hub line that could not be read is read again by itself; it stayed blank, and the join link with it.
  - On a phone the menu took 526px of 844 before a page said its name; it is 160 with the status line and slides sideways.
  - A program's days on its card are on the program's clock; they were on the admin's.
  - Not done: a schedule is still typed one talk at a time (four fields and a save each), and one program's link cannot be closed alone.
- 2026-12-30 — **Numbers that can be checked** (founder: *"Improve the integrity of the data for the dashboards. have a small button to show the query that's used for each."*).
  - Every card has a Query button: what is counted, in words, when it was counted, and the SQL that was sent. What is shown is the statement that ran; admin addresses are written as `(admin address)`, and a database test runs each one as text.
  - **Active was a real 0 for days nobody wrote down.** `account_activity_days` began with migration 0151 and has no earlier rows, so the week, the four weeks and "returning" were too low and looked exact. Those days are now blank, the card says since when, and returning waits for four recorded weeks.
  - Active means: opened WAKA while signed in, on that day in Seoul. Beside it now stands how many saved, chatted or answered.
  - "Met someone" counted WAKA's introductions, so it says introduced. A third layer needs a reading with something in it. True or partly is out of those who answered.
  - A snapshot from an older version of the dashboard was worked out again on every load, forever; it is replaced now.
  - Twelve whole weeks, beside the seven days. What needs doing, above the numbers: reports, talks that ended with no list, lists saved for later, a program with no talks or nobody in it. A talk's row opens the list screen with that talk chosen.
  - On a phone the memory layers' counts were cut off by the card (364px of row in 316).
  - Not done: a snapshot is still only taken when an admin opens the page.
- 2026-12-30 — **Cards that can be checked against the talk** (founder: *"Double check the inspiration generating logic once i provide a file / tiro note import"*, *"sharing a list flow can be improved, especially via tiro"*).
  - Each card made from a talk stands over the line it came from and who said it. That line is in memory only: not stored, not in the draft, not sent when the list is shared.
  - What code could not settle used to be thrown away with nothing said. A talk says "삼십 퍼센트", the card says 30%, and a true card was gone. It is kept now, marked to look at, and the last step says how many are still marked. Cards that are left out are counted.
  - Found by running the checks on made-up talks: two unnamed people in a row became one; "배운 점:" was read as a person and its words cut; a card was lost when the model miscounted the passage by two; a card could be credited to Steve Jobs for being mentioned, or to another speaker; a translation's numbers were not looked at, so an invented 300% passed; locked parts of a recording went unsaid.
  - Language and speaker stand above the recordings, since pressing one starts at once. A recording made while a talk was on is that talk's: it is chosen, first in the list, and its speaker is filled in. A title is looked for in older recordings too, up to ten pages.
  - Word files are read (Tiro's own app gives Word and PDF); a PDF says plainly that it is not.
  - A Tiro answer that starts and never ends is given up on; the clock used to stop at its first byte.
  - Not done: no real Tiro recording and no model was called.
- 2026-12-30 — **Setting up a program** (the two things left undone above, and the people page).
  - A whole schedule goes on at once: rows from a sheet, or a message with a day over its talks. The talks are shown as they will be before anything is saved. A line that could not be read is listed; a missing end and a bare "4:00" (read as the afternoon) are marked. One already on the schedule is not added twice, and nothing on it is changed (`lib/paste-schedule.ts`, no model).
  - One program's link can be closed, and the same link opened again (`groups.join_closed_at`, migration 0164). Closed, it shows a stranger nothing, seats nobody, and no longer lets a sign-up past the hourly limit. Somebody already in is still in when they press it in their chat, and one an admin added can still read the notice and agree.
  - The people page said "Joined via link" of anybody who had agreed, so one put in by an admin who agreed later was said to have come by it. It says who has not agreed yet, with the day they joined, and gives their emails to copy.
  - On a phone, who is in a program stands above who could be; it was under fifty accounts.
- 2026-12-30 — **Better cards from a talk** (founder: *"improve the logic and quality of extracting inspirations"*).
  - True cards were being thrown away. A card must point at the talk's own words, and those were compared letter for letter with a transcript; of five ordinary copies ("음" left out, 오픈 에이아이 written as one word, a word said twice) four were lost. Words are now found with the pauses, the spacing and a few letters different. A number or a "not" may never differ (`talk-anchor.ts`).
  - One misshapen card cost the whole answer; it costs itself now. Cards past the tenth were cut in the order they were said, so the end of a talk went first.
  - The model is asked for more than the list shows, by how long the talk is, and says how strong each one is. The choice is made in code: strongest first, spread over the talk, fewer when the rest are weak (`talk-card-choice.ts`). The good ones left over stand under the list, one press from it.
  - The instruction says what earns a card, how to read a machine's transcript, that a card is read alone, and shows a weak and a good one in each language. The words are found first, then the card is written, then weighed.
  - Two cards with one idea are one, and the stronger stays. Nearly the talk's words in quotation marks lose the marks. Two more things are marked to look at: a name the talk never said (English), and a card that leans on something not on it.
  - The line under a card takes in the sentences beside it that the card also tells; it showed one of three.
  - `pnpm eval:talk-cards` judges cards on made-up talks whose good lines are known. Without `--live` the answers are hand-written.
  - Not done: no model was called, so whether the new instruction writes better cards is not measured. `WAKA_EVAL_LIVE=1 pnpm eval:talk-cards --live` makes three calls and says.
- 2026-12-30 — **Tests for the admin console** (founder: *"create tests for the admin console"*).
  - Every earlier test of a screen answered in place of the functions that send its requests, so a request to the wrong address would have passed. `packages/web/test/helpers/admin-server.tsx` replaces `fetch` alone, uses the app's own table of pages, and fails on an address the API's route files do not serve.
  - `admin-doors.test.ts` asks every admin address, read off the routers, as everybody who may not: refused, with nothing read.
  - Five faults found by writing them, and fixed: a time zone nobody has said "press it again" forever (both forms); `/admin/people` said nothing and offered nothing when the programs did not load; a program that is not there said there were no programs; the next page of Tiro recordings failing hid the ones already there; an admin's own agent could read the job queue and start a job over, where that page is switched on.
  - Checked by breaking the code in 23 places. Two breaks went unseen, and those tests were made stricter.
- 2026-12-30 — **Analytics, drawn** (founder: *"The dashboard should help me to understand better my application and my users"*, *"use more visuals and graphs"*, *"when you click on it, maybe show some more details"*, *"correct the misleading counts"*).
  - `/admin` and `/admin/analytics` are one page. Its sections are Running, Journey, Totals, Shared lists and Programs; Journey and Totals replace People and Memory. Journey holds twelve weeks for two groups that share nobody, in a program and not, so who and how far back are chosen on the page and nothing is asked for again. The rule of no filters, above, ends here; no names, no words and no list of people still holds, and nothing new is recorded.
  - The numbers of the old page stay beside the new charts (founder: *"I actually like the original analytics metrics as well"*). The page goes: core pulse (users, active users, saved inspirations, chat, activity by day or week, the four layers), people and what they do, activation and memory quality, programs and shared lists, system health. Only the middle one is changed by who and how far back.
  - The page is called Analytics, and the list of what needs doing that stood at its top is gone (founder: *"overview should just be analytics, and no need to have a section like 'what needs doing'"*).
  - Every chart of how people move opens a panel with its table, what it does not show, and the Query button. The cards of the old page have the button on them.
  - Counts that said something else, now corrected: a "no" to a line after saving or to a guess was not counted; one press could be counted twice; an answer alone did not count as taking part; "came back" was held against everybody and is now each joining week's own second week; messages each was an average, which one busy person moves, and is the middle one now; layer 3 counted everybody who ever had something on their mind, and counts who has now, as the other layers do; a save with no line and a chat reply that failed were not shown.
  - A group under five is still shown, with a line saying not to read much into it. A share of nobody is a dash.
  - "Saw a line" is a line that was on their screen (`save_reactions.shown_at`). The old page counted lines that were only written.
  - `/admin/people` opened with a refusal for an admin who is in no program. It opens on everybody now, and asks for a program to be chosen.
  - Not done: person by person, where people came from, why they left, and which screens they saw. Each needs a decision about privacy first.
