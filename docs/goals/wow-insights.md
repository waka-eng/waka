# Goal: wow insights

Status: Phase 0 built on eval/wow-harness (2026-11-28), not yet run live. Phases 1 to 5 not started. Owner: the founder decides what counts as wow; agikee owns Phase 1; Claude builds the rest.

| Phase | State |
| --- | --- |
| 0. Measure | Built: 8 personas, the judge, `pnpm eval:wow`. Fake mode runs in CI. Live baseline not yet taken. |
| 1. Signal derivation runs for unenrolled profiles | Not started. Owner: agikee. Blocks every live number for a new person. |
| 2. The reader sees the saves | Not started. |
| 3. Generate, critique, revise, select | Not started. |
| 4. A cross-context pass | Not started. |
| 5. The hunch and principles | Not started. |

## Why

The reading is the product (`insight-you-feel-seen-by.md`). The founder's standard is a
sentence the person feels seen by: their own nouns, something no single save says, two
parts of their life joined, said plainly. Today's readings rarely meet it, and nothing
measured that. Every prompt change shipped on taste. Read against the code
(2026-11-28), there are five reasons the output is not wow, each a phase below:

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
| evidenced | Every cited save carries the claim, and the claim needs them. |
| confident | Says it plainly. A claim followed by "Am I close?" is fine. |

**Hard fails.** Any one fails the reading whatever it scored: `horoscope` (true of
anyone who saved anything), `restates_one_save`, `factual_invention`, `dash_punctuation`,
`question_instead_of_insight`. Code detects all five deterministically where it can
(dashes, a bare question, no concrete word from any save, a pasted or single-source save,
numbers and names no save contains) and merges those with the model judge's findings,
so a lenient judge cannot argue past a dash.

**Recall@truth.** Each persona carries 3 to 5 hidden truths: what a perceptive friend
would notice across every save in order. Recall@truth is the share of a persona's truths
that any of its readings reached; the report averages it over personas, so a persona with
no reading counts as zero.

## What exists (built on eval/wow-harness)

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
`--max-calls=n` caps pipeline calls (default 800); `--embeddings=hash` skips the live
embedding road. Live mode takes the production provider from `infra/model-profile.json`
unless `WAKA_GENERATION_PROVIDER` is set.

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
the eight personas (2026-11-28: 16 readings, mean total 7.06, recall@truth 0.16) is a
plumbing number. Do not compare it with a live number, and do not tune prompts against
it. Only a live run, judged by the model, measures wow.

The eval also steps around one production fact on purpose: it injects an embedding
client, because production refuses to embed for an unenrolled profile (reason 1 above).
Live numbers measure what derivation would produce once Phase 1 lands.

## Phases

### Phase 0. Measure (built)

Personas, judge, runner, report, and unit tests for the deterministic parts
(`wow-judge.test.ts`, `wow-personas.test.ts`). Also carries the 40 specific-or-silent
fixtures and `readingSpecificityIssue` from `insight-you-feel-seen-by.md` Phase 2.

Done when: a live baseline is taken on the current path and recorded in this table with
its date, models and commit. **Gate:** if the model judge disagrees with the founder on
more than 2 of 10 readings she scores by hand, fix the rubric before trusting any number.

### Phase 1. Signal derivation runs for unenrolled profiles (owner: agikee)

A new person's saves must derive signals without waiting for embedding enrollment:
either enroll new human profiles at creation, or let derivation run in the legacy space
until cutover. A decision about the embedding migration, so it is agikee's.

Done when: a fresh account's first three saves produce signals in dev; the eval's
injected embedding client can be removed.

### Phase 2. The reader sees the saves

Give synthesis the bounded original words behind each selected signal (the reviewer's
excerpt window already exists), and ask it to name their nouns. Signals choose what to
read; saves supply how to say it.

Done when: live mean `specific` rises by at least 0.5 and horoscope fails halve, with no
rise in `factual_invention`.

### Phase 3. Generate, critique, revise, select

Write several candidate readings, critique each against the six criteria, revise the
best, and select by the judge's score. The reviewer stays the publication gate.

Done when: live mean total rises by at least 1.5 over Phase 2 at no more than three
times the synthesis cost per refresh.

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

## Rules that hold throughout

The judge is never shown to the pipeline, and the hidden truths never enter a prompt the
pipeline sees. Saves keep the person's own punctuation; only what WAKA says is held to
the copy rules (no dashes, Save not Keep, inspiration never note). Saving is the signal:
no phase may add a branch that returns nothing for a person who saved. Every number in
this file carries its date, its models and its commit.
