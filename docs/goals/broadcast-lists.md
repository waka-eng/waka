# Goal: broadcast lists

Status: done (2026-12-29) — Phases 0–5 and all final gates passed on `feat/broadcast-lists`; PR opened targeting `dev`.
Branch: `feat/broadcast-lists` (cut from `origin/dev`)
Owner: founder locked decisions (2026-12-29); coding agent implements and verifies each phase gate.

## Outcome

One PR targeting `dev`. Admins publish lists of quotes and links to everyone; cohort organizers publish to their cohort. People read them in `Together / 함께` and save items privately via the standard `POST /api/inspirations` path. Multiple cohorts work cleanly across membership, placement, and console. Do not merge, deploy, touch `main` or production, or turn on any flag.

## Locked decisions

- Saves are private by default (`Option A`). Saving goes through `POST /api/inspirations`. Tapping an already-saved card opens the save, never deletes it.
- In-app notice and copyable `/lists/:id` deep links only. V1 items: `text` and `link`. No images. No "Save all".
- List view by default, with a `One by one` toggle.
- Home's top-left door is `Together / 함께`, hidden only when the user has 0 cohorts and 0 published global lists. New list signal: warm dot (`#fff2dc`) with an accessible label, plus one dismissible cue above `HomeBar` (never a number).
- `/together` opens `All`, with pills `All` / each cohort's name / `From WAKA`. A cohort pill opens its full place: lists, talks, classmates' saves, Week Reading, meetings, pods. No group chrome for solo users. `/week` keeps working.
- Authoring supports `Draft -> Publish -> Archive` (`임시저장`, `Take down / 내리기`) and Bulk Paste. Edits after publish update future viewers only and never modify anyone's already-saved inspiration.
- Copy follows `GLOSSARY.md`, `docs/korean-voice.md`, and `packages/web/test/i18n.test.ts`: reuse `PublicChoice` (`Private/Public`, `비공개/공개`), `"Add a line" / "한마디 적기"`, `"Take down" / "내리기"`, `임시저장`, `기수` (never `코호트`), and no retired words (`note`, `archive`, `영감`, `초안`, etc.).

### Replaced on 2026-12-30 (`claude/from-the-program`)

- The Saved / Shared / Archived tabs are gone. 내 영감 has one place for each program, by its own name, with
  every standing line under its day and its session (`GET /api/lists/lines`, `ProgramDays.tsx`).
- `/lists/:id` leads there, at that session. `/lists/waiting` is as it was.

### Lines from a talk (2026-12-30, `claude/from-the-program-c`)

An organizer opens a session's transcript inside the list they are writing, presses what is worth sharing, trims it,
sees it as students will and publishes it under that session (`TalkWords.tsx`). No model is asked. The words are as they
were said, or as the organizer trimmed them; a name is on one only if it was typed. What is published outlives the
transcript's seven days.

- **There are two ways out of a talk, and they do different work.** This one is the program's organizer's, from WAKA's own
  recording of the session, word for word. "From a talk" in `/admin/send` (`broadcast-extraction.ts`) is a site admin's,
  from any text or a Tiro recording: a model writes cards from it. The second is the drafted choice this goal once
  planned as its own later step; none is to be built here.
- **Only what was said, and only by the speaker** (`lib/said-in-talk.ts`). A line is marked as said only while its words stand
  in the transcript: once the recording is taken back, or its week is over, nothing new is chosen from it, from a browser's
  draft either. The organizer says which voice in the file is the speaker's; the server keeps that and no name. What
  somebody else in the room said can be read there and not chosen, and the server refuses it. Where the file does not say who
  spoke, the organizer is asked beside the yes: "이 말을 한 사람이 연사 본인인가요?" **WAITING FOR THE FOUNDER: that wording.**
- **Come from a talk, its words are the page.** The list has the talk's name already, and a chosen line is read, and pressed to be
  changed. A phrase like "One thing:" can be read as a person's name; on those words the organizer presses "이 말도 연사예요" once,
  and the server keeps that the line was the speaker's (`PUT …/recording/lines/:position/speaker`). The words before the colon are
  taken for a name, so they are not sent and not in the line.
- **What was said stays beside a line** (`said_words`) that was trimmed, put right or written in Korean, and stands there when
  the yes is asked.
- **Typed by the organizer, it counts the same.** A line whose words stand in its talk's transcript is the speaker's, and so is
  one with a whole sentence of the talk in it, or eight of its words in a row, on a link's text too: found when it is saved, and
  again when the list is published. In a title or an intro such words are refused, because a title is no line and could not be
  taken back. The talk's own name is allowed there.
- **The words kept are the transcript's.** `said_words` never holds a typed form. A number is compared with its point, its minus
  and its unit: "1.5배" is not "15배".
- **Another's sentence goes on no line**, new or edited, alone or among other words, whatever was given as the original.
- **A name is part of what was agreed to.** Changed on a published line, or taken off, it needs a yes with that save.
- **Who said it, in the file.** Words with no name after a named one are nobody's, and the organizer is asked. Only the second row
  of one caption goes on under its name. A voice is chosen beforehand only when it has the speaker's whole name.
- **The speaker's yes** (`lib/speaker-yes.ts`). A yes to being recorded is not one to being quoted, so publishing a picked
  line asks again, each time, and stores the version of the sentence that was agreed to. New or rewritten
  words in a list already published need one said with that very save. Without it the server does not publish. **While `speakerSentence.settled` is false it publishes no picked line at all**, and its organizer alone sees it.
  The founder settles the sentence; then both files (`packages/api` and `packages/web`, `src/lib/speaker-yes.ts`) turn
  in one commit.
- **A card made from a talk in the studio can be published without a speaker's yes today.** Whether it should ask is the
  founder's to decide. Such a card is rewritten, so it is never brought as what was said in the evening.
- **English talks.** The organizer writes the Korean line, and what was said stands beside it (`secondary_text`).
- **Phrases.** Code breaks a picked line in two or three where a clause ends (`lib/talk-words.ts`); the organizer moves a
  break by pressing a word. One phrase is the whole line. Moving one is no new revision: a save of the line stays the one save.
  **A press and its key.** The save's key sent again changes nothing about the press: it is the first request, late. Under a new key the
  light moves. A second phone that asks with the first one's key is answered 200, the save stood, and then sends its press by itself
  (`PUT /api/lists/items/:itemId/pressed`), once, for a press just made. The students' screen has to do that; it is not built.
- **The evening** (`lib/program-evening.ts`, `GET /api/lists/evening`). After a student's last session of the day, two or
  three picked lines from their own sessions, once. It takes the place of the one-at-a-time line for everything picked
  from a talk. Its screen is not built: the drawing waits for the founder to try it.
- **Their own comes first: home never has two.** While home has something of theirs to bring back (`lib/brought-back.ts`),
  and for the rest of a night they answered it, `GET /api/lists/evening` answers null: the lines stand in the program's
  place. On a program's last evening nothing is brought before the program's own last talk ends, whoever that talk was
  for, because only then is it known whether something of theirs will stand. A line they saw before they saved the first
  thing that could be brought back is the one way both can come in one night, and then one after the other.
- **The phrase they pressed** (`lib/pressed-phrase.ts`, `PUT /api/lists/items/:id/pressed`) is kept with the save, is read
  first when a thought is made of it, is in their export, and goes with the save. It is told to nobody:
  `routes/pressed-phrase.test.ts` names every file that may touch it.
- **Taken off the schedule, a talk takes its lines with it**, as when the speaker takes them back. What students saved stays.
- **Not covered.** A speaker's words typed by hand pass without the yes when their talk has no transcript, when its week is
  over, when the list is under no talk, or when they were put in other words, or cut to a part of a
  sentence under eight words with other words around it. Nor is a very short whole sentence among other words (under four words, or
  under three in Korean: "Start small."): so short, it is as likely a name, a title or a greeting, and those are anybody's. **An admin's door asks nobody**: `POST
  /admin/broadcast` sends a card with a speaker's name on it to any program, and an admin who does not run the program is not
  told that a line they type was said in it. That belongs with the studio's work and the founder's answer. A student may later share their own saved copy with somebody outside the program, as with any save.

## Phases and gates

- **Phase 0: Goal doc & glossary** — Create `docs/goals/broadcast-lists.md`, add row in `docs/goals/README.md`, add vocabulary rows in `GLOSSARY.md`.
  - Gate: `pnpm --filter @waka/web exec vitest run test/goal-index.test.ts`
- **Phase 1: Schema & migration** — Add `schema-broadcasts.ts` (`broadcast_lists`, `broadcast_items`, `broadcast_item_saves`, `broadcast_list_reads`, `account_activity_days`), add `'list'` to `inspirations.arrived_via`, hand-write column-list `ON DELETE SET NULL` migration, record `account_activity_days` in `lib/session.ts`, include in `lib/profile-export.ts` and `account-erasure.db.test.ts`.
  - Gate: `DB_CONNECTION_URL=postgres://localhost/unused pnpm db:check`, `pnpm db:migrate` on an empty local database with `vector`, `fresh-migrate` and `account-erasure` db tests, plus a test proving deleting a moment or group never turns a cohort list global.
- **Phase 2: API** — `lib/broadcast-lists.ts`, `routes/lists.ts` (`/api/lists`), cohort authoring routes in `routes/cohorts.ts`, `routes/admin-lists.ts` (`/api/admin/lists` gated by `WAKA_ADMIN_HUB=1` + `requireAdminUser`), `fromList` in `POST /api/inspirations` with deterministic key, exclude `arrived_via='list'` pairs from person-to-person affinity, reserve public handles (`week`, `together`, `lists`, `cohort-console`, `share-setup`, `join`).
  - Gate: API typecheck + `test:unit` + db tests (tenancy, 401/403/404, agent/key refused, edit-then-save, delete-then-resave, replay, lost access, revision conflict, `who-else`, `read-ledger`, `organizer-reads`).
- **Phase 3: Multi-cohort frontend** — Multi-seat `cohort-membership.ts` & `use-cohort-seat.ts`, composite `(inspirationId, groupId)` key in `cohort-placement.ts`, per-cohort `PublicChoice` explanation, cohort naming on Home's compose screen with 2+ cohorts, multi-cohort `CohortConsole`, parameterized `Week.tsx`.
  - Gate: Web typecheck + tests including new two-cohort tests for placement, explanation, offline seats, and leaving one cohort.
- **Phase 4: Reading UX & Home door** — Lazy `/together`, `/together/c/:groupId`, `/lists/:id`, offline saves via `enqueueWeekSaves`, post-save `PublicChoice` + `Add a line` reflection + `WhoElse`, persisted door state, `HomeBar` notice `onOpen`, updated `home-cohort-door.test.tsx`.
  - Gate: Web typecheck + tests + build; local-stack E2E (`pnpm e2e:week`, `e2e:saves-wait`, `e2e:phone`, `e2e:holds-still`).
- **Phase 5: Authoring, `/admin` shell, SST wiring & cohort notice** — Shared `BroadcastComposer` with Bulk Paste preview in `/cohort-console` and lazy `/admin`, wire `WAKA_ADMIN_HUB` and `WAKA_ADMIN_EMAILS` in `sst.config.ts` and deploy workflows (`_DEVELOPMENT` / `_PRODUCTION`), update `cohort-notice.ts` + version bump.
  - Gate: `sst-config-env` and `production-release-audit` tests + all final gates.

## Final gates

- `pnpm typecheck`
- `pnpm --filter @waka/api test:unit`
- `pnpm --filter @waka/api test` (local disposable Postgres)
- `pnpm --filter @waka/web test && pnpm --filter @waka/web build`
- `pnpm --filter @waka/admin test`
- `DB_CONNECTION_URL=postgres://localhost/unused pnpm db:check`

## Log

- 2026-12-29 — Goal doc created from locked founder specification (`feat/broadcast-lists` off `origin/dev` `d92559c3`).
- 2026-12-29 — **Phase 0 (Pass)**: Added `docs/goals/broadcast-lists.md`, indexed in `docs/goals/README.md`, added broadcast vocabulary rows to `GLOSSARY.md`. Gate `pnpm --filter @waka/web exec vitest run test/goal-index.test.ts`: 1 file passed, 5/5 tests passed (111ms).
- 2026-12-29 — **Phase 1 (Pass)**: Added `schema-broadcasts.ts`, migration `0149_broadcast_lists.sql` (column-list `ON DELETE SET NULL ("group_moment_id")` and `ON DELETE SET NULL ("inspiration_id")`), `'list'` in `inspirations.arrived_via`, `account_activity_days` write in `lib/session.ts`, export rows in `lib/profile-export.ts`, erasure pre-clear + test seeds. Gate: `pnpm db:check` passed; empty local DB migrate passed; `@waka/api typecheck` passed; `fresh-migrate.db.test.ts` (4/4), `account-erasure.db.test.ts` (14/14), `schema-broadcasts.db.test.ts` (5/5) — 23/23 passed (4.72s). Note: local Postgres 16 has no `pgvector` extension installed, and the migration corpus itself does not require it.
- 2026-12-29 — **Phase 2 (Pass)**: Implemented `lib/broadcast-lists.ts`, `routes/lists.ts` (`/api/lists`), `routes/admin-lists.ts` (`/api/admin/lists` gated by `WAKA_ADMIN_HUB=1` + `requireAdminUser`), cohort authoring under `routes/cohorts.ts`, `fromList` in `POST /api/inspirations` with deterministic key `listSaveRequestId` (vector `08e66c8d-162d-5c22-bf3e-4176cf0fba46`), excluded list-to-list pairs from `cohort-affinity.ts` and `who-else.ts` person-to-person affinity without joining list tables, reserved 6 new handles in `public-handles.ts`, registered routes in `organizer-reads.test.ts` and `read-ledger-scope.test.ts`. Gate: `@waka/api typecheck` passed; vocabulary gate passed; targeted unit suites 35/35 + `human-made-saves`/`introductions-isolation` 4/4 (full `test:unit` 223/225 ran with 2 transient parallel-race ENOENTs on `vocabulary-gate.test.ts`'s temp probe file, both verified passing directly); DB suites `broadcast-lists.db.test.ts` (4/4), `who-else.db.test.ts` (15/15), `read-ledger.db.test.ts` (6/6), `cohorts.db.test.ts` (11/11), `export.db.test.ts` (6/6) — 42/42 passed.
- 2026-12-29 — **Phase 3 (Pass)**: Added multi-seat storage (`seatsSeen`/`cohortSeats`/`forgetCohortSeat` migrating legacy `weekSeat`), `useCohortSeat` multi-seat state, composite `(inspirationId, groupId)` waiting-placement keys in `cohort-placement.ts`, per-cohort `PublicChoice` explanation keys & cohort-named copy, multi-cohort target selector on Home's compose screen (`InspirationComposer`/`Home.tsx`), owned-cohort switcher & create-another toggle in `CohortConsole.tsx`, parameterized `CohortWeekView` in `Week.tsx`, and `test/multi-cohort.test.tsx` (4 tests). Gate: `@waka/web typecheck` passed; `check-vocabulary.mjs` & `check-seams.mjs` clean (383 suites); `TZ=UTC pnpm --filter @waka/web test`: 383/383 test files passed, 3389/3389 tests passed (35.01s).
- 2026-12-29 — **Phase 4 (Pass, with pre-existing legacy harness note)**: Implemented `lib/api/lists.ts`, `addInspirationReflection` & `fromList`/`'list'` in `lib/api/inspirations.ts`, `lib/broadcast-lists.ts` (matching API key vector `08e66c8d-162d-5c22-bf3e-4176cf0fba46`, locale-independent save text, device door cache, reflection drafts, CRLF-safe `parseBulkPaste`), `lib/use-together-door.ts`, `components/ListReader.tsx` (Scannable List + One by one, private 1-tap save, offline `enqueueWeekSaves`, Open on tap, post-save cohort `PublicChoice` + `Add a line` + `WhoElse` only after placement), lazy `pages/Together.tsx` (`/together`, `/together/c/:groupId`), lazy `pages/ListDetail.tsx` (`/lists/:id`), `HomeBar` linked `onOpen` notice, `Home.tsx` `Together / 함께` top-left door with warm dot + lowest-priority dismissible Home cue, Moonlight styles in `claims.css`, updated `test/home-cohort-door.test.tsx`, added `test/broadcast-lists.test.tsx` (5 tests), registered new verbs in `test/verb-pairs.test.ts`. Gate: `@waka/web typecheck` passed; `TZ=UTC pnpm --filter @waka/web test`: 384/384 test files passed, 3395/3395 tests passed (36.47s); `pnpm --filter @waka/web build` passed (390ms; `Together` 5.20 kB, `ListDetail` 11.41 kB); `pnpm e2e:saves-wait` passed (6/6 steps); local-stack `pnpm e2e:week` against disposable `waka_test` DB passed (7/7 steps: 186ms open-to-typing, 293 columns zero leaks, 216ms screenshot, 10 screenshots in 1185ms, 52ms offline arrival, cohort placement toggle, 200% zoom reflow). Note: pre-existing `e2e:phone` and `e2e:holds-still` fail on login because both scripts still click removed selector `#login-tab-signup` (pre-existing on `origin/dev`, documented in `tools/e2e/journeys.ts:160`; left unmodified out of scope).
- 2026-12-29 — **Phase 5 (Pass)**: Implemented authoring API helpers in `lib/api/lists.ts`, shared `components/BroadcastComposer.tsx` (Draft/Publish/Take down, Bulk Paste live preview, revision conflict handling, held-back `< 5` counts, copyable `/lists/:id` links), mounted in `CohortConsole.tsx` and new lazy `pages/AdminHub.tsx` (`/admin`, `<RequireAuth requireAdmin>`), wired `WAKA_ADMIN_HUB` and `WAKA_ADMIN_EMAILS` API-only & conditional in `sst.config.ts`, `deploy-dev.yml`, and `deploy.yml` (without touching `WAKA_ENABLE_ADMIN_ROUTES` or wiring `WAKA_COHORTS`), updated `cohort-notice.ts` (EN + KO disclosing aggregate shared-list open/save counts, bumped `COHORT_NOTICE_VERSION` to `2026-12-29-draft-2`), updated `join-cohort.test.tsx`, registered authoring verbs in `verb-pairs.test.ts`, added `BroadcastComposer` test in `broadcast-lists.test.tsx` and API-only SST test in `sst-config-env.test.ts`. Gate: `sst-config-env.test.ts` (23/23) + `production-release-audit.test.ts` (13/13) passed (36/36 in 816ms); `walk-two` + `i18n` + `broadcast-lists` passed (19/19); `@waka/web build` passed (249ms; `BroadcastComposer` 10.50 kB).
- 2026-12-29 — **Final gates (Pass)**:
  - `pnpm typecheck`: passed (`@waka/api`, `@waka/web`, `@waka/admin` — 0 errors).
  - `DB_CONNECTION_URL=postgres://localhost/unused pnpm db:check`: passed (`Everything's fine`).
  - `pnpm --filter @waka/admin test`: 1/1 files, 6/6 tests passed (409ms).
  - `pnpm --filter @waka/api test:unit`: 225 passed | 5 skipped (230 files), 2869 passed | 24 skipped (2893 tests, 29.62s; skipped = paid-model evals).
  - `DB_CONNECTION_URL="postgres://localhost/waka_test" pnpm --filter @waka/api test -- --maxWorkers=4` (after updating `cohorts.db.test.ts` notice assertion from `함께 보기` to `공개`/`공유 모음`; bounded workers to stay within local Postgres default `max_locks_per_transaction`): 421 passed | 7 skipped (428 files), 5127 passed | 28 skipped (5155 tests, 252.70s; skipped = live-model evals).
  - `TZ=UTC pnpm --filter @waka/web test && pnpm --filter @waka/web build`: 384/384 test files, 3396/3396 tests passed; Vite build passed (379ms).
  - Remaining explicit notes: local Postgres 16 lacks `pgvector` (migrations apply cleanly without it); legacy `e2e:phone` and `e2e:holds-still` fail on pre-existing removed `#login-tab-signup` selector; `cohort-notice.ts` v3 wording awaits founder review; `WAKA_COHORTS` remains unwired in SST/deploy workflows.
- 2026-12-29 — **Holistic Design & Engineering Review Pass (Claude Opus 5.6 recommendations applied)**:
  - **API & Notice**: Excluded author from `isNew`/`cueEligible`; fixed late-joiner cohort dot/cue (`firstOpenedAt === null`); re-light `isNew` when `updatedAt > firstOpenedAt` and clear via `GREATEST`; `dismissListCue` dismisses all currently `cueEligible` lists together; hydrated `saved.inCohort`, `saved.whoElse` (one batched call), and `saved.reflection` inside `GET /api/lists/:id` (eliminating up to 100 client fan-out calls); enabled `Put back` (`publishBroadcastList` accepts `archived`); bumped `COHORT_NOTICE_VERSION` to `2026-12-29-draft-3` with 4 precision fixes.
  - **Multi-cohort, Routing & Discoverability**: `PublicSave` renders a named `PublicChoice` per cohort seat when opened from Saves; `JoinCohort` `Continue` routes directly to `/together/c/:id`; Settings shows quiet doors to `/admin` (verified admins) and `/cohort-console` (cohort owners); Home refetches `/api/lists` on mount & visibility return and prefetches `./ListDetail`.
  - **Moonlight Reading & Navigation UX**: Replaced colliding `.waka-list-*` classes with `.waka-bl-*`, `.waka-together-*`, and `.waka-bc-*` using WAKA's `--save-card-fill` surface and warm moonlight tint; added quiet Together subtitle, `Now · <live talk>` shortcut in `All`, talk-linked lists inside each talk under its note (`listsByMoment`/`generalLists`), single-row scrollable pills, 44px dismiss targets, `SurfaceHeader` (`<` alone) + history Back + `notReached`/`useAgainByItself`, privacy rule at top of every list, per-item save with 3s outbox handover, `One by one` gated to 4+ items with centered card/progress dots/end screen, and cohort-aware copy confirmation.
  - **Authoring, AdminHub & CohortConsole**: Rewrote `BroadcastComposer` to open paste-first with smart bullet/`--Speaker`/bare-link parsing, live "As readers will see it" preview, auto-merge of unapplied paste on Save/Publish, localStorage draft recovery, id/revision adoption before publish, 409 conflict recovery (`Load the latest` / `Save mine over it`), pinpoint per-item validation, audience-named Publish confirmation, two-tap `Take down`, one-tap `Put back`, `"Open list"` preview link, and per-item `< 5` saver counts; removed AdminHub's single no-op tab and stabilized `onAuthError`; fixed `CohortConsole` cohort-switch stale-state race and inline error on second-program creation.
  - **Re-verified final gates (Pass)**: `pnpm typecheck` (0 errors); `@waka/api test:unit` (230 files passed); `@waka/api test -- --maxWorkers=4` (421 passed | 7 skipped, 5128 passed | 28 skipped); `TZ=UTC @waka/web test` (384/384 files, 3397/3397 tests, `check-vocabulary` + `check-seams` clean); `@waka/web build` (276ms); `@waka/admin test` (6/6); `pnpm db:check` (`Everything's fine`).
- 2026-12-29 — **Cohort-Only Simplification & One-Page-Per-Subject IA Pass (Founder + Claude Opus 5.6)**:
  - **Removed WAKA global lists & upgraded `/admin` to broadcast to any cohort**: DB schema kept untouched (no migration churn); cohort-only enforcement across `readListsForProfile`, `readListDetailForProfile`, `isListReadable`, and authoring (`AuthorTarget = { groupId }`); program owners excluded alongside authors from opener/saver counts; replaced `routes/admin-lists.ts` with `routes/admin-cohorts.ts` (`/api/admin/cohorts`, zero PII, `WAKA_ADMIN_HUB=1 && WAKA_COHORTS=1`, rejects non-cohort groups); `/admin` lists all programs (name, people, dates, live talk) → `/admin/c/:groupId` opens `BroadcastComposer` with people count in publish confirm, `canOpen={cohort.seated}`, 403-only close (keeping draft open on 404), and `"Copy to another program"`. Join notice left untouched per founder direction.
  - **One page, one subject (no tabs — `docs/six-laws.md`)**: Split `CohortPlace.tsx` into `CohortHome` (`/together/c/:id` — short list of doors: strict `momentNow` `Now` card, `Your week` when ready, `Shared lists` up to 3 + `See more`, `Talks`, top-right `People`, `<` alone at foot), `CohortTalk` (`/together/c/:id/t/:momentId` — `MomentNote` hiding `"Save this moment"` until touched, talk-linked shared lists, classmates' saves, `[photo | mic]`-only bottom bar during live talks carrying `groupId`), `CohortPeople` (`/together/c/:id/people` — meetings, pod with plain explanation, open names list, 2-press Leave), and `CohortYourWeek` (`/together/c/:id/week` — `WeekSaid` alone). Home corner shows program name directly for 1 program, `Together / 함께` for 2+ (plain program list, no pills/merged feed), nothing for 0 (skipping `/api/lists`). `/week` redirects cleanly; `/lists/:id` hides student `Copy link` and returns to its program when there is no history.
  - **Re-verified final gates (Pass)**: `pnpm typecheck` (0 errors); `@waka/api test:unit` (225 passed | 5 skipped); `@waka/api test -- --maxWorkers=4` (421 passed | 7 skipped, 5128 passed | 28 skipped); `TZ=UTC @waka/web test` (384/384 files, 3370/3370 tests, `check-vocabulary` + `check-seams` clean); `@waka/web build` (305ms); `@waka/admin test` (6/6); `pnpm db:check` (`Everything's fine`).
