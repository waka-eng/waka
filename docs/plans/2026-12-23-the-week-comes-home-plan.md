# Build plan: the week comes home

Written 2026-12-23 against `dev` at `64baa3a`. This is the implementation plan
for [`docs/goals/the-week-comes-home.md`](../goals/the-week-comes-home.md). The
goal owns **what, why and the gates**; this file owns **how and in what order**.
Where they disagree, the goal wins and this file is fixed in the same diff.

Run it with `/goal the-week-comes-home`. Read the goal in full first, then this.

Arrival is assumed to be about **2027-01-23**. The cohort is **150 students**.
Feature freeze is three days before arrival.

---

## 0. Ground rules for the agent

1. **One pull request per task group (A to I)**, against `dev`, each on its own
   branch `goal/the-week-comes-home-<letter>` cut from `dev`, each with its gate
   measured and written in the goal's `## Log`. Do not batch groups.
2. **Everything ships behind one flag: `WAKA_COHORTS=1`**, read the way
   `introductionsAvailable()` reads `WAKA_INTRODUCTIONS`. With the flag unset,
   every new route reports the feature unavailable, nothing is enqueued, and no
   new surface is reachable. This is what lets work merge to `dev` before the
   founder's rulings are confirmed. The flag is not turned on in production by
   the agent.
3. **Canon first.** `AGENTS.md` and `docs/data-model.md` currently say an
   inspiration never leaves its account and a signal is the only thing shared
   to a group. Task group A changes that canon *before* any code that depends
   on it. New names go into `GLOSSARY.md` before they are used.
4. **Both languages in the same diff.** Every new string lands in
   `en-US.json` and `ko-KR.json` together. Korean is not a follow-up. A save
   that mixes Korean and English must survive every step unchanged; add that
   fixture to each new test file that handles text.
5. **Do not restore the world's room UI.** `d01ccab8` and `c2b53654` removed
   about 12,000 lines of spatial room code from the web. None of it comes
   back. The new client is flat and separate from `Home.tsx`; the only edit
   `Home.tsx` may take is mounting a route or a link.
6. **Do not restore the room engine** (PR #441). `retiredGroupJob` and
   `lib/retired-group-work.ts` stay exactly as they are.
7. **The founder laws bind every new surface** (`docs/six-laws.md`,
   `CLAUDE.md`): states render, numerals never; nothing moves unless the user
   moved it; every control is pressed by a test (Law 8); a feature the founder
   cannot exercise is not shipped (Law 9).
8. **Tenancy is enforced by the database.** Every new child table carries a
   composite `(profile_id, parent_id)` or `(group_id, parent_id)` foreign key
   in the style of the existing schema. A cross-tenant reference must be
   refused by Postgres, and a `.db.test.ts` must prove it.
9. **Privacy assertions are made on payloads and SQL scope, not on screens.**
   "A private save is absent" means a test reads the JSON a route returned.
10. **Additive migrations only.** No drops, no rewrites of kept room rows.
    `pnpm db:check` after each.
11. **Spending is a checkpoint.** No task that makes model calls runs against a
    live model until the founder has set the ceilings in ruling 4. Until then
    use `fake-model.ts` and fixtures.

### Verification, every task group

```bash
pnpm --filter @waka/api typecheck
pnpm --filter @waka/api test:unit
pnpm --filter @waka/web typecheck && pnpm --filter @waka/web test
pnpm db:check                       # when a migration was added
pnpm tsx tools/e2e/groups.ts        # returns in task group C
```

Database-backed suites (`*.db.test.ts`) need the `waka_test` database described
in `README.md`.

---

## 1. Rulings: working defaults

The agent builds to the **Default** column. A founder edit to this table is an
instruction. Rulings 1–4 and 7 must read **Confirmed** before `WAKA_COHORTS` is
turned on anywhere students can reach.

| # | Ruling | Default the agent builds to | Founder |
| --- | --- | --- | --- |
| 1 | What the cohort can see | A save is private unless its owner puts it in the cohort, per save. Cohort-visible saves show to members with the saver's name. Nothing automatic. | ☐ |
| 2 | Pods | Opt in. Formed from cohort-visible saves only. Founder approves every pod. One line of why, from visible material only. | ☐ |
| 3 | Consent | Joining shows a Korean notice (what is kept, who sees what, how to leave and erase) and takes an explicit yes, stored with its version. | ☐ |
| 4 | Admission and spend | Cohort accounts only through the cohort link. A per-account and a whole-cohort monthly model ceiling; numbers set by the founder after task B3's estimate. | ☐ |
| 5 | Second question under a reading | After True or Partly: "I knew this" / "I hadn't seen this." | ☐ |
| 6 | Phone surface | New, phone-first, beside the world. World untouched on desktop. | ☐ |
| 7 | Recording talks | One program recording per moment, only with the speaker's yes. Students do not record talks. | ☐ |
| 8 | Thin client | The client does as little as passes the easy, fun, rewarding bar. Weight goes to data, agents and the organizer console. | ☐ |

**Open question for the founder, not a blocker:** do students who are not
travelling take part from Korea? If yes, they join the same cohort and are
eligible for pods; the build is the same.

---

## 2. Names, before any code (task group A)

Add to `GLOSSARY.md`, `docs/data-model.md` and `AGENTS.md` in one docs PR.
Data and API names stay infrastructure English.

| Concept | Data and API | UI (en / ko) | Note |
| --- | --- | --- | --- |
| The 150 | `groups.kind = 'cohort'` | Cohort / 코호트 (founder picks the Korean word) | a kind of `group`, not a new table |
| A talk, visit or chat | `group_moments` | Moment / 순간 | has a time window |
| Putting a save in the cohort | `group_inspirations` | In the cohort / 함께 보기 | per save; **not** `visibility = 'public'` |
| A talk's notes | `notes` | Note / 노트 | not an inspiration; never feeds derivation |
| A marked line | `inspiration_note_origins` | Marked / 표시함 | the mark *is* an inspiration, with its origin |
| A small group in Korea | `groups.kind = 'pod'`, `parent_group_id` | Pod / 팟 | made only by approving a proposal |
| A proposed pod | `pod_proposals` | (console only) | carries `decision_trace` |
| One small challenge | `steps` | A step / 한 걸음 | Done / Not for me; a row belongs to a pod (`group_id`) or to one profile |
| Why an agent proposed it | `decision_trace` (jsonb) | Why? / 왜? | already reserved in `GLOSSARY.md` |

**A1.** Before writing A's diff, find out what `visibility = 'public'` exposes
today (`routes/public-profiles.ts`, the `/@handle` page). Cohort visibility must
not ride on it: a student putting a save in the cohort must not publish it to a
public profile. Record the finding in the Log.

**A2.** Rewrite the canon lines: layer 1 may be shown to members of a group its
owner put it in; evidence behind a *signal* still never crosses an account.
Replace the stale root `GOAL.md` with a short pointer to the goal. Fix
`docs/map.md` ("Rooms are gone"), `docs/generation.md` §5, and the English-only
lines in `README.md` and `GLOSSARY.md` (reversed 2026-08-31).
`packages/api/src/lib/generation-doc.test.ts` must stay green.

*Gate A:* docs PR merged; `goal-index` and `generation-doc` tests green.

---

## 3. What is real (task group B) — no product code

**B1.** Write `packages/api/scripts/cohort-baseline.ts`, read-only, printing:
active human profiles (a save in 30 days); how many hold 3 or more active
signals; saves per active profile per week; enrolment in the live embedding
space; rows kept in `groups`, `group_members`, `signal_shares`. The founder
runs it against production and pastes the output. The agent never holds a
production URL.

**B2.** From the deploy receipts and `git log`, state whether #546, #548, the
distant-saves pass and the hunch are live in production and dev. Deploy to
**dev** anything merged but undeployed.

**B3.** Estimate model calls and cost per student: per save (reaction line),
per night (the nightly line), the week reading, one pod line, one step a week,
and transcription per recorded hour. Use `[model-usage]` token lines from a
fake-then-one-real run on dev. Put the table in the goal's Log and add a
`## Budget` running total there.

**B4.** Extend `packages/api/scripts/weekly-seen-report.ts` with a `--group`
filter and a novelty column (needs D1's column; stub until then).

*Gate B:* the four numbers, the deploy state and the cost table are in the Log.

---

## 4. The cohort and its moments (task group C)

**Schema (one migration):**

- `groups`: add `kind` (`room` default for kept rows, `cohort`, `pod`),
  `parent_group_id` (self-reference, null for cohorts), `timezone`.
- `group_moments`: `id`, `group_id`, `title`, `speaker`, `starts_at`,
  `ends_at`, `recording_attachment_id` null, `transcript_status`.
- `group_consents`: `group_id`, `profile_id`, `notice_version`, `locale`,
  `accepted_at`, `withdrawn_at`.
- `group_inspirations`: `group_id`, `inspiration_id`, `profile_id`,
  `group_moment_id` null, `created_at`; composite foreign keys so a row can only
  name an inspiration of its own profile and a moment of its own group.

**API** (restore selectively from the parent of `f69e8565`; read them with
`git show f69e8565^:packages/api/src/routes/groups-membership.ts`, likewise
`groups.ts`, `groups-field.ts`, and the tests `group-authorization.test.ts`,
`room-visibility.db.test.ts`, `join-code-rotation.db.test.ts`). Do **not**
restore `groups-proposals.ts`, `groups-top-of-mind.ts` or `groups-wall.ts`.

| Route | Who | Does |
| --- | --- | --- |
| `POST /api/groups` | organizer allow-list only | create a cohort |
| `GET /api/groups/join/:code` | anyone, signed out too | name, consent notice text and version, nothing else |
| `POST /api/groups/join` | signed-in human | join with `{code, noticeVersion}`; writes consent |
| `POST /api/groups/:id/leave` | member | leave; removes their `group_inspirations` rows |
| `GET /api/groups/:id/moments` | member | the schedule |
| `PUT /api/groups/:id/moments` | organizer | replace the schedule |
| `PUT /api/inspirations/:id/groups/:groupId` | owner, member | put in the cohort, optional `momentId` |
| `DELETE /api/inspirations/:id/groups/:groupId` | owner | take out |
| `GET /api/groups/:id/field?moment=` | member | cohort-visible saves with saver names |

All human sessions only; agents, MCP and keeper keys are refused on every
group route except the one save path in task group G.

**Erasure and departure.** Extend `lib/account-erasure.ts` and
`lib/group-departure.ts` to sweep every new table; `.db.test.ts` for both.
*As built:* erasure leaves every group through `group-departure.ts`, so one
sweep covers both (proven in `routes/cohorts.db.test.ts`), and a cohort's or
pod's organizer seat is never handed to a student.

**Admission.** Signing up from a cohort link is the only way a cohort account is
made while the flag is on for a cohort stage; it reuses `signup-admission.ts`.
The join page works signed out and inside KakaoTalk's in-app browser: detect
that browser, offer **email sign-up first**, and show a plain "open in Safari"
line before the Google button. *As built:* a cohort member exists only through
the join code; general sign-up and `signup-admission.ts` are unchanged (their
hourly and daily creation ceilings are task H's problem, see the Log). The
browser line shows on the join page and, on the door, only to a KakaoTalk
visitor whose way back is a `/join/` link, so nothing shows with the flag off.

**Korean legal.** Add `privacy-policy.ko.md` and `terms-of-service.ko.md` beside
the English files; `LegalDocument.tsx` picks by `readStoredLocale()`. Draft the
Korean and the consent notice; mark them **draft, not reviewed** in the file
header. The founder reviews and has the university confirm before the flag
goes on. *As built:* the Korean pick sits behind `KOREAN_LEGAL_REVIEWED`
(false), so until the review a Korean reader keeps the English text in force;
flipping it is the review's own diff. The consent notice is
`packages/api/src/lib/cohort-notice.ts`, version `2026-12-23-draft-1`.

**e2e.** Bring back `tools/e2e/groups.ts` with steps that can fail: create,
join by code, put a save in, read the field as the other member, private save
absent, leave, erase.

*Gate C (from the goal, Phase 2):* two-account fixture passes every step,
including join from a KakaoTalk in-app user agent with email sign-up; a
private save is absent from every group response; leaving and erasing remove
the saves.

---

## 5. The save answers back with who else (task group D)

**D1.** `feedback`: add nullable `novelty` (`knew`, `new`). The control shows
only after True or Partly (ruling 5, Law 11). Web: the two-press control under a
reading; both catalogs.

**D2.** `GET /api/inspirations/:id/who-else` → members who have a
`group_inspirations` row in the same cohort with the same `group_moment_id`,
or the same canonical link, or an embedding within
`RELATED_INSPIRATION_MIN_COSINE`. Returns names and hues, never a count. The
query selects **only from `group_inspirations`**; a test asserts the SQL never
touches a private save.

**D3.** Show it in the Saved bubble (`kept-bubble.ts` timing unchanged) and in
`SaveBecame`. No model call.

*Gate D (goal Phase 3):* two students keep the same moment; each sees the other
named within `KEPT_STAY_MS`; a student who kept it privately is never named.
Three runs.

*As built (2026-12-23).* `feedback.novelty` is a nullable enum with a check
that it is set only on a True or Partly verdict (migration 0112), written by
`PUT /api/feedback/:id/novelty` behind the flag. The canonical link drops the
scheme, `www.`, the fragment, tracking parameters (`utm_*`, `fbclid`, `gclid`,
`igshid`, `si`) and trailing separators, and keeps the rest of the query.
Who-else shows under an opened save (`SaveBecame`, via `WhoElse`) for a
profile in a cohort; outside one it is never asked. **Two web pieces move to
E, where their surface is:** D1's two-press control goes under the reading in
E3's stream (the phone client is where students read), and the Saved bubble's
who-else line goes with E1's "In the cohort" toggle, the only way a save
enters a cohort; on the desktop world no save can be in one, so a line there
would be dead code. `kept-bubble.ts` is unchanged.

---

## 6. The thin client (task group E)

A phone-first shell at its own route, built from `NotePage.tsx`,
`InspirationComposer.tsx`, `ComposeBlocks.tsx`, `SaveBecame.tsx`,
`ShareArrival.tsx`. Three places and nothing else.

**E1. Save.** One field; camera, photo picker (several at once already works),
microphone, paste. The moment is filled in from `group_moments` by the clock in
the cohort's timezone and is changeable in one tap. "In the cohort" is a single
toggle whose last choice is remembered per account and profile (the existing
remembered-visibility scope). A save made offline is kept as a durable local
draft and sent when the network returns, without the student acting; build on
the existing draft store and prove it with a test that cuts the network.

**E2. The moment's note.** New `notes` table (`profile_id`, `group_moment_id`
null, `text`, timestamps) and `inspiration_note_origins` (`inspiration_id`,
`note_id`, `marked_at`, `line_start`, `line_end`, `quote` null, `quote_ko`
null). Opening the client during a moment lands in that moment's note. A tap on
a line marks it: that creates an inspiration from the line with its origin
row. With nothing typed, the tap creates an inspiration that holds only the
time. **Notes never enter signal derivation, embeddings for matching, or any
model prompt; only marks do.** A test asserts an unmarked line appears in no
derivation input. Export a note as Markdown in one press.

**E3. Back to you.** One stream: the creature's line, who else, tonight's line
(group F), the reading with its two questions, later the week and steps. Each
answerable in place.

**E4. Cohort.** Moments, the visible saves under each, the people. After a
moment ends: which of my marks classmates also marked, and the visible marks I
did not make.

**E5. Korean pass.** The founder reads every new Korean string before merge.
IME composition is already handled in the composer; re-test it in the note and
on the marking tap (a tap during composition must not lose the syllable being
typed).

*Gate E (goal Phase 4, 4b and the bar):* open during a scheduled moment and be
typing in under three seconds; screenshot to kept in under five seconds; an
offline save arrives by itself; ten screenshots import at once; a marked line
is a save and an unmarked line is nowhere but the note; every control pressed
by a test; the founder exercises all of it in Korean on their own phone; text
reflows at 200%.


*As built (2026-12-23).* `/week`, three places (Save, Back to you, Cohort).
"Ten screenshots import at once" is one save per screenshot: the server caps a
save at six pictures, and a screenshot is a thing that moved you; with words,
one save holds them and six pictures, the rest stand alone. A mark is private
unless "In the cohort" is on (ruling 1). A student who came in by the join
link reaches `/week` without the general onboarding; Continue after joining
lands there. The note's label reads "What was said" / "들은 내용" because the
copy gate retires "note".
---

## 7. The agents (task group F)

Each is a queue job. Each writes a `decision_trace`: the save ids it read, the
rule or prompt version, the model, and for anything shown to another person,
proof that every input was cohort-visible. Each proposes; a person decides.

| Agent | Reads | Writes | Model |
| --- | --- | --- | --- |
| **Who else** (D2) | `group_inspirations` | nothing | none |
| **Tonight's line** | the student's own saves of that day | one line, True / Partly / Not true + novelty | yes |
| **The week** | the student's own saves of the week | one reading, shown with its saves | yes; reuse `top-of-mind-harness.ts` |
| **Transcript resolver** | the program's recording of a moment, mark times | `quote`, `quote_ko` on each mark within 15 s | yes |
| **Pod former** | opted-in students' cohort-visible saves | `pod_proposals` with members, one line, trace | grouping none; one call per line |
| **Step setter** | first, a pod's members' cohort-visible saves; second, the student's saves behind a reading | first, one `steps` row with `group_id` = the pod; second, one individual `steps` row a week | yes |

**F1. Tonight's line.** Runs once per student per evening of the week, cohort
timezone, only if they kept something that day. Reuse the reaction-line gates
(`save-reaction-gates.ts`) and the specificity check; silence is a valid
output. Korean and mixed-language fixtures.

*As built, F1 (2026-12-24).* `tonight-line.ts`, table `tonight_lines`
(migration 0121). A save asks for its evening: 21:00 on the cohort's clock, so
a save at 23:00 is read the next evening. The creature's gates plus two of the
reading judge's checks (one save said over again; a name or number no save
holds). One second ask, then silence, which is recorded so the evening never
runs twice. The trace holds ids and codes, never words. Not run against a live
model.

**F2. The week.** Within three days of the cohort's end date. Reuse the reader,
harness and reviewer; do not write a new writer.

*As built (2026-12-23, Phase 9 iteration 3; audit finding 4).* The reader
could not be reused. It is written from signals, and in the pretend cohort 29
of 52 students had no active signal; the real cohort will be the same. /week
showed one entry from the whole-history top of mind, without its saves. The
week's reading (`lib/week-reading.ts`, table `week_readings`) is now:
- written when the student presses "Read my week" / "이번 주 읽어 주기", from
  every save they kept from the day before the first talk (up to 24, read
  through `renderSaveMaterial`), never from signals;
- shown with the saves it rests on;
- answered once on the server (True / Partly / Not true, then knew / new);
- counted for the organizer as totals among students with at least 8
  non-empty saves.

This departs from "do not write a new writer", and the founder should know
it. The writer is the hunch's: same route, cost line, schema, parser and
gates (`parseHunch`). Only the instruction and the window (24 saves, not 10)
are new (`buildWeekReadingRequest`). The instruction has not been run against
a live model; spend is gated.

**F3. Transcript resolver.** Organizer uploads one recording per moment with its
start time (ruling 7). Transcribe once; for each mark in that moment attach the
words spoken within 15 seconds of `marked_at`, in the language spoken and in
Korean. Not live; resolved after the talk.

*As built, F3 (2026-12-24).* `talk-recordings.ts`, tables `talk_recordings` and
`talk_passages` (migration 0124), job `quote_marks`, one per student per talk.
The organizer's browser turns any recording into plain 16 kHz sound, so the
half minute around a mark is a byte range: the second is arithmetic, not a
model's guess, and an hour is never sent to a model whole. Marks seconds apart
share one hearing. No recording without the speaker's yes; taking it down takes
the sound, what was heard and every quote. The sound goes by itself after seven
days. A quote is read only by the student who marked it. A mark now carries the
time it was pressed, not the time it reached the server. Not run against a live
model. `recording_attachment_id` stays unused.
*Added 2026-12-28.* The organizer may give a transcript with times instead
(`talk-transcript.ts` on both sides, migration 0141): same field, same yes, same
take down; the words come by arithmetic and no sound is stored.

**F4a. Meetings during the week** (founder, 2026-12-23). The organizer asks
for a round each evening. Each classmate with cohort saves is suggested at most
one new classmate a round, never one suggested before. Pairs are taken
strongest first by what they share in cohort-visible saves that the cohort
does not all share: rare words and closeness in meaning (`cohort-affinity.ts`).
Names only. After meeting, each presses "keep talking" or "not now", and only
they see it. Only a mutual keep talking leaves the database. The organizer
sees totals: suggested, happened, both, people suggested.

**F4. Pod former.** Deterministic first: opted-in students only. The features
are what they share in cohort-visible saves, rare above common, and a mutual
keep talking from a meeting (a one-sided yes or a not now is never read).
Sizes are four to six, preferring the same city where given. Then one model call per proposed pod for
its line, drawn only from members' visible saves, checked by a leak test in the
style of `introduction-leak-check.ts`. Output is proposals, never pods.

**F5. Step setter.** The pod's shared step comes first: each approved pod opens
with one thing to make together, finishable in a week, in the shape of the
2025 SNUTI challenges. It reads only the cohort-visible saves of that pod's
members, cites them, and writes one `steps` row with `group_id` set to the pod;
Done / Not for me is answered per pod. Individual steps come second: one a week
at most, concrete, finishable in a week, citing the saves it came from. A host
story may carry its own step. "Not for me" suppresses its kind.

*As built, F5 pod step (2026-12-23, Phase 9 iteration 4; audit finding 11).*
- The organizer presses "Write each pod's step" in the console. Each approved
  pod without a step gets one (table `pod_steps`, migration 0118; one per pod).
- The writer (`pod-steps.ts`, `buildPodStepRequest`) reads only the members'
  saves that were put in the cohort, with an opaque member key and no name.
- A step must rest on saves of two members or more. This is checked both in
  the parser and in the library.
- Done / Not for me is the pod's, pressed by any member.
- The step quotes its members. So it goes when any member says no, leaves the
  cohort or erases their account (`dropPodSteps`, called from `leavePods`
  and `leaveEveryGroup`).
- Individual steps are not built.
- Not yet run against a live model.

*As built, F4 (2026-12-23).* Deterministic former in `pod-former.ts`
(shared talks, the centroid of cohort-visible vectors, the same city; four
to six; the rest left for the organizer); `pod_opt_ins`, `pod_proposals`,
`pod_proposal_members` (migration 0115). The line is the organizer's until
ruling 4. Built ahead of F1–F3 and F5 at the founder's priority.
*As built, F4a and F4 rule 2 (2026-12-23).* The schema is `cohort_meetings`
and `cohort_meeting_answers` (migration 0116), and both go with the seat. The
logic is in `meetings.ts` and `cohort-affinity.ts`. `pod-former/2` replaces
plain talk overlap and the uncentred centroid with the shared rare-saves
score, plus a mutual keep talking. Privacy is proved by payload and SQL
scope in `meetings.db.test.ts`: a not now, and a one-sided keep talking,
leave the other person's response byte for byte the same as no answer.

*Gate F:* each agent has a fake-model unit suite, a Korean fixture, a trace on
every output, and an isolation test that no private save of another person is
ever selected. The step setter also has an isolation test that a pod's step is
written only from its members' cohort-visible saves. Live runs wait for
ruling 4.

---

## 8. The organizer console (task group G1) and the share door (G2)

**G1. Console**, inside `packages/web` at its own route, organizer role only
(`group_members.role`): enter and edit the week's moments; see who has joined
and consented, by name, with no words of theirs; upload a moment's recording;
review pod proposals with each one's trace and approve, edit or reject;
counts-only reporting for the goal's gates; ask for a round of meeting
suggestions each evening of the week, and read their totals (never a
person's answer).
*As built, G1 (2026-12-23).* `/cohort-console`: make the cohort and its link,
talks on the cohort's clock, the roster (names, the yes to the notice, a pod
yes; no words), counts, and pod review. The recording upload came with F3 (2026-12-24).
Meetings (Phase 9): "Suggest meetings" runs one round; the totals are
suggested, happened, both said keep talking, and people suggested.

*Gate (goal Phase 4c):* the founder sets up the January schedule and reads join
and consent status without a database query.

**G2. Share sheet.**
- *Shortcut first.* Confirm what a keeper key may do (`lib/keeper-key-auth.ts`
  and the access matrix): create an inspiration, request an upload ticket for
  an image, and put the save in the key holder's cohort. Widen the allow-list
  for exactly what is missing. Ship an iOS Shortcut "Save to WAKA" file and a
  Korean install page reachable from the client.
  *As built (2026-12-24).* The existing key was not widened: every MCP key
  already on a disk would have gained the power to place saves in a cohort. A
  third kind, `share` (`waka_share_`, migration 0123), reaches
  `POST /api/share-door` alone, one request whose body is the picture or the
  words. Install page `/share-setup`, hidden until the Shortcut's link is in
  `lib/share-shortcut.ts`. The Shortcut itself is built by hand on an Apple
  device: `docs/operations/share-shortcut.md`. The gate is open until then.
- *Share Extension second*, mobile plan M4.2–M4.4, only once the founder has
  registered signing. This part needs Xcode and a physical phone and is run by
  the founder's local agent.
*Gate (goal Phase 5):* screenshot → Share → WAKA lands as a save with its words
read, on a physical iPhone.

---

## 9. 150 at once, and operations (task group H)

**H1.** Extend `tools/e2e/at-scale.ts`: 150 accounts, 150 saves with images in
two minutes against dev. Zero lost; every save acknowledged in under three
seconds; readings may arrive late. Fix what it finds in the queue, not by
raising limits.

**H2.** Ceilings in `lib/model-budget.ts`: per account and per cohort, from
ruling 4. At the ceiling a save is still kept; only the model work waits. A
test proves a save is never refused for budget.

**H3.** Monitoring per `docs/operations/monitoring.md`: an alert on queue age,
on save errors and on spend at 50% and 80% of the cohort ceiling.

**H4.** A one-page runbook for the week in `docs/operations/`: who watches
what during each moment, and the fallback (students keep to their camera roll
and import that evening).

*Gate H (goal Phase 6):* the burst numbers in the Log; alerts exercised once on
dev.

---

## 10. After the cohort is home (task group I)

Built before arrival, run after. Order: the week (F2) on day 3; pod proposals
(F4) and the founder's review by day 10; steps (F5) weekly; the measures of
goal Phase 11 read from stored rows by `cohort-baseline.ts --after`.

---

## 10a. What has to be true: which task group produces each measure

The four assumptions are in the goal ("What has to be true"). One pull request
per assumption, then the reader. No existing gate moves.

| Assumption | Measure | Produced by | Built in |
| --- | --- | --- | --- |
| 1 | True or Partly by saves read and by language; "I hadn't seen this" | F1 tonight's line, F2 the week read back | T1: language kept on each reading; the breakdown; the pretend cohort's copy of it; the test that lists where a save is made |
| 2 | put in, taken out, shares nothing, before and after who-else, consent, erasure | C (placement, consent, erasure), D (who-else), E (the save screen) | T2: the placement record, "who can see this" on every save, who viewed, first showing of who-else, nameless counts; every save starts private |
| 3 | met twice, by city and by origin; made something; weeks 1, 4, 12 | F4 pods, F5 steps, I after the cohort is home | T3: in person or online on "we met", city compared, origin at approval, a lasting "made something", the three dates |
| 4 | the outcomes report; the ledger | G1 the organizer console | T4: the report with a floor for small groups, cohort reads in the ledger, the test that no organizer path carries a named student's words, readings or pods |
| all | one place to read it | B (`cohort-baseline.ts`) | T5: `--assumptions <groupId>`, tested against a fixture |

## 11. Order and dates

| By | Task groups | Students can |
| --- | --- | --- |
| Dec 30 | A, B, C | nothing yet (flag off) |
| Jan 6 | D, E1–E3, G1 (schedule + roster) | nothing yet |
| Jan 10 | E4–E5, F1, G2 Shortcut, H | be tested by five Korean-speaking students |
| Jan 13 | fixes from the five; F4a meetings; F2–F5 built on fake model | join, keep from host stories (pre-trip) |
| Jan 20 | freeze | — |
| Jan 23 | — | the week; a meeting suggestion each evening, one private press after |
| +3, +10 days | I | the week read back; pods |

**What must exist for the January cohort (founder, 2026-12-23):** saving on a
phone in Korean (E1), who else kept this (D), suggested meetings during the
week with a private keep talking / not now (F4a), and pods from shared saves
and mutual keep talking, with the organizer's review (F4 and G1). Nothing below
is cut before these are done. The organizer runs a round of meetings each
evening of the week (Jan 23–27); pods are proposed and approved within ten days
of landing.

If time runs short, cut in this order before touching those: F5 individual
steps, F1 the nightly line, F3 the transcript resolver, E4's "marks I
missed", G2 the Share Extension. Never cut: consent, erasure, the privacy
tests, the Korean legal text.

---

## 12. Stop conditions

Stop and report, do not work around:

- a gate fails or is marginal (the `/goal` rule);
- anything that would turn `WAKA_COHORTS` on where students can reach it;
- any live model spend before ruling 4 has numbers;
- any need for a production URL, a key, Apple signing or a Kakao app;
- a ruling in section 1 that the code would contradict;
- a privacy test that can only pass by weakening its assertion.

Everything else: make the call, say it in one clause, keep going
(`CLAUDE.md`).

## 13. Only the founder

- Confirm or change the eight rulings.
- Run `cohort-baseline.ts` against production and paste the output.
- Set the two spend ceilings after B3.
- Review the Korean privacy policy, terms and consent notice; ask the
  university whether it needs to approve them.
- Ask each speaker whether their talk may be recorded.
- Enter the week's schedule in the console.
- Register Apple signing; register a Kakao app if Kakao sign-in is wanted.
- Recruit five Korean-speaking students for the Jan 10 test.
- Mark ten of your own readings, with three friends, for the baseline.
- Exercise each surface on your own phone before it merges.
- Turn the flag on.
