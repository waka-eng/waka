# Goal: the week comes home

Status: in progress (2026-12-23; task group B, what is real, waiting on the founder's production run) — the founder's direction the same day: WAKA is for education; 150 SNUTI students arrive in about a month; "I don't want this moment to just be lost ... saving things makes them make better decisions in Korea, find their people in Korea"; "we need to support Korean super well." Eight founder rulings are needed in week 1 (below).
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

This is also where WAKA's defence is. A personal agent serves one person. It
does not have 150 people who lived the same week and chose what to keep, a
program that brings a new cohort every year, or what earlier cohorts did
afterwards.

## The promise

> Twelve weeks after they fly home, a student can point to a decision they made
> and a person they met because of what they kept that week.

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

**Phase 9. Pods.** Within ten days of landing. Version one is deliberately
plain: for students who opted in, group by shared moments kept and by nearness
of their cohort-visible saves, sizes four to six, same city where known. The
founder reviews every pod in the console, with its trace: the moments and
visible saves it rests on. Each pod opens with its one line and a first thing
to do together. A script and a review are acceptable for this cohort; the
gate, not the automation, is what matters.

**Phase 10. One step at a time.** One small challenge a week, tied to what the
student kept, finishable in a week; a host's story may carry its own. Done /
Not for me.

**Phase 11. The gates, written now.** Thresholds are proposals; the founder
fixes them before arrival and they do not move afterwards.

| When | Measure | Proposed bar |
| --- | --- | --- |
| Day 3 home | opened the week's reading and answered it | 60% of the cohort |
| Day 3 home | of answers, True or Partly / Not true | at least 60% / at most 20% |
| Week 4 | pods that met at least once (one press: "we met") | half of pods |
| Week 4 | kept something new in Korea in the last 7 days | a quarter of the cohort |
| Week 12 | answered "one decision this changed" in a sentence | a quarter of the cohort |

A miss is a result and is logged as one. The week-12 sentences, with
permission, are what the next cohort reads before they fly.

## What this goal will not do

- Restore the room engine or write anything on a cohort's behalf.
- Show a host, a professor or the program anything a student did not make
  visible. Program-level reporting is counts only, never a student's words.
- Add badges, streaks or counts to raise saving.
- Change introductions; they stay behind `WAKA_INTRODUCTIONS`.
- Touch the world on desktop.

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
| B3 estimate (fake model, requests built and never sent) | 0 | $0 | $0 |

Estimate from B3 (see Log, 2026-12-23), at published short-context rates
gpt-6.1-terra $1 in / $5 out and gpt-6.1-sol $2 in / $10 out per million
tokens. These are **estimates, not measurements**, until one real run on dev
is allowed under ruling 4:

| Per student | Calls | Cost |
| --- | --- | --- |
| The week (30 saves, 6 nights) | about 142 | about $1.60 |
| Each week afterwards (3 saves, one reading, one step) | about 13 | about $0.19 |

| Whole cohort (150) | Cost |
| --- | --- |
| The week | about $240, plus about $1 per recorded talk-hour of transcription |
| Each month afterwards | about $125 |
| The week if gpt-6.1-sol bills at OpenAI's listed $12 / $60 | about $1,140; then about $610 a month |

## Acceptance

- 150 students joined in Korean from their phones and kept what moved them.
- Every student who kept something got their week read back at home.
- Pods exist and the week-4 and week-12 numbers are in the Log, pass or fail.

## Log

### 2026-12-23 — drafted

From the audit of `dev` at `64baa3a`. Not started; rulings 1–8 open.

### 2026-12-23 — task group B: what is real

**B1.** `packages/api/scripts/cohort-baseline.ts` written: read-only
transaction, counts only (no words, names or ids), guests excluded. Checked
against a local database with two people and ten mixed Korean and English
saves (2 active, mean and median 1.17 saves a week, 0 of 10 with a vector).
**Production numbers: waiting on the founder's run.** Gate B needs them.

**B2. Deploy state**, from `gh api` on `deploy.yml` and `deploy-dev.yml`:

| Work | In `dev` | In `main` | Deployed |
| --- | --- | --- | --- |
| #546 wait for Embedding2 enrolment | yes (`embedding-policy-wait.ts`) | yes | dev `64baa3ad` success 2026-12-23 02:33Z; production `4bbb362f` success 2026-12-23 05:25Z |
| #548 the reader sees the saves | yes (`save-material.ts`, `top-of-mind-harness.ts`, migration 0098) | yes | same |
| distant saves pass | yes (`distant-pairs.ts`) | yes | same |
| hunch (#655, #656) | yes | yes (`0aa8578e` is an ancestor of `main`) | same |

`main` and `dev` differ only by the goal and plan docs (#660). #546 and #548
merged on 2026-11-29 under SHAs that no longer appear in `dev`'s history
(history was rewritten around #597 on 2026-12-10), so presence was checked by
file, not by ancestry. None of the four is behind a flag. Nothing merged is
undeployed; nothing was deployed.

**B3. Calls and prompt sizes per save, measured without spending.**
`tools/eval/cohort-cost.ts` runs the eight wow personas (157 saves, 3 Korean,
5 English) through the production path on the fake model, with the save
reaction on. Beside each fake answer, the production OpenAI provider for the
configured route built the exact request it would have sent, which was
captured and never sent (fetch throws; no key). Input tokens are estimated
from characters (Hangul about one token a character, other text about four
characters a token).

| Operation | Model | Calls per save | Mean input chars | Mean input tokens (est.) | Output cap |
| --- | --- | --- | --- | --- | --- |
| save reaction | terra | 1.46 | 7,640 | 2,079 | 400 |
| signal extraction | terra | 1.08 | 5,820 | 1,531 | 8,192 |
| signal match judgement | terra | 0.34 | 2,102 | 557 | 8,192 |
| top-of-mind synthesis | sol | 3 per reading | 16,207 | 4,326 | 8,192 |
| top-of-mind judge | sol | 2 per reading | 5,655 | 1,626 | 1,600 |
| top-of-mind review | sol | 1 per reading | 4,952 | 1,332 | 2,400 |
| hunch | sol | 1 per person | 5,452 | 1,428 | 8,192 |
| embedding | — | 2.41 | — | — | — |

Output tokens are not measured by a fake run. Assumed, including reasoning:
reaction 300, extraction 800, match 300, synthesis 3,000, judge 800, review
800, hunch 600. Unit costs: a save about $0.012; a reading (3 synthesis, 2
judge, 1 review) about $0.149. Automatic readings shift at most once a day
(`TOP_OF_MIND_MIN_SHIFT_HOURS`), so the week assumes 6.

Agents not built yet, estimated by analogy: tonight's line about $0.006 a
night (terra, about 4,000 in, 400 out); the week reading about $0.30 (two
readings' worth, larger input); a pod line about $0.01 a pod; a step about
$0.0055 a week; transcription about $1 per recorded hour (OpenAI lists
$0.017 a minute for its transcription model; WAKA's audio route is
OpenRouter, rate not checked).

Per student: the week (30 saves, 6 nights, 6 readings, hunch, the week
reading, pod share) about 142 calls and **$1.60**; each later week about
**$0.19**. Cohort of 150: **about $240 for the week, about $125 a month
after.** Rate uncertainty: one listing shows OpenAI's own gpt-6.1-sol rate as
$12 / $60; at that rate the week is about $1,140 and a month about $610.
Confirm the billed rate on the OpenAI invoice before setting ruling 4.
The `## Budget` table above carries this.

**B4.** `scripts/weekly-seen-report.ts --group <uuid>` reads only that
group's current members on every row (verdicts, question, holdout, first
true, twins, no's, arrivals, doors); the verdict table has a *Knew / new*
column that says "not asked yet" until D1 adds `feedback.novelty`.
`seen-evaluation.db.test.ts` 4/4 with a new group test (mixed Korean and
English save; its words never reach the report); `seen-evaluation.test.ts`
10/10; API typecheck clean.

**Gate B.** Criterion: the four numbers, the deploy state and the cost table
are in the Log. Measured: deploy state and cost table in; the four
production numbers not yet. Verdict: **open, waiting on the founder's
`cohort-baseline.ts` output.**
