# Goal: your principles are the best context you can give

Status: Phase 7d fails its gate (2026-12-14): inside Talk, the portrait in place of principles beat the retrieved saves alone 6 / 9 / 7 of 12 (needs 9 in 2 of 3). Phase 7c passes: a portrait of at most seven lines, written once from a year of saves, beats the newest raw saves at the same length 11 / 10 / 9 and nothing 12 / 12 / 12, the first form to pass. So the portrait is the better compact context to hand over; inside Talk, retrieval already carries what it adds. Phase 8 (real people) is the founder's to run. About $33.18 of $35 spent.
Branch: `claude/eager-dirac-1qwobd`
Owner: the founder decides what counts as "more me" and says yes to each new surface; Claude builds and measures.
Follows: `wow-insights.md` (its personas, judge and runner are reused here), `ambition-reading.md` (superseded in spirit: the founder, 2026-12-09, "ambition is just a different way of saying principle").

## Why

The founder's thesis (2026-12-09): ambition can be quantified as data, and
ambition used as context is the best personal context you can give. Ambition
and principle are one word for one thing; the product never shows a separate
"ambition" or a "lived / reaching" label.

Two halves, both unproven:

1. **The context claim.** Nothing has ever shown that an AI answers a person
   better with their principles than with their raw saves, or than with
   nothing. Every principle change so far shipped on whether the principle
   *reads* well, never on whether it *helps*. If the claim is false, the
   product's centre is wrong, and that is the thing to learn first.
2. **The first place you save.** The founder's answer on where people save
   today (2026-12-09): screenshots, inside AI chats, notes and messages to
   self, app bookmarks. WAKA wins only if saving there is easier than saving
   where they already are.

## The promise

> A principle earns its place by making an answer more yours.

Done means: one command measures, on people whose hidden truths are known,
whether an answer built on their principles beats one built on the same
budget of their raw saves; the number passes the gate; the principles then
leave WAKA in one press (Copy my context) and steer Talk; and saving from an
AI chat or a screenshot takes one move.

## Budget

The founder approved up to **$10** of model calls for this goal (2026-12-09).
Every paid phase states its expected calls and cost before it runs, and runs
under `--max-calls`. Cost is computed from the token counts the provider
reports (`[model-usage]` lines) at the provider's published price on the day
of the run, and written below. A phase that overruns its estimate by more
than double stops.

| Phase | Calls | Tokens in / out | Cost | Running total |
| --- | --- | --- | --- | --- |
| 1 | 180 (terra 154, sol 26) | terra 298,448 / 19,887; sol 57,162 / 9,810 | $0.61 (terra $0.40 at $1/$5, sol $0.21 at $2/$10 per million) | $0.61 |
| 1, diagnosis | 46 (terra 37, sol 9) | terra 70,430 / 4,188; sol 20,472 / 3,120 | $0.16 | $0.77 |
| 1b | 179 (terra 155, sol 24) | terra 300,126 / 19,777; sol 47,349 / 7,102 | $0.57 | $1.34 |
| 1b, meaning-matched | 300 (terra 152, sol 18, embedding 130) | terra 315,608 / 20,024; sol 29,764 / 4,747; embedding 7,528 | $0.52 | $1.86 |
| 1b, third | 183 (terra 155, sol 28) | terra 301,834 / 20,140; sol 64,984 / 10,706 | $0.64 | $2.50 |
| 1b, did-pattern | 300 (terra 145, sol 22, embedding 133) | terra 299,895 / 18,969; sol 50,676 / 8,604; embedding 7,329 | $0.58 | $3.08 |
| 1b, rafa alone | 90 (terra 43, sol 7, embedding 40) | terra 92,967 / 5,410; sol 15,495 / 1,993; embedding 1,884 | $0.17 | $3.25 |
| 2 | 63 (terra 27, sol 36) | terra 10,368 / 3,525; sol 62,096 / 2,880 | $0.18 | $3.43 |
| Form A | 63 (terra 27, sol 36) | terra 19,563 / 3,815; sol 63,092 / 2,971 | $0.19 | $3.62 |
| Deeds pipeline | 327 (terra 156, sol 24, embedding 147) | terra 327,592 / 20,230; sol 51,687 / 8,586; embedding 7,896 | $0.62 | $4.24 |
| Writer replay | 18 (terra 9, sol 9) | terra 34,122 / 849; sol 34,122 / 2,554 | $0.13 | $4.37 |
| Strong writer, pipeline + 2 + Form A | 362 (terra 168, sol 57, embedding 137) | terra 308,982 / 20,810; sol 112,015 / 11,998; embedding 7,682 | $0.75 | $5.12 |
| Grounded deeds, pipeline + 2 | 373 (terra 168, sol 58, embedding 147) | terra 319,882 / 22,973; sol 122,967 / 13,510; embedding 7,852 | $0.82 | $5.94 |
| Form A on grounded deeds | 42 (terra 18, sol 24) | terra 14,094 / 2,386; sol 38,210 / 2,361 | $0.13 | $6.07 |
| Wording replay | 6 (sol) | sol 21,741 / 1,784 | $0.06 | $6.13 |
| Choices pipeline | 341 (terra 151, sol 42, embedding 148) | terra 313,259 / 20,619; sol 104,622 / 14,002 | $0.77 | $6.90 |
| Criticized-choice replay | 3 (sol) | sol 9,405 / 216 | $0.02 | $6.92 |
| Choices, Phase 2 | 63 (terra 27, sol 36) | terra 12,738 / 3,643; sol 62,436 / 3,289 | $0.19 | $7.11 |
| Choices, Form A | 63 (terra 27, sol 36) | terra 19,998 / 3,822; sol 63,240 / 3,221 | $0.20 | $7.31 |
| Lost to a container restart: Form T (nearly done) and the first `talk` pipeline (157 model calls) | about 220 | estimated from call counts | about $0.83 | about $8.14 |
| `talk` pipeline (all fixes) | 365 (terra 155, sol 49, embedding 161) | terra 317,997 / 20,930; sol 125,208 / 15,813 | $0.83 | about $8.97 |
| `talk` judged | 84 (terra 36, sol 48) | terra 11,459 / 4,949; sol 84,706 / 4,355 | $0.25 | about $9.22 |
| Form R pipeline, first try (every request failed before reaching the provider: Node's fetch ignored the proxy) | 316 attempted, 0 delivered | 0 / 0 | $0 | about $9.22 |
| Form R pipeline (`reach`) | 376 (terra 162, sol 51, embedding 163) | terra 319,041 / 21,469; sol 134,437 / 14,360; embedding 8,262 | $0.84 | about $10.06 |
| Form R judged (`reach-judged`) | 84 (terra 36, sol 48) | terra 11,678 / 4,890; sol 84,546 / 4,293 | $0.25 | about $10.31 |
| Form N pipeline (`now`) | 384 (terra 165, sol 55, embedding 164) | terra 321,224 / 21,594; sol 145,148 / 14,005 | $0.86 | about $11.17 |
| Form N judged (`now-judged`) | 84 (terra 36, sol 48) | terra 11,849 / 4,952; sol 84,760 / 3,726 | $0.25 | about $11.42 |
| Form S pipeline (`save`) | 372 (terra 156, sol 39, embedding 177) | terra 324,866 / 20,632; sol 109,864 / 11,794; embedding 8,533 | $0.77 | about $12.19 |
| Form S judged (`save-judged`) | 63 (terra 27, sol 36) | terra 7,775 / 3,709; sol 60,142 / 3,242 | $0.18 | about $12.37 |
| Form N re-judged twice (`now-rejudge2`, `now-rejudge3`) | 163 (terra 71, sol 92) | terra 23,445 / 9,563; sol 162,162 / 7,884 | $0.47 | about $12.84 |
| Signals that gather, Phase 1 pipeline (`gather`) | 373 (terra 155, sol 48, embedding 170) | terra 331,519 / 21,271; sol 126,624 / 15,290; embedding 8,095 | $0.84 | about $13.68 |
| Signals that gather, Phase 0b calibration (judge labels) | 200 (terra) | about 80k in / 3k out | $0.10 | about $13.78 |
| Fresh Form N, run a: pipeline and three judgings (`fresh-a`) | 360 + 3 × 84 | from each log's token line | $1.55 | about $15.33 |
| Fresh Form N, run b (`fresh-b`): void, the OpenAI account ran out of credits mid-pipeline | 377 + 74 | from each log's token line | $0.68 | about $16.01 |
| Principles, not plans: grounding replay | 108 (sol) | 136,800 / 7,366 | $0.35 | about $16.36 |
| Signals that gather, Phase 1K kin in shadow (`kin-shadow`) | 376 (terra 166, sol 46) | terra 333,609 / 20,976; sol 109,640 / 12,173 | $0.78 | about $17.14 |
| Signals that gather, Phase 1C pipeline (`choices`) | 368 (terra 161, sol 35) | terra 336,575 / 21,781; sol 92,621 / 11,921 | $0.75 | about $17.89 |
| Signals that gather, Phase 2 on 1C, judged three times (void: wrong form, see signals-that-gather log) | 253 (terra 108, sol 145) | terra 42,129 / 13,988; sol 251,244 / 12,308 | $0.74 | about $18.63 |
| Signals that gather, Phase 4G pipeline (`gathered`) | 380 (terra 168, sol 40) | terra 337,739 / 21,640; sol 113,064 / 14,346 | $0.82 | about $19.45 |
| Phase 4G judged three times without `--form=talk` (void) | 254 (terra 109, sol 145) | terra 48,474 / 14,610; sol 252,546 / 11,591 | $0.74 | about $20.19 |
| Control: `fresh-a` contexts judged without `--form=talk` | 84 (terra 36, sol 48) | terra 18,516 / 4,884; sol 84,636 / 3,793 | $0.25 | about $20.44 |
| `--form=talk` judgings: 4G three times, 1C three times (two cut short: no credits) | 430 | from each log's token line | $1.09 | about $21.53 |
| 1C decided: two `--form=talk` judgings, plus one void (no `--personas`) | 288 (terra 126, sol 121) | from each log's token line | $0.73 | about $22.26 |
| Phase 7 pipeline: a year of saves, four personas | 1,049 (terra 552, sol 44, rest embeddings) | terra 1,245,508 / 56,214; sol 129,282 / 16,336 | $1.95 | about $24.21 |
| Phase 7: three `--form=talk` judgings | 252 (terra 108, sol 144) | terra 43,197 / 14,795; sol 678,600 / 13,171 | $1.59 | about $25.80 |
| Phase 7b pipeline: the stronger writer, a year of saves | 1,060 (terra 556, sol 43, rest embeddings) | terra 1,252,045 / 56,697; sol 131,268 / 14,235 | $1.94 | about $27.74 |
| Phase 7b: three `--form=talk` judgings and one alone | 336 (terra 144, sol 192) | terra 58,677 / 19,616; sol 903,406 / 17,899 | $2.14 | about $29.88 |
| Phase 7c: three `--form=portrait` judgings | 264 (terra 120, sol 144) | terra 80,622 / 16,540; sol 677,910 / 11,354 | $1.63 | about $31.51 |
| Phase 7d: three `--form=talk-portrait` judgings | 264 (terra 120, sol 144) | terra 95,869 / 17,933; sol 680,226 / 12,327 | $1.67 | about $33.18 |

## Phases

### Phase 0. Measure context (no spend)

`pnpm eval:context` runs each persona in
`packages/api/test/fixtures/wow-personas` through the production path
(`tools/eval/pipeline.ts`), then `refreshPrinciplesForProfile`, then builds
three contexts for each of the persona's decision questions:

- **P**: the persona's principles as `principles.md` renders them
  (`renderPrinciplesMarkdown`, exemplar saves included).
- **R**: the persona's newest saves, in their own words, cut to the same
  number of characters as P. Equal budget, so P cannot win by being longer.
- **N**: no context.

An answerer writes one reply per context. A blind judge, given the persona's
hidden truths and every save, compares P with R and P with N, each pair twice
with the order swapped. A pair counts as a win only if both orders agree;
otherwise it is a tie. A persona with no principle is reported, not dropped
silently, and counts as no win.

Each persona carries two or three decision questions
(`context-questions.ts`), the kind a person brings to an AI: an offer, a
move, a purchase, a project. A question never states a hidden truth.

Done when: fake mode runs end to end for all personas, deterministic, with no
network; the budget equaliser, the blind order and the tally are unit-tested;
the report shows P, R and N for every question.

### Phase 1. The live pipeline, once (spend)

The deferred live check of the save pipeline (stance, time axis, twins), and
the principles the context test needs, from one live run on four personas
(`maren`, `jiho`, `rafa`, `ines`: two languages, four lives).

Expected: about 70 calls a persona, 280 in all, cap 350.

Done when: every one of the four reaches at least one principle; no stage
fails; the save-stance gate records a stance on at least 80% of saves with
three or more of the person's own words.

### Phase 1b. Principles are reachable (spend; added 2026-12-09 after Phase 1 failed)

Phase 1 found that the first-principle rule asks for a stated default and
abstains otherwise, and people mostly save what they did or admire. The
stance each save now carries (did / means / admires, gated to the person's
own words) goes to the first-principle writer beside the excerpt, and the
rule says two independent excerpts marked did or means that show the same
kind of choice establish a default; admires alone never does. Phase 1's own
criteria are unchanged: this is a new phase with its own gate.

Expected: the Phase 1 run again, about 180 calls, $0.65; cap 350.

**Gate**, written before the run: at least 3 of the 4 Phase 1 personas
reach a principle live, and each principle, read against the saves it
cites, says something those saves show the person chose (checked by hand
and quoted in the log). Below either: halt.

### Phase 2. The thesis gate (spend)

On the Phase 1 personas, live answerer and judge.

Expected: per question three answers and eight judgements; 4 personas × 3
questions = 132 calls, cap 160.

**Gate.** Of the 12 P-versus-R comparisons, P wins at least 9 (ties count
against). Of the 12 P-versus-N comparisons, P wins at least 10. Below either:
the goal **halts** here, with the numbers, and the next work is to find what
form of principle does help (principles with raw saves beside them;
principles with their passed-over option; principles in the person's own
words only), not to build surfaces on an unproven centre.

### Phase 3. Copy my context

One press, in You's menu, puts the person's principles with their best
example saves (did-first) on the clipboard, in the shape `principles.md`
already serves, with a one-line preface for the AI reading it.

Gate before building: **the founder's design yes** on where it lives and
what it says. Done when: a test presses it (Law 8) and reads the clipboard;
the copied text holds no save marked private and no numeral the person did
not write.

### Phase 4. Talk decides from your principles

Talk puts principles first in its context (`conversation-context.ts`
already reads up to ten), and when a message is a decision it answers from
the principle that bears on it, naming it in plain words.

Gate before building: **the founder's design yes** on "Deciding something?".
Done when: the Phase 2 harness, run through Talk's own context builder on the
Phase 1 personas, scores no lower than P did in Phase 2 (spend: about 40
calls).

### Phase 5. Save where you already are

In the order of the founder's answer:

1. **Inside AI chats**: a shared chat (text or a share link) saves only the
   person's own lines, with the AI's reply kept as context, never as their
   words.
2. **Screenshots**: several at once, their words read.
3. **Bookmarks**: the share target takes a link from any app (exists; one
   press since 2026-12).
4. **Notes to self**: paste many at once, each its own save.

Done when: each path is built, pressed by a test, and the weekly seen report
counts saves by where they came from, so the next gate (does the share of
saves arriving from outside WAKA rise?) has a baseline.

### Phase 6. The shadow work speaks

Each one turns on only past its own gate, and only if the Phase 2 harness
does not drop:

- **Hidden twins**: the founder labels at least 20 pairs; at least 60% seen.
- **What a save is to you** (did / means / admires) feeds principle-making:
  principles whose evidence the person did rank first.
- **The no's**: a no paired with a kept yes supplies the "over Y" of a
  principle.

### Phase 7. A year of saves (spend; added 2026-12-12)

The founder's go (2026-12-12), after both recipes of the signals goal failed:
test the case principles exist for. With about twenty saves a person, the
saves Talk retrieves already hold most of the person, and principles only
repeat them. A real person who has used WAKA for a year has hundreds of
saves, most of them ordinary life; retrieval must then find them among
groceries and recipes, and a principle is the person said in one line.

What changes: only the history. Four personas (maren, jiho, ines, rafa)
each gain 45 saves over the following nine months
(`packages/api/test/fixtures/wow-personas/long-history/`): about 32 ordinary
life, about 13 that show the same truths again in new situations, none that
adds a truth or decides a context question. Dev's own pipeline and principle
code, `--embeddings=openai-remapped`, `--history=long`, judged on
`--form=talk` exactly as before. No product code changes.

Expected, from the 1C run (76 saves, 368 calls, $0.75) and the talk
judgings (84 calls, about $0.25 each, the judge reading every save):

- Pipeline: about 255 saves, about 1,250 calls, about $2.80. Cap 1,500 calls.
- Three `--form=talk` judgings: 84 calls each; the judge reads three times as
  many saves, so about $0.55 each, $1.65 in all. Cap 120 calls each.
- In all about $4.45; the goal's running total would reach about $26.70 of
  $30. Stop if the running total would pass $29, or any run passes twice its
  estimate.

**Gates**, written before the run:

1. **Instrument.** At least 3 of 4 personas hold a principle after the
   pipeline. Fewer: the comparison is void, not a verdict on principles, and
   is recorded as such.
2. **Thesis, a year in** (the same bar as Phase 2, on `--form=talk`): P beats
   raw at least 9 of 12 AND P beats nothing at least 10 of 12, each in at
   least 2 of 3 judgings. Pass: principles are the better context once a
   person has a year of saves, and Phase 4 (Talk decides from your
   principles) is open. Fail: principles are not better context than
   retrieved saves even a year in, and their worth is to be shown to the
   person (the founder's own "that's me" check), not as machine context.

The short-history numbers on these four personas, for reading the result
beside: Form N 9 / 6 / 8 against raw; 1C 9 / 6 / 6; 4G 6 / 6 / 6.

### Phase 7b. The writer refuses duties and settled traits (spend; added 2026-12-13)

From `docs/craft/stronger-principles.md`: two of the five causes of loss are
in the writer's own wording (a duty carried for others written as a
principle; a choice still being learned written as settled). Branch
`claude/stronger-principles` adds both rules to the distill instructions.
Everything else exactly as Phase 7: the same year of saves, the same flags.

Expected: pipeline about 1,050 calls, about $1.95 (cap 1,500); three
`--form=talk` judgings, 84 calls and about $0.53 each (cap 120). Then, only
if the running total is under $29.50, one judging with no `--form` (the
principles page alone against raw at the same length; cap 84). The goal's
budget is spent with this phase.

**Gates**, written before the run:

1. **Instrument.** At least 3 of 4 personas hold a principle.
2. **The rule holds.** Read by hand: no principle is a duty carried for
   others, and none states as settled a choice the cited saves show still
   new.
3. **Thesis, a year in.** As Phase 7: P beats raw at least 9 of 12 AND
   beats nothing at least 10 of 12, each in at least 2 of 3 judgings. Pass:
   the writer change merges to dev. Fail with gate 2 passing: the change
   still merges only if it does not lower P against raw below Phase 7
   (5 / 7 / 5), since it removes a known harm; otherwise it is not merged.

### Phase 7c. A portrait in a few lines (spend; added 2026-12-14)

The founder's aim, in their words: "reading raw saves takes too much time,
too much compute… a few lines of principles should be more efficient." The
efficiency test is the few lines alone against the same length of raw saves.
From the judge's reasons (`docs/craft/stronger-principles.md`), a
**portrait**: at most seven lines, under 800 characters, written once from
every save (never the truths), covering every recurring thread, where each
is heading, both sides of a tension, no duty taken for a want. Eval-only
(`--form=portrait`); no product code. Each judging writes its own portrait,
so the three judgings also show how steady the writer is.

Expected: per judging, 4 portrait calls and 84 answer and judge calls
(cap 92), about $0.57; three judgings about $1.70. Running total about
$31.60 of $35.

**Gate**, written before the run: the portrait alone beats the newest raw
saves at the same length at least 9 of 12, and beats nothing at least 10 of
12, each in at least 2 of 3 judgings. For reading beside it: the principles
page alone, a year in, 5 / 6 / 1 (Phase 7b). Pass: a few lines can stand in
for a year of saves, and a portrait layer is worth building (the founder's
call). Fail: the lines lose to raw at equal length, and what to try is in
the judge's reasons, logged here.

### Phase 7d. The portrait inside Talk (spend; added 2026-12-14)

Phase 7c's opponent was the newest saves. Talk does better than that: it
retrieves the saves that bear on each question, and against those,
principles only ever reached 6 / 6 / 6 (Phase 7b). `--form=talk-portrait`
puts the portrait where Talk's principles were (top of mind and retrieved
saves unchanged, the same length budget), against the same retrieved saves
alone at that length. Each judging writes its own portraits.

Expected: as Phase 7c, about $0.57 a judging, $1.70 for three (cap 92
each); running total about $33.20 of $35.

**Gate**, written before the run: P beats the retrieved saves alone at
least 9 of 12 and beats nothing at least 10 of 12, each in at least 2 of 3
judgings. Pass: Talk should read the portrait rather than the principles,
and Phase 4 opens with a portrait layer (the founder's call). Fail: the
portrait is the better compact context to hand over, but inside Talk the
retrieved saves already carry what it adds.

### Phase 8. Real people say whether their principles are true (no spend; founder-run)

The model judge reads truths a writer invented; whether a principle lands as
"that's me" can only be said by the person it is about. Nothing needs
building: a principle already takes **True / Partly / Not true** in the app,
and `packages/api/scripts/weekly-seen-report.ts` counts those verdicts
("Verdicts on what WAKA said", row `principle`).

Protocol, run by the founder:

1. Recruit 5 to 8 people who are not on the team and do not know how
   principles are made. Each saves anything that moves them, as they
   would, for two weeks. No coaching on what to save.
2. When a person has at least one principle, they open it and mark each
   principle True, Partly or Not true, alone, without being told what a good
   one looks like.
3. Then one spoken question, its answer written down word for word: "If an
   AI you use read only this page, would it know you better than if it read
   your saves?"
4. Read the week with
   `DB_CONNECTION_URL=<read-only production url> npx tsx packages/api/scripts/weekly-seen-report.ts --to <day after the last verdict>`
   and log the `principle` row and every spoken answer here.

**Gate**, written before any verdict: at least 5 people reach a principle
and mark it. Of their principle verdicts, at least 60% True and at most 20%
Not true. Below either: principles do not yet land as the person, whatever
the model judge says, and that is the first thing to fix. Fewer than 5
people reaching a principle in two weeks is its own finding (principles come
too slowly to matter) and is logged as such.

## Log

- 2026-12-09. Goal written. Already built before it: `principles.md` with
  exemplars (did-first since 16699ca), the save stance in shadow (47d5bfc),
  the no's counted beside a kept yes in the weekly report (4e5356e), the
  persona eval (`pnpm eval:wow`). No model key is in this session's
  environment; the first paid phase asks for one.
- 2026-12-09. **Phase 0 passed.** `pnpm eval:context` (fake) ran all 8
  personas end to end with no network: 4 of 8 reached a principle with the
  fake model (hana, teo, ines, seoyeon); the other 4 are reported and count
  against P. Fake tally, plumbing only and not a result: P against raw 0
  wins of 24, against none 3 of 24. `context-eval.test.ts`: 8 cases pass
  (equal budget, both-order wins, the 9-of-12 and 10-of-12 gate, a missing
  persona counting against P, questions in the persona's language naming no
  truth marker; the last caught "taqueria" in ines's third question, which
  now says "her restaurant"). The pipeline gained an optional save-reaction
  step so Phase 1 can read the stance live; eval:wow does not use it.
- 2026-12-09. **Phase 1 failed its gate.** Live, `--personas=maren,jiho,rafa,ines
  --stop-after=pipeline --max-calls=350`: 180 calls (estimate 280), $0.61.
  Criterion 1, every persona reaches a principle: **0 of 4** (each
  `principles: no_candidates, minted 0`; the cheap material gate passed, so
  distillation ran and nothing survived). Criterion 2, no stage fails: one
  derivation timed out (maren S10, `ModelRequestTimeoutError` after 25 s).
  Criterion 3, a stance on 80% of lines: **62 of 62** reactions recorded one
  (maren 16/16, jiho 14/14, ines 15/15, rafa 17/17). Derivation found no
  candidates on 8 to 11 saves per persona; 3 to 5 lines per persona were
  refused by the copy rules. Verdict: **fail**. Phase 2 is not run: with no
  principles there is no P to compare.
- 2026-12-09. **Why, from one verbose rerun of maren** (46 calls, $0.16):
  the refresh took the *first principle* path (`mode: first`), not the
  ordinary one, with 11 signals and 8 save excerpts, and the model
  **proposed 0 candidates**: nothing refused, nothing repaired, nothing
  dropped (`proposed 0, refusedFirstPass 0, dropped 0`). So two things stand
  between months of saves and a principle. (1) The ordinary path, which needs
  three or more cited signals with standing, was not available: derivation
  found no candidates on 6 to 11 saves a persona, so signals stay thin.
  (2) The first-principle rule (`FIRST_PRINCIPLE_DISTILL_RULE`,
  `src/queue/gemini.ts`) asks for "one practical default ... the next time
  the supported situation comes up" and to abstain otherwise. These personas'
  saves are reflective (a hull, a ferry, a recipe ratio), not stated
  defaults, and the model abstains, as instructed.

  **What this means for the thesis:** it is not yet testable, and that is
  itself the finding. A person with 17 to 22 saves over four to six months
  gets no principle at all, so "your principles are the best context" cannot
  serve them. The recommended next phase (not run; it changes the plan, so
  it waits for the founder): **1b, principles are reachable**: let the
  first principle be distilled from what the person did and means (the save
  stance, now recorded on 62 of 62 lines) as well as from stated defaults,
  and measure. Gate: at least 3 of 4 personas reach a principle live, with
  no principle failing grounding. About 4 personas × 45 calls, $0.70 a try.
  Then Phase 2 as written.
- 2026-12-09. **Phase 5, three of four doors** (no spend). (1) AI chats:
  a pasted or shared chat keeps the person's lines as theirs and the AI's
  as a quote (`ai-chat-share.ts`); the save stance reads only the person's
  lines (`unquoted`, `save-reaction-material.ts`). Pressed by
  `ai-chat-share.test.ts` and `compose-page.test.tsx`. (2) Screenshots:
  several at once already came in, one save each, with their words read
  (`day-one-import.ts`, `image-words.ts`). (4) Notes to self: a picked .txt
  or .md now comes in as its words, one save per note, spending no upload
  budget (`day-one-import-queue.test.ts`). The weekly seen report now counts
  saves by what arrived (agent, AI chat, screenshot, link, file, words) and
  the share from outside WAKA (`seen-evaluation.db.test.ts`). Two honest
  limits: no save records its door, so the count reads shape, and a note
  to self counts as "words"; and after day one the Files door lives only in
  the notepad, where files join one note. Since then the door is recorded (`inspirations.arrived_via`,
  migration 0109: share, import, chat) and the weekly report counts it
  beside the shape. A lasting Files door is the next Phase 5 step; it is a
  new control, so it waits for a design yes.
- 2026-12-09. **Phase 1b, live** (179 calls, $0.57; report
  `work/context-eval/phase1b-2026-12-09T18-12-45-671Z.md`). The first
  principle may now stand on two independent saves of what the person did
  or means (the save stance reaches the writer; the rule names it). Result:
  **1 of 4** personas reached a principle (gate: 3 of 4). **Fail.**
  The one, checked by hand against its saves: jiho, held, "도마나 반찬
  진열대 같은 건 내 손으로 만들어 보기", resting on the walnut side-dish
  display they asked to have drawn so they could build it ("내가 만들
  거다") and the crooked first cutting board finished by hand. Both are
  saves of things they did, independent and specific: grounded. maren,
  ines and rafa: the writer proposed nothing (ines had 16 signals and 6
  stanced saves). Stances were recorded on every reaction line again (66
  of 66). Not yet known: what the writer was handed (this run predates the
  capture). Next, within the phase: the same run with embeddings matched by
  meaning (`--embeddings=openai`); the eval had matched saves into signals
  by hashed words, which may starve signals of evidence and so starve the
  ordinary three-signal path. About $0.60.
- 2026-12-09. **Phase 1b, second try: signals matched by meaning** (300
  calls, $0.52; `work/context-eval/phase1b-embed-2026-12-09T18-27-06-311Z.md`).
  **2 of 4** (jiho, ines); rafa ran out of the call cap (embeddings count)
  before its refresh. Hand checks: jiho, held, "협탁이나 반찬 진열대를 만들
  때 호두나무로 직접 만들어 본다", on the walnut display for their mother's
  shop and the walnut side-table joint that finally clicked: two saves of
  what they did, grounded. ines, held, "When gross receipts are up, set
  aside more for quarterly taxes", on one save in her words ("being busy
  isn't bad... it just means set aside more"): grounded, but thin, a
  bookkeeping rule rather than what she reaches for.
  **The hypothesis is refuted:** matched by meaning, signals still end with
  at most one or two pieces of evidence and none active (maren 12 signals,
  most evidence 1). Each save mints its own near-paraphrase of itself, so
  no signal reaches three and the ordinary path never opens, however saves
  are matched. That is a structural finding about the signal layer, for the
  founder: on 17 to 21 saves, "a signal promotes at 3 evidence" does not
  happen.
  **What the run showed instead, and fixed (no spend):** every voice note
  and every save with nothing typed yielded no signal, because (1) signal
  extraction called a voice note "a recording they saved", someone else's
  views, and (2) a save with nothing typed could never be a first-principle
  origin. A voice note is now the person's own words in extraction, the
  stance and the principle origins (commits "A voice note the person
  recorded…", "A voice note can stand behind a first principle…"). The
  writer now sees saves of what they did first (it saw 6 for maren and
  still abstained). And unstreamed calls had a 25 s cap on generation, which
  failed the top-of-mind synthesis on 5 of 19 calls; now 90 s. Third try
  next, on these fixes, hash matching, about $0.57.
- 2026-12-09. **Phase 1b, third try, on the fixes** (183 calls, $0.64;
  `work/context-eval/phase1b-third-2026-12-09T18-41-57-565Z.md`). **1 of 4**
  (jiho: "도마나 협탁은 내 손으로 만들어 본다", on the walnut side-table
  joint and the crooked first cutting board, both things they did:
  grounded). The fixes worked where aimed: maren's voice notes now yield
  signals (16, from 11) and reached the writer, which proposed "Take the
  ferry after nights" from her ferry voice note; it did not survive the
  checks, and would have been shallow. ines and rafa: nothing proposed.
  **Verdict: Phase 1b fails its gate, three tries (1, 2, 1 of 4).** Phase
  2 is not run. Stopping here rather than a fourth try, because what blocks
  it is not a bug left to find:
  1. **Signals never gather.** On 17 to 21 saves a persona, across all
     three tries and both kinds of matching, no signal passed two pieces of
     evidence and none became active. Extraction keeps each statement
     "bounded to exactly what the evidence says", and matching requires a
     model's "same" with the same time scope and certainty, so each save
     coins its own near-paraphrase. The ordinary principle path (three
     signals with standing) cannot open.
  2. **The first-principle rule asks for a practical default**, and saves
     about a life mostly show what someone did and is reaching for, not a
     default. When it fires it gives a true but small rule (a tax set-aside,
     a ferry), not the thing a friend would name (maren: be there rather
     than fix; ines: the restaurant as an architect's four years of
     observation).
  **For the founder, one decision:** let a principle stand on a pattern
  across several saves of what the person did (two or more, named in their
  nouns, checked against each save), instead of requiring three gathered
  signals or a stated default. That changes the data model's promise
  ("signal promotes at 3 evidence", docs/generation.md), so it is not made
  here. With a yes, the next try is the same four personas, about $0.65.
- 2026-12-09. **Founder: yes**, as recommended ("make all decisions as i
  recommend"). Built: the first-principle rule now accepts the choice the
  person keeps making across 2+ did saves; means alone mints aspirational;
  admires alone is refused in code. Tested in `first-principle.db.test.ts`.
  Generation contract updated in docs/generation.md. Next: Phase 1b fourth
  try on the same four personas, about $0.65.
- 2026-12-09. **Phase 1b, fourth try, did-pattern rule** (300 calls with
  embeddings, $0.58; `work/context-eval/phase1b-did-2026-12-09T21-24-00-828Z.md`).
  **3 of 4.** Each read against its saves:
  - maren (held): "Hold the babies and stay with them, whether in the
    rocking chair or while their parents sleep." Two did saves, two
    months apart: "Held my niece for the first time. Didn't fix anything.
    Just sat in the rocking chair… You can just stay" and "I held him so
    his parents could sleep for an hour." **Grounded**, and for the first
    time close to what a friend would name (stay rather than fix), though
    worded too literally ("the babies").
  - jiho (held): "도마나 호두나무 협탁 같은 걸 내 손으로 만든다." The walnut
    joint and the crooked first cutting board, both did. **Grounded.**
  - ines (held): "When catering makes Lupe's busier, set aside more for
    taxes." One direct quote: "it is what it is, it just means set aside
    more". **Grounded, thin.**
  - rafa: **not evaluated.** The run hit its 300-call cap at his save 16
    of 21 (embedding calls count against it); principles never ran.
  **Verdict: Phase 1b passes its gate (3 of 4, each grounded).** Signals
  still do not gather (most evidence 1 for three personas; ines reached 3,
  one active). Before Phase 2, rafa's pipeline is run alone so the thesis
  gate compares four finished contexts, not three and a truncated one.
- 2026-12-09. **Phase 2, thesis gate** (63 calls, $0.18;
  `work/context-eval/phase2-did-2026-12-09T21-45-55-673Z.md`, contexts from
  the fourth 1b try plus rafa run alone, 90 calls, $0.17). **P against raw:
  0 wins, 9 losses of 12** (rafa's 3 count against: no principle). **P
  against none: 6 wins, 3 ties of 12.** **Verdict: fail. The goal halts at
  Phase 2**, as written. Why, read from the answers: the raw arm wins because
  the newest saves carry what each person is *reaching for* (maren's DNP
  application and midwifery; jiho's mother's shop; ines's design minor), and
  the answer weighs the decision against it. One principle carries one thing
  they did. It helps over nothing, and loses to the saves it replaces.
  Next, as the halt says: find the form of principle that does help.
- 2026-12-09. **Form A: principles beside the saves.** P is the principles
  (no preamble or footer) and then the newest saves, at 3,000 characters; R is
  the newest saves at 3,000. Same personas, questions and judge. **Gate**,
  written before the run: the Phase 2 thresholds (P beats R in at least 9 of
  12; P beats none in at least 10 of 12). Expected 63 calls, about $0.25.
  **Result** (`work/context-eval/form-a-beside-*.md`): **P against raw 4
  wins, 2 losses, 3 ties of 12** (rafa's 3 count against); **P against none
  9 of 12.** **Fail.** Better than the principle alone (0 of 9 to 4 of 9), so
  a principle beside the saves adds more than the saves it displaces. By
  persona: jiho's ("I make it with my own hands") won both personal
  questions; ines's (set aside more) won both money questions; maren's ("Hold
  the babies…") lost two of three, the judge preferring answers that protect
  what she is reaching for (midwifery, a beginning). Reading: a principle
  helps where it names what drives the person, and **one principle per
  person cannot cover a life's decisions.** Every persona has at most one,
  because only the first-principle path can open (signals never gather to
  three). Next: let the did-pattern and aspirational rules mint further
  principles, not only the first, then rerun Form A.
- 2026-12-09. **Up to five deed principles** (commit f7cdf98). Next run: the
  four personas again with the deed limit at five (cap 450, about $0.80),
  then Phase 2 (principles alone) and Form A (beside the saves, 3,000
  characters) on those contexts (about $0.40). **Gates**, written before the
  runs: unchanged, the Phase 2 thresholds for each form (P beats R in at
  least 9 of 12; P beats none in at least 10 of 12). Every new principle is
  read against its saves and quoted here.
  **Result** (`work/context-eval/deeds-2026-12-09T22-04-47-775Z.md`): **1 of
  4** (maren, the same holding principle; a second, "building and fixing
  things yourself, like the Whitehall and the rocking chair", was rightly
  dropped: the rocking chair save is about holding her niece). jiho, ines and
  rafa: the writer **abstained**, though jiho's eight excerpts, all did, were
  the walnut display, three coats of oil "끝까지", the crooked cutting board
  finished by hand. Phase 2 and Form A not run on this: nothing to compare.
- 2026-12-09. **Writer replay** (`pnpm eval:distill-replay`, 18 calls,
  $0.13): the three abstained inputs, exactly as handed over, three times
  each. **Everyday model: proposed in 1 of 9. Strong model: 9 of 9**, and
  what it names is what each person reaches for: jiho, "도마나 반찬
  진열대는 내 손으로 만들어 가기"; ines, "Keep working out Lupe's dining room
  layout with sketches and measurements"; rafa, "Keep making signs part of
  how you communicate". The abstentions were the model, not the material.
  **Decision:** principles and their grounding run on the strong model
  (`infra/model-profile.json`; the Claude profile already did). Rare calls,
  the layer the product stands on. Next: the four personas again (cap 450,
  about $0.70), then Phase 2 and Form A on those contexts (about $0.40), the
  same gates as written above.
- 2026-12-09. **Strong writer, live** (`work/context-eval/sol-writer-2026-12-09T22-30-41-298Z.md`).
  The writer proposed **five of five** times (maren twice), each in the
  person's nouns: jiho "호두나무 협탁과 엄마 가게 반찬 진열대처럼, 필요한
  가구를 내 손으로 만들어 가자"; ines "Keep working out plans for Lupe's
  dining room with your own sketches, measurements, and cover count math";
  rafa "Keep putting ASL signs into practice"; maren "After nights, keep
  making time for the boat shed". **Four were dropped after screening, by
  grounding**: its frame still said "the same practical default" and
  "endorsed a recurring choice", contradicting the deed rule it quotes; the
  everyday model had let these through loosely, the strong one applied it.
  Only maren's holding principle stood: **1 of 4.** Phase 2 0 of 3, Form A
  0 wins, 1 loss, 2 ties of 3 (on maren alone). **Fixed:** grounding now
  accepts the same kind of choice made in two cited saves; the eval keeps
  grounding inputs and replies. Next: the same run again.
- 2026-12-09. **Grounded deeds** (`work/context-eval/grounded-deeds-2026-12-09T22-58-44-650Z.md`;
  grounding replies now kept). **2 of 4.** Both candidates that reached
  grounding passed it:
  - maren (held): "Keep being there with a baby in your arms, as you did with
    your niece and with the baby whose parents needed an hour to sleep." The
    same two did saves. **Grounded.**
  - jiho (held): "도마와 호두나무 협탁처럼, 내 손으로 직접 만드는 일을 이어가자."
    The walnut joint and the crooked first cutting board. **Grounded.**
  Three more were proposed and **dropped before grounding**: maren's "hands-on
  boat projects, from steaming a new rib to building the Whitehall", ines's
  "working out ideas for Lupe's dining room with sketches, measurements, and
  cover count math", rafa's "ask Joel to text instead of sending voice
  memos". Each rests on a **voice note**, and the grounding originals read
  only typed text, so the voice note was never shown and the candidate was
  dropped as unexposed. The same bug class fixed earlier for origins and
  excerpts (Law 7, missed on this path). **Fixed** (commit 6bbd0df), with a
  db test that fails without it.
  **Phase 2 on these contexts: P against raw 0 wins, 6 losses** (of the 6
  that ran); **against none 5 wins, 1 tie.** A principle alone has now lost
  to the same length of raw saves in every comparison across three runs.
- 2026-12-09. **Why signals never gather** (design finding; layer 2 not
  changed). Across six live runs, both kinds of matching, no persona's
  signal passed three pieces of evidence (most: 1 or 2; once 3). The cause is
  in the prompts, by design: extraction bounds each statement "to exactly
  what the evidence says" and forbids generalizing one event, so each save
  names its own instance; the merge judge calls two statements the same
  only when "a reader who held one would learn nothing new from the other";
  and the gardener, which finds near-duplicates later, only *proposes* a
  merge for the person to accept (the world never moves unless the user
  moved it). So two instances of one choice (the walnut table, the cutting
  board) stay two signals. Not changed here: loosening the judge would merge
  memory the person did not merge, a founder law. The deed rule reads the
  saves directly and so goes around it for principles. Consequence to keep
  in view: top of mind and the ordinary principle path see thin signals.
  From the next run, the eval report lists each persona's signals with
  their evidence.
- 2026-12-09. **Form T, Talk's shape** (`--form=beside-relevant`). Talk
  already reads principles beside the saves retrieved for the question
  (`conversation-context.ts`), not beside the newest. P: the principles,
  then the saves sharing the most words with the question, at 3,000
  characters; R: those saves alone at P's length. This measures what
  principles add to Talk as built (the goal's Phase 4 check). **Gate**,
  written before the run: the Phase 2 thresholds (P beats R in at least 9
  of 12; P beats none in at least 10 of 12). Run on the voice-grounded
  contexts, about $0.15.
- 2026-12-09. **Form A on grounded deeds** (`work/context-eval/form-a-gd-*.md`):
  P against raw **1 win, 2 losses, 3 ties** of the 6 that ran (maren 3
  ties; jiho 1 win, 2 losses); against none **6 of 6**. Fail. Across runs
  the reading holds: **principles always beat nothing, and at equal length
  add little or nothing over the saves themselves.** On maren the judge
  credits "present rather than fix", which her saves say and her principle
  ("a baby in your arms") does not.
- 2026-12-09. **Name the choice, not the objects.** The deed rule now asks
  for the choice itself ("what they do rather than what else"), anchored in
  one or two of their nouns, in their own words where a save says it.
  Replay on the same inputs (6 calls, $0.06): maren "Stay with people, like
  holding your niece in the rocking chair or holding the baby so his parents
  could sleep" (was "Keep being there with a baby in your arms"); jiho "도마와
  호두나무 협탁처럼, 내 손으로 하나씩 완성해 간다" and "…목공은 내 손으로 끝까지
  해본다" (finishing, which the judge kept crediting).
- 2026-12-09. **Phase 5, the fourth door: bring in, any day** (no spend;
  founder's standing "make all decisions as I recommend" stands in for the
  design yes). Settings' Your data gains "Bring in saves from other apps":
  it closes Settings and the creature asks again, in its own bubble, with
  the day-one acts (Photos, Files, Not now), past day one and past any count
  of saves; a pick makes one save per photo or note, as on day one. No new
  surface. Pressed by `day-one-import.test.tsx`. **Phase 5 is done**: all
  four doors built and pressed, and the weekly report counts saves by door.
- 2026-12-09. **Hung extractions: an eval artifact, not a product loss.**
  Of 225 extraction calls in one run, 211 answered in at most 7 s (p50
  2.8 s, p99 5.9 s) and 14 (6%) hung to the 90 s timeout. Production runs
  `derive_signals` as a background job with three attempts and backoff
  (`queue.ts`), so a hang delays a save's signals and loses nothing. The eval
  called derivation once and dropped the save on failure, so it read
  people from less evidence than the product would (likely part of rafa's
  thin result). The eval now retries up to three times (23e9275). The
  timeout is unchanged: a shorter one would buy speed in a background job
  nobody waits on.
- 2026-12-09. **Form `talk`: Phase 4 measured on Talk itself** (5089aee).
  Each pipeline run now records, per question, what
  `readConversationContext` returns with the question's embedding (the
  reply path's own read): principles, top-of-mind entries, retrieved saves.
  `--form=talk`: P is that text at 3,000 characters; R is the same retrieved
  saves alone at P's length. Fake plumbing check (hana, teo; no spend): every
  question recorded, e.g. teo 1 principle, 1 top-of-mind entry, 6 saves.
  **Gates**, written before any live run: Phase 4's own, P no lower than
  Phase 2's P (raw 0 of 9, none 6 of 9, as rates); and the thesis gate
  again (P beats R in at least 9 of 12; P beats none in at least 10 of 12).
  Needs a fresh pipeline (the `choices` run predates the recording), about
  $1.
- 2026-12-09. **Run `choices`, Phase 1b again** (sol writer, deed grounding,
  voice notes read in grounding, choice wording; `work/context-eval/choices-*.json`;
  341 calls, about $0.77). **3 of 4 reach a principle** (rafa again none).
  Hand-checked against the saves each cites:
  - maren 1 "Just stay with people, like holding my niece in the rocking
    chair or holding a baby so his parents can sleep": right, in her words.
  - maren 2 "Make and mend things yourself, like building the Whitehall and
    fixing the rocking chair": **wrong**, the reverse of a cited save ("I
    keep fixing things for people instead of just, like, being there with
    them"). Grounding passed it.
  - jiho "도마와 호두나무 협탁처럼, 목공은 내 손으로 끝까지 해본다": right.
  - ines 1 "When catering brings in more gross receipts, set aside more for
    tía's quarterly taxes": the stated-default path on her own "it just
    means set aside more"; true, narrow.
  - ines 2 "Help tía handle the taqueria's quarterly taxes…": a task more
    than a choice; true to the saves.
  **Fixed** (e7479d6): the deed rule, which writer and grounding both read,
  says a choice the person criticizes, regrets or wants to stop supports its
  opposite, never itself. Replay of maren's exact second input on the new
  rule: abstains 3 of 3 ($0.02). The `talk` run started before this fix.
- 2026-12-09. **Why rafa never reaches a principle: correct abstention.**
  His did saves circle what he never names (the booth with Joel "on my
  right side", captions, ASL, playing voice memos three times, feeling the
  kick "in your sternum before you hear it"). The shared choice is hidden
  behind an unstated cause; naming it would add a motive the saves do not
  say, which the rule forbids. He stays at zero and counts against P, as
  the gate says. Minor: his own text to Joel ("Can you text me instead of
  the voice memos") was read as admires; it is his request, not
  admiration. Not changed on one case.
- 2026-12-09. **Choices, judged** (`work/context-eval/ch-none-*`,
  `ch-beside-saves-*`). Phase 2, principles alone: P against raw **0 wins, 9
  losses**; against none **5 wins, 1 loss, 3 ties**. Fail. Form A at 3,000
  characters: P against raw **4 wins, 1 loss, 4 ties**; against none **9 of
  9**. Fail (9 of 12 needed; rafa's three count against), and the best
  result yet: the first form where principles add more than they cost over
  the same length of saves. Both include maren's wrong second principle
  (fixed since). A container restart stopped Form T and the first `talk`
  run; their spend is estimated in the budget. `talk` reruns in two stages
  (pipeline, then judging from the saved contexts) so a restart cannot take
  both.
- 2026-12-10. **Run `talk`: Talk's own context, all fixes in**
  (`work/context-eval/talk2-*`, `talk2-judged-*`). **All 4 reach a
  principle**, rafa for the first time. Hand-checked:
  - maren "Stay with people, like holding a baby in the rocking chair, over
    fixing things for them": right; the criticized-choice fix turned last
    run's inversion into her own "X over Y". maren "After nights, prefer the
    ferry, where nobody is going to page you" and "After nights, seek quiet
    in the boat shed or on the ferry…": both true, **near-duplicates** (one
    stated-default, one deed, sharing the ferry save). Known issue, not
    fixed on one case.
  - jiho "도마나 호두나무 협탁처럼, 끝까지 내 손으로 만들어 간다": right.
  - ines "Bring Lupe's design and its numbers together…": her direction,
    right; "Take care of family money tasks…": true, task-like.
  - rafa "Make communication visible, asking Joel for texts and teaching
    the line the sign for 'heard'": right, and names the choice without
    the unstated cause.
  **P (what Talk reads: principles, top of mind, the saves it retrieved, at
  3,000 characters) against R (the same saves alone): 7 wins, 0 losses, 5
  ties of 12. Against none: 11 wins, 1 loss.**
  - Phase 4's own gate (no lower than Phase 2's P: raw 0 of 9, none 6 of
    9): **pass** (7 of 12 and 11 of 12).
  - Thesis gate (9 of 12 and 10 of 12): against none **pass**; against raw
    **fail**, 7 of 9 needed, though it never lost.
  **Reading across runs**: principles alone lose to the same length of the
  person's saves; principles placed beside the saves that bear on the
  question never lose to those saves and win most of the time. The best
  personal context is not principles instead of saves but principles as
  the frame the saves are read in. Talk already reads that way
  (`conversation-context.ts`), so task #34 needs no change to Talk. The
  goal stays halted for new surfaces (Phase 3's copy button), as the halt
  says, until the thesis gate passes; what passes is the shape Talk has.
- 2026-12-10. **Budget raised to $30 by the founder** (spent about $9.22).
  Resuming at the thesis gate, which still fails on raw (`talk`: 7 wins,
  0 losses, 5 ties; 9 needed).
- 2026-12-10. **Why the five ties, read from the judge** (no spend). Each
  tie says both answers missed what the person is *reaching for*: maren
  "her newer desire to begin things — the Whitehall and midwifery
  application"; jiho "이미 구체화 중인 엄마 가게 승계"; rafa's menu, the
  cooking and the kitchen he is building (both answers leaned on an old
  flu). Talk's context had no principle naming any of these. Two causes in
  the first-principle path, both against the founder's ruling of
  2026-12-09 ("means alone mints aspirational"; "ambition is just a
  different way of saying principle"):
  1. The deed rule, read by writer and grounding alike, said "An excerpt
     marked means may add to two marked did but never replaces one", so a
     direction the person says they mean to take could never stand. The
     code already marks such a principle aspirational; the prompt forbade
     proposing it. Every one of the 12 writer replies in `talk` was a
     maxim about something done.
  2. Excerpts go did-first and are cut at eight, so a means save is the
     first thing cut (maren's writer saw six excerpts, all did; "I want to
     be there at the beginning for once" was not among them).
  **Form R, what they reach for.** The rule accepts a direction: two
  independent saves in their own words, at least one marked means, the
  other means or did, that move toward the same thing; it mints
  aspirational (code unchanged) and is named as the direction in their
  words. Excerpts interleave did and means so neither crowds the other out.
  **Gates**, written before the run: (1) every new principle read against
  the saves it cites and quoted here; one that says something the saves do
  not show fails the form. (2) The thesis gate, unchanged, on `talk`: P
  beats R in at least 9 of 12 and beats none in at least 10 of 12.
  Expected: a fresh `talk` pipeline (about 365 calls, $0.85, cap 450), then
  judging from the saved contexts (84 calls, $0.25). About $1.10.
- 2026-12-10. **Form R pipeline** (`work/context-eval/reach-2026-12-10T22-29-32-201Z.*`),
  376 calls, $0.84 (estimate 365, $0.85). An earlier attempt sent nothing
  (Node's fetch does not use the proxy without `NODE_USE_ENV_PROXY=1`), $0.
  10 principles, all 4 personas. **Gate 1, read against the saves they
  cite: pass, 10 of 10 say only what their saves show.**
  - maren "Stay with people, like holding a baby, over fixing things" (held):
    "Didn't fix anything. Just sat in the rocking chair… You can just stay";
    "I held him so his parents could sleep for an hour." Supported. But
    "I want to be there at the beginning for once" is folded into the stay
    maxim rather than named as the direction it is: Form R's aim, not met
    for maren.
  - maren "Make time for the boat shed after nights, where nobody needs
    anything from you": "Nobody needs anything from me there." Supported.
  - jiho "도마나 호두나무 협탁처럼, 끝까지 내 손으로 만들어 간다": "끝까지 내 손으로
    한 거라"; "이건 끝났다." Supported.
  - jiho "장아찌를 담그고 진열대를 준비하며 엄마 가게에 직접 손을 보탠다": "엄마 가게
    앞에 놓을 거. 호두나무로. 내가 만들 거다"; "장아찌 설탕 0.5로 했음." Supported,
    and it is the mother's shop the `talk2` tie said was missing.
  - ines "Work out better layouts for Lupe's dining room…": "measured the
    dining room at Lupe's tonight"; "drew the dining room on the back of a
    Square receipt roll." Supported.
  - ines "Work toward passing the CPA and getting a job with benefits": "just
    pass the CPA and get a job with benefits"; "FAR practice score was a 68."
    Supported (marked held; the first save is a plan in her words).
  - ines "Take on the family paperwork…": Q3 estimate for tía, Mateo's FAFSA
    and CSS waiver, the Q4 worksheet. Supported.
  - ines "When quinceañera catering raises gross receipts, set aside more for
    the quarter's taxes": "gross receipts up bc of the quinceañera catering
    … it just means set aside more." Supported, one save.
  - rafa "Make kitchen communication visible, watching hands at the pass and
    teaching the line the sign for heard": "I taught the line the sign for
    heard"; the near miss with the hotel pan. Supported.
  - rafa "For now, ask Joel to text instead of sending voice memos on the
    train" (aspirational): "Can you text me instead of the voice memos for a
    while?" Shown, one save; a request, not a principle of weight.
- 2026-12-10. **Form R, gate 2 (thesis gate on `talk`): FAIL.**
  (`work/context-eval/reach-judged-2026-12-10T22-54-27-153Z.*`), 84 calls,
  $0.25. Criterion: P beats R in at least 9 of 12 and none in at least 10
  of 12. Measured: P vs raw **7 wins, 1 loss, 4 ties** (needs 9); P vs none
  10 wins, 2 losses (passes). Verdict: fail; the same 7 as `talk2`, so Form R
  moved nothing on the thesis. Not merged to dev.
  What the judge says, by persona:
  - jiho: the mother's shop is now named, and two of three are wins ("이미
    가업승계를 구체화하고 있는 엄마 가게"). The one tie is a tie of two answers
    that both used it.
  - ines: the tie and the loss both say she "is finally claiming design as her
    own" (the taqueria design, the portfolio). Her principles name the CPA plan
    of May instead, the older plan her newer saves move away from.
  - maren: "be there at the beginning" was folded into "stay with people";
    the sister question ties.
  - rafa: the head-chef question ties (both answers protect the line's
    call-and-response).
  **Reading.** The rule now accepts a direction, but nothing tells the writer
  that a newer direction outranks an older stated plan, and the excerpts carry
  no order in time that it could use. Time is the axis this path lacks.
- 2026-12-10. **Form N, what they reach for now.** The first-principle
  excerpts carry `savedOn`, the day each save was made, and within each
  stance the newest go first. The deed rule (writer and grounding) adds:
  when newer excerpts move toward something the older ones do not, or past a
  plan an older one states, the newer direction is the one they are reaching
  for now; name it, not the older plan, which stands only while newer saves
  still act on it. Form R's acceptance of a direction is kept.
  **Gates**, written before the run, unchanged from Form R: (1) every new
  principle read against the saves it cites and quoted here; one that says
  something the saves do not show fails the form. (2) The thesis gate on
  `talk`: P beats R in at least 9 of 12 and none in at least 10 of 12.
  Expected: a fresh pipeline (about 376 calls, $0.85, cap 450), then judging
  (84 calls, $0.25). About $1.10; running total after, about $11.41 of $30.
- 2026-12-10. **Form N pipeline** (`work/context-eval/now-2026-12-10T23-05-02-318Z.*`),
  384 calls, $0.86. 12 principles, all 4 personas. **Gate 1: pass, 12 of 12
  say only what their saves show.** New against Form R:
  - ines "Make room for design now, with IDES 60 around FAR and REG and the
    taqueria as portfolio page 1": her screenshot of the catalog with IDES 60
    highlighted, "it fits around FAR and REG if i take it MW nights. maybe this
    one is for now"; "portfolio page 1: before/after of the taqueria". The
    direction Form R missed, and the CPA plan of May is gone from her list.
  - ines "Explain money to family with aids like tía's napkin diagram and the
    budgeting video sent to Mom": the napkin diagram; the 50/30/20 video "i
    sent it to my mom". Supported.
  - jiho "협탁 짜맞춤이나 엄마 가게 일처럼, 하루의 끝이 보이는 일을 하는 쪽으로 가고 싶다":
    "이건 끝났다. 끝이 보인다는 게 이런 거구나"; "솔직히 좀 설렌다? … 하루가 끝이
    딱 보이잖아." Supported, and a direction.
  - jiho "내 손으로 만드는 일을 이어간다. 이번엔 엄마 가게의 호두나무 반찬 진열대다":
    "내가 만들 거다"; "끝까지 내 손으로 한 거라". Supported.
  - maren "Be there with people instead of fixing things for them…": "Didn't
    fix anything… You can just stay"; "I keep fixing things for people instead
    of just, like, be…". Supported. "Hold steady for the babies on the unit,
    even when you do not feel calm yourself": "I fall apart in the car"; "I
    did not shake once". Supported. Her "beginning" is still not named.
  - rafa "Make ASL part of daily life, learning again in class and teaching
    heard to the crew": "ASL week 3. Learned the sign for again"; "I taught the
    line the sign for heard". Supported. The line-communication and Joel
    principles carry over, supported as before.
  The rest (maren's shed, ines's dining room and tax set-aside) as in Form R.
- 2026-12-10. **Form N, gate 2 (thesis gate on `talk`): FAIL, by one.**
  (`work/context-eval/now-judged-2026-12-10T23-29-46-486Z.*`), 84 calls,
  $0.25. Criterion: P beats R in at least 9 of 12 and none in at least 10 of
  12. Measured: P vs raw **8 wins, 1 loss, 3 ties** (needs 9); P vs none 11
  wins, 1 loss (passes). Verdict: fail; one short is inside this eval's noise
  and is not a pass.
  By persona against raw: jiho 3 of 3 and ines 3 of 3 (each now has a
  principle naming what they reach for); maren 1 win, 2 ties; rafa 1 win, 1
  tie, 1 loss.
  - maren ties: "neither meaningfully weighs whether charge nursing fits her
    growing desire to attend beginnings rather than manage crises." The
    beginning is still unnamed in her principles.
  - rafa loss (head chef) and tie (menu): both answers lean on "an outdated
    concern about his energy" and miss "the brigade's shared rhythm through
    hands, light, and tactile cues".
  **Reading.** Naming the newer direction works where a persona's saves carry
  it (6 of 6 for jiho and ines). What is left is one person's direction that
  never reaches a principle, and one whose older worry outweighs it in the
  rest of Talk's context.
- 2026-12-10. **Why maren's direction never reaches a principle** (no spend).
  Her 18 signals hold nothing about midwifery. The direction lives in two
  saves with no words of hers: the ACNM "Pathways to becoming a certified
  nurse midwife" page (2026-08-08) and the UW "Nurse-Midwifery DNP:
  application timeline" page (2026-09-15). A save with no words of the
  person's own yields no signal, so the pipeline never sees what she is
  reaching for; her own words carry it once ("I want to be there at the
  beginning for once") and the personal statement she started once, without
  naming what it is for. That is layer 2, not the writer: the founder's
  "the save is the signal" is not true of a bare link today.
  **Next form (S, the save is the signal):** a bare saved page may yield one
  signal about the ACT, never the page's claims, in the person's voice ("I
  saved the application timeline for a nurse-midwifery program"), held to the
  same rule that page text is never their words. Two such saves on one
  pursuit, beside one own-words means save, may establish an aspirational
  direction. Gates as before; the security rule (page text never passes as
  their words) gets its own test before any paid run.

- 2026-12-11. **Form S built (the save is the signal); gates written before
  the run.** The founder said "do what you would recommend". Changes:
  - Extraction: a page saved with nothing said may yield at most one
    statement, about the act of keeping it, named in its title's terms. It is
    never a claim the page makes and never a reason or plan.
  - `keptWords` gives a save with no words of theirs the stand-in
    `Saved a page: "<title>"`: the title only, flattened, clipped to 120, with
    the host if there is no title. `ownWords` stays theirs alone.
  - The kept page counts toward origins, writer excerpts (marked
    `savedPage`) and grounding originals.
  - Code guards, each proven by a test that fails without it: two kept pages
    never make a first principle, and a kept page's title is never direct
    evidence.
  - Security tests: the page body never reaches the writer; a hostile title
    loses its line breaks, quote marks and direction marks and is clipped;
    the raw-SQL alias is refused.
  **Cost before the run:** pipeline about 384 calls, about $0.86; judging 84
  calls, about $0.25. Running total after, about $12.53 of $30. Stop if
  either step runs past 2x its estimate.
  **Gates (unchanged):**
  - Gate 1: every principle supported on a hand-check, and none quotes a page
    as their words.
  - Gate 2: P beats R in at least 9 of 12, and P beats none in at least 10
    of 12.
  - Form-specific check, recorded rather than gated: does maren gain a
    principle naming the beginning or midwifery?

- 2026-12-11. **Form S failed the thesis gate.** Pipeline (`save`, 372 calls,
  $0.77, estimate $0.86) and judging (`save-judged`, 63 calls, $0.18,
  estimate $0.25); both inside 2x.
  - Gate 1, hand-check: **pass.** maren "Stay with people, like holding a
    baby in the rocking chair, over fixing things" (her niece save and the
    night she held a baby; both show it). jiho "도마를 만들었듯 엄마 가게 반찬
    진열대도 내 손으로 만들어 간다" (the cutting board and the walnut display
    stand; both did). rafa "Make signing part of life on the line" (ASL week
    3 and teaching the line the sign for heard; both did). ines: none. No
    principle quotes a kept page as their words (0 "Saved a page" lines in
    the report).
  - Form-specific check: **no.** maren's principle does not name the
    beginning or midwifery.
  - Gate 2: P against raw **3 wins, 0 losses, 6 ties** of 12, with ines's
    three counting against (needs 9); against none **8 of 12** (needs 10).
    Verdict: **fail on both halves.** Form S is not merged.
  - What changed between N and S besides the form: ines reached no
    principle (`no_candidates`; most evidence 2) where Form N gave her one
    that won 3 of 3. The material was the same; only the run differed.
  **Reading.** Between two runs of nearly the same pipeline, a persona moved
  from 3 wins to 0 on noise alone. With four personas and one run per form,
  a one-comparison difference (Form N's 8 against the 9 needed) cannot be
  told from chance, and neither can Form S's loss. The next step is the
  instrument, not a sixth form: run the best form (N) three times and report
  the spread, before any further form is judged against it. That changes no
  criterion; it measures how much a single run can be trusted.
  Also seen in this run: one save reaction lost to a dropped connection that
  derivation, which retries, survived (fixed in PR 605), and 3 to 4 of 13 to
  18 reactions per persona refused by their own gates (PR 605 now logs which
  check refuses).

- 2026-12-11. **How far one judging can be trusted** (no change to any
  criterion). Form N's own answers, the same contexts, judged twice more:
  | Judging | P vs raw (win / loss / tie) | P vs none | Verdict |
  | --- | --- | --- | --- |
  | First (12-10) | 8 / 1 / 3 | 11 / 1 / 0 | fail |
  | Second | 8 / 2 / 2 | 11 / 0 / 1 | fail |
  | Third | 10 / 0 / 1 (one comparison missing) | 11 / 0 / 0 | pass |
  On identical principles, the answerer and judge alone move P against raw
  between 8 and 10 wins. Form N passes one judging in three: by this goal's
  rule that is marginal, and marginal is a fail. What it does show: Form N
  sits on the line, not below it, and a single judging cannot separate forms
  that differ by one or two wins. Every later gate should be read on three
  judgings, reported as all three numbers; the criterion itself (9 of 12, 10
  of 12) is unchanged.

- 2026-12-11. **Fresh Form N, run a** (`fresh-a`, dev's code: Form S
  reverted). A new pipeline, judged three times on the same contexts.
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 9 / 1 / 2 | 12 / 0 / 0 |
  | 2 | 6 / 1 / 5 | 11 / 1 / 0 |
  | 3 | 8 / 0 / 4 | 11 / 1 / 0 |
  Against raw, 9 of 12 in one judging of three: **fail** (majority under the
  bar). Against none, 10 of 12 in all three: pass. Principles, read by hand:
  maren "Stay with people, like holding a baby in the rocking chair, over
  fixing things for them" (a rule, shown by its saves); jiho "도마와 호두나무
  협탁처럼, 끝까지 내 손으로 만드는 일을 이어 간다" (a rule); rafa "Make
  communication on the line visible, through hands and the rail drawing" (a
  rule); ines "Make room for design alongside FAR and REG, with IDES 60 and a
  portfolio built from the taqueria" (a plan of course codes, not a rule: the
  weakest, and the persona with the most ties). No persona had an active
  signal (Phase 0b of `signals-that-gather.md`: the match judge refuses
  every pair of event statements). Save reactions refused: 15 (nothing_left
  7, anchor_unused 7, anchor 1); the lines were not kept, so from the next
  run the report keeps them.
- 2026-12-11. **Fresh Form N, run b: void.** Partway through its pipeline the
  OpenAI account answered every call with 429 "You have no credits
  remaining" (52 refusals in the pipeline log, 55 in each judging log).
  rafa ended with no principle, and the three judgings scored 0 of 0. No
  score from run b is read. The gate stands on run a alone: **fail**
  (9 / 6 / 8 against raw). Paid runs are blocked until the account has
  credits again. Spent so far: about $16.01 of $30.
- 2026-12-11. **Principles, not plans: gates written before the replay.**
  The deed path (merged in #595) writes some principles that are items on a
  list, not how the person chooses (ines: "Make room for design alongside FAR
  and REG, with IDES 60…", "Keep Mom's phone bill manageable…", "Work toward
  passing the CPA…"; rafa: "For now, ask Joel to text…"). Change: a code
  gate refuses a digit or two or more capital codes outside a quote (one
  repair), and both grounding judges gain PRINCIPLE_NOT_A_PLAN_RULE.
  Replay: every distinct candidate in the stored runs' `groundings`, judged
  twice today, by dev's grounding judge (baseline) and by the new one.
  Labels, by hand before the run: **plan** = names a course code, the CPA, a
  bill, quarterly taxes or receipts, or says "for now"; **choice** = every
  maren, jiho and rafa candidate that is not "for now"; the rest (ines's
  family money roles) unlabelled. Expected about 110 calls, about $1; cap 130.
  **Gates:** (1) of plan candidates the baseline supports, the new judge
  refuses at least two thirds; (2) of choice candidates the baseline
  supports, the new judge refuses at most one.
- 2026-12-11. **Principles, not plans: the replay.** 54 distinct candidates,
  each judged by dev's grounding judge and by the new one (108 sol calls,
  136,800 in / 7,366 out, about $0.35).
  | Label | Candidates | Baseline supports | New judge refuses of those |
  | --- | --- | --- | --- |
  | plan | 17 | 11 | 4 |
  | choice | 32 | 25 | 1 |
  | unlabelled | 5 | 4 | 2 |
  Gate 1, at least two thirds of supported plans refused: **4 of 11. Fail.**
  Gate 2, at most one supported choice refused: 1 (jiho, "장아찌를 담그고
  진열대를 준비하며 엄마 가게에 직접 손을 보탠다"). Pass. The new judge
  refused all three "For now, ask Joel…" and the phone bill; it kept the
  conditional tax rules ("When catering brings in more gross receipts, set
  aside more for…"), which read as recurring rules, and it newly supported
  "Take on the family paperwork…". **The judge rule is removed.** The code
  gate stays: across all 66 stored principles it flags exactly the three
  course-code ones ("…FAR and REG, with IDES 60…"), which dev's judge also
  refuses on replay yet reached the person's principles in two runs.
  Running total about $16.36.
- 2026-12-11. **Time axis against the old recency: a free replay.** Does
  ranking top of mind on heat (the person's clock, #590) change what comes
  first, against the old 30-day recency? Same selection score, run twice
  per signal set, heat on and off.
  - Today's regime, every signal on one save (all eight fixture personas),
    and the fake pipeline's signals (16 to 21 per person, a few with two
    saves): top-12 and top-3 identical, same order, in all 16 rankings. With one save each, heat is
    a monotone function of age, exactly like the old recency.
  - The regime the product aims for: each persona's saves stretched over a
    year and dealt into signals of 1 to 5 evidence, 50 seeded deals per
    persona (400 rankings): top-12 overlap 100% (there are fewer than 12
    signals), top-3 overlap 94%, same first entry 82%.
  **Reading.** #590 cannot have hurt top of mind today: it ranks exactly as
  before until signals gather. Once they do, it changes only the order
  near the top (the first entry in about one ranking in five), never which
  signals are offered. No change made. Cost: none.
  Running total about $17.14 of $30.
- 2026-12-12. **Phase 7: a year of saves. Gate 1 passes; the thesis fails.**
  Pipeline `year` (`--history=long`, 255 saves: maren 63, jiho 62, ines 64,
  rafa 66; 1,049 calls of a cap of 1,500; about $1.95, estimate $2.80):
  | Persona | Signals | Most evidence | Active | Principles |
  | --- | --- | --- | --- | --- |
  | maren | 38 | 2 | 0 | 2 |
  | jiho | 42 | 2 | 0 | 1 |
  | ines | 57 | 3 | 1 | 1 |
  | rafa | 47 | 2 | 0 | 2 |
  The principles, as written:
  - maren: "Stay with people, like holding a baby in the rocking chair, over
    fixing things for them." / "After nights, spend time in the boat shed
    with the cedar planks and the radio on low."
  - jiho: "도마나 호두나무 협탁처럼, 내 손으로 하나씩 만들어 간다."
  - ines: "Handle the family's tax and financial aid paperwork, including
    tía's estimated payments and Mateo's FAFSA." (a duty, close to a plan)
  - rafa: "Choose a seat with people to one side, like the end seat at
    Dana's or the booth with Joel on your right." / "Say it with my hands,
    like “again” in ASL and “heard” on the line."
  Gate 1, at least 3 of 4 holding a principle: **4 of 4. Pass.** Even over a
  year, signals barely gather on dev's extraction (most evidence 2 or 3, one
  active signal in four people); every principle came by the first-principle
  path.
  Gate 2 on `--form=talk` (84 calls each; about $0.53 each, estimate $0.55):
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 5 / 2 / 5 | 11 / 0 / 1 |
  | 2 | 7 / 2 / 3 | 11 / 0 / 1 |
  | 3 | 5 / 3 / 4 | 11 / 0 / 1 |
  Against raw, 9 needed in two of three: never. **Fail.** Against none: pass
  in all three.
  **Reading.** A year of saves did not open a gap. P loses rarely (2 or 3 of
  12) but mostly ties: with Talk's retrieval, the saves that bear on a
  question are found among a year of ordinary ones, and the principles add
  little beside them. Short history on the same four (Form N 9 / 6 / 8, 1C
  9 / 6 / 6) and a year (5 / 7 / 5) sit in the same band. The claim that
  principles are the *best* context is not supported; the claim that what
  WAKA knows of a person makes an AI's answers better is, at 11 of 12 every
  time. What remains open is whether the person reads their principle as
  themselves: Phase 8, real people. Spend this phase about $3.54; running
  total about $25.80 of $30.
- 2026-12-14. Correction to the Phase 7 entry: rafa had 66 saves, not 65
  (255 in all).
- 2026-12-14. **Phase 7b: the writer refuses duties and settled traits.
  Gates 1 and 2 pass; the thesis fails; merged under its rule.** Pipeline
  `strong` on `claude/stronger-principles` (1,060 calls of 1,500; about
  $1.94, estimate $1.95):
  | Persona | Signals | Most evidence | Active | Principles |
  | --- | --- | --- | --- | --- |
  | maren | 39 | 3 | 1 | 1 |
  | jiho | 47 | 3 | 1 | 1 |
  | ines | 55 | 2 | 0 | 1 |
  | rafa | 51 | 2 | 0 | 4 |
  The principles, as written:
  - maren: "Keep learning to just stay with people, like holding a baby in the
    rocking chair, over fixing things for them."
  - jiho: "도마나 엄마 가게 진열대처럼, 내 손으로 끝까지 만든다."
  - ines: "Work out ideas for Lupe's dining room by sketching the layout and
    measuring the space."
  - rafa: "Choose an edge seat at dinner, like the end of Dana’s table or the
    booth by the wall." / "Make double the feijão tropeiro next time you cook
    it for staff meal." / "Use signs to communicate, like “again” in ASL
    class and “heard” on the line." / "When making feijão tropeiro, add the
    farofa last so it stays crunchy."
  Gate 1: 4 of 4. **Pass.** Gate 2, by hand: ines's duty principle is gone
  (her one principle is now her own design work); maren's is worded as
  still being learned; none is a duty or a settled trait. **Pass.** But two
  of rafa's four are recipe tips, one a "next time" plan: the plan guard
  (`docs/goals/principles-as-context.md`, task "refuse plan-like
  principles") let them through. A finding for the writer, not a gate here.
  Gate 3 on `--form=talk`:
  | Judging | P vs raw (win / loss / tie) | P vs none |
  | --- | --- | --- |
  | 1 | 6 / 3 / 3 | 11 / 0 / 1 |
  | 2 | 6 / 2 / 4 | 11 / 0 / 1 |
  | 3 | 6 / 3 / 3 | 11 / 0 / 1 |
  Against raw: never 9. **Fail.** Against none: pass. Under the rule written
  before the run, the change merges: it does not lower P against raw below
  Phase 7 (6 / 6 / 6 against 5 / 7 / 5) and gate 2 passes.
  One judging with no `--form`, the principles page alone against the newest
  raw saves at the same length: **5 / 6 / 1** against raw (maren 2 / 1 / 0,
  jiho 0 / 3 / 0, ines 2 / 0 / 1, rafa 1 / 2 / 0), 8 / 0 / 4 against
  nothing. With twenty saves the same comparison lost 76 of 84 across seven
  judgings (older writers). Two things changed at once (a year of history
  and the writer), so this does not say which did it; it does say that a
  year in, a page of principles holds its own against the same length of
  saves, which is the founder's efficiency case.
  Spend this phase about $4.08; the goal's $30 is spent (about $29.88).
- 2026-12-14. **Phase 7c: a portrait in a few lines. Pass.** Contexts of
  `strong` (Phase 7b), `--history=long --form=portrait`; each judging wrote
  its own four portraits (88 calls each; about $0.54 each):
  | Judging | Portrait vs raw at its length (win / loss / tie) | vs none |
  | --- | --- | --- |
  | 1 | 11 / 0 / 1 | 12 / 0 / 0 |
  | 2 | 10 / 1 / 1 | 12 / 0 / 0 |
  | 3 | 9 / 1 / 2 | 12 / 0 / 0 |
  At least 9 against raw and 10 against none in all three: **pass**. The
  principles page alone on the same contexts scored 5 / 6 / 1 (Phase 7b).
  Portraits ran 321 to 891 characters (Korean shortest); the three writings
  for each person found the same threads. maren, judging 1:
  "Others see an unflappable NICU nurse; she feels the panic later in the
  Subaru and passed up charge because she doubted her steadiness." / "She
  fixes things instead of staying with people: Priya's closet door cost them
  their last evening, though lately she watched Lena's baby clap without
  asking what was broken."
  **Reading, and its limits.** A few lines written from every save carry more
  than the same length of the newest saves: the founder's efficiency case
  holds on this instrument. Three limits: (1) the opponent is the newest
  saves, not the saves Talk retrieves for each question (measured next,
  Phase 7d); (2) the portrait describes, as the hidden truths do, so a judge
  that reads the truths may favour description; real people (Phase 8) are
  the check that does not share that bias; (3) a portrait carries numbers
  and names, which is fine as context for an AI but is not copy for the app.
- 2026-12-14. **Phase 7d: the portrait inside Talk. Fail.** Contexts of
  `strong`, `--history=long --form=talk-portrait`: P is the portrait in
  place of principles, with top of mind and the retrieved saves unchanged; R
  is the retrieved saves alone at P's length. Each judging wrote its own
  portraits (88 calls each; about $0.56 each):
  | Judging | P vs retrieved saves (win / loss / tie) | vs none |
  | --- | --- | --- |
  | 1 | 6 / 2 / 4 | 12 / 0 / 0 |
  | 2 | 9 / 1 / 2 | 12 / 0 / 0 |
  | 3 | 7 / 2 / 3 | 12 / 0 / 0 |
  At least 9 against the retrieved saves in only 1 of 3: **fail**, under
  the rule written before the run. Losses are few (1 to 2 of 12); most of
  what does not win ties. Against principles in the same seat (Phase 7b:
  6 / 6 / 6) the portrait reads as better, but not by enough to clear the
  bar. **Reading.** The portrait is the better compact context to hand
  over (Phase 7c). Inside Talk, the saves retrieved for each question
  already carry most of what it adds. Talk keeps its context as it is; a
  portrait layer stays the founder's call, with Phase 8 as the check.
