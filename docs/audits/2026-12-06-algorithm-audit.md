# Algorithm audit: where the algorithm has to carry the experience

2026-12-06. Read-only audit of `packages/api` at `9faac18`. Scope: the five transitions from a save to an agent's decision. Inputs: `docs/craft/ambition-as-data-research.md` (checked against the code below), `docs/generation.md`, `docs/goals/HANDOFF-ambition-reading.md`, `docs/goals/board-selection.md`, and the code.

**Data caveat.** The local Postgres is reachable, but `waka_test` and `waka_local` hold no signals, embeddings, reactions or principles (6 inspirations in `waka_local`, 0 signals). No model key was available and no paid call was made. So every rate claimed below (zero-candidate share, sibling share, ask rate) is a quantity to measure, not a measured fact. The P0 list includes the logging that measures each one.

---

## 0. Verdict

1. **The collapse is partly a regression.** Selection used to apply a greedy cosine diversity filter (`diversifyRanked`, `SELECTION_DIVERSITY_MAX_COSINE = 0.8`). Commit `1a74ead` (2026-11-18, "Retire legacy embedding dispatch…") removed it as a side effect of the Embedding2 cutover. Its doc comment is still in the file with no code under it (`top-of-mind-synthesis.ts:101-111`), and `docs/generation.md:653` still calls the focus signals "diverse". Nothing in the current path compares two signals or two entries for meaning. The only check is exact normalized wording (`top-of-mind-synthesis.ts:1065-1077`).
2. **The 'why' is computed and then thrown away.** On every save, the save-reaction call already asks the model for 2–4 guesses at what in the save moved the person (`gemini.ts:2244`). They are parsed (`gemini.ts:2299`) and never stored: the insert writes only the line, `connectsTo`, the question and the options (`save-reactions.ts:135-136`). Extraction then records a free-text `reason` per evidence row (`gemini.ts:361`, `schema-signals.ts:174-175`) and no structured reaction or consequence.
3. **Slow promotion is mostly fragmentation that nothing repairs.** The gardener does find sibling pairs and writes merge proposals. No client reads them: no web, mobile or admin code calls `/api/signal-duplicates`. So the owner, who is the only one allowed to merge, never sees a proposal. Proposals pile up and the evidence stays split.
4. **The principle prompts forbid the one form that makes a principle discriminative.** Distillation says "Do not invent a trade-off" (`gemini.ts:1703`). Grounding rejects any trade-off the words do not state (`gemini.ts:1878`, `1899`). Every minted principle is stored as `held` (`principle-generation.ts:821`), including one that rests only on admired links. Every gate checks agreement with the evidence; none checks discrimination, exactly as the research says.
5. **The post-save question has no code-level rate cap.** Whether to ask is decided by the prompt alone (`gemini.ts:2245`) plus a lexical shape gate (`save-reaction-gates.ts:275-300`). Nothing counts asks per day, nothing backs off after skips, and there is no holdout. A skip leaves no trace that any code reads.

---

## 1. Research claims checked against the code

| Research claim | Verdict | Evidence |
|---|---|---|
| Distinctness is lexical and misses semantic collapse | **True, and worse than stated.** The personal top of mind has no semantic distinctness check at all; the selection-stage one was removed | `top-of-mind-synthesis.ts:512` ("No supported embedding policy uses cosine pruning"); `embedding-policy.ts:18` (`reading.cosinePruning:false`); removal in `git show 1a74ead` |
| The reviewer asks the model whether "a stranger would recognise" the person | True | `gemini.ts:1441` (reviewer `specific`); `gemini.ts:1564-1565` (judge `specific`) |
| Embedding signal statements already exist | True, and they can be reused at zero model cost | `signal_embeddings` (`schema-embeddings.ts:76-108`), read in process by the gardener (`signal-gardener.ts:121-131`) and by recall (`routes/recall.ts:48-52`). Top-of-mind entries and principles have **no** embeddings |
| The gardener only looks at pairs ≥ 0.86, 8 per week, and only proposes | True in the native space. Under the Embedding2 policy the bar is 0.75 (`embedding-policy.ts:17`). **Missed by the research:** the proposals have no consumer | `signal-gardener.ts:147,164`; no `signal-duplicates` caller under `packages/web`, `packages/mobile` or `packages/admin` |
| Principle grounding returns one boolean per candidate | True | `gemini.ts:1928` (schema `{candidateId, supported}`) |
| "Start the distinctness bar at the 0.70 judge floor" | **Unsafe as an absolute number.** On Waka, embedding cosine "ranked a collapsed board and a plural one backwards", and the signal pool's mean pairwise cosine was 0.804 | `docs/goals/board-selection.md:55-61, 185-188`. Use centered or within-profile relative similarity (P0-1) |
| Showing the model the existing entries would stop repeats | **Refuted by WAKA's own test.** It made collapse worse (3 notes became 9, three identical) | `board-selection.md:22-31`. The personal writer is still shown `currentEntries` (`top-of-mind-synthesis.ts:1605-1612`) |
| Agents should get principles plus exemplars | Partly built already: `principles.md` lists up to 4 "From these saves" per principle. Recall returns signals only | `routes/principles.ts:241-256`; `routes/recall.ts:94-95` |
| "Held" is too loose | True | `principle-generation.ts:821` (minted always `held`); the preamble says held means "demonstrated by this person's history" (`routes/principles.ts:226`) |

---

## 2. The five transitions

### 2.1 Save → reaction and question

**Current algorithm, in five lines**
1. The save commits and enqueues one `react_to_save` job, single attempt (`queue.ts:819-829`). A save with an attachment waits for the read (`inspirations-capture.ts:293`).
2. One reflect-route call reads the save (≤2,400 characters) plus the **8 most recent** saves (`save-reactions.ts:39,58-61`). It returns a line, an anchor, `connectsTo`, 2–4 `readings` and an optional `ask` (`gemini.ts:2236-2287`).
3. `gateSaveReaction` keeps the line only if it uses a content word copied from the save. Its counts must be true, with no numerals, months, horoscope wording or dashes (`save-reaction-gates.ts:178-228`).
4. `gateSaveReactionAsk` keeps a question only if it is concrete, contrastive and has 2–3 distinct options (`save-reaction-gates.ts:275-300`). The model alone decides whether to ask at all (`gemini.ts:2245`).
5. A tap writes a reflection, `"question [opt1 / opt2]"` → pick, and re-runs derivation with reason `edited` (`routes/inspirations-reaction.ts:68-88`). Extraction reads the bracketed pick as "their nod" (`gemini.ts:306-311`).

**Where it fails the complaints**
- **Missing why.** The four guesses at the why are generated and discarded (`gemini.ts:2299` → not in `save-reactions.ts:135-136`). Even when nothing is asked, the system has already paid for its competing hypotheses about the why, and it throws them away.
- **The hypotheses are conditioned on the wrong context.** "Recent" means the newest 8 saves by time (`save-reactions.ts:58-61`), not the nearest standing signals. So the question cannot ask "another one for *quiet interiors*?" and cannot settle the match-or-mint band, which is where an answer is worth most (research §"One question", Score row).
- **No rate cap, no backoff, no holdout.** Nothing reads `answered_at IS NULL` as a skip. The table schema allows a question on every save (`schema-save-reactions.ts:32-36`). The research's ~1 in 4–5 rate depends on the model choosing to abstain, which the research says models do badly (AbstentionBench).
- **A tap can feed fragmentation.** It triggers a full re-extraction (`reason:"edited"`). The new statement then goes through the normal attach/judge/mint path, so a tap can **mint a sibling** rather than resolve toward the signal the option stood for. Nothing ties the tapped option to a signal ID.

### 2.2 Inspiration → signal

**Current algorithm**
1. Up to 5 earlier captures with cosine ≥ 0.6 are shown as context (`signal-derivation-thresholds.ts:202-221`). Up to 500 existing statements are shown "for phrasing" (`gemini.ts:316-320`).
2. One extraction call returns 0–3 pattern statements, each with a free-text `reason`, a verbatim `quote` and ≤2 related citations. A "bare link with nothing said about it" should yield zero (`gemini.ts:271-358`, `330`).
3. Each statement is embedded, checked against dismissed anchors (≥ 0.86 plus a judge), then matched: identical wording ≥ 0.86 attaches, 0.70–0.86 goes to one judge call with the two nearest targets, and below that it mints (`signal-match-or-mint.ts:209-248`; `signal-derivation-thresholds.ts:41,50`).
4. The judge is told "uncertainty means different", so errors land on the side of minting (`generation.md:308-313`).
5. Promotion happens at 3 distinct original materials, and the DB trigger enforces a hard-coded 3 (`signal-lifecycle.ts:210`; `drizzle/migrations/0094_signal_material_evidence.sql:90`).

**Where it fails**
- **Missing why.** The extraction schema (`gemini.ts:356-395`) has `statement`, `reason`, `quote` and `relatedEvidence`. Reaction type, locus and consequence are absent. Signals therefore form around **subjects**. Two saves about running, one admiring a marathoner's form and one moved by a stranger helping a fallen runner, will match on topic.
- **Slow and sparse promotion, three compounding causes:**
  1. Deliberate mint bias in the judge band (above) turns rewordings into siblings.
  2. The gardener sees those siblings but cannot act (the proposals have no consumer, §0.3).
  3. For the product's core input, a save the heart reacted to without commentary, the prompt's "bare link … zero" rule (`gemini.ts:330`) and the "page text is not their words" framing (`gemini.ts:447`) push toward zero candidates. **Unmeasured:** the zero-candidate rate by save kind is not logged anywhere I found. It is the first thing to measure (P0-6).
- **Counting, not weighting.** A typed voice memo with a reflection counts the same as a re-saved screenshot. That is fine as a floor, but it gives no fast path.

### 2.3 Signal → top of mind

**Current algorithm**
1. Score each standing signal as `0.45·confidence + 0.2·support + 0.2·recency + 0.15·comeback`, damped ×0.4 if disputed (`top-of-mind-synthesis.ts:320-347`).
2. **Up to 3 "recent focus" signals lead, ordered by recency with no diversity check** (`top-of-mind-synthesis.ts:514-519`). Ranked actives fill to 12; emerging signals backfill a cold start; contested partners are pulled in (`chooseSelection`, `:864-901`; `keepContestedTogether`, `:836-854`).
3. The writer reads ≤24 saves plus distant groups, and the first supplied signal **must** be the lead's topic (`gemini.ts:908`). It writes 1–7 entries in two angled drafts (`top-of-mind-harness.ts`).
4. The judge scores **only the lead entry** of each draft (`top-of-mind-synthesis.ts:1619-1621`, `lead: outcome.kept.find(...)`). The reviewer checks each entry **independently** for language, grounding, synthesis and "specific" (`gemini.ts:1432-1447`).
5. Dedupe is normalized exact wording (`top-of-mind-synthesis.ts:1065-1077`). Previous entries are carried forward when the reviewer approves them again (`:1715-1740`).

**Where it fails (collapse and genericness)**
- **Collapse.** Five things can each be redundant, and nothing stops them:
  1. The three leading focuses (recency-ordered, `:514-519`).
  2. Signals 4–12 (score-ordered, no redundancy term).
  3. Entries 2–7, which no judge or reviewer compares with the lead or with each other. The only defense is the prompt line "Combine overlapping signals into one entry" (`gemini.ts:904`).
  4. Carried entries from earlier versions. The writer is shown them (`:1605-1612`), and WAKA's own experiment shows that drives repetition (`board-selection.md:22-31`).
  5. `docs/generation.md:695` claims "Publication review still checks … whether the resulting entries say distinct things". **That claim is false.** Cross-entry coverage exists only in the disabled novelty experiment (`top-of-mind-quality.ts:443-460`, gated by `deps.experimentalNoveltyReview`, `top-of-mind-synthesis.ts:192,1662`).
- **Generic.** "Specific" is a self-assessed boolean from a model that has the typicality bias, with nothing to contrast against (`gemini.ts:1441`). It defines "specific" by concrete nouns, so "physical rituals beyond the screen" passes. It names a concrete-sounding thing and is still a theme anyone in that cohort would get.
- **Missing why.** The writer reads saves and signal statements. It has no reaction or consequence field to say "admired, not practised" and no counterfactual ("raw over polished when the subject is people").

### 2.4 Top of mind → principle

**Current algorithm**
1. Eligibility: ≥3 distinct active signals, at least one top-of-mind appearance, span ≥ 0 days. A first principle can come from 2 signals, or from 1 with a direct quote (`principle-generation.ts:69-81`; `generation.md:1649-1720`).
2. One distill call proposes ≤3 candidates from ≤48 signals plus ≤12 save excerpts, under five tests. The prompt says "Do not invent a trade-off" (`gemini.ts:1654-1716`).
3. A deterministic voice gate requires one ordinary concrete word from the person's own saves, with no dash, stock phrase or self-help line. If every candidate fails, there is one repair call (`principle-quality.ts:154-195`; `principle-generation.ts:661-686`).
4. One grounding call returns a `supported` boolean per candidate and rejects any added "trade-off, cost, requirement" (`gemini.ts:1870-1887, 1928`).
5. A relation judge returns same, independent or conflicting against the standing set. Minted candidates are written `state:"held"` (`principle-generation.ts:765, 821`).

**Where it fails (horoscopes)**
- Every gate tests **agreement**: the cited evidence supports the rule, and the rule reuses a concrete word. None tests **discrimination**: would a stranger's agent decide differently, and does the rule pick a side between two good options? "Choose the long way home when it's quiet" passes the noun gate and still says nothing about what it beats.
- The trade-off ban (`gemini.ts:1703`, `1878`, `1899`) protects "nothing invented", but it also guarantees one-sided principles. The fix is a **grounded** trade-off: the passed-over option has to be visible in the evidence, or be the plain default. It is not removing the ban.
- `held` conflates revealed preference ("turned down the offer") with admiration (twelve saved articles). An agent told to "act as me" from admired saves will act as the person's should-self.

### 2.5 Principle → agent use (MCP and recall)

**Current algorithm**
1. `GET /api/principles.md` returns one deterministic markdown document, rank-ordered, with up to 4 "From these saves" excerpts per principle and contested pairs cross-referenced (`routes/principles.ts:214-268`). MCP `waka_get_principles` serves it.
2. The preamble says principles "constrain and veto; they do not pick answers", that higher rank wins, and that held, aspirational and contested mean what they say (`routes/principles.ts:222-231`).
3. `GET /api/recall?q=` embeds the query and returns ≤8 **signals** by cosine ≥ floor (`routes/recall.ts:48-95`). It returns no principles and no exemplars.
4. Agents are asked to cite principle IDs. Reads are logged in `consultations`.
5. No decision record comes back, so nothing measures prediction.

**Where it fails**
- There is no situation-conditioned retrieval of principles. An agent gets all of them or none, and gets signals (descriptions) when it needs directives.
- "Act as me" and "push me" cannot be told apart (see `held` above).
- Nothing records "situation, options, agent choice, human choice". So the held-out prediction gate and the weekly eval have no probe source.

---

## 3. Ranked change list

The ranking is impact on the founder's four complaints per unit of cost and risk. Every new exported constant in `signal-derivation-thresholds.ts`, `top-of-mind-synthesis.ts`, `top-of-mind-harness.ts`, `top-of-mind-quality.ts` or `principle-generation.ts` **must** get a row in the `docs/generation.md` tuning tables in the same commit, or `generation-doc.test.ts` fails. Constants placed in `save-reactions.ts` or `principle-quality.ts` are outside that lock. Pin those with their own unit tests.

Cost tiers follow `infra/anthropic-model.json`:
- Haiku tier: extract, judge, reflect, support, principle judge.
- Sonnet tier: top-of-mind review, principles.
- Opus tier: synthesize.

Embedding calls are negligible against the $10/month target (`docs/operations/model-routing.md:20`).

### P0: ship first; no migration except where marked

#### P0-1. Restore a redundancy penalty in top-12 selection (MMR on centered signal vectors)
*Fixes: collapse. Migration: no. Model calls: +0 (reads `signal_embeddings` already in the DB).*

- **Where.**
  - `top-of-mind-synthesis.ts`, `selectSignals` (`:375`): after scoring (`:434-470`), load current vectors for the scored IDs. Use the same query and hash validation as `signal-gardener.ts:121-131`, factored into a shared `loadSignalVectors(db, profileId, ids, space)`.
  - Add a pure `rerankForDistinctness(rows, vectors, opts)` and apply it **before** both the focus slice (`:514-519`) and `chooseSelection` (`:526`).
  - In `chooseSelection`, keep `essential` (contested sides) and the two-saves widening exactly as they are.
- **Algorithm (rank-based, per the `board-selection.md` lesson that absolute cosine fails).**
  - Center every vector on the profile mean `μ` of all standing signal vectors (`v' = v − μ`, renormalized). This removes the shared "everything this person saves" direction that pushed Waka's pool to a mean cosine of 0.804.
  - Greedy MMR: at each step pick `argmax λ·q(c) − (1−λ)·max_{s∈S} cos'(c, s)`, where `q = score/100`.
  - A candidate whose centered cosine to an already-selected signal is ≥ the hard bar is skipped, not merely penalized. It still counts toward the two-saves rule.
  - A signal without a current vector gets penalty 0 (the same rule `diversifyRanked` had).
  - Below the minimum pool size, skip centering and use only the attach-level skip on raw cosine.
- **Constants (`top-of-mind-synthesis.ts`)**
  - `SELECTION_MMR_LAMBDA = 0.7`
  - `SELECTION_REDUNDANT_CENTERED_COSINE = 0.6` (hard skip; to be calibrated, see P0-2)
  - `SELECTION_CENTERING_MIN_POOL = 8` (below this, use raw cosine with the hard skip at `SIGNAL_MATCH_MIN_COSINE`)
- **Embedding2 note.** `EMBEDDING_2_CANDIDATE_RULES.reading.cosinePruning:false` (`embedding-policy.ts:18`) says "retuning requires a NEW identity". Ship this as `embedding2.dev-candidates.v2` with `reading.cosinePruning:true`. Do not silently ignore the flag.
- **Doc.** Fix `generation.md:653` ("diverse") and `:693-695` (the false claim about publication review). Delete the orphan comment at `top-of-mind-synthesis.ts:101-111` or reattach it to the new constants.
- **Tests (`top-of-mind-synthesis.test.ts`, pure)**
  - Five candidates with near-identical vectors plus one distant one, all scoring higher than the distant one: the distant one is selected 2nd.
  - Shuffling input order gives the same output.
  - A contested side is never dropped for redundancy.
  - A missing vector is never penalized.
  - Three near-identical recent focuses yield one focus, and the next focus slot goes to a different recent signal.
  - Centering: a pool where all raw cosines are ≈ 0.8 still separates an orthogonal-after-centering pair.

#### P0-2. A distinctness gate on the published board (shadow first, then enforce)
*Fixes: collapse at the interpretation level, which P0-1 cannot see because the writer can merge distinct signals into one theme. Migration: no, for the gate. Model calls: +0 for the centroid check; +≤7 embedding calls per content-changing refresh for the body check.*

- **Where.** `top-of-mind-synthesis.ts`, `refreshTopOfMindForProfile`: after `review()` and its retry (`:1687-1704`) and before the commit transaction (`:1717`). No model call may run under the locks.
- **Two signals per machine entry.**
  1. `entryCentroid` = mean of the cited signals' centered vectors (free).
  2. `entryBody` = embedding of `body + belief`, one call per new machine entry, through the configured embedding client. That needs `reading.queryCalls > 0` in the new Embedding2 candidate policy.
- A pair is redundant when centered `cos(body) ≥ TOP_OF_MIND_REDUNDANT_BODY_COSINE`, **or** when centered `cos(centroid) ≥ TOP_OF_MIND_REDUNDANT_CENTROID_COSINE` and cited-origin Jaccard ≥ `TOP_OF_MIND_REDUNDANT_ORIGIN_JACCARD`.
- **Action.**
  - Keep the earlier entry in reader order (the lead always wins) and drop the later machine entry.
  - Human-touched entries are anchors: never dropped, but a machine entry redundant with one is dropped.
  - Never drop below one machine entry. A shorter board is the intended outcome ("Fewer, sharper entries beat more", `gemini.ts:904`).
  - Do not trigger the repair retry for redundancy: no extra Opus call.
- **Observability.**
  - Log `boardVendi` (Vendi score over centered body vectors, a state for operators, never rendered) and `boardVendiPerEntry`.
  - Warn below `TOP_OF_MIND_VENDI_ALERT_RATIO`.
  - Replace the lexical distinctness metric in the eval tools with the same function.
- **Constants (`top-of-mind-quality.ts`, starting values to calibrate)**
  - `TOP_OF_MIND_REDUNDANT_BODY_COSINE = 0.55` (centered)
  - `TOP_OF_MIND_REDUNDANT_CENTROID_COSINE = 0.6` (centered)
  - `TOP_OF_MIND_REDUNDANT_ORIGIN_JACCARD = 0.5`
  - `TOP_OF_MIND_VENDI_ALERT_RATIO = 0.8`
  - `TOP_OF_MIND_DISTINCTNESS_ENFORCE = 0` (shadow), then flip to 1
- **Calibration gate before enforcing.**
  - Label 50 entry pairs "same idea / different idea". Sources: the eval personas, the historical Waka board in `HANDOFF-ambition-reading.md:177-182`, and the founder's own board.
  - Pick thresholds at precision ≥ 0.9 for "same".
  - The five Waka notes must come out as **one or two** distinct ideas, and a known plural board must not lose an entry.
- **Tests (new `top-of-mind-distinctness.test.ts`, pure)**
  - Five paraphrase bodies (fixture vectors) leave one entry.
  - A human-locked entry is never dropped.
  - Dropping is deterministic.
  - Vendi of k identical vectors is 1, and of k orthogonal vectors is k.
  - With enforce = 0, entries are unchanged and the log is written.

#### P0-3. Persist the why-guesses, and rate-cap the post-save question in code
*Fixes: missing why, and the burden the founder asked to avoid ("dont ask if not high quality"). Migration: **yes**, `0104_save_reaction_readings`. Model calls: +0, because the cap only suppresses an ask the existing call already produced.*

- **Migration 0104.**
  - `save_reactions.readings text[] NOT NULL DEFAULT '{}'`
  - `save_reactions.ask_withheld text NULL CHECK (ask_withheld IN ('daily_cap','weekly_cap','spacing','skip_backoff','burst','holdout'))`
- **Where.**
  - `parseSaveReaction` already returns `readings` (`gemini.ts:2299`). Store them in `writeSaveReaction` (`save-reactions.ts:135`).
  - Add `saveAskAllowance(tx, profileId, inspirationId, now)` in a new `lib/save-reaction-burden.ts`, called inside the write transaction. If it refuses, still store the question and options, set `ask_withheld`, and make `openAsk` (`save-reactions.ts:189-191`) return null when `ask_withheld` is set.
  - Storing the withheld question is what lets the holdout measure "the guess the question would have corrected".
- **Rules**, all computed from existing columns. Define an *issued ask* as `question IS NOT NULL AND ask_withheld IS NULL`, and a *skip* as an issued ask with `answered_at IS NULL` whose row is older than 10 minutes.
  - `SAVE_ASK_MAX_PER_DAY = 2` (rolling 24 h)
  - `SAVE_ASK_MAX_PER_WEEK = 6` (rolling 7 d)
  - `SAVE_ASK_MIN_SAVES_BETWEEN = 3` (at least 3 own saves since the last issued ask; caps the rate at about 1 in 4)
  - `SAVE_ASK_SKIP_STREAK = 2`: after 2 consecutive skips, pause for `SAVE_ASK_BACKOFF_DAYS = 3`, doubling per further skipped streak, capped at `SAVE_ASK_BACKOFF_MAX_DAYS = 21`. An answer resets the streak.
  - `SAVE_ASK_BURST_SAVES = 3` within `SAVE_ASK_BURST_WINDOW_MS = 600_000`: share-sheet or bulk sessions get no ask.
  - `SAVE_ASK_HOLDOUT_SHARE = 0.10`, chosen deterministically by `sha256(inspirationId)`: eligible asks are withheld as `holdout`.
- **Tests**
  - `save-reaction-ask.test.ts`: pure rules over synthetic rows (backoff doubling, holdout determinism, reset on answer).
  - `save-reactions.db.test.ts`: readings persisted; a withheld ask is not returned by `GET /:id/reaction` or `/reactions/unsaid`; a third ask in 24 h is withheld as `daily_cap`.
- **Note.** This satisfies `docs/six-laws.md` Law 10 ("an answer collected is an answer read") for the readings. P1-2 then gives them a reader.

#### P0-4. Rejoin fragmented siblings: a promotion-aware gardener and a real door for the owner
*Fixes: slow and sparse promotion, and collapse at the source. Migration: **yes**, `0105_duplicate_absorb` (enum value). Model calls: ≤ +16 Haiku-tier judge calls per profile per week.*

- **Measure first, in the same PR.**
  - Add `emergingWithSibling` to `GardenPassSummary` (`signal-gardener.ts:76-82`): emerging signals with any standing neighbor at centered cosine ≥ 0.5, or raw ≥ the judge floor.
  - Add `promotionUnlockingPairs`: pairs whose union of distinct origins ≥ `SIGNAL_PROMOTION_MIN_EVIDENCE` while each side alone is below it. Log both.
- **Second scan in `tendSignalGarden`, emerging only.**
  - Scope: pairs where at least one side is `emerging`.
  - Suspect bar: `GARDENER_EMERGING_SUSPECT_MIN_COSINE = 0.7` (native; the judge floor), with an Embedding2 equivalent in the v2 candidate policy.
  - Order: promotion-unlocking pairs first, then by cosine.
  - Budget: `GARDENER_MAX_EMERGING_JUDGED_PAIRS = 16`, on top of the existing 8.
  - Same judge (`judgeSignalMatch`), same record-before-act transaction.
- **Machine absorb, only where WAKA already rewrites without asking.**
  - Condition: the judge says `same`, **both** sides satisfy the existing `canRestate` predicate (emerging, unlocked, not withdrawn, not cited in any reading; `signal-match-or-mint.ts:193-195`), and neither has a `feedback` row.
  - Action: the gardener resolves the proposal itself with `resolved_by='absorbed'` (new enum value). It reuses the merge path in `resolveSignalDuplicate` (`signal-gardener.ts:247+`): the survivor is the elder, the other side retires with its evidence links kept, and the survivor's lifecycle refreshes, which can promote it.
  - Why this does not break "the world never moves unless the user moved it": these drafts are exactly the rows `restateSignal` already rewrites silently on confirmation. Absorbing a duplicate draft is the same class of act. Everything else stays a proposal.
- **The owner's door.** Add the unresolved proposals to the review sitting as a card, between relevance checks and unanswered signals (`routes/claims.ts` queue, `ClaimSlip`).
  - The card shows both statements and offers **Same thing** (merge) / **Different** (keep apart). This follows Law 11: the controls answer the statement.
  - Without this, every non-draft proposal is dead data.
- **Constants (`signal-derivation-thresholds.ts`)**
  - `GARDENER_EMERGING_SUSPECT_MIN_COSINE = 0.7`
  - `GARDENER_MAX_EMERGING_JUDGED_PAIRS = 16`
- **Tests (`signal-gardener.db.test.ts`)**
  - An emerging pair at 0.75 is judged, where today it is skipped.
  - A promotion-unlocking pair is judged before a higher-cosine non-unlocking pair.
  - Two unlocked, uncited, feedback-free drafts judged `same` are absorbed: the survivor ends `active` when the union reaches 3, and the absorbed side is `retired` with its evidence links kept.
  - A pair where either side is locked, cited or has feedback stays a proposal.
  - `kept_apart` is never re-judged.
  - The claims queue returns a duplicate card and resolving it merges.

#### P0-5. Stop principles from being one-sided: a grounded trade-off form
*Fixes: horoscope principles. Migration: no. Model calls: +0 (the existing repair call carries the new refusal).*

- **Where.**
  - `PRINCIPLE_DISTILL_SYSTEM_INSTRUCTION` (`gemini.ts:1654-1716`). Replace "Do not invent a trade-off or requirement absent from those signals" with:
    > State what this rule beats. Name the option it is chosen over: something visible in the cited saves (what they passed over, turned down, or chose against), or, only when none is visible, the default most people take in that situation. Write it as 'X over Y' or 'before X, Y'. Never invent a cost, exception or motive.
  - Distill schema: add required `over` (string ≤ 80) and optional `unless` (string ≤ 80, only when a cited save shows the exception).
  - Grounding (`gemini.ts:1870-1887`): replace the blanket trade-off rejection with "the passed-over option must be visible in a cited save or be the plain default; reject an invented cost, exception or motive".
  - `principle-quality.ts`: new reason `no_alternative` in `principleVoiceIssue`. It requires a non-empty `over`, a contrast marker in the statement (EN: `over|rather than|instead of|before`; KO: `보다|대신|말고|먼저`), and `over` not just the negation of the preferred option. Bump `PRINCIPLE_GATE_VERSION` to `principle-voice-v3`.
  - Update the `principles.md` preamble (`routes/principles.ts:222-223`): principles now pick a side when both options are in play, and still veto.
- **Tests**
  - `principle-quality.test.ts`: "Prefer the stairs" fails with `no_alternative`; "Take the stairs over the lift when the meeting can wait" passes; KO equivalents behave the same.
  - `gemini-principles.test.ts`: the schema requires `over`, and the prompt no longer contains "Do not invent a trade-off".
  - `principle-generation.test.ts`: the repair note for `no_alternative` names only the candidate number and a controlled instruction.

#### P0-6. Measure what the complaints are about (logging only)
*Migration: no. Model calls: +0.*

- In `describeSignalDerivation` (`signal-derivation.ts:617`), log the save kind (typed, link with words, link without words, image, voice, answered reflection) next to statements returned, matched, minted and promoted. This gives the zero-candidate rate per kind. If saves without the person's words are mostly zero, that is the main promotion bottleneck, and P1-1 addresses it.
- In the gardener summary, log the sibling share (P0-4).
- In the top-of-mind publication assessment (`top-of-mind-synthesis.ts:1707-1715`), log `boardVendi` (P0-2).
- Tests: log-shape tests next to the existing `[top-of-mind] publication assessment` assertions.

### P1: next; each needs P0 to measure it

#### P1-1. Record the why at extraction: a reaction-and-ladder extraction
*Fixes: missing why; generic themes. Migration: **yes**, `0106_evidence_why`. Model calls: +0; the same extraction call carries about 80 more output tokens.*

- **Migration 0106.** Add `signal_evidence` columns:
  - `reaction_family text`, with a CHECK over: `interest, kept_confusion, awe, beauty, moved, elevation, admiration, benign_envy, recognition, longing, ought, feared, null`
  - `excellence_locus text` (`person|bond|scale|idea|craft`)
  - `self_guide text` (`actual|ideal|ought|feared`)
  - `consequence text` (≤ 120 characters, the "what more of this would give you" rung)
  - `why_source text` (`inferred|tap|own`)

  These are hidden coordinates. They must never render as labels (Schwartz caution, research §"why").
- **Where.**
  - Add the fields per statement to `signalExtractionResponseSchema` (`gemini.ts:356-395`), and add one rule paragraph to `SIGNAL_EXTRACTION_SYSTEM_INSTRUCTION`. The prompt states that `consequence` stays null unless the save or a reflection supports it, and that a value rung is never written.
  - Carry the fields through `ResolvedCandidate` (`signal-match-or-mint.ts:96-114`) into the evidence insert (`:633-666`).
- **The no-words save.** Allow a statement that names the reaction to the thing itself ("You keep stopping at hand-built furniture") when the save is a link or image without words, and quote nothing. Today's "bare link → zero" rule (`gemini.ts:330`) would refuse it. Gate on P0-6 data: change it only if the zero-candidate rate for wordless saves is material, say above 50%.
- **Tap answers.** When `/reaction/answer` writes the reflection, also set `why_source='tap'` on the re-derived evidence for that inspiration. Treat it as a weak signal: it never changes promotion on its own.
- **Use.** Pass the dominant `reaction_family` of each target signal to `judgeSignalMatch`, and add one line to the judge prompt: "same subject for a different reason (admired vs moved) is independent." The writer receives each signal's dominant family and consequence, so it can say *why*.
- **Tests**
  - `gemini.test.ts`: the schema has the fields and the parser rejects values outside the enum.
  - `signal-derivation.test.ts`: fields persist and a null consequence stays null.
  - Judge prompt fixture: different families come back `independent`.
  - Also label 50 real saves by hand and report the extractor's agreement per field before the writer uses them (research: no prior validation exists).

#### P1-2. Condition the post-save question on the nearest signals, and let a tap settle match-or-mint
*Fixes: missing why; slow promotion. Migration: no (uses 0104). Model calls: +0 LLM; the capture embedding is shared with derivation through `ensureInspirationEmbedding`, which is cached by input hash.*

- In `loadSaveReactionInput` (`save-reactions.ts:46-80`), call `ensureInspirationEmbedding` for the save and add the **3 nearest standing signals** by cosine (with ID, statement and band) to `SaveReactionInput`.
- Prompt: readings may be "more of <signal statement>". When the top signal sits in the judge band, the question becomes "Another one for *<signal>*?" with options *Yes* / *Different thing*.
- Store which signal each option stood for in the stored options. The options text stays unchanged; add `option_signal_ids uuid[]`, or reuse 0104 and widen it to include this column.
- On a tap of a signal-backed option, `/reaction/answer` records an attach intent. `deriveSignalsForInspiration` then treats that signal as the chosen target for that candidate, so it skips the band judge and attaches. It never promotes by itself: the existing guard still counts distinct originals.
- Abstain deterministically, with no ask, when the top signal is ≥ `SIGNAL_MATCH_MIN_COSINE` (already clearly the same thing).
- Tests: a tap on "Another one for X?" yields evidence on X with no new signal; the abstain rule holds.

#### P1-3. Anti-horoscope battery folded into principle grounding (population swap and default-agent check)
*Fixes: horoscope principles. Migration: no. Model calls: +0; about 1.5k more input tokens on the existing grounding call.*

- New checked-in `packages/api/src/lib/principle-decoys.ts`: about 30 EN and 30 KO generic principles in the new trade-off form ("Ship small over polishing in private", "Protect mornings for deep work over meetings"), written by hand. **Never use another profile's principles as decoys.** That would send one person's memory into another person's prompt.
- In `buildPrincipleGroundingRequest` (`gemini.ts:1921+`), render each candidate shuffled among 3 decoys. The deterministic choice is decoys nearest in topic by lexical overlap with the candidate (no embedding needed), with a seeded shuffle.
- Add two fields per candidate to the response schema:
  - `discriminates`: "given only these cited saves, which of the four rules would most change what this person does next?" The candidate passes when it is chosen.
  - `default`: "would a capable assistant with no knowledge of this person already act this way?"
- Keep a candidate only when `supported ∧ discriminates ∧ ¬default`. Failed candidates are dropped and counted in the existing assessment log as `notDiscriminative` and `defaultBehavior`.
- Constant (`principle-generation.ts`): `PRINCIPLE_DECOYS_PER_CANDIDATE = 3`. Add it to the generation.md Layer 4 table.
- Tests (`gemini-principles.test.ts` and `principle-generation.test.ts`):
  - The decoy order is deterministic per input hash.
  - A candidate the fake model marks `default:true` is dropped.
  - The rendered grounding context contains no text from another profile; assert it is built only from `principle-decoys.ts` plus own material.

#### P1-4. Tighten "held"; separate act-as-me from push-me
*Fixes: agents deciding like the should-self. Migration: no now (P1-1 later refines it).*

- At mint (`principle-generation.ts:815-825`), set `state:'held'` only if at least one cited signal has evidence with `quote_source='own'` from a direct inspiration, meaning the person's own words. Otherwise set `aspirational`.
- After P1-1 lands, also require `self_guide='actual'` on one of those rows.
- `promoteIfDemonstrated` (`:909`) already moves aspirational to held when the evidence qualifies. Keep that path.
- Preamble (`routes/principles.ts:226-228`):
  > held = this person has chosen this way; use it to act as them. aspirational = what they keep reaching for; use it when asked to push them, never to impersonate them.
- Tests: a principle whose every evidence row is a link without own words mints `aspirational`; one own-words row mints `held`; `principles.md` golden updated.

#### P1-5. Situation-conditioned retrieval for agents: principles plus exemplars on recall
*Fixes: generic agent behavior. Migration: no. Model calls: +0; the query embedding is already spent.*

- Extend `GET /api/recall` (`routes/recall.ts`). Rank principles by the maximum cosine between the query and their cited signals' vectors, then attach the top `RECALL_EXEMPLAR_LIMIT = 3` inspirations by inspiration-embedding cosine, deduplicated by material fingerprint.
- Return `{signals, principles:[{id, statement, state, over?}], exemplars:[{id, savedOn, excerpt}]}`.
- MCP `waka_recall` passes this through. That requires an MCP package release, outside this repo.
- Constant (`signal-derivation-thresholds.ts`): `RECALL_EXEMPLAR_LIMIT = 3`, with a generation.md row.
- Test (`routes/recall` db test): a query near a principle's cited signal returns that principle first, and an excerpt of a memory-excluded save is never returned.

#### P1-6. Persist "why it surfaced" and "what happened to this save"
*Purpose: the design moments in §4. Migration: **yes** for `top_of_minds.surfaced jsonb` (`0107_reading_surfaced`); **no** for the save outcome, which uses the existing `inspiration_processing.result jsonb`.*

- `surfaced` is computed today and only logged (`top-of-mind-synthesis.ts:1707-1715`). Store it on the version row: angle, revised flag, lead save IDs, and whether a distant group was used. Store no wording.
- Put `matchedSignalIds`, `mintedSignalIds` and `promotedSignalIds` (`signal-derivation.ts:135-145`) into the processing receipt's `result`. They are computed and then dropped today.
- Tests: the processing receipt carries `promotedSignalIds` when the third origin lands, and the surfaced row is written in the same transaction as the version.

#### P1-7. Blind one draft to the old board (eval-gated)
*Fixes: self-exemplar collapse. Migration: no. Model calls: +0.*

- The cross-context draft stops receiving `currentEntries` (`top-of-mind-synthesis.ts:1605-1612`). The change draft keeps it, because it needs the old board to say what moved.
- Gate: on the eval personas, `boardVendi` (P0-2) does not drop and the judge totals do not drop.

### P2: larger, or needing weeks of data

| # | Change | Fixes | Migration | Model-call impact |
|---|---|---|---|---|
| P2-1 | **Weighted promotion.** Each evidence weight = intensity (own words 1.0, a voice memo or reflection 1.2, a tap 0.3, a wordless save 0.5) × spread (new week or medium ×1.2) × fit (schema-consistent ×1.2). Promote when the weight sum ≥ `SIGNAL_PROMOTION_MIN_WEIGHT = 3.0` with at least `SIGNAL_PROMOTION_MIN_ORIGINS = 2` distinct origins. Requires replacing the hard-coded `n<3` in the DB trigger (`0094…sql:90`) | Slow promotion | **yes** (trigger rewrite) | +0 |
| P2-2 | **Contrastive specificity for top-of-mind entries.** Replace the reviewer's self-assessed `specific` (`gemini.ts:1441`) with a decoy-matching question: the entry is shown with 3 decoy entries from a checked-in bank, and the reviewer must match it to the cited saves. Also add a deterministic distance to a bank of generic themes (embedding the bank once per space, cached) | Generic | yes (bank vector cache table) | +0 calls (folded into the review); +~1 embedding per new entry (shared with P0-2) |
| P2-3 | **Over-generate, then select.** The writer returns 10–12 candidate entries; MMR/DPP over quality × centered body distance chooses ≤7 (the editor pattern in `board-selection.md`) | Collapse; generic | no | +1 Opus-tier output budget (larger completion), plus ~12 embeddings |
| P2-4 | **Held-out prediction gate** for principles, offline first in `tools/eval`, with arms R / T / P / P+R / B / D as in the research. Needs probe capture: a `waka_record_decision` MCP tool (situation, options, choice) | Horoscope; "decides like me" | yes (`decision_probes` table) | about 6 arms × probes per week, Haiku tier, offline |
| P2-5 | **"Unless" resolution rule** on contested principle pairs, written by the owner | Agent executor disagreement | yes (`principles.unless`) | +0 |
| P2-6 | **Structured `over` / `unless` columns** on principles, replacing parsing of the statement | Agent use | yes | +0 |

### Cost and migration summary

| Change | Migration | Extra LLM calls | Extra embeddings |
|---|---|---|---|
| P0-1 MMR selection | no (new Embedding2 policy identity) | 0 | 0 |
| P0-2 board gate | no | 0 | ≤7 per content-changing refresh |
| P0-3 readings and ask cap | **0104** | 0 (may reduce downstream work by asking less) | 0 |
| P0-4 gardener and absorb | **0105** (enum) | ≤16 Haiku-tier per profile per week | 0 |
| P0-5 trade-off form | no | 0 (existing repair) | 0 |
| P0-6 measurement | no | 0 | 0 |
| P1-1 why fields | **0106** | 0 (+~80 output tokens per extraction) | 0 |
| P1-2 nearest-signal question | no (0104 widened) | 0 | 0 net (shared cache) |
| P1-3 decoy battery | no | 0 (+~1.5k input tokens per grounding) | 0 |
| P1-4 held tightening | no | 0 | 0 |
| P1-5 recall plus principles | no | 0 | 0 |
| P1-6 surfaced and outcome | **0107** (surfaced only) | 0 | 0 |

The only P0/P1 item that adds calls is the gardener. At 16 judge calls per active profile per week on the Haiku tier, it is the cheapest lever against slow promotion in this list.

---

## 4. What to compute so the design can make the key moments land

Founder laws apply to everything below:
- Light is the only meaning channel.
- States render, numerals never.
- The world moves only when the user moved it.
- Fading never deletes.

So each item is a **state** the API exposes. None is a number. Each is something the creature can say truthfully because a row backs it.

| Moment | Compute (and where) | What it lets the creature truthfully say or do |
|---|---|---|
| **Right after a save (≤3 s)** | Already: the line plus anchor. Add `echo` from P1-2: nearest standing signal and band (`same` ≥ attach bar, `near` in the judge band, `new` below), computed in the reaction job from the capture vector | "This sits with *quiet interiors*" (same); "Close to *quiet interiors*. Same thing?" (near: this is the ask); a new-thing glow (new). Light: `echo` maps to brightness of the matching star; `new` lights a fresh point |
| **When derivation finishes (seconds to minutes)** | `outcome` on the processing receipt (P1-6): `joined(signalId)` / `new(signalId)` / `promoted(signalId)` / `nothing` | The **promotion moment** is the one the founder is missing: "that makes it a pattern." It may be said only from `promotedSignalIds`, never inferred. `nothing` stays silent; the save is still kept |
| **The reaction's why** | The stored `readings` (P0-3), and the `reaction_family` (P1-1) for this save | Light can differ by family: awe, admiration and moved have different light grammars. The creature never names the family (no labels), but expresses it |
| **After a tap** | The tapped option's `signal_id` and the resulting `outcome` | "Kept with *quiet interiors*." That is true only after the attach commits. Before then the bubble just closes |
| **Return visit** | Since `sessions.lastSeenAt`, three bounded lists, all from existing rows: `promotedSince` (from receipts), `returned` (signals whose `computeComebackBonus > 0` now and was 0 at last seen), `quieting` (signals whose selection recency crossed one half-life, 30 d, since last seen and are still standing) | "*X* came back", "*Y* became a pattern", "*Z* has gone quiet" (said as dimming, never deletion). The weather (`the-weather.ts`) has no promotion or comeback sentences today. Add them as views over these lists, each with its own row-backed test, as in `the-weather.db.test.ts` |
| **A top of mind first forms** | Version `reason='initial'` plus `surfaced` (P1-6): the lead's save IDs, whether it came from a distant group, and the time shape of the cited signals (`describeTimeShape`, already computed) | Animate the cited saves converging into one light, then reveal the sentence (seeing first, telling second). "These were months apart" is allowed only when `describeTimeShape` says so, and only in words |
| **The board changes** | A diff between versions by **meaning**, not wording: an entry is `kept`, `sharpened` (centered body cosine to its predecessor ≥ the P0-2 bar) or `new` / `left`. Needs the body vectors from P0-2; store them if P2-2 lands | Only `new` and `left` entries move. A sharpened entry changes its words in place, with no motion (motion explains, never decorates) |
| **Sibling found (P0-4)** | An unresolved `signal_duplicates` row | The review card: two lights drawn toward each other. **Same thing** merges them (they fuse); **Different** pushes them apart (they settle). Absorbed drafts fuse with no card, because they were never shown as separate |
| **Principle forms** | The cited saves (already in `principles.md`), plus `over` from P0-5, plus `held` or `aspirational` from P1-4 | "You keep choosing *X* over *Y*." Aspirational principles get a distinct light treatment ("what you reach for"), never presented as who they are |

The design should not compute or show any of these:
- confidence numbers, sibling counts, Vendi or ask-rate figures;
- reaction-family names or value labels;
- "you value…" statements;
- anything about another profile.

---

## 5. Order of work

Done units of work, in order:
1. **P0-6**: measure; ships in a day.
2. **P0-1**: restore MMR; this is a regression fix.
3. **P0-2** in shadow mode, plus the 50-pair calibration.
4. **P0-4**: gardener and review card.
5. **P0-3**: migration 0104.
6. **P0-5**: principle trade-off form.
7. Enforce P0-2.
8. P1-2.
9. P1-1, gated on P0-6 showing what wordless saves yield.
10. P1-3 through P1-7.
11. P2 as data accrues.

Each step that adds a constant updates `docs/generation.md` in the same commit (drift lock). The two false doc claims (`generation.md:653`, `:693-695`) are corrected with P0-1.

## 6. Things not to do

- Do not fix collapse by showing the writer the existing board and telling it not to repeat itself. WAKA tested this, and it tripled the duplicates (`board-selection.md:22-31`).
- Do not gate on raw absolute cosine. Center on the profile mean, or rank.
- Do not use other people's principles or entries as decoys. Use the checked-in banks only.
- Do not let a tap, a reaction family or a weighted sum promote a signal without distinct original saves. The floor of two distinct origins stays in the DB guard.
- Do not let the model decide whether to ask in place of the code-level cap. The prompt's abstention is a suggestion; the cap is the rule.
