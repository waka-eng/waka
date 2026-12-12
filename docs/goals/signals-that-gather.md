# Goal: signals that gather

Status: halted (2026-12-12). Phase 1C fails its thesis gate on `--form=talk` (against raw 9 / 6 / 6 of 12; 9 needed in two of three) and Phase 4G failed (6 / 6 / 6). Signals now gather as choices, but neither change makes principles better context than the saves. Neither is merged. See `## Log`.
Branch: a new branch from `dev` when Phase 1 starts.
Owner: the founder decides what a signal may say; Claude builds and measures.
Follows: `principles-as-context.md` (its eval, personas and budget line are reused).

## Why

The data model's promise is that a signal promotes `emerging → active` at
three evidence (`docs/generation.md`). On the four live personas it has never
happened. In every run since 2026-12-09, each persona ends with 20 to 25
signals from 17 to 21 saves, **none active, most evidence 1 or 2**.

The cause is visible in the signals themselves (Form S run, 2026-12-11):

- maren: "I bought the Whitehall plans before I could talk myself out of it."
- jiho: "레고 75313 AT-AT 6785피스 조립 타임랩스를 저장했어요."
- rafa: "Heat off the pass tells me when the plancha is ready."

Each is the save restated as one event, with its date, object and number.
Extraction is told to stay "bounded to exactly what the evidence says", and
matching asks a model whether two statements are the same, with the same
time scope and certainty. An event never recurs, so nothing ever matches.

What this costs the product: top of mind runs on still-forming signals; the
ordinary principle path (three signals with standing) never opens; principles
reach people only through the two-save shortcut; the time axis (heat and
endurance) measures events that cannot return.

## The promise

> A second save about the same kind of choice finds the first.

## Budget

Inside the $30 the founder approved for the principles goal (about $15 spent
when this was written). Every paid phase states calls and cost first and runs
under `--max-calls`; a phase past 2x its estimate stops.

## Phases

### Phase 0. Measure the gap (no spend)

From the stored eval runs (`work/context-eval/*.json`, `runs[].signals`):
signals per save, the evidence distribution, and the share of signals that
name one event (a date, a number, a proper noun or a single occasion). Record
the numbers below. No gate: this is the baseline Phase 1 is judged against.

### Phase 1. Name the kind of choice, keep the event as its quote (spend)

Extraction writes each statement at the level a second save could share: the
kind of choice or pull, in the person's nouns ("I start before I can talk
myself out of it"), with the event kept as the verbatim quote that is its
evidence. Matching and promotion are unchanged.

Expected: the four-persona pipeline, about 380 calls, about $0.86; cap 450.

**Gates**, written before the run:

1. At least 3 of 4 personas have a signal with 3 or more evidence (active).
2. Every active signal, read against each save it cites, is shown by that
   save (checked by hand and quoted in the log). One that is not fails the
   phase.
3. No active signal could be said of another persona (a Barnum check by
   hand across the four). One that could fails the phase.
4. No persona loses a principle it reached in the same run's previous form.

### Phase 0b. Calibrate the instrument (spend, added 2026-12-11)

Added after the log entry "The instrument does not match production". No
criterion of Phase 1 or 2 changes; this phase only makes the eval able to
measure them. The founder declined a Gemini key, so the eval keeps OpenAI
`text-embedding-3-small` and learns where its scale puts production's judge
floor.

Method: from the `fresh-a` run's statements (dev extraction, four personas),
embed every statement; take each persona's 40 closest pairs and 10 random
pairs from below them; ask production's own match judge
(`provider.judgeSignalMatch`) about each. The floor `c*` is the lowest
cosine of any pair the judge calls `same`. The eval then maps its cosines
onto production's scale by an affine map that sends `c*` to 0.70 and 1 to 1
(a constant extra component on each unit vector: `cos' = (1-b²)·cos + b²`),
so every threshold, the attach bar and retrieval floors included, moves
together, and identical wording still scores 1.

Expected: 200 judge calls, about $0.35; cap 220.

**Gates**, written before the run:

1. At least 12 pairs labelled `same` across the four personas. Fewer, and
   the floor rests on too little: fail.
2. Of the 40 random low pairs, at most 1 labelled `same` (the 40 closest
   pairs per persona contain nearly all the judge's matches). More: fail,
   the floor cannot be read from this sample.

### Phase 1R. Phase 1 again, on the calibrated instrument (spend)

Baseline first, measured in this run: dev's extraction on the calibrated
instrument (one pipeline, about 380 calls, $0.86, cap 450). Then the
`claude/signals-gather` prompt on the same instrument (same cost). Phase 1's
four gates, unchanged, are judged on the second; gate 1 is also read against
this baseline, not the old one.

### Phase 1K. Kin, in shadow (built and measured 2026-12-11: fail, code removed)

The founder's decision (2026-12-11): "yes, let signals join on the same kind
of choice", then, on review of the first build: "rework kin into shadow
mode". The match judge gains a fourth answer, **kin**: the same kind of
choice, pull or practice on another occasion, with the same stance, and with
it proposes the shared kind in one first-person sentence. In shadow, kin
mints exactly as `independent` does; `signal_kin_shadow` records the join
it would have made (both statements, the proposed kind, the cosine). Nothing
in the product reads it. The judge floor stays at 0.70, so production makes
no extra calls; kin is only seen among pairs the judge was already asked
about.

When kin turns on (a later change, after this phase passes), a kin join
attaches the evidence AND rewrites an unedited signal to the proposed kind,
so the words match their evidence; the old wording stays in its history.

The eval cannot see kin at 0.70 (its embedding scores kin pairs 0.50 to
0.59, Phase 0b). The measuring run uses `--embeddings=openai-remapped`:
every cosine c becomes 0.6c + 0.4, so the eval's 0.50 sits on production's
0.70 and identical wording still scores 1 (written 2026-12-11, before the
run). The remap also lets the judge see more `same` candidates than
production would; signal counts from this run are not production's.

Expected: one four-persona pipeline, about 450 calls (more pairs reach the
judge), about $1.10; cap 520. No judging: kin in shadow changes no context.

**Gates**, written before the measuring run, read off the kin rows in the
eval report:

1. At least 3 of 4 personas have a kin pair that would bring a signal to
   three evidence.
2. Of all kin pairs, by hand: at least 90% are the same kind of choice (a
   pair that only shares a topic counts against).
3. Every proposed kind is true of both its statements and could not be said
   of another persona (the Barnum check).

### Phase 1C. Signals as choices, the instruction rewritten (spend, added 2026-12-11)

The founder's decision (2026-12-11, after Phase 1K failed): "go" on writing
signals as choices, not events. Phase 1 added one sentence to an instruction
whose older rules pulled the other way, and the older rules won. This phase
rewrites the extraction instruction instead: the statement names the choice
with no occasion, and never claims how often (frequency is what the evidence
count is for), so honesty no longer needs the event in the words. The rules
"one event does not establish a habit" and "restate only when time scope
matches" are replaced, not stacked; an existing statement is now restated
whenever a new occasion shows the same choice. Matching, the judge and
promotion are unchanged.

The eval runs `--embeddings=openai-remapped` (cosine 0.6c + 0.4, restored
from Phase 1K; written before the run): with it the eval's judge floor sits
where production's does for wording at this distance. Signal counts from
this run are still the eval's, not production's.

Expected: one four-persona pipeline, about 390 calls, about $0.90; cap 450.

**Gates**, written before the run. Phase 1's four, unchanged, plus one on
the words:

1. At least 3 of 4 personas have a signal with 3 or more evidence (active).
2. Every active signal, read against each save it cites, is shown by that
   save (checked by hand and quoted in the log). One that is not fails.
3. No active signal could be said of another persona (Barnum, by hand).
   One that could fails.
4. No persona loses a principle it reached in the last dev run (`fresh-a`:
   maren, jiho, ines, rafa each reached at least one).
5. Of every statement written for maren and rafa, at most 1 in 10 names its
   occasion (a proper noun, number or date the choice is not about), by hand.

If all pass, Phase 2 (the thesis gate) runs on this pipeline's contexts,
judged three times.

### Phase 4G. One gathered signal grounds a principle (spend, added 2026-12-12)

The founder's go (2026-12-12), after Phase 1C: signals gathered, but the
principle bar counted distinct signals (three), so gathering three saves
into one signal took principles away. On top of Phase 1C's extraction, the
ordinary principle bar now counts distinct SAVES behind the citing active
signals (`PRINCIPLE_MIN_SAVES` = 3): one active signal is enough. The
top-of-mind appearance, voice and grounding checks are unchanged; the
two-save deed path is unchanged. The writer is told a signal seen in three
or more captures may stand alone.

Expected: one four-persona pipeline (about 380 calls, about $0.80, cap 450)
and three judgings of its contexts (about 255 calls, about $0.75, cap 90
each).

**Gates**, written before the run:

1. At least 3 of 4 personas hold a principle that cites an active signal.
2. Every such principle is shown by the saves behind the signal it cites
   (by hand, quoted in the log), and none is a plan (a course code, a
   figure, a one-off task). One that fails, fails the phase.
3. The thesis gate, read on three judgings: P against raw at least 9 of 12,
   and P against none at least 10 of 12, each in at least 2 of the 3.

If all pass, both changes (Phase 1C and 4G) merge to dev together.

### Phase 2. The thesis gate with the ordinary path open (spend)

The principles goal's Phase 2, unchanged: P beats raw in 9 of 12 and none in
10 of 12. About 84 calls, $0.25.

## Log

- 2026-12-11. Goal written from the audit.
- 2026-12-11. **Phase 0, the baseline** (no spend), every stored live run:

  | Run | Signals | Active | Evidence 1 / 2 / 3 | Marked as one event |
  | --- | --- | --- | --- | --- |
  | choices (12-09) | 72 | 0 | 67 / 5 / 0 | 26% |
  | talk (12-09) | 74 | 0 | 72 / 2 / 0 | 22% |
  | reach, Form R (12-10) | 75 | 1 | 72 / 2 / 1 | 24% |
  | now, Form N (12-10) | 77 | 1 | 75 / 1 / 1 | 25% |
  | save, Form S (12-11) | 90 | 0 | 88 / 2 / 0 | 21% |
  | fake model (plumbing) | 36 | 6 | 22 / 8 / 5 (+1 at 4) | 2% |

  93% to 98% of live signals rest on one save; at most one per run ever
  becomes active. The fake model, which writes general patterns, gathers:
  the matching step works when statements are at a sharable level. The
  "one event" marker (a digit, today, tonight, first time, 오늘, 처음) is
  crude and undercounts: read by hand, most unmarked signals are also single
  events ("Heat off the pass tells me when the plancha is ready"). Phase 1's
  gate 1 is judged against the 0 to 1 active here.
- 2026-12-11. **Phase 1 failed gate 1.** Pipeline `gather` on
  `claude/signals-gather` (373 calls; terra 331,519 / 21,271, sol 126,624 /
  15,290, embedding 8,095; about $0.84, estimate $0.86).
  | Persona | Signals | Evidence 1 / 2 / 3 | Active | Principles |
  | --- | --- | --- | --- | --- |
  | maren | 21 | 19 / 2 / 0 | 0 | 2 |
  | jiho | 20 | 18 / 2 / 0 | 0 | 1 |
  | ines | 19 | 16 / 2 / 1 | 1 | 2 |
  | rafa | 22 | 22 / 0 / 0 | 0 | 3 |
  Gate 1, 3 of 4 personas with an active signal: **1 of 4. Fail.** Gates 2
  to 4 are not judged; Phase 2 is not run.
  What moved: signals at two or more evidence rose from 2 (Form S run) to 7.
  What did not: the wording. maren's "I bought the Whitehall plans before I
  could talk myself out of it" became "I bought the boat plans before I could
  talk myself out of it": the proper noun went, the occasion stayed. The new
  paragraph sits among older rules that pull the other way ("bounded to
  exactly what the evidence says", "one event does not establish a habit",
  restate an existing statement only when certainty and time scope match),
  and the model follows the older, stricter ones.
  **Reading.** A prompt sentence is not enough to change the level a
  statement is written at. The next form, not built: keep extraction as it
  is and let matching compare the kind of choice rather than the wording
  (a second, short "kind" phrase per statement, matched on its own), so
  honesty stays in the statement and gathering happens in the match.
- 2026-12-11. **The instrument does not match production** (no model spend;
  embeddings of 43 statements, under a cent). The eval embeds with OpenAI
  `text-embedding-3-small` (768d); production's thresholds
  (`SIGNAL_MERGE_JUDGE_MIN_COSINE` 0.70, `SIGNAL_MATCH_MIN_COSINE` 0.86) are
  calibrated for `gemini-embedding-001`. Under the eval's model, on the
  `gather` run's own statements:
  | Persona | Pairs | Max cosine | >= 0.70 (judge asked) | >= 0.50 |
  | --- | --- | --- | --- | --- |
  | maren | 210 | 0.77 | 1 | 9 |
  | rafa | 231 | 0.62 | 0 | 5 |
  Pairs a reader would call one pattern sit far below the judge floor: "I
  can just stay without fixing anything" / "I keep fixing things for people
  instead of just being there" 0.53; "I'm interested in beginner sign
  language" / "I'm learning ASL" 0.56. So in the eval the match judge is
  almost never asked and nearly every statement mints. Phase 0's baseline
  and Phase 1's fail describe the eval, not production.
  **Next, blocked:** run gathering on production's embedding (a Gemini key
  for the eval, declined today), or read active-signal counts from
  production. Until then no gathering change ships on this eval's word.
- 2026-12-11. **Phase 0b failed gate 1, and the failure moves the cause.**
  `tools/eval/calibrate-embedding.ts` on the `fresh-a` run (dev extraction):
  200 pairs (each persona's 40 closest by text-embedding-3-small, plus 10
  random below), each put to production's match judge (terra, 200 calls,
  about 80k in / 3k out, about $0.10).
  | | Pairs | same | opposed | independent |
  | --- | --- | --- | --- | --- |
  | 40 closest per persona | 160 | 0 | 0 | 160 |
  | random low | 40 | 0 | 0 | 40 |
  Gate 1, at least 12 `same`: **0. Fail**; no floor can be read, and Phase
  1R does not run. The closest pairs the judge refused:
  - 0.54 ines: "Moving the counter to the left wall at Lupe's would make
    room for two more…" / "I keep thinking the taqueria would fit so many
    more people if the counter…"
  - 0.54 rafa: "I'm interested in a beginner ASL class." / "My ASL instructor
    says I sign like a cook, too fast and all wrist."
  - 0.53 maren: "I can just stay without fixing anything." / "I keep fixing
    things for people instead of just being there with them."
  **Reading.** The embedding mismatch is real, but it is not why signals
  never gather: even pairs handed to the judge are refused, because the
  judge asks whether two statements *mean the same*, and two events never
  do. Lowering any cosine floor would add judge calls and no evidence. The
  bottleneck is what "same signal" means. That is the founder's call (the
  Owner line): today a second save joins a signal only when it restates it;
  the data model needs it to join when it shows the same kind of choice.
  The next form stays the one named after Phase 1 (a short "kind" phrase per
  statement, matched by its own judge question), and it is a change to what
  a signal is, so it waits for the founder.
  Budget: about $0.10; running total in `principles-as-context.md`.
- 2026-12-11. **Phase 1K built, then reworked into shadow** at the
  founder's word, after review found three problems with kin joining live:
  kin evidence would sit under words naming one event, wrong joins are
  silent and unmeasured, and the 0.50 floor was a guess for production's
  embedding. Not yet measured: the eval's OpenAI account has no credits.
- 2026-12-11. **Phase 1K measured: fail.** One four-persona pipeline on
  `--embeddings=openai-remapped`, 376 calls of a cap of 520 (estimate about
  450): terra 166 calls, 333,609 in / 20,976 out; sol 46 calls, 109,640 in /
  12,173 out; about $0.78. Signals 19 / 18 / 20 / 20, active 0 everywhere,
  most evidence 1 everywhere.
  The judge said kin **once** in four people:
  - rafa 0.71: "I'm in week 3 of ASL and learned the sign for “again.”" +
    "My ASL instructor says I sign like a cook, too fast and all wrist." =>
    "I'm learning ASL."
  Gate 1, at least 3 of 4 personas with a kin pair reaching three evidence:
  **0 of 4. Fail.** Gate 2, at least 90% the same kind of choice: **0 of 1**
  (the pair shares a topic, ASL, not a choice). **Fail.** Gate 3: the one
  kind is true of both and is no Barnum line, but it names a topic, so it
  could not stand as a signal either.
  **Reading.** Even with every pair the judge sees widened, the statements
  being compared are events ("week 3 of ASL"), and two events rarely share
  a choice the judge can name. Kin cannot gather what derivation never
  wrote as a choice. The losing code (the kin answer, `signal_kin_shadow`,
  the remap flag) is deleted per the goal rules; PR #608 keeps only this
  record. What is left is upstream: the statements themselves (Phase 1's
  "name the kind of choice" at derivation), which waits for the founder.
  Save reactions in the same run: 65 shown, 10 refused (nothing_left 4,
  anchor_unused 4, anchor 1, banned_word 1); no single cause dominates.
  Budget: about $0.78; running total about $17.14 in
  `principles-as-context.md`.
- 2026-12-11. **Phase 1C: signals as choices. All five gates pass.** One
  four-persona pipeline (`choices`, `--embeddings=openai-remapped`), 368
  calls of a cap of 450 (estimate about 390): terra 161 calls, 336,575 in /
  21,781 out; sol 35 calls, 92,621 in / 11,921 out; about $0.75.
  | Persona | Signals | Most evidence | Active | Principles |
  | --- | --- | --- | --- | --- |
  | maren | 21 | 2 | 0 | 1 |
  | jiho | 17 | 3 | 1 | 1 |
  | ines | 20 | 3 | 1 | 1 |
  | rafa | 19 | 3 | 1 | 1 |
  Gate 1, at least 3 of 4 with an active signal: **3 of 4. Pass** (Phase
  1: 1 of 4; dev: 0 of 4).
  Gate 2, every cited save shows its signal, by hand (saves without text
  matched by date to the fixture's voice notes and links):
  - jiho "끝나지 않는 일 속에서 끝이 보이는 작업에 끌림" <= the walnut side
    table ("오늘 회사 일 중에 끝난 건 하나도 없는데 이건 끝났다"), the
    LEGO-manual link or the Daegu shop voice note ("하루가 끝이 딱
    보이잖아"; either sits in the gap and either shows it), the team lead
    deferring again ("협탁 상판 오일 … 세 번. 끝까지"). Shown.
  - ines "Thinking about how moving the counter could fit more people" <= the
    bus voice note ("the taqueria would fit so many more people if the
    counter…"), the receipt-roll drawing ("counter on the left wall"), the
    tape-measure voice note ("If the counter moves to the left wall we get
    two more four-tops"). Shown.
  - rafa "Interest in kitchen communication through lights, touch, and
    signs" <= three saves without text, from: the deaf pastry chef link
    ("a rail of lights and a tap on the shoulder"), the near miss ("eyes up
    at the pass. Watch hands, not voices"), the rail drawing and the sign for
    "heard". Each candidate shows it. Shown. **Pass.**
  Gate 3, Barnum: each active signal names a thing only that person does
  (finishable handwork against endless office work; the taqueria counter;
  a kitchen run by light and sign). **Pass.**
  Gate 4, no persona loses its principle: each still reaches one (`fresh-a`
  reached two each; the count fell from 8 to 4). **Pass as written**; the
  fall is read in the thesis gate.
  Gate 5, occasion in the words, maren and rafa, by hand: maren 0 of 21;
  rafa 2 of 19 ("Fixing the fire order tomorrow", "Circling the summer
  menu"; "Joel's attempts at signing" is allowed: Joel is who the choice is
  about). 2 of 40. **Pass.**
  What the statements now read like: "Starting before I can talk myself out
  of it", "Just staying instead of fixing anything", "Returning to a first
  line after deleting it". What still reads as a topic: "Interest in …"
  (10 of 77 across the four). What did not gather: maren's two "fixing vs
  staying" lines ("Fixing things for people instead of just being there with
  them", "Just staying instead of fixing anything") still mint apart.
  Principles: maren "Just stay with people, like holding a baby in the
  rocking chair, rather than fixing anything"; jiho "도마나 협탁처럼 쓸
  물건을 내 손으로 끝까지 만든다"; ines "When catering brings in more gross
  receipts, set aside more for tía's quarterly taxes" (a recurring rule, not
  her counter); rafa "Make communication visible, teaching the line the sign
  for "heard" and asking Joel for texts".
  Running total about $17.89.
- 2026-12-11. **Phase 2 on Phase 1C's contexts: fail, worse than dev.** The
  `choices` contexts judged three times (85 + 84 + 84 calls; about $0.74;
  estimate $0.75):
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 0 / 12 / 0 | 6 / 0 / 6 |
  | 2 | 2 / 10 / 0 | 7 / 0 / 5 |
  | 3 | 0 / 11 / 1 | 6 / 0 / 6 |
  Dev's `fresh-a` on the same instrument: 9 / 6 / 8 against raw, 10+ of 12
  against none in all three. **Fail on both halves.** The judge's reasons
  are coherent, not broken: with one principle each, raw saves cut to the
  same short length carry more (maren's midwifery move beats "just stay").
  **Why principles shrank, read from the run** (no spend): principle
  candidates fell from 8 to 5 (distillations 13 to 8); one more was refused
  by grounding (ines "Work out new layouts for Lupe's dining room…", a
  plan). The gathered signals did not feed the ordinary principle path,
  which needs three distinct signals (`PRINCIPLE_MIN_SIGNALS`); each person
  has one signal on three saves, so only the two-save deed path writes
  principles, and it now finds fewer pairs, because saves that used to be
  separate signals have joined one.
  **Reading.** Layer 2 now does what it was asked: saves gather into
  choices. Layer 4 still counts signals, not saves, so gathering takes
  principles away instead of adding them. The extraction change is not
  merged (it would cut principles in production too). The next form is
  at layer 4: let one active signal (three saves, the choice already named)
  stand as the ground of a principle, beside the deed path. That changes
  what a principle rests on, so it is the founder's call.
  Running total about $18.63 of $30.
- 2026-12-12. **Correction: the Phase 2 entry on 1C above is void.** Its
  three judgings, and the first three of Phase 4G below, ran without
  `--form=talk`, so P was the principles document alone against raw saves,
  not what Talk reads (principles, the reading and the retrieved saves).
  Every thesis judging in `principles-as-context.md` used `--form=talk`. A
  control proves the form, not the principles, made the collapse: `fresh-a`'s
  own stored contexts, judged the same wrong way today, scored 1 / 10 / 1
  against raw (84 calls, about $0.25), where on `--form=talk` they scored
  9 / 6 / 8. Also corrected: `fresh-a` ran at `bb19ffb`, on
  `claude/reaching-principles`, whose principle writer carries Form N
  ("what they reach for now"); its log calls that dev's code. The baseline
  is Form N's, not dev's.
- 2026-12-12. **Phase 2 on 1C, judged on `--form=talk`: incomplete.**
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 9 / 2 / 1 | 12 / 0 / 0 |
  | 2 | 3 / 1 / 1 of 5 judged | 5 / 0 / 0 of 5 judged |
  | 3 | none judged | none judged |
  Judgings 2 and 3 hit HTTP 429: the OpenAI account ran out of credits
  ("You have no credits remaining"). One valid judging passes both halves;
  the rule needs two of three, so 1C's thesis gate is **not yet decided**.
  Two more complete judgings decide it (about 170 calls, about $0.50).
- 2026-12-12. **Phase 4G: fail.** Pipeline `gathered` (380 calls of a cap
  of 450: terra 168 calls, 337,739 in / 21,640 out; sol 40 calls, 113,064 in
  / 14,346 out; about $0.82).
  | Persona | Signals | Most evidence | Active | Principles |
  | --- | --- | --- | --- | --- |
  | maren | 21 | 2 | 0 | 2 |
  | jiho | 17 | 2 | 0 | 1 |
  | ines | 20 | 3 | 1 | 2 |
  | rafa | 19 | 3 | 1 | 1 |
  Gate 1, at least 3 of 4 holding a principle on an active signal: **1 of 4
  (rafa). Fail.** ines's active signal ("Saving the look of tile in low
  sunlight") was cited by no candidate. Gathering itself was 2 of 4 this run
  (1C's run: 3 of 4), so one run of the pipeline moves it by a person.
  Gate 2: rafa "Use your hands to communicate, with signs like “again” and
  “heard, chef.”" rests on the ASL week 3 note ("Say it again with my
  hands") and the rail drawing ("I taught the line the sign for heard"):
  shown, not a plan. Pass.
  Gate 3 on `--form=talk` (84 + 84 + 84 calls; about $0.74):
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 6 / 3 / 3 | 11 / 0 / 1 |
  | 2 | 6 / 4 / 2 | 11 / 1 / 0 |
  | 3 | 6 / 2 / 4 | 11 / 0 / 1 |
  Against raw, 6 in all three: **fail**; against none: pass.
  **Reading.** Letting one gathered signal ground a principle did not make
  better principles: only one person's principle came from a gathered
  signal, and the score against raw sits at 6, under both 1C's one valid
  judging (9) and the Form N baseline (9 / 6 / 8). The 4G code is not merged.
  Spend this round: 4G pipeline $0.82, void judgings $0.74, control $0.25,
  `--form=talk` judgings $1.09 (four complete, two cut short). Running total
  about $21.53 of $30.
- 2026-12-12. **Phase 2 on 1C, decided on `--form=talk`: fail.** With credit
  restored, two complete judgings of the same contexts
  (`choices-2026-12-11T07-26-04-101Z.json`, personas maren, jiho, rafa, ines;
  84 calls each: terra 36 calls, 10,361 in / 4,820 and 4,971 out; sol 48
  calls, 84,392 and 84,774 in / 3,937 and 4,246 out; about $0.50):
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 (`choices-talk1`) | 9 / 2 / 1 | 12 / 0 / 0 |
  | 4 (`choices-talk6`) | 6 / 4 / 2 | 11 / 1 / 0 |
  | 5 (`choices-talk7`) | 6 / 3 / 3 | 10 / 1 / 1 |
  Against raw, 9 needed in two of three: reached once. **Fail.** Against
  none: pass in all three. The cut-short judgings 2 and 3 are not counted.
  A judging labelled `choices-talk4` is void: it ran without `--personas`, so
  it rebuilt four other people's pipelines and hit its 120-call cap after 6
  of 24 comparisons (120 calls: terra 54, 84,775 in / 8,643 out; sol 25,
  39,364 in / 2,483 out; about $0.23). `choices-talk5` was stopped before it
  judged anything.
  **Reading.** Writing signals as choices does what Phase 1C asked of it:
  saves gather into signals. But one principle per person, built on them,
  is not better context than the same length of raw saves (6 of 12 twice,
  as with 4G and as with Form N's 6 in its middle judging). The 1C code stays
  on `claude/signals-as-choices`, not merged. Spend this round about $0.73;
  running total about $22.26 of $30.
