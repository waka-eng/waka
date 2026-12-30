# Goal: the week comes home

Status: in progress (2026-12-23) — A merged (#663); B open, its gate waiting on the founder's baseline run; rulings 1–8 still at their defaults. Proposed the same day from the founder's direction: WAKA is for education; 150 SNUTI students arrive in about a month; "I don't want this moment to just be lost ... saving things makes them make better decisions in Korea, find their people in Korea"; "we need to support Korean super well." Nothing started. Eight founder rulings are needed in week 1 (below).
Branch: `goal/the-week-comes-home-<task group>` — one branch and one pull request per task group in the plan (A to I), each cut from `dev`.
Plan: [`docs/plans/2026-12-23-the-week-comes-home-plan.md`](../plans/2026-12-23-the-week-comes-home-plan.md) — how and in what order; this file owns what, why and the gates.
Owner: the founder decides what crosses between students, what counts as the week coming home, and the budget; the coding agent builds and measures.
Follows: `a-room-you-can-trust.md` (its write-path rules stand), `wow-insights.md` and `insight-you-feel-seen-by.md` (the reader and harness are reused), `native-capture.md` (paused; this goal takes only the incoming-share slice), `principles-as-context.md` (halted; not reopened). Contrast readers and bringing back the right save at the right time are the next goal, written once the cohort is home and fed by what it kept.
Index: when this file lands, add its row to `docs/goals/README.md` under **In flight** — `packages/web/test/goal-index.test.ts` fails otherwise.

## Why

Five visits and nearly 700 students taught the program two things. In 2024 the
week inspired and the spark died at home. In 2025 students who acted on a
story before they flew, and met the person whose story it was, carried
momentum back and passed it on. The lesson is that an inspiring week changes a
life only if something from it keeps working after the plane lands.

So the product's job starts in Korea. The week is where the material is
gathered: what each student's heart reacted to, kept in seconds, in their own
language. What they get back is what makes the week last:

- **themselves** — a reading of what their week says they want;
- **their people** — a small group in Korea who were moved by the same things;
- **a next thing to do** — one at a time, in the shape of the 2025 challenges;
- **the right save, later** — when they face a decision.

This goal is the first test of what WAKA is for (`AGENTS.md`, "What WAKA is
for"): 150 students who will not move to Korea, finding their group in Korea
from where they live, and still active twelve weeks later.

This is also where WAKA's defence is. A personal agent serves one person. It
does not have 150 people who lived the same week and chose what to keep, a
program that brings a new cohort every year, or what earlier cohorts did
afterwards.

## The promise

> Twelve weeks after they fly home, a student can point to a decision they made
> and a person they met because of what they kept that week.

## What has to be true

WAKA's long-term idea rests on four assumptions. January is the first chance
to test each. These are measures, not gates: the gates in Phase 11 stand as
written. All four are read in one place, `cohort-baseline.ts --assumptions
<groupId>`, read-only, from stored rows. Each "never" is a rule a test
enforces.

**1. What someone wants can be read from a small number of deliberate signals.**

- Measure: the share of answered readings marked True or Partly, by how many
  saves the reading was written from (3 to 4, 5 to 7, 8 to 14, 15 or more) and
  by language; the share marked "I hadn't seen this".
- Read from: `week_readings` and `tonight_lines` (the saves read, the answer,
  the language). The pretend cohort (`tools/eval/cohort.ts`) prints the same
  breakdown; it is a guide, not proof.
- Never: a save the person did not deliberately make. No passive capture, and
  nothing brought in from another source without a choice per item.

**2. People will share what they want when they control who sees it.**

- Measure: per student, the share of saves put in the cohort and the share
  later taken out; the share of students who share nothing; whether sharing
  rises after a student first sees who else kept something; consent accepted,
  declined and withdrawn; accounts erased.
- Read from: an append-only record of each put-in and take-out, the first
  showing of who-else per student, `group_consents`, and nameless counts of
  declines and erasures.
- Never: a save visible by default. Never anything inferred or shown about a
  person from saves they kept private.

**3. Groups formed this way last without living in the same place.**

- Measure: pods that met at least twice, split by same-city and
  different-city pods, and by pods formed from mutual "keep talking" against
  pods formed from shared saves alone; pods that made something. Read at
  weeks 1, 4 and 12 after the cohort ends.
- Read from: `pod_meetings` (with in person or online), a city per student
  (the city only, never an address), the pod's origin stored when it is
  approved, and a lasting record that a pod made something.
- Never: one person's "not now" or one-sided yes shown to another person.

**4. WAKA can be paid for without selling the people in it.**

- Measure: nothing to gate in January. The program-level outcomes report is
  the candidate thing a program would pay for, so it must exist and be right:
  counts only, with any figure about fewer than a set number of people held
  back.
- Read from: the report itself, and a ledger of every read of a person's data
  by anyone other than that person.
- Never: an endpoint, export or report that gives an organizer, host, program
  or any third party a named student's words, readings or pods unless that
  student made that exact item visible to them. A test fails if such a path
  exists.

## The loop and its rules

The founder, 2026-12-23: when doing is cheap, what is scarce is knowing what
you want and having people to want it with. The product has one job: turn
what moved you into people to do something with.

**The loop:** Keep (a deliberate save) → Read back (what your saves say you
want) → Meet (who wants something close to it) → Do together (the group takes
on one thing). A reading that ends with no person attached is only a mirror.

Five rules that bind every phase:

- **Saving stays a human act.** Nothing is captured passively.
- **Reveal, never prescribe.** WAKA reads back and introduces. It never
  suggests what a person should want.
- **Every connection shows why:** each pod or introduction carries the visible
  saves it rests on.
- **The data is given, visible and revocable.** Consent is part of the product.
- **WAKA does not execute.** A pod's own agents do the building; WAKA supplies
  what is worth building and with whom.

What it is not: a second brain, a companion, a feed, or a recommender of goals.

## The bar for the week: easy, fun, rewarding

The founder, 2026-12-23: "그냥 일주일 내내 좋은걸 듣고 좋은걸 읽어서 스샷을 한다면
여기 저장하는게 쉽고 재밌고 보람찼으면 좋겠어!" If saving during the week is not all
three, nothing after the week has material to work with. These bind Phases 2,
4 and 5 and are checked with five Korean-speaking students before arrival.

| | What it means here | Gate |
| --- | --- | --- |
| **Easy (쉽다)** | A screenshot is kept in two taps. No folder, no tag, no moment to pick: the moment is filled in from the week's schedule by the clock, changeable in one tap. A save made on bad venue wifi waits on the phone and sends itself later. Each evening, today's screenshots can be brought in at once. | Screenshot to kept in under five seconds; a save made offline arrives without the student doing anything; ten screenshots imported in one go. |
| **Fun (재밌다)** | The creature answers in a line, and the names of classmates who kept the same moment appear. A moment visibly fills as the cohort saves into it. The fun is people and the creature; never points, counts or streaks. | Shown the Saved bubble cold, four of five students tap through to see who else kept it. |
| **Rewarding (보람차다)** | Each night of the week, one line: what today's saves say about you, with the saves behind it. Then the week read back at home, then the pod. A save visibly becomes something. | Four of five students, asked the next morning, say they would save again today; the nightly line is marked True or Partly by at least 60%. |

## Where the weight goes

The founder, 2026-12-23: "my strength is in building data agents and infra, but
worried this is becoming too consumer product focused."

The worry is right about where the risk is. A phone app that has to be fun can
absorb any amount of work, and it is not what is hard to copy. What is hard to
copy is governed data about many people and agents that can be trusted to work
on it. So:

8. **The student app is a thin client.** *Proposed:* it does as little as
   passes the easy, fun, rewarding bar, on the note page and composer that
   exist. No new world, no new creature work. The weight goes below it.

| Layer | What it is | Weight |
| --- | --- | --- |
| **Client** | Save, the moment's note, Back to you, Cohort. Replaceable: a save may also arrive from the share sheet, a personal key, or an outside agent over MCP. | as little as passes the bar |
| **Governed data** | Cohort, moments, per-save visibility, consent, erasure, and the provenance of every reading and every pod. Who read whose memory is already logged (`consultations`). | most |
| **Agents** | The reader (the nightly line, the week), who-else, the pod former, the step setter. Each proposes and a person decides. Every proposal carries its trace: which saves, which rule, which model (`decision_trace`, reserved in `GLOSSARY.md`). | most |
| **Organizer console** | The schedule and its moments, who has joined and consented, pod review, and counts-only reporting. | new, small |

The second program to use this will not be run by the founder. It will need the
three lower rows and can bring its own client.

## Notes during a talk

The founder, 2026-12-23: "students always take a lot of notes when listening to
talks. I want them to have a strong reason to take the notes HERE."

A note and a save are different things, and the difference is the product. A
note records what was said. A save records what moved you. If every line of a
student's notes becomes a save, the one signal WAKA rests on is diluted. So
notes live here, and inside them the student marks what moved them.

Four reasons to take the notes here, in the order they can be built:

1. **The page is already open.** During a moment, opening WAKA lands on that
   moment's note: speaker and title filled in from the schedule, nothing to
   set up. Built on the one note page that exists (`NotePage.tsx`).
2. **One tap marks a line.** While typing, a tap on a line marks it as "this
   moved me." Marked lines are the saves; the rest of the note stays the
   student's private context. With nothing typed, the tap alone keeps the
   time.
3. **What the cohort marked.** When the moment ends, each student sees which
   of their marks classmates marked too, by name, and the marks classmates made
   visible that they missed. Their notes get better because 150 people were in
   the room.
4. **The tap fills in the words.** If the program records the talk, a mark's
   time is matched to the transcript afterwards and the exact words arrive on
   the mark that evening, in the language spoken and in Korean. A student
   listening in their second language can stay with the speaker and tap,
   instead of racing to type.

Reason 4 is the strongest and the one that needs a ruling:

7. **Recording talks.** *Proposed:* the program makes one recording per moment,
   only with the speaker's yes; it is transcribed once and kept for the cohort;
   students do not record talks themselves (`MAX_RECORDING_SECONDS` stays 300
   for personal recordings). A speaker who says no still gets reasons 1–3.

**Gates.** Open WAKA during a scheduled moment and be typing in its note in
under three seconds. A marked line appears as a save; an unmarked line appears
nowhere but the note. After a moment ends, a student sees a classmate's
visible mark they did not make, and never a private one. With a recording, a
mark made at a known second carries the words spoken within fifteen seconds of
it by that evening, checked in English and in Korean. Notes export as plain
Markdown in one press.

## The shape

| Thing | What it is | Built on |
| --- | --- | --- |
| **Cohort** | The 150, joined by one link. The pool for "who else" and for pods. | kept `groups`, `group_members` tables; doors from PR #420 |
| **Moment** | One talk, visit or coffee chat of the week. Saves gather around it. | per-profile `experiences`, made shareable inside a cohort |
| **Pod** | Four to six students, formed after the week, who meet in Korea. | a small group with `origin = 'pod'` |
| **Host story** | A host's one-minute story, saveable before the trip; may carry a challenge. | an ordinary cohort-visible item |

## Korean, first-class

Audit of `dev` at `64baa3a`:

**Already there:** the Korean catalog is complete (940 of 940 keys;
English-only was reversed 2026-08-31); generation is locale-aware with Korean
quality gates; Korean typing is handled in the composer; Pretendard is in the
font stack; recordings are transcribed in their original language; the eval
has Korean personas.

**Missing, in order of weight:**

1. **Privacy policy and terms exist in English only.** 150 students cannot
   consent to what they cannot read. Korean versions before any student joins.
2. **No measure of Korean reading quality on real people.** The reader once
   drifted between English and Korean (`ambition-reading.md` log). The panel in
   Phase 1 marks Korean readings specifically.
3. **Sign-in from KakaoTalk.** There is no Kakao sign-in, and Google sign-in is
   likely refused inside KakaoTalk's browser. Email sign-up must be the first
   option there. Kakao sign-in is the better door but needs the founder to
   register a Kakao app; do it if week 1 allows.
4. **Keyword search is whitespace-only** (`to_tsvector('simple', …)`), so a
   Korean word with a particle attached is a different token. Meaning-based
   recall covers part of it. Fix only if students report it.
5. **Stale docs** still say English only: `README.md`, `GLOSSARY.md`.
6. **Every new string in this goal ships in both languages in the same diff**,
   and the founder reads the Korean before merge. Mixed Korean and English in
   one save is normal for these students and must survive every step.

## Founder rulings needed in week 1

Defaults proposed; the founder's word replaces them here first. Rulings 7 and 8
are with the sections above.

1. **What the cohort can see.** *Proposed:* a save is private unless its owner
   puts it in the cohort, per save. Cohort-visible saves show to cohort members
   with the saver's name. Nothing is automatic.
2. **Pods.** *Proposed:* opt in; formed from cohort-visible saves only; the
   founder reviews every pod for this first cohort before it is announced; each
   pod gets one line on why, drawn only from what its members made visible.
3. **Consent.** *Proposed:* joining the cohort shows a Korean notice of what is
   kept, who sees what, and how to leave and erase, with an explicit yes. Check
   with the university whether it needs its own approval; Korean privacy law
   may apply.
4. **Admission and spend.** The launch checklist's first open gate. *Proposed:*
   cohort accounts are created only through the cohort link; a per-account and
   a whole-cohort monthly ceiling on model calls; the founder sets both numbers
   after the agent's estimate in Phase 1. The recorded USD 5 a month will not
   carry 150 people.
5. **The second question under a reading** — "I knew this" / "I hadn't seen
   this", one press after True or Partly. Law 11 applies: the control answers
   the statement, nothing else.
6. **The phone surface** — a new phone-first surface beside the world, bound by
   `docs/six-laws.md` unchanged; the world stays as it is on desktop.

## Phases, by week

Dates assume arrival about 2027-01-23. Every phase is tested with two accounts
before twenty, and in Korean before English.

### Week 1 — foundations (to about Jan 1)

**Phase 1. What is real.** Read-only production check: which profiles are
enrolled in the live embedding space; whether #546, #548, the distant-saves
pass and the hunch are deployed; saves per active person. The founder and
three friends mark ten of their own readings (Korean and English) with the two
questions. The agent estimates model calls per student for the week and per
week afterwards.
*Gate:* numbers and the estimate in the Log; anything built-but-undeployed is
deployed to dev.

**Phase 2. The cohort and its moments.** Cohort create (founder only), join by
link, leave; the per-save choice to put a save in the cohort; moments the
founder names in advance, picked with one tap at save time. Doors from PR #420
(`f69e8565`, `900ebd16`, `c2b53654`, `7e2650b1`, `d01ccab8`); not the engine
from PR #441. Korean consent notice, privacy policy and terms.
*Gate:* two-account fixture: join by link from a KakaoTalk in-app browser with
email sign-up; each sees the other's cohort save under the right moment; a
private save is absent from every cohort response (asserted on the payload);
leaving removes the leaver's saves; erasing an account removes them for good.

The founder starts Apple signing and, if wanted, the Kakao app registration
this week. Both have waits nothing else can shorten.

### Week 2 — the phone and the answer (to about Jan 8)

**Phase 3. Who else kept this.** In the Saved bubble and on the opened save:
the cohort members who kept the same moment or the same link, by name, never a
count.
*Gate:* two students keep the same moment; each sees the other named within
`KEPT_STAY_MS`; a student who kept it privately is never named and never
selected by the query.

**Phase 4. The thin client.** Phone-first, built from the existing note page
and composer (ruling 8). Three places: **Save** (one field, camera,
microphone, paste, the moment picker), **Back to you** (the line, the reading
with its two questions), **Cohort** (moments, saves, people).
*Gate:* the founder exercises every control on their own phone in Korean
(Law 9); every control is pressed by a test (Law 8); first save to first words
back in under a minute on mobile data; text reflows at 200%.

**Phase 4b. The moment's note.** Reasons 1–3 of "Notes during a talk" on the
phone surface; reason 4 if ruling 7 is yes, resolved after each talk rather
than live.
*Gate:* the gates in that section.

**Phase 4c. The organizer console.** For the founder as organizer: enter the
week's schedule as moments; see who has joined and consented; later, review
proposed pods with each one's trace. Counts only, never a student's words
unless that student made them cohort-visible.
*Gate:* the founder sets up the January schedule and reads join and consent
status without a database query.

**Phase 5. Saving from the share sheet.** The iOS Shortcut "Save to WAKA" on a
personal API key first; the Share Extension (mobile plan M4.2–M4.4) when
signing is ready. If neither is ready, the phone surface's own camera and
photo picker is the floor.
*Gate:* screenshot → Share → WAKA lands as a save with its words read, on a
physical iPhone.

**Phase 6. 150 at once.** A talk ends and 150 people save in the same two
minutes. Load-test save, upload and the reaction line at that burst; the queue
must delay readings, never lose or refuse a save.
*Gate:* 150 saves in two minutes on dev: zero lost, every one acknowledged in
under three seconds, readings allowed to arrive late, spend inside the ceiling.

### Week 3 — before they fly (to about Jan 15)

**Phase 7. Pre-trip.** Students join through KakaoTalk, read the consent
notice, and keep from the hosts' one-minute stories. Each gets a first sentence
about themselves before arrival. Hosts see nothing of any student's saves.
*Gate:* at least 70% of the cohort has joined and kept one thing a week before
arrival; of those, at least 80% received a first reading; every failure to
join is logged with its cause. Feature freeze three days before arrival; only
fixes after that.

### Week 4 — the week

No building. Someone watches the queue, the spend and the error log during
each moment. A paper fallback exists: if WAKA is down, students save to their
camera roll and import that evening (several images at once already works).

### After — the product

**Phase 8. The week, read back.** Within three days of landing: one reading per
student of what their week says they want, in their language, showing the
saves it came from, answerable with the two questions.

**Phase 9. Meetings during the week, then pods.** Pods are no longer formed
only by a script after the cohort ends (founder, 2026-12-23).
- *During the week:* when classmates kept the same rare things, WAKA suggests
  they meet in person. It gives names only, drawn from cohort-visible saves.
  What the whole hall kept is not a reason (who else and the suggestions both
  weight rare above common).
- *After a suggested meeting:* each person presses one thing, "keep talking"
  or "not now", and it is private to them. The other person, and the
  organizer, see nothing of it. Only the fact that both said keep talking
  ever leaves the database, and then both see that, and only that. A
  one-sided yes is never revealed.
- *Pods:* the pod former (F4) proposes pods from two inputs, what members
  share in their cohort-visible saves (rare above common) and a mutual keep
  talking. A not now feeds nothing, so it cannot show through who ends up in
  a pod. Sizes are four to six, same city where known.
- *The organizer still approves every pod* in the console, with its trace.
  Each pod opens with its one line and a first thing to make together.

A script and a review are acceptable for this cohort; the gate, not the
automation, is what matters.

**Phase 10. One step at a time.** The first step is the pod's: each approved
pod opens with one thing to make together, finishable in a week, in the shape
of the 2025 SNUTI challenges, tied to the visible saves the pod rests on. Done /
Not for me is answered per pod, for the pod's step. Individual weekly steps
stay, as secondary: one small challenge a week, tied to what the student kept,
finishable in a week; a host's story may carry its own. Done / Not for me.

**Phase 11. The gates, written now.** Thresholds are proposals; the founder
fixes them before arrival and they do not move afterwards.

| When | Measure | Proposed bar |
| --- | --- | --- |
| Day 3 home | opened the week's reading and answered it | 60% of the cohort |
| Day 3 home | of answers, True or Partly / Not true | at least 60% / at most 20% |
| The week | of suggested meetings that happened (at least one press after it), both said keep talking | 35%, with at least 30 meetings (fewer: no verdict); within 5 points of the bar counts as a fail. Set by the founder, 2026-12-23 |
| The week | students who received at least one meeting suggestion | 95% |
| Week 4 | pods that met at least once (one press: "we met") | half of pods |
| Week 4 | kept something new in Korea in the last 7 days | a quarter of the cohort |
| Week 12 | answered "one decision this changed" in a sentence | a quarter of the cohort |
| Week 12 | pods that made something together (one press, with a link or a sentence) | a quarter of pods |
| Week 12 | students in a pod that met at least twice since landing | a quarter of the cohort |

A miss is a result and is logged as one. The week-12 sentences, with
permission, are what the next cohort reads before they fly.

## What this goal will not do

- Restore the room engine or write anything on a cohort's behalf.
- Show a host, a professor or the program anything a student did not make
  visible. Program-level reporting is counts only, never a student's words.
- Add badges, streaks or counts to raise saving.
- Change introductions; they stay behind `WAKA_INTRODUCTIONS`.
- Touch the world on desktop.
- Suggest, rank or recommend what a person should want.
- Capture anything the person did not deliberately save.

## After this goal

Not started and not in scope:

- **A pod brief:** one short page of what a pod wants, drawn only from what its
  members made visible, readable by the pod's own agents over MCP.
- **Alumni across cohorts.**
- **Other programs bringing their own cohorts.**

## Docs that change in the same diffs

`GOAL.md` (replace with this goal's summary), `docs/map.md`, `docs/generation.md`
§5, `docs/data-model.md`, `README.md` and `GLOSSARY.md` (rooms, visibility,
English-only). `packages/api/src/lib/generation-doc.test.ts` enforces the
generation doc.

## Budget

No live model spend until ruling 4 has numbers. Until then every agent runs on
`fake-model.ts` and fixtures. The plan's task B3 writes the per-student cost
table here; after that, each paid phase states its expected calls and cost
before it runs, and a phase that overruns its estimate by more than double
stops.

| Phase | Calls | Cost | Running total |
| --- | --- | --- | --- |
| (none yet) | 0 | $0 | $0 |
| B: cost estimate from prompt sizes, no live call | 0 | $0 | $0 |

## Acceptance

- 150 students joined in Korean from their phones and kept what moved them.
- Every student who kept something got their week read back at home.
- Pods exist and the week-4 and week-12 numbers are in the Log, pass or fail.

## Log

### 2026-12-23 — drafted

From the audit of `dev` at `64baa3a`. Not started; rulings 1–8 open.

### 2026-12-23 — task group A: names and canon (docs only)

**A1, what `visibility = 'public'` exposes today** (read on `dev` at
`d69c360e`):

- `GET /api/public/profiles/:handle` (`routes/public-profiles.ts`, the
  `/@handle` page) serves display identity and, when opted in, the top of
  mind's entries. It never serves an inspiration, a signal or an id, whatever
  `visibility` says. So a cohort save cannot leak to `/@handle` through this
  column.
- The column's own definition (`db/schema-inspirations.ts`) says `public`
  means "the rooms this profile's account belongs to". Nothing that crosses
  an account reads it now, because rooms are unmounted. The only reader left
  is the embedding indexer, which builds a second `public`-scope vector
  (`embedding-index-operator.ts`, `inspiration-embeddings.ts`). Capture
  refuses `public` for a write into someone else's profile
  (`visibilityForCapture`).
- **Verdict:** cohort visibility must not ride on it. If it did, any save a
  person marked `public` in the room era would appear in every cohort they
  later join, without a fresh choice, and ruling 1 ("per save, nothing
  automatic") would be broken on day one. Cohort placement gets its own
  per-save row, `group_inspirations`, and `visibility` is left untouched.

**A2, canon:** `AGENTS.md` (layer 1 may be shown to members of a group its
owner put it in; evidence never crosses), `docs/data-model.md` (the visibility
note, sharing rules 1, 5, 6, 7), `GLOSSARY.md` (the language ruling corrected
to English and Korean, the cohort vocabulary table, `decision_trace`
defined), `README.md` (English and Korean), `docs/map.md` (cohorts reuse the
group tables, not the room UI or engine), `docs/generation.md` §5 (cohorts do
not revive the group's top of mind), and `GOAL.md` (now a pointer to this
goal).

**Gate A.** Criterion: the docs pull request merges with the `goal-index`
and `generation-doc` tests green. Measured: goal-index 5/5, generation-doc 17/17,
orphans + fixture-says-so + map-paths 13/13; pull request #663 merged into
`dev` after CI passed. **Verdict: pass.**

### 2026-12-23 — the loop, the rules, the pod's step

The loop, the five rules and the pod-first step were added at the founder's
direction; no gate thresholds were changed other than the new week-12 row.

### 2026-12-23 — what WAKA is for

The mission (end the geography of ambition), its test and its measure were
added at the top of `AGENTS.md` and `GOAL.md` at the founder's direction; this
goal's "Why" names it, and the measure is the last row of Phase 11 ("students
in a pod that met at least twice since landing", a quarter of the cohort),
read by `cohort-baseline.ts --mission`. No other threshold changed.

### 2026-12-23 — task group C: the cohort and its moments

Branch `goal/the-week-comes-home-c`, cut from `dev`. Everything behind
`WAKA_COHORTS=1`, read by `cohortsAvailable()` the way `introductionsAvailable()`
reads `WAKA_INTRODUCTIONS`; organizers are the `WAKA_COHORT_ORGANIZERS` list.

- **Schema**, migration `0111_cohorts.sql`, additive only: `groups.kind`
  (`room` default, `cohort`, `pod`), `parent_group_id`, `timezone`;
  `group_moments`, `group_consents`, `group_inspirations` with composite keys.
  `pnpm db:check`: "Everything's fine". `schema-cohorts.db.test.ts` 4/4.
- **Doors** (`routes/cohorts.ts`), the nine routes of the plan's table, humans
  at a browser only. `routes/cohorts.db.test.ts` 8/8: the other student reads a
  put-in save by its saver's name under its moment; the private save's id and
  words are in no response; a room-era `public` save is in none; refusals for
  another's save, a stranger, a keeper key (403), an agent (403), a
  non-organizer creating (403), a student changing the schedule (403); a stale
  notice 409; consent stored with version and language; leave and erase remove
  the saves and withdraw consent; an organizer's erasure does not promote a
  student; a moment holding saves cannot be dropped (409); flag off, every
  route 404s except leaving and taking a save out.
- **Found and fixed:** leaving hands an owner's seat to the next member. In a
  cohort that would have made a student the organizer when the organizer
  erased. Cohorts and pods are skipped.
- **Join page** `/join/:code`: `join-cohort.test.tsx` 6/6,
  `session-return-path.test.tsx` 13/13 (two new: the KakaoTalk line before
  Google on the door, for cohort arrivals only), `legal-korean.test.tsx` 3/3
  (Korean drafts unseen until `KOREAN_LEGAL_REVIEWED`; same section count as
  the English).
- **e2e** `pnpm e2e:groups` against a local stack (flag on in that process
  only, no model keys, $0): **every step passed** — organizer creates and
  schedules; student A opens the link in Chromium with a KakaoTalk user agent,
  signed out, signs up with email, lands back on the link and joins; student B
  joins over HTTP with the same agent; A's put-in save is read by B under the
  moment; the private save's id and words appear in none of 11 group
  responses; B leaves and is refused; A erases and the field is empty.
- **Suites:** API unit 2309 passed; web 2200 passed before the two fixes
  below, then the two failing gates (an undressed class, a verb off the
  register) fixed and rerun green; API and web vocabulary clean; typecheck
  clean.
- **Finding for task H, not a C failure:** production sign-up runs Turnstile
  with `createHour` 10 by default (ceiling 50) and `createDay` 50 (ceiling
  200). 150 students signing up in one room in one hour would be refused after
  the tenth, and after the fiftieth that day at the default. H needs a cohort
  allowance or raised limits for the join day.

- **Security and regression audit** (independent read of the diff): no
  blockers. Fixed before the pull request: an organizer's email must be
  verified, or whoever first signed up with that address with a password
  would own the cohort; the organizer cannot leave, because nobody is promoted
  into the seat and the schedule would be orphaned; the consent's language is
  the one the notice was shown in; the e2e keeps no password in the file.
  Recorded, not fixed: the join door has no rate limit (codes are about 40
  bits); a member already seated is not asked again when the notice version
  changes; two people racing a schedule edit and a placement can produce a 500
  instead of a 409; the field returns at most 400 saves, with no paging.
  `WAKA_COHORTS` is wired nowhere in infra, so no deploy can turn it on yet.
  After the fixes: `cohorts.db.test.ts` 9/9 plus schema 4/4, e2e 9/9 steps.

**Gate C.** Criterion: the two-account fixture passes every step, including
join from a KakaoTalk in-app user agent with email sign-up; a private save is
absent from every group response; leaving and erasing remove the saves.
Measured: e2e 9/9 steps; private save absent from 11/11 e2e responses and from
every response in the db suite; leave and erase each leave zero of the
leaver's rows in `group_inspirations`. **Verdict: pass.**

### 2026-12-23 — task group B: what is real

**B1, the baseline.** `packages/api/scripts/cohort-baseline.ts` (read-only
connection, counts only, no words or ids; `src/lib/cohort-baseline.db.test.ts`
2/2 with a mixed Korean and English fixture). The production numbers wait for
the founder to run it and paste the output; the agent holds no production URL.

| Measure | Production |
| --- | --- |
| Active human profiles (a save in 30 days, not guests) | awaiting the founder's run |
| Of those, holding 3 or more active signals | awaiting |
| Saves per active profile per week (mean / median) | awaiting |
| Active profiles by embedding space | awaiting |
| Saves still flagged `public` (room era) | awaiting |
| Kept `groups` / `group_members` / `signal_shares` rows | awaiting |

**B2, deploy state** (read from `git merge-base --is-ancestor` against
`origin/main` and the Deploy workflow runs, 2026-12-23):

| Change | In `main` | Production | Dev |
| --- | --- | --- | --- |
| #546 derivation for unenrolled profiles (`c75a1a26`) | yes | deployed (`4bbb362f`, 05:25 UTC) | deployed (`64baa3ad`) |
| #548 reader and harness (`8d54e385`) | yes | deployed | deployed |
| Distant-saves pass, round 6 (`dab2ca6f`) | yes | deployed | deployed |
| Hunch, kin-only and grounded links (`c16a176c`, `37554233`) | yes | deployed | deployed |

`origin/main` and `origin/dev` hold the same `packages/` tree; dev's last
deploy (`64baa3ad`) has no package difference from dev's head, so nothing is
merged-but-undeployed. New human profiles enroll in the embedding-2 space on
both stages (`WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2`, `sst.config.ts`);
existing profiles keep their space until their own cutover, which the
baseline's space row will count.

**B3, cost per student: an estimate, not a measurement.** The plan asks for
`[model-usage]` lines from one real run on dev. That run is live model spend,
and the founder's instruction is no live spend before ruling 4 has numbers,
so this table is built from what can be read without a call: the measured
length of each system prompt (characters / 4), the output caps in code, and
assumed list prices. It is to be replaced by the one real run once the founder
approves its cost (expected under $0.05).

Prompt sizes measured from the code: extraction 1,263 tokens, save reaction
1,352, top-of-mind synthesis 2,343, its judge 444, hunch 1,129, principle
distill 1,227, match judge 360, image description 303.

Assumed prices (to be checked on the provider's page before ruling 4): the
generation model `google/gemini-3.1-flash-lite` at $0.25 in / $1.50 out per
million tokens; image description priced the same; transcription
`google/gemini-2.5-flash` at $1.00 per million audio tokens (32 per second)
and $2.50 out; embeddings negligible (three ~150-token inputs per save).

| Unit | Calls | Tokens in / out (est.) | Cost (est.) |
| --- | --- | --- | --- |
| One screenshot save: describe, extract, match (half the time), reaction, embeddings | 4–5 | 7,300 / 1,050 | $0.0034 |
| Its share of the debounced top-of-mind refresh (one per ~3 saves) | ~1 | 3,300 / 830 | $0.0020 |
| **A save, all in** | | | **$0.0054** |
| Tonight's line, with its review (F1) | 2 | 9,000 / 400 | $0.0029 |
| The week read back, three drafts and the reviewer (F2) | ~6 | 35,000 / 8,000 | $0.021 |
| One pod line (F4), per pod of ~5 | 1 | 4,000 / 200 | $0.0013 (per student $0.0003) |
| One step a week (F5) | 1 | 3,000 / 300 | $0.0012 |
| Transcription, per recorded hour (F3) | 1 | 115,200 audio / 12,000 | $0.15 |

Per student, assuming 30 saves in the week (five a day for six days):
30 × $0.0054 + 6 × $0.0029 + $0.021 ≈ **$0.20 for the week**. For 150
students, **about $30**, plus about **$2.25** for fifteen recorded hours. After
the week, at three saves and one step a week: about **$0.017 per student per
week**, about **$11 a month** for 150. Treat each figure as within a factor of
two either way until the real run. The recorded USD 5 a month does not carry
the week: the whole-cohort ceiling for January needs to be at least about $35.

**B4.** `weekly-seen-report.ts --group <uuid>` scopes every count to one
group's members (`seen-evaluation.db.test.ts` 4/4, including a test that a
non-member's verdict and save are not counted). The novelty column is a stub
line until D1 adds `feedback.novelty`.

**Gate B.** Criterion: the four numbers, the deploy state and the cost table
are in the Log. Measured: deploy state complete; cost table present as an
estimate; the four production numbers not yet in. **Verdict: open, not
failed.** It closes when the founder pastes the baseline output. Task group C
builds no model calls and does not depend on these numbers, so it proceeds;
anything that spends (F) waits for ruling 4.

### 2026-12-23 — task group B: the mission measure (`--mission`)

At the founder's direction, `cohort-baseline.ts --mission <cohort group id>`
prints, read-only and as counts: members; members in an approved pod (a pod
row exists only once a person approves it); pods active in the last 14 days (a
"we met" press or a save put in the pod); members whose pod met on two or more
distinct days since the cohort ended (its last moment's end). It needs C's
schema, so this branch is now stacked on `goal/the-week-comes-home-c` and
merges after it. "We met" had nowhere to live, so an additive table
`pod_meetings` (migration 0112, renumbered 0119 when B moved on top of the stack, see below) holds the press; the press itself lands with
pods (F, I). `cohort-baseline.db.test.ts` 4/4, two of them the mission
fixture: seven members, two pods, a stray pod in another cohort and an old
room; measured 7 / 5 / 1 / 3 as built, and zeros with no pods. Against the
local database with no cohort: "No cohort with that id." API unit suite 2309
passed; vocabulary clean; `db:check` clean.
### 2026-12-23 — task group D: the save answers back with who else

Branch `goal/the-week-comes-home-d`, stacked on C. Behind `WAKA_COHORTS=1`.

- **D1** `feedback.novelty` (`knew`, `new`), migration 0112, additive; a check
  refuses it on a False verdict. `feedback-novelty.db.test.ts` 3/3: the owner
  sets it after True or Partly, not after False, not on another's verdict;
  flag off, 404. The web control moves to E3 (plan, "As built").
- **D2** `GET /api/inspirations/:id/who-else`, one statement from
  `group_inspirations`. `who-else.db.test.ts` 6/6, three times over: five
  students in one cohort; the same moment names each other, the same
  canonical link and a save at cosine 0.95 name the rest, a far save (cosine
  0) is not named; a fifth student who kept the same link, words and vector
  PRIVATELY is named in no response; a private save asks nobody, even its
  owner; the recorded SQL starts `WITH mine AS (... FROM group_inspirations`
  and reads only `group_inspirations`, `groups`, `attachments`,
  `inspiration_embeddings` and `profiles`, never `inspirations`.
- **D3** under an opened save, by name, each in their own light, no count.
  `who-else.test.tsx` 4/4: names drawn (mixed Korean and English); outside a
  cohort (the flag off answers 404) who-else is never asked and nothing is
  drawn; nobody else, no heading; membership is asked once per profile. The
  Saved bubble's line moves to E1's toggle (plan, "As built").
- **Suites:** API unit 2309 passed; web 2208 passed (273 files) after moving
  the new rules inside `@layer chrome` (the one-cascade gate caught them
  unlayered); both vocabulary gates clean; both typechecks clean.

- **Security and regression audit** (independent read of the diff): no
  blockers. Fixed: the novelty door is for a person at a browser
  (`humanSessionsOnly`; an agent gets 403) and answers only the owner's
  LATEST verdict on a thing; who-else is two bounded statements, each from
  `group_inspirations` (same moment or link decided in SQL, the asker's
  vector read once, at most 400 candidates compared in meaning), and never
  names another profile of the asker's own account, a nameless profile, or a
  link that normalises to nothing; under an opened save, who-else is read
  apart, so the line and readings never wait on it; joining forgets the
  cached membership. New tests: a classmate who left, a pod, the asker's own
  agent profile and an agent at the door (`who-else.db.test.ts` 8/8, three
  runs); an older verdict and an agent (`feedback-novelty.db.test.ts` 5/5).
  Recorded, not fixed: every profile sends one `GET /api/groups` per page,
  a quiet 404 while the flag is off.
- **Found by the gate, and fixed: a nameless student could not be named.**
  Sign-up by email takes no name, so a student who arrived through the
  link had an empty name, and the first gate runs "passed" by comparing two
  empty strings. Now nobody joins a cohort nameless: the door asks a
  nameless profile for "the name classmates will see" (both catalogs), the
  route refuses without one (`name_required`) and fills only an empty name,
  never replacing a chosen one (`cohorts.db.test.ts` 10/10,
  `join-cohort.test.tsx` 7/7); the e2e student types her name at the door.

**Gate D.** Criterion: two students keep the same moment; each sees the other
named within `KEPT_STAY_MS` (20,000 ms); a student who kept it privately is
never named. Three runs. Measured on the local stack (`pnpm e2e:groups`, flag
on in that process only, no model keys, $0), after the fixes: "지민 Jimin"
and "학생 B" named to each other 29 ms, 28 ms and 17 ms after the second kept
it; each sees exactly the other, by the name given; the organizer's private
save of the same words in no who-else response; plus the db fixture, three
runs, private keeper never named. (The first three runs, 52/17/30 ms, are
void: they compared empty names.) **Verdict: pass.**

### 2026-12-23 — task group E: the thin client

Branch `goal/the-week-comes-home-e`, stacked on D. Behind `WAKA_COHORTS=1`:
`/week` sends anyone outside a cohort home, and outside a cohort the cohort
doors answer 404. Three places and nothing else: Save, Back to you, Cohort.

- **E1 Save.** One field; photos (several at once), camera, voice (the
  composer's own recorder), paste of a picture. The moment is the talk on the
  clock (a talk just ended holds for 90 minutes until the next begins), shown
  in the cohort's timezone, one tap cycles the day's talks and none. "In the
  cohort" is off until chosen and remembered per account and profile. A save
  is written to the durable draft store first and sent by an outbox, oldest
  first, on opening, when the network returns and when the page is shown
  again, with its own request id (a retry keeps one save; a placement that
  failed after the save landed is retried against that save). One press with
  pictures and no words makes a save per picture; with words, one save holds
  them and up to six pictures (the server's cap), the rest standing alone.
- **E2 The moment's note.** `notes` and `inspiration_note_origins`, migration
  0113, additive. `/api/notes`: one note a talk, writing again replaces it; a
  mark makes an ordinary save from the marked lines with its origin row, in one
  transaction (nothing typed: a save holding only the time, no derivation
  asked); a mark is private unless "In the cohort" is on, then it sits under
  the note's talk; export is Markdown with marked lines quoted. On the phone
  the note is kept at every keystroke and sent a beat later; "Save this line"
  reads the field itself, so a tap during Korean composition keeps the
  syllable. The label says "What was said" / "들은 내용": the copy gate
  retires "note" in what people read. Opening during a talk lands the caret
  in its note.
- **E3 Back to you.** What the last save became (`SaveBecame`: the creature's
  line, who else), once "Saved" has stood its time; one reading from On your
  mind with Yes / Partly / Not me and, after Yes or Partly, "I knew this" /
  "I hadn't seen this" (D1's control). Tonight's line arrives with F.
- **E4 Cohort.** `GET /api/groups/:id/people` (names and hues, never a count)
  and `GET /api/groups/:id/moments/:momentId/after` (once a talk has ended:
  my marks with who else kept the same, and classmates' saves under it). The
  place opens a talk, takes a save of mine out in one press, names the people,
  and leaves in two presses (not offered to the organizer).
- **Decided on the way:** a student who came in by the join link reaches
  `/week` without the general onboarding (the door, with its notice, yes and
  name, is theirs); after joining, Continue lands in `/week`.
- **Tests:** `notes.db.test.ts` 5/5 (after the marks, every text and JSON
  column outside `notes` is searched for the unmarked line: none);
  `cohort-place.db.test.ts` 3/3; web `week-outbox` 4, `week-moment` 2,
  `week-page` 9, `moment-note` 4, `note-lines` 2, `back-to-you` 2,
  `cohort-place` 3, `onboarding-first` +1. Every control on the three places
  is pressed by a test. Web 2235+ passed; both vocabulary gates and both
  typechecks clean.

**Gate E.** Criteria and measurements, local stack (`pnpm e2e:week`, a
390-wide phone in Korean, real uploads to the local object-store stub, flag
on in that process only, $0), three runs:

| Criterion | Run 1 | Run 2 | Run 3 | Verdict |
|---|---|---|---|---|
| open during a talk, typing in its note, < 3 s | 489 ms | 415 ms | 467 ms | pass |
| screenshot to kept, < 5 s | 160 ms | 104 ms | 156 ms | pass |
| an offline save arrives by itself | 53 ms after reconnect, no press | 53 ms | 54 ms | pass |
| ten screenshots import at once | 10 saves, 711 ms | 604 ms | 676 ms | pass |
| a marked line is a save; an unmarked line is only in the note | 213 columns searched, none | none | none | pass |
| every control pressed by a test | component suites + e2e (export fetched) | | | pass |
| text reflows at 200% | no sideways scroll in any place | | | pass |
| the founder exercises it in Korean on their own phone | — | | | **open: phone step** |

`pnpm e2e:groups` reran on the same stack: every step passed (named 21 ms).
**Verdict: pass on everything measurable here; the founder's own Korean pass
(E5) on a phone is the remaining criterion and is listed for the pull
request.**

- **Security and regression audit** (independent read of the E diff): no
  blockers. Fixed, each with a test:
  - a note's writes and marks go through one chain on the phone, and a mark
    carries the words the phone saw: a slow older write can no longer land
    after a newer one and make an unmarked line a save (409 if the server
    holds other words; `moment-note` +1, `notes.db` +1);
  - a mark is queued on the phone with its own id (migration 0114, additive:
    `inspiration_note_origins.client_mark_id`, unique per profile), sent when
    the network returns, and sent twice is still one save; a refused mark is
    said plainly ("이 줄은 저장되지 않았어요");
  - a mark is no longer than a save (8,192 characters; 413);
  - the outbox: a refused placement (they left, the flag is off) keeps the
    save private and goes on; a refused save goes back to being an ordinary
    draft for the home composer; a queued draft is never adopted by the home
    composer; a picture already uploaded is not sent again; one press is
    queued whole or not at all; the outbox is flushed from the app shell on
    every page, not only `/week`;
  - `/week` opened in a dead hall uses the last seat the phone saw; only a
    real answer sends the student home;
  - the profile export now carries notes, their marks, the yes to a cohort's
    notice and the cohort placements (data requests; `notes.db` +1).
  Recorded, for the founder: "In the cohort" is remembered between saves,
  as the plan's E1 says; ruling 1 reads "per save, nothing automatic". The
  toggle is on screen at every press, so each save is still chosen; if the
  founder wants it to fall back to off after each save, it is one line.
- **After the fixes:** web 2241 passed (280 files); API unit 2292 passed
  (the three embedding operator-CLI suites fail only in this worktree, where
  `node_modules` is linked; in the checkout they pass, 17/17); the db suites
  for notes, the cohort place, cohorts and the export 94/94; both vocabulary
  gates, seams, both typechecks, `db:check` clean. Gate E rerun, three runs:
  typing in the note 446 / 418 / 420 ms, screenshot to kept 210 / 102 / 102
  ms, offline save 55 / 53 / 54 ms after reconnect, ten screenshots 718 / 557
  / 455 ms, 213 columns searched (none), export fetched, reflow clean;
  `e2e:groups` named 20 ms. **Verdict: pass, the founder's phone step open.**

### 2026-12-23 — task groups F4 and G1: pods with the organizer's review

Branch `goal/the-week-comes-home-f`, stacked on E. Behind `WAKA_COHORTS=1`.
The founder's priority (2026-12-23) names this with E1 and D as what must
exist for January, so it comes before F1–F3 and F5.

- **F4 the pod former.** Migration 0115, additive: `pod_opt_ins` (a
  student's yes, with a city if given), `pod_proposals` (status, line,
  trace, the pod once approved), `pod_proposal_members`; every member row
  is tied to the cohort seat, so leaving or erasure takes it. The former
  (`pod-former.ts`) is pure and deterministic: shared talks (Jaccard), the
  centroid of cohort-visible save vectors (cosine) and the same city; four to
  six; as few pods as fit, the rest left for the organizer; the same people
  give the same pods in any order. It reads only `group_inspirations`, and a
  proposal's trace lists those rows. No model call: the pod's line is the
  organizer's until ruling 4, and a model-written line will pass
  `introduction-leak-check.ts` first.
- **Ruling 2 in code.** Opt-in only; nothing is a pod until the organizer
  approves; approval may change the members (only to people who said yes and
  sit in no pod) or write the line, and seats a `pod` group under the
  cohort; saying no takes a student out of what still waits; leaving the
  cohort leaves its pods.
- **G1 the console**, `/cohort-console`, the owner seat only: make the
  cohort and copy its link; enter and change the talks on the cohort's clock;
  who joined and said yes to the notice, by name, with none of their words;
  counts for the gates; propose, take out, add, write the line, approve or
  reject. The recording upload (F3) is not here: it is third in the cut
  order.
- **The student's side:** in the Cohort place, "소모임에 넣어 주세요" with an
  optional city, one press back ("소모임은 안 할래요"), and once approved the
  pod's line and its members by name. The organizer is offered none.
- **Tests:** `pod-former.test.ts` 3/3 (sizes, same talks and city together,
  order-free); `pods.db.test.ts` 5/5, three runs (only yes-sayers; the trace
  reads only cohort saves while a private save closer in meaning sits beside
  each; approve with an edit, a non-yes refused; the console is the
  organizer's, off with the flag, no is never behind it; no, leaving and
  erasure; the roster has no words or emails); `cohort-console.test.tsx` 3/3;
  `cohort-place.test.tsx` +2. Web 2246 passed (281 files).

**Gate F4 (plan §7, for an agent with no model).** Criterion: a unit suite, a
Korean fixture, a trace on every output, and an isolation test that no
private save of another person is ever selected. Measured: all four, above;
the private save in the isolation test is chosen to be closer in meaning
than anything shared, and appears in no response. **Verdict: pass.**

**Gate G1 (goal Phase 4c).** Criterion: the schedule is set up and join and
consent status read without a database query. Measured on the local stack
(`pnpm e2e:pods`, flag on in that process only, $0), three runs, the
organizer only in a browser: the cohort made and two talks entered on Seoul
time, stored as those instants (10:00 KST → 01:00Z); the roster named all
six students and each one's yes to the notice, and the page held none of
their words; one proposal of exactly the four who said yes, its trace only
their cohort saves; nothing a pod before approval; after taking one out and
writing the line, three seated, and a member opening `/week` saw the pod's
line and the members by name. `e2e:week` and `e2e:groups` reran clean.
**Verdict: pass here; the founder's own setup of the January schedule is the
phone (desk) step on the pull request.**

**F4/G1 audit (independent, 2026-12-23): one blocker, four should-fix; all fixed.**
- *Blocker:* a proposal's stored trace kept each member's id, city and cohort save ids, so a no, leaving or erasure left them in approved and rejected proposals. The stored trace now holds no person (rule, model, where it read, mean pull). The per-member part is read when listing, from rows that go with the person. A db test checks the stored and listed traces after a no, a leave and an erasure.
- A no now also takes the student out of the pod they sit in, and the pod view offers it. Leaving writes a `left` event for each pod seat, as erasure already did.
- Pod work in a cohort takes a row lock first. A db test shows two approvals at once seat four people, not eight.
- In the console, a blank title or an end before the start sends nothing and says the schedule was not saved; before, a blank title silently removed a talk. A new talk lasts an hour. A refused decision says so.
- The former takes one vector per save.

Rerun: pods.db 7/7, with cohorts.db and account-erasure.db, 31/31 three times; web 2248; e2e:pods 3/3; e2e:week and e2e:groups clean.

### 2026-12-23 — Phase 9 measurement: the pretend cohort, baseline

`pnpm eval:cohort` (tools/eval/cohort.ts, people in tools/eval/cohort-personas.ts): 52 people (9 planted groups of five that want compatible things, 7 decoys that share a group's topic and want something else), 34 of them writing in Korean or mixed Korean and English, each with a hidden want the system never sees. Nine talks everyone attends; each person keeps 8 to 14 saves and puts about four in five in the cohort. Fake client, hash embeddings, lexical judge; `--live` is refused. Deterministic: two runs gave the same numbers. 25 s.

**A guide, not proof.** The people are templates and the fake client reads words, not meaning. The real checks are the five Korean-speaking students on January 10 and the cohort itself.

Baseline, measured on `goal/the-week-comes-home-f` (cf6498e2) before any change:

| Number | Baseline |
| --- | --- |
| Reading accuracy, Korean and mixed (n=34) | 29.4% |
| Reading accuracy, English (n=18) | 5.6% |
| Suggestion precision (who else kept this) | 6.9% (54 of 783) |
| Pod purity | 38.1% over 9 pods |
| Coverage (at least one in-group suggestion) | 75% (39 of 52) |

Beside them: every person got some reading, and 23 of 52 had an active signal. Each person was shown 15.1 people on average. Of the 52, 35 were never shown to anyone, and one was shown to 51. Who else picks its eight by alphabet (`who-else.ts:133`). There were 9 pods, sizes 5 to 6.

### 2026-12-23 — Phase 9 iteration 1: who else weights what is rare (audit findings 1 and 2)

Expected to move: suggestion precision (6.9%) and coverage (75%), and to end the alphabet concentration (35 never shown, one shown to 51).

**Tried first, reverted.** Keeping the same-talk rule and only replacing the alphabetical cut with a draw fixed per pair. Precision went from 6.9% to 5.8%, coverage from 75% to 53.8%, and the never-shown count from 35 to 0. Fairer, but it does not move the number this change was for, so it was reverted. Matching one save against one save by meaning was also tried offline and was at chance: in-group pairs were about 9% of the pairs above every cosine cut from 0.3 to 0.9.

**Kept.** `readWhoElse` now scores each classmate in two parts.
- **What this save shares with them** decides whether they appear at all. That is a talk or a link, weighted by how few in the cohort hold it, or a rare word (the IDF of `wordsIn`, with Korean particles removed), or closeness in meaning. The total must reach `WHO_ELSE_MIN_SCORE` = 0.3. A talk the whole hall kept now names no one.
- **Who they are to me across the week** decides which eight. That is the rare words all my cohort saves share with all theirs, plus twice the cosine of our save centres after the cohort's mean is removed. Ties are broken by a draw fixed per pair. Names are shown alphabetically only after the eight are chosen.

| Number | Before | After |
| --- | --- | --- |
| Reading accuracy, Korean and mixed | 29.4% | 29.4% (not touched) |
| Reading accuracy, English | 5.6% | 5.6% (not touched) |
| Suggestion precision | 6.9% (54 of 783) | **19.7%** (82 of 416) |
| Pod purity | 38.1% | 38.1% (not touched) |
| Coverage | 75% (39 of 52) | **82.7%** (43 of 52) |

Each person was shown 8 people on average, not 15.1. Times a person was shown to others ran from 1 to 21, median 7; before, the range was 0 to 51 and 35 were never shown. With eight names and groups of five, the ceiling for precision is 50%.

**Privacy.**
- Words are read only through a placement row. `JOIN inspirations` is pinned to `group_inspirations` by id *and* owner, so a save that is not in the cohort has no row to join to.
- Those words are already readable by every classmate in the cohort's field (`readCohortField`). They are compared on the server and never returned.
- The SQL-scope test now proves that pinning statement by statement. It used to forbid `inspirations` outright.
- A new payload test: a rare word shared only with a classmate's *private* save names no one.

**Limits.** This is a guide, not proof. The pretend cohort's group members write the same lines, so rare words carry more here than they will for real students. Hash embeddings do not cross languages; real embeddings will, and they carry the meaning half of the week score. The real checks are January 10 and the cohort itself.

### 2026-12-23 — Phase 9 iteration 2: meetings during the week, a private keep talking, pods from mutual yes (founder's change; audit findings 3 and 7)

**The founder's change**, recorded above in Phase 9, the plan (F4a, F4, G1 and §11) and here:
- When classmates kept the same rare things, WAKA suggests they meet in person, by name only, from cohort-visible saves.
- After meeting, each person presses "keep talking" or "not now", and the press is private to them.
- The pod former proposes pods from what members share in cohort-visible saves plus a mutual keep talking. A one-sided yes is never revealed.
- The organizer still approves every pod.

Expected to move: pod purity (38.1%), and a meeting number that did not exist before. Who else and the reading are not touched.

**Built:**
- **Schema.** `cohort_meetings` and `cohort_meeting_answers` (migration 0116, additive). Both go with the seat.
- **Library.** `meetings.ts` holds a round, my meetings, my answer, mutual pairs and the organizer's totals. `cohort-affinity.ts` holds the shared rare-saves score, read only through placement rows.
- **Pod former.** `pod-former/2` now reads the shared rare-saves score plus a mutual keep talking, in place of plain talk overlap and the uncentred centroid.
- **Routes.** `GET /groups/:id/meetings`, `PUT /groups/:id/meetings/:meetingId/answer`, and, for the organizer, `POST /groups/:id/meetings` and `GET /groups/:id/meeting-totals`.
- **Screens.** "Someone to meet" on the cohort place, and "Suggest meetings" with totals in the console. Both are in English and Korean.

**Privacy** (`meetings.db.test.ts`, 6 of 6):
- After a not now, and after a one-sided keep talking, the other person's response is byte for byte the response with no answer.
- The organizer reads totals only.
- Every statement that reads `cohort_meeting_answers` reads either the asker's own row or `count(*) … = 'keep_talking') = 2`, checked subquery by subquery. Mutation check: adding the other person's answer to the select, though never returned, turns that test red.
- A not now changes no pod proposal.
- Leaving or erasure removes the meeting and both answers.

**Numbers.** Three runs. Who else and pod formation break ties by draws from database ids, so pod purity and coverage vary slightly run to run.

| Number | Before (iteration 1) | After |
| --- | --- | --- |
| Reading accuracy, Korean and mixed | 29.4% | 29.4% (not touched) |
| Reading accuracy, English | 5.6% | 5.6% (not touched) |
| Suggestion precision (who else) | 19.7% | 19.7% (not touched) |
| Pod purity | 38.1% | **42.2% to 44.4%** |
| Coverage (who else) | 82.7% | 82.7% to 84.6% |
| Meeting precision (pairs from one planted group, 4 rounds) | none | **28.7% to 30.1%** (chance about 8%) |
| Meeting coverage (at least one suggestion) | none | **100%** |
| Both said keep talking, of meetings that happened | none | 25.3% to 26.6%, **under an assumed click model** (same group: 80% say yes; anyone else: 25%) |

The last line is not outcome 2. It restates meeting precision through an invented model of who clicks. The real number comes only from the week itself, against the proposed bar of 35%.

**A guide, not proof.** The real checks are the five Korean-speaking students on January 10 and the cohort itself.

### 2026-12-23 — Phase 9 iteration 3: the week's reading from every week save, not from signals (audit finding 4, with 5 in part)

**Expected to move:** reading accuracy, Korean and English, and readings for students with no active signal.

**Change:**
- /week asks for and shows the week's reading. It is written from every save the student kept that week (up to 24), never from signals, and shown with its saves.
- It is answered once, on the server, and counted for the organizer among students with at least 8 saves (`/reading-totals`). This is outcome 1's question, countable per cohort.
- The hunch writer's route, schema and gates are reused, with a week instruction and window. It has not been run against a live model.
- Migration 0117 (`week_readings`) is additive and goes with the seat. Both languages.

**Fake writer:** in the pretend cohort it reads every week save and names the two words that come back in the most saves. It is lexical, like the rest of the fake client.

| Number | Before | After (3 runs) |
| --- | --- | --- |
| Reading accuracy, Korean and mixed (n=34) | 29.4% | **50%** |
| Reading accuracy, English (n=18) | 5.6% | **16.7%** |
| Week reading alone names the want, Korean and mixed / English | none | 35.3% / 16.7% |
| Students with no active signal who get a reading that names the want | 0 of 29 from the week | 7 of 29 |
| Suggestion precision | 19.7% | 19.7% |
| Pod purity | 42.2% to 44.4% | 44.4% |
| Coverage | 82.7% to 84.6% | 82.7% to 84.6% |
| Meeting precision / meeting coverage | 28.7% to 30.1% / 100% | 28.7% to 30.1% / 100% |

**Verdict:** the number moved, so the change is kept. It is still far below the outcome-1 bar of 60% True or Partly. That bar is on real students' own answers, and the lexical fake can only name words; it cannot say why. The writer's instruction is the next thing a live run would test. With the cohort's word frequencies, it could also tell what is the student's own from what a talk said. That is a lever for later.

**A guide, not proof.** The real checks are the five Korean-speaking students on January 10 and the cohort itself.

### 2026-12-23 — Phase 9 iteration 4: each pod leaves with one small thing to make together (audit finding 11, plan F5)

**Expected to move:** approved pods that leave with a step, from 0. The audit's measure is that every approved pod has one, plus an isolation test.

**Change:**
- The organizer asks for steps in the console. Each approved pod gets one thing to make together, finishable in a week.
- It is written only from the members' saves that were put in the cohort, never with names, and rests on two members or more.
- Done / Not for me belongs to the pod.
- The step goes with any member who leaves or erases their account. Migration 0118 (`pod_steps`) is additive. Both languages.
- The writer reuses the hunch route and cost line, with its own instruction and gates. It has not been run against a live model.

| Number | Before | After (3 runs) |
| --- | --- | --- |
| Approved pods that leave with a step | 0 of 9 | **9 of 9** |
| Steps that name the want most of their pod share (lexical markers) | 0 of 9 | 0 of 9 |
| Reading accuracy, Korean and mixed / English | 50% / 16.7% | 50% / 16.7% |
| Suggestion precision | 19.7% | 19.7% |
| Pod purity | 42.2% to 44.4% | 42.2% to 44.4% |
| Coverage | 82.7% to 84.6% | 82.7% to 84.6% |

**Reverted, not kept:** the writer was also given the words two or more members kept that few others in the cohort did (rare-weighted, as in who else). That moved the grounded-step count from 0 to 1 of 9. A one-pod change is inside the noise, which counts as a fail, so it came out. The lists themselves looked right ("regulars / 반찬가게", "gig / indie / payouts"). The lexical fake chooses badly among them, and the markers are narrow. A live writer may use them better; that is for a gated run.

**Verdict:** the audit's measure for finding 11 is met: every approved pod has a step (9 of 9), and the isolation test (`pod-steps.db.test.ts`) passes. Whether a step is about what the pod shares is not shown by this eval.

**A guide, not proof.** The real checks are the five Korean-speaking students on January 10 and the cohort itself.

### 2026-12-23 — Phase 9 iteration 5: a cohort member opening WAKA lands on the week (audit finding 6)

**Expected to move:** nothing in the pretend cohort, which does not model opening the app. The audit's measure is one web test and a phone.

**Change:** in `RequireAuth`, a plain open of `/` with nothing asked for goes to /week when this device has seen the student's seat. A student who joined by link and never did onboarding is asked about on the server: a cohort member goes to /week, anyone else to onboarding as before. Week already sends anyone outside a cohort home, so a stale seat costs one hop.

**Measured:** `cohort-lands-on-week.test.tsx`, 3 of 3. The four numbers are unchanged; this change does not touch them.

**Limit:** an onboarded student opening a home-screen icon whose storage has never seen the seat stays home. On iOS, the installed app does not share storage with Safari. Asking the server on every open would delay Home for everyone; that waits on the founder's phone check.

### 2026-12-23 — Phase 9 iteration 6: a link typed on the week is fetched (audit finding 8)

**Expected to move:** nothing in the pretend cohort. That eval already gives each link save a fetched page (`pipeline.ts` writes the link attachment), so it was measuring a product that did not exist; this change makes the product match it. The audit's measure is a unit test.

**Change:** `week-outbox.ts` sends every URL typed on the week as a link attachment, as Home does (`inspirationLinks`). Its page is then fetched and read, and two students who kept the same page can match on it. The kind is 'mixed', as on Home.

**Measured:** `week-outbox.test.ts`, 6 of 6 (one new test). Web suite: 2259 of 2259. The four numbers are unchanged; this change does not touch them.

### 2026-12-23 — Phase 9 iteration 7: outcome 1's secondary measures are countable (audit findings 5 and 9, counting part)

**Expected to move:** nothing. This change makes two secondary measures countable; it does not move them. The audit's measure is a db test on a fixture.

**Change:** the organizer's reading totals (`readWeekReadingTotals`, shown in the console) now also count students, the week's saves, the saves WAKA could read, and the days of talks. From those, the console gives saves per student per day and the share of saves read. A save with attachments counts as read when every attachment yielded words (a page, a picture's words, a transcript). A save without attachments counts as read when it has words. These are totals only; nobody is named.

**Measured:**
- `week-reading.db.test.ts`, 5 of 5. Its fixture has a photo whose reading was unavailable: 11 saves, 10 read.
- Pretend cohort (`it7-readable`): 577 saves by 52 students over 3 days, 3.7 per student per day. WAKA could read 100% of them, because the pretend cohort's photos all come already read (corrected 2026-12-25: this line said it had none), so it says nothing about finding 9's real risk.
- The four numbers are unchanged:

| Number | Value |
| --- | --- |
| Reading accuracy, Korean | 50% |
| Reading accuracy, English | 16.7% |
| Suggestion precision | 19.7% |
| Pod purity | 44.4% |
| Coverage | 82.7% |

**Still open from finding 9:** shrinking photos over 8 MB on the phone, and saying on a save when it was not read. These wait for the January 10 students' share of saves read; if it is under 90%, they come next.

### 2026-12-23 — Phase 9, audit finding 10: the Korean judge, checked, no change

**Expected to move:** the Korean/English gap, if the lexical judge was crediting Korean readings for prefix matches.

**Checked:** every Korean or mixed week reading in `it7-readable` that the judge counted as a hit, 13 of 34, by hand. Each names a real truth marker as a whole word or with a particle after it: 계측기, 아두이노, 협동, 혼자, 안부, 이주노동자, 수수료, 브랜드, 로봇, retrofit, alone, shift. None is a prefix false positive.

**The gap comes from the fake writer.** It picks the two words that recur most across a student's saves. Most English recurring words are common ("workers", "laptop", "first", "one"), and most Korean recurring nouns are specific. A stricter judge would not move the gap. The week reading no longer reads signals, so running the pretend cohort with promotion disabled no longer bears on it.

**Verdict:** no change shipped. The real measure of reading accuracy by language is the January 10 students' True / Partly / Not true, which the console now counts.

### 2026-12-23 — Phase 9 iteration 8: the organizer sees why each pod (audit finding 12)

**Expected to move:** the share of proposals whose console view names what most of the pod shares. Before: 0 of 9; the console showed only save counts.

**Change:** each pod proposal carries a why:
- up to five words that two or more of its members put in the cohort and few others did, weighted as who-else weighs them;
- up to three of those members' cohort saves holding them.

Only placements in this cohort are read. Every member of the cohort can already read them in the cohort's field.

**Measured (`it8-pod-why`):**
- 9 of 9 proposals show shared words; 8 of 9 name the want most of the pod shares. The 9th shows lunch words ("kimbap", "lunch") beside carbon ones.
- The four numbers are unchanged: Korean 50%, English 16.7%, precision 19.7%, purity 44.4%, coverage 84.6%.
- `pods.db.test.ts`: 8 of 8. A new test checks that the why quotes only the pod's own members' cohort saves, never a private save and never an outsider's.
- `cohort-console.test.tsx`: the why renders, with words and named saves.

### 2026-12-23 — Phase 9, audit finding 13: covered by iteration 2

**Measured:** `it8-pod-why`. Suggested meetings reach 52 of 52 students. Who-else, beside a student's own cohort saves, reaches 44 of 52.

The per-student guarantee the audit asked for (each student gets at least one scored suggestion when any clears the floor, capped per suggested person) is what iteration 2's meeting round already does. Its global greedy pairs everyone left once. Nothing new was built.

### 2026-12-23 — Phase 9 iteration 9: on venue wifi the week opens at once (audit finding 14, first part)

**Expected to move:** nothing in the pretend cohort, which does not model the network. The audit's measure is a web test and airplane mode on a phone.

**Before:** /week waited for the cohort request even when this phone had seen the seat. On venue wifi that hangs rather than fails, the page sat on its loading frame.

**Now:** a seat this phone has seen opens at once, and the network's answer follows it. The talk chosen by the clock is set once, so a later answer never moves what the student is looking at. A real "no cohort" answer still sends them home.

**Measured:** `week-page.test.tsx`, 11 of 11. The new test fails without the change: a cohort request that never answers, with a seat seen before.

**Still open from finding 14:** queued line marks are sent only while that talk's note is open. Sending them from `WeekOutboxFlush` means taking MomentNote's mark queue into a module, and comes next if the founder's airplane-mode check shows marks waiting.

### 2026-12-23 — Phase 9, audit finding 16: waiting on a gated live run

Giving the reader each save's talk title cannot be scored by the pretend cohort. Its fake writer picks the most-repeated words, and talk titles repeat across a whole room, so any change in the number would be the fake's, not the product's. This is measured only in a live run, which is budget-gated: about 52 week readings at the hunch's cost line. No change is shipped without that number.

### 2026-12-23 — Phase 9 iteration 10: the judge catches an invented Hangul name (audit finding 19)

**Expected to move:** the judge's invented-specifics hard fail, which now sees Korean names. Before, it saw only capitalised Latin names. The audit's measure is a unit test.

**Change:** `inventedSpecifics` now flags two or three Hangul syllables before a name title (씨, 선배, 언니, 누나, 오빠) that no save holds: a reading naming someone it never read. Particles and vocatives are left alone, so 고양이가, 괜찮아, 아저씨 and 솜씨 are not names. An earlier, wider pattern that also read particles and vocatives flagged those words, and was narrowed before commit.

**Measured:**
- `wow-judge.test.ts`: 35 of 35. Four new cases: a held name, an invented one with a space before its title, an invented one with its title attached, and four look-alike words.
- Pretend cohort (`it10-hangul`): the four numbers are unchanged (Korean 50%, English 16.7%, precision 19.7%, purity 44.4%, coverage 84.6%). Truth hits do not read hard fails, and the fake writes no names.

### 2026-12-23 — Phase 9 iteration 11: pods and the talk's after are tested on their SQL (audit finding 20)

**Expected to move:** what the privacy tests can see. Before, the pod and cohort-place tests checked only payloads.

**Change (test only):** a case in `pods.db.test.ts` records every statement that proposing, listing proposals and a talk's after send. It uses a second drizzle client on the same connection, with a query logger. The case holds that:
- no statement reads `inspirations` on its own;
- every join of it is pinned by id and by owner either to a `group_inspirations` row, or to the asker's own profile through a parameter that is the asker's id.

**Found:** the talk's after reads the student's own marked lines through note origins, pinned to their own profile. This is legitimate, and the payload tests never saw it. It is now checked by parameter.

**Measured:**
- `pods.db.test.ts`: 9 of 9. 28 statements were recorded; 3 read through placement rows and 1 read the asker's own.
- Mutation check: dropping the owner pin from one pods join makes the case fail.
- The four numbers are unchanged (test only).

### 2026-12-23 — Phase 9 iteration 12: a replayed mark reads its own save as its owner's (audit finding 21)

**Change:** when a mark is sent twice (`clientMarkId`), `markNote` now reads the save's text and its placement with `profile_id = me`. Before, it read them by id alone. The origin row it came from was already pinned to the owner, so nothing leaked; this makes the statement say so by itself.

**Measured:** `notes.db.test.ts`, 7 of 7, including the replayed mark. API typecheck passes. The four numbers are unchanged.

### 2026-12-23 — Phase 9, audit findings 22 to 24: closed without a change

- **22 (who-else's meaning check sees only the newest 400 cohort saves):** superseded by iteration 1. Who-else now scores every classmate from all their placements, by rare words, rare links and a person-centroid; there is no 400-save window.
- **23 (B #664 and D #668 both add migration 0112):** depends on merge order. Whichever merges second renumbers its migration and runs `pnpm db:check`. It is left for the merge, not guessed now.
- **24 (marks get no creature line and do not update Back to you):** superseded by iteration 3. A marked line is a week save, so the week reading reads it. The week shows no creature line for any save, so marks are not treated differently.

**Where the audit stands:** of the 24 findings, iterations 1 to 12 changed 1, 2, 3, 4, 5, 6, 8, 9 (counting part), 11, 12, 14 (first part), 19, 20 and 21. 7 and 13 were covered by iterations 2 and 1–2; 10 was checked with no change; 17 was done in iteration 3. Still open:
- 15 and 18: on the founder's iPhone;
- 16: a gated live run;
- 9: the photo-shrink part waits on the January 10 share of saves read;
- 14: the marks-flush part waits on the airplane-mode check.

### 2026-12-23 — Outcome-2 bar set; live run deferred to January 10

**Bar (set by the founder):** of the suggested meetings that happened, at least 35% must end with both people pressing keep talking, counted over at least 30 meetings. Fewer than 30 meetings gives no verdict, and a value within 5 points of 35% counts as a fail.

The reasoning: a mutual yes is about each person's yes rate squared, so 35% means a typical person said keep talking about 60% of the time. With 52 students, one meeting round gives about 26 meetings, so the verdict needs two rounds. The pretend cohort's 26.6% comes from an assumed click model and is not evidence either way.

**Live model run:** not now. A live run on template people would measure the writer on templates; the January 10 students measure it on real saves, with the same code. **Rule, set now:** if more than 20% of the January 10 week readings are answered Not true, fund a live run aimed at the week-reading writer only.

### 2026-12-24 — B moved on top of the stack; its migration renumbered 0119

B (#664) and D (#668) each added a migration 0112. The stack above D already runs 0111 to 0118, and drizzle's migrator skips any migration whose timestamp is older than the last one applied. Merging B's 0112 first could therefore have left the stack's 0112 to 0118 silently unapplied on a database that had B.

B's `pod_meetings` depends only on 0111. So B now carries the whole stack, and its migration was regenerated after 0118 as 0119 with a fresh timestamp. **B merges last.**


### 2026-12-24 — Phase H: 150 at once

**H1, the burst** (`pnpm e2e:cohort-burst`): 150 students, one save with a picture each, through the phone's own four steps (upload address, picture, save, placement). Local API process, local Postgres, the object-store stub, and the queue's drain off, so no model was reached.

| | spread over 20 s | all in the same instant |
| --- | --- | --- |
| kept / pictures / in the cohort / queued to be read | 150 / 150 / 150 / 150 | 150 / 150 / 150 / 150 |
| save acknowledged: half / 95% / slowest | 28 / 38 / 61 ms | 1125 / 1489 / 1529 ms |
| press to in the cohort: half / slowest | 48 / 151 ms | 2431 / 2506 ms |

The bar is zero lost and every save acknowledged in under 3 s. Both runs meet it **on this machine**. The plan asks for this on dev; it was not run there, because 150 saves queue 600 real jobs. Lambda's and Neon's limits are therefore still unmeasured. **H1 is not closed until that run.**

**H2, ceilings:** `cohort_model_spend` (migration 0120) holds what each job cost, per cohort, month and account. At a ceiling the queue holds model work and looks again within the hour; no save is refused. The numbers in the code, $1 an account and $35 a cohort, are **proposed**: ruling 4 replaces them. Model calls made outside the queue are not charged.

**H3, alerts:** four codes on the existing fault series and alarm: `save_failed`, `queue_late`, `cohort_spend_half`, `cohort_spend_most`. No new AWS resource. None has been fired on purpose; that needs its own approval.

**H4, runbook:** `docs/operations/the-week-runbook.md`. The two names in it are for the founder to fill in.

### 2026-12-24 — F1: tonight's line; and what quotes a save now goes with it

**Built:** one line an evening, 21:00 on the cohort's clock, from the student's own saves of that day; True / Partly / Not true, then knew / new; shown above the week in Back to you; totals only for the organizer. On a recording writer only: **no live model has written one**, so whether the lines are any good is unknown.

**Found and fixed while building it.** `save_reactions` deletes a line when the save it quotes is deleted. `week_readings` and `pod_steps` did not:

| After a student | before | after (migration 0122) |
| --- | --- | --- |
| deletes a save their week reading quotes | the reading still quotes it | the reading goes |
| deletes, or takes out of the cohort, a save the pod's step quotes | **the pod still reads it** | the step goes; the organizer can ask for another |

A save deleted while a writer is running is also caught now: the row is written only if every save it cites is still there.

**Measured:** `tonight-line.db.test.ts`, 8 of 8, isolation checked on the writer's input and on the SQL. Korean and mixed-language saves.

### 2026-12-24 — G2: the share door, up to the part that needs an iPhone

**Built:** a key for the phone that can send one thing in and read nothing; the address it sends to; a Korean and English install page.
**Decision:** the plan said to widen the existing key. Not done: MCP keys already in config files would have gained the power to show classmates a save. A third, narrower key instead.
**Measured:** `share-door.db.test.ts` 10 of 10, with the real key check. The share key was refused on every other route tried. Pressed twice is one save.
**Not done:** the Shortcut (Apple's app only; ten minutes, `docs/operations/share-shortcut.md`), so the phase's gate, a screenshot on a physical iPhone, has not been run.

### 2026-12-24 — F3: the speaker's words for a mark

**Built:** the organizer sends a talk's recording from the console, saying the speaker agreed; each marked line then shows its student what was being said around that second, as spoken and in Korean.

| | before | after |
| --- | --- | --- |
| a mark made with no signal | stamped when it reached the server | stamped when it was pressed |
| the recording's start time | (new) | exact to the second; the window is 15 seconds, so minutes were not enough |
| the store is briefly down | (new) | tried again; nothing had been paid for |

**Measured:** `talk-recordings.db.test.ts` 11 of 11. Fake sound that says its own second, so the test reads which half minute was heard.
**Not known:** no live model has heard a talk, so the quality of the words and of the Korean is unknown. No real hour-long file has been converted in a browser. If the recorder's start time is entered wrong, every quote of that talk is wrong by that much; the way back is taking it down and sending it again.

### 2026-12-25 — the cap counted the wrong money

**Found while answering "do I need to raise the limit?".** The cost table above (B3) prices every call as Gemini Flash Lite. Dev and production call OpenAI (the default) or Claude directly. Neither reports a price, so each request was charged a flat $0.005 and the $35 ceiling meant 7,000 requests, whatever they really cost: about nine saves a student, or the second day.

| | before | after |
| --- | --- | --- |
| what a direct call is charged | $0.005, always | its own tokens at list price (`model-prices.ts`) |
| the week for 150, OpenAI | "about $30" | about $155 |
| the week for 150, Claude | "about $30" | about $185 |

Same token table as B3, same 30 saves a student: OpenAI (Terra $1/$5, Sol $2/$10) is $0.0275 a save, $0.011 a tonight's line, $0.15 a week reading; Claude (Haiku $0.10/$0.50, Opus $4/$20) is $0.031, $0.0011 and $0.30. Most of either is the top-of-mind refresh. **Estimates, within about a factor of two, and likelier low than high:** thinking tokens are billed as output and are not in B3's counts. OpenAI's prices are from trackers that disagree about Sol; the higher one is used.

**So $35 does not carry the week.** The numbers in code are unchanged: they are the founder's (ruling 4). Proposed: $200 a cohort, $3 an account.

### 2026-12-25 — the week, looked at whole

**Design audit, by screenshot, on the real app with a seeded cohort.** Found and fixed in one pass:

| before | after |
| --- | --- |
| Save: two tall boxes and ten controls down the page | the talk's note is the page; words, photo, camera, voice and Save are one composer at the foot |
| a saved line was printed again in a list below | it lights where it stands, and stays lit while typing |
| chosen photos were filenames, and could not be taken out | shown as themselves; one press takes one out |
| "Read my week" changed nothing on screen for up to a minute | the creature puts its glasses on and says it is reading; the line then comes into focus |
| the line about the student was body text | it is the largest thing on its screen |
| Cohort: talks with no day, all closed; the person to meet below a list of everyone | the person to meet first; talks by day, the latest one open |
| presses 22px tall, lit after a tap | 44px, lit only where a pointer hovers |

`pnpm e2e:week` on this build: all six criteria pass (typing in 0.9 s, a screenshot kept in 0.2 s). **Not checked on a real iPhone**: the composer standing on the iOS keyboard is written from the rule the chat page uses, and needs the phone pass.

### 2026-12-25 — the reading was told to look across talks, and never told the talks

**Algorithm audit of the week reading and tonight's line.** No model was called; found by reading what the writer is given.

| found | now |
| --- | --- |
| the writer is asked for what returns "across DIFFERENT talks", and was given only dates | every save carries its talk, or "their own time" |
| "everything they saved this week" was the newest 24: a keen student's last day or two | every talk is read from, newest first in each |
| one line tried; if a check refused it the student waited and got nothing | up to three lines in the same call; one bad line no longer costs the good one |
| the Korean check refuses 니다 endings, and the prompt never said so | the prompt says so |
| a line could rest on one save, or restate one | two saves or more, never one said again |
| "Not true" and "I knew that" were stored and never used | the last three readings go in with their answers |
| a photo under a line was shown as an empty row | shown by what was read off it |

Code picks the line that reaches the most separate places; the talks show under it, so the student can see the thread run through them. Tonight's line gets the talks too, from the student's own note and the clock only: its privacy test forbids reading the cohort's table, and still does.

**Checked** on unit fixtures and a real database. **Not checked:** the lines themselves. Whether they feel seen needs the live run in January or a budget now; the fixtures prove the choosing, not the writing. The pretend cohort is a guide, not proof. Cost: the same one call, about 300 more output tokens.

### 2026-12-25 — the week's reading missed what was read after it

**Found** by reading the code. No model was called.

| found | now |
| --- | --- |
| a slide photographed just before asking, and read a moment later, never counted: only when a save was made was looked at | a photo, voice note or link counts from when it was read |
| a save made while the writer worked was older than the finished reading, so it never counted either | the reading is dated from when its saves were read |
| "read again" was offered after any new save, even one left out of memory or with nothing to read; pressing it did nothing | the offer and the press ask one question (`lastGained`) |

Two new tests in `week-reading.db.test.ts`; both fail without the change. **Not checked** with real photos, whose reading takes as long as the model does.

### 2026-12-25 — the way in, and the organizer's page

The link a student opens from KakaoTalk was drawn as a legal page, its one press a small underlined word; the sign-up it leads to was the sign-in door. Join and Share setup now stand on the door's ground with the creature (`Door.tsx`), and a yes stands beside "Not now". The consent notice is word for word what it was. The organizer's page said `podYes` and `eveningsNotTrue`; it says them in words, in both languages.

**For the founder, a legal text, not changed here:** the Korean notice tells students to choose "함께 보기", but the switch says "기수에 함께 두기". The notice should name the switch by its own words before anyone consents to it; changing it means a new `COHORT_NOTICE_VERSION`.

### 2026-12-25 — a photo of the slide counts when finding people

**Found:** who else, meetings and pods compared typed words only. A photo of a slide, a voice note or a link saved with nothing typed shared nothing with anyone, though WAKA had read it, and in classmates' lists it was a blank row beside a name.

**Changed:** what was read off a placed photo, said in a placed voice note, or the title of a placed link counts beside typed words (`placed-words.ts`; at most 40 words from one). It is compared and never returned. The blank row says "A photo", "A link" or "A recording". `who-else.db.test.ts` now also holds every read of attachments to a placement row, and shows that a private photo names no one.

Pretend cohort, free, on the fake model. "Half photos" turns about half the placed notes into photos (`--photos=50`). Before is one run each, after is three.

| | Before | After | Half photos, before | Half photos, after |
|---|---|---|---|---|
| Suggestion precision | 19.7% | 23.6% | 14.5% | 22.1 to 22.8% |
| Coverage | 84.6% | 86.5% | 71.2% | 86.5% |
| Meeting precision | 28.7% | 44.7 to 45.1% | 24.7% | 41.7 to 43.3% |
| Pod purity | 44.4% | 55.6 to 57.4% | 33% | 48.5 to 53.7% |

The pretend cohort is a guide, not proof: its photos are read perfectly and its links have clean titles. A real slide shot from the back row will be read worse.

**For the founder:** classmates see that a save is a photo, not the photo. Showing it would widen what others see, so it was not done.

### 2026-12-25 — the way in, made calm

Founder, of the join, sign-up, consent and joined screens: "tbh all screens here are too messy and ugly". They were: coloured fog, gradient pebbles with rims, seven sizes of type, and the consent notice printed twice, once before it could be answered.

Now one ground (the newer sign-in screen's), one solid button in one place at the foot, email and password as one card of two rows, and one thing on each screen: the invitation, the account, the notice, the welcome. The notice is word for word what it was, whole and open on the only screen where a yes can be given; "무엇을 보관하나요: …" shows its first words as that part's name.

The sign-in screen the invitation's "이미 계정이 있어요" opens wears it too: the same flat fills, the same card of two rows, the same solid button. Onboarding's first act keeps its soft pebble (the founder's own ruling there: nothing in the bottom row fills).

Share setup too, looked at for the first time (with a stand-in link; it stays closed until the Shortcut's link is in): it had shown every step, two solid buttons and up to two links at once. Now one step at a time: make the key; copy it and add the Shortcut; and, coming back, that it is on and the way to end it.

### 2026-12-25 — the cohort's tab, one thing to read

Looked at after the founder asked whether the existing design had been audited. The tab opened on the latest talk even when nobody had kept anything from it, so a student arriving early in a talk read "nothing here yet" while the talk before it was full. And every visit ended in an open city field and everyone's names, which at 150 is a wall.

Now it opens on the latest talk anyone kept something from (three back at most; if none has anything, the latest, saying so). The group's form and the people wait behind one quiet line each. Asking for a group takes one more press than before, and opening the form is not a yes. Leaving is not folded, because the notice promises it at any time.

Seen on the pretend cohort, which is a guide, not proof. Not seen on a real iPhone.

### 2026-12-25 — three names, and true of the save they stand under

**Found:** "Also kept by" could name eight people, and in the pretend cohort three in four of them wanted something else. A classmate could also be named for a week like mine under a save they had nothing of.

**Changed** (`who-else.ts`): at most three names, from the three classmates closest to me across the week, and only under a save they kept something of: the same rare talk or link, rare words that add up to one only two people hold, or one save close in meaning to this one. The very same rare link names its keeper even from outside those three. The privacy tests are as they were, and pass.

Pretend cohort, free, on the fake model, one run each. The last two rows are new measures in `tools/eval/cohort.ts`.

| | Before | After | After, half photos |
|---|---|---|---|
| Suggestion precision | 23.6% | 52.6% | 53.5% |
| Coverage | 86.5% | 84.6% | 86.5% |
| Different people named to one student, on average | 8 | 3 | 3.1 |
| Names whose own saves hold a line of the save they stand under | 70% | 80.2% | 86.1% |
| Saves that name anyone | 99.8% | 87.6% | 77.1% |

One student fewer is shown someone from their own group, and about one save in eight now names nobody: silence instead of a wrong name. Meetings and pods are not touched.

**Tried, not kept:** three names from the whole cohort, best match for each save first. More of the names were true of the save (up to 83%) but only 24 to 29% of the people were right, because each save brought a different three.

The pretend cohort is a guide, not proof. **Not checked:** how close two real saves must be (`SAVE_CLOSE`, 0.5) was set on the fake embeddings, which read words and do not cross languages. It needs a look on real saves from January 10.

### 2026-12-25 — a Korean writer and an English writer can find each other

**Found:** who else, meetings and pods score two people by the rare words they share, and add closeness in meaning on top. Someone who writes in Korean and someone who writes in English cannot share a word, so the words always won for two people writing in one language. The pretend cohort could not show it: its stand-in embeddings do not cross languages either.

**Measured:** `--bilingual` in `tools/eval/cohort.ts` gives the pretend cohort embeddings that do, by putting a line and its translation in one place. More generous than a real embedding: read it as the upper end. The photo runs had also lost every photo's vector (emptying a save's words drops it, as it should); they are made again now, as the app does, so the photo numbers above this entry are not comparable.

**Changed** (`meaningWeight` in `who-else.ts`, used by all three): closeness in meaning counts more the less two people write in the same language, from 2 up to 8. Two people writing in one language are scored as before.

Free, on the fake model, two runs each.

| | Embeddings cross languages, before | after | They do not, before | after |
|---|---|---|---|---|
| Pod purity | 54.1, 58.5% | 70, 70% | 57.4, 55.6% | 57.8, 57.8% |
| Meeting precision | 44.2, 44.1% | 52.4, 52.4% | 44.7, 45.1% | 45.2, 45.2% |
| Suggestion precision | 55.8, 55.1% | 57.1, 57.1% | 53.2, 52.6% | 52.6, 52.6% |
| Pod purity, half photos | 54.1, 52.2% | 63.3, 57.4% | 54.1, 50% | 54.1, 53.3% |
| Meeting precision, half photos | 44.1, 44.2% | 48, 49% | 43.7, 42.7% | 42.7, 39.4% |

So it gains if the real embedding crosses languages and costs little if it does not; the worst seen is meetings with half photos, about two points on average.

**Tried, not kept:**
- counting meaning more for everyone: pods 54 to 68% in one world, 56 to 44% in the other. A bet on something not measured;
- a larger weight across languages (14, 24): more meetings right, but more to lose if the embedding does not cross;
- letting people change seats between pods after the first seating: the same, within what one run differs from the next;
- dividing what two people share by how much each saved: worse for pods and for meetings.

The pretend cohort is a guide, not proof. **Not checked:** how well the real embedding crosses Korean and English on real saves. January 10 is the first look.

### 2026-12-25 — the talk's page read the whole cohort once for every mark

**Found:** after a talk, the cohort page asked "also kept by" one mark at a time, up to forty, and each one read every classmate's saves and vectors again. Measured on this machine with 150 students, thirteen saves each and forty marks: **9.1 seconds** for one student on an idle database. In the hall they open it together.

**Changed** (`readWhoElseEach`): the cohort is read once and every mark is answered from it: **0.3 seconds**. Two smaller gaps in the same place: the page could name someone from another cohort the student is in, and a save made seconds ago had no vector yet, so for that moment the names under it were chosen without the week's meaning.

Same names as one by one, held by a test, with two reads however many marks. The privacy tests are as they were, and pass. **Not checked:** the time on the deployed database, or with 150 at once.

### 2026-12-26 — what a save became, at once; and is there a wow on day one?

Two founder messages: nothing follows a save, and the top of mind must be a reason to come back *"from day one… throughout the entire week"*.

**Audited: what a student is told about themselves, by day.**

| When | What there was | What was wrong |
|---|---|---|
| First save | A line, a question and the close saves, made on the server | The week page showed only "Saved". The line waited under Back to you |
| Third save, day one | A first reading was possible (`WEEK_READING_MIN_SAVES`) | Nothing said so. The button stood under Back to you whether or not it would work |
| Nine every evening | Tonight's line | Nobody was told it had come |
| Midweek | The line could notice the newest eight saves, or ones three weeks old | Day one's saves could never be noticed on day five |
| All week | Top of mind itself | Needs patterns with three saves each. 29 pretend students of 150 had none after the week, so it is not what a student should wait for. The week's reading is |

**Changed:**
- after a save the week page shows two things: the line, and one thing under it. That is the reading when there is one to be had, else who else, else the closest earlier save, which opens where it stands. The note's own row steps aside until they write on. The question about the save waits in Back to you, which asks one thing at a time. A first version put all of it on the screen at once; the founder: *"is this clean and simple and abstracted design? really?"* It was not. The main app's bubble shows the nearest earlier save too, line or no line;
- a first reading is offered from the third save, then about once a day when three saves are new;
- an evening line not yet looked at puts a small light on Back to you;
- up to three of the eight saves the line may notice are now the nearest from earlier in the weeks before. No extra model call.

**Not shown yet:** that any of this feels like a wow. The week's reading and the evening line have never been written by the live model, and no student has answered one. How close is "close" is a first guess, not set on real saves. The offer will bring more readings than an unmentioned button did, so the cost of a week goes up by up to one reading a student a day; the per-account limit still holds.

### 2026-12-26 — the mission's wording

The founder revised the mission's wording in `AGENTS.md` and `GOAL.md` to "Make ambition portable. Where you spend time shapes what you dare to want. You shouldn't have to stay there to keep it.", because place does matter; the claim is that it need not be permanent. The test and the measure are unchanged.

### 2026-12-26 — "We met today"

The week-4 measure ("pods that met at least once") had a table and a count but nothing wrote to it. A pod's part of the cohort place now has one press, "We met today" / "오늘 만났어요": the pod's, by any member, one meeting however many press, taken back by pressing again within twelve hours. Only that they met is kept. It leaves with the member who pressed it (leaving the pod, or erasure). Behind the cohort flag. **Not shown:** that students will press it; the pretend cohort is a guide, not proof.

### 2026-12-26 — what has to be true: the audit

The founder named four assumptions the long-term idea rests on (section "What has to be true"). Audited against `dev` at `bc8b5305` and the open "We met" pull request. No gate changed.

| Assumption | Measure | Exists today | Smallest change |
| --- | --- | --- | --- |
| 1 | saves behind each reading | yes for the week (`week_readings.saves_read`); partly for tonight (`trace.read`, no column) | none; count tonight's from the trace |
| 1 | True / Partly, and "I hadn't seen this" | yes (`verdict`, `novelty` on both tables) | a query by saves read; today's totals take only students with eight saves or more |
| 1 | by language | no (the writer reads the profile's language and does not keep it) | a `locale` column on both tables |
| 1 | the same on the pretend cohort | partly (`tools/eval/cohort.ts` has accuracy by language, not by saves read) | add the breakdown |
| 1 | never: a save nobody made | partly. No passive job exists. A capture key (`read_capture`) can save for its person with no press per item, and no test holds the rule | a source test that lists every place a save is created |
| 2 | when a save went in, when it came out | partly (`group_inspirations.created_at`; taking out deletes the row) | an append-only table of put-in and take-out |
| 2 | who can see this, at a glance | no (only the toggle when saving, and "Yours, in the cohort" inside a talk) | one line on every save |
| 2 | who viewed my cohort saves, by name | no | a view record written where classmates' saves are served |
| 2 | consent accepted / declined / withdrawn; erased | partly (accepted and withdrawn kept; declined is only a link; erasure leaves no count) | nameless counts per cohort |
| 2 | sharing before and after first seeing who-else | no | keep the first showing per student |
| 2 | never: visible by default | **partly: the toggle starts off, but the week page remembers the last choice, so after one yes the next save starts as visible** | start every save off |
| 2 | never: anything from private saves | yes (who-else, closeness, meetings, pods and steps all start from cohort-placed saves; held by `who-else.db.test.ts`, `pods.db.test.ts`, `cohort-place.db.test.ts`) | none |
| 3 | city per student | partly (asked only with the pod yes, free text) | compare cities in a normal form |
| 3 | "we met", in person or online | partly (the press is in the open pull request; no in person / online) | one column |
| 3 | pods by how they formed | no (the pod's trace keeps the rule, not whether its members had said "keep talking" to each other) | store the origin at approval, without names |
| 3 | pods that made something | yes, fragile (`pod_steps.answer = done`; the row goes when a member leaves or a cited save changes) | a lasting record |
| 3 | read at weeks 1, 4, 12 | partly (`--mission` reads "now") | the three dates from the cohort's end |
| 3 | never: a one-sided answer shown | yes (`meetings.db.test.ts`, payloads and SQL) | none |
| 4 | outcomes report, counts only, small groups held back | partly (reading and meeting totals are counts; no floor for small groups) | the report, with a floor |
| 4 | ledger of reads by others | partly (`consultations` covers personal surfaces; no cohort route writes it) | cohort reads written to it |
| 4 | never: a named student's words, readings or pods to an organizer | **no: the console's roster names who said yes to a pod and who is in one, and pod proposals carry names, cities and the cohort-placed words behind each pod** | see below |

**Tested least well: assumption 2.** The build cannot say when a save left the cohort, whether anyone looked, or whether seeing who-else changed what a student shares; and its one "never" about defaults is not kept. Assumption 4 has the most serious single finding.

**A decision the code cannot make alone (assumption 4).** The organizer forms pods in the console and today sees names, cities and the cohort-placed lines each proposal rests on. The notice a student agrees to says the organizer sees "who has joined and agreed, and never what you did not put in the cohort": names beside placed words are inside that sentence, but a student did not choose to show the organizer their pod yes or their city. Under the new rule either the notice says so plainly (a new notice version, the founder's wording) or the console forms pods without names. Held for the founder; the test for the rule is written against the outcomes report and every other organizer path now, and lists these two routes as the known exceptions until the ruling.

**For a person's own agent, later (not built).** What would block it today: sharing is a join row with no record of the act or the consent version it was made under; taking out or leaving destroys the record; every cohort route refuses agent and keeper keys, and no key is scoped to "what I shared"; the personal export has placements and consents but not week readings or tonight's lines. The append-only placement record in assumption 2 is made with the act and the notice version on each row so this stays open.

### 2026-12-26 — every save starts private (assumption 2, its "never")

**Found by the audit:** "In the cohort" started off, but the week page remembered the last choice (recorded for the founder on E1 as a choice). After one yes, the next save started as visible, which is a default.

**Changed:** the choice belongs to one save. After a save, and whenever the page opens, the toggle is off. A test holds it (`week-page.test.tsx`). The server never placed a save by itself and still does not; the share door placed only when its link said so (since 2026-12-29 it never places).

**Check on a phone (dev, with the cohort switch on):** save one thing with "In the cohort" on; the toggle is off again for the next one.

### 2026-12-26 — assumption 1: what a reading was written from, and in which language

**Now recorded:** the language of every week reading and every tonight's line (`locale`, migration 0125; older rows read as `unknown`). The saves read were already kept (`week_readings.saves_read`; tonight's from its trace).

**Now counted** (`readReadingAccuracy`, `lib/cohort-assumptions.ts`): per cohort, readings written, answered, True or Partly, Not true and "I hadn't seen this", by saves read (3 to 4, 5 to 7, 8 to 14, 15 or more) and by language. Every reading counts, not only a student's latest; an evening that stayed silent is not a reading. Counts only; its test prints the result and looks for a name, an id and a word. `--assumptions` prints it (T5).

**The never:** `human-made-saves.test.ts` lists the four places the API creates a save, each with the act behind it, and fails when a fifth appears; no queued job creates one. **Not enforced by a test:** a capture key the person made can post a save for them with no press per item. That is the share shortcut's road too, where the press is in iOS. Whether a key may save at all is the founder's.

**The pretend cohort** (`pnpm eval:cohort`, fake model): the week's reading names the planted want for 15 of 52. All 52 readings were written from 8 to 14 saves, so the pretend cohort says nothing about 3 or 5 saves: its people all keep about the same number. It is a guide, not proof, and for this question not even a guide until personas who keep three and five saves are added.

**Check on a phone:** nothing changes on screen.

### 2026-12-26 — assumption 4, first piece: every organizer route is listed

**The "never":** no endpoint gives an organizer a named student's words, readings or pods unless that student made that item visible to them. `organizer-reads.test.ts` now lists all eleven routes the API serves to an organizer and what each returns (counts, a write, or named students), and fails when a twelfth appears or when another route file starts checking for an organizer.

**Not enforced:** two of them do name students today, the roster (names, who said yes to a pod, who is in one) and the pod proposals (names, city, the words of saves placed in the cohort). They are listed as known exceptions, held for the founder's ruling: new notice wording that says so, or forming pods without names.

**Still to build for assumption 4:** the outcomes report with a small-group floor, and the ledger of every read of a person's data by someone else.



### 2026-12-26 — assumption 3, first piece: "we met", in person or online

**Now recorded:** `pod_meetings.how` (`in_person`, `online`, or not said; migration 0126). The pod's part of the cohort place has two presses, "We met in person today" and "We met online today"; the one pressed stands, and pressing it takes it back. Nothing else about the meeting is kept: a test sends a place in its stead and is refused.

**Still to build for assumption 3:** the pod's origin stored at approval, cities compared, a lasting "made something", and the reads at weeks 1, 4 and 12.

**Check on a phone (dev, cohort switch on, in a pod):** two presses under the pod's names; press one, it stands alone; press it again, both return.

### 2026-12-26 — assumption 2: what a student did with their own sharing

**Now recorded** (migration 0129, three tables, all behind the cohort switch):
- each time a save goes into a cohort and each time it comes out (`group_placement_events`): the time, why it came out (taken out by choice, left the cohort, deleted the save), the notice version the student had said yes to, and who did it. Who did it is always the student: the table refuses a line that says otherwise, and refuses any change to a line. Saves already in a cohort got their put-in line, dated when they were placed;
- the first time a student is answered with a classmate's name (`who_else_first_shown`): the time, for the one who asked. Who was named is not written. Kept when the server answers with a name, on the save's who-else and on a talk's after;
- two counts per cohort with no person and no time in them (`group_tallies`): "Not now" pressed on the notice, and members who erased their account. A guest swept after its week is not counted.

Nobody is served any of it. The student's own data export carries their lines. Erasing an account removes them.

**The "never" rules, and the test that holds each:**
- never a save visible by default: `cohort-sharing-scope.test.ts` lists the three acts that place a save (the toggle, the share link that says "cohort", a mark made with the toggle on) and fails when a fourth caller or another insert appears; `cohort-sharing-record.db.test.ts` saves and joins and finds no placement and no line; the page's toggle starting off is held by `week-page.test.tsx` (earlier entry);
- never anything inferred or shown from a private save: `cohort-sharing-record.db.test.ts` records every statement the record runs and fails if one reads `inspirations`, or looks a save up other than through a placement its owner made; a private save pushed at every writer leaves no row; after a classmate takes a save out, nothing served to another student or to the organizer (nineteen payloads) carries the save, the act or its time; `cohort-sharing-scope.test.ts` fails if a route file, or any file but the four listed, names the three tables. The older tests (`who-else.db.test.ts`, `pods.db.test.ts`, `cohort-place.db.test.ts`) still hold who-else, pods and the cohort place;
- every way out is written down: the same source test lists each file that removes a placement and fails unless it writes the line; the delete door for a save writes it before the row goes.

**Not enforced by a test:**
- "shown" is the server answering with a name, not the phone drawing it. A student who never opened the answer still counts as shown;
- "Not now" counts presses, not people: nothing is kept that could tell one person pressing twice from two people;
- a cohort removed whole takes its lines with it, so no take-out line is written for that.

**Held for the founder (consent wording, not changed):** the notice says what is kept is "what you save… and when you saved it". It does not say that putting a save in and taking it out are kept with their times, nor the first time who-else was shown. `COHORT_NOTICE_VERSION` and both languages are untouched; whether the notice should say so is the founder's.

**Not built, because the section does not ask for it:** the audit's "who can see this, at a glance" line on every save and "who viewed my cohort saves, by name". The section's "read from" names only the put-in and take-out record, the first showing, the consents and the nameless counts.

**Check on a phone (dev, cohort switch on):** nothing new on screen. "Not now" on the notice still goes home at once. Putting a save in the cohort and taking it out behave as before.

### 2026-12-26 — all four assumptions read in one place (`--assumptions`)

`cohort-baseline.ts --assumptions <groupId>` prints the four for one cohort, read-only, counts only, as far as each is recorded:
1. readings written, answered, True or Partly, Not true and "I hadn't seen this", by saves read and language;
2. students by how much of what they saved they put in (nothing saved, none, under half, half or more); saves made, put in, still in, and out by choice, by leaving or by deleting; students who took one out; saves made and put in before and after the first showing of who else; the notice said yes to, withdrawn, "Not now" pressed, accounts erased;
3. pods, members in a pod, pods that met on two or more days, pods that made something, meeting days in person and online;
4. nothing yet: it says the ledger is not recorded.

**The floor** is five, the one `--moments` uses. A cohort of fewer than five students prints nothing. A count of people from one to four prints as "fewer than 5", and when one part of a split is that small every part of the split is held back, so it cannot be worked out by taking away. A row of readings that fewer than five students stand in is not printed. A pod figure about fewer than five people is held back. Fixture tests in `cohort-assumptions.db.test.ts` print the page and look for an id, a name and a word.

**To read with care:** who else is only ever shown to a student who has already put a save in, so "before the first showing" is never nothing. Before and after is a guide, not proof. Sums of saves (not people) are printed whole once the cohort has five students.

**Not recorded yet, so not printed:** same city or different, how each pod formed, a lasting "made something", the reads at weeks 1, 4 and 12 (assumption 3); the ledger of reads by others (assumption 4).


### 2026-12-26 — pick your own of three: a paper test for January 10

**Why.** "True" on a line proves little: a kind, general line earns it too. The test a general line cannot pass is being picked out of three. Nothing could run that test until now.

**Built, as a test tool only (no screen, no migration, no model call, nothing written to the database):** `packages/api/scripts/pick-of-three.ts`, two commands. How to run the day, what to say and what not to say: `docs/operations/pick-of-three.md`.
- `sheets`: for the profiles given (or a cohort's members), one printable page pair per person in their reading language. Page one: three lines in random order, their own and two foils, and "which one is yours?". Page two, handed over after the pick: their real line and three answers (true and I knew it, true and I hadn't seen it, not true). A sheet carries a random code, never a name, address or id. The key (code to person, and which place was real) is written only where the tester says.
- `readout`: from the filled-in results, counts against the bars with the exact chance of doing as well by guessing. Five people: at least 4 of 5 (guessing reaches that 4.5% of the time; 3 of 5, 21%). Cohort: 50% pick their own, 25% "true and hadn't seen it", at most 10% "not true"; the floor of five applies, the one `--moments` uses.

**The line on the sheet** is read with the same read the student's phone makes, so a line the app is holding back is not printed.

**The "never", and the test that holds each:**
- never another participant's words on a sheet unless asked for: `pick-of-three.test.ts` builds fifty sets of sheets and finds only the person's own line and pretend lines on each;
- never a write, never a person who was not named: `pick-of-three.db.test.ts` writes down every statement the read sends on a read-only connection; each is a read, none carries an id belonging to anyone else, and a write on that connection is refused;
- the key is written once, outside the sheets folder, and not over an existing file (source test).

**Foils** are about no real person: 16 lines in each language written for the pretend cohort (`pick-of-three-foils.ts`) and the eval fixtures' readings, matched to the person's line by language, number of sentences and length. Fewer than two usable foils for anyone stops the run.

**To read with care:**
- the pretend lines were written by hand in the lead's shape, not by the lead writer. A real line that sounds different can be picked by its sound;
- pretend foils are about other topics, so a pass says "this line is about my things", not yet "only I would recognise it". A fail is the strong result.

**Held for the founder (not decided, not built past a switch):**
1. whether one student's line may be shown to another as a foil. `--foils-from-participants` exists, is off unless typed, and prints a consent warning;
2. whether a three-card pick is a moment in the app;
3. a paid run of the real writer over the pretend cohort to make better foils (`--foil-file` takes them).

**Checked** on fixtures and a real local database, and by printing five sheets to paper size. **Not checked:** real students' lines; whether today's leads are long enough to find neighbours (a Korean line under about 14 letters has none and stops the run).

**Check on a phone:** nothing changes on screen.

### 2026-12-26 — assumption 4: the ledger of reads by others, and the outcomes report

**Now recorded** (migration 0131, one table, behind the cohort switch):
- every time a cohort door answers somebody with another person in the answer (`group_read_ledger`): whose data it was, who read it, in which seat (the organizer's or a member's), through which door, on which day. A read by a classmate is a line as much as a read by the organizer: the section says "anyone other than that person". One line per person, reader, door and day: the first read of a day is the line, a second the same day adds nothing. A line holds ids, a door's name and a time, never a word;
- the line is written at the door, from what was actually served. One piece of code stands in front of every cohort route, looks at the answer, and writes a line for each person in it other than the asker before the answer leaves. If the line cannot be written the answer is not served; a route that names a person without being a listed door is refused.

The table refuses any change to a line except the reader's id going blank when the reader erases their account. Erasing the person who was read removes their lines. Their own data export carries them, summed by day: the cohort, the door, the seat of whoever read, and how many readers. Nobody else is served any of it.

**The outcomes report** (`GET /api/groups/:groupId/outcomes` for the organizer, and `cohort-baseline.ts --outcomes <groupId>`): how many of the cohort's students saved, put a save in the cohort, were given a reading, answered one, said True or Partly, were introduced to a classmate, both said "keep talking", are in a pod, are in a pod that met on two or more days, are in a pod that made something. Counts of students only.

**The floor** is five, the one `--moments` and `--assumptions` use. A figure about one to four students is held back. So is a figure that leaves one to four out, of the whole cohort or of the figure it is part of: "28 of 30 saved" is a figure about two people, and "six answered" beside "six were given one" of ten says four were given none. A cohort of fewer than five students shows nothing.

`--assumptions` now prints assumption 4 from these: the report, then the ledger by door and seat (people read, lines), a door fewer than five people were read through held back.

**The "never" rule, and the test that holds each part:**
- no endpoint, export or report gives an organizer a named student's words, readings or pods: `organizer-reads.test.ts` lists the twelve organizer routes (the report is the twelfth, as counts) and fails on a thirteenth; `read-ledger.db.test.ts` holds the report's payload to no person, no id but the cohort's, no word, and the floor, and holds that a student and a signed-out caller are refused it;
- every read of a person by someone else is written down: `read-ledger.db.test.ts` calls every cohort door as the organizer and as a student and, for each answer, finds a line for every person in it; it fails if a door on the list is not called, if a name is served without the id the door finds people by, if a second read the same day adds a line, or if an answer is served when the line could not be written; `read-ledger-scope.test.ts` lists every cohort route as naming another person or not and fails on a new one, and fails if the door is not mounted in front of all of them;
- the ledger is the person's: `read-ledger-scope.test.ts` fails if a route file, or any file but the four listed, names the table, or if any code rewrites or deletes a line; `read-ledger.db.test.ts` holds the trigger, the export (own lines only, no classmate's id), and both erasures.

**Not enforced by a test:**
- the two held doors still name students to the organizer (the roster: names, who said yes to a pod, who is in one; pod proposals: names, city, the placed words behind each pod). Every read through them is now a line the student can ask for. Whether they may name students at all is still the founder's ruling;
- a route file other than the cohort one that served one person's data to another would not pass the door. `organizer-reads.test.ts` fails when another route file checks for an organizer; nothing fails for a new cross-person route elsewhere;
- the door finds a person by `profileId`. A payload that named somebody with no id beside the name would pass unrecorded; the test checks every door that exists today, not one written later without being called there;
- the ledger says who read whom on which day, not how many times;
- the organizer's older totals (`reading-totals`, `meeting-totals`) are counts with no floor. The console draws them; the floor is on the report and on `--assumptions`;
- reads outside the API (someone with the database) are not in it.

**Depends on the founder's ruling on names:** nothing in the build. If the console may keep names, the roster and proposals stay doors and keep writing lines. If pods are formed without names, those payloads lose their `profileId`s, write no lines, and the two routes move from `named` to `counts` in `organizer-reads.test.ts`.

**Held for the founder:**
- the notice (wording and version untouched) does not say that reads are written down, nor that a student can ask for the record of who read them;
- a student's export says a member read them, not which classmate: naming the classmate would tell one student what another looked at. Whether a student may see that is a decision about classmates' privacy;
- the report has no screen. The organizer's console does not draw it, because that needs new words in both languages.

**Check on a phone (dev, cohort switch on):** nothing new on screen. The cohort place, who-else, a talk's page, the pod and the console open as before. If any of them shows trouble where it did not, the ledger refused a read: tell me which screen.

### 2026-12-26 — assumption 3: how a pod formed, its cities, a lasting "made something", and the three reads

**Now recorded** (migration 0132, one table, `pod_lasting`, behind the cohort switch, with no person in it):
- when the organizer approves a pod: how it formed, `mutual` when at least two of its members had both said "keep talking" to each other, `shared_saves` otherwise; and its cities, `same` when every member gave a city and it is one city, `different` when two members gave different ones, `not_said` otherwise. The cities are compared in a normal form (서울 / Seoul / 서울시 / "Seoul, Korea" are one city) and are not kept in the row;
- the first time a pod says it has done its step. The step itself still goes when a member leaves; this stays. If the pod presses "Not for me" afterwards it is taken back, as on the step. Pods that had already said done got their row in the migration.

A pod approved before today reads as "older than the record": how it formed was not kept and cannot be worked out now.

**Now counted** (`--assumptions`, section 3): pods, pods that met on two or more days and pods that made something, now and at weeks 1, 4 and 12 after the cohort's last talk ended; each split by same city, different cities, city not said, and by from both saying "keep talking" or from shared saves alone. A week that has not come prints "not yet". `--to` reads as of another day. The floor of five people applies to every figure, and a split is held back whole when one part of it is fewer than five people. The program's report counts "made something" from the lasting record too.

**The reads at weeks 1, 4 and 12 are worked out, not stored.** Each is counted from the times on rows that still stand: pods approved by that week, meeting days between the cohort's end and that week, "made something" said by then. Nothing new is written on those three days, because nothing in the build runs by the calendar for a cohort and adding that is its own piece of work.

**The "never" rule, and the test that holds it:** one person's "not now" or one-sided yes is never shown to another person.
- `pod-lasting.db.test.ts`: one "keep talking" against a "not now", one against silence, and a both-sided pair whose other half is outside the pod, each leave the pod `shared_saves`; afterwards nothing served to either of them, to a pod-mate, to a bystander or to the organizer (twenty-five payloads) carries the other person's answer or any word of the record; the row holds no person, no city and no word, and still holds none after a member erases;
- `pod-lasting.test.ts`: the writer is handed both-sided pairs only and names no table an answer, a yes or a save lives in; only the four listed files name the table and no route file does;
- `meetings.db.test.ts` (earlier) still holds the meetings themselves, on payloads and SQL.

**Not enforced by a test:**
- "met at least twice" is not lasting. A "we met" leaves with the member who pressed it (the ruling in "We met today"), so a read made after that member left or erased counts fewer meetings than a read made on the day would have. `cohort-assumptions.db.test.ts` shows it happening. Keeping a nameless copy of a meeting day would close it and would change that ruling: the founder's;
- the people counted for the floor are a pod's members now, not at week 1 or 4;
- a count of `mutual` pods says that somewhere in those pods two people both said yes. It is printed only for five people or more, and both of them already know. Nothing prints a one-sided answer in any form;
- cities are compared by spelling with a short list of cities written in both languages. Two spellings outside the list ("Pangyo" and "판교") read as different cities.

**Skipped, because it needs a decision or new words:**
- "a city per student": the city is still asked only with the pod yes, as free text. A student in no pod has none. Asking everyone needs a new question on screen in both languages;
- the organizer's console does not show any of this. It would need new words.

**Also found, not changed:** in `--assumptions`, sections 2 and 3 hold back a count of one to four people but not a count that leaves one to four out ("members in a pod: 8" of 10 students). The new report holds back both. Making the older sections do the same changes figures already printed for assumption 2, so it is left for a ruling.

**Check on a phone (dev, cohort switch on):** nothing new on screen. In a pod with a step, press Done, then Not for me, then Done: it behaves as before. In the console, approving a pod behaves as before.

### 2026-12-28 — one talk is the page

The talk on now (or the last with something in it) stands open; every other
talk is a row under it. The organizer's page could not be scrolled, and does.
Three structures were drawn and two deleted; what each was and what this
replaces is in `docs/six-laws.md`, Law 5. No request, flag, consent word or
notice changed.

### 2026-12-28 — F3: a transcript instead of the sound

**Built:** the console's one file field under a talk takes the sound or a transcript with times. From a transcript every mark gets the words said around its second by arithmetic, before the request ends: no sound stored, nothing heard, no job, no ceiling to wait behind. Same organizer's seat, same speaker's yes, same flag (still off), same take down.

| | the sound | a transcript |
| --- | --- | --- |
| what is stored | the sound, 7 days | seconds and words, and whether the speaker said them, 7 days; no name, no file, no file name |
| the words | a paid hearing for each passage | arithmetic |
| Korean, when it is another language | in the same hearing | one short text call a passage, by the queue; the words stand without it |
| a mark that arrives late | heard then | quoted as it arrives |

**Why the whole transcript is held for a week.** A phone may hold a mark seven days before it reaches us, and nobody knows which minute it will want. After that the lines go and the quotes on marks stay.

**Formats.** Documented by Tiro: the Markdown and JSON of its command line tool, and the JSON of its notes API. The docs' hosts were not reachable from the build, so this rests on search extracts of those pages (2026-12-28), not on the pages or on a real file; the addresses are at the top of `packages/web/src/lib/talk-transcript.ts`. Assumed: SRT, WebVTT, and text whose lines start with a time. Not readable: the PDF and Word its app exports, and the voice-file API's text, which has no times. A file with no times is refused.

**Decisions:** the file is read in the organizer's browser, so names in it never leave the page. Anything short before a colon at the start of a line is taken for a name: losing "One thing:" is better than sending the name of a student who asked a question. A paragraph too long to quote whole is cut by even speech around the mark, with ten seconds' room each side: near, not exact.

**Not known:** no real Tiro file has been tried; no live model has put a passage into Korean. A free Tiro note past its limit is masked, and its Markdown does not say so: that text would be quoted as it is. The notes API gives a hundred paragraphs at a time; a file holding only the first page places only the marks in it. A name said aloud stays in the words.

**Check on a phone (dev, cohort switch on):** in the console open a talk, choose a `.txt` with `00:10 안녕하세요` in it, tick the yes, send. As a student with a mark ten seconds in, open the talk: the words are beside the mark. Take it down: they are gone.

### 2026-12-29 — Phase 9: who is near, the matching half

**The question.** The organizers agreed to build the matching now and to decide later how a match is shown. One wanted team, bus and tour as a filter first, since people otherwise meet only late at night. The other wanted them as extra weight and never a limit, since in the evening anybody can talk to anybody.

**The rule that joins them.** What two people share decides who is a candidate. Being about to be in the same small place decides which good candidate comes first. Every pair carries its nearest real chance to talk. Nobody is matched for the bus alone.

**Built, server only, behind `WAKA_COHORTS` (off).** Migration 0152, additive.
- The organizer's list of teams, buses and tours, and whose a moment is when it is not everybody's. A bus ride is one moment for each bus.
- A student picks their own from that list: one team, one bus, any number of tours. No list of names is uploaded. The organizer reads totals under the floor.
- `lib/meeting-round.ts`, a pure function. A round uses it once the organizer has a list; with none it is the rule it was, held beside a copy of that rule.
- The chance is kept beside the meeting as a reference: a moment, or an evening's time. It is served to nobody and is not in the export, because it says where the other person will be.

**Measured** (`pnpm eval:meeting-round`, free, offline, invented students; the pull is the product's own function). 150 students, teams of eight, four buses, five tours, five days, a round at half past twelve each day, twelve invented weeks. One in ten saves once; the most save forty times.

| | Today's rule | Only who shares a place | Near (built) |
|---|---|---|---|
| With a suggestion, an average round, of those with a save by then | 98.1% | 97.3% | **99.6%** |
| At least one in the week, of all 150 | 97.6% | 97.5% | 97.7% |
| Average pull | 3.46 | 3.20 | 3.32 |
| Pairs who do share an interest | 52.7% | 49.0% | 51.1% |
| In one small place later that day | 39.0% | 52.1% | **53.3%** |
| Any chance to talk later that day | 100% | 100% | 100% |
| Two of one team (chance is about 4.7%) | 4.5% | 6.2% | **1.2%** |
| Students with under two in the week | 8.1 | 8.5 | 7.4 |
| Most rounds anybody sat out with a save there | 2 | 3 | **1** |

The hard filter wins no line: it gives up more of what people share and puts no more of them in one place. The fewest anybody had is none, under every rule: somebody whose one save comes after the last round, or who shares nothing rare.

**The weight**, six weeks each. A quarter keeps 96% of today's pull. Past it, what is shared starts to pay for the place.

| Weight | 0 | 0.1 | **0.25** | 0.5 | 1 | 3 |
|---|---|---|---|---|---|---|
| Average pull | 3.36 | 3.37 | **3.31** | 3.24 | 3.01 | 2.67 |
| Share an interest | 51.8% | 51.6% | **52.6%** | 49.7% | 45.6% | 40.1% |
| One small place that day | 36.5% | 42.1% | **53.3%** | 63.7% | 77.0% | 91.5% |

**One's own team.** Counted like any other place, 6.4% of pairs are teammates; counted for nothing, 3.7%; taken off by the same quarter, 1.0%, for 0.02 of pull. They sit together all week, so it is taken off. A strong enough pull still suggests a teammate.

**Tried and dropped.** Letting whoever had the fewest choose first cost a tenth of the pull and reached almost nobody more: who is missing is missing because they have not saved. Strongest first, then a place found for whoever is still alone, reaches more and costs little.

**Five students, one day** (January 10; forty invented days, a round every ninety minutes):

| | Today's rule | Only who shares a place | Near |
|---|---|---|---|
| With a suggestion, an average round, of those with a save by then | 38.4% | 38.4% | 39.1% |
| At least one in the day | 87.5% | 87.5% | 88.0% |
| Average pull | 1.51 | 1.51 | 1.48 |
| Two of one team (chance is 40%) | 40.7% | 40.7% | 39.4% |

Five people on one bus have ten pairs and most share nothing rare, so the 95% is not there to be had, and near is the same as today's. January 10 can test whether a suggestion feels right, not this rule.

**A guide, not proof.** The students are dice and everybody in them has picked their team, bus and tours. What a pair does with a chance is not in it.

**For the founder, before a round reads this with real students.** The notice (`cohort-notice.ts`, `2026-12-29-draft-3`) does not cover it. "What is kept" lists "what you save in WAKA during this program (words, links, screenshots, recordings), when you saved it, when you opened a shared list, and which lines you saved from it": no team, bus or tour, and nowhere that WAKA suggests who to meet. It also closes the list of what organizers see (the Korean ends in 만 봐요, only), and how many picked each team is not on that list: "totals for the whole program" is the nearest. Not changed here.

**Known limit: totals can be subtracted.** The floor is held on each number as it is served. An organizer who writes down the totals before and after one person picks, or takes one total from another, can still work out a small one. Not built.

### 2026-12-29: the two screens for teams, buses and tours

- **Organizer** (`/cohort-console/c/:id/groupings`, a door beside the talks): a column of names pasted from a spreadsheet is the list in one press, a repeated name once. A block of several columns is refused, because the column beside is most often the students. A name opens to rename or remove; what on the schedule is in the way is named and opens. Whom a talk is for is chosen in the talk.
- **Student**: asked after joining and on the program's page, one question at a time, one press each, only what the program has. "아직 몰라요" is remembered on the device and sent to nobody; another device asks once more. What it is for and who sees it stands with the first question. One row on the program's page says what they picked and changes it.
- **Two tours at once**: a save is their own tour's, or nobody's. While one is on and they have said none, the program's page asks which.
- **Held by code until the notice covers it**: the server adds no team, bus or tour while the notice in force does not name them (`COHORT_NOTICE_COVERS_GROUPINGS`, none today), and the organizer's page says so in one line, with no field. The constant is set in the commit that changes the notice; a test fails when it is set and the text does not name all three in both languages.
- **What the asking line says of who can know**: the answer is shown to nobody, but it can be guessed. A suggestion serves a name alone, no reason and no place, yet it leans to people of one bus; and a save made public during their own tour stands under that tour. The line says both. If a suggestion is ever shown with its place, the line changes with it.
