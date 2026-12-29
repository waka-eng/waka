# Goal: admin console

Status: in progress (2026-12-29) — Phase 0 starting on `feat/admin-console` off `origin/dev` (`a528c775`).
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
