# Goal: principles that find people

Status: in progress (2026-12-27). Phase 7: the end-to-end tool holds on everything but the pod, which no code does (phase 6's term was reverted). Phase 6: the affinity term FAILED its gate and is reverted; the names of who chose the same way are kept behind the same flags (opposite shown as same 29 of 147 to 2 of 67). Phase 5 passed with both flags off (a person can put one principle in their cohort; `WAKA_SHARED_PRINCIPLES` and `WAKA_COHORTS` stay off until the founder turns them on). Phases 1 to 4 passed (phase 4: a person rewriting a principle may say, in their own words, what it wins over). Phases 1, 2 and 3: the baseline is recorded; a minted principle keeps the grounded trade-off it was chosen over, for its owner alone; the sentence that kept one is asked first, and after a Yes its owner can say "I hadn't seen this". Phase 5 next, behind a flag that is off. Every phase that lets one person see another's principle ships behind a flag that is off; the founder turns it on.
Branch: `claude/principles-<phase>`: one branch and one small pull request per phase, each cut from `dev`. Phase 1 is `claude/principles-baseline`.
Budget: **$0**. No paid run is available. Every gate below is one a free, deterministic check can decide; what only a paid run or a real person can judge is listed under "Deferred" and is not claimed.
Owner: the founder decides what crosses between people, reads the Korean, writes any consent wording and turns flags on; the coding agent builds and measures.
Follows: `principles.md` (layer 4 as built), `principles-as-context.md` (halted; its recorded runs are read here, not reopened), `the-week-comes-home.md` (the cohort, who-else, meetings and pods are reused; **its January gates come first**).

## Why

The founder's direction (2026-12-27), in their words:

> A principle should be sharp enough that its owner reads it and thinks "that
> is literally me", not something that fits anyone.

> A principle should become a way to find people: someone can choose to share
> one, and it helps WAKA put them next to others who choose the same way.

And how to go about it:

> Check what already exists before building… Reuse and extend; do not build a
> parallel system. Build in small pull requests. The January cohort comes
> first. Nothing here may delay its gates, the January 10 test or open
> security work.

Judged by:

> Sharper: fewer principles that a judge says would fit anyone, and more
> marked True and "I hadn't seen this" by their owners. Finding people: better
> suggestion precision and pod purity on the pretend cohort. Record the
> baseline before you change anything. Revert a change that does not move its
> number.

What already exists (verified on `dev` at `2ee3f058`, see the Log): the
"X over Y" form with a grounded passed-over option, the plan refusal, the
"is this you?" question, aspirational and held states, promotion when signals
confirm, the cohort with composite-key tenancy, who-else by names and hues,
private keep-talking, the pod former and the pretend-cohort eval. What does
not: the trade-off is thrown away after the gate, a one-sided rule is asked
as readily as a choice, the owner cannot say "I hadn't seen this" about a
principle, a principle cannot be shared, and matching reads no principle.

## Boundaries

The founder's, verbatim. Where the second pasted directive conflicts with
them, these win.

- "WAKA reveals, it never prescribes. Never invent a tradeoff, a want or a
  principle the person's own saves or words do not show."
- "Nothing about a person reaches another person unless they chose to share
  that exact thing. A shared principle shows its statement and nothing behind
  it."
- "A one-sided yes or interest is never shown to the other person."
- "Names or hues, never a count."
- "Anything that lets one person see another's principle ships behind a flag
  that is off. I turn it on."
- "Both languages in the same change. Tenancy enforced by the database.
  Privacy proven on what the server returns."
- "Stay inside the cohort spending ceilings."

So, from the second directive: **taken** are the trade-off test (a reasonable
person could choose the opposite), opt-in sharing, matching on the choice and
`tools/e2e/principles-resonance.ts`. **Not taken**: "N others share this" (a
count), self-serve group creation or joining from a principle (the organizer
approves every pod, and a join shows a one-sided interest), global matching
(no consent surface for it), and any change to introductions or to the
context pack's contract.

Not touched by any phase: consent or notice wording and
`COHORT_NOTICE_VERSION`. A shared principle is a sentence about a person, not
a save, so it is outside the notice as written; phase 5 cannot ship to anyone
until the founder writes that wording.

## Phases

Each gate is named before its work. A gate inside the run-to-run spread is a
fail (`.claude/commands/goal.md`).

### Phase 1. Record the baseline (no behaviour change)

- **Work**: a hand-written fixture of principle statements in both languages;
  a pure measuring module that reuses the production gate; planted principles
  for the pretend cohort and a reported principle-only line; the numbers in
  the Log.
- **Gate**: (a) the pretend cohort's default run after the change gives the
  same numbers as a baseline run before it; (b) no generation or matching
  path imports the new module; (c) the fixture's counts are locked in a unit
  test.

### Phase 2. Keep the trade-off

- **Work**: store the passed-over option and the exception the gate already
  accepted (`principles.over`, `principles.unless`, migration `0133`,
  additive), cleared when the owner rewrites the sentence; served to the
  owner only.
- **Gate**: `pnpm db:check`, `generation-doc.test.ts` and the principle flow
  tests pass; a minted principle whose candidate carried a grounded option
  has it stored, and one whose owner rewrote the sentence has none; the
  pretend cohort's default numbers and the fixture's counts do not move.
- **Number**: none alone. The share of standing principles with a stored
  trade-off becomes countable.

### Phase 3. Ask the sharper one first, and "I hadn't seen this"

- **Work**: among the sentences waiting for an answer, one that kept a
  grounded option is asked before a one-sided one; nothing is refused.
  (Written first as an order inside one run; the replay showed that order
  moved nothing, see the Log.) After Yes on a
  principle, one more press: I knew this / I hadn't seen this (the column and
  door exist). The weekly seen report counts novelty by what it was about.
- **Gate (free)**: replaying the recorded batches (Log, 2026-12-27) through
  the ordering, every batch that holds a grounded trade-off asks one first;
  the novelty answer on a principle is stored and counted, and refused for
  anything but the owner's own true or partly; both catalogs carry the words.
- **Number**: the trade-off share of what is asked first, from 11 of 80
  recorded candidates today.
- **Deferred**: whether live proposals read sharper (paid); the owners' True
  and "I hadn't seen this" rates (real people).

### Phase 4. A declared principle can be sharpened by its owner

- **Work**: (as built: on the two rewrite forms, since declaring was
  removed from the product on 2026-09-08; see the Log.) A declaration with
  nothing it is chosen over is stored as today,
  and the page offers one quiet line asking what it wins over. The answer is
  the person's own words, never model-written. No error, no refusal, no model
  call.
- **Gate**: a declared principle with an owner-typed option stores it and
  shows "X over Y"; one without is stored unchanged and never refused; the
  ask appears once, in both languages.

### Phase 5. Put one principle in the cohort (flag off)

- **Work**: a placement row per principle and cohort, composite foreign keys,
  bound to the statement's revision so an edited sentence is no longer shared
  until chosen again; behind `WAKA_COHORTS` and a second flag that is off.
- **Gate**: privacy on what the server returns: an unshared principle's words
  and id are in no response to anyone else; a shared one shows the statement,
  the trade-off, a name and a hue and nothing behind it; taking it out,
  editing it, leaving and erasure each remove it; every cohort read of
  `principles` joins the placement row by id, owner and revision; with the
  flag unset every new door answers 404.
- **Founder first**: the consent wording for this act, in both languages.

### Phase 6. A shared principle helps find people (same flag)

- **Work**: one more term in `readCohortAffinity` over placed principles;
  under one's own shared principle, up to three classmates' names in their
  hues, only people who shared one.
- **Gate**: against the Log's baseline, three runs each way. A number has
  moved only when all three runs clear the best baseline run by more than
  the baseline's own spread: suggestion precision above **53.3%**, pod purity
  above **61.5%**, or meeting precision above **46.3%**; and none falls below
  its worst baseline run by more than that spread. Otherwise revert. Plus: a
  private principle closer in meaning than any shared one changes no byte of
  any response.
- **Deferred**: whether a real embedding separates the same topic with the
  opposite choice. The free run cannot say: see the principle-only line in
  the Log, where the opposite choice is shown as the same one.

### Phase 7. `tools/e2e/principles-resonance.ts`

- **Gate**: on the local stack at $0, flags on in that process only: a
  private principle and all evidence leak nowhere; the fixture's generic
  lines are flagged and its trade-offs pass; two students who each shared a
  matching principle are suggested to each other and, after a mutual
  keep-talking and the organizer's approval, sit in one pod.

## Deferred: what a free check cannot judge

Stated plainly so no phase claims it:

- **"A judge says it would fit anyone."** Needs a paid judge. The free stand-in
  is a word-level proxy that is wrong in known ways (Log).
- **True and "I hadn't seen this" from owners.** No local database holds an
  answer on a principle. It needs the founder's read-only production count
  (`target_type = 'principle'`), and after phase 3, time.
- **Whether a stricter trade-off rule starves people of principles.** Paid.
  Until it is judged, a one-sided rule is asked later, never refused.
- **Whether real embeddings put the same choice together across wordings and
  languages, and apart from the opposite choice.** Paid.

## After January, not in this goal

- **Write-time tension states** (a new signal `reinforces`, `refines` or
  `challenges` a principle): a model call on every signal change, inside
  ceilings the cohort log already calls too small, and not judgeable free.
  Promotion when signals confirm, and contested pairs, already exist.
- **An LLM rerank** confirming a shared trade-off rather than a shared topic:
  paid to build and to judge. Phase 6 ships without it.

## Budget

$0 of paid runs available, $0 spent. Every run in the Log used the fake
client and the hash embedding, on a disposable local database, with no key
read and no network call.

## Log

### 2026-12-27. Phase 1: the baseline, before anything changes

Read on `dev` at `2ee3f058`. Nothing in generation, matching or any screen
changed in this phase.

**What was checked to exist** (file and line on that commit):

- The gate that accepts a grounded passed-over option and refuses an invented
  one: `packages/api/src/lib/principle-quality.ts`, `contrastIssue`. Its
  version constant is `principle-voice-v4`; `docs/generation.md` said `v3`
  and is corrected in this phase.
- The trade-off is used and dropped: `principle-generation.ts:749` passes
  `over` and `unless` to the gate, and the insert at `:932` writes neither.
  `db/schema-principles.ts` has no such column.
- "I hadn't seen this" has a column and a door and no principle screen:
  `db/schema-feedback.ts:58`, `routes/feedback.ts:457` (behind
  `WAKA_COHORTS`, `:458`); only `components/BackToYou.tsx:147` asks it. The
  weekly report still prints "not recorded yet"
  (`lib/seen-evaluation.ts:304`).
- Principles are private by canon: `docs/data-model.md:607` and `:1733`.
- Matching reads cohort-placed saves only: `lib/cohort-affinity.ts:36`.

**The pretend cohort, three runs before the change**
(`DB_CONNECTION_URL=<disposable local> pnpm eval:cohort`, 52 people):

| Number | Run 1 | Run 2 | Run 3 | Spread |
| --- | --- | --- | --- | --- |
| Suggestion precision | 52.6% (82 of 156) | 51.9% (81 of 156) | 51.9% (81 of 156) | 0.7 points |
| Pod purity, 9 pods | 57.8% | 54.1% | 54.1% | 3.7 points |
| Meeting precision | 45.2% (47 of 104) | 44.1% (45 of 102) | 44.1% (45 of 102) | 1.1 points |
| Coverage | 84.6% (44 of 52) | 84.6% | 84.6% | 0 |

The run has two outcomes and lands on one or the other: a tie in the pod
former and the meeting rounds is broken by database ids, which differ each
run. Purity moves 3.7 points with no code change, so a smaller move is not a
result. Reading accuracy was 50% Korean and mixed (n=34) and 16.7% English
(n=18) in all three.

**The same eval after the change.** Default run: 51.9% / 54.1% / 44.1% /
84.6%, the second outcome above, number for number. Gate (a) passes.

**Principle-only, reported and used by nothing** (`--principles`: everyone
is taken to have shared the principle planted for their group; nearest three
by the planted statement alone, hash embedding):

| Run | Principle-only precision | Coverage of group members | Opposite choice shown as the same | Shown across languages |
| --- | --- | --- | --- | --- |
| `--principles`, three runs, identical | 25.9% (38 of 147) | 64.4% (29 of 45) | 29 of 147 | 21 of 147 |
| `--principles --bilingual` | 51.3% (80 of 156) | 93.3% (42 of 45) | 40 of 156 | 92 of 156 |
| `--principles=50` (29 of 52 share) | 21.1% (8 of 38) | 32% (8 of 25) | 12 of 38 | 0 of 38 |

Read it as a warning. On words alone a principle finds fewer of a person's
group than their saves do (25.9% against 51.9%), and about one name in five
is someone who chose the opposite on the same topic, because "X over Y" and
"Y over X" are the same words. With the upper-end stand-in for an embedding
that reads across languages it reaches the saves' level (51.3%) and the
opposite choice is still shown 40 times. Phase 6 therefore cannot rest on the
statement's vector alone: the stored passed-over option (phase 2) has to be
compared as a side, and whether a real embedding separates the two is
deferred. The other numbers of these runs were one of the two outcomes above
(with `--bilingual`: 57.1% / 70% / 51.5% / 86.5%, as logged in
`the-week-comes-home.md`).

**The fixture, through the production gate and the cheap check**
(`pnpm eval:principle-sharpness`; sixty hand-written statements, ten of each
kind in each language; locked in `principle-sharpness.test.ts`):

| Written as | Gate | Cheap check |
| --- | --- | --- |
| A real trade-off (20) | 20 pass | 20 trade-off |
| One-sided, theirs (20) | 20 pass | 18 one-sided, 2 wrongly "fits anyone" |
| Fits anyone (20) | 17 refused (4 stock phrase, 13 names nothing), **3 pass** | 20 "fits anyone" (the 3 by "held by one word") |

So today's gate lets through 3 of 20 generic lines, each echoing one ordinary
word of the saves ("Never stop learning", "Be a good friend", "좋은 친구가
된다"), and it cannot tell a one-sided rule from a choice at all: both pass.
The four generic lines in a trade-off's shape ("Choose courage over comfort")
are refused, never counted as trade-offs. The cheap check catches the three
at the cost of two honest one-sided rules that name one thing; it is a proxy
and refuses nothing.

**The swap test was tried and removed.** Handing each statement to the other
fixture people and to the eight eval personas, it caught none of the three
generic lines the gate missed (each fit 0 or 1 of 29 others), and its highest
scorer was a real trade-off ("Cook at home instead of booking the
restaurant", 7 of 29). Against the personas' longer histories real trade-offs
fit up to 5 of 8 and "Choose courage over comfort" fit 0 of 8. It measures
how common a word is, not whether a line is anyone's.

**Recorded writer candidates** (`pnpm eval:principle-sharpness
--recorded=work/context-eval`; local, untracked files from earlier paid
runs, read and not committed). 44 report files, 14 holding
`distillations[].reply.candidates`, 83 candidates returned, **80 distinct
statements**, 18 Korean. Counted by distinct statement, first occurrence:

| Number | Value |
| --- | --- |
| The writer named a passed-over option (`over`) | 19 of 80 (24%) |
| ...and the gate accepts it as grounded | **11 of 80 (14%)** |
| Named an exception (`unless`) | 0 of 80 |
| Gate, on sources recovered from the recorded input | 68 pass, 8 `no_alternative`, 4 `plan_like` |
| Cheap check | 69 one-sided, 11 trade-off, 0 "fits anyone" |

The sources are the owner's words taken back out of the recorded writer
input, close to what the gate was shown and not byte for byte the same. The
eight refusals are options the statement never says as a choice ("without
fixing anything"). The live writer's problem is not horoscopes, it is rules
that choose nothing: 69 of 80.

**Owner answers.** No local database holds a True, a Not true or an "I
hadn't seen this" on a principle, and the novelty question has never been
asked about one. The baseline for "more marked True and 'I hadn't seen this'"
needs the founder's read-only production count; it is not recorded here.

**Gates.** (a) default numbers unchanged: pass. (b) nothing in generation or
matching imports `principle-sharpness.ts`; only its test and the eval tool
do: pass. (c) fixture counts locked: pass. **Phase 1 passes.**

### 2026-12-27. Phase 2: the trade-off is kept

**Gate, named before the work:** every phase 1 number unchanged, and the
share of minted principles with a stored grounded trade-off countable.

**What changed.** Migration `0133_principle_tradeoff.sql`, additive:
`principles.chosen_over` and `principles.unless_when`, nullable text, each at
most 80 characters, an exception never without its option (three checks).
The columns are named for what they hold because `over` is a SQL word. A
mint writes them from a candidate that cleared the deterministic gate and
the grounding judge (`storedTradeoff`); a one-sided rule and a declaration
store nothing; the owner's rewrite of the sentence clears both and a revert
does not restore them. Served on the person's own list read (a human
session that is not a key, reading their own profile) and in their own
export. Not in the context pack, a key's or an agent session's read, or any
cohort or organizer response.

**Numbers.**

| Number | Phase 1 | After phase 2 |
| --- | --- | --- |
| Suggestion precision, three runs | 52.6 / 51.9 / 51.9% | 52.6 / 51.9 / 52.6% |
| Pod purity | 57.8 / 54.1 / 54.1% | 57.8 / 54.1 / 57.8% |
| Meeting precision | 45.2 / 44.1 / 44.1% | 45.2 / 44.1 / 45.2% |
| Coverage | 84.6% | 84.6% |
| Principle-only precision | 25.9% (38 of 147) | 25.9% (38 of 147) |
| Fixture and recorded candidates (`pnpm eval:principle-sharpness --recorded`) | as logged | byte for byte the same output |

The cohort run lands on the same two outcomes as before, number for number;
which of the two a run lands on is the database-id tie, not this change.

**The share is countable.** `pnpm eval:context` on the fake client now
prints it: **0 of 3** minted principles carry a stored trade-off. That is
the fake writer, which never names a passed-over option, so the zero says
the count works and nothing about real output. On the recorded live
candidates the gate accepts 11 of 80; what a real run stores is a
production read after this ships.

**Proven on real Postgres.** A grounded option is stored and an invented one
never is; a one-sided rule stores nothing; the owner's app reads it, a key
and an agent session read the statement without it, the context pack does
not carry it; the owner's rewrite clears it; the export carries it; and in
`pod-lasting.db.test.ts` no member, bystander or organizer response contains
a principle, its option or its exception. 144 tests in 13 suites.

The file was first numbered 0134 for a 0133 that no branch held; it is
0133, directly after `0132_pod_lasting`, and `fresh-migrate.db.test.ts`
passes whole.

**Gate.** Phase 1 numbers unchanged: pass. Share countable: pass.
**Phase 2 passes.**

### 2026-12-27. Phase 3: the sharper one first, and "I hadn't seen this"

**What already existed.** `feedback.novelty` (`knew` / `new`), its door
`PUT /api/feedback/:id/novelty` and the strings `backKnew` / `backNew`, all
behind `WAKA_COHORTS` and used only under a weekly reading. The one-form
question on home and in Principles (`PrincipleQuestion`, landed today),
asking the lowest-ranked waiting sentence. The weekly seen report, with a
line saying novelty was not recorded yet.

**One change reverted because it did not move its number.** The plan was to
order candidates inside one run so a grounded trade-off is planned first.
Replayed over the recorded batches (71 batches with a standing candidate, 12
holding a grounded trade-off), the writer already put it first in 12 of 12,
so the sort moved 12 of 12 to 12 of 12. It was taken out. Where a
one-sided sentence does get asked ahead is across a person's batches: of 42
recorded runs of one person, 11 hold a grounded trade-off and rank alone
asks it first in 9.

**What changed.**

- Asking order (`lib/principle-question.ts`, web): among waiting sentences,
  one with a stored `chosenOver` first, then rank. On the replay:
  **9 of 11 becomes 11 of 11** (`pnpm eval:principle-sharpness --recorded`
  prints both). Only a grounded option is ever stored (phase 2), so "named
  but ungrounded" cannot be preferred.
- After a Yes, the bubble keeps the sentence and offers two quiet answers,
  "I knew this" / "I hadn't seen this" (알던 거예요 / 처음 알았어요; the
  existing strings, no new copy). The yes is already saved. One press ends
  it; so does a press anywhere else, Escape, or leaving. It is not asked
  again. Saving their own wording, or a No, is not followed by it.
  In the Principles place the sentence is shown once: in the bubble until
  that step ends, then in the list.
- By the lead's ruling the door takes this answer for
  `target_type = 'principle'` with `WAKA_COHORTS` unset; every other target
  is refused there as before. Still only the owner's own true or partly.
- The weekly seen report prints I knew this / I hadn't seen this / said
  neither, by what the verdict was about.
- The assessment log line counts standing candidates that kept a trade-off
  (`sharp`).

**Numbers otherwise unchanged.** Fixture and recorded-candidate tables are
byte-identical to phase 2's. Pretend cohort, three runs with
`--principles`: 52.6 / 57.8 / 45.2, then 51.9 / 54.1 / 44.1 twice; coverage
84.6%; principle-only 25.9%: the same two outcomes as the baseline.

**Gate.** Every recorded person holding a grounded trade-off is asked it
first: pass (11 of 11). Novelty on a principle stored, counted, and refused
for another person and for a No: pass. Both catalogs carry the words: pass
(reused). **Phase 3 passes.**

**Not known from here.** Whether owners press it, and what they say: real
people. On the replay the grounding judge is not run, so "stands" means
"passes the deterministic gate".

### 2026-12-27. Phase 4: their own "over", beside their own words

**Gate, named before the work.** (1) A principle the person rewrites with a
typed option stores it, marked as theirs, and shows it back under the
sentence; (2) one rewritten without is stored exactly as before and nothing
is refused or flagged; (3) the ask stands once on each rewrite form, in both
languages, empty: never pre-filled with anything WAKA wrote; (4) no model is
called; (5) a test fails if the typed option reaches a key's or agent's
read, the context pack, or any cohort or organizer response; (6) every
earlier number is unchanged.

**What already existed.** `principles.chosen_over` (phase 2), written only
by the mint. Two rewrite forms: "Not quite" under the question, and the
pencil on an open principle. There is no declare form: the founder removed
it on 2026-09-08 ("You cannot declare your own values"), so this phase did
not bring it back; `POST /principles` is untouched and takes no option.

**What changed.** Migration `0134_principle_own_over.sql`, additive:
`chosen_over_by_owner boolean not null default false`, and a check that it
never stands without an option. `PATCH /principles/:id` takes an optional
`chosenOver` (trimmed, at most 80 characters, empty means none). With the
same words it changes only the option: no new wording, lock or revision.
Reverting to the machine's sentence clears it. Both rewrite forms carry one
quiet line under the sentence, "What does this win over?" / "뭐 대신 이걸
골라요?", and an open principle reads it back, "Over {theirs}" / "{theirs}
대신". Opened again, the line holds the person's own earlier answer; a
grounded option the mint stored is never put in it.

**The measurement.** What share of principles can carry a trade-off:

| | Before | After |
| --- | --- | --- |
| Fixture statements (60) | 20 (only those minted with a grounded option) | 20 grounded; the other 40 can carry one only if their owner rewrites them and types it |
| Recorded candidates (80) | 11 | 11 grounded; same condition for the other 69 |

Nothing free can measure the part that matters, which is how many owners
type one and whether what they type is a real choice: that needs real
people. The typed option is deliberately unchecked, so no fixture count
moves, and the stored-trade-off share printed by `eval:context` now counts
grounded ones only (0 of 3 on the fake run, as before).

**Gate.** (1) to (5): pass, by `principle-flow.db.test.ts`,
`pod-lasting.db.test.ts`, `export.db.test.ts`, `home-navigation.test.tsx`
and `principle-question.test.tsx`. (6): pass. **Phase 4 passes.**
Pictures of both forms at 1440 and 390, Korean and English, before and
after, were taken for the lead.

### 2026-12-27. Phase 5: one principle in the cohort (both flags off)

**Gate, as written above and unchanged.** An unshared principle's words and
id are in no response to anyone else; a shared one shows the statement, the
trade-off, a name and a hue and nothing behind it; taking it out, editing
it, leaving and erasure each remove it; every cohort read of `principles`
joins the placement row by id, owner and revision; with either flag unset
every new door answers 404. Added by the lead: never a count; a one-sided
share is shown to nobody; the organizer does not see shared principles.

**Founder's decisions used** (made on their behalf, 2026-12-27, decision 6):
the yes is asked at the moment of sharing, for that exact statement; the
cohort notice and `COHORT_NOTICE_VERSION` are untouched.

**What already existed.** `group_inspirations` and its pattern: a placement
row with composite foreign keys, doors behind `WAKA_COHORTS`, names with
hues, the read ledger. Principles were read by no cohort door.

**What changed.** Migration `0135_group_principles.sql`. Three doors under
`/api/groups/:groupId/principles`, each 404 unless both flags are on:
read, put in (needs the sentence's revision and the consent wording's
version; 409 if the sentence changed), take out (one press). Shown only to
classmates who have one of their own standing there. On an open principle,
for a student whose cohort has the door: one quiet line under the sentence,
"Share with your cohort" / "기수에 공유하기"; pressed, the row asks in place
"Classmates who shared one too will see this sentence, what it wins over,
and your name. Nothing else." / "원칙을 공유한 기수 사람들한테 이 문장, 뭐
대신 골랐는지, 내 이름만 보여요." with Cancel and Share; once in, the line
reads "Stop sharing" / "공유 끄기" and one press takes it out. Phase 5 draws
nobody else's principle: that is phase 6.

**Number.** None is meant to move: nothing is matched yet. Baseline numbers
are untouched (no matching code changed).

**Gate.** Pass, by `cohort-principles.db.test.ts` (exact keys of what
crosses; one-sided share shown to nobody; organizer and non-sharers shown
none in any door; stale revision joins nothing; un-share, rewrite, change of
trade-off, dispute, leaving and erasure each remove it; database refuses a
row that is not its owner's or not a member's; every door 404 with either
flag off). **Phase 5 passes, flags off.**

**For the founder.** The consent wording above is new and is theirs to
change. With the flags off, taking a principle out is also not reachable;
nothing is shown to anyone in that state, and a rewrite or leaving still
removes the row.

### 2026-12-27. Phase 6: the two sides of a choice (affinity term failed and reverted; names kept, flags off)

**Gate, as written above and unchanged**, with the lead's reading of it:
three `pnpm eval:cohort` runs must each clear suggestion precision 53.3% and
pod purity 61.5% (the best baseline run plus the 3.7-point spread; meeting
precision 46.3%), "the opposite choice shown as the same one" must fall,
marginal counts as a fail, and a fail means the term comes out.

**What already existed.** `readCohortAffinity` over placed saves (rare words
plus centred meaning); `principles.chosen_over` since phase 2; the
principle-only line of the pretend cohort, computed in the eval from the
statement's hash vector alone.

**What was built.** `lib/principle-sides.ts`: a principle read as two sides
(chosen, passed over), compared word by word, weighted by how rare a word is
among the sharers; same sides count for, crossed sides count against. Words
only, in memory, no vector, no model call. The pretend cohort now writes its
planted principles and places them (`--principles`).

**The affinity term: FAIL, reverted.** Added to `readCohortAffinity` as
`score + weight x sameChoice`, floored at zero, three runs at each weight
(all 52 sharing):

| Weight | Suggestion precision | Pod purity | Meeting precision |
| --- | --- | --- | --- |
| baseline (no term) | 51.9 to 52.6% | 54.1 to 57.8% | 44.1 to 45.2% |
| 1 | 51.9 / 51.9 / 52.6% | 55.2 / 55.2 / 59.3% | 45.2 / 45.2 / 45.6% |
| 4 | unchanged | 55.6 / 55.6 / 55.6% | 39.8 / 39.8 / 39.8% |
| 12 | unchanged | 55.6 / 55.2 / 55.6% | 33.7 / 34.7 / 33.7% |

Nothing cleared its bar in any run (61.5% and 46.3%), and the heavier
weights dropped meeting precision below the worst baseline run by more than
the spread. Suggestion precision cannot move by this term at all: it is
measured on the names under a save (`readWhoElse`), which reads no
principle. `cohort-affinity.ts` is back to what it was, byte for byte; no
matching reads a principle. Why it could not help: by words alone the
comparison is right about half the time (below), no better than the save
affinity it was added to.

**The names under one's own shared principle: kept, flags off.** The same
comparison, read through the product's door (`readSharedPrinciples`, at most
three names), against the baseline's statement-vector line:

| | Baseline (statement vector) | Two sides (product) |
| --- | --- | --- |
| The opposite choice shown as the same one | 29 of 147 (19.7%) | **2 of 67 (3.0%)** |
| Precision (from the planted group) | 25.9% (38 of 147) | **52.2% (35 of 67)** |
| Coverage (members shown one of their own group) | 64.4% (29 of 45) | 57.8% (26 of 45) |
| Shown across languages | 21 of 147 | 0 of 67 |

Identical in all three runs (it does not depend on the run's ordering). So
this number moved and that code stays: under a shared principle of one's
own, up to three classmates' names in their hues, "Chose the same way" /
"같은 쪽을 고른 사람", nothing when nobody, never a count. What it costs:
coverage fell 6.6 points, and it names nobody across languages. The two
opposite choices still shown are one pair, "Cut the fee rather than add a
feature" beside "The fee over the worker's wage sent home whole": "fee" is on
the chosen side of both. The names from another planted group share a verb
or a common word on the same side ("잰다", "먼저다", "Measure"); stricter rules
(a shared word on both sides, or two shared words) leave 6 and 10 names in
the whole cohort and were not taken.

**The byte gate.** Pass, by `cohort-principles.db.test.ts`: two classmates
hold, unshared, the viewer's sentence word for word and the answer is the
same string; the opposite choice, a principle with no passed-over side and
an unrelated one are never named; at most three; exact keys; the organizer
and a non-sharer are shown nobody; every name has its ledger line.

**Deferred, unchanged.** Whether a real embedding of each side separates the
same choice said in other words or another language. Paid; not run.

**For the founder.** Half the names under a principle are from another
planted group by this free measure. If that is too loose for the word "same
way", the names can come out without touching phase 5.

### 2026-12-27. Phase 7: `tools/e2e/principles-resonance.ts`

**Gate, as written above and unchanged.** At $0, flags on in that process
only: a private principle and all evidence leak nowhere; the fixture's
generic lines are flagged and its trade-offs pass; two students who each
shared a matching principle are suggested to each other and, after a mutual
keep-talking and the organizer's approval, sit in one pod.

**What already existed.** `tools/e2e/cohort-burst.ts`: a tool that makes its
own database and starts its own API process. This one is built the same way.

**What it proves** (`pnpm e2e:principles-resonance`, run once here, all held;
45 door answers swept, 20 generic lines flagged, 20 trade-offs passed): a
yes for one exact sentence shares it and a one-sided share is shown to
nobody; once two have shared, each is shown the other's sentence, what it
wins over, a name and a hue in exactly those fields, and each is named under
the other's principle while the one who chose the opposite is named under
neither; no private principle, save or signal is in any answer of thirteen
cohort doors to any of five people; un-share is one press; a rewrite takes
it out and the old yes is refused (409); erasure removes it from every read
and table; three more API processes on the same database, with neither flag,
only `WAKA_COHORTS`, and only `WAKA_SHARED_PRINCIPLES`, answer 404 at all
three doors.

**Gate: NOT MET in one part, and not softened.** "Suggested to each other
and sit in one pod" is not proven and cannot be: no matching reads a
principle, because phase 6's affinity term failed its gate and was reverted.
What stands in its place is weaker and is named as such: the two are named
under each other's principle. The tool prints this line every run.

**Found while building it, fixed in phase 6's branch.** With three sharers
who all hold the same words, a word's rarity among the sharers was zero and
nobody was named. A word is now weighed against the cohort's students, not
the sharers alone. The pretend cohort's numbers are unchanged (everybody
shares there).

### 2026-12-27. Phase 5, corrected: the exception does not cross

The read door carried `unless_when` beside the sentence. The yes names the
sentence, what it wins over and a name, and the founder's boundary is "a
shared principle shows its statement and nothing behind it", so it is out:
the read no longer selects it, and the test fails if the word or the
exception's text is in any cohort answer to anyone. Nothing was stored for
sharing beyond the placement row, so nothing else changed; a rewrite and a
change to what it is chosen over still un-share.

The phase 7 tool sweeps for it too: every shared principle there has an
exception, and its text or a field for it in any of the thirteen doors
fails the run.
