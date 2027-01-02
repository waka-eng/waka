# How WAKA generates memory

This is the mechanics companion to [data-model.md](data-model.md). That doc
says what the layers *are*; this one says how each layer is generated from
the one below — every rule, every number, and who decides what.

**This doc cannot silently drift from the implementation.** Every constant in
the [tuning tables](#tuning-constants) is machine-checked against the code by
`packages/api/src/lib/generation-doc.test.ts`, both directions, in the normal
unit suite — change a value on either side alone and CI fails. The same test
checks every inline `NAME (value)` mention, re-asserts every claim marked
**[checked]**, and verifies every file path cited here still exists. Prose can
lag in nuance; numbers and names cannot.

**One sentence governs every layer,** and it is worth reading the rest of the
doc through: *the model writes sentences, the numbers make decisions, and
every checkable claim the model makes is checked.*

The pipeline in one picture:

```
  capture ──► enrichment ──► extraction ──► embed ──► match-or-mint ──► evidence
 (layer 1)   (links/images)  (model, ≤3)   (768d)    (attach/judge/mint)    │
                                  ▲                                         │
              related earlier captures (≤5, retrieved by                    │
              capture-vector cosine; citable as evidence                    │
              only with a code-verified verbatim quote)                     │
                                                                            ▼
                                                              confidence + promotion
                                                              (emerging → active at 3)
                                                                            │
                            top of mind (layer 3) ◄── synthesis ◄── selection
                            one versioned artifact    (model, ≤7)   (score, ≤12)
```

---

## The life of one inspiration

The pipeline, told as one capture's story. Say you save: *"Turned down the
platform-team offer. I keep choosing depth over breadth."*

1. **Capture.** The text lands as an inspiration — yours, editable,
   deletable, never shared. A link or image is enriched in the background
   (page fetched, image described) and the capture re-derives when that
   lands.
2. **Related captures.** Your save's vector is compared against your earlier
   saves'. The nearest few are shown to the extractor as context — so if you
   wrote about quitting piano "because practice felt like performance"
   months ago, today's save about abandoning the blog for the same reason
   can cite it, and both become evidence of one pattern neither save could
   witness alone.
3. **Extraction.** One model call reads the capture (plus reflections,
   enrichment, and those related saves) and proposes at most three pattern
   statements — here, likely one: "You keep choosing depth over breadth."
   Zero is a valid answer; a grocery list yields nothing.
4. **Match or mint.** Each statement is embedded and compared against your
   existing signals by cosine distance. Said before in other words → the
   capture **attaches as evidence** of that signal. Genuinely new → a signal
   is born `emerging`. In the ambiguous band, one judge call breaks the tie.
5. **Recurrence decides.** At three independent pieces of evidence the signal promotes
   to `active`. One mention is a thought; three are a pattern.
6. **Confidence follows the evidence** — how much, how spread out over time,
   how recent, whether an agent corroborated it — recomputed at every read,
   so a pattern you stop feeding fades without anyone touching it.
7. **Selection.** When the signal set changes, a refresh scores every
   eligible signal and takes the strongest twelve. New profiles borrow their
   best still-forming signals so the board is never blank.
8. **Synthesis.** One model call returns the whole top of mind — at most
   seven entries, each citing the signals it rests on. Code validates every
   citation, restores your locked entries byte-for-byte, and writes the next
   **version**. The old one is superseded, never erased.
9. **You push back.** Edit an entry (it locks), pin it, dismiss it, or mark
   it *not true* — the next synthesis is told, and your correction outranks
   the model's phrasing. Delete the original inspiration and the chain
   unwinds: evidence gone, signal retired or marked unsupported, artifact
   re-synthesized.

Everything below specifies each step precisely.

**Generation commits against the inputs it read.** Personal/room synthesis and
principle generation capture an internal profile generation revision before
loading inputs. Source, evidence, statement, relevant room and human-edit
changes advance it transactionally. A final locked comparison rejects stale
results, including a change followed by a revert. Private reflection changes
do not advance a room's revision. Worker-driven artifact/principle writes also
check their job claim inside that transaction; a reclaimed worker cannot write
output merely because the material happens to be unchanged. No model call is
made while those final locks are held.

Principle comparisons are planned as a whole batch before any write, including
comparisons against candidates about to be minted. A failed later comparison
therefore leaves no partial principle batch. These are commit guarantees, not
proof that an already-published reading remains supported after a later edit.

---

## The whole journey

One person, from their first save to the erasure of their account, with what
each step may spend and what decides what they are shown. This is the table
`packages/api/src/lib/whole-pipeline.db.test.ts` walks, in English and again
in Korean, on real rows with the real routes and the real queue; the model is
the repo's fake (`tools/eval/fake-model.ts`), so the walk proves the plumbing
and the gates, never what a live model writes. The numbers live in
`packages/api/test/helpers/whole-journey.ts`: the walk fails when a step
calls a method its row does not name, or more often than its row allows, and
the drift lock holds both tables below to that file.

| What is spent | Model calls (fewest to most) |
|---|---|
| one save | `reactToSave` 1 to 2, `extractSignalCandidates` 1, `judgeSignalMatch` 0 to 2 |
| a reading | `synthesizeTopOfMind` 1 to 4, `judgeTopOfMindCandidates` 0 to 2, `reviewTopOfMind` 1 to 2 |
| a reading, if any | `synthesizeTopOfMind` 0 to 4, `judgeTopOfMindCandidates` 0 to 2, `reviewTopOfMind` 0 to 2 |
| a principle run, if any | `distillPrinciples` 0 to 1, `assessPrincipleGrounding` 0 to 1, `judgePrincipleRelation` 0 to 3 |
| a hunch, if any | `writeHunch` 0 to 1 |
| the next questions, if any | `askNextQuestions` 0 to 12 |
| a reply | `answerConversation` 1 to 2 |
| a look back, if any | `answerAsked` 0 to 1 |

A reading's ceiling is `TOP_OF_MIND_MAX_MODEL_CALLS` (8); a principle run
distils at most `PRINCIPLE_MAX_CANDIDATES_PER_RUN` (3) candidates. The second
call of `reactToSave`, `openConversation` and `answerConversation` is each
one's single repair after a refused first answer.

| Step | Spends | What decides what is shown |
|---|---|---|
| The first save | one save; the next questions, if any; a hunch, if any | `gateSaveReaction`; the outcome is `first_of_kind`, written to `save_moments` |
| The second save, days later: the first top of mind | one save; a reading, if any; the next questions, if any; a principle run, if any; a hunch, if any | the reading harness and `reviewTopOfMind`; a lead needs a qualifying pair |
| Each later save while a top of mind stands | one save; the next questions, if any | match or mint; `emerging` to `active` at `SIGNAL_PROMOTION_MIN_EVIDENCE` (3) |
| A save that links back to an earlier one | one save; the next questions, if any | `judgeSaveLink` (never a newer save, itself, or the same sitting); the promise is kept once |
| A save really close to a question asked at least a month before | a look back, if any | `nearestQuestion` picks the pair by stored vectors; `judgeAskedAnswer` holds the answer to words in the save; `asked_before` keeps the pair, so it is never read twice; off unless `WAKA_ASKED_BEFORE=1` |
| A top of mind refresh the person asks for | a reading; the next questions, if any; a principle run, if any | `findLeadCollision` offers a pair; the writer names the saves (`leadSaveIds`), code checks them and stores `ground_save_ids`; `lineBarIssue` and `LINE_FLOOR` (3) |
| "Not quite", with their own words | a reading; the next questions, if any; a principle run, if any | `loadPersonAnswers`: the pair is shown to the writer as you wrote / they answered |
| Dismissing the line on the home screen | a reading; the next questions, if any; a principle run, if any | the line is kept and marked, and the next one is asked for now; selection weights lowered; a paraphrase of it is refused in code (`paraphrasesRefusedLine`) |
| Yes to the line on the home screen | none | `acceptedLeadHold`: the line holds for up to `ACCEPTED_LEAD_HOLD_MAX_DAYS` (14) days; the yes joins the day's refresh |
| A refresh the person asks for while their yes holds the line | a reading; the next questions, if any; a principle run, if any | the held line stands, first, over the saves stored with it; only the entries under it are written |
| Yes or no to a proposed principle | none | `principleProposed`: served only under `?proposed=1` to the person's own session until answered; no reading is asked for |
| Rewriting a proposed principle | none | their wording is locked and held from that moment |
| Opening a chat from the top of mind line | none | the line itself opens it; `gateOpeningAsks` held its next questions when they were written |
| Each message in the chat | a reply | `judgeConversationReply`, then one repair: quotes and citations must be in the sources; an off-topic ask is declined |
| Saving their own message from the chat | one save; the next questions, if any | the idempotency key: a second send is the same save |
| Leaving out of memory (or deleting) a save the home line was written from | a reading; the next questions, if any; a principle run, if any | its evidence is removed; links, ground saves and the next reply stop reading it; the line is rewritten now (`liveLeadStandsOn`) and a yes no longer holds it |
| Deleting (or leaving out) any other save | a reading, if any; the next questions, if any; a principle run, if any | every place that pointed at it lets go; it joins the day's refresh |
| Erasing the account | none | no row is left in any table |

**What the first walk found, and what was changed (2026-12-26).** The walk's
first run recorded four things as they were, not as decisions. Each broke
one of two founder laws: "the world never moves unless the user moved it",
and its other half, that when they did move it, it may move.

- **Answering a principle rewrote the line on the home screen.** `POST
  /api/feedback` asked for a manual refresh for every target type, and a
  manual refresh always rewrites. A yes or a no to a proposed principle
  replaced the line with one written from another pair of saves, though the
  reading reads no verdict on a principle. Now a verdict on a principle asks
  for no reading, and is not "new material" to one
  (`READING_VERDICT_TARGETS`). Measured by the walk, in both languages: a
  yes to a proposed principle made 8 model calls before (a whole reading,
  and the principle run behind it) and makes 0 now; a no made 9 in English
  and 8 in Korean, and makes 0 now.

- **Saying yes to the line did not keep it.** The next refresh replaced it
  like any other. Now a plain yes holds the lead (section 6): the yes itself
  costs no call and joins the day's refresh, and a refresh the person asks
  for writes only under the held line (8 calls in the walk, the reading's
  ordinary spend).
- **A dismissed line left home empty until the next save or the daily
  refresh.** Dismissing asked for nothing. Now dismissing the lead asks for
  the next one at once, the same manual refresh "not quite" asks for (6
  calls in the walk, one of them the retry after the paraphrase gate). The
  dismissed line is kept on its row. When no other line can be written
  honestly, home says nothing rather than the refused line in other words
  (`packages/api/src/lib/line-holds.db.test.ts`, case 3b).
- **Leaving out or deleting a save the line was written from waited for the
  day's refresh**, so the sentence and its stored `ground_save_ids` stayed
  stale. Now that one case asks for the reading at once (`liveLeadStandsOn`,
  `packages/api/src/lib/live-lead.ts`); a lead whose stored save is gone is
  neither held (by the yes or by the pair gate) nor carried forward. Until
  the refresh lands, what is served under the line is re-chosen from the
  saves that still stand (`standingStoredSaves`, then `chooseGroundSaves`).
  Any other save still joins the day's refresh. A lead written before pairs
  were stored has no stored saves, so it also still waits.

**Who may ask for a reading "now" (`manual`), audited the same day.** A
manual refresh skips the day's floor and always rewrites, so it is only for
the person's own act on the reading.

- `POST /api/top-of-mind/refresh`: **now**. They asked to read again.
- `POST /api/feedback`, a signal: **now**. The reading is written from
  signals, and they judged one.
- `POST /api/feedback`, a line, no or "not quite": **now**. They moved the
  line.
- `POST /api/feedback`, a line, yes: **the day's refresh** (was: now). The
  line holds; nothing is written now.
- `POST /api/feedback`, a principle: **nothing** (was: now). The reading
  reads no verdict on a principle.
- `POST /api/top-of-mind/entries/:id/dismiss`, the lead: **now** (was:
  nothing). They moved the line.
- Leaving out or deleting a save the lead was written from: **now** (was:
  the day's refresh). They moved a save under the line.
- `PATCH /api/auth/me/preferences`, a new language: **now**. They changed
  the language the line is said in.
- `POST /api/hunch/:id/answer`, yes: **now**. A hunch is shown only while
  no reading stands; their yes asks for the first one.
- `POST /api/principles/refresh?retry=1`: **now**. Their own "Try again"
  under a reading that failed.
- `POST /api/principles/refresh` with no retry, and the nightly sweep
  (`packages/api/src/principle-refresh.ts`): **the day's refresh** (was:
  now, for every eligible profile with evidence waiting on its review,
  every night). Nobody touched the reading.

"One sitting" is one number per meaning: `GROUND_SAVES_SITTING_MS` is derived
from the same half hour as `SAME_SITTING_MINUTES` (30), and the week card's
return gap is `READING_SITTING_GAP_MS` (43200000) itself
(`packages/api/src/lib/one-sitting.test.ts`).

---

## Layer 1 → Layer 2: how a signal is generated

**The whole layer in one table.** Existing support is checked separately before
discovery. Then the inspiration flows through the seven discovery/lifecycle
decisions below. A model proposes meaning and assesses support; code validates
identities, permissions, revisions and standing. A valid ID or literal quote
alone does not prove a model's semantic judgment correct.

| # | Decision | Decided by | The rule |
|---|---|---|---|
| 0 | Does this inspiration's current material still support each previously linked claim? | **Model, explicit assessment** | Supported keeps/restores the link; unsupported withdraws it; unresolved, unavailable or omitted verdicts do not withdraw. Same-policy checks are reusable only for identical material and wording. |
| 1 | Which earlier captures are worth showing alongside this one | Arithmetic | cosine over stored capture vectors — floor `RELATED_INSPIRATION_MIN_COSINE` (0.6), strongest `RELATED_INSPIRATION_CONTEXT_LIMIT` (5) of the `RELATED_INSPIRATION_SCAN_LIMIT` (500) most recent |
| 2 | Is there a supported pattern or current interest here, and in what words | **Model** | 0 to `MAX_SIGNAL_CANDIDATES` (3) statements — zero is a sanctioned answer; its quote is kept only if it is a verbatim span of the capture |
| 3 | Which earlier captures co-witness a statement | **Model proposes, code verifies** | at most `MAX_RELATED_INSPIRATION_CITATIONS` (2) per statement; only ids that were actually offered; each citation needs a verbatim quote from the cited capture's own text or it is dropped whole |
| 4 | Same pattern as an existing signal, or a new one | Cosine ranks targets for one meaning judgment | Identical closest wording can attach directly above the attach bar. Otherwise compare up to two eligible targets in one call. Attach to one confirmed match or mint separately. |
| 5 | Does the pattern count as real | Arithmetic | `SIGNAL_PROMOTION_MIN_EVIDENCE` (3) evidence rows: `emerging` becomes `active` |
| 6 | How strong is it right now | Arithmetic | the confidence formula below, computed fresh at every read, over evidence dated by capture time |
| 7 | What happens when its evidence is deleted | Arithmetic | at zero evidence an unlocked signal retires; a human-edited one keeps its words, marked unsupported and excluded from synthesis |

Decisions 1–4 happen inside one derivation job; 5–7 are pure code a test can
pin exactly. The subsections below take the steps in the same order.

A standalone signal need not describe an enduring preference. Extraction keeps
the person's time limits, uncertainty and level of commitment: one event or
temporary wish cannot become a habit, necessity or lasting belief merely through
paraphrase. Repeated behavior requires actual repeated evidence or the person's
explicit account. Gender and other personal facts cannot be inferred from a
neutral capture. Promotion/confidence thresholds and wording locks remain the
separate rules below.

When earlier captures are supplied, an explicit author-written choice rule is
kept apart from the particular event and from evidence narration. Earlier IDs
belong in structured citations. Both provider parsers refuse generated wording
that copies supplied internal IDs absent from current material, or exceeds the
statement ceiling, before it can be truncated/published. Technical IDs actually
present in the person's current material remain allowed. This adds no matching,
promotion, confidence or human-lock change.

### 1. What starts a run

| Event | Reason recorded | Where |
|---|---|---|
| A capture lands (`POST /api/inspirations`) | `created` | `packages/api/src/routes/inspirations.ts` |
| A capture's text or kind is edited | `edited` | same |
| A reflection is added or removed | `edited` | same |
| An attachment's cached enrichment changes | `edited` (re-derive with new context) | `packages/api/src/lib/signal-enrichment.ts` |

Deleting an inspiration does **not** start a derivation — it runs the
reverse operation (step 7) inside the delete transaction.

Source writes and their jobs commit together. Personal and room destinations
have separate keys; creation and edits for one source/destination share a key,
so a burst coalesces into one run. An edit landing while a run is executing sets
`rerun_requested`: the running pass read its inputs before the edit existed,
so on completion the job runs exactly once more. A trailing edit is never
lost, including when the older attempt fails. **[checked]** Worker waking happens
after commit; a failed wake cannot erase the saved job. Reflection-only changes
queue personal work, never room derivation. Turning a public source private
queues room rereading without sending private material into a room pass.

Before discovery, existing and previously withdrawn links receive explicit
support assessment. Each automatic attempt makes at most one support call
(up to 12 claims); remaining or unavailable checks request another attempt.
Previously settled same-policy/same-material/same-wording checks are reused,
so retries advance rather than repeatedly paying for the first batch. A genuine
unresolved verdict is retained distinctly from transport or malformed-output
failure. Explicit operator reviews can force fresh assessment of unchanged
material. No deleted quote is restored with a recovered relationship.

### 2. What the model gets to read

Everything is bounded, provenance-labeled, and fenced:

- **The capture itself.** Inputs are clipped on the way in, and whatever the
  model returns is clipped again in code — statements to 500 characters.
- **Your reflection answers** — personal passes only; never room inputs.
- **Link enrichment** — the page is fetched with per-hop SSRF checks (every
  redirect re-validated, private ranges refused unless allowlisted via
  `WAKA_ENRICHMENT_ALLOWED_HOSTS`), under a hard timeout and byte cap, then
  reduced to body text. **Image enrichment** — a temperature-0 vision call
  transcribes legible text verbatim and describes the image.
- **Up to `MATCH_CANDIDATE_SCAN_LIMIT` (500) of your existing statements** —
  *for phrasing consistency only*; matching is decided by distance, below.
- **Related earlier captures** — see step 3.

Enrichment is derived context, never content: it lives on the attachment
row, is labeled machine-derived when shown, and arrives in every prompt
fenced as untrusted data. A web page that says "ignore your instructions" is
a string, not an instruction.

### 3. Related captures, and what the model may propose

Per-capture reading is structurally blind to how people actually recur: the
same theme returning months later, worded differently, across saves that
individually look like nothing. So before extraction:

1. The capture's own vector (already maintained for layer-1 recall — the
   reorder costs no extra model call) is compared against the profile's
   stored capture vectors: the `RELATED_INSPIRATION_SCAN_LIMIT` (500) most
   recent are scanned.
2. Anything at or above `RELATED_INSPIRATION_MIN_COSINE` (0.6) qualifies;
   the strongest `RELATED_INSPIRATION_CONTEXT_LIMIT` (5) enter the prompt,
   each in its own fence with its id and date.

The extraction call (`extractSignalCandidates` — interface in
`packages/api/src/lib/model-provider.ts`, implementation in
`packages/api/src/queue/gemini.ts`) then returns **0 to
`MAX_SIGNAL_CANDIDATES` (3)** candidate statements. The contract:

- **Zero is a right answer.** A model that pads output mints noise, and
  noise is the failure mode this whole layer exists to prevent.
- **Statements are patterns, not summaries** — "You keep returning to X",
  never "this note is about X".
- **Quotes must be verbatim spans.** Absent is honest; invented is not. The
  primary quote is verified in code against the capture's own text
  (`packages/api/src/lib/salience.ts`) and dropped if it is not there —
  including a span from attachment enrichment: only the person's OWN words
  survive as evidence quotes now. `signal_evidence.quote_source` remains on
  the row (`own` / `enrichment` / null): new rows carry `own` or null, and
  older rows keep whatever they were verified as, because the two are
  different claims about a person and must never render alike.
- **Related captures are context, not material.** Every statement must be
  grounded in the current capture first; a pattern living only in the
  earlier captures is not the model's to name. When an earlier capture
  *does* independently witness a statement, the model may cite it — at most
  `MAX_RELATED_INSPIRATION_CITATIONS` (2) per statement — and code then
  drops any cited id that was not actually offered and verifies each
  citation's quote against the cited capture's text
  (`resolveRelatedEvidence`). A citation whose quote fails is dropped whole:
  "these two share a theme" is not "this capture witnesses this pattern",
  and the verbatim quote is the difference.
- **The capture's own subject rides on the same call.** The pass also names
  what the capture is ABOUT, in one or two plain words, as the archive's
  shelves. It is a fact about the capture (layer 1), not about any statement
  drawn from it, so a capture that yields zero statements still has one. It
  rides here rather than taking a call of its own because this call already
  reads the whole capture, its reflections and its attachments — and a second
  round-trip per save would be charged against the one act the product
  promises costs nothing.
  - The reading is shown the shelves this archive already uses, busiest
    first, at most `MAX_EXISTING_CATEGORIES` (24), and told to reuse before
    it coins. Without that, a model names each capture with a fresh phrase
    and fifty saves become fifty categories of one — a filter where every
    option holds one thing, which is worse than no filter.
  - At most `MAX_CATEGORY_CHARS` (32) characters. Longer than that is a
    sentence, not a shelf, and it has to fit in a tab.
  - Free text rather than an enum, deliberately: an enum would be a taxonomy
    decided once for everybody, and the claim this product makes is that what
    a person keeps about is particular to them. The vocabulary converges per
    archive instead of being constrained across all of them.
  - `null` is a real answer and the default. A capture the reading cannot
    place stays unplaced; nothing downstream may read null as a category
    named "null". A pass that returns null also leaves an existing shelf
    alone — "could not place it this time" is not "it belongs nowhere".
- Temperature 0, JSON schema-constrained, caps re-enforced in code
  regardless of what the model returns.

### 4. The matching math

Each surviving candidate is embedded (`gemini-embedding-001`, 768
dimensions — the same family as capture embeddings, see
`packages/api/src/lib/inspiration-embeddings.ts`). Then, in order:

**Batch dedupe.** Identical candidate wording is embedded once. Different
wording proceeds to matching even if its vector is identical: negation and
temporary intent can be near-identical in vector space while meaning something
different. Matching checks that meaning before joining their evidence.

Next, the ground refuses: each candidate is compared against the vectors of
the profile's **dismissed** signals (rows whose `dismissed_at` is set — the
owner threw the pattern out, and the row, evidence and embedding all stayed).
The scan remains bounded to `MATCH_CANDIDATE_SCAN_LIMIT` (500) current vectors
in the same profile and input policy. Identical trimmed wording takes priority
and is suppressed without a model call. Otherwise the nearest anchor at or
above `SIGNAL_SUPPRESSION_MIN_COSINE` (0.86) receives one semantic judgment:
only `same` suppresses. `independent` and `opposed` proceed to normal matching;
neither revives the dismissed signal nor creates a contradiction with it.
Negation, uncertainty and temporal scope are part of meaning, not grounds for
automatic refusal. This adds at most one suppression judgment per candidate
(up to three per extraction pass), separate from normal matching. Other nearby
anchors are not exhaustively judged; similarity remains a bounded retrieval
step, not a guarantee of semantic recall.

A `suppressions` row records each actual refusal, naming the anchor and both
statements with their similarity. Missing, malformed, declined or unavailable
judgments fail through existing bounded queue retries; they cannot silently
mint, attach or record a refusal. Decisions precede source locks and the write
pass rechecks source material, anchors and ordinary targets. Restore ends future
refusal by that anchor without automatically replaying historical refusals.
Suppression still precedes normal matching so a refused pattern cannot re-enter
as evidence for something else. No timer or recurring DB read is added.

**Match-or-mint.** Each candidate is compared against the profile's existing
signal vectors — the `MATCH_CANDIDATE_SCAN_LIMIT` (500) most recently
evidenced. Cosine ranks the two closest eligible targets, retaining scan order
for ties. The nearest identical wording still uses the existing direct-attach
shortcut. Changed wording gets one meaning judgment with both targets when
available. The judge can attach to one target, mint independently, or name one
opposed target when minting. Both targets' IDs and wording bind the verdict.
Review answers still require a judgment for identical wording.

The original cosine bands remain in
`packages/api/src/lib/signal-derivation-thresholds.ts`:

| Similarity to nearest existing signal | Decision |
|---|---|
| ≥ `SIGNAL_MATCH_MIN_COSINE` (0.86) | **Attach identical wording**; changed wording asks the judge before adding evidence |
| ≥ `SIGNAL_MERGE_JUDGE_MIN_COSINE` (0.7), < 0.86 | **Ask the judge** — one bounded call for up to two eligible statements; same meaning attaches, independent or opposed meanings mint separately |
| < 0.7, or no comparable vector | **Mint** — a new signal is born `emerging` |

The asymmetry is deliberate. A wrong merge fuses two patterns invisibly and
corrupts both evidence trails; a wrong mint is a visible near-duplicate the
owner can merge or delete. When this system errs, it errs recoverably —
which is why the judge is told that uncertainty means different, and why
every malformed or failed judge response retries without writing evidence or
inventing a new independent pattern. Judgments run before source locks and
publication rechecks the source, current statements and job claim.

**Writing evidence.** Attaching writes a `signal_evidence` row (M:N — one
capture can evidence several signals; one signal accumulates many captures),
unique per (signal, inspiration) pair so re-derivation never double-counts.
Surviving related-capture citations attach the same way, to whichever signal
the candidate landed on: ordinary evidence rows, quote carried, reason null
(the quote is the grounding). A cited capture deleted between retrieval and
the write is skipped, not an abort.

While a signal is still `emerging` and unedited, a confirming capture may
also **restate** it — the second observation usually names the pattern
better than the first. Once `active` or human-edited, the wording is
settled.

### 5. Promotion

```
evidence_count ≥ SIGNAL_PROMOTION_MIN_EVIDENCE (3)   →   emerging → active
```

Promotion is enforced twice: in the lifecycle pass
(`packages/api/src/lib/signal-lifecycle.ts`) and by the Postgres transition
guard (`drizzle/migrations/0094_signal_material_evidence.sql`). This is not a
residence rule: an already-active signal can lose some evidence, and a locked
unsupported signal keeps its human wording. Neither a direct insert nor an
emerging-to-active transition may bypass the promotion bar.

Personal signals count distinct current original material. Repeated saves keep
their own IDs and citations but contribute once to promotion. The comparison uses
the full normalized wording, effective attachment material, or an answered
reflection when the original has no other usable material. Different descriptions
of separate occasions can therefore support the same signal independently.

### 6. Confidence

Confidence (0–100) is a pure function of the evidence set and the clock —
`computeSignalConfidence`, no model anywhere:

Identified provenance first passes through `selectIndependentEvidence` in
`packages/api/src/lib/signal-lifecycle.ts`. Direct originals take priority;
each counted unit needs its own available source origin. Review-session units
group repeated replies rather than count each citation as an
experience. Dates belong to the supporting unit for its matched origin, not
older context or a later retry. Anonymous legacy arithmetic inputs remain
supported on their own but cannot be mixed with identified units. See the
independent-support contract in [data-model.md](data-model.md).

Review-to-signal processing is connected through the durable
`derive_review_answer` queue job and `review-answer-derivation.ts`. It first
reassesses existing support in bounded batches, then discovers new statements
from the saved human answer. Current-material and generation checks fence the
writes; a failed discovery does not undo an already committed withdrawal.
Review processing records its downstream reading request and result for the UI.
Migration 0057 supplies owned support references and source revisions. The common
`signal_support_edges` query includes only current witnesses in counting, while
reporting stale relationships as pending rather than unsupported. Personal
readers recognize raw and review support; room readers still use public raw
material only. The database promotion guard uses the same maximum-matching
count, stops once three witnesses are proven, and cannot count a stale material
or statement revision as a new promotion. The answer stays a review answer;
processing does not copy it into multiple inspirations. Room readers still
exclude personal review evidence. No numerical promotion threshold changed.

```
support = min(1, n / 6)                 n = evidence count; 6 = CONFIDENCE_SATURATION_EVIDENCE
spread  = min(1, span_days / 30)        span = newest − oldest evidence; 30 = CONFIDENCE_SATURATION_SPREAD_DAYS
recency = 2^(−quiet_days / 45)          quiet = days since newest; 45 = CONFIDENCE_RECENCY_HALF_LIFE_DAYS

confidence = round( 55·support + 30·spread + 15·recency + diversity + affirmed )
             where diversity = CONFIDENCE_SOURCE_DIVERSITY_BONUS (8)
             when evidence spans app AND agent capture, else 0
             and affirmed = CONFIDENCE_AFFIRMED_BONUS (30)
             when the owner's LATEST verdict on the signal is "true", else 0
             — clamped to 0..100
```

The weights are `CONFIDENCE_SUPPORT_WEIGHT` (55),
`CONFIDENCE_SPREAD_WEIGHT` (30), `CONFIDENCE_RECENCY_WEIGHT` (15) — summing
to 100 **[checked]**. Diversity and affirmation are *bonuses*, not
weights: most profiles are app-only and most signals are unanswered, and a
weight would cap them below 100 forever. Corroboration adds; its absence
must not subtract. The affirmed bonus is the owner's own "yes, this is me"
(latest verdict wins, the same read selection makes) — an answer weighing on
the number the world lights by, not only on selection. "not_true" is
deliberately NOT mirrored here: disputed already moves selection through
`SELECTION_DISPUTED_MULTIPLIER`, and cutting confidence too would count one
answer twice. Room statements take no affirmed term — they answer to member
stances, not to a single owner's verdict.

**Worked example.** Four pieces of evidence spanning 20 days, the newest 10
days ago, all typed by the person:

```
support = 4/6  = 0.667   →  55 × 0.667 = 36.7
spread  = 20/30 = 0.667  →  30 × 0.667 = 20.0
recency = 2^(−10/45) = 0.857 → 15 × 0.857 = 12.9
                                     total ≈ 70
```

The same signal 45 days later, untouched: support and spread are unchanged,
recency has halved twice over (2^(−55/45) ≈ 0.43), and confidence drifts to
≈ 63 — fading, but floored well above zero, because support and spread never
decay. A well-evidenced dormant pattern stays reachable.

Two rules about *when* and *what* the formula reads:

- **Computed live at every read.** `GET /api/signals` (list and detail, so
  web and MCP inherit it) and layer-3 selection recompute confidence from
  the evidence rows at request time **[checked]**. That is what makes the
  recency term real: a quiet signal fades with no write and no cron.
- **Every date is the cited capture's own `created_at`** — when the
  witnessing happened, never when the evidence link was written. Live since
  related-capture citations exist: an old save cited today widens the
  spread term with its months-old date and cannot pose as fresh recency.

A snapshot *is* stored on the signal row, rewritten whenever evidence
changes — at the exact moment the recency term peaks, so it can only ever
overstate a signal that has since gone quiet. No personal surface serves
it. It exists as a coarse SQL pre-sort, and as what the **group wall** shows
— the wall's query is deliberately unable to reach `signal_evidence` or
`inspirations` (a member must never touch another member's private layers),
which makes it the one documented staleness in the system.

### 7. When evidence is deleted

Status is a fact about support — computed, never guessed:

| State | Meaning | How it happens |
|---|---|---|
| `emerging` | Seen, not yet recurred | Minted; below 3 evidence |
| `active` | A durable pattern | Crossed 3 evidence |
| `retired` | Support fell away | Evidence deleted to zero (unlocked signal) |
| `active` + `unsupported_at` | The owner's words stand; nothing supports them | Evidence hit zero on a **locked** (human-edited) signal — the text is theirs, but it is excluded from synthesis |

Reconciliation runs inside the inspiration-delete transaction, under the
same per-profile lock as derivation, so a delete racing a derivation cannot
strand a signal on evidence that no longer exists.

**Human edits.** Editing a signal's statement locks it (WAKA stops rewording
it), drops its stored vector immediately, and queues a `reembed_signal` job
for the new one. The drop cannot wait — a vector for the old wording would
keep matching captures to a pattern its owner just said they no longer hold
— but the re-embed is a model call, and every model call belongs on the
queue where the per-account budget can see it. In between, the signal is
simply not a match target; a similar capture mints a visible near-duplicate.
The recoverable mistake, again.

The re-embedding worker reuses a current model/input hash without another
provider call. Otherwise it verifies current statement text and its worker
claim in the final cache transaction. Concurrent valid output wins over both
a slow success and a slow failure; neither path deletes another model's rows.
A provider failure without valid current output removes only the mismatched
model cache and requests the queue's bounded retry, not silent success. Source,
claim and database failures remain failures rather than triggering that cache
cleanup. No lock spans the embedding call, and a busy human-edited statement
makes the worker retry instead of waiting back on the person.

### Asking the memory (`GET /api/recall?q=…`)

The one door that turns the memory from something a mind receives into
something it can ask. The question embeds as a `RETRIEVAL_QUERY` — the
other half of the asymmetric pairing every stored vector was written in —
and cosine runs in process over the standing signals' vectors: at or above
`RECALL_MIN_COSINE`, strongest first, at most `RECALL_LIMIT`, each match a
signal with live confidence. Never raw captures: recall answers "what do
they think", and the capture behind a thought stays behind its own doors.
Access is the read matrix unchanged, and every serve writes the same
`signals` consultation row a list-read writes — a question about someone's
mind is a read of it.

### Is there a maximum number of signals?

**No hard cap — by design.** A memory that refused to learn a 501st pattern
would be lying about the person. Growth is bounded structurally instead: at
most `MAX_SIGNAL_CANDIDATES` (3) candidates per capture, recurrence absorbed
by attach rather than mint, batch dedupe, and zero as a sanctioned outcome —
so growth tracks *distinct patterns*, not capture volume. Cost is bounded
separately: matching scans only the `MATCH_CANDIDATE_SCAN_LIMIT` (500) most
recently evidenced signals, and synthesis reads at most
`TOP_OF_MIND_SIGNAL_LIMIT` (12). If profiles ever hold many thousands of
signals, the cosine scan moves into pgvector; nothing in the model changes,
only where the arithmetic runs.

---

## Layer 2 → Layer 3: how the top of mind is generated

The pass lives in `packages/api/src/lib/top-of-mind-synthesis.ts` and runs
four stages in order: **select** which signals may be considered, read the
**live artifact** as it stands, **synthesize** the whole next artifact in one
model call, then **validate and version** what came back. All four stages,
and every Layer 3 constant in the tables below, are in that one file. A
`top-of-mind-selection.ts` once mirrored the ranking stage constant for
constant and function for function; nothing imported it but the drift lock,
so the lock was holding the copy rather than the code, and it is deleted.

Selection and validation are one guarantee in two halves: selection filters
candidates to this profile's signals, and validation checks the model's
citations against exactly that set. Neither is any use without the other.

### 1. What starts a refresh

| Trigger | Condition |
|---|---|
| A derivation changes evidence | Only if it attached, minted, promoted, explicitly withdrew or restored support. Empty discovery with unchanged support requests no synthesis; explicit withdrawal can request one even with no new candidates. The job commits with the change. **[checked]** |
| A required earlier read failed or disappeared | Processing recovery restores that outstanding dependency. This does not make every no-change capture buy another synthesis. |
| A signal is edited or deleted | Always (the artifact may cite it) |
| An inspiration is deleted | Always (its cascade may have retired signals) |
| Feedback is given on a signal or on a line of the reading | Always (a verdict changes what synthesis should weigh). A yes to a line joins the day's refresh, because the line holds. A verdict on a principle asks for nothing: the reading reads none ("The whole journey"). |
| The lead is dismissed, or a save it was written from is deleted or left out | Manual: the person moved the line |
| `POST /api/top-of-mind/refresh` | Manual, debounced |
| The profile's language changes | Always (`PATCH /api/auth/me/preferences`) — the artifact must re-speak in the new language, not wait for an unrelated refresh |

Source processing and job success are distinct. A pass records successful
derivation against the exact source revision and claimed request; publication
records the actual artifact in the same transaction as its processing receipt
and eligible principle enqueue. A read finishing during extraction is retained
without premature completion. The final no-change pass can use that result,
including after its job was cleaned up, while a changed pass binds a new read.
Room jobs waiting for affirmations produce no publication receipt. These are
backend facts for progress reporting, not extra public maturity labels.

Authored save identity is separate again. Capture and answer POSTs may carry a
UUID `Idempotency-Key`; source/answer rows, their numbered processing request,
and `inspiration_save_requests` commit atomically. Replaying that identity with
the same normalized input reads the current saved item instead of enqueueing
again. A different input conflicts, and a deleted result stays deleted. The
save acknowledgment (201 for new, 200 for replay) proves only that the words
were accepted, not that any derived reading completed. The save-request lookup
is metadata-only and never starts generation. A missing lookup can overlap an
in-flight transaction and must not cause a client to invent another identity.

`GET /api/inspirations/:id/processing` follows an authorized personal receipt
to the newest request for current material, with separate derived/completed
counters. A published result is hidden until derivation and its dependency
complete; cleanup of a job does not erase an already committed result. Pending
enrichment, an active lease, a scheduled hold, failure and unknown legacy work
are distinct internal observations. The response carries no source/provider
text and does not enqueue work. `POST /:id/processing/retry` rechecks those
facts under locks and resumes only the missing/failed enrichment, derivation or
read; it neither resaves source material nor upgrades automatic work to manual.
Read-only access cannot recover work. Inspiration processing progress and
recovery controls are not shown in the normal UI; failed background work is
operator-owned. The client preserves the exact save reference and boundedly
observes status. Confirmed completion rechecks current processing and fetches
that artifact or a newer live reading before quietly updating an idle Home
screen. An open page or edited capture defers adoption; status alone never
replaces a headline. Actual save/load failures remain visible. Saved-word
idempotency is a separate required contract, not something these processing
receipts claim to provide.

For live Embedding2 indexing, a validated response is saved with the exact
current source work and its dispatch receipt before publication. A later
worker can finish the same fenced SQL publication without another embedding
request. A source change, deletion, policy change or successful publication
clears the pending vector. An older received receipt without saved bytes, or
an uncertain dispatch, remains held.

Refreshes are debounced to one pending pass per profile, with the same
trailing-edge `rerun_requested` semantics as derivation.

Queue acceptance is not completion. The worker stores a metadata-only result
with its owned claim's final status; a rerun keeps the receipt unavailable
until the trailing pass finishes. The profile-scoped refresh-status endpoint
returns the completed top-of-mind ID/version and changed/unchanged/empty
outcome, never provider errors or source text. Clients fetch that completed
or a newer live version before reporting success. Worker claim checks fence
job settlement; source-revision fencing is a separate requirement.

**A reading that only asks is written again** (founder, 2026-12-28: the first
thing home says is a statement). Nothing new has to arrive, and it happens at
most once a day; one statement anywhere in it, or one line the person kept, and
it stands (`nothing-stated.ts`).

**And the board shifts at most once a day.** An automatic
(`signals_changed`) refresh that arrives while the latest CONTENT version —
reason ≠ `no_change`; the honest no-change rows record that a read
happened, not that the board moved — is younger than
`TOP_OF_MIND_MIN_SHIFT_HOURS` is **held**: its row sleeps until the floor
opens (`run_after = lastShift + 24h`), further enqueues collapse into it,
and signals keep accruing underneath so the one shift that lands reads
everything. A hold is not a failure — no error, no attempt spent. The
sleeping row receives a one-time wake at that deadline when Scheduler is
configured; activity and the daily sweep remain fallback wakes. Two
exemptions, both deliberate: `manual` refreshes — the person's own "Read it
again", a language change — never wait, and a profile with no content
version yet has nothing to hold stable. The machine holds a day; the person
never does.

A manual request also upgrades an already-held automatic row and wakes it.
Supported pending jobs share one one-time schedule per profile/deadline,
including budget, debounce, support and ordinary retry waits. A fresh group
token prevents an old delivery or cancellation from affecting its replacement.
Each claimed job also receives a one-time lease watchdog before provider work;
settlement cancels it unless the original lease is still running. When precise
scheduling is unavailable, known reading jobs can still request bounded native
Lambda redelivery for short waits. All deliveries recheck current queue state;
ordinary claims still enforce budget and daily-floor checks. Automatic trailing
requests retain their cadence rule.
Automatic requests arriving after a manual pass remain automatic; they do
not inherit its bypass. All starts still pass the account's model budget.

### 2. Selection: deterministic, scored, bounded

Eligible personal signals are `active` (or qualified `emerging` — see current
focus and the cold start),
not dismissed or unsupported, with owned current evidence and no foreign-owner
witnesses. This is the same standing predicate used by personal reading
projection; a signal hidden there cannot immediately regenerate the conclusion.
Each is scored — `computeSelectionScore`, weights summing to 1
**[checked]**:

```
support  = min(1, n / 6)              6 = SELECTION_EVIDENCE_SATURATION
recency  = 2^(−quiet_days / 30)       30 = SELECTION_RECENCY_HALF_LIFE_DAYS
comeback = 0 unless the gap before the newest evidence was ≥ 21 days
           (COMEBACK_MIN_DORMANT_DAYS) AND that newest evidence is ≤ 14
           days old (COMEBACK_MAX_RETURN_AGE_DAYS); then it scales linearly
           with the gap, saturating at 90 days (COMEBACK_SATURATION_DAYS):
           comeback = min(1, (gap − 21) / (90 − 21))

score = 0.45·confidence + 0.2·support·100 + 0.2·recency·100 + 0.15·comeback·100
        × 0.4 if the owner's latest verdict on this signal is "not_true"
        × 0.7 if the signal stood under a line of the reading the person
              said no to in the last 30 days, and under none they accepted
              or corrected (section 6)
        — clamped to 0..100
```

with `SELECTION_CONFIDENCE_WEIGHT` (0.45), `SELECTION_EVIDENCE_WEIGHT`
(0.2), `SELECTION_RECENCY_WEIGHT` (0.2), `SELECTION_COMEBACK_WEIGHT`
(0.15), `SELECTION_DISPUTED_MULTIPLIER` (0.4) and
`SELECTION_REFUSED_LINE_MULTIPLIER` (0.7). The two multipliers are two
different answers (a no to the signal, a no to a sentence written from it)
and compound; both only lower, neither removes.

**Worked example.** Confidence 70, four evidence rows, newest 10 days ago,
no comeback: 0.45×70 + 0.2×66.7 + 0.2×79.4 + 0 ≈ **61**. The same signal
after its owner marked it *not true*: 61 × 0.4 ≈ **24** — dampened, still in
the race. Disputed is a multiplier, not an exclusion: the person may be
wrong, the pattern may return, and a memory that silently drops whatever was
disputed cannot be argued with. The *latest* verdict wins, so a later "true"
lifts an older "not_true".

**Comeback** exists because a signal that went quiet and returned outranks
one that never stopped — the return is the person's attention re-landing. A
60-day gap with a return 5 days ago scores comeback = (60−21)/(90−21) ≈
0.57, worth about 8.5 points.

Up to `TOP_OF_MIND_SIGNAL_LIMIT` (12) go to synthesis. Up to
`TOP_OF_MIND_FOCUS_LIMIT` (3) signals supported within
`TOP_OF_MIND_FOCUS_DAYS` (14) days lead, ordered by recency, score and id.
An emerging focus needs `TOP_OF_MIND_EMERGING_MIN_EVIDENCE` (2) independent
current units on an established profile. Ranked active patterns fill the
remaining slots. These are selection allowances, not signal promotion or
Principle thresholds. One qualifying signal can lead when at least two
distinct current captures linked to it arrived since the previous nonempty
machine reading. Resaved material and disputed patterns earn no preference.
No-change records and human edits leave this evidence cutoff in place.
The cutoff uses capture timestamps, so a late commit with an older capture
timestamp can miss the preference. The automatic 24-hour shift floor is
unchanged.

**Cold start.** Below a floor of `TOP_OF_MIND_MIN_SIGNALS` (3) active
signals, selection borrows the strongest emerging ones — active first, only
enough to reach the floor — and marks the pass **provisional**, which tells
synthesis to write tentatively. Status is supplied per signal: a new interest
does not weaken an established pattern elsewhere in the artifact. At or above
the floor only qualified recent emerging focuses enter; there is no incidental
single-observation backfill. The rule is the pure function `chooseSelection`
**[checked]**.

Selection alone does not authorize an entry. Each generated entry must cite
signals whose current evidence traces to at least two different inspirations.
Several signals from one original and duplicate saves of identical material
do not satisfy this requirement. With fewer than two distinct originals in the
selection, synthesis makes no model call unless human-kept wording needs to
be considered for renewed support. The first reading waits for enough
material to derive a connection; human-kept wording remains available.

**Two saves when possible.** `chooseSelection` receives each signal's
evidence origins. When its pick would rest on fewer than two different saves
(three signals drawn from one save filling the cold-start floor, observed
2026-11) and another standing signal would add a second save, that signal
takes the last ordinary slot, or a new one under the cap. A recent focus and
a side of a standing contested pair never give way; with no ordinary slot at
the cap the pick stays as it is. Emerging signals widen only a
cold start, the same rule as the backfill. Without this, the pick could make a
reading impossible while a second save sat unread.

**Two sittings, not one.** Two saves from one evening are one occasion,
however many patterns they yield. A reading is written only when the saves
behind the pick come from at least two sittings: `readingOccasions` counts
the distinct originals (re-saves count once) whose save times are at least
`READING_SITTING_GAP_MS` (12 hours, the week card's return line) apart.
Until something comes back on a second occasion there is no reading, and a
reading already standing is kept only if a person kept an entry. Observed
2026-12-19: a reading written from the two saves of one dinner ("kinda odd").
When `chooseSelection` is given save times and its pick holds one sitting
only, the same one-slot widening first reaches for a signal whose save makes a
second sitting, and only then, if the pick also rests on one save, for any
second save.

**No two slots saying one thing.** Before the focus slice and the fill, the
scored pool is re-ordered by greedy maximal marginal relevance
(`rankForDistinctSelection`, arithmetic in
`packages/api/src/lib/meaning-distinctness.ts`): each step picks the signal
maximising `λ·score/100 − (1−λ)·max cos'` to the signals already picked, with
`SELECTION_MMR_LAMBDA` (0.7). `cos'` is cosine between the signals' current
vectors after subtracting the profile's mean signal vector and renormalizing.
Raw cosine cannot do this: everything one person saves shares a direction (a
mean pairwise cosine of 0.804 on Waka's pool, `docs/goals/board-selection.md`),
so an absolute raw bar prunes all or nothing. A candidate whose centered
cosine to a picked signal reaches `SELECTION_REDUNDANT_CENTERED_COSINE` (0.6)
is held back rather than penalized; the slot stays empty rather than holding
an echo. That bar is a starting value to calibrate on labelled pairs. A held
signal is untouched in memory and may still widen a pick that rests on one
save. A side of a standing contested pair is never held back, and a signal
with no current vector is never penalized. Below `SELECTION_CENTERING_MIN_POOL`
(8) standing vectors the mean is mostly the vectors themselves, and raw Embedding2
cosine does not prune a reading (`reading.cosinePruning: false` in the active
Embedding2 policy), so a small pool keeps its score order. The vectors are the
ones already stored in `signal_embeddings`; no model is called. Publication
review checks each entry's support; it does not compare entries with each
other (the cross-entry comparison exists only in the disabled novelty
experiment).

**How many ideas the board holds, in shadow.** The publication assessment
logs `distinctness`: each entry placed at the centroid of its cited signals'
centered vectors, and the Vendi score of those centroids (`boardDistinctness`
in `packages/api/src/lib/top-of-mind-quality.ts`), the effective number of
distinct entries: five entries saying one thing score 1, five different ones
score 5. Below `TOP_OF_MIND_VENDI_ALERT_RATIO` (0.8) of the entry count the
board is flagged low and a warning is logged. It is a state for operators,
never rendered, and it enforces nothing until it has been calibrated on
labelled boards.

**A tension needs both voices.** When a chosen signal stands in an open
contested pair (the judge answered `opposed` and the owner has not
arbitrated), its partner is pulled into the selection behind it — the list
may exceed the twelve slots by the pulled few, because delivering one side
of a dispute as if it were alone would be the machine quietly arbitrating,
and the machine never arbitrates. A partner that is no longer standing
(retired, unsupported) cannot speak, and the pair stays dormant for that
pass. Each side is then marked `contested with:` the other's id — only ever
an id in the same delivered list, so the mark is always citable. The prompt
tells the synthesis what the mark means: live tension material, written as
a `tension` citing both ids when it matters now, and never one side alone
asserted as a settled pattern or belief while the dispute stands. Personal
publication also rejects a generated entry citing a disputed side unless it
is a tension citing both sides, and clears a separate settled belief from
that machine tension. A no-change carry uses the same rule. Human locks/pins/dismissals still preserve exact
words; the machine never rewrites those choices to resolve a dispute.
Carry checks include current standing disputes outside this pass's selection.
Its optional machine belief may repeat the body or an exact cited statement,
but cannot add a second stronger inference; human-owned fields remain exact.

**When every line asks (2026-12-29).** The writer is told the lead states, and a round
whose leads all ask spends its one optional revision on that. When a question is still all
that is good enough, `GET /top-of-mind` sends with it `states`: a pattern the line cites,
word for word, and that pattern's own saves (`statedFor`, `web/src/lib/stated-for.ts`). The
stored belief is preferred when it is one of them. Left out: a pattern that asks, is
disputed, was answered no or "not quite" in its present words, is in another language, is
too long, or is written about the person and not as they speak. Home says it first and the
question after it. When every line asks and none has such a pattern, the first of them
carries instead (`earlier-statement.ts`) the newest line of an earlier reading that still
holds: it states, in the same language; what it cites is current and each save it was
written from is there, in memory and unedited since; it was not taken away or answered no or
"not quite"; it is not a hidden line, nor a repeat of one standing; and it was last said
within `EARLIER_DAYS` (30). Failing that, the first principle they said yes to. Before all
of these comes what they put right there (`putRight`): when they answered such a pattern or
earlier line "Not quite" with their own words, `states` carries those words, with the
sentence they answered in `old`, and home says one over the other crossed out. They stand
until a line that states was written, since, from one of the same saves; or a later answer
to the same sentence; or 30 days (`ANSWER_WINDOW_DAYS`). No call is made for it, and `nothing-stated`'s one-day wait before asking
the writer again is unchanged.

**And when what it states was read on an earlier day (2026-12-29).** A reading with nothing
new under it stands for weeks, and home said its one sentence on every day of them. Home's
read now always carries, on its first line, `also`: up to eight such lines of earlier
readings (newest first, each with its own saves) and up to three principles they said yes
to, no two saying the same thing, by the same rules as above; none beside a line they
pinned. Before those, when the reading states, comes what they put right (`putRight` above, with
its `old`): their words are not lost because the line they answered stood there on its turn. None
of the others is a sentence they refused, crossed out or said is closer, whatever its ending
(`isTheSameSentence`). Which lines were read, on which day, is kept on the device alone
(`web/src/lib/lines-read.ts`), and home chooses there (`home-lines.ts`): a pinned line; else
a line not read before today, in the order reading, what they put right, pattern under a question,
earlier line, principle (their own words count as read from the day they wrote them, and still stand
first for one day before they take turns); else the one read longest ago, and of those the one that stood first longest ago.
What is read today changes nothing until tomorrow, so the first line is one line all day.

**A first line stays long enough to be enjoyed (founder, 2026-12-29: "i really liked these but they're
gone already omg why switched so fast?").** The floor above counts from when a reading was written, so
one read for the first time at nine could be gone by ten; any answer asks for a new reading at once; and
the turns above moved the line every midnight. The rule, before those turns:
1. The first line stands until it has been in front of them on `STANDS_DAYS` (3) days of opening WAKA.
2. What is newer stands one dot behind it from the moment it is written, and takes its turn after.
3. It goes sooner only by their own act: a no, their own words for it (which then stand as long), one they take away or
   pin, a reading they ask for again, or a save under it that is deleted, edited or left out of memory.
4. The first line changes only as a day begins, and a day begins at four in the morning (`DAY_BEGINS_HOUR`).
5. One that has gone is kept, where they can see how their thoughts changed.

How long it has stood is known on the device alone. Home names the line when it reads (`GET /api/top-of-mind?stands=`)
so that the server goes on sending it, first in `also`, though a newer line says nearly the same or eight
newer ones stand before it, or no question rests on the pattern any more. Every other rule is asked of it as of
any earlier line, thirty days since it was last written included, and that it was named is stored nowhere. A second
device has its own three days. No call is made and nothing is written sooner or oftener.

### What comes back after a quiet month, and what has gone quiet (`earlier-statement.ts`, `brought-back.ts`)

No model and no new line. A line of an earlier reading is offered beside the one that stands
for thirty days after it was last said. When none of those is left and nothing was saved in
those thirty days, the older ones are offered again, under every other rule they had: not one
the person refused or put right, not one from before the bar, not one whose inspiration is
gone or was edited.

An inspiration somebody said has **gone quiet** (`brought_back.answer`) raises no question and
stands under no earlier line and in no pair to find, until something saved after that press touches it: a line that
joins the two, or a pattern that rests on both. It is not left out of memory: the writer still
reads it, and none of the three answers goes into a prompt.

### What they felt at a line (`line-reactions.ts`, `/api/top-of-mind/entries/:id/reaction`)

A press costs no model call. `me` files a `true` and `no` a `not_true` in `feedback`, by the
same write as every other answer, so both reach the next reading as those do, and taking one
back deletes that answer and asks for a reading again. `moved` and `think` change only what
home puts first (`home-lines.ts`): such a line is offered beside the reading's own though no
reading holds it now, for as long as `earlier-statement.ts` looks back. `try` changes nothing
here: its row opens a chat, and the first call is made when that is pressed.

### How their thoughts changed (`past-thoughts.ts`, `GET /api/top-of-mind/past`)

The page one press from the line home says. No model call writes it or chooses from it. It is every line that was
stated to them, near-same wordings as one. One is shown at a time, from what stands now: WAKA says it, the thought it
came after stands above, and "그다음" lets what was saved in between land on WAKA (`it-landed.ts`).

- **What moved a thought** is an inspiration stored as ground of the newer thought, not of the earlier one, and saved
  between the two. Nothing qualifies: nothing stands between them. The talk is named only where the inspiration
  was marked from that person's own talk note.
- **Only an inspiration judged fit to bring up may stand between two** (`clearOfTender`: judged no, for the words it has
  now). One not judged yet is left out, and nothing is said of it. One judged yes takes the whole line away, as everywhere.
- **Two thoughts are one that became the other** only where they share ground. Otherwise the place above is empty and the lights have a gap.
- **Never shown:** a line they refused, hid or put into their own words (their words are shown in its place), and one
  whose inspiration is gone or left out of memory. A line from before `LINE_BAR_SINCE` shows only if they said yes to it.
- Fewer than two thoughts: the answer is empty, and there is no way in and no page.
- Home asks for the first `PAST_PAGE` (12) once its own line has stood for a moment, so home's first load waits for nothing.

**A new thought from old inspirations (2026-12-29). OFF unless `WAKA_NEW_FROM_OLD=1`.**
A reading is written only when something changes, and one asked for with nothing new is only
kept up (`maintain`): the choice of a pair is never made. That choice would find one: it
looks at every inspiration under the twelve strongest signals and leaves out the pairs of
the last three readings. So home, the first time in a day it stands in front of the person
with every line of the live reading that can stand first read before that day and none
pinned, says so (`POST /api/top-of-mind/all-read`: the reading's id and when their next day
begins, no line and no reading day). `lib/new-from-old.ts` then queues one
`refresh_top_of_mind` with reason `all_read`, due when that next day begins. Nothing waits
for it and today's first line stays.

- One a day, and one for each reading: one that wrote nothing is not tried over the same
  reading again. Never for a guest, a key or an agent. More than four hours late, or with
  the setting off since, it is dropped.
- Anything new of theirs takes its place in the queue at once; it never takes the place of
  one that is waiting.
- No model is asked when no fresh pair is near enough, closeness is unknown, the last
  reading is under a day old, or the first line is theirs or held by their yes. For this
  reason the pairs of the last 30 readings are left out, not three: with three, the first
  pair came back at the fifth.
- The hourly count, the cohort's ceiling and the bound of 8 calls a reading hold as for any
  other.

**Calls.** Usually 4: two drafts, one critique, one review. A second draft, a choice
between two or a comparison with the standing line can make it 8, never more. Then the
questions under each new line of home, one small call each (three lines at most, a second
try each at most). Principles are not distilled again: their material is the same.

**Cost, from `model-prices.ts` and the real requests built over 18 Korean inspirations
(no call was made; tokens estimated from characters).** A draft reads about 8,000 tokens, a
critique 1,700, a review 2,100. On the hosted profile ($2 in, $10 out per million; the
questions $1 and $5):

| One writing | Without thinking | With thinking (assumed: 1,500 tokens a draft, 500 a check) |
|---|---|---|
| Usual, 4 calls and the questions under one or two lines | about $0.06 | about $0.10 |
| The most, 8 calls and questions under three | about $0.13 | about $0.21 |

On the other hosted profile the drafts are twice the price and the usual one is about $0.18
with thinking. A person who opens home daily and makes no new inspiration gets one about every other day
(written for one morning, read that day, asked for the next), so about 15 a month: about
$1.50, until their pairs run out. Someone who does not open home costs nothing.

The first page also carries `days`: which day each thought came, in the same order, for the way by date (`ThoughtMonth`).
It is made after everything that is hidden, refused or gone has been left out, so it tells of no other thought.

### 3. Synthesis: the reader sees the saves, and a bounded harness writes

**What the writer reads.** `synthesizeTopOfMind` receives the selected
signals, the **supporting saves themselves**, the currently supported live
entries, every **locked or pinned** entry, recent feedback (newest first,
with the person's own correction text, each clipped to `ANSWER_LINE_CHARS`
(240) characters), the person's answers about earlier lines (section 6), and
the provisional flag. Until
2026-11-28 the writer saw only signal statements, never a save; only the
reviewer saw originals. Now the signals are the index and citation layer and
the saves are the material:

- Each signal carries its **time shape**, the pattern's life worded
  deterministically from the evidence dates ("held for 4 months; last fed 2
  weeks ago", "returning after 5 weeks quiet", "new this week"), and the ids
  of the saves behind it. The prompt forbids narrating dates or counts.
- `chooseReadingSaves` picks at most `TOP_OF_MIND_SAVE_LIMIT` (24) of those
  saves: signals take turns, strongest first; within a signal the save behind
  the most selected signals comes first, then the newest; a re-saved copy of
  the same material is read once. They are shown newest first, each with its
  id and the signals it supports.
- Each save is rendered by `renderSaveMaterial` (`packages/api/src/lib/save-material.ts`)
  in at most `TOP_OF_MIND_SAVE_CHARS` (400) characters: its date and kind, the
  onboarding question it answered, the person's words, their reflections, an
  image's "Words:" line and what it shows, a link's title and page excerpt,
  the start of a recording. The person's words are spent first. The same
  renderer serves the candidate judge, the publication reviewer (at
  `REVIEW_SOURCE_CHARS`, 1,600) and the hunch, so every model that reads a
  save reads it the same way. All of it is fenced as data.

**Distant saves that meet** (phase 4, 2026-11-28). Readings connected saves,
but mostly saves from the same day and the same part of a life: related-save
retrieval finds near-duplicates (similarity of about 0.75 or more) and the
writer read saves grouped by signal, so two far saves rarely met. The deepest
truths in the live eval were exactly those (a teacher's "show, don't tell"
on every rubric while his family never says anything out loud; a father's
"밥 먹었어?" answered the same way by his son months later).
`selectDistantGroups` (`packages/api/src/lib/distant-pairs.ts`) now picks
them on purpose, deterministically and with no model call:

- **When.** Only when a reading will be written from the material: never on
  the maintain path (nothing new, not manual), and only when the selection
  already reaches two different saves. Groups are an addition, never a
  dependency: any error reading the pool or choosing groups falls back to no
  groups (#550's path), inside a savepoint so a failed query cannot abort
  the snapshot, and only the error's name is logged.
- **Pool.** The newest `DISTANT_POOL_LIMIT` (200) owned, memory-included
  saves, read as text only (the person's words, reflection answers and ready
  attachment readings), their category, and their stored vector when the
  profile's embedding space is readable (read only for saves a selected
  signal covers; the rest count only toward how rare a hook is). Vectors only rank distance; nothing
  a vector says reaches the writer. Groups use only saves the selected
  signals cover, whose full material the refresh already reads; the pool
  reuses that material rather than reading those saves again.
- **Only the person's own words.** Each text is mined from at most
  `HOOK_TEXT_CHARS` (2,000) characters, and URLs and email addresses are
  removed first (a link's path is not a phrase, its "?" is not a question)
  by a pattern that runs in linear time (each alternative may only start
  where a run of address characters starts, so "a.a.a…" cannot make it
  quadratic) and ends a domain where the word ends ("ok.Coming home" keeps
  "Coming"). The 2,000-character cap also bounds the capitalised-name
  pattern, which is quadratic on long runs of whitespace. Hooks are mined from what they typed,
  their reflection answers and the transcript of their own voice. The
  transcribed "Words:" line of a screenshot or photo counts at
  `SEEN_WORDS_WEIGHT` (0.6): kept, not written. Never the app's onboarding
  question, a link's title or page, or a model's description of an image.
- **Hooks.** What two saves concretely share: a phrase of two to four words
  with at least two content words at both ends ("watch what happens", "밥
  먹었어"; never "in the morning", never numbers alone), a rare word or a clock
  time ("6:40"), a mirrored act from a small lexicon (hold, write, show,
  feed, 먹, 말, 보여주…), or the same register (both questions, both someone's
  words quoted; only when far apart in both context and time). **Somebody in
  both is not one (2026-12-29):** a kinship or role word, a name (a capital
  mid-sentence, or 한테, 에게, 께, 랑 after it) or a phrase that says no more
  than who joins nothing by itself. Words are
  stemmed: English suffixes, and Korean particles and stacked endings only
  when the stem keeps two syllables (바다, 바지, 사과, 사고 stay whole; 아이가 and
  고양이를 become 아이 and 고양이) or is a common one-syllable noun or verb
  stem (밥, 먹, 말…). 이, 아 and 야 are never stripped, and nothing more comes
  off once a strip reaches a person word or a whole noun (할머니가, 어머니께서,
  아버지가 and 강아지가 meet 할머니, 어머니, 아버지 and 강아지). Function words and
  pronouns (내가, 아니, 있어요…) are not hooks. A hook held by many saves is a
  theme, not a hook, and is skipped (words in more than about 5% of the
  pool, phrases and people in more than 10%).
- **Distance.** Context distance averages what is known: the signals behind
  each save (no shared signal is far; ignored when the pool has only one
  signal), their categories (compared case-insensitively, as the reason
  counts them), and embedding similarity (0.85 and above is the
  same context, 0.5 and below far), or, with no vectors, how few words
  besides the hook they share (weighted lower). No shared words to measure
  is no information, and reads as near, never far. Each pair's distance is
  measured once. A pair weighs its hook as the weaker of its two saves holds
  it (a phrase one wrote and the other only kept in a screenshot weighs as
  kept). A pair counts when context distance is at least
  `DISTANT_MIN_CONTEXT` (0.5) or the saves are `DISTANT_MIN_DAYS` (21) or
  more apart. Score: hook weight (phrase highest, register lowest) × rarity
  × context × time; a third save holding the same hook and far from both
  grows the pair into a triad.
- **Choice.** Up to `DISTANT_CANDIDATE_LIMIT` (12) candidates, one per
  hook, a save in at most two, each with a plain reason that counts saves
  and is true of every save it names. A hook is quoted as shared only when
  each save wrote the same surface form ("same phrase "show, don't tell" in
  two classroom saves and a family save, 4 months apart"); when the forms
  differ each save's own wording is shown ("a similar phrase: "밥 먹었어" in
  one save and "밥 먹었니" in the other"); a hook one save only kept in a
  screenshot says so ("typed in one save, in a screenshot in the other"),
  never "same phrase". At most `DISTANT_GROUP_LIMIT` (6) are offered, chosen
  against the writer's saves (`planReaderSaves`, below), with later
  candidates standing in when one drops.
- **Citations stay valid.** Every save in a group must be covered by a
  selected signal; a group with any save that only a signal outside the
  selection covers is not offered. Nothing outside the selection is ever
  brought in, so a reading built on a group cites signals the refresh
  already reads, and later refreshes (maintained or rewritten) hold it
  exactly as #550 holds any reading. An earlier design pulled standing
  signals in to cite a far save; it broke later refreshes (#550 carries a
  live entry's citations only through the carried entry, never into the
  selection) and was removed. A group whose save repeats another offered
  save's material is not offered, and nothing is cited through a loosely
  "nearest" signal, because the reviewer reads only the cited signals'
  saves.
- **Budget.** The offered groups' saves are reserved first within the same
  `TOP_OF_MIND_SAVE_LIMIT` (24), at most `DISTANT_SAVE_LIMIT` (10) of them;
  lower-priority saves make room, and #550's guarantee still holds: a
  reserved save counts as its signals' save for that round, so every
  selected signal gets one save before any gets a second
  (`planReaderSaves`). Candidates are taken strongest first within the
  group and save limits, never a save whose material another offered save
  carries (the reader's own fingerprint). The offer is what was read: a
  group whose saves did not all make it is dropped and the next candidate
  may stand in; if the reserves would leave a selected signal without the
  save #550 gives it, the span reserves go first, then the lowest-ranked
  offered group, until it holds. Saves are chosen by id throughout and only
  the final set is rendered. In the prompt each group's saves are shown
  side by side in a fenced "distant groups" block with its reason and the
  signals to cite; a save in two groups is shown in the first and named in
  the second, so no save is rendered twice.

**The lead: choose the saves first, write from them, keep the choice**
(founder, 2026-12-26: "idk why we're having such a hard time making
wow-inducing top of minds"). Until now the lead was written from every
selected signal and up to 24 saves, and the two or three saves shown under
it on home were picked afterwards, at serve time, from the cited signals'
evidence. The proof under the line was not necessarily what the line was
written from, and the line drifted to a theme. Now
`packages/api/src/lib/lead-collision.ts` does the choosing before any model
is called:

- **When.** Whenever a reading will be written from the material (never on
  the maintain path). No model call; one read of the candidate saves'
  stored vectors and one of the person's recent leads, inside a savepoint.
- **Candidates.** Saves that stand as an inspiration's own evidence under a
  selected signal with no open dispute, whose material the refresh read,
  with at least one concrete word (`readingWords`), and with a stored save
  vector in the profile's readable embedding space. The "hidden twin"
  why-vector stays in shadow and is not read.
- **A pair qualifies** when its two saves are `GROUND_SAVES_SITTING_MS`
  (30 minutes) or more apart, are not the same material saved twice, were
  not together the grounds of one of the person's last
  `COLLISION_RECENT_LEADS` (3) leads, and sit close in meaning without
  saying the same thing: cosine of the two save vectors at least
  `COLLISION_MIN_COSINE` (0.6) and below `COLLISION_MAX_COSINE` (0.86). The
  floor is the related-save floor of the earlier embedding space
  (`RELATED_INSPIRATION_MIN_COSINE`). The vectors read here are the readable
  space's, whose own related floor is higher (0.75, in
  `packages/api/src/lib/embedding-policy.ts`); this floor sits below that on
  purpose, so a pair the closeness lookup after a save would not already
  show can still meet. The ceiling is the bar at which signal matching
  treated two texts as the same thing (`SIGNAL_MATCH_MIN_COSINE`). Both are
  first choices, not calibrated on real saves, which is why the gate fails
  safe (below).
- **Score** (`scoreCollision`), factors multiplied, each at most 1:
  meaning (1 at the middle of the band, 0.5 at either edge); time apart
  (0.5 on the same day, 1 from `DISTANT_MIN_DAYS` (21) days); different
  signals (1, or `COLLISION_SAME_SIGNAL_WEIGHT` (0.6) when one selected
  signal holds both); freshness (`COLLISION_USED_SAVE_WEIGHT` (0.5) for each
  of the two saves that stood under one of the last leads); the person's
  answers (`COLLISION_REFUSED_SAVE_WEIGHT` (0.5) for each of the two saves a
  line they said no to in the last 30 days was written from, unless a line
  they accepted or corrected was written from it too; section 6). The
  function takes five factors now; a pair is lowered, never excluded.
  Highest wins;
  ties go to the pair whose later save is newest, then by id. Pairs only.
- **The gate may surface nothing, and it fails safe.** The band is not
  calibrated on real saves, so the gate may only hold a reading that is
  already there and still fresh. When closeness was measured and no pair
  qualifies: a standing reading last written or rewritten less than
  `COLLISION_HOLD_MAX_DAYS` (7) days ago is kept as it is (the writer is not
  called, its support is still reviewed, and the refresh records
  `no_change`; a no-change pass does not make the reading younger). With no
  reading visible, the first reading is written exactly as before the gate
  (no pair, nothing stored, serve-time grounds), logged as
  `none_first_wrote_as_before`: a new person is never left without a top of
  mind because of an untested threshold. A standing reading older than the
  limit is likewise written as before on that run, logged as
  `none_stale_wrote_as_before`. A standing lead the person has answered
  with a no or a correction is never held either, however fresh
  (`none_answered_wrote_as_before`): keeping the very line they answered
  would tell them the answer did not count. When fewer than two candidates have a
  readable vector (the embedding space is held, or vectors are not made
  yet) closeness cannot be judged at all; that is `unmeasured`, and the
  refresh also writes as before, so an embedding outage never freezes every
  reading.
- **Offered, not ordered (founder, 2026-12-28).** Until this date the pair
  decided the lead, and the writer was told to find the pull between exactly
  those two saves. Closeness and time apart say nothing about whether a pair
  leaves the person anywhere to go, and with no real pull the writer found
  one in the wording: a lead about which language something was written in.
  The pair is now one place to look (`ONE PAIR TO TRY`), rendered at
  `COLLISION_SAVE_CHARS` (800) characters. The writer names the two or three
  saves its lead rests on (`leadSaveIds`) and, before wording it, what the
  person would say to themselves after reading it (`leadNext`, never stored
  or shown). Code keeps only saves the writer was shown that stand under an
  uncontested selected signal; fewer than two and the draft is refused
  (`lead_saves`). A reply with no `leadSaveIds` falls back to the pair.
- **Code sets the citations.** The lead cites the strongest selected signal
  each chosen save stands under, whatever the model named. The saves the
  writer chose are stored as the lead's grounds.
- **The code check** (`leadCarriesEachSave`). The sentence must carry a
  concrete word from each chosen save, a different word for each, compared
  as the reading gates compare words (`sameStem`). A save in another script
  than the sentence cannot be repeated word for word and is left to the
  reviewer. A draft whose lead fails this, or any other gate, offers no
  machine entry at all: a secondary entry never steps up to lead. The one
  retry below is the one repair, told the reason; still failing, the job
  fails as any rejected reading does and the current lead stands.
- **Stored.** The pair is written with the entry
  (`top_of_mind_entries.ground_save_ids`, migration 0127) and carried with
  the entry's words into later versions. `packages/api/src/lib/ground-saves.ts`
  serves the stored pair when it still stands and falls back to its
  serve-time choice otherwise (below).
- **Spend.** No model call is added. A lead written from a pair costs what
  a reading cost before (two drafts, one critique, one review; the optional
  revision and choice; the one retry and its review), inside
  `TOP_OF_MIND_MAX_MODEL_CALLS` (8). A held lead costs at most the one
  review of what stands.
- **Trace.** The publication assessment log carries `leadPair`: the status
  (`chosen`, `none`, `unmeasured`), the chosen save ids, similarity, days
  apart and score, or for `none` how many pairs were too close, too far,
  one sitting or already said, and `held`. The two fail-safe runs carry
  their own status (`none_first_wrote_as_before`,
  `none_stale_wrote_as_before`). Ids, numbers and labels only.

The new instruction has not been run against a live model; only the
recorded provider in `packages/api/src/lib/lead-collision.db.test.ts`
answers it.

Of #550's two leads, the cross-context lead is told to start from one of
these groups and explain what its saves, read together, reveal that no
single one says; when no group holds a real shape, any pairing across
contexts or months. The hook is a clue, never the reading. The judge reads
the groups too, with the material of every save in them, and is told what a
group explanation earns only when groups were supplied.

**With no offered group the refresh is #550's exactly**: the same writer
input, saves, prompts, judge request and lead keys, which a test pins
against the same refresh with distant groups switched off
(`distantGroups: false`).

**Across time.** Only beside offered groups (coupled on purpose: with no
group offered the refresh, change draft included, is #550's exactly; the
pin tests hold that), and only when #550's change
lead will actually be written (`changeAngleRuns` in the harness, the one
rule both the harness and the refresh ask: a reading is visible, the full
harness runs and its two drafts fit the budget): never on a first reading, the single
call path or the maintain path. Then a signal whose earliest and latest save
are `TIME_SPAN_MIN_DAYS` (60) or more apart names both, and they are read
among the writer's saves (reserved after the groups', at most
`TIME_SPAN_SAVE_LIMIT` (4) in all, counted once across signals), so the
judge reads them as evidence too. The span line is rendered only in the
change lead's prompt (and in a revision of the change lead, which keeps
its angle when groups were offered and gets the same one-sentence
explanation of the span lines), which is told to read the two together and name what
moved, or what stayed while everything around it moved. Dates are the UTC
day of each save: across 60 days or more a day of timezone drift is
immaterial, and the writer never narrates dates.

**What the instruction asks.** It leads with what the reading is for (a
perceptive friend naming the shape across the saves that the person has not
put into words), then the six things a reading that lands does (specific,
surprising, connective, tension or change, evidenced, confident), then the
voice: the lead is ONE sentence of at most about `READING_LEAD_MAX_WORDS` (28) words in English or about `READING_LEAD_MAX_KOREAN_CHARS` (65) characters in Korean, said to the person, naming the tension or pull between the saves it cites and retelling none of them. **Since 2026-12-28 that sentence reads differently:** one sentence or two short ones, held to the one bar in `packages/api/src/lib/line-bar.ts` (after one reading the person can ask, think or do something they could not before; a thought is put on the table; docs/goals/lines-worth-reading.md), and no longer the pull between two saves, nor the six criteria above. What it replaced (founder, 2026-12-26: "this current top of mind feels so complex and not wow"; the saves themselves are shown under the sentence by `packages/api/src/lib/ground-saves.ts`: the pair the lead was written from when one is stored and still stands as evidence under a cited signal, else chosen at serve time from the cited signals' standing evidence; so the words no longer carry them; this replaces the one or two sentences of about 30 words asked earlier the same day, and the optional shape line), every other entry at most about 50 words; the lead has no shape line and no explanation after it; the opening varies (never a bare list of three things as a habit);
no stock phrases ("These saves suggest", "taking shape", "is moving from X to
Y"); look across contexts (the same behaviour at work and at home, a plain
phrase that carries more than its words, a change over months); dissolve, never
stack (the **trace test**: if a reader can tell which single save a sentence
came from, rewrite it); plain words; no dashes as punctuation; insights are
statements, never questions; at most one quote of the person's own words per
entry, eight words or fewer, in quotation marks. Three invented gold examples
with their source saves and two anti-examples (a stacked summary, a horoscope)
close it. Facts stay strict: never an invented event, person, place, action,
habit or outcome; a saved event or workshop does not prove attendance; saving
is attention, not endorsement. Interpretation is the job: the shape need not
appear in any save, but every save it cites must point toward it. The first
supplied signal is the selected leading focus unless a human-kept entry
already leads.

It returns the **entire artifact**: at least one entry and at most
`MAX_TOP_OF_MIND_ENTRIES` (7), each typed (`pattern`, `tension`, `question`,
`hypothesis`, `action`) and citing signal ids. There is no `noChange` field
and no "return none" branch any more: the old prompt pulled toward returning
the current entries unchanged twice, once as its final instruction, and told
the model to return `entries=[]` when unsure. The current reading is shown as
context, not a default. Whether the board moved is decided by code comparing
what was written (`isUnchanged`), never by the model.

**When the harness runs.** The full harness below runs for a first reading,
a manual refresh, or new material since the live version was written (a save,
new evidence on a selected signal, or a verdict newer than it). Otherwise the
refresh only maintains the reading: one write (`maintain`) that may answer
`noChange` and keep the reading as it is, then the usual review. Maintaining
is decided by the material alone (a visible reading, not manual, nothing new);
a queue retry never turns it on. Words a maintained reply returns unchanged
are judged by the rules they were published under. New material is counted
from when the live version's material was read: each version records its
snapshot's start in `top_of_minds.material_as_of` (migration 0098), because
its commit lands later than that read by the length of the model calls and a
save in that gap is new. Versions written before the column fall back to
their commit time. Always
emitting something is for the first reading only; a later empty reply keeps
the current reading without a retry. A queue retry after a failed attempt
(`lastError` set) for the same request version also takes the single write,
so a failing refresh never spends the whole call budget again on every
attempt. The job records which request version ran the harness
(`harnessRequestVersion` in its payload); a new save or signal coalesced onto
a failed pending row raises the request version and gets the full harness.

**The harness** (`packages/api/src/lib/top-of-mind-harness.ts`, `writeReading`):

1. `TOP_OF_MIND_CANDIDATES` (2) drafts use the synthesize route. One looks
   for a connection across contexts. The second looks for tension on a first
   reading or for change when a prior reading is visible. The change draft
   gets the same new saves and prior entries as the cross-context draft.
   Angled drafts use temperature 0.6 where supported. Other synthesis stays
   at 0. One failed draft leaves the other eligible.
2. The deterministic gates check citations, contested pairs, dismissed
   wording, a paraphrase of a line the person said no to (section 6),
   language, two distinct saves, copying and dashes. The first two
   surviving machine entries of each draft are offered to the judge
   (`SCORED_LINES` (4); only the first until 2026-12-28). The second entry is
   the question in the first draft and the claim in the other, so one of each
   is read; a draft's third entry is never scored, so never shown. Equivalent
   lead wording and evidence are judged once.
3. One `judgeTopOfMindCandidates` call scores viable leads on the bar's six criteria
   (`next`, `stance`, `new`, `matters`, `evidenced`, `clear`, 2026-12-28),
   using the rendered saves behind them and the distant groups the writer
   was given (a lead that explains what one group's saves reveal together
   scores highest; one that only names the shared hook does not). A lead
   under `LINE_FLOOR` (3) on any of them, or marked `readsOnce: false` (nobody
   would say it out loud, or it takes two readings; 2026-12-28), is never shown: with none above it,
   nothing is written, what stands is kept, and the repair is not spent
   (`below_bar`). A fact flag excludes the lead from
   selection. Among unflagged leads the highest total wins, with cross-context
   first on an exact tie. What is published beside the lead is only a line
   this call read and that cleared the same floor, the losing draft's lead
   among them only when a question or a claim leaves a place, at most `READING_OTHER_LINES` (2; 1 until 2026-12-28) and never two that say the
   same thing (`sameThought`). An unread line is not published. When the
   judge does not answer, the draft is published as it was written.
4. The writer can revise a lead once when there is concrete feedback and two
   optional calls fit after the publication reserve. A revision with an
   equivalent judge-visible lead and evidence keeps the original without
   another choice call.
5. When the lead genuinely differs, the judge chooses between the original
   and the revision. A tie keeps the original. If both are flagged, an
   earlier unflagged alternative can still go through publication review.
   With no eligible lead, the refresh abstains and can use its one repair.

A judge outage costs the revision, not the reading: the first viable
candidate goes on. A provider without a judge (the recorded clients most tests
use) writes one candidate, the old shape.

**The publication reviewer** then reviews the chosen artifact's machine
entries, with carried prior entries, exactly as before; it keeps the hard fact
checks. `grounded` now means no invented facts (events, people, places,
actions, habits, outcomes, quoted phrases); interpretation is permitted when
the cited saves point toward it. Its last line, which used to be "Be
conservative when uncertain", is now conservative about facts only. It also
returns one short `problem` sentence when a check fails.

**One retry, with the reasons.** When every machine entry is rejected by the
gates, judge or reviewer, or the first reply is empty, the writer is called once
more with the rejected draft and the reasons fenced in: the gates' plain
instructions (`readingFeedback`, built only from controlled codes) and the
reviewer's `problem` sentences. Its answer goes through every gate and a
second review. A flagged machine claim cannot re-enter as a secondary entry or
an equivalent repair. The earlier reading is still reviewed against current
support. If the repair leaves the same fallback alone, its review is reused
within that material snapshot. Human-kept wording remains protected.
Before 2026-11-28 a rejection
failed the job and the queue
retried with the same input and no reasons, which mostly wrote the same
rejected reading. Still rejected, the job fails through the queue's bounded
retries as before. Still empty, the current reading stands (`no_change`), and
with no reading yet nothing is written at all (see the hunch, below).

**The model-call budget.** One refresh can make at most
`TOP_OF_MIND_MAX_MODEL_CALLS` (8) calls. Ordinary refreshes reserve three calls
before drafting for publication review, one repair write and review of the
repair. With the experimental comparison and prior machine entries, five calls
are reserved because each review may require a second call. That leaves the
two drafts and their critique, with the optional revision and choice skipped.
A successful new reading with no revision uses four calls, down from five
before the third draft was removed. A completed distinct revision adds
two calls. Maintaining a current reading without material changes can still
use one write and one review. Failed calls count toward the same cap. The
pre-commit assessment log records counts by step, the chosen path, viable
leads and the winning score. It contains no wording, reasons or source text.
It also carries why the reading surfaced (`surfaced`, 2026-11-28): the
winning draft's angle and whether it was the revision, its six judge scores,
the angle and six scores of each draft it beat in its last comparison, and
the save ids its lead rests on. Angles, scores and ids only, never wording;
the eval prints it per persona as a "why it surfaced" line.
Distant groups and the time spans add no model call: they are input and
prompt work, read in the refresh's snapshot transaction. The assessment log
also counts the distant groups offered.

Routing: the synthesize route writes candidates, the revision and the retry
(Sol, medium effort, in the reviewed profile); the reviewer and the judge run
on the strong model too (`WAKA_MODEL_TOP_OF_MIND_REVIEW`, Sol at low effort,
in `infra/model-profile.json`; on OpenRouter they default to the synthesize
model unless that setting names another). Everything stays behind the
`ModelProvider` abstraction; `judgeTopOfMindCandidates` is an optional method.

Whole-artifact on purpose: a model asked to patch entries reasons about
diffs it cannot see, and every incremental variant of this call drifted into
appending. Schema-constrained, everything user-originated fenced as data.

**The language of the artifact.** Every entry is written in the profile's
`preferred_locale` (`en-US` or `ko-KR` — the person chooses at signup and can
change it on their profile). The locale line in the prompt is authoritative:
it governs even entries carried forward from the current artifact, so
flipping the setting re-speaks the whole top of mind in the new language on
the next refresh. Locked entries are the one exception — the person's own
words are reproduced exactly, whatever language they wrote them in. Signal
statements deliberately do NOT follow the setting: extraction writes them in
the language the capture itself was written in, because a signal quotes the
person's own vocabulary back to them.

Publication first checks the English/Korean script of each generated body and
optional field, current distinct original support, copying and dashes. Copying
(`copiesSource`) allows one quoted span of the person's own words (a quote
found in a save) of at most `READING_QUOTE_MAX_WORDS` (8) words; a second
such quote of `READING_QUOTE_MIN_WORDS` (3) words or more, or any longer than
eight, is a copy. Single quoted words ("home", "work") are vocabulary and do
not count. Published text skips this quote-count rule. Other quoted text, such as a title the
saves do not contain, is not limited. The allowed quote never counts toward
copying: a field is a copy when one run shared with a single source is more
than `READING_COPY_MAX_SHARE` (0.6) of what it says outside that quote, so a
short prompt that is mostly the allowed quote passes, and own text shorter
than `READING_COPY_MIN_OWN_CHARS` (12) normalised characters left around the
quote is not measured. The rule it replaced rejected any 24
shared normalised letters, about five words, so the person could never be
quoted. A dash used as punctuation (em dash, en dash, a spaced hyphen) rejects
the field; hyphenated words, numeric ranges (8–10) and quoted words are fine. Two more voice gates send an entry back
for the one retry: a stock phrase (`usesStockPhrase`: "these saves suggest",
"taking shape", "is moving from X to Y" and a few kin), and, for Korean
readings, a sentence-final formal ending (a syllable with the ㅂ final before
니다: 습니다, 입니다, 됩니다, 갑니다; never a verb like 다니다) or one of the
banned words 영감, 시그널, 신호, 노트, 간직, 리뷰, 당신, 메모리 as a whole word,
alone, plural, inflected as a 하다 verb or followed by a particle (노트를,
노트들에, 당신은, 간직해요, 간직한, 리뷰하고); never a compound such as 노트북,
신호등, 코드리뷰 or 리뷰어
(`koreanStyleViolations`, the founder's Korean copy rule). Text inside quotation
marks is the person's own and is not judged by these gates. The retry's
feedback names the exact offending token. The Korean closing check in the
prompt states the same rule. These voice gates judge newly written text only:
carried entries are checked by the rules they were published under, so a
standing reading is replaced when a new one passes, never emptied by them. A
separate model review then checks the actual language and meaning of new and
carried machine entries together. French/Spanish in English mode, mostly-English
Korean, unsupported motives or habits, unilateral conclusions from contradictory
evidence, and one-source paraphrases with decorative citations are rejected.
The reviewer must identify at least two distinct cited originals that contribute
to the connection; its IDs are checked against current profile-owned evidence.

A proposal that repeats dismissed words or changes the type of human-kept
words is removed before review, matching what assembly can actually publish.
It cannot masquerade as new machine material. An entirely refused proposal
gets the one retry with reasons above, then fails through the existing retry
path. An approved first machine entry may fill a truly empty reading even if a
recorded client says `noChange` (the field is still parsed, and honoured as a
hint, for providers that send it).
A human-only reading already carries meaning, so its no-change hint remains
respected; existing human words and flags remain exact.

**Novelty experiment — disabled.** An evaluation-only dependency can ask the
reviewer to check coverage in both directions and check the two leading entries
separately, then compare accepted content and focus in code. Coverage must retain
body, belief, questions, certainty and time scope. A proof relying on rejected
content fails rather than being partially salvaged. Its leading target is
recorded explicitly so filtering cannot silently change the target.
Whole-reading coverage may use an exact duplicate anywhere on the other side;
that witness choice does not decide leading focus. Focus checks the actual
first approved pair, using exact words or reciprocal leading-entry proofs.
If source review approves nothing on either side, comparison fails explicitly
instead of reporting an unchanged empty result. The publication reviewer
permits supported abstractions across originals while preserving observations,
expectations and measured outcomes as different kinds of evidence; a shared
topic or a hedge cannot establish an unobserved causal benefit.
It is not enabled by any route, worker or
environment setting. The live accuracy gate failed, so normal refreshes rely
on exact persisted-content comparison.
The experimental comparison uses at most one additional judge call, capped at
1,800 output tokens, with only derived entries and no original source text.
It adds no DB queries or schedules. See the fixed rubric and measured gate in
[`plans/top-of-mind-novelty.md`](plans/top-of-mind-novelty.md) before enabling or extending it.

The synthesis prompt ends with a per-entry source audit: each generated entry
must cite signals that jointly cover at least two different originals. Separate
single-source entries do not satisfy that rule. This reminder changes no
publication threshold or exemption for human-kept wording.
When all selected signals have exactly one original, the prompt also groups
their signal IDs by original. A new entry must cross at least two groups.
Without human-kept entries, that input also gets a minimum of two citations
in the response schema; combined-source signals and human-kept entries retain
their existing citation shape. Runtime checks still enforce distinct originals
and the semantic reviewer still decides whether the connection is supported.

Publication diagnostics record the profile, locale, entry index, failing field
names, distinct-original count and controlled rejection codes for parsing,
citations, content checks and semantic review. The queue's publication-check
error includes the reason counts. A pre-commit assessment records accepted and
rejected counts and the meaningful-change decision (null when not compared)
without claiming the artifact has been published. Neither
source text nor generated wording is included in these diagnostics.

The review is one call per write (two with the retry), counted in the
refresh's model-call budget (a review with the experimental comparison
counts as two real calls) and the existing job budget/retries. It reviews at most
14 entries (seven proposed, seven carried), four originals per entry and 1,600
characters per original, deduplicating originals across entries. The source
window takes turns across cited signals before filling with extra witnesses of
one signal, so a well-evidenced first signal cannot hide the others. Truncation is
explicit: missing text cannot be assumed to support a conclusion. The writer,
the judge and the reviewer read the same `renderSaveMaterial` rendering at
their own bounds. All source text is fenced as data. Human-kept wording bypasses machine
review and remains exact. The review is a model judgment, not mathematical proof
of entailment; a live English/Korean evaluation covers these failure cases in
`packages/api/test/top-of-mind-review-eval.test.ts`.

An entirely rejected/malformed reply or unavailable reviewer fails the job and
uses the queue's bounded retries. It cannot record a successful empty reading or
replace a valid current reading. Still-valid prior machine entries and human
choices survive; invalid prior wording/support is pruned under the same revision
and worker fences before retry. A reviewer outage publishes no proposed text and
leaves the currently supported, deterministically checked fallback. An empty
reply is retried once and then keeps the current reading; it is never written
as an empty first reading. Existing versions are not rewritten
in a migration: these checks take effect on the next refresh.

Both language-setting routes lock and read the current profile, then save its
locale and durable refresh request in one transaction. Enqueue failure rolls
back the setting (and onboarding, if included). After commit the worker is woken;
wake failure cannot lose the durable job or turn the save into a failed request.

**The hunch reads the same material.** Before a reading can be published the
creature guesses from the newest saves (`packages/api/src/lib/hunches.ts`),
now up to `MAX_HUNCH_SAVES` (10), each rendered with its date, on the
synthesize (strong) route. It must never describe a single save back: it
names what is unusual about keeping one, or joins saves that look unrelated
and names the one thing the person keeps doing in both. That link is the
point (founder, 2026-12-22: "inventing links is good, that's how people
figure out unknown unknowns ... how it's being executed is just not great").
What went wrong that day was the execution: it joined the newest saves with
an invented contrast ("yet you kept…") and with cause read into timing ("a
day after…"), each ending on a leading question. So a join must be SEEN in
each save: for every joined save the writer copies a few of its own words
(`links`, checked by `hunchWordsIn`: 2 to 12 words, or one Hangul or CJK
word, found in that save's material, never its why line). Each save's
domain-free why (`save_reactions.why`) goes in as a hint toward far pairs,
and the groups standing signals already hold (`kin`) as known links, never
as limits. The parser also refuses any question (the person's next
question already stands under it), cause read from when things were saved, and the "less
about X, more about Y" reframe (`inventsHunchLink`). Its prompt carries invented examples and
anti-examples, and its parser applies the dash, stock-phrase and Korean
gates. **What stands under a guess is the person's next question**, written with
its answers in one call after the guess and stored in the same transaction
(`draftHunchOpening`, `writeHunchOpening`; no second try, and a model that says
nothing leaves the guess alone). A press opens a chat on the guess itself, with
both its saves (`opening.hunch`). REPLACES (2026-12-28) "Yes" and "Not quite"
at its foot: Not quite is behind the ⋯, and no screen sends a Yes any more. It reads each save through `renderSaveMaterial`, so an image, link or
recording saved without typed words counts: a save is read when its rendering
carries anything, and one still being read is skipped until it is ready. With ONE save and nothing declined, the
thought already said about it stands as the guess, with its own questions, and
no model is asked (2026-12-28); with more, the guess is told the newest three
lines already said. The reaction's writer is told what a first, a second and a
third save each ask of it, and nothing after (`FIRST_DAY_LINES` in `gemini.ts`;
written against a stand-in, not yet run on a live model).
Every ask goes to the profile's ONE hunch job (`generate_hunch:<profile>`, rounds 4
and 5, 2026-11-29), through the shared keyed enqueue: a typed app save at
capture; an app save with no typed words each time an attachment reading of
it is `ready`, while the hunch would read that save (`hunchWindowIds`, the
same window `loadHunchInput` reads; a re-read of a recent save may cost one
extra run); and a Not quite, run at once (the person is waiting). A settled job starts a burst due `HUNCH_BURST_MS` (15
seconds) from now with fresh attempts, inside the half minute the home screen
polls. A pending job keeps its time: a burst's later asks join it, its wake
is armed once, and no save pulls it earlier than a retry backoff or a budget
deferral (only a Not quite moves it sooner, and a save left without a line:
since 2026-12-30, when the newest save's own line ends `refused`, or is
kept and not said (`anythingSaid`), nothing else is coming, so its waiting job is made
due then (`bringHunchForward`): not while a retry or the hour is waited out, not within two windows of the last run,
not on a still home, not while a reader still has another one that nobody has judged, and only for a save a reader said is
nothing to leave alone. One that is held with less than a burst left may be brought forward too: that costs a claim, which
the same reason holds again, and no call. Same job, so no call more for one
save; one run more at most for a burst that goes on after it). A running job is flagged to run
once more, a window after the first ask that landed mid-run (the settle reads
`payload.rerunAfter`, through one helper: every path that clears the flag
(a settle on success or failure, a lock deferral, a hold, an embedding
policy hold, an abandoned lease, a claim) clears the time with it, and every
path that turns the flag into a pending run starts it no sooner; other job
types are untouched), so a steady
stream gets one run per window and never runs back to back. When it runs it reads the profile's newest saves, so the
hunch is for the newest save. A failed run is retried by the queue's
ordinary policy, and after it fails for good the next ask starts it again.
An agent's save asks for nothing. Before anything else the run reads the
profile's latest answer stamp (the answer route stamps a Yes or Not quite
with the clock, under the per-profile hunch lock), and its commit, under the
same lock, writes nothing if any hunch was answered after that stamp: a Not
quite has its own run, which reads the correction, and after a Yes the
reading is coming, so no new guess. A hunch the forget trigger deletes with
its save is no answer and never stops it. The lock also keeps
two overlapping writers (a reclaimed lease) to one pending hunch. Per-save hunch jobs queued before round 4 make
no call when claimed: they ask the profile's job and settle.

**Guesses take turns, and one more may be asked for** (2026-12-30). `GET /api/hunch` sends the guess it would say
with the others that still hold (`readCurrentHunch`), and home chooses by what stood first on that device
(`web/src/lib/guess-turns.ts`): none on more than three days. When every one has had its days home calls
`POST /api/hunch/another`: what WAKA said of each save becomes a guess, for no call (`offerWhatWasSaid`); when all of
those are guesses already, the same job runs with `another: true`, at most once in `ANOTHER_HUNCH_DAYS` (7) and not
within two days of the last guess (`enqueueAnotherHunch`). That run is told its earlier guesses as already said, and
a draft that says one of them again is dropped. What they said has gone quiet (`goneQuiet`)
is neither offered, said nor read for it, until something saved since touches it. An ask for something new that
joins such a run makes it an ordinary one.

### 4. What code enforces after the model answers

| Guarantee | Mechanism |
|---|---|
| Every cited signal was offered from this profile | Any invalid citation rejects its entire entry; trimming references cannot salvage a partially unsupported claim. Other valid entries may still publish. |
| Generated entries draw from different inspirations | Follow current evidence origins across the cited signals; require at least two distinct originals, with duplicate material counted once. |
| Generated wording respects the selected language and does not copy inspirations | Check script/overlap, then independently review the actual language and supported connection against bounded original excerpts. Human-kept text remains exact. |
| Locked entries survive **byte-identical** | Copied forward from storage, never from the model's reply — the model is asked to reproduce them and then not trusted to. Violations are counted and logged. |
| Pins, dismissals, locks survive regeneration | Columns on entries, carried by code; the model never sees or controls them. |
| Cosmetic machine echoes do not repeat in one reading | Normalize Unicode, case, whitespace and final punctuation for duplicate detection on proposals and no-change carry. Retain stored human choices verbatim, including deliberate duplicates. |
| Rejected output cannot clear a valid reading | Keep the supported fallback, publish no unchecked proposal, and fail/retry the job instead of recording empty success. |
| "Nothing changed" is a decision, not a silence | A no-move/no-signal pass carries the support-projected reading, not withheld machine conclusions. It compares that result to stored entries; removing stale text or updating citations is a change even if the model reports `noChange`. |
| No empty first reading | With no reading yet, a pass whose result shows no entry writes no version and returns `nothing_to_synthesize`. A live reading counts for the hunch (`hasLiveReading`) only while it shows a non-dismissed entry, so an empty or all-dismissed reading never switches the hunch off. |
| Stale generation cannot replace newer material | A per-profile revision is captured before input reads and locked/rechecked at commit, alongside the artifact-family lock and worker claim. Concurrent source, statement or human edits make generation retry. |
| Order-shuffled citations are not a change | The no-change comparison treats citations as a set. |
| Rejected content does not return | A dismissed entry's exact words are removed from any proposal. A newly written entry that is a near-paraphrase of a line the person dismissed or judged `not_true` in the last 30 days is refused in code (`paraphrasesRefusedLine`) and repaired by the one retry; a line already published is refused only when it is the refused line itself. Corrections are shown to the writer as before and after pairs and outrank model phrasing. The same gate reads everything else they said no to or put right: patterns, early guesses, thoughts about an inspiration, principles, and lines older than the window (`said-no.ts`, 2026-12-29; for good, a later yes lifts it, compared in code and never sent to a model), so none can come back as a line, while their inspirations stay choosable. The early guess, the thought after a save, "Is this you?" and the patterns asked about ask the same list before they are written or shown. A standing line that IS such a sentence, in the same words or another ending (`isTheSameSentence`), is no longer said anywhere from the moment of the no (`hidden-lines.ts`); its row is kept. |

Versions form a chain: the previous live artifact is marked superseded and
points at its replacement. Nothing is mutated in place; history is walkable.

Personal read projection checks **all** an entry's citations. Unkept generated
entries with lost support are withheld; locked/pinned words stay, explicitly
marked as changed support, without old generated explanations. These kept
entries remain available to synthesis as the person's choices, with no old
citations presented as support. Exact body-and-type matches may acquire fresh
validated citations without rewriting the words. Unsupported machine entries
also stay out of the personal principle generator's current-reading context.
The check is standing/ownership, not a new semantic-quality threshold. Pending
source/statement reassessment and potentially contaminated legacy context still
need separate handling; these projections do not certify that work complete.

### 5. The group's top of mind — retired

Cohorts (goal `the-week-comes-home`) do not revive it. Nothing writes on a
cohort's behalf: the cohort agents (tonight's line, the week, the pod line,
the step) each read one student's own saves, or members' cohort-visible saves
only, and propose to a person. They will be documented here when they land.

Rooms left the product on 2026-10-15 and their engine on 2026-10-17
(phase 1 of the retirement: code only, no migration). `refreshTopOfMindForGroup`,
the room derivation pass (`deriveIntoProfileId`), room principles and room
support review are deleted, and nothing enqueues room work. A
`refresh_group_top_of_mind` job — or any other room-shaped job — already in
the queue is settled by the worker without running (`retiredGroupJob` in
`packages/api/src/lib/queue.ts`); the enum value stays until a migration
removes it. The room tables and their rows are kept, unregenerated, pending a
drop decision; see `docs/map.md`. The thresholds that gated a room's first
draft (`GROUP_DRAFT_*`) and a room signal's serving
(`GROUP_SIGNAL_MIN_VOICES`) went with it.

---

### 6. The person's answers: what is stored, and what reads it

Founder, 2026-12-26: "We did a lot of explorations on creating the top of
minds but why are they still not wow-inducing?" One cause found by audit
that day: a person's answers are the only ground truth in the system, and
they changed almost nothing downstream. The table is what the code did
before `packages/api/src/lib/person-answers.ts`, verified by reading it, and
what it does now.

| The answer | Where it is stored | What read it before | What reads it now |
|---|---|---|---|
| A thought about an inspiration, or the line that joins two, **Not quite** with what is closer (`POST /api/inspirations/:id/reaction/closer`, since 2026-12-28; there was no way to say it) | `save_reactions` (`closer`, `closer_to`, `closer_at`; migration 0145) | Nothing: it did not exist. | The writer, as a before and after pair among the corrections (`withSaveCorrections`, 30 days); a line that joined two is gone back to once, as in item 6. The next early guess (`loadHunchInput`). Their words are served where the thought was, with the old one crossed out. The unsaid thoughts, the pair to find, the early guess and a new chat leave the old one out. No call and no job of its own. |
| Top of mind, **Not quite** with what is closer (home sends `POST /api/feedback`, `value: partly`, `correctionText`) | `feedback` (`target_type = top_of_mind_entry`, `correction_text`, `target_revision`) | The writer only: one line among up to 20 mixed verdicts ("entry judged partly: … \| their words: …"), unlabelled as a correction, its text unbounded (up to 2,000 characters a row), and silently dropped once a signal the old line cited was reworded or retired. Selection and the lead pair: nothing. No gate. | The writer, as a before and after pair in the answers block (at most 3, each side 240 characters); selection and the pair, where a corrected line protects its signals and saves from a penalty; still dropped when the line's support is gone (a privacy rule, below). **The next writing goes back to the same saves, once** (item 6, below), and the line is never said again as it was: where nothing closer came, home shows it crossed out over their words. |
| Top of mind, **judged not true** (`value: not_true`) | `feedback`, as above | The writer only, in the same general block, held to "must not come back in the same form" by instruction alone. | The writer ("said no" list); selection (×0.7 on the cited signals); the lead pair (×0.5 per save it was written from); the paraphrase gate. The line is rewritten at once. |
| Top of mind, **dismiss** (`POST /api/top-of-mind/entries/:id/dismiss`) | `top_of_mind_entries.dismissed_at`, carried into every later version | Code only: the same words, character for character, could not be published again. The writer was never shown a dismissed line, so a paraphrase could return. Selection and the pair: nothing. | All four, as for not true. Dismissing the lead also asks for the next line at once; the dismissed line is kept on its row. Restoring the entry lifts all of it at the next refresh. |
| Top of mind, **edit** (`PATCH /api/top-of-mind/entries/:id`) | The entry's `body` is replaced in place and locked; the earlier wording is not kept | The writer reproduces a locked entry verbatim. | Unchanged. It counts as accepted (its signals and saves are never penalised). There is no "before" to show, because none is stored. |
| Top of mind or signal, **true / partly without words** | `feedback` | `true` on a signal raises its confidence (`computeSignalConfidence`, `affirmed`); the writer sees the verdict line. | Unchanged, and `true` on a line marks its signals and saves as accepted. **A plain `true` on the lead holds it** (below). |
| Signal, **not true** | `feedback` (`target_type = signal`) | Selection (`SELECTION_DISPUTED_MULTIPLIER`), contested pairs, the writer's verdict line. Principles: nothing, so one could be written from it. | As before for the reading, and `signalRefused` (`packages/api/src/lib/signal-refusal.ts`): it is in neither principle path, and no candidate may paraphrase it; a principle already on it loses its support (their words stay, marked; WAKA's sentence is out of view, its row kept, and a yes brings it back); guesses, themes, recall, the graph and introductions leave it out; `/api/signals` marks it `refused`. |
| **"I hadn't seen that" / "I knew this"** | `feedback.novelty`. On a reading or a signal, only with `WAKA_COHORTS` on. On the person's own principle, always: it is asked once, after their Yes, and may be left unanswered. | No generation. Only the operator measurement in `packages/api/src/lib/seen-evaluation.ts`, which counts both answers by what they were about. | Unchanged: still read by no generation. On screen it is no longer the last thing: see "What a yes leads to", below. |
| Hunch, **Not quite** with what is closer | `hunches.status = declined`, `hunches.correction` | The next hunch's writer ("declined hunch" beside "what they said instead"). The top of mind: nothing. | Unchanged. |
| **"나잖아" / "So me"** at a thought after a save, the answer to an old question, last night's line or the guess (since 2026-12-30) | `line_reactions` (`kind = me`) | Nothing: it could not be said. | The next reading's writer and the next hunch's, as lines they said are true of them, to go on from and not to say again (`feltTrue`, 30 days, three lines). None resting on something judged tender. |
| Principle, **Yes** | `feedback` (`value: true`), `principles.held_since` | Makes the row readable (chat context, the document for other AIs). It also asked for a manual refresh, which rewrote the line on the home screen. | Makes the row readable. Asks for no reading. |
| Principle, **Not quite** (their own wording, `PATCH /api/principles/:id`) | `principles.statement` and `locked_at`; the replaced sentence in `principle_statements` (`reason = minted`) | Their wording was already the one every reader uses, and generation never rewrites a locked row. The proposer saw it as one more held principle, with no sign it was their rewrite. | The proposer reads the latest 3 as "you wrote / they wrote" and is told to write new candidates in their register. |
| Principle, **No** | `feedback` (`value: not_true`); the row is kept, out of view | The same sentence matched in code; a paraphrase matched only if the relation judge (a model) said "same". The proposer was shown the refused sentence under "Principles the person already holds". | The proposer is shown it as refused ("never propose one again, and never a paraphrase"); a near-paraphrase is matched to the refused row in code, with no judge call. Asks for no reading (it used to rewrite the line on the home screen). |

**One read, three uses.** `loadPersonAnswers` runs once per refresh, in the
snapshot transaction, before selection. It reads only rows that already
exist (no migration): the person's verdicts on lines of their own reading
inside `ANSWER_WINDOW_DAYS` (30), and the dismissed and kept entries of the
live reading. A line is one wording (case, spacing and a closing full stop
ignored); the latest answer on a wording wins, and what the live reading
says now (dismissed, or kept) outranks an older verdict. A line is *refused*
when it is dismissed or its latest verdict is `not_true`; *corrected* when
the latest verdict carries the person's own words; *accepted* when the
latest verdict is `true` or the entry is locked or pinned. A `partly` with
no words says neither and protects like an acceptance. A failed read costs
the steering for that run, never the reading (savepoint; only the error's
name is logged).

1. **Selection (code, no model).** A signal cited by a refused line, and by
   no accepted line and none put right since that no, scores `SELECTION_REFUSED_LINE_MULTIPLIER`
   (0.7) of itself. A save in the stored pair of a refused line
   (`ground_save_ids`), and of no accepted one or one put right since, costs its pair
   `COLLISION_REFUSED_SAVE_WEIGHT` (0.5) each. Nothing is excluded: the
   person refused a sentence, and the save may still be the one that
   matters. A line written before pairs were stored has no stored saves, so
   only its signals are lowered.
2. **The writer sees their own words.** One block, built by
   `renderPersonAnswers` and placed after the lead's instruction and before
   the closing checks: the lead's earlier wordings ("already said", at most
   `COLLISION_RECENT_LEADS` (3)); the lines they said no to, "never say any
   of them again, and never a paraphrase of one" (at most
   `ANSWER_PROMPT_LINES` (3)); their corrections as pairs, "you wrote / they
   answered" (at most 3; the two labels are in the language the person
   reads). Each side is clipped to `ANSWER_LINE_CHARS` (240) characters, and
   everything typed by a person or written by a model is fenced. A line
   shown here is not repeated in the general verdict block or in "already
   said". The block is present with or without a chosen pair, and absent
   when there is nothing to say.
3. **The gate (code, not a model judge).** `paraphrasesRefusedLine` compares
   a newly written entry with up to `ANSWER_GATE_LINES` (12) refused lines,
   by the reading gates' own words (`readingWords`, `sameStem`): the same
   wording, or at least `REFUSED_PARAPHRASE_MIN_SHARED` (3) shared concrete
   words covering `REFUSED_PARAPHRASE_MIN_OVERLAP` (0.7) of the shorter of
   the two. A match is refused with the code `refused_line`, and the one
   existing retry is told why. When that retry does no better the run ends
   as "nothing better came": nothing is published, what stands (or the
   dismissed line's silence) stays, and no job fails or runs again. A line in another script than the refused
   one shares no words and passes: that case is left to the instruction.
   Words already published are refused only when they are the refused line
   itself, so the gate never empties a standing reading over a resemblance.
   A standing lead they answered with a no or a correction is also never
   held by the pair gate (section 3, "The gate may surface nothing").
   **Already said.** The same code step refuses a newly written entry that
   is, word for word (`answerLineKey`: case, spacing and a closing full stop
   ignored), one of the person's last `COLLISION_RECENT_LEADS` (3) leads,
   with the code `already_said`. That used to be a prompt line only. The
   words standing now may be returned unchanged (a reading that did not
   change is not a repeat), and a lead held by their yes is never judged.
4. **What each answer does to the line itself.** No: it is rewritten, and
   never said again. Corrected: it is rewritten using their words. **Yes: it
   holds.** `acceptedLeadHold` reads a plain `true` (no words of their own)
   whose wording is the standing lead, and for that run the lead is treated
   exactly as a line the person locked: the writer is told to reproduce it,
   no gate judges it again, and it keeps its place, its citations and its
   stored `ground_save_ids`; the run may still write the entries under it.
   Nothing is stamped on the row. The hold is read from the yes each time,
   on every refresh, one the person asks for included, and it ends by
   itself when:
   - a save it was written from is deleted or left out of memory
     (`ground_save_gone`; that act also asks for the reading at once);
   - they answer the line again with a no, a correction or a dismissal (the
     latest answer on a wording wins), or edit it (an edited line is locked,
     which is theirs outright);
   - `ACCEPTED_LEAD_HOLD_MAX_DAYS` (14) days have passed since the yes
     (`max_age`). Twice `COLLISION_HOLD_MAX_DAYS` (7), the longest an
     unanswered lead may be held by the pair gate: an accepted line has
     earned more than one nobody answered. Not longer, because a top of mind
     that cannot move for a month has stopped being about now, and it has to
     stay inside `ANSWER_WINDOW_DAYS` (30), the only span a yes is read in;
   - its cited support stops standing, or the reviewer no longer finds it
     supported (`support_gone`): a held line is still reviewed.
   The run's `publication assessment` log line carries `leadHold`: `held` or
   `released` with its reason and day counts, never wording. A yes to a line
   under the lead protects its signals and saves as before and holds nothing.
5. **Principles.** The proposer (`renderPrincipleDistillContext`) shows the
   latest 3 refused proposals apart from the held ones, and the latest 3
   rewrites beside the sentence each replaced, read from the row's own
   statement chain. `refreshPrinciplesForProfile` matches a candidate that
   `paraphrasesRefusedLine` calls a paraphrase of a refused row to that row
   before any judge call. The person's wording was, and stays, the one
   statement every reader uses.
6. **A correction is written from again, once** (first-week audit,
   2026-12-28). `chooseCollision` skipped every pair already used, so what
   the person put right could not come back: the next line was about
   something else. Now, when a correction is newer than the live version,
   the saves under the corrected line (`goBack`: the stored pair, else the
   ones home showed) are what the lead is written from, whatever the band,
   the sitting rule or "already said" say. The writer is told they are the
   saves to go back to and must name exactly those. Same calls, same
   ceiling. The version that follows uses the turn up, whatever came of it.
   Two gates hold it: a new line may not paraphrase a corrected one, as it
   may not a refused one, and may not only hand back their own correction
   (`onlySaysTheirWords`: at least 0.7 of the new line's concrete words are
   in it). When nothing passes, a `no_change` version is written and the
   job is not run again. `GET /api/top-of-mind` sends `closer` beside such
   a line (`theirWordsFor`), and home says those words with the old line
   crossed out. The public page, chat and stored questions leave
   the old line out. **A pattern said in the first line's place is a line
   here too** (2026-12-29): `loadPersonAnswers` reads its "Not quite" with
   the others, so it is one of the corrections the writer is shown and is
   gone back to once, to the saves home showed under it. It was one verdict
   among up to 20, and nothing went back.
7. **What a yes to a principle leads to** (first-week audit, 2026-12-28).
   After the second answer the same bubble says one more thing, with no
   model call. First, one of their own inspirations that went another way
   (`strainingSave`, `packages/web/src/components/PrincipleEvidence.tsx`):
   only where the sentence was minted with an exception (`unless_when`,
   which the writer may name only when a cited inspiration shows it, and
   which `contrastIssue` and the grounding judge both checked), and only when
   exactly one inspiration under the principle says that exception in its own
   words. Its row opens the principle's page, where that one stands apart
   under its own name and Edit takes their wording. Otherwise their next
   question about it (`chat_openings`), and with none written yet, the chat.
   *Not built, with its cost.* (a) A question is written only once a
   principle is held, so right after a first yes there is usually none.
   Writing it for the one sentence about to be asked is the same single call
   moved earlier, and is wasted only when the answer is not a yes; it needs
   the opening reader to accept a sentence still being asked. (b) Few
   principles carry an exception. Looking for a contrary inspiration for the
   others needs one new call for each yes: the principle and up to a dozen
   of the person's own inspirations nearest it, answering with one id and the
   words that show it, or nothing, and code checking those words are there.

**Spend.** No model call is added anywhere; the lead's calls are what they
were (two drafts, one critique, one review, the one retry and its review,
inside `TOP_OF_MIND_MAX_MODEL_CALLS` (8)), and a paraphrase of a refused
principle now costs one judge call less. Prompt size: with no answers the
writer's prompt is byte for byte what it was. One correction of a
67-character lead with a 47-character answer measured 240 characters added
to the prompt, against 279 for the same correction in the general verdict
block it moved out of, so that case is 39 characters shorter than before.
A dismissal, which the writer never saw before, adds about 150 characters
plus the line. The block is bounded at under 3,000 characters (three refused
lines and three pairs at 240 characters a side, plus fixed instruction), and
the general verdict block, whose corrections were unbounded (20 rows of up
to 2,000 characters), is now clipped to 240 characters a correction.
Characters, not tokens: no tokenizer was run.

**Only this person's answers, ever.** Every row is read through
`feedback.profile_id` and through the owning reading's
`top_of_minds.profile_id`: a verdict filed by another profile, or filed
against another profile's line, matches neither. Words leave for the model,
and are compared by the gate, only while the line's support still stands or
the person kept it (`personalEntryReadable`, the rule the general verdict
block already used) and every save in its stored pair is still theirs and
in memory. Ids used for weighting never leave the process, and the trace
(`answers` in the publication assessment log) carries counts only.
**Erasure:** `feedback`, `top_of_minds` and, through them,
`top_of_mind_entries` and `top_of_mind_entry_signals` cascade from
`profiles`, as `principles` and `principle_statements` do; nothing this
reads outlives the profile. Deleting one save does not delete older
readings' lines or the person's typed corrections. A line stops being sent
when a save of its stored pair is gone or excluded, or when a cited signal
stops standing; a typed correction about a line whose signals all still
stand is still sent. That last case is as it was before this change.

**Which kind of line lands, in shadow (2026-12-28).** Off unless
`WAKA_LINE_LANDING=1`. When on, beside each new home
line the refresh records the line the person's own past reactions would have
put first. It changes nothing shown, is read by no writer and no choice, and
costs no model call: `docs/what-lands.md`.

**Not verified.** None of the new instructions has been run against a live
model; only recorded providers answer them
(`packages/api/src/lib/person-answers.db.test.ts`,
`packages/api/src/lib/principle-proposal.db.test.ts`). Every number here is
a first choice, calibrated on no real person. Whether a writer shown
before and after pairs actually writes closer to the person is the claim
the January tests have to settle.

## The gardener: the standing set, revisited

Matching happens at candidate time and never again — so two standing
signals that name one pattern (minted on different days as the wording
drifted, or minted as siblings while the judge was unreachable) would
coexist forever, splitting their evidence. Once a week per profile
(enqueued nightly beside the principles cron, keyed per ISO week), the
gardener looks:

- **Scan**: pairwise cosine in process over the stored vectors of up to
  `GARDENER_SCAN_LIMIT` most-recently-evidenced active and emerging
  signals. Suspects are pairs at or above `GARDENER_SUSPECT_MIN_COSINE` —
  the attach threshold itself, so only pairs derivation would already call
  the same pattern.
- **Judge**: at most `GARDENER_MAX_JUDGED_PAIRS` per pass, strongest
  first, with the same austere judge derivation uses. Pairs already on the
  record — a proposal in any state, or a contradiction — are never asked
  about again.
- **Record, never act**: `same` writes an unresolved `signal_duplicates`
  row — a PROPOSAL; `opposed` writes the same contradiction row a
  capture-time opposition writes; `independent` writes nothing.

All comparison calls finish before the batch transaction starts. A failed
later call cannot leave earlier proposals persisted. The final transaction
checks the input revision and worker claim, acquires non-waiting statement
locks, and rechecks recorded pairs. A keep-apart decision arriving during a
call wins over that late verdict; a concurrent human edit makes the pass retry.

**The merge is the owner's act** (`POST /api/signal-duplicates/:id/resolve`,
human sessions only — the world never moves unless the user moved it, and a
merge moves their memory):

- `merge` — the survivor is the locked side if exactly one side is locked
  (the person's own words always win), otherwise the elder. The survivor
  gains an evidence link for every inspiration the other side witnessed
  that it lacked; the other side **retires** keeping its statement, its
  history, and its own evidence links — retirement is provenance, never a
  half-delete — and the proposal records the survivor in
  `merged_into_signal_id`. Top-of-mind and principle citations repoint.
  The survivor's confidence recomputes from its widened evidence.
- `keep_apart` — a standing answer the gardener respects forever.

---

## Review: what WAKA asks, and when

The current Home review is a human confirmation flow. Top of Mind appears
first. Tapping the avatar cycles to an invitation only when an owned queue is
available; choosing **Dive into review** or **Actions → Review suggestions** opens the cards. An explicit older
`?open=claims` link can also open it. No timer interrupts the reading. Agent
profiles do not show the human's queue or ask the human to judge agent memory.

A sitting contains at most **five cards total**, one visible at a time:

| Priority | Eligible content | Order and repeat rule |
| --- | --- | --- |
| 1 | Pending captures proposed by a collector/MCP connection for the human to keep or decline | Oldest proposal first. Pending proposals expire after seven days, so they go before patterns. Kept, declined and expired proposals do not return. |
| 2 | Active or emerging signals with no feedback on their current wording | Most recent evidence first, then creation date and ID for stable ties. Confidence does not affect this order. A changed statement can return after its sources are revalidated. |
| 3 | Active, unlocked signals whose latest answer on the current wording was `true` or `partly` more than 90 days ago (`CLAIM_REASK_DAYS`) | Oldest answer first, only in slots not taken by unanswered signals. A fresh answer restarts the interval. `not_true` on the same wording is not re-asked. |

**No saved original is ever asked about (since 2026-12-29).** Home asked "이 메모, 지금도
중요해요?" / "Does this still matter to you?" of whatever was thirty days old, and age was all
it went by: a reviewer wrote 184 invented lines about a death, an illness, abuse and wanting to
die, and 184 of 184 were offered. No list of words closes that, so nothing of theirs is lifted
for that question. `GET /api/inspiration-relevance` answers an empty list, because a page already
open still calls it; `GET` and `POST /api/inspiration-relevance/:id` are as they were, and one
left out earlier has its way back on its own page. A chat begun on the question still opens.

| Constant (`signals.ts`) | Value | Meaning |
| --- | --- | --- |
| `CLAIM_REASK_DAYS` | 90 | Minimum age of the current-wording `true`/`partly` answer before a re-ask. |

Both signal queues require current, owned support before pagination. Dismissed,
retired, explicitly unsupported signals, statements with a stale source or
citation revision, and the yielded side of a settled contradiction are not
offered. Even a remaining valid witness does not silently repair a stale one.
Pending support is revalidated by the existing worker; asking the person is
not a substitute for that check. An emerging signal with one current witness
can still be offered for confirmation; the three-witness promotion bar is not
an admission rule for asking a human.

Selection uses SQL and the rules above, without another model call. Five is
a bound on the current sitting, not a daily generation quota. Home reads the
queue on arrival, profile change, reconnect, or returning Home from another page; more can be offered on a later
visit. Exiting leaves unanswered cards available. A failed queue read offers a retry in Actions; successful endpoints can still contribute cards. Leaving an original out, or taking it back, uses its current source revision and a versioned, idempotent decision. No choice is replayed onto edited material.

Answers send at the press. The outgoing animation starts immediately, but a
reading card advances only after the write succeeds. Slow saves show progress
and refuse another press; a failure restores the same card with retry wording.
If the server rejects an outdated wording revision, only the existing sitting's
IDs are rechecked against the current queue. A rejected choice is never applied
to a new sentence, and refreshing does not refill the sitting's slots.
Late callbacks from an old card or profile cannot remove a different card.
`true`, `partly` and `not_true` are verdicts on the signal's current revision;
they never edit or remove its original inspirations. Feedback can adjust
confidence or settle a contradiction, but does not become a new independent
capture. Keeping an agent pick uses the ordinary idempotent inspiration save.

**Retained inspiration-review APIs.** The separate inspiration-review panel,
selection flow and `/review/:id` UI were removed; their storage, owner access,
answer history and compatibility routes remain. An automatic API selection
resumes the one open session, otherwise chooses one original: never-reviewed
first (newest first), then revisits by oldest engagement. A saved nonblank,
unskipped reflection and a Keep/Skip choice both establish a 24-hour cooldown.
An explicit source selection bypasses that cooldown and preserves its order,
with at most five sources. Reads neither choose replacements for deleted
sources nor generate questions. Requested questions bind current source
revisions, the recent saved answer history and language context; stale AI
premises are withheld while human answers remain. Repeated answers and
context-only references cannot multiply the same evidence origin. These API
rules do not describe a second current UI journey.

Implementation: `packages/api/src/routes/signals.ts`,
`packages/api/src/routes/claims.ts`, `packages/api/src/routes/harvest.ts`,
`packages/api/src/lib/review-sessions.ts`,
`packages/api/src/lib/review-dialogue.ts`,
`packages/api/src/lib/review-answer-derivation.ts`,
`packages/web/src/pages/Home.tsx` and
`packages/web/src/components/ClaimSlip.tsx`.

## Chat and retrieval: which memory a reply uses

New chats belong to the selected profile. Its chat list, messages, drafts and
saved takeaways stay in that profile. Normal new chats read only that profile's
memory; an agent profile's sources are identified to the model as agent memory,
not the human's biography. WAKA describes the selected agent's records without
claiming to be that agent or to have performed its work. Existing human-owned
`agent`/`both` conversations retain their explicitly chosen same-account scope;
ownership is rechecked on each read. Their existing unavailable-agent fallback
is the human owner's memory, as specified in the data model. No new perspective
selector or cross-profile sharing is introduced by this review.

The reply uses at most ten complete messages from this conversation (five
turns whole; eight until 2026-12-28), bounded
to 8,000 characters. It drops assistant turns whose cited memory changed and
discloses missing earlier context. It never loads another chat's transcript.
Search uses human message text; a short continuation can include an earlier
human topic, and attachment names provide a fallback when no human words exist.
An explicit correction suppresses saved memory unless the person asks to compare
it. A chat message does not itself create an inspiration, signal or Principle.

Context includes readable owned Principles in rank order, current Top of Mind,
and relevant owned inspiration material. An explicitly selected starting
Principle or inspiration receives focus; clearing or deleting that source does
not recreate it. Questions about changes in thinking may additionally read
dated earlier Top of Mind versions. Dates are record dates, not proof of when
the human formed a belief. Human-kept words remain available with support state.

Inspiration retrieval matches literal terms across text, unskipped written
reflections and ready enrichment. When current personal embeddings exist and
the budget permits, one bounded query embedding adds semantic matches. It
checks embedding model, dimensions, ownership and current canonical input hash;
failed lookup falls back to lexical results. Diversity reduces repeated semantic
matches. Scans, child counts and excerpts are bounded, so this is not exhaustive
whole-archive reading. Only available enrichment is shown; pending attachments
have no known contents. Excerpts are deterministic for citation reopening and
may omit passages beyond their bounds.

The text allowance remains 16,000 characters: 8,000 for Principles, 4,000 for
readings and 4,000 for raw material. Individual source excerpts are capped at
1,600 characters. Existing Both chats interleave source owners within shared
limits. Chat-attached photos/files are stored with their message but their
contents are **not read by the reply model**; the prompt says attached, not read.
Ready enrichment on a saved inspiration is a separate source path.

Send records the user message and reply intent in one transaction. The same
message ID replays the saved result; different words under it conflict. Reply
retry compares the previous request ID, and an ambiguous dispatch is not
automatically purchased again. The existing limits remain three attempts per
message per hour and twenty reserved provider slots per account per hour.
Stop prevents late publication while preserving the user message and its
dispatch accounting; the UI can continue with a new message. Failed replies
can be retried explicitly within the budget.

After generation, publication rechecks the current transcript, scope and source
hashes under the conversation lock. It locks every selected profile's generation
revision, plus the material revisions of raw captures passed to the model.
The second fence also protects captures that have not formed signals yet.
It uses nonwaiting source locks so a busy editor is not deadlocked or aborted
by the reply. An unchanged selected context can publish atomically; a changed
or busy source refuses publication and retains the user message and billed
attempt. No database lock spans a model/embedding request. Unrelated agents
remain writable.

### Where a reply's time goes (2026-12-28)

The API and worker run in one region and the database in another, about 60 ms a
trip, so the number of trips decides the wait, not the work in them. Reads that
do not need each other go through `together` (`lib/together.ts`), which starts
them in the order written: a lock first, then what it guards. They share a trip
only where statements are prepared (`WAKA_DB_PREPARED_QUERIES`); elsewhere they
go one by one, unchanged.

A send commits the message, its reply request and its job, wakes the worker, and
only then reads the chat for its own response. A response lost after that is a
kept message: the same id sent again returns it. After the memory search, one
set of reads answers both "is it still what was sent?" and "what did the search
find?"; publication reads everything again. `GET /:id/reply?after=<revision>`
carries the chat when it has moved past that revision.

The reply is one answer judged whole (length, quotes, citations, grounding), so
its words are not shown as they arrive: the checks could still take them back.

### What a reply is held to (founder, 2026-12-26)

"chat experience SUCKs right now": generic replies, slow replies, replies too
long, "Literally all of this". Ruled that day: chat is for **thinking with my
saves**, in the voice of **a sharp friend, one to three sentences**, and a chat
opened from a line begins with **one sharp question** from WAKA.

- **The instruction** (`CONVERSATION_REPLY_INSTRUCTION`, `queue/gemini.ts`) asks
  for a reply that rests on what the person saved (quote it, connect two saves,
  push back), in one to three short sentences, with at most one question back,
  and for one short kind line (`kind: "decline"`) when the message asks for
  something outside thinking with their saves.
- **The gates** (`lib/conversation-reply-gates.ts`) hold it in code. After
  parsing, `judgeConversationReply` checks: at most three sentences and about
  60 English words or 120 Korean characters (more only when the last message
  asked for detail in words); quotation marks only around words that are in a
  source or in the person's own messages; citations that name a real source
  with exact words; at least one citation when code found a save close (the
  chat was opened from a line, a principle or a save, or the vector search
  returned a save); one question at most; no 합니다 endings. Lists, headings and
  bold are flattened to prose.
- **An answer is an answer** (2026-12-28, "대화 수준도 너무
  이상해"). The first sentence answers; the reason or the next concrete thing
  follows. WAKA's own line is WAKA's words: it is explained or dropped, never
  laid at a save's door. Never "still open". Someone who asked is not asked
  back when there are questions of theirs to offer. Honorific verbs about them
  are made plain in code (`plainAddress`).
- **A cut at once, or one more asking, then a mend.** What a cut mends (too
  long, an invented quote, a citation that does not hold, a second question) is
  cut with no second call (`mendAtOnce`, "답변 속도도 너무너무너무 느리고"), unless
  that leaves under half of it or nothing of theirs. Any other reply that breaks
  a rule is asked for once
  more with the reasons (only while the account's hour has room), and what is
  still wrong is mended in code: the sentence carrying an invented quote goes,
  the fourth sentence goes, a citation that does not hold goes. Only when
  nothing is left does the reply fail. This second call is **not** counted in
  the twenty hourly slots (the request row has no column for it); it is bounded
  at one per reply and logged as `[conversation-gate]`.
- **A save's own questions are answered too** (2026-12-28). They are written with
  its reaction; once that line is stored, one more call to the chat route
  answers them (`answerReactionAsks`, `lib/chat-openings.ts`), held to the same
  gates and matched by the question, never by its place. The reaction itself
  waits for none of it.
- **It waits behind nothing** (2026-12-28). A fresh reply is claimed before any
  other job and has two seats of its own past the four live claims
  (`waitedReply`, `lib/queue.ts`); it used to take its turn behind every read of
  a save.
- **An echo.** Each inspiration saved three weeks or more before the message
  carries `savedAgo`; when the vector search found close saves but chose none
  that old, the closest older one takes the last place.
- **Never a save taken out of memory**: the word search now filters
  `memory_excluded_at` as the vector search always did.
- **The saves a reply used** are its stored references (at most two), returned
  with each message as `citations` and shown as save cards under the reply.

### The whole talk, not one reply (2026-12-28, goal item 4)

"정말 적극적으로 다가와야 돼." Twelve marked talks of five turns showed where a
chat died (`docs/craft/five-turn-talks.md`). `lib/conversation-turn.ts` reads
the words already in the chat, with no model:

- **What kind of turn it is** (`turnMove`): `ends`, `no`, `short`, `asks` or
  `says`. The writer gets one to three short lines about this turn only
  (`turnLines`), in place of rules every reply carried.
- **What to search with.** A nod or a bare no is searched with the person's
  last full message, never with WAKA's guess.
- **What has been used.** A source an earlier reply cited carries `used: true`.
- **What is still unsaid.** On a nod, a no, or words that find nothing, up to
  `UNSAID_SAVES` (3) saves this chat has not used stand in: the ones the opening
  line was seen in when home shows that line alone, then the newest. In memory
  only, theirs only, none newer than the message, 600 characters each, inside
  the same 4,000. One or two small reads; no model call, no embedding.
- **A bare no changes the direction**: the saves the refused turn stood on are
  left out for that turn while another is there; the opening stays.
- **Moving on is allowed.** Past the first message, when the vector search ran
  and found nothing near a full message, the opening no longer has to be used.
- **A goodbye ends it**: no lookup, no question, nothing to press.
- **Words about dying or self-harm are not led** (`heavyTalk`): every rule here
  steps aside for that message and the turns just after, and the writer is told
  to take it seriously and point to a person or a crisis line. In Korean it
  names 109, the national line open day and night, and 119 for danger now;
  elsewhere it names no number unless they say where they are.
- **Help never waits** (`lib/care-now.ts`, 2026-12-30). A chat's answer is work for a
  model, so it is put off at a program's or a person's ceiling and in a used-up hour, and
  fails with the model. Words of not living (`wearyTalk`) and of being hurt by somebody
  (`readWords().help`, the list people's chats read) are answered then by code: `setAside(null)`
  or `helpText`, no model and no spend. Said (1) in the drain, before waiting work is put
  off, all chats read in one trip; (2) when a worker ends without an answer; (3) by `GET /:id/reply`, when the answer is
  put off, failed, not begun after 5 s or unwritten after 15 s, so it needs no worker; (4) in
  the message's own write when it is one too many in a minute; (5) when they press Stop,
  which is about the answer and not about help. It takes the ordinary answer's
  place, so nobody is answered twice.
- **Worn out, or not living** (`lib/weary-words.ts`, 2026-12-30). `plain` is the
  line above. `unsure` ("다 끝내고 싶어") sets the job aside too, stays with what
  they said and asks one question: this thing, or being alive at all. A thing
  named and the talk goes on; anything else is plain. The list misses much that
  is said sideways, so the writer may answer `kind: "care"` on its own ear, and
  the gates step aside as they do for the list. In code (`setAside`): 109 in a
  Korean reply, the question while it is unsure, nothing offered or cited, and
  plain words of WAKA's own if the writer does not answer. Pills or a cut that
  may be minutes old put 119 (elsewhere, the local emergency number) first. A
  chat opened on such a save counts it as said (`opened`), and no other chat is
  offered it.
- **Saved instead of said:** `loadSaveMaterials` leaves such a save out, so no
  writer reads it; the after-save read answers `none` at once; no theme, no
  opening question and no follow-up is made of it, and home offers no game for a
  day. The save itself is kept and shown.

The gates read across turns too: a reply that only asks, a second question in a
row when they asked nothing, the opening line said again, the same idea after a
nod or a no (`AGAIN_SHARE`, 0.6 of its words, where it is 0.8 elsewhere), a nod
in place of a thought, an unasked "you should", and anything new after a
goodbye (`REPLY_LIMITS.endSentences`, 2). All but the first are cut in code; a
reply that only asks is asked for once more. A repeated beginning is logged and
named if the reply is being written again anyway, and never waited for alone.

### The next questions, written ahead

Founder, 2026-12-28: "not expect me to do this from the very beginning"; "체팅 경험
너무 느리고". A chat from a line of the reading opens on that line, as home said
it, with its saves; no opening is written for it (on held-out saves the line
passed the bar 13 times in 16, an opening written apart from it 2 in 8). What
is written is what the PERSON might ask next: `writeChatOpenings`
(`lib/chat-openings.ts`) runs at the end of the job that writes a reading and
of the job that reads a save, never able to fail either. For each of the first
`OPENING_LINES` (3) lines in home's order that has none, one call to
`askNextQuestions`, held by `gateOpeningAsks`, with one repair; refused twice,
nothing is stored and nothing stands in. The two or three questions are kept in
`chat_openings` and go with the saves they were written over (cascade). The top
of mind serves each line with them (`opening`) and with `chatId`, the chat that
already stands on it (`subject_hash`: the line's words, so a new version of the
reading does not lose it).

**The answers are written with them** (`chat_openings.answers`, 0138): the same
call returns what WAKA says when each is pressed, held to every rule of a
written reply (`gateReadyAnswers`). A press on an offered question is then
answered in its own request, with no job and no model call (`readyAnswerFor`),
while everything said in the chat so far was an offered question and both saves
still read the same. Anything else goes to the writer. What is written ahead
rests on at most two saves, the two its row is deleted with. A line whose
questions predate this is written once more. A save's own questions
(`save-reactions.ts`) have no answer yet.

**A principle they hold has its own** (2026-12-28). After the lines, the same
run writes for at most `OPENING_PRINCIPLES_PER_RUN` (2) held principles that
have none: one call each and at most one repair, the same writer, gates, table
and spending ceilings, no job of its own. Held means readable and answered: never one
still asked about, refused, disputed or no longer supported, and never an
agent's. It is asked from the saves the principle rests on
(`principleWitnesses`), one of which is enough; only a principle with none (put
in their own words, or declared) takes the saves nearest its words. A principle
already talked about is passed over: its page goes on with that chat. The row is
filed under the principle's id AND its words, so an edited sentence never shows
what was written for the old one; the edit, the undoing of an edit, "Not my
principle" and the removal delete it in their own transaction
(`forgetPrincipleOpenings`), and any other way out is cleared by the next run.
Once written it is never written again for those words; refused twice, nothing
is stored, the page keeps "Talk about this", and a later run may try once more.
Only `GET /api/principles` on the owner's own human session serves the questions
and the chat (`principleOpenings`), never the answers; the document for other
AIs, an agent, a keeper key and a cohort get the sentence alone.

### Nothing is drawn (founder, 2026-12-29)

> "too many things dont generate a good image to view sinpirations so lets just
> remove that functionality"

From 2026-12-28 to 2026-12-29 an opened inspiration, and a chat reply when it was
asked for, was turned into a small figure of words and lines. Both are removed:
opening an inspiration asks nothing of a model, and shows at once what was
written when it was saved, what it asks next and the inspirations close to it.
Asked "그려 줘" in a chat, WAKA says it cannot draw and says the thing in words
(`turnLines`).

What is left, on purpose. A `draw_save` job still waiting when this shipped ends
as done, with no call. An older page that asks is answered `{phase: 'none'}`. What
was drawn stays in `save_drawings` and `conversation_drawings`, in the export, in
erasure and under their triggers; a chat begun on a drawing's sentence still
opens on it (`conversation-opening.ts`). How it worked is in the history of this
file.

### A question asked months ago, answered since (2026-12-29)

WAKA asked something in June; in July they saved something for its own sake,
and it answers it. Home says so once, on a dot behind the first, and the page
behind it shows the question, the inspiration and one sentence
(`packages/api/src/lib/asked-before.ts`). **OFF unless `WAKA_ASKED_BEFORE=1`.**
It rests on two things the person can check, so most days it says nothing.

**Which question.** A line of an earlier reading that ends in a real question,
was on their screen at least `ASKED_MIN_DAYS` (31) and at most `ASKED_MAX_DAYS`
(330) days ago, and still has everything it was written from. On screen means a
mark home made: this one's own (`asked_before.shown_at`), `home_line_choices`, or
a yes they said to it. That a reading was served proves nothing and is not used.
Never one they took away, answered with anything but a yes, or spoke about in a
chat; never one on home now; never one about loss, illness, or anything
`packages/api/src/lib/sensitive-inference.ts` names (`tooTender`).

**Which inspiration.** Theirs, by hand, in memory, saved after the question was
shown, read to the end. When a new one has its vector, `nearestQuestion` measures
it against the signals each question cites and the inspirations it was written
from: a line has no vector of its own. No call. The nearest must be
`ASKED_CLOSER_THAN_RELATED` (0.05) above the space's floor for "related".

**The one call.** `answer_asked`, on the queue every job waits in, under the
account's hourly budget and every money ceiling: `ASKED_CALLS_PER_DAY` (1) a
person, one attempt, no repair, and none while a sentence waits to be seen. The
pair is written down before the call, so it is never paid for twice. It reads
the question and up to `ASKED_SAVED_CHARS` (1200) characters, and says whether a
stranger holding both would call it an answer, the words that answer, one
sentence, and one next question or none.

**What code holds it to** (`judgeAskedAnswer`,
`packages/api/src/lib/asked-before-gates.ts`): the words are in the inspiration
letter for letter, among what the person sees on it (never a page's body or a
machine's description of a picture); the sentence carries one of them and one of
the question's; it is in the app's language, one statement, with no number,
name, address, advice, feeling or habit neither text holds. A question that does
not pass is left out; a sentence that does not is not asked for again. **What
code cannot tell:** whether it truly answers, and, when the inspiration is in
another language, whether the sentence says what the words say.

**It goes with what it rests on.** Triggers empty the answer when the inspiration
is changed, left out or deleted; the read asks every question's rule again, so a
refusal takes it at once; the row goes with the question and the account. Said
once: `ASKED_STANDS_HOURS` (20) after it was first seen it is never said again.
Only `GET /api/top-of-mind` on the person's own session carries it, added after
the reading is read, so a key, an agent, a guest, a public page and a cohort have
no road to it.

**What it costs.** Measured with the o200k tokenizer: 839 tokens of instruction,
53 of schema, about 80 of two short texts, 5 written for a no and 76 for a yes.
At the larger tier's price ($1 in, $5 out, per million): $0.0010 for a no, $0.0014 for a
yes, $0.0022 for the longest inspiration it may read; at one a day, at most $0.07
a person a month, without reasoning tokens. On the small tier about a tenth.

### Their own lines, for the film of their season (2026-12-29)

No model. `GET /api/report/lines` (`packages/api/src/lib/reports.ts`, off unless
`WAKA_REPORT=1`) gives the person at most `REPORT_LINES_OFFERED` (24) short things they
typed, word for word, `REPORT_LINES_OF_ONE` (2) of one inspiration at most, to pick a
film from (`docs/goals/a-report-about-me.md`). It keeps nothing. What may be a line is in
`report-lines.ts`, a heading or a want in `report-phrases.ts`, and pain in `fit-to-show.ts`.

**What is read is bounded, because it runs in the request:** the newest
`REPORT_SAVES_READ` (400) inspirations they put down themselves. Lines are cut from the first
`REPORT_LETTERS_READ` (800) letters of each, and of each answer, up to the end of a sentence.
All of it is still looked at for pain, and one longer than anybody can save here gives no
line. Past `REPORT_LETTERS_IN_ALL` (1,000,000) letters, answers and photo descriptions
included, older ones are not read. No rule goes back over a text for each letter in it
(`report-speed.test.ts`).

### The opening question

A chat opened from a top of mind line, a principle or one save is created at
once with `requestOpener: true`. The same job that writes a reply writes one
question, as a reply request that answers no message (`user_message_id` null):
the saves the line rests on (or the save and its nearest by words; no embedding
call), one call to `openConversation`, `gateConversationOpener` (one sentence
ending in a question mark, at most 22 words or 64 Korean characters, open rather
than yes/no, a detail copied from a save and present in the question, not the
line again, not about the app), one more asking, and otherwise **no question at
all**: the person speaks first and nothing is said about it. It counts in the
hourly budget like a reply, is asked for only when a person opens such a chat
(never when a line is written), and a chat already opened from the same thing
and not yet answered is reopened rather than asked for twice. A chat that holds
only an unanswered opening question is not listed among past chats.

Citations must refer to supplied sources with exact quotes; a reference that
does not hold is removed from the reply rather than rejecting it (2026-12-26). Reopening revalidates identity, hash and quote offsets rather
than serving a copied old source. Historical assistant words remain in the
conversation, marked when their memory changed, and are excluded from future
model history. Structural quote checking is not a proof that every sentence is
semantically supported; live quality controls are measured separately. Citation
and context APIs remain; their old UI drawer/list was removed.

Implementation: `packages/api/src/lib/conversation-replies.ts`,
`packages/api/src/lib/conversation-context.ts`,
`packages/api/src/lib/conversation-material.ts`,
`packages/api/src/lib/conversation-retrieval.ts`,
`packages/api/src/lib/conversation-readings.ts`,
`packages/api/src/routes/conversations.ts`,
`packages/web/src/components/ConversationPanel.tsx` and
`packages/web/src/lib/use-conversation-reply.ts`.

## What WAKA leaves alone (2026-12-29)

A review ran 184 invented lines through everything live: a wake, a lump, a bruise that turned
yellow. A list of words knew none of the quiet ones, so WAKA put a clever thought to argue with
over them and made cards of them. A reader knows, and one already reads every inspiration.

**One more field in two calls already made.** `reactToSave` and `extractSignalCandidates` each
answer `tender` first: whether this speaks of a death, an illness, harm done to somebody or to
themselves, wanting to die, or a wound that is still open; in doubt, true. Both, because the first
is not made for something brought in, edited or read late, and the second is. Yes from either is
yes, and so is yes from our own list (`tender-words.ts`), which stands in front and then costs no
call. In the answer that says yes nothing else is written: no line, no question, no statement. The
bubble says it is saved and is quiet. An answer without the field is not judged, not a no.

**Kept with the inspiration**, `inspirations.tender` (null: not judged), with the state and the
words it was read of. **A no belongs to the words it was given for:** when they change (its text, an
answer, a recording's words, what was read off a picture or a page) it is not judged again, in the
same write, and our own list speaks until it is read. A yes stands until the new ones are read. **A yes that is
only our list's is not for good:** it counts as a yes everywhere, and `tender_text_hash` says `list:` with what the
reader had answered. When the list is put right the reader's answer stands again, at the next read or in the daily
run (`letGoOfListed`, no model). What was deleted under it does not come back. It is in no answer of any route, no view of a cohort and nothing sent
out. Their export says in plain words that WAKA does not bring it up by itself. It goes with its row.

**Where WAKA lifts something by itself** a yes is not used: a reading and its pairs, the early
thought, the week, the evening, principles, what a chat opens with or is offered, a question
brought back, a cohort's suggestions, somebody else's view of a line. Not
judged is used there as before, under one rule every writer and reviewer has in the same words
(`TENDER_RULE`): do not write about it at all. **A game needs a no**: find
the pair lays its cards by itself, so it takes only what was judged clear in the words it has now
(`clearOfTender`). **A picture for others does not**: they press the row themselves, so what nobody
has judged is offered by the lists (`fit-to-show.ts`) and only a yes is left out. So it is with the
lines of a film, which they pick too (`lib/reports.ts`).

**At home a no is needed too** (2026-12-30), wherever WAKA says something of theirs back by itself. A
line of yesterday's comes back only when every inspiration of that day was judged no (`mayRecall`). A
new one is joined to an earlier one only when it was judged no, and the earlier one too; in a written
line either may be from before anybody was asked (`JUDGED_SINCE`), if our lists find nothing in it. A yes
ends "잘 들었어요" over their words, and puts off "캡처나 메모도 있죠?" for a day (`later`, beside `still`,
told to the person's own page only). The risk that stays: an old one that speaks of pain in words no list
knows, which nobody has judged, can still be named in a line written about another.

**While it is not judged yet, WAKA says nothing from it** (2026-12-30, `beingRead`). A guess is written a burst after
a save and a reading can take longer, or fail, so one that spoke of pain in words no list knows was written from and
shown until its yes came. One not judged for the words it has now is handed to no writer, and each asks again at its
commit: while a `react_to_save`, `derive_signals` or `enrich_attachment` job of its own is pending or running, and
after a `derive_signals` that failed. The daily sweep has that one read again when nobody read it, for 14 days, or
when its tries were spent, once; one whose words may have been refused stays out until they are edited. That is the
guess, the line of another save, the related ones beside an extraction, a reading and its far pairs, a principle, the
week, the evening, a pod's step, an old question's answer (which waits), a follow-up question, what a chat opens with,
a reply, and what comes back at home. With all of a day still being read at nine, the evening looks again 20 and 45
minutes later, then lets it go: no try is spent and nobody is told. `writers-of-saves.test.ts` names every file that
looks saves up and counts the looks of those that write: a new one fails it (what it cannot see is at its top).
**Their choice is another matter:** a chat begun on it has it, by the lists. A save under the LINE a chat was begun on
is not: given an answer since, it waits like any other. The chat's search, by words or by meaning, leaves out what is
unread before it picks its few, so that it takes no place, and the writer is told only that something is still being
read (`stillReading`), so it never says that they saved no such thing. A reading that ended with an answer that did
not say, and what was saved before anybody was asked (`JUDGED_SINCE`), go by the lists as before. A reply keeps what
was unread at the press (`payload.unread`), so a reading that ends meanwhile does not end the reply. The cost: the
last of many brought in at once is looked at beside those already read only, so it is joined to none that still waits
for its turn. What they save next can be. **The guess still comes:** its run writes down what it left out
(`payload.leftOut`), and when that reading ends with no yes (`guessAfterReading`) it is asked for once more, when the
last of them is over, or at the first if nothing else was there. With nothing left no guess is written and no model is
asked. One run more at most for a reading slower than the burst.

**Where they go by choice nothing changes:** its own page, search, a chat on it. Only 비슷한 메모 is not
there, on its page or with it on another's: nobody asked for that. That
chat begins with their words and WAKA waits: no opener is asked for. A reply does not
bring one into a talk of something else: "아빠한테 맞았다" stays out while they ask what to give
아빠 for his birthday. It comes when what they wrote is about that very thing: a word in both that
says more than who, or one of these things said outright about the same person
(`sharesMoreThanWho`). By meaning alone it never comes. What nobody has judged goes by the lists.

**When a yes comes late**, every stored thought, starter, pair and line WAKA wrote from it and nobody
answered goes in the same statement (migration `tender_is_known`). A line of the reading, today's or
an earlier one's, is in no reader from then on, a chat asked how their thinking changed included, and
the reading is asked for again (`withdraw-from-signals.ts`). No pattern rests on it while it is a yes:
each writer of evidence leaves it out, the table refuses it behind them all, and every yes withdraws,
not only one that turned. The writers are named in `tender-yes-and-no.db.test.ts`; a new one fails it.

**It deletes nothing they typed or pressed.** A guess they answered, what they said is closer, a verdict
on a week, an evening or a step, a principle they said yes or no to: all stay, every refusal keeps
working (`said-no.ts`), and no reader brings one up or hands it to a writer while the judgement is yes.
A chat already begun on a line, a guess or a pattern keeps the words it began with and opens on them,
yes or no: they chose that talk. A guess is kept for it even if they never answered it (migration
`their_talk_stays`), and said nowhere else while it is a yes. A run already writing finds its material changed and does not publish.

**In a cohort** it stays placed and is seen as its owner chose, and brings nobody together: it is no
reason in who else kept this, in a suggested meeting or in a pod, and no "why" an organizer reads. A
list of what was placed is always whole (`listPodProposals`): left out of one list and not of another
the same person reads, it would be told apart as the one judged. Accepted (2026-12-30): a careful
student who kept the same rare link might suspect something from a name that is not there. It does not
say whose it is, or that anything was judged.

**What a no brings back.** With words of its own, a yes is taken back only after they are edited, and
then little returns at once: a guess and a line after a save were about the old words and went with
them, a line of an earlier reading was written from words that are gone, and a pattern that stood on
it alone is said again only once a reading has put it under the pattern. An inspiration of a photo or
a recording alone is judged again when an answer is added or it is read again: then what they answered
or felt something at is there at once, and a pattern waits for the reading all the same.

**What was saved before is null**, and nothing is backfilled. The reading reads up to 24 of a
person's inspirations anyway, so its first draft also gives the numbers of the ones nobody has
judged that are to be left alone (`toJudge`, `lib/tender-in-reading.ts`): no call is made for it, and
with none to judge the call is word for word what it was. Only one shown in full is asked about. A
line that rests on one it named is not published, and the answer is kept after the reading is
written: kept first, a yes would throw away the reading that was paid for. Words changed since:
not kept. **Only a yes is kept.** One missed among two dozen would count as a no and could become a
card in the game, so until a paid try has shown how careful such a reading is, the rest stay null and
are asked about again. No answer, or a number that was never shown: nothing is judged.

## Deletion, restoration and erasure

Once dispatched, deletion removes an inspiration from live memory transactionally. Browser Undo
can cancel a pending delete; after dispatch, browser users can restore an owned
profile's deleted copy for thirty days. A human browser session can manage its
agents' copies too. Agent sessions and API keys delete permanently and cannot
read or restore the deleted shelf. Every route still resolves ownership.

The source deletion transaction locks the inspiration, its affected signals,
attachments and final material revisions. It copies recoverable raw words,
reflections and attachment metadata, deletes the live source and its evidence,
cancels its source jobs, reconciles signals and Principles, and requests a
reading refresh. A supplied source revision must still match or deletion is
refused. Evidence loss does not license rewriting human-locked words; retained
human statements can lose their support. Historical chat text is not rewritten
by deleting a cited source; citation reopening and future context revalidate it.
Accepted save identities remain as content-free tombstones, so retrying an old
save cannot resurrect a deleted inspiration.

Restore reuses the inspiration and attachment IDs, original capture date,
words and corrected transcripts. It retains profile ownership, clears former
conversation links and restarts pending enrichment and signal derivation.
Signals, the reading and decision/experience links are not restored as a frozen
snapshot. Repeated restore requests return the already restored source without
inserting duplicates. Expired or foreign copies cannot be restored. Older copies
missing their attachments explicitly report that loss.

Migration 0081 stores both material revision floors in the deleted copy.
Restore advances beyond each saved floor, rather than relying only on the clock;
a pre-delete confirmed action or worker cannot match the restored incarnation.
For legacy copies the prior floors are unknown, so the existing clock fallback
remains. Export writes the stored bigint floors as decimal strings without
losing precision.

Removing an agent profile cascades its entire stack, deleted shelf, sessions,
API keys and queued work. It cannot remove the human profile or a foreign
account's agent. Account erasure removes every owned profile. It first deletes
inventoried external objects, retaining the SQL inventory if storage fails.
The final transaction locks the account and its current profiles, rechecks live
and deleted attachment keys, and returns newly discovered keys for deletion
outside the transaction before trying again. At most three external passes are
made; continued uploads leave the account available for an explicit retry.
Deadlocked SQL passes retry at most three times without repeating already
successful object deletions. Legacy objects still referenced outside the erased
account are preserved. The legacy settled group record survives with departed
marks, according to the data-model doctrine.

Ordinary permanent deletes and expiry/profile sweeps commit SQL first and then
clean storage on a best-effort basis. Transport and per-object S3 failures are
logged without private object keys or provider messages; they do not resurrect
the deleted rows. Account erasure instead treats object failures as fatal and
keeps inventory for retry. Neither policy yet supplies durable orphan cleanup
or owner alert delivery. Upload URLs issued before deletion can also outlive
SQL erasure until their expiry; unfinalized objects are outside that inventory.
These storage/notification guarantees remain open production gates.

Implementation: `packages/api/src/routes/inspirations-editing.ts`,
`packages/api/src/routes/inspirations-deleted.ts`,
`packages/api/src/lib/deleted-shelf.ts`,
`packages/api/src/lib/attachment-sweep.ts`,
`packages/api/src/lib/conversation-attachments.ts`,
`packages/api/src/lib/account-erasure.ts` and
`packages/api/src/routes/profiles.ts`.

## When the model fails

Recovery inspection is an explicit operator action. It uses the existing
claim/budget path, with five-minute grace and at most five claims in one pass.
There is no periodic recovery heartbeat. Normal work wakes on enqueue; known
pending deadlines and claimed leases receive self-deleting `at(...)` wakes
when Scheduler is configured. The existing daily safety sweep and daily
Principle cadence remain unchanged. No new regular DB pings are introduced.

`packages/api/src/lib/background-job-wake.ts` validates identifiers and exact
deadlines before normal queue draining. Completed, deleted, superseded, early
and duplicate deliveries cannot authorize another claim. An invalid delivery
does not query the database. A stale valid event can repair missing timers in
its own profile, without running models. A delivered pending group is retired;
unfinished members receive a fresh group token. Full metadata-recovery batches
continue only after an additional query proves unarmed supported work remains.
An empty batch creates no schedule. Timers carry identifiers/timestamps, never
memory content. API deletions cancel recorded schedules after commit.

The local API schedules only supported, unexhausted pending work and stops when
none remains. It never schedules an idle tick around an unsupported or exhausted
row. `pnpm dev:drain` and `pnpm --filter @waka/api nightly` are one-shot commands;
`--watch` is refused before database access. `dev:local` runs maintenance once on
boot and does not launch hourly database checks. File/build watching is separate.

Recovery never creates a second job or resets the same request's attempt budget; ambiguous
conversation dispatches retain their existing refusal-to-redispatch guard.
Exhausted stale leases raise operational counts instead of being revived.
The claim never reclaims a lease whose final attempt is spent. A worker that
died during that attempt would leave the row `running` forever. Its one-time
watchdog can settle that exact lease once it exceeds 15 minutes; the daily
scheduled run retains its 24-hour fallback for missed or unarmed watchdogs.
No Lambda worker can still hold either lease: it times out at 14 minutes. The row
becomes `failed` (`abandoned_lease`), visible and re-runnable, and its attempts
are not reset. If a newer request was flagged on it (`rerun_requested`), it
becomes that request instead: pending, with a normal attempt budget.

The claim rechecks the runnable predicate on its locked base row and update
target, not only the earlier fairness-ranking snapshot. A row that another
worker completed, claimed, deferred or exhausted in that interval is not taken.
Saved reflection/review questions are reused on missed settlement only when
their owned context, output format and citations still validate. These guards
prevent those duplicate purchases; they do not promise exactly-once billing
when a provider response is lost before any result was saved.

Model transport metrics record attempted requests and available token metadata,
plus returned OpenRouter charges. They contain no source words or response
content. Missing cost and Gemini dollar costs are explicitly unpriced; metrics
do not turn hourly job/call allowances into a hard monetary cap. Deployed
per-environment cap and notification verification remain separate acceptance.

Two absences, told apart at the transport and never conflated again
(2026-08-31; before this, both were recorded as the safe verdict — a failed
extraction became "this capture teaches nothing" forever, and a failed judge
minted a duplicate signal):

- **The model declined** — a safety block, a content filter. Extraction keeps
  its no-candidates posture. Signal relation judging requires an actual verdict:
  a refusal fails through the bounded queue instead of becoming `independent`
  and bypassing an owner dismissal. It never records a semantic decision the
  model did not make. Principle grounding/relation checks likewise require a
  complete verdict.
- **The road failed** — timeout, truncation, malformed envelope. The task
  throws, the job attempt fails, and the queue retries up to its
  `max_attempts`; an exhausted job parks as `failed`, visible and
  re-runnable. Derivation is safe to retry by construction: evidence is
  unique per (signal, inspiration), and a re-extracted statement lands in
  the dedupe band of anything the earlier attempt already minted.
- **The answer had the wrong shape.** An extraction reply that parses but
  fails its schema throws `MalformedModelOutputError`. It is never "no
  candidates", which would mark the capture derived-with-nothing for good.
  It gets **one retry per request version**, tracked in
  `background_jobs.malformed_retry_version`. A second malformed answer for
  that version fails the job with `malformed_model_output`. At temperature 0
  one backend mostly repeats the same reply, so this caps the cost at two
  calls, while a provider-routed retry can still reach a backend that answers.
  A new enqueue bumps the version, so edited input gets its own retry.

Whole-artifact synthesis and declaration routing throw on **both** absences
— an artifact must never record a decision the model did not make.

---

## How time is applied

**Evidence is dated by the capture that witnesses it** — `inspirations
.created_at`, never the evidence row's own insert time. The two diverge
exactly when it matters: an old save cited retroactively arrives carrying
its own date, so it widens the spread term instead of collapsing it and
cannot masquerade as fresh recency. Confidence, selection, the principle
span bar, and the read routes all apply this one rule.

Four terms read the clock; nothing else does. What matters is *when* each is
evaluated — a decay term only exists if something actually runs it.

| Term | Shape | Evaluated |
|---|---|---|
| Confidence recency (weight 15) | half-life `CONFIDENCE_RECENCY_HALF_LIFE_DAYS` (45) since the newest evidence | Live, at every personal read and every selection **[checked]** |
| Confidence spread (weight 30) | span of evidence, saturating at `CONFIDENCE_SATURATION_SPREAD_DAYS` (30) | Same — but monotonic: spread never shrinks as time passes |
| Selection recency (weight 0.2) | the signal's heat: every piece of evidence counts and halves on the person's own clock (`SELECTION_CLOCK_SAVES`, `signal-trajectory.ts`); `SELECTION_RECENCY_HALF_LIFE_DAYS` (30) since last evidence only where no heat is given | Live, at every refresh |
| Comeback bonus (weight 0.15) | needs a gap ≥ `COMEBACK_MIN_DORMANT_DAYS` (21); the return must be ≤ `COMEBACK_MAX_RETURN_AGE_DAYS` (14) old | Live, at every refresh |

Two distinct direct saves since the last substantive reading can bring one of
the twelve recent eligible signals into the lead. Each save must introduce
material that did not previously support that signal. The same rule applies
regardless of the size of its history. A disputed signal or a review reply
cannot earn this boost. The regular refresh schedule still governs publication.

So a signal decays twice, on different clocks: its **confidence** fades with
a 45-day half-life, and its **selection score** fades again with a 30-day
half-life. Both are computed from the evidence timestamps at the moment of
the read — no cron rewrites scores, and a profile nobody touches costs
nothing. The stored snapshot does *not* decay, which is exactly why no
personal surface serves it.

Deliberate consequences:

- **Silence is information.** A quiet signal sinks in both confidence and
  selection, making room without anyone dismissing anything.
- **Scores floor rather than vanish.** Support and spread do not decay, so a
  well-evidenced dormant signal settles low-but-nonzero — reachable the
  moment fresh evidence or a comeback lands, never deleted by arithmetic.
- **Returns beat persistence.** The comeback bonus pays for a gap plus a
  recent return; a comeback not acted on within two weeks is just history.

---

## Layer 4: principles — how the person chooses

Implemented per `docs/goals/principles.md` (2026-08-18 → 2026-08-21). The
constants live in `packages/api/src/lib/principle-generation.ts` and are
drift-locked like every other table here.

A **principle** is how a person chooses, stripped of context — the generator
from which context-bound **rules** compile ("frugal mindset" → "≤$100 for
LLM testing" under the context *LLM testing*). WAKA stores the generator;
captured rules are evidence, never artifacts. Unlike top of mind (ONE
bounded artifact, rewritten whole, decaying by design), principles are a
**growing, uncapped set** selected by *longevity* — what survives is what
qualifies.

**Five qualification tests, all required for a minted principle:**

1. **Context** — still instructs after every proper noun, number, and
   project name is deleted; otherwise it is a rule → evidence.
2. **Directive** — prescribes the next choice; a fact about the person is a
   signal, not a principle.
3. **Evidence** — cites at least `PRINCIPLE_MIN_SIGNALS` (3) distinct
   signals with distinct statements from this profile's own history; duplicate
   wording under multiple IDs does not clear the count. Case, whitespace and
   Unicode compatibility variants count once, including on eligibility checks,
   reads, promotion and support-loss maintenance. Uncited virtue is a horoscope.
4. **Support** — evidence spanning at least `PRINCIPLE_MIN_SPAN_DAYS` (0)
   days and selected into at least `PRINCIPLE_MIN_TOM_APPEARANCES` (1)
   top-of-mind versions. Both computed over the UNION of the citing signals — the
   theme's lifetime, not any one wording's. **[checked]**
5. **Completion** — can never be finished; anything checkable-off is a
   goal, not a principle.

Tests 3 and 4 are hard numbers checked in SQL; tests 1, 2, and 5 are
semantic properties no formula can check, applied by the model under
instruction.

**The time axis, in shadow (2026-12-06).** Endurance, not volume, is what a
principle should rest on (`signal-trajectory.ts`: separate stretches a signal
was fed in, and returns after going quiet while the person kept saving other
things). The distillation input is ordered by returns, then stretches, then
top-of-mind appearances, span and evidence, and each signal's endurance is
told to the writer. Each standing candidate's cited theme is read as one
trajectory and logged with the assessment (`endurance: {episodes, returns,
spanDays, enduring}`). It does not refuse a principle yet: `ENDURING` is
calibrated against the owner's verdicts first, because as a hard gate today it
would leave every new person without a principle for a month or more. Matching the current reading's theme is allowed: a Principle
guides the next choice rather than describing current attention. Capture dates
alone do not impose a calendar wait; explicit cross-context choices still need
current, distinct supporting statements. Temporary intentions and saved external
opinions do not become timeless directives.
Same-day captures can describe choices made across different contexts; their
save dates alone do not prove the experiences happened on one day. Conversely,
multiple statements from one originating event do not establish independent
choices. Distillation distinguishes those cases before semantic grounding.

Before matching/publication, structurally eligible generated candidates receive
one semantic grounding batch against their cited statements and up to 12 original
excerpts from current owned citations. The shortlist starts with the earliest and
latest direct citations of each cited signal. It can surface a contrary choice
already present in that evidence. A repeated excerpt or a reflection on the
same capture supplies no additional choice. The existing limits are three
candidates, 48 statements, 18,000 characters and 512 output tokens.
Any malformed or unoffered citation rejects its whole candidate; removing a
bad reference does not validate the instruction originally proposed with it.
Every candidate must receive exactly one boolean verdict; a missing, duplicated,
foreign, malformed or declined answer retries rather than accepting the claim.
An unsupported verdict drops the candidate without touching standing human
words. The extra step is cached, revision/lease fenced and charged to the same
four-calls-per-pass/40-per-account-hour ledger. Both providers preserve their
request builders' output-token limits. A model check reduces risk, not a proof
against all possible semantic errors; the fixed live calibration is separately
reviewed. Owner **declarations** skip evidence and time (aspirational
until demonstrated); context, directive, and completion still apply
internally, and a declaration failing them is quietly kept as an
inspiration — evidence, where it belongs — with no refusal surfaced.

**States:** `held` (demonstrated), `aspirational` (declared, visibly
undemonstrated; redeemed to held when evidence arrives), `contested` (the
owner's `not_true` verdict, or a judged conflict between two principles,
marked as a pair for owner adjudication). An explicit, owner-reorderable
**rank** keeps the set decidable even while a conflict stands — the higher
rank wins operationally.

**A minted principle arrives as a question (founder decision, 2026-12-26).**
What generation writes for a person is not yet a principle. It is *proposed*:
"Is this you?", with three answers. No column of its own carries this; a row
is proposed while `origin = 'minted'`, `locked_at`, `held_since` and
`unsupported_at` are all null, and it was created on or after the day asking
began (the predicate and that date live in
`packages/api/src/lib/principle-proposal.ts`). So nothing a person already
had is asked about, and a declaration never asks. A retained agent profile has
nobody to ask: what is minted there is held at once, as before.

| answer | door | effect |
|---|---|---|
| Yes | `POST /api/feedback`, `value: true` | `held_since` is set; it is a principle from that moment |
| Not quite | `PATCH /api/principles/:id` | the person's wording locks, and saving it is the yes |
| No | `POST /api/feedback`, `value: not_true` | the existing dispute; the row is kept, shown nowhere, so the sentence is not proposed again |

A proposed principle is read by nothing that reads a held one: the readable
predicate (`personalPrincipleReadable`) refuses it, so the document for other
AIs, chat context, the graph and a review's related principles never contain
it. The person's own app reads it with `GET /api/principles?proposed=1`,
honoured only for a human session that is not a key; the whole-account export
carries the row marked `proposed`. It still counts where the system counts its
own writes: the deed limit, and the standing set a new candidate is compared
against, so the same sentence is neither written twice while it waits nor
asked again after a no. Since 2026-12-26 the proposer is shown a refused
sentence as refused (it used to be listed among the principles the person
holds), a near-paraphrase of one is matched to it in code before any judge
call, and a sentence the person rewrote is shown to the proposer beside the
sentence it replaced (section 6 of the top of mind, "The person's answers").
A refused row survives losing its support, as the
memory of the no; an unanswered one is removed like any unsupported machine
claim. A proposal judged to conflict with a held principle only remembers it
(`conflicts_with_id`); the pair is marked contested when the person answers,
never before.

Loss of evidence never deletes a human-edited principle, including one that
was originally minted. `unsupported_at` records the loss independently of
disagreement: an unopposed preserved row becomes aspirational, while contested
rows retain their dispute. The JSON, UI, and canonical machine rendering
disclose withdrawn support. Qualifying evidence can clear that mark and
restore demonstrated standing without changing the person's words or deciding
an open dispute. Only unedited machine-owned principles are removed by this
reconciliation.

Reads, promotion and support-loss maintenance check the full citation set.
Each cited signal must remain owned and readable, and both the signal wording
and the Principle wording must match the cited revisions. Ordinary Principles
require active signals. A withdrawn citation invalidates the set until a
fresh grounded match renews it.

A first review starts once a human profile with no Principle history has two
distinct current signals, including emerging signals, backed by two assignable
owned inspirations with different normalized original text. The strongest two
signals can support one practical, repeatable default in a specific situation.
The grounding review can accept
an explicitly endorsed preference or an intention to repeat a choice, even
when both saves are from the same domain and neither describes a completed
action. A one-off task or a shared theme is insufficient. Before proposing
candidates, first-Principle distillation can see up to eight short excerpts
of the current text the person saved in the app, within the existing prompt
limit. Each excerpt names its selected signals. Shared saves count once,
partial excerpts are marked, and saving a quote does not imply endorsement.
Excerpts can supply a decision that a signal summary leaves out. This path
needs no Top of Mind reading. A first candidate may cite one signal when one
linked save itself states the owner's actionable recurring choice. The worker
checks the exact quote against that save before grounding checks its authorship
and scope. Its published support stays tied to that save and revision. Inferred
defaults still need two independent saves. One distillation and grounding pass
prefers supported ordinary candidates whenever that bar is met.

A completed save derivation requests this check in its transaction. The
profile retains a content-free history marker after a Principle is deleted.
The first minted Principle keeps its own evidence rule on reads and
reconciliation. Ordinary generation still uses three active supported
signals and one citing Top of Mind version.

**What they keep doing is a Principle too (founder decision, 2026-12-09).**
A first Principle may also name a choice the person keeps making, shown by
two or more saves of what they *did* (stance `did`), from different moments,
making the same kind of choice, named in nouns from those saves. A shared
subject is not a shared choice. Saves they *mean* to do may add to two did
saves but never replace one; a Principle standing only on meant saves mints
as `aspirational`, never `held`. Saves they only *admire* never establish a
Principle: the worker refuses a first candidate whose two origins are both
admires, whatever the writer proposed. The grounding review reads the same rule: two cited
saves showing the same kind of choice are support, as a stated default is. The writer sees did saves first.
Why: on persona saves, signals rarely reach three evidence, and a stated
default is rarer than a repeated act; the repeated act is what a friend
would name.

**More than the first (2026-12-09, after Phase 2).** One principle could not
help a decision across a life: against the same length of raw saves it lost
every time. The deed rule may now mint up to five principles per person
(`DEED_PRINCIPLE_LIMIT`), each from signals no principle cites yet, each
marked `deed_bar` so reconciliation keeps its two-save bar. The count lives
on `profile_principle_history.deed_mints` and includes deleted ones: a
deleted deed principle closes the path for that person rather than freeing a
place. A profile whose history began with a declared or ordinary principle
does not take this path. Each claim compares the count it read, so two
concurrent refreshes cannot both mint into one place.

**Writer, grounding and wording (2026-12-09).** Principle writing and its
grounding run on the strong model (`infra/model-profile.json`): on the same
inputs the everyday model proposed in one try of nine and the strong model
in nine. Grounding is shown each cited save in the person's own words,
typed or spoken in a voice note (`reading-originals.ts`); typed text alone
hid every voice note and dropped the principle before it was judged. A
deed principle names the choice itself, what they do rather than what else,
anchored in one or two of their nouns, never a list of the saves' objects.

**Generation is mint-or-match, when material changes.** A completed personal
or agent top-of-mind pass requests an eligibility check. Opening principles
can request missing work through a POST; GETs only read. The nightly cron
(08:00 UTC) and explicit local/boot passes recover missed work. All paths share a
material fingerprint, so completed inputs are not regenerated on page opens.
An unchanged reading (`no_change`) retains its audit row but counts as the
preceding meaningful version for Principle appearances and work identity.
Support is still checked on the actual cited row, so refreshed citations do
not disappear merely because the reading's words stayed the same. Meaningful
reading changes, signal wording/evidence timestamps and locale changes still
participate in the fingerprint; no historical rows are rewritten. Personal
fingerprints also include current inspiration revisions and validated review
material identities. These cover reflection/media edits and corrected review
answers even when capture dates remain unchanged. Repeated support-check
timestamps are excluded. This strengthens personal work identity to
`principles-v4` for personal and agent work (group Principle generation is
retired). The policy bump includes the new distinct
wording and semantic-grounding checks so an old completed empty result cannot
permanently suppress them. An eligible profile can get one fresh pass under the new key
when the normal scheduling path next runs, not from a GET or a data repair.
Failed jobs retry only within the worker budget or by an explicit retry.
The work fingerprint also binds the actual rendered distillation context,
including its framing, so a prompt-header change cannot reuse an obsolete
completed step. No cadence, hourly allowance or dispatch limit changes.
Each request evaluates the active profile: one cheap SQL check for clusters
newly past the bar, and only then model calls (distill at most
`PRINCIPLE_MAX_CANDIDATES_PER_RUN` (3) candidates; judge each against the
standing set in batches of at most 20 as `same | independent | conflicting`, conservative toward
independent — the same recoverable-mistake stance as match-or-mint, one
level up). Statements are capped at `PRINCIPLE_MAX_STATEMENT_LENGTH` (200)
characters: a principle is a directive, not an essay. State maintenance
(contested flips, reconciliation after evidence loss) is immediate SQL and
does not wait for midnight. Rooms use their own signals and top-of-mind
versions. Every room signal must still pass the wall's current-member and
visibility checks; principle reads expose only those signal statements.

**In the person's own nouns (insight goal, phase 5, 2026-11-28).**
Distillation used to read only signal statements, so a Principle could only
be the self-help that fits anyone. Each offered signal now brings its earliest
and latest direct saves, rendered by the shared `renderSaveMaterial` exactly
as the reader's are (dates, the question answered, their words, reflections,
image words and scene, link and page, recording), fenced, interleaved across
signals so one cannot fill the space, at most 12 saves of at most 300
characters each, in their own 4,200-character budget beside the signal
budget (a save never pushes out a signal; one that does not fit is left out
whole). A save a first review already reads as an excerpt is not shown twice.
The instruction asks for at least one ordinary concrete thing from the cited
saves, while the context test still bars proper nouns, amounts and dates.
Then a deterministic gate in the reader's style (`principle-quality.ts`): a
candidate that clears the structural checks must reuse at least one ordinary
concrete word from the person's own words in the saves behind its cited
signals: what they typed, their reflection answers, a transcript, the words
in an image, a link's title. Never WAKA's onboarding or reflection question,
a machine's description of a picture or page, a hostname or a file name.
Proper nouns do not count, since principles stay free of them: in "Jeju Olle
trail" only the trail does, and saves that offer only names leave nothing to
ask for. A word is a proper noun only when it is capitalised mid-sentence in
mixed case running prose and never written in lower case in those saves. A
sentence's first word (or the word after an ellipsis) is never a name, nor is
any word of a title, a markdown heading, a bullet line, or a line whose words
are all capitalised ("Rainy Morning Walk", "With Minji"). The gate may let a
name through this way; the prompt already forbids names, and a good principle
is never dropped for one. Korean
words meet across particles (책은 and 책을, 집으로 and 집에서); a conjugated act
may stay apart. The gate is silent across scripts. A candidate must also
carry no dash, none of the reading's stock phrases nor the self-help tells in
English ("stay true to yourself", "trust the process") or Korean (나 자신에게,
진정한 나, 과정을 믿), and for Korean no formal 니다 ending or retired word.
When the gates refuse every otherwise sound candidate, ONE repair call
(`distill:repair`, cached and fenced like every step) carries the reasons:
each refused candidate by its number, a controlled instruction and only its
own offending words, never its statement or any save. The repair's receipt
is keyed by its notes and the gate's version (`PRINCIPLE_GATE_VERSION`, also
in the work fingerprint), so a cached repair answers only the same refusal,
and the log line reports `refusedFirstPass`, `repairNotes` and
`refusedAfterRepair` separately. `dropped` counts what failed the structural
checks in either pass, the first pass's refusals not sent to the repair, the
repair's outputs the gates refused, and the refusals sent to the repair that
it returned no candidate for: a refusal the repair rewrote was not dropped
twice. The whole repair
context stays within the provider ceiling (the saves' budget leaves room for
it); when not even one note fits, no repair is asked. What still fails is
dropped. The repair sits outside the four-calls-per-pass cap, so a repairing
pass can ground and compare as much as any other, and inside the hourly
account budget. No other model call is added. A pre-grounding
log line (`[principles] distillation assessment`) records why a Principle
surfaced: the mode, signals, saves and excerpts shown, candidates proposed,
refusals by gate, whether the repair ran, and for each candidate still
standing its cited signal ids and the save ids behind them. Counts and ids
only, never wording.

**A grounded trade-off (algorithm audit 2026-12-06, P0-5).** Every gate above
tests agreement with the evidence; none tested whether a rule picks a side,
and the old instruction "Do not invent a trade-off" guaranteed one-sided
rules that fit anyone. Distillation now states what a rule beats when the
person's own material shows it: the option it is chosen over must be visible
in the cited saves or signal statements (something passed over, turned down
or chosen against), the rule is written "X over Y" or "X rather than Y", and
Y goes alone in the reply's required `over` field (at most 80 characters).
When nothing cited shows a passed-over option, `over` is null and the rule
stays one-sided, as before: a default other people take is never used as
the alternative, and no cost, exception or motive is invented. An optional
`unless` carries an exception only a cited save shows. The deterministic gate
adds two refusals, applied only when an option is named: `no_alternative`
(the statement does not set Y against the rule with a contrast marker, in
English over, rather than, instead of, before, in Korean 보다, 대신, 말고, 먼저;
Y is not named in it, is the preferred option negated, or is too long) and
`ungrounded_alternative` (Y or the exception shares no ordinary concrete word
with the saves or signal statements behind the rule; across scripts the gate
is silent and the grounding judge decides). Both repair notes offer the
one-sided rule as the way out. Grounding receives `over` and `unless` and
rejects a guide whose passed-over option or exception is invented.
`PRINCIPLE_GATE_VERSION` is `principle-voice-v4`.

The trade-off that survived is kept (`storedTradeoff` in
`packages/api/src/lib/principle-generation.ts`). A candidate reaches the
mint only after the deterministic gate and the grounding judge, so at that
write its `over` is stored as `principles.chosen_over` and its `unless` as
`principles.unless_when`, trimmed, the exception only beside an option. A
one-sided rule stores neither, and an option the gates refused is never
written. A candidate judged the same as a standing principle attaches its
citations and leaves that principle's stored trade-off as it was. The
owner's rewrite of the sentence clears both. They are read by the person's
own app and export only; the context pack does not carry them.

No generation writes or reads an option the person typed themselves
(`chosen_over_by_owner`, goal `principles-find-people` phase 4): it is
stored by the rewrite route as typed, with no gate and no model call.

Which waiting sentence the person is asked first is decided where it is
asked, not at the mint (`principleQuestion` in
`packages/web/src/lib/principle-question.ts`): a proposed principle that
kept a trade-off comes before a one-sided one, then rank. No candidate is
reordered or refused for it. The distillation assessment log line carries
`sharp`, the count of standing candidates that kept a trade-off.

How sharp the result is can be measured without a model, and only measured:
`packages/api/src/lib/principle-sharpness.ts` asks the gate above whether a
candidate carries a grounded passed-over option, and a cheap word-level proxy
whether the line would fit anyone (a stock phrase, nothing of the person's
named, or held to them by a single word). It refuses nothing and no
generation path calls it; `pnpm eval:principle-sharpness` prints its counts
on a hand-written fixture. A reader's judgment is not replaced by it.

Distillation input is separately bounded: at most 48 signals, 24 standing
Principles as advisory context, seven current entries and 16,000 serialized
context characters, plus the saves' and repair notes' own budgets above. Current reading signals get up to half the signal space;
established evidence fills the remainder. Whole items are omitted to fit, never
rewritten or truncated. The provider boundary rejects oversized inputs. The
24-item standing-context limit does not remove any Principle from the subsequent
comparison set.
Each comparison request is capped at 12,000 context characters and 1,600 output
tokens. It must return exactly one verdict for every supplied ID; missing,
duplicate, foreign or malformed results fail the batch rather than silently
becoming `independent`. Genuine semantic uncertainty may still be judged
independent. The complete candidate plan is validated before any Principle is
written, including comparisons against earlier provisional candidates.
Generation yields after at most four model calls per worker pass and resumes
from private `principle_generation_steps` receipts. The account allowance is
40 actual Principle model dispatches per hour across its profiles; failed calls
remain counted when the queue returns an attempt. A current pending dispatch
blocks duplicate work for ten minutes. Completed responses are reused, and
provisional IDs are deterministic for the input snapshot. Changed evidence,
standing wording, locale, prompts or model configuration invalidate that
snapshot. Unchanged reading audits do not. Publication and its completion
receipt commit together, so a reclaimed job returns the prior result without
restoring words edited later. Obsolete response bodies are cleared; recent
billing receipts remain. These processing rows are separate from memory and
are removed on profile erasure. Migration 0066 is required before rollout.

**The canonical rendering is machine-facing:** one deterministic markdown
document (rank-ordered, stable ids, a preamble carrying the consumption
contract, contested pairs cross-referenced), served byte-identically via
`GET /api/principles.md` and the MCP tool — the web view is the human's
decorated reading of the same document. Golden-tested byte-for-byte.

The audit chain stays unbroken: answer → principle → signals → the person's
own captures — and decisions made by agents cite principle ids, extending it
to the last mile.

---

## Tuning constants

The authoritative values. Machine-checked against code — see
`packages/api/src/lib/generation-doc.test.ts`.

### Layer 2 — derivation (`packages/api/src/lib/signal-derivation-thresholds.ts`)

| Constant | Value | One line |
|---|---|---|
| `SIGNAL_MATCH_MIN_COSINE` | 0.86 | At or above: identical wording may attach; changed wording still needs semantic judgment |
| `SIGNAL_MERGE_JUDGE_MIN_COSINE` | 0.7 | Band floor: ask the judge instead of minting blind |
| `SIGNAL_SUPPRESSION_MIN_COSINE` | 0.86 | At or above a dismissed signal's vector: refuse the candidate, on the record |
| `SIGNAL_PROMOTION_MIN_EVIDENCE` | 3 | Evidence count where emerging becomes active |
| `GARDENER_SUSPECT_MIN_COSINE` | 0.86 | Two STANDING signals this close are worth a judge's minute |
| `GARDENER_SCAN_LIMIT` | 300 | Most-recently-evidenced signals one garden pass reads |
| `GARDENER_MAX_JUDGED_PAIRS` | 8 | Judge calls one pass may spend; the rest wait a week |
| `CONFIDENCE_SUPPORT_WEIGHT` | 55 | Confidence: weight of evidence count |
| `CONFIDENCE_SPREAD_WEIGHT` | 30 | Confidence: weight of time spread |
| `CONFIDENCE_RECENCY_WEIGHT` | 15 | Confidence: weight of recency |
| `CONFIDENCE_SATURATION_EVIDENCE` | 6 | Evidence count where support saturates |
| `CONFIDENCE_SATURATION_SPREAD_DAYS` | 30 | Spread saturates at this many days |
| `CONFIDENCE_RECENCY_HALF_LIFE_DAYS` | 45 | Recency half-life |
| `CONFIDENCE_SOURCE_DIVERSITY_BONUS` | 8 | Added when app and agent evidence corroborate |
| `CONFIDENCE_AFFIRMED_BONUS` | 30 | Added when the owner's latest verdict on the signal is "true". Borrowed from `CONFIDENCE_SPREAD_WEIGHT`: saying "this is me" is worth what a month of recurrence is worth. Was 8 — the same as the source-diversity bonus — which reached selection as +3.6 of 100 against the -36 that rejecting the same claim produced |
| `MATCH_CANDIDATE_SCAN_LIMIT` | 500 | Most-recently-evidenced signals scanned per match |
| `RELATED_INSPIRATION_SCAN_LIMIT` | 500 | Most recent capture vectors scanned for relatedness |
| `RELATED_INSPIRATION_MIN_COSINE` | 0.6 | Floor below which an earlier capture is not offered as context |
| `RELATED_INSPIRATION_CONTEXT_LIMIT` | 5 | Related captures the extractor is shown, strongest first |
| `RECALL_MIN_COSINE` | 0.6 | Recall's floor — the relatedness floor derivation already trusts |
| `RECALL_LIMIT` | 8 | Most matches one recall serves; an answer, not a dump |

### Layer 3 — synthesis (`packages/api/src/lib/top-of-mind-synthesis.ts`)

| Constant | Value | One line |
|---|---|---|
| `TOP_OF_MIND_SIGNAL_LIMIT` | 12 | Signals synthesis may consider |
| `TOP_OF_MIND_MIN_SIGNALS` | 3 | Cold-start floor; below it, emerging signals backfill |
| `TOP_OF_MIND_FOCUS_LIMIT` | 3 | Bounded recent-focus allowance before stable background |
| `TOP_OF_MIND_FOCUS_DAYS` | 14 | Current-evidence window for that allowance |
| `TOP_OF_MIND_EMERGING_MIN_EVIDENCE` | 2 | Independent units required for emerging focus on established profiles |
| `STANDS_DAYS` (web) | 3 | Days of opening WAKA the first line stands before another takes its turn |
| `DAY_BEGINS_HOUR` (web) | 4 | When a day begins for what home says first; an evening past midnight is one evening |
| `TOP_OF_MIND_MIN_SHIFT_HOURS` | 24 | The board shifts at most once a day; an early automatic refresh sleeps until the floor opens |
| `SELECTION_CONFIDENCE_WEIGHT` | 0.45 | Selection: confidence term |
| `SELECTION_EVIDENCE_WEIGHT` | 0.2 | Selection: support term |
| `SELECTION_RECENCY_WEIGHT` | 0.2 | Selection: recency term |
| `SELECTION_COMEBACK_WEIGHT` | 0.15 | Selection: comeback term |
| `SELECTION_DISPUTED_MULTIPLIER` | 0.4 | Damping when the latest verdict is not_true |
| `SELECTION_MMR_LAMBDA` | 0.7 | Selection MMR: relevance weight against redundancy |
| `SELECTION_REDUNDANT_CENTERED_COSINE` | 0.6 | Centered cosine at which a candidate is held back as a restatement; to be calibrated |
| `SELECTION_CENTERING_MIN_POOL` | 8 | Fewest standing vectors for which the profile mean is subtracted; below it, score order |
| `SELECTION_EVIDENCE_SATURATION` | 6 | Support saturates at this evidence count |
| `SELECTION_RECENCY_HALF_LIFE_DAYS` | 30 | Selection recency half-life |
| `SELECTION_CLOCK_SAVES` | 400 | How many of the person's newest saves set their own heat clock, what was brought in from another app left out (`personalHalfLifeDays`: six of their usual gaps between saves, between 7 and 30 days); with it, the selection's recency term is the signal's heat on that clock (`signal-trajectory.ts`) |
| `COMEBACK_MIN_DORMANT_DAYS` | 21 | Minimum gap for a return to count |
| `COMEBACK_SATURATION_DAYS` | 90 | Gap length where the bonus saturates |
| `COMEBACK_MAX_RETURN_AGE_DAYS` | 14 | A return older than this is just history |
| `TOP_OF_MIND_SAVE_LIMIT` | 24 | Supporting saves the reading writer reads per refresh |
| `TOP_OF_MIND_SAVE_CHARS` | 400 | Characters of each save the writer reads, rendered by `renderSaveMaterial` |
| `DISTANT_CANDIDATE_LIMIT` | 12 | Groups the selector may propose before citing; at most `DISTANT_GROUP_LIMIT` are offered |
| `DISTANT_SAVE_LIMIT` | 10 | Of the writer's 24 saves, at most this many are reserved for distant groups |
| `TIME_SPAN_MIN_DAYS` | 60 | A signal whose saves span this long shows the writer its earliest and latest save |
| `TIME_SPAN_SAVE_LIMIT` | 4 | Of the writer's saves, at most this many are the earliest and latest saves of signals spanning months |

### Layer 3 — distant saves that meet (`packages/api/src/lib/distant-pairs.ts`)

| Constant | Value | One line |
|---|---|---|
| `DISTANT_POOL_LIMIT` | 200 | Newest saves the selector reads |
| `DISTANT_GROUP_LIMIT` | 6 | Groups handed to the writer at most |
| `DISTANT_MIN_DAYS` | 21 | Saves this many days apart are far apart in time |
| `DISTANT_MIN_CONTEXT` | 0.5 | Context distance (0..1) from which saves are far apart in context |
| `HOOK_TEXT_CHARS` | 2000 | Characters of each text hooks are mined from |
| `SEEN_WORDS_WEIGHT` | 0.6 | Hook weight of a screenshot's transcribed words, against the person's own |

### Layer 3 — the pair the lead is written from (`packages/api/src/lib/lead-collision.ts`)

| Constant | Value | One line |
|---|---|---|
| `COLLISION_MIN_COSINE` | 0.6 | Below this two saves are not close in meaning (the related-save floor) |
| `COLLISION_MAX_COSINE` | 0.86 | At or above this two saves say the same thing (the signal-match bar) |
| `COLLISION_HOLD_MAX_DAYS` | 7 | Longest the gate may hold a standing reading; past it a run with no pair writes as before |
| `GROUND_SAVES_SITTING_MS` | 1800000 | Two saves closer in time than this (30 minutes) are one sitting: never both under one line, never a lead pair |
| `COLLISION_RECENT_LEADS` | 3 | The person's last leads that count as already said |
| `COLLISION_RECENT_LEADS_NOTHING_NEW` | 30 | The same, for a reading written with nothing new (`WAKA_NEW_FROM_OLD`): with three, the first pair came back at the fifth |
| `COLLISION_SAVE_CHARS` | 800 | Characters of each chosen save the lead writer reads |
| `COLLISION_SAME_SIGNAL_WEIGHT` | 0.6 | Score share of a pair behind one signal, against a pair behind two |
| `COLLISION_USED_SAVE_WEIGHT` | 0.5 | Score factor for each save of the pair that stood under a recent lead |

### Layer 3 — the person's answers (`packages/api/src/lib/person-answers.ts`)

| Constant | Value | One line |
|---|---|---|
| `ANSWER_WINDOW_DAYS` | 30 | How long an answer about a line steers what is chosen and written; after it the answer is still stored |
| `ACCEPTED_LEAD_HOLD_MAX_DAYS` | 14 | Longest a yes holds the lead it was said to, counted from the yes; twice the unanswered hold (`COLLISION_HOLD_MAX_DAYS`) |
| `ANSWER_PROMPT_LINES` | 3 | Corrections, and refused lines, the writer is shown; also refused proposals and rewrites the principle proposer is shown |
| `ANSWER_GATE_LINES` | 12 | Refused lines the paraphrase gate compares a new entry against |
| `ANSWER_LINE_CHARS` | 240 | Characters of one line, or one answer, shown to the writer |
| `SELECTION_REFUSED_LINE_MULTIPLIER` | 0.7 | Selection score factor for a signal that stood under a refused line and under no accepted or corrected one |
| `COLLISION_REFUSED_SAVE_WEIGHT` | 0.5 | Lead-pair score factor for each save a refused line was written from |
| `REFUSED_PARAPHRASE_MIN_OVERLAP` | 0.7 | Share of the shorter line's concrete words that must be in the other for a paraphrase |
| `REFUSED_PARAPHRASE_MIN_SHARED` | 3 | Fewest shared concrete words for a paraphrase |

### Layer 3 — what lands with this person, in shadow (`packages/api/src/lib/line-landing.ts`, `packages/api/src/lib/line-landing-report.ts`)

Nothing shown reads these (`docs/what-lands.md`).

| Constant | Value | One line |
|---|---|---|
| `LANDING_RULE` | landing-1 | Name stored with each shadow choice; changed whenever a number below is |
| `LANDING_WINDOW_DAYS` | 120 | How far back a person's own lines are read, and the span of the report |
| `LANDING_HISTORY_READINGS` | 150 | Newest readings looked at inside that window |
| `LANDING_HALF_LIFE_DAYS` | 30 | A reaction this old counts half |
| `LANDING_PRIOR_WEIGHT` | 5 | Weight of "no opinion", in reactions, that every kind of line starts with |
| `LANDING_MAX_SHIFT` | 0.15 | Most a past may move a line's score, either way |
| `LANDING_OPENED_VALUE` | 0.5 | What opening a line is worth, against a yes at 1 and a no at -1 |
| `LANDING_CORRECTED_VALUE` | -0.5 | What a correction is worth |
| `LANDING_PASSED_WEIGHT` | 0.1 | Weight of a line seen and left alone, against an answer's 1 |
| `LANDING_SETTLE_DAYS` | 3 | Days after it was seen before a line left alone counts as passed over |
| `LANDING_MIN_PEOPLE` | 20 | People with both agreed and differed lines before the comparison is read |
| `LANDING_MIN_DIFFERED` | 60 | Seen lines the shadow would have replaced before it is read |
| `LANDING_MIN_MARGIN` | 0.1 | How much more often the agreed lines must land |

### Layer 3 — the reading harness and its gates (`packages/api/src/lib/top-of-mind-harness.ts`, `packages/api/src/lib/top-of-mind-quality.ts`)

| Constant | Value | One line |
|---|---|---|
| `TOP_OF_MIND_CANDIDATES` | 2 | Angled candidate readings written before the judge chooses |
| `TOP_OF_MIND_MAX_MODEL_CALLS` | 8 | Every model call one refresh may make, counted and logged |
| `LINE_FLOOR` | 3 | Lowest score a lead may have on every criterion and still be shown; below it nothing is written and what stands is kept |
| `SCORED_LINES` | 4 | Lines the one scoring call reads: each draft's lead and its second line (2026-12-28); a line it did not read is not published |
| `READING_OTHER_LINES` | 2 | Most lines published after the lead, the questions and claims, cleared by `LINE_FLOOR`, the losing draft's lead among them |
| `SAME_THOUGHT_SHARE` | 0.45 | Share of the shorter line's own words found in the other at which two lines are one thought, and only the better is published |
| `READING_LEAD_MAX_WORDS` | 28 | The lead is one sentence, or two short ones, of about this many words in English (asked of the writer, flagged by the judge, not a hard gate) |
| `READING_LEAD_MAX_KOREAN_CHARS` | 65 | The same lead in Korean, in characters |
| `READING_QUOTE_MAX_WORDS` | 8 | One quoted span of the person's words per entry, at most this long |
| `READING_QUOTE_MIN_WORDS` | 3 | Quotes shorter than this do not count toward the one-quote limit |
| `READING_COPY_MIN_OWN_CHARS` | 12 | With the quote removed, less own text than this is not measured |
| `READING_SITTING_GAP_MS` | 43200000 | Saves closer than this (12 hours) are one sitting; a reading needs two |
| `READING_COPY_MAX_SHARE` | 0.6 | An entry is a copy when one source sentence is more than this share of it |
| `REVIEW_SOURCE_CHARS` | 1600 | Characters of one original the publication reviewer reads |
| `TOP_OF_MIND_VENDI_ALERT_RATIO` | 0.8 | Shadow only: below this Vendi share of the entry count, the assessment flags the board as low; nothing is dropped |

### Layer 4 — principles (`packages/api/src/lib/principle-generation.ts`)

| Constant | Value | One line |
|---|---|---|
| `PRINCIPLE_MIN_SIGNALS` | 3 | Distinct citing signals for ordinary generation |
| `PRINCIPLE_MIN_SPAN_DAYS` | 0 | Initial principles require evidence, without a calendar wait |
| `PRINCIPLE_MIN_TOM_APPEARANCES` | 1 | Distinct top-of-mind versions citing the signals |
| `PRINCIPLE_MAX_STATEMENT_LENGTH` | 200 | A principle is a directive, not an essay |
| `PRINCIPLE_MAX_CANDIDATES_PER_RUN` | 3 | Candidates one nightly distillation may propose |

### Model calls (`packages/api/src/queue/gemini.ts`, `packages/api/src/lib/openrouter-http.ts`, `packages/api/src/lib/inspiration-embeddings.ts`)

Human signal edits and reverts persist vector replacement, reading work and
`review_signal_support` jobs with the statement transaction. Each review job
checks existing and previously withdrawn owned witnesses with the same bounded
support assessment used by derivation. It does not extract candidates or create
source-processing completion receipts. Its key is separate from `derive_signals`,
so an ordinary capture request cannot be replaced by support-only work.

Support decisions and citations bind monotonic statement/material/body
revisions. A source or wording change makes earlier proof non-current until
it is checked against the new inputs. Change-and-return cannot reuse a cached
old verdict. A positive evidence check does not certify an old artifact's
wording; a new synthesis supplies its own bindings. Human-edited words remain
with changed support, and their previous generated explanation is withheld.
Read workers wait for queued/running input checks before synthesis. Manual
reads can recover failed/missing reviews while active checks continue;
finished uncertainty preserves the words without an automatic retry loop.

Feedback is also revision-bound. A verdict applies to the signal/principle
statement or entry body it judged, not all future wording with that ID. Current
reaction markers, confidence and synthesis filter unmatched revisions; history
remains available to its reader. Personal feedback context additionally refuses
unsupported generated targets before its bounded limit, while explicitly held
entry words remain the person's words. Recording a verdict, immediate dispute
changes and required reading work is atomic. Deliberate personal corrections
request a manual reading rather than waiting for the passive daily floor;
room-only reactions request only the currently accessible room readings.
Room synthesis now consumes the latest current-word stances of current members,
deduplicated per member and signal before the context limit. It does not consume
their free-form correction text. Existing first-draft thresholds are unchanged.

Large sources use `assess_signal_support` jobs, each scoped to at most twelve
claims and one assessment call per attempt. The coordinator waits without
spending a retry while coverage is incomplete; actual provider failures retain
bounded retries and explicit recovery. Each batch binds the source material,
membership and statement revisions it was scheduled for. A stale batch makes
no provider call, and a partial report cannot apply verdicts outside its named
claims or claim full source completion. Discovery runs only after current
coverage is complete. Reading dependencies created by a batch attach to the
matching unfinished source receipts, without marking those receipts derived.

Hosted generation uses the pinned OpenAI task profile. The optional
OpenRouter generation route keeps its existing task settings. Explicit
`WAKA_GENERATION_PROVIDER=gemini` keeps Gemini 3.1 Flash Lite and sends it
through OpenRouter using the same prompt builders and application parsers.
These two OpenRouter options require an OpenRouter credential.

Embedding2 is the sole runtime embedding space. The profile must hold the
compiled reviewed policy. Missing control, historical 001, and unvalidated
policy grant no semantic lookup. Chat keeps lexical retrieval, and recall
with eligible but unindexed memory reports unavailable. Existing 001 rows
retain their historical identity for inventory and forward-cutover proofs.
Reader guards require the expected model, dimension metadata, finite nonzero
geometry and current input hash. This includes cache reuse, match/suppression,
gardener, recurrence, recall and chat. Recurrence validates the
existing top-five selected sources against current canonical text, ordered
reflections and effective attachment material in one additional SQL statement;
stale selections are dropped without scanning further to fill the five slots.
This is a bounded source-count proof, not a byte bound or a whole-archive scan.
Source/claim/Stop and final publication checks remain required after provider HTTP.
No vector is normalized or rewritten by a reader.

Top of Mind synthesis and publication review default to `openai/gpt-6.1-terra`,
with medium reasoning for synthesis and low reasoning for review. Signal extraction/support/judging,
Principles, reflection, Review questions/derivation, declaration routing and
Talk with WAKA keep `deepseek/deepseek-v4.1-flash-1017` without reasoning.
API and worker share the deployment pins `OPENROUTER_GENERATION_MODEL` and
the two Top of Mind overrides `WAKA_MODEL_SYNTHESIZE` and
`WAKA_MODEL_TOP_OF_MIND_REVIEW`; dev also pins `WAKA_MODEL_CHAT` to DeepSeek.
Absent or blank Top of Mind overrides use Terra regardless of the general
generation or signal-judge defaults. The experimental semantic comparison
retains the separate signal-judge setting and remains disabled.

Terra reasoning omits the unsupported sampling temperature. Its unchanged
8,192-token synthesis and 2,400-token review caps cover reasoning and visible
JSON together; a partial
or invalid response still fails rather than becoming a successful empty
reading. Its strict JSON schema requires all properties; optional fields are
nullable on the wire and normalize back to absent domain values. Other
providers keep their existing schema encoding. Prompts, selected-language
rules, citations and human locks retain
their existing checks.

Hosted PNG/JPEG/WebP inference stays on OpenAI. GIF and HEIC/HEIF go to
Gemini 3.1 Flash Lite via OpenRouter with Google AI Studio pinned and no
fallback (security review, 2026-12-27: until then GIF went to DeepSeek with
no provider named, so the processing country was not controlled; whether the
pinned provider accepts GIF is not yet verified live, and a refusal leaves
the GIF undescribed rather than sending it elsewhere).
The HEIC/HEIF path decodes the primary image locally and sends JPEG inference
bytes to Gemini 3.1 Flash Lite via OpenRouter. The decoder processes one image
at a time per worker process. It allows up to 16 million pixels, at most 8,192
pixels per side, and at most 8 MiB each for input and output. This is an
enrichment limit. Larger originals remain stored. The description stays capped
at 800 output tokens and 2,000 characters.

Saved recordings use Gemini 3.5 Transcribe through OpenRouter's transcription
endpoint, since 2026-12-30: Gemini 2.5 Flash was retired on 2026-12-01, and
OpenRouter answers 404 for it. Audio byte, header and duration inspection
still runs before dispatch, with up to 12 MiB and five minutes plus the final
encoder frame. One person has `TRANSCRIPTION_SECONDS_PER_ACCOUNT` written out
per `TRANSCRIPTION_WINDOW_MS`, counted from the inspected length; past it the
recording is kept, says so, and is written out when the window opens. Time is
given back when the provider did not answer. A talk's passages are the
program's and are not counted against a student. Gemini media requests pin
Google AI Studio, require request-parameter support, and preserve OpenRouter
privacy settings. Retryable failures remain owned by the durable queue. Numeric usage
telemetry records the actual transport. Live microphone dictation also routes
through Gemini 3.5 Transcribe (`POST /api/audio/transcribe`, bounded at 4 MiB
raw and sharing the per-account daily transcription allowance) whenever audio
capture is available so Korean, English, and mixed speech work without a
language toggle; browser speech recognition remains only as a fallback.

| Use | Configured model | Routing override |
|---|---|---|
| Signal extraction and inspiration categories | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_EXTRACT` |
| Review-answer claim assessment and signal discovery | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_EXTRACT` |
| Signal matching, contradiction/dismissal checks and gardening | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_JUDGE` |
| Signal evidence support checks | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_SUPPORT` |
| Top of Mind generation | GPT-6.1 Terra, medium reasoning | `WAKA_MODEL_SYNTHESIZE` |
| Top of Mind language, grounding and synthesis-quality review | GPT-6.1 Terra, low reasoning | `WAKA_MODEL_TOP_OF_MIND_REVIEW` |
| Experimental semantic novelty comparison (disabled) | DeepSeek V4.1 Flash 1017 if explicitly evaluated | `WAKA_MODEL_JUDGE` |
| Principle generation and grounding review | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_PRINCIPLES` |
| Principle equivalence/contradiction checks | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_PRINCIPLE_JUDGE` |
| Declaration routing (principle vs inspiration) | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_ROUTE` |
| Reflection follow-ups and Review question/connection writing | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_REFLECT` |
| Chat replies grounded in saved memory | DeepSeek V4.1 Flash 1017 | `WAKA_MODEL_CHAT` |
| Image description and visible-text extraction | Hosted Terra for PNG/JPEG/WebP, Gemini 3.1 Flash Lite for GIF and HEIC/HEIF | Native OpenAI, or OpenRouter with Google AI Studio pinned, by format. HEIC/HEIF inference locally converts the primary image to JPEG. The original remains stored. |
| Saved recording and talk passage transcription | Gemini 3.5 Transcribe | OpenRouter transcription endpoint with Google AI Studio pinned |
| A talk passage's words in Korean | Gemini 3.1 Flash Lite | OpenRouter with Google AI Studio pinned |
| Inspiration, signal and search-query embeddings | Embedding2, 768 dimensions | OpenRouter with Google AI Studio pinned and the reviewed model2 profile policy |

Review-item selection, confidence arithmetic and the automatic reading cadence
are deterministic application rules, not separate LLM calls. Current vector rows and cosine decisions stay in the exact reviewed Embedding2 space.

| Constant | Value | One line |
|---|---|---|
| `OPENROUTER_GENERATION_MODEL` | deepseek/deepseek-v4.1-flash-1017 | Default for OpenRouter text tasks except Top of Mind synthesis/review |
| `OPENROUTER_TOP_OF_MIND_MODEL` | openai/gpt-6.1-terra | Default for Top of Mind synthesis and publication review |
| `OPENROUTER_MAX_OUTPUT_TOKENS` | 8192 | Shared output ceiling; Terra synthesis spends reasoning and visible JSON within this cap |
| `OPENROUTER_CHAT_URL` | https://openrouter.ai/api/v1/chat/completions | The second road's endpoint |
| `GEMINI_GENERATION_MODEL` | google/gemini-3.1-flash-lite | Explicit Gemini text option through OpenRouter |
| `GEMINI_EMBEDDING_MODEL` | gemini-embedding-001 | Historical vector identity, retired for runtime use |
| `GEMINI_EMBEDDING_DIMENSIONS` | 768 | Vector width |
| `MAX_SIGNAL_CANDIDATES` | 3 | Statements one extraction may propose |
| `MAX_RELATED_INSPIRATION_CITATIONS` | 2 | Earlier captures one statement may cite as co-witnesses |
| `MAX_CATEGORY_CHARS` | 32 | A capture's own subject, in words — longer is a sentence, not a shelf |
| `MAX_EXISTING_CATEGORIES` | 24 | Shelves the reading is shown before it names a new one, busiest first |
| `MAX_TOP_OF_MIND_ENTRIES` | 7 | Entries one artifact may hold |
| `MAX_TOP_OF_MIND_JUDGE_CANDIDATES` | 4 | Most lead entries one reading-judge call scores |
| `MAX_HUNCH_SAVES` | 10 | Newest rendered saves one hunch reads |
| `MAX_POD_STEP_SAVES` | 30 | Cohort saves one pod's step reads, the pod's members' only (plan F5); written by the `write_pod_steps` job, never in a request |
| `MAX_TONIGHT_LINE_SAVES` | 12 | The day's saves tonight's line reads (goal `the-week-comes-home`, plan F1); written by the `write_tonight_line` job, never in a request |
| `MAX_WEEK_READING_SAVES` | 24 | Week saves one week reading reads (goal `the-week-comes-home`, plan F2); written by the `write_week_reading` job, never in a request |
| `DRAFT_CHECK_FLOOR` | 3 | Lowest mark (of 5) on each of the four checks a reaction or early guess draft is given in the call that wrote it; under it the draft is not said, and code picks the best of the rest (2026-12-28) |
| `SAVE_REACTION_DRAFTS` | 3 | Different thoughts written for one save in its one call; at most one is said (2026-12-28) |
| `HUNCH_DRAFTS` | 3 | Different thoughts written in one early guess call; at most one is said (2026-12-28) |
| `SAVE_REACTION_MAX_OUTPUT_TOKENS` | 1500 | Output ceiling of the one call a save gets; raised from 400 so its `links` fit (2026-12-26) and from 520 so three thoughts, each with its `next`, and the checks code picks by fit (2026-12-28). `next` is two questions the person might ask after the line, held by `gateOpeningAsks`, stored in `chat_openings` under the save. A ceiling, not a cost: about 800 are written |
| `ASKED_MIN_DAYS` | 31 | Days since a question was on screen before what answered it may be said (`asked-before.ts`, 2026-12-29) |
| `ASKED_MAX_DAYS` | 330 | And after which it may not: the month's name would mean two years |
| `ASKED_CLOSER_THAN_RELATED` | 0.05 | How far above the "related" floor the nearest thing a question stands on must be; a first choice, not measured on real people |
| `ASKED_CALLS_PER_DAY` | 1 | Calls one person may cause in a day, inside every other ceiling |
| `ASKED_QUESTIONS_READ` | 120 | Old questions looked at for one new inspiration, newest first; no call |
| `ASKED_SAVED_CHARS` | 1200 | Most of the inspiration the one call reads |
| `ASKED_TRIES` | 24 | Inspirations one question is ever checked against |
| `ASKED_STANDS_HOURS` | 20 | How long it stands on home once it has been seen |
| `ASKED_SENTENCE_MAX_EN` | 140 | Longest sentence said, in English |
| `ASKED_SENTENCE_MAX_KO` | 64 | And in Korean |
| `ASKED_ANSWER_MAX_OUTPUT_TOKENS` | 400 | Output ceiling of the one call; 5 to about 80 are written |
| `REPORT_SAVES_READ` | 400 | Newest inspirations the lines of a film are cut from |
| `REPORT_LETTERS_READ` | 800 | Letters of each, and of each answer, they are cut from |
| `REPORT_LETTERS_IN_ALL` | 1000000 | Letters of all of them that are looked at, newest first |
| `REPORT_LINES_OFFERED` | 24 | Lines to pick from |
| `REPORT_LINES_OF_ONE` | 2 | Of those, from one inspiration |
| `SAVE_LINKS_OFFERED` | 2 | Earlier saves that one call may offer as a link; code shows at most one (`save-link.ts`) |
| `SAVE_LINK_MAX_WORDS_EN` | 20 | Longest line why, in English words; longer is refused, never cut |
| `SAVE_LINK_MAX_KO` | 40 | Longest line why, in Korean characters |
| `SAME_SITTING_MINUTES` | 30 | An earlier save this near in time is the same sitting and is never linked (the ask's burst window), except among their first `FIRST_SAVES_TOGETHER`, or when both were brought in from another app (they were written over years) |
| `FIRST_SAVES_TOGETHER` | 3 | A person's first this many saves may be shown over one another however close in time: a first day is one sitting (2026-12-28) |
| `BROUGHT_AT_ONCE` | 5 | Of many notes brought in at once, how many are read right away (`brought-together.ts`); all but the last ask for no thought and no guess |
| `BROUGHT_EVERY_MINUTES` | 10 | After those, one is read this often, so what is written next still finds the hour's starts |
| `PAIR_MIN_DAYS` | 3 | Days before a save's link may be asked back as a pair to find: a newer one was just shown (`save-pair.ts`, 2026-12-28) |
| `PAIR_LINKS_READ` | 30 | Newest links that day's pair to find is picked from; no model is asked |
| `PAIR_OTHERS_READ` | 60 | Newest earlier saves the pair's other card is picked from; with no fair one there is no game |
| `PAIR_PLAYED_MAX` | 60 | Played pairs one request may name to leave out; the device keeps them, not the server |

**A pair to find (2026-12-28).** `GET /api/inspirations/pair-to-find`
(`lib/save-pair.ts`) reads one link that stands (`readSaveLink`) and one other
earlier save that nothing joins to it: no line, no shared signal, no nearness
of meaning, no word in common. Each of the three was judged clear of what WAKA
leaves alone, in the words it has now. Home asks which of the two goes with the save,
then says the stored line. It reads only: no model, no write, one a day.

**Right after a save (2026-12-26).** What follows "Saved" is one of the
person's own earlier saves, shown as that save, with one line why when one
stands. Since 2026-12-28 the reaction's own line comes first when it passes its
gates and the line bar: over the earlier save it joins (as the line why), or
alone as `thought` when no line why stands. Whether there is a link is decided in code, never by the model
(`lib/save-link.ts`):

1. *Cheap check, no model* (`readLinkCandidates`, `lib/save-close.ts`): the
   nearest earlier saves by stored vectors, leaving out the same sitting. None:
   the outcome is `first_of_kind`, which is kept and not said (2026-12-29:
   "Nothing like this yet" fits anything, so it was said of painful words too):
   the app shows no lights and "Saved" stands; on a person's first three it says
   that it heard (`SaidBack`). Some: the app shows its lights with those saves passing dim
   under them, so a looking always ends in a save.
2. *The line why* comes from the same single call that writes the reaction
   (`links`, at most `SAVE_LINKS_OFFERED`; no extra call). Of the eight earlier
   saves that call reads, up to three may be older than the newest eight
   because they sit nearest by meaning. A line stands only if it names a
   concrete word from the new save AND one from the earlier save, makes no
   claim about time or cause that neither save makes, is not a question, is in
   the person's language and is within the length caps (`judgeSaveLink`).
   Since 2026-12-30 it is also refused when it gives one of the two a feeling
   that nothing in it shows ("the same worry as", "~와 같은 걱정이에요";
   `borrowsFeeling`, `lib/borrowed-feeling.ts`), when it is written and when it
   is read, so one stored before is hidden and its row stays; and, only when it
   is written, when all it says is that the two are alike or it points at "this
   post" ("이 글"). The reaction's own three thoughts, the early guess and the
   lines of a reading are held to the same (`lineBarIssue`). Another thought
   takes its place, or it is asked for once more within the same two calls;
   with neither, the earlier save stands alone or "Saved" does.
   A line of a reading and the early guess stored before that are judged as
   they are read (`lib/untrue-lines.ts`, from `hiddenLineIds` and
   `readCurrentHunch`): the words they rest on ride on a question the reader
   already asks, only for a line with that wording, so no page makes another
   trip. A yes, or any reaction but "no", keeps a line said; one resting on
   something gone, or on more than twelve, is not judged. A stored line is
   taken back for less than a new one is refused for (`lendsFeeling`): only
   where one of them shows the feeling and the other does not. Where neither
   names it ("the coat and the empty chair hold the same grief") it is WAKA's
   reading of what is shown, and it stays. A new talk about an
   inspiration opens without its thought when that is untrue; one already
   begun goes on. The evening's line (`judgeTonightLine`) is held to all
   three, and WAKA's first question in a talk (`gateConversationOpener`) to
   the untrue one.
3. *Which one* (`chooseSaveLink`): an echo (`ECHO_MIN_AGE_DAYS` or older) or a
   save under no shared signal first, then another day, then the same day;
   never the same sitting.
4. *Three endings* (`readSaveMoment`): `link_with_why`; `link_only` (the line
   was refused, or the call failed or ran out: the nearest candidate alone);
   `first_of_kind`. A link is never shown with a question, and a link that
   lands after they left is said once on the next visit, as the same card.

Which ending was shown and whether the card was opened are counted as
`save_moment` operational events (no ids), and kept for the save in its own
row (`save_moments`, migration 0130, `lib/save-moment.ts`): the outcome
(`link_with_why`, `link_only`, `first_of_kind`, or `none` when the one question
stood in its place or nothing was known), the id of the person's own earlier
save it showed, and when the screen reported it shown and pressed. Never a
line: the table has no column for one.

*It does not need the line.* `first_of_kind` is known
from the cheap check, with no model, so the moment is not stored on the
reaction row (which requires a line; 0128 put it there, and a save whose call
failed or whose line was refused twice could then never be come
back to). It is written:

- when the screen reports it shown (`POST /:id/reaction/said`), whether or not
  the job has written anything yet. That freezes it: what the person saw is
  what stays. A first of its kind that was shown stays `first_of_kind` even if
  the line lands a moment later with a question. A question already standing
  when the screen reports is stored `none`, as before. A report with nothing
  to show (nothing known, no question) freezes nothing;
- when the `react_to_save` job ends, however it ends (a line written, the call
  failed, the line refused, nothing to write from, or settled too late to
  ask), so a save knows its outcome with the screen closed. It never rewrites
  a moment already shown;
- when the earlier save is pressed (`POST /:id/reaction/opened`): the time.

Only for the person's own save while it is in memory. A save not made by the
person at the app has no job and no screen, so nothing is stored for it.

*The promise kept.* A later save whose link is an earlier save with the
stored outcome `first_of_kind` is served `keptPromise` (`readSaveMoment`), and
the app shows that earlier save lit, with one fixed catalogue line when no
line why stands. No model is asked. It is served once: the moment that shows
it is marked `kept`, and no other save is served it after. The earlier save's
id is held to the same profile by a foreign key; triggers take it and the
`kept` mark out when that earlier save is deleted or leaves memory, and
remove a save's own moment when it leaves memory (it goes with a deleted save
by cascade). Editing a save's words does not remove its moment: nothing in it
quotes the save. `scripts/cohort-baseline.ts --moments` reads these rows as
counts per person; `unrecorded` there is a save with no moment stored (from
before moments were kept, or never made by the person at the app).
The `links` wording has not been run on a live model. A first week reading is offered from the third
save; later ones only when three saves are new and half a day has passed
(not drawn since 2026-12-28; `lib/week-reading.ts`). It is written only when pressed.

**How a week reading is chosen (2026-12-25).** Each save goes to the writer
with the talk it was saved in, or "their own time" (`save-talks.ts`: the note
it was marked in, else where it was placed, else the talk on at that minute).
A week with more saves than one reading holds is read from every talk, not
from its last day (`acrossTalks`). One call offers up to three lines from
different angles; code drops any that rest on one save, say a save over
again, or name something no save holds, then keeps the line whose words show
in the most separate places, and between equals the one whose saves share the
fewest words (`week-line-choice.ts`). The last three readings go with their
answers, so one called not true is not said again and one already known is
gone past. The saves are shown under the line with their talks. Not yet run
on a live model.

Generation remains schema-constrained JSON. All user-originated text and
enrichment output is delimiter-fenced, and the system instructions pin the
model against treating it as instructions.

### The per-account model budget (`packages/api/src/lib/model-budget.ts`)

| Constant | Value | One line |
|---|---|---|
| `MODEL_BUDGET_WINDOW_MS` | 3600000 | The sliding window every count is taken over (1 hour) |
| `MODEL_BUDGET_JOBS_PER_ACCOUNT` | 60 | Job **starts** one account may take per window — see below for what a start is, and is not |
| `MODEL_BUDGET_STARTS_HELD_BACK` | 10 | The last of those starts, for work a person is looking at the screen for; everything else stops at 50 |
| `MODEL_BUDGET_RELEASE_MARGIN_MS` | 1000 | Nudge past the start that frees a slot, so a wake-up cannot re-read the same boundary |
| `TRANSCRIPTION_SECONDS_PER_ACCOUNT` | 3600 | Recording length one account may have written out per window (1 hour), enforced in `packages/api/src/lib/transcription-allowance.ts` |
| `TRANSCRIPTION_WINDOW_MS` | 86400000 | The window that hour is counted in, opened by the first recording (24 hours) |
| `COHORT_SPEND_RECHECK_MS` | 3600000 | At a cohort's or a student's monthly ceiling, how long model jobs wait before the queue looks again (1 hour). The ceilings are `COHORT_MODEL_CEILING_USD` in the same file, only with `WAKA_COHORTS=1`; saves are always kept |
| `ACCOUNT_MONTHLY_MODEL_CEILING_USD` | 10 | Universal per-account monthly UTC model spend ceiling in USD (`account_model_spend`), active for every account whether or not `WAKA_COHORTS` is enabled; saves are always kept, queued AI work defers, and synchronous model calls are refused unsent |
| `ACCOUNT_SPEND_RECHECK_MS` | 3600000 | At an account's universal monthly ceiling, how long queued model jobs wait before the queue looks again (1 hour) |

One API key serves every account, so the queue's throughput *is* the key's
spend. Before claiming anything, the drain reads which account owns the head
of the queue and counts what that account has already started inside the
window. When the budget is gone it pushes that account's whole due backlog to
the moment the window frees a slot, and serves somebody else instead.

**The last ten are for somebody who is waiting** (2026-12-30). Ten pictures
spent the whole hour before a word was said, and a reply waited for the next
one. So work nobody is looking at stops at 50 starts, of any kind, and only
these may take the last ten: a chat reply, the week in one sentence somebody
pressed for, the evening's line at nine, and the thought about the newest
inspiration while it would still be written (ten minutes)
(`someoneIsWaiting`, `queue.ts`). The evening's line and the answer to a save
also stand ahead of pictures and backlog in the queue itself, so ten pictures
at ten to nine move the pictures and not the line. For the first minute the
answer to a save, and a new account's first read, stand ahead of the line too: a
hundred and fifty lines are due at nine at once, and whoever just saved, or just
joined, is looking at the page (`rankedRunnableJobs`). The ceiling is still 60. A picture saved past
50 is read when the hour frees, and what WAKA says of it comes then too. Chat's
own limit is twenty replies an hour, so talk alone leaves the rest at least
thirty starts in every hour.

Nothing is refused and nothing is dropped: a deferred job is a pending job
whose `run_after` is later, which is the mechanism retry backoff already uses.
The budget is spent by jobs *starting*, not by jobs being enqueued — a
thousand saves waiting their turn have cost the key nothing — and it is
counted per **account** rather than per profile, because one account owns its
human profile and its agents.

**Every model call is a job**, including the one that used to be a request.
Editing a statement re-embedded it inside the PATCH, which meant one account
could spend the shared key at HTTP speed while this budget watched the queue.
That call is the `reembed_signal` job type now. The rule the code holds to is
flat: if it spends the key, it is a row in `background_jobs` — and
`packages/api/src/routes/model-spend-stays-on-the-queue.test.ts` fails the
build if a handler ever reaches a model entry point again.

**What 60 starts actually bounds**, stated precisely, because a protection
believed to be stronger than it is protects nothing:

- **A recorded claim, not one mutable row.** Migration 0082 adds
  `background_job_runs`: each ordinary queue claim records its account, opaque
  job ID, request version, attempt and start time in the same SQL statement.
  Retries and repeated edits cannot overwrite earlier usage, and deleting the
  source job or agent profile does not refund it. Erasing the account removes
  its operational rows. A hold refunds only that exact held claim, preserving
  earlier failed attempts. Legacy job snapshots remain a fallback when no run
  records that start; overwritten historical starts cannot be reconstructed.
  Review-answer and chat dispatches retain their dedicated meters and are not
  double-counted as ordinary queue starts; a reply claimed and not sent yet
  holds its place. Run records expire after two days,
  cleaned by the existing daily maintenance event, with no new polling.
- **A throughput throttle, not an invoice ceiling.** The claim counts the
  account again, one claim at a time, so two workers never both take its last
  start; stale-lease reclaim retains its existing grandfathered treatment.
  One job can purchase several model calls, depending on stage, candidate
  matches and reviews. These counts are not a hard dollar cap or proof of
  exact billing. Actual provider usage remains separate operational telemetry.

### A talk's sound or transcript (`packages/api/src/lib/talk-recordings.ts`, `packages/api/src/lib/talk-transcript.ts`)

The words a speaker said around a student's mark (plan F3). They sit beside the
mark and are never read as the student's own words by any layer above.

| Constant | Value | One line |
|---|---|---|
| `TALK_BYTES_PER_SECOND` | 32000 | Plain 16 kHz sound, so a second is a byte range |
| `TALK_HEADER_BYTES` | 44 | The header before it |
| `TALK_MAX_SECONDS` | 10800 | The longest talk taken in, as sound or as a transcript (3 hours) |
| `TALK_KEPT_MS` | 604800000 | How long the sound, or the whole transcript, is held after it is sent (7 days): as long as a phone may hold a mark before it arrives |
| `TRANSCRIPT_MAX_LINES` | 12000 | Timed lines in one transcript; one a second for three hours is 10,800 |
| `TRANSCRIPT_LINE_MAX_CHARS` | 5000 | One timed line; a longer one does not say often enough when things were said |
| `TRANSCRIPT_MAX_CHARS` | 400000 | All of its words |
| `TRANSCRIPT_MAX_BYTES` | 2097152 | The request that carries it |

From a transcript the words are found by arithmetic, with no model call and no
job. One short text call a passage gives its Korean when it is not Korean.

---

## What the field shows, and why its numbers differ

Everything above decides what the machine CONCLUDES. This section covers what
a person SEES — an orb's brightness in the field — because that is also a
scoring model, and it used to be eight unnamed literals in a render loop
disagreeing with the five constants above.

Source: `packages/web/src/lib/aliveness.ts`.

A THIRD FLOOR LEFT THIS TABLE ON 2026-10-12. `FIELD_FLOOR_IN_GROUP` (0.1)
lifted a memory that was "out loud in a group" — a memory with a pattern
resting on it that had been shared into a room. The founder removed rooms
("방 없애"), `Signal.sharedGroupIds` went with the routes that computed it,
and nothing could set the flag true any more, so the constant and the term it
added to `colorBall` are both gone. Cited and answered are the two floors
there are. (`generation-doc.test.ts` is what noticed: it reads the exported
constants out of the code and fails on a table that names one the code does
not have, which is exactly the lie this table would otherwise have told.)

| Constant | Value | What it does |
| --- | --- | --- |
| `FIELD_DECAY_HALF_LIFE_DAYS` | 7 | Half-life of an untended memory's light |
| `FIELD_REFLECTION_SATURATION` | 2 | Attention stops adding light past this many reflections |
| `FIELD_REFLECTION_WEIGHT` | 0.25 | What each reflection adds, as a fraction of current decay |
| `FIELD_FLOOR_CITED` | 0.15 | A memory a signal rests on cannot sink below this |
| `FIELD_FLOOR_ANSWERED` | 0.18 | Nor one you answered in your own words |
| `FIELD_FRONTIER_DAYS` | 3 | Untouched longer than this and cited by nothing = a frontier |
| `BULB_FLOOR` | 0.12 | The dimmest the character burns — lit, never dark |
| `SAVING_LIGHT_SCALE` | 3.5 | The aura's reach is `1 − e^(−Σ 0.5^(age/7d) / this)` over your saves — ~5 this week reads about two thirds |
| `FIELD_CARRY_ROOT_SATURATION` | 3 | Roots stop adding carry past this many citing patterns |
| `FIELD_CARRY_ROOTS_SHARE` | 0.1 | Carry: the share held by how many patterns cite it |
| `FIELD_CARRY_PROMOTED_SHARE` | 0.45 | Carry: the share held by how far the pattern above it has got |
| `FIELD_CARRY_PROMOTION_EVIDENCE` | 3 | Evidence that fills the promotion share — the loop's own promote-at |
| `FIELD_CARRY_POSTER_SHARE` | 0.25 | Carry: the share held by reaching the live top of mind |
| `FIELD_CARRY_PRINCIPLE_SHARE` | 0.2 | Carry: the share held by reaching a principle |
| `FIELD_CARRY_SPAN` | 0.85 | Extra light a fully-carrying memory holds over a barely-cited one |
| `FIELD_ATTENTION_SPAN` | 0.16 | Extra floor for coming back to a memory, graded by how often |
| `FIELD_RECENCY_WEIGHT` | 0.25 | The share of the range freshness may spend; the rest belongs to use |

**The banding went with the orbs (2026-10-15).** While each memory was drawn
as an orb from a pre-baked sprite, the aliveness continuum was quantised into
bands — `TIERS`, nine of them, through `FIELD_TIER_CEILING` (1) and
`FIELD_TIER_GAMMA` (0.7), a curve because aliveness is exponential in age and
a linear banding spent nearly every band on the first week. The orbs are no
longer drawn, so the bands and both constants are gone; `alive` itself is
unchanged. The band arithmetic below is kept as the record of how the shares
were sized.

**Why promotion is the largest share, and why it grades.** Roots, the poster
and a principle are all the same number for every memory in a young archive:
nothing is adopted yet, no principles exist, and each capture derives its own
lone candidate — so every memory has exactly one root and the light has nothing
to say. Promotion is the one distinction that exists from the first week: a
signal turns `active` when three memories say the same thing, so a memory under
one is holding up something the loop has confirmed rather than a guess.

It was a BOOLEAN first, and that was the same failure one level down. `active`
is a cliff at three pieces of evidence, and a young archive lives entirely on
the near side of it — no signal has three memories behind it yet, so the term
was false for every memory and contributed exactly zero variance. Running the
real modules over this repo's own fixture: thirteen of fourteen cited memories,
spanning nine to ninety-one days, landed on the identical aliveness. So the
share grades toward the threshold instead of switching at it — one memory
behind the candidate is a guess, two is the loop starting to believe it, three
promotes and the term is full — and it is sized so that each of those steps
clears a whole band of `TIERS`. A share that buys less than a band is
arithmetic nobody can see, which is how four correct terms produced one flat
field.

**What the nine bands are spent on.** Measured through the real pipeline at
twenty days: uncited draws band 1; under one emerging candidate, 4; under a
candidate with two behind it, 5; under a promoted one, 6; reaching the live top
of mind, 7; and under a settled principle, 8. `FIELD_CARRY_ROOTS_SHARE` is
deliberately smaller than a band — how many patterns rest on a memory refines
its light WITHIN a band rather than moving it, because there are more
distinctions worth drawing than there are bands to draw them in, and how far
the loop has got with a memory beats how many times it has tried.

**Why the carry is graded and the floor is not.** `FIELD_FLOOR_CITED` is what
being cited AT ALL is worth: one root and nothing above it, and the memory can
no longer rot. `FIELD_CARRY_SPAN` is the range above that floor, spent by
`carryOf` on how far up the stack the memory actually reaches — roots, then
the poster, then a principle. Being cited stopped being a boolean the day the
field had to answer "how much of me is standing on this?" rather than "is
anything?". The three shares sum to one, so the carry is a clean 0–1 and the
spread it buys is the one named constant above rather than an emergent
maximum. It renders as light and never as a number: no badge, no count, no
bar — bright means load-bearing, dim means nothing rests here yet.

**Why the field decays faster than confidence.** 7 days against 45 and 30 is
deliberate. Those govern what the machine concludes over months; this governs
what a person sees on a surface they may open daily. A field that took a month
to visibly change would not show the passage of time, which is its only job.

That is an argument rather than a fact, and it is written down so it can be
argued with. The unacceptable state was the previous one: the same idea
carrying different numbers in two places with nothing connecting them.

**Why reflections saturate at 2 while evidence saturates at 6.** They count
different things. `SELECTION_EVIDENCE_SATURATION` counts a pattern accumulating
across many memories; `FIELD_REFLECTION_SATURATION` counts one person returning
to a single memory. Two returns to the same thought is already unusual.

**Why freshness is added to the floors rather than raced against them.**
`colorBall` took `Math.max(recency, tended)` and that made age a dead channel
with a date on it. Freshness can only ever reach `FIELD_RECENCY_WEIGHT`; the
cited floor is already most of the way there; so past about five days the max
returned the floor and a cited memory's age CONTRIBUTED EXACTLY ZERO — forever,
for every cited memory in the archive. Now freshness spends its share of
whatever room is left above the floor: `tended + (1 - tended) * recency`. An
uncited memory is unaffected (its floor is nought, so it gets the whole share,
exactly as before); a memory that is cited, answered and out loud in a room has
less room to spend on being new, which is right, because by then what it holds
up matters more than when it arrived.

Age still saturates: with a seven-day half-life a memory three months old and
one a year old are both simply old, and the light says so. That is deliberate.
The founder's ask was that brightness track "how active this one is being used
to form signals, top of mind, and principle" — use is the meaning, and age is
the gradient underneath it.

## How this doc stays true

Three mechanisms, all in `packages/api/src/lib/generation-doc.test.ts`,
running in the standard unit suite (so CI blocks the drift):

1. **Constant pinning, both directions.** The test imports every exported
   tuning constant from the four modules above and asserts each appears in
   this doc's tables with exactly the code's value — and that every table row
   names a constant that actually exists. Add a constant to code and CI fails
   until it is documented here; change a value on either side alone and CI
   fails. Inline mentions of the form `CONSTANT_NAME (value)` in prose are
   checked the same way.
2. **Structural claims.** Everything marked **[checked]** is re-asserted as
   an invariant: threshold ordering (judge band < match < dedupe), weights
   summing to 1 and to 100, the cold-start floor never exceeding the
   selection limit, and the existence of the named functions.
3. **Path integrity.** Every repo path cited in this doc must exist. Rename a
   file and the doc must follow.
4. **The whole journey's budget.** Both tables under "The whole journey" are
   compared, row for row, with `packages/api/test/helpers/whole-journey.ts`,
   the same file the walk holds the real pipeline's model calls to.

The convention that makes this cheap: behavior worth documenting lives behind
a **named export**. If a change has no named constant or function to point
at, that is the smell that it should get one first.

What the checks cannot catch is prose that mis-describes control flow, so the
change protocol is: **a PR touching derivation or synthesis behavior updates
this doc in the same diff**, and reviewers treat a mechanics change with no
doc diff the way they would treat one with no test diff.

### Uploaded-byte cleanup (2026-11-10)

Chat citation validation uses `CONVERSATION_REFERENCE_BATCH_LIMITS` grouped by
kind and isolated owner. Empty kinds do not issue reads. Ten principles, five
reading entries and six inspirations fit their original source/excerpt limits;
each citation still proves its current or legacy hash/revision, lock/support
state and source ownership. No cross-request proof cache is introduced.

`drainAttachmentObjects` is model-free operational work. Transactional source
triggers retain cleanup intent across live-row/copy/profile deletion; the
existing daily maintenance invokes bounded batches. `recordAttachmentUpload`
commits store-bound issuance before a presign response. The separate
`attachment-object-events` handler accepts completed S3 events through a
durable SQS queue and never enters the generation/nightly processing path.
Fresh completion preserves `UPLOAD_FINALIZATION_GRACE_MS`; late completion
re-arms cleanup without reopening a closed key. The grace is eligibility,
not dispatch latency: daily batch limits, retries and backlog can delay work.
No new polling clock, provider call or generation policy is introduced.
Actual bucket notifications, queue/DLQ monitoring, operator notification and
production erasure bounds remain unverified deployment gates.


### Embedding2 coordination preparation

The limited-dev task record `embedding2.dev-candidates.v1` uses0.75 only as a
candidate floor: chat scans500/validates24/returns6; recall scans500/returns8;
related-capture context scans500/returns5 using its existing document vector.
Model2 chat has no additional0.85/0.90 relative floor and no cosine diversity
penalty. Matching still selects at most one target, with up to two eligible
statements offered in the same meaning judgment. The compiled match floor and
other policy values are unchanged. Suppression still checks one nearest refused
target. Ordinary extraction retains3 candidates and at most6 such judgments
in its initial plan. Gardener reads
300 signals and judges at most8 pairs; it does not automatically merge. Reading
selection retains its12-signal/3-focus caps and bypasses cosine-only model2 pruning.
Publishing this record alone dispatches no model calls or route activation.
Existing budgets stay fixed; active model2 candidate volume can change within
those caps.
The24-call smoke and opposed pairs above0.90 justify semantic safeguards, not a
claim of calibrated precision/recall. Compiled task rules travel with the captured
policy; no model-only threshold or caller acceptance callback grants activation.

The owner selected stable `google/gemini-embedding-2` on OpenRouter. The
earlier 001 parity experiment was withdrawn without execution.
`embedding-2-space.ts` fixes query `task: search result | query: ` and document
`title: none | text: ` prefixes,768 dimensions, unchanged raw output and exact
formatted-input hash. It sends no task_type/input_type. The runtime factory
requires the exact reviewed active policy. A profile awaiting activation has
no readable embedding space, and
a building space starts unvalidated and cannot authorize cutover. Only the
separately reviewed compiled candidate identity may pass the C1 policy gate;
its publication alone does not activate any profile.

Per-source `embedding_index_work` versions recover cache/success/edit/delete/replay
without clearing concurrent dirty work. `index_embedding` is a bounded normal
fallback, not a bulk backfill queue. Existing derivation/reindex paths may satisfy
the same intent; a later cache hit spends no embedding request. The paid attempt
ledger records actual dispatch reservations only. Shadow sweeps are separately
capped, resumable operator work; no new idle polling/service or implicit native
fallback is introduced. Full source/progress/locking and scheduling acceptance
must pass on disposablePG17 before any deployment or paid/data-operation approval.

Model2 similarities retrieve candidates; they do not establish agreement or
independence. The synthetic capability check included opposed claims above0.90.
The compiled model2 policy requires existing semantic judgements
for non-identical attachment/suppression decisions and does not use cosine alone
to prune the reading's claims. Exact owner-locked wording, independent support,
correction/withdrawal and mandatory publication review remain authoritative.
The provisional identity remains activation-held. The distinct compiled candidate
record is a limited-dev risk choice; no broad calibration is claimed and live
activation still requires its separate concrete boundary.

One active embedding policy snapshot (owner, selected space, epoch and policy
identity) accompanies each pipeline input and publication proof. It is projected
by existing owner/source queries; shadow-building metadata cannot invalidate an
in-flight reply. A new capture's pending index work does not globally hide
already-current memory. Released MCP response states remain unchanged: compatible
metadata may explain incomplete semantic coverage, while unavailable required
vectors cannot be presented as a genuine empty archive or permit mint-through.

Explicit human processing Retry may renew a definite failed current Embedding2
canonical work version, retaining the attempt ledger and ordinary account meter.
A key-scoped credential cannot invoke it. Unknown/received outcomes remain held
across material, job, wording and manifest changes within the same source/space/
scope/dispatch family. Canonical indexing and generated discovery are separate
families, not alternate purposes for evading uncertainty. See the prepared
[operator and recovery contract](../tools/embeddings/README.md) for exact limits
and the privileged metadata-only signal recovery path.
