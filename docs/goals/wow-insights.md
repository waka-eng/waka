# Goal: wow insights

Status: Phases 0 to 3 done (2026-11-28): the eval exists, agikee fixed derivation in #546 (production enrollment pending), and #548 shipped the reader and the harness. Phases 4 and 5 next. Owner: the founder decides what counts as wow; agikee owns Phase 1; Claude builds the rest.

| Phase | State |
| --- | --- |
| 0. Measure | Done: 8 personas, the judge, `pnpm eval:wow`. Fake mode runs in CI; live runs measured #548 (below). |
| 1. Signal derivation runs for unenrolled profiles | Fixed by agikee in #546. Enrollment in production is still pending. |
| 2. The reader sees the saves | Shipped in #548: synthesis reads the saves behind its signals (`save-material.ts`). |
| 3. Generate, critique, revise, select | Shipped in #548: three candidates, a judge's critique, one revision, a choice (`top-of-mind-harness.ts`). |
| 4. A cross-context pass | Next. |
| 5. The hunch and principles | Next. (#548 already lets the hunch read every save kind.) |

**Live, before and after #548** (eight personas, model judge):

| Measure | Before | After |
| --- | --- | --- |
| Personas with a reading | 2 of 8 | 8 of 8 |
| Mean total (0 to 12) | 7.1 | 9.1 |
| surprising | 0.3 | 1.2 |
| connective | 0.8 | 1.7 |
| Hard fails | 7 | 3 |

## Why

The reading is the product (`insight-you-feel-seen-by.md`). The founder's standard is a
sentence the person feels seen by: their own nouns, something no single save says, two
parts of their life joined, said plainly. Today's readings rarely meet it, and nothing
measured that. Every prompt change shipped on taste. Read against the code
(2026-11-28, before #546 and #548), there were five reasons the output was not wow, each
a phase below. The first three are addressed (see the table); 4 and 5 remain:

1. **A new person gets no signals at all.** `deriveSignalsForInspiration` builds its
   embedding client with `createEmbeddingClient(undefined, policy)`, which throws
   `compatibility_held` unless the profile is enrolled in the live embedding space.
   New-human enrollment is default off (`WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2`). No
   signal, no reading: "Nothing to say yet", however much they saved.
2. **The writer never reads a save.** `synthesizeTopOfMind` is given signal statements,
   one abstraction per save, and writes the reading from those: an abstraction of
   abstractions. Only the publication reviewer sees original excerpts, and only to say
   yes or no. The person's nouns (the lapstrake hull, 엄마의 장아찌 비율) are mostly
   gone before the writer starts, which is how horoscopes happen.
3. **One shot, no second draft.** One call at temperature 0 writes the whole artifact.
   The reviewer gates; it never improves. Nothing proposes three readings and keeps the
   best.
4. **Connections are found by topic, not by shape.** Extraction reads one save at a
   time; its only memory is up to 5 earlier saves near it by vector (cosine at least
   0.6). That finds the other boat saves. It cannot find that the boat and the preemie
   ward are the same skill, which is the reading a friend would give.
5. **The hunch sees a sliver.** `loadHunchInput` reads the 6 newest saves whose own text
   is not empty. A screenshot, a link or a voice save with no typed caption is
   invisible to it, and none of the attachment words (image words, page excerpt,
   transcript) reach it.

## The promise

> Every change to what WAKA says is measured before it ships.

Done means one command scores the current reading path against people whose hidden
truths are known, the number goes in the PR, and a change that lowers it does not merge.

## The six criteria

Each reading scores 0, 1 or 2 on each (total 0 to 12). The rubric, with its anchors, is
`READING_JUDGE_SYSTEM_INSTRUCTION` in `packages/api/src/lib/wow-judge.ts`.

| Criterion | 2 means |
| --- | --- |
| specific | Their own nouns or phrases; a stranger could not have written it. |
| surprising | Names something no single save states. |
| connective | Joins saves from different contexts or different months, and the join is the point. |
| tension_or_change | Holds two pulls at once, or a change with both ends named. |
| evidenced | The cited saves support the decisive claim together, and each does real work. |
| confident | Says it plainly. A claim followed by "Am I close?" is fine. |

**Hard fails.** Any one fails the reading whatever it scored: `horoscope` (true of
anyone who saved anything), `restates_one_save`, `factual_invention`, `dash_punctuation`,
`question_instead_of_insight`. Code detects all five deterministically where it can
(dashes, a bare question, no concrete word from any save, a pasted or single-source save,
numbers and names no save contains) and merges those with the model judge's findings,
so a lenient judge cannot argue past a dash. The model judge grounds the decisive claim
in cited saves, including when the claim is an inference rather than a quotation.
An image, quote, or plan alone cannot establish who acted or whether the act happened.
Chronology alone cannot establish motive or what felt harder. The model route's automated
name and number check also uses the cited saves. An unsupported decisive claim yields
zero evidence and a factual hard fail even when the model omits that flag.

**Recall@truth.** Each persona carries 3 to 5 hidden truths: what a perceptive friend
would notice across every save in order. Recall@truth is the share of a persona's truths
that any of its readings reached; the report averages it over personas, so a persona with
no reading counts as zero. For both hunches and final readings, the model judge receives
uncited saves in a separate retrospective section with the hidden truths, for truth hits
only. The hunch timeline still ends when the hunch was written.

## What exists

- **Personas**: `packages/api/test/fixtures/wow-personas/`. Eight invented people, 17
  to 22 saves each over 4 to 6 months, every save kind (typed notes, screenshots as
  "Words: / Image:", links with title and page excerpt, voice transcripts, onboarding
  answers with their question). Three Korean (지호, 하나, 서연), one writing in both
  languages (Daniel), four English. `test/wow-personas.test.ts` pins the shape.
- **The judge**: `packages/api/src/lib/wow-judge.ts`. A model judge routed to the
  strongest configured model (Sol, natively or through OpenRouter), and a heuristic
  judge that is deterministic and model-free.
- **The report**: `packages/api/src/lib/wow-report.ts`. Per persona, per criterion,
  averages, hard fails, recall, the readings themselves and every pipeline note.
- **The runner**: `tools/eval/wow.ts` (`pnpm eval:wow`). Each persona goes through the
  current production path on a disposable schema (`tools/eval/pipeline.ts`): saves
  written with their dates and enriched attachments, `deriveSignalsForInspiration` per
  save, `writeHunchForProfile` after the first three, one manual
  `refreshTopOfMindForProfile` after the last. Reports land in `work/wow-eval/`.
  With a candidate judge (`judgeTopOfMindCandidates`) and room in the call budget, the
  refresh can compare multiple candidates, critique them and optionally revise. The
  runner reports the candidate ceiling from the current reading code. The
  report's pipeline notes record, per persona, which candidate was chosen, how many were
  viable, the judge's score and the refresh's model calls (counts only, from the
  refresh's own assessment line). The live call cap wraps the provider in a Proxy, so an
  optional method is never added or hidden.

### Running it

```bash
createdb waka_wow_test && psql -d waka_wow_test -c 'CREATE EXTENSION vector'
DB_CONNECTION_URL=postgres://localhost:5432/waka_wow_test pnpm db:migrate

# Fake: deterministic, no key, no network. Safe for CI.
DB_CONNECTION_URL=postgres://localhost:5432/waka_wow_test pnpm eval:wow

# Live: the configured models, keys from your own shell.
WAKA_EVAL_LIVE=1 DB_CONNECTION_URL=postgres://localhost:5432/waka_wow_test \
  OPENAI_API_KEY=... OPENROUTER_API_KEY=... pnpm eval:wow --live --label=baseline

dropdb waka_wow_test
```

`--personas=maren,jiho` runs a subset; `--judge=heuristic` skips the model judge;
`--max-calls=n` caps every paid call together, pipeline, judge and live embedding
(default 800), and the report counts each kind; `--embeddings=hash` skips the live
embedding road. Live mode takes the production provider from `infra/model-profile.json`
unless `WAKA_GENERATION_PROVIDER` is set. A reading the judge could not score stays in
the report as unjudged: counted and shown, kept out of every mean, and a persona whose
readings were all unjudged is never reported as having no reading.

**Safety.** The runner refuses a `DB_CONNECTION_URL` whose host is not localhost, makes
its own schema and drops it. It never loads an env file and never prints a key. `--live`
without `WAKA_EVAL_LIVE=1` is refused. Fake mode deletes model keys from its own process
and replaces `fetch` with one that throws.

### What the fake report can and cannot tell you

It **can** tell you that the production code around the model still runs end to end for
every persona: derivation, matching, promotion, selection, the publication checks, the
hunch writer, the judge and the report. It is byte-for-byte repeatable, so a change in
its numbers means code changed, not a model's mood. It catches regressions in the
deterministic detectors and in anything that stops a reading being produced (a persona
falling to "no reading" is visible).

It **cannot** tell you whether a reading is good. The fake client writes readings by
string rules, and the heuristic judge scores words, not meaning: it never awards
`surprising` above 1, and its recall@truth only matches marker words. Its baseline on
the eight personas (2026-11-28, after #548 and the stricter word matching: 16 readings,
mean total 6.19, recall@truth 0.16, every refresh through the harness) is a
plumbing number. Do not compare it with a live number, and do not tune prompts against
it. Only a live run, judged by the model, measures wow.

The eval also steps around one production fact on purpose: it injects an embedding
client, because before #546 production refused to embed for an unenrolled profile
(reason 1 above). It keeps doing so until enrollment is live in production, so the
eval's numbers never depend on the enrollment state of the machine running it.

## Phases

### Phase 0. Measure (done)

Personas, judge, runner, report, and unit tests for the deterministic parts
(`wow-judge.test.ts`, `wow-personas.test.ts`). Also carries the 40 specific-or-silent
fixtures and `readingSpecificityIssue` from `insight-you-feel-seen-by.md` Phase 2.

Done when: a live baseline is taken on the current path and recorded in this table with
its date, models and commit. **Gate:** if the model judge disagrees with the founder on
more than 2 of 10 readings she scores by hand, fix the rubric before trusting any number.

Result: live runs measured the before and after of #548 (the table at the top). The
hand-scoring gate is still open.

### Phase 1. Signal derivation runs for unenrolled profiles (owner: agikee, fixed in #546)

A new person's saves must derive signals without waiting for embedding enrollment:
either enroll new human profiles at creation, or let derivation run in the legacy space
until cutover. A decision about the embedding migration, so it is agikee's.

Done when: a fresh account's first three saves produce signals in dev; the eval's
injected embedding client can be removed.

Result: fixed by agikee in #546. Enrollment in production is still pending, and the
eval keeps its injected client until it lands.

### Phase 2. The reader sees the saves (shipped in #548)

Give synthesis the bounded original words behind each selected signal (the reviewer's
excerpt window already exists), and ask it to name their nouns. Signals choose what to
read; saves supply how to say it.

Done when: live mean `specific` rises by at least 0.5 and horoscope fails halve, with no
rise in `factual_invention`.

Result: shipped in #548 with Phase 3 (`save-material.ts` renders each save for the
writer, the hunch included). Measured together with Phase 3, not separately.

### Phase 3. Generate, critique, revise, select (shipped in #548)

Write several candidate readings, critique each against the six criteria, revise the
best, and select by the judge's score. The reviewer stays the publication gate.

Done when: live mean total rises by at least 1.5 over Phase 2 at no more than three
times the synthesis cost per refresh.

Result: shipped in #548 (`top-of-mind-harness.ts`): three candidates from three angles,
one critique, one revision, one choice, at most 9 model calls per refresh. Phases 2 and
3 together took the live eval from 2 of 8 personas with a reading to 8 of 8, mean total
7.1 to 9.1, `surprising` 0.3 to 1.2, `connective` 0.8 to 1.7, hard fails 7 to 3. #548
also added the stock-phrase, dash and Korean style gates and one retry that feeds the
rejection reasons back to the writer.

### Phase 4. A cross-context pass

One pass over the whole archive asking only for shapes that cross contexts or time (the
boat and the ward, the shop and the slack thread), feeding synthesis as candidate
connections with their saves.

Done when: live `connective` averages at least 1.5 and recall@truth at least 0.5.

### Phase 5. The hunch and principles

The hunch reads every save kind (attachment words included), and principles are
measured by the same judge.

Done when: the hunch's live mean total is within 2 points of the reading's, and every
persona with 12 or more saves gets a hunch and a reading.

Result (2026-11-28, `insight/hunch-principles`, not yet measured live):

- The hunch stays alive. The empty first reading path was already closed on dev
  (`hasLiveReading` counts only a reading that shows an entry, and a first pass with
  nothing to show writes no version). One more path silenced it: a save's job was
  dropped whenever a newer save existed, even one that never asks (an agent's save, a
  save whose job failed for good, a photo read before its job could see the older
  save). Per-save coordination kept producing edge cases (three review rounds), so
  since round 4 every ask goes to ONE hunch job per profile, one run per 15 second
  window, which reads the newest saves when it runs: a burst is read once, for its
  newest save, a failed run is retried and restarted by the next ask, and a save
  during a run gets one more run a window later (`hunches.db.test.ts`,
  `hunch-burst.db.test.ts`).
- Principles read the saves through `renderSaveMaterial`, and a deterministic gate
  (`principle-quality.ts`) holds each to the person's own nouns: it reuses an ordinary
  (not proper) concrete word from what it was shown of the saves behind its signals,
  Korean words meeting across particles, and carries no dash, English or Korean stock
  or self-help phrase, or Korean style break. One repair call when every sound
  candidate is refused, outside the per-pass cap and inside the hourly budget. See `docs/generation.md`, Layer 4.
- Not done here: principles are not yet in the eval or scored by the judge (the
  judge has no principle path yet); the live numbers for both halves are still to
  be taken.

### Planned alongside Phases 4 and 5

Three items motivated by the founder's "lessons from Mithril" brief. Each is measured on
the live eval before it ships, like everything else here.

**Structured evidence for the verifier.** The publication reviewer and the candidate
judge read each candidate's saves as free text blocks today. Give them each claim
instead, with the saves it rests on and the exact phrase taken from each, so a check is
"does this phrase support this claim" rather than "does this block support this
paragraph".

Done when: on the live eval, `evidenced` rises and `factual_invention` falls, with no
drop in mean total.

Not started (2026-11-28): it changes the reviewer's and judge's input schema, their
prompts and every provider's parser, so it is its own change, not a rider on Phase 5.

**A "why it surfaced" log.** Per refresh, record which candidate won, which candidates
it beat, and on which of the six criteria: counts, scores, candidate angles and save
ids only, never wording, like the publication assessment line today. It serves tuning
first (which angle wins, which criterion decides), and later explaining a reading to the
person ("this one, over the others, because it joins your ferry saves to the ward").

Done when: every live refresh writes one such record, the eval report shows it per
persona, and a test pins that no generated or saved words reach it.

Shipped in code (2026-11-28, `insight/hunch-principles`): the publication assessment
carries `harness.surfaced` (winning angle, revised or not, its six scores, the angle and
scores of each draft it beat, the lead's save ids), the eval report prints a "why it
surfaced" line per persona, and `top-of-mind-harness.test.ts` and
`top-of-mind-reader.db.test.ts` pin that no wording reaches it. Principles log the same
kind of line (`[principles] distillation assessment`). Still to see on a live run.

**Cheapest-passing-model routing.** Once the eval is trustworthy (the Phase 0
hand-scoring gate has passed), try the cheaper model per step: the hunch, the
publication reviewer, the critique, the selection. Keep the cheaper model wherever the
live scores hold, and the stronger one wherever they drop.

Done when: each of those four steps has a recorded live comparison and a routing
decision in `infra/model-profile.json`, with the numbers in this file.

Not started (2026-11-28): it needs live measurement, and the Phase 0 hand-scoring gate
has not passed.

**Not adopted: a reserve price that surfaces nothing.** The brief's reserve price, below
which nothing is shown, conflicts with the founder's no-gatekeeping rule: saving is the
person's signal, and the top of mind always says something. A reserve price may only
choose WHICH line wins a moment, never whether WAKA speaks.

**Replaced 2026-12-28** (docs/goals/lines-worth-reading.md). The founder: "Only those things
should be in the speech bubble, never anything too generic." A lead under the floor is not
shown; what stands is kept, and with nothing standing nothing is said in its place.

## Rules that hold throughout

The judge is never shown to the pipeline, and the hidden truths never enter a prompt the
pipeline sees. Saves keep the person's own punctuation; only what WAKA says is held to
the copy rules (no dashes, Save not Keep, inspiration never note). Saving is the signal:
no phase may add a branch that returns nothing for a person who saved. Every number in
this file carries its date, its models and its commit.
