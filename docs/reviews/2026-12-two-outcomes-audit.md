# The two outcomes the January cohort depends on: an audit

2026-12-23. Goal `docs/goals/the-week-comes-home.md`, plan
`docs/plans/2026-12-23-the-week-comes-home-plan.md`.

**Scope.** I traced the code on `dev` (e8283da2) plus the open stack: B
#664, C #665, D #668, E #669 and F #670. F sits on E, which sits on D and C.
Line numbers are from `goal/the-week-comes-home-f` (cf6498e2) unless a
branch is named.

**How it was done.** Three independent traces read the code and measured
it. One was a 150-student fixture through the real `readWhoElse` and
`proposePods`. One was the reading eval in fake mode for every persona. One
was a 52-person pretend cohort (`pnpm eval:cohort`, Part 2's tool), run
twice with the same result.

**Limits.**
- No model was called.
- No phone was used. Every tap count is read from code.
- **The fixtures and the fake client are a guide, not proof.** The real
  checks are the five Korean-speaking students on January 10 and the cohort
  itself.

**The two outcomes.**
1. *WAKA really learns what each student wants, from what they save.* Of
   students who kept 8 or more things in the week, True or Partly on their
   week's reading at least 60%, and Not true at most 20%.
2. *The people WAKA connects really click.* Of suggested in-person meetings
   that happened, the share where both people pressed "keep talking". The
   bar is proposed below.

---

## The short answer

Neither outcome can be measured today, and both would fail if the week ran
now.

- **Outcome 1: the thing the measure asks about does not exist.** The week
  reading (plan F2) and tonight's line (F1) were never built. /week shows
  one entry of the general, whole-history top of mind, without the saves
  it rests on. That entry is written from about three or four of the
  student's saves, whatever they kept. The answer to it is stored, but it
  cannot be counted per cohort.
- **Outcome 2: what "connects" people today is the alphabet.**
  - Who else kept this names anyone who kept *anything* under the same
    talk. Since everyone attends every talk, that is 82 to 101 of 149
    classmates per save.
  - It then shows the eight whose names sort first in Korean order.
  - On a 150-student fixture, 119 students were never named to anyone. The
    ten 강, 권 and 김 names took 80% of all namings. Four of 52 students
    with Latin names were ever shown.
  - Precision was 3.2% against a chance level of 3.4%.
  - The in-person meeting, "keep talking / not now" and the mutual yes that
    should feed pods do not exist at all.

The privacy floor holds. All 15 queries that read another person's save
data start from `group_inspirations` or from the caller's own rows (table in
O2·6).

---

## Outcome 1: WAKA learns what each student wants

### O1·1 Capture on a phone

| Step | Exists | Missing | Fails if |
| --- | --- | --- | --- |
| Getting to /week | `JoinCohort.tsx:77` links to /week once, after joining | The installed app opens at `start_url: "/"` (`manifest.webmanifest:6`, `.ko` too). Home has no way to /week. A student who joined by link and has no general onboarding is sent to onboarding by `RequireAuth.tsx:96` from `/` | A student reopens WAKA from the icon on day 2 and never finds the week again. Every timing below assumes they are already on /week; Gate E used `page.goto('/week')` |
| Seat load | `Week.tsx` caches the seat and falls back to it on a network error (E audit fix) | No timeout on the seat and moments fetches (`lib/api/cohorts.ts:27-34`) | Hall wifi that is up with no internet: the fetch hangs until the OS gives up, and the page stays blank |
| (a) Screenshot | `week-outbox.ts` `splitWeekPress`, one save per picture | No share-sheet path on iOS: `share_target` is GET title/text/url only (`manifest.webmanifest:15-19`). G2 Shortcut not built | **4 taps** on iPhone (Photos, pick, Add, Save); the goal says 2 |
| (b) Typed line | Outbox; offline arrival measured at 53–55 ms after `online` | iOS does not raise the keyboard on focus at load | 3 taps plus typing. The caret lands in the talk's note, so the main Save stays disabled until the student finds the right field |
| (c) Marked note line | `MomentNote.tsx` serialized writes; marks queued in `weekNoteMarks:<moment>` | Queued marks are resent only by that talk's mounted note, never by `WeekOutboxFlush`. A mark gets no creature line (no `enqueueSaveReaction` in `moment-notes.ts`) | Offline marks on a talk the student does not reopen are never sent |
| Offline at cold open | — | No service worker | /week cannot open offline at all |
| Timings | Gate E: typing 418–446 ms, screenshot 102–210 ms, ten screenshots 455–718 ms | — | These are software latency on localhost with a 3-pixel PNG and Playwright typing. They are not phone numbers. E5 on the founder's iPhone at venue-like wifi is the real check |

### O1·2 Readability: what text reaches the reader

| Save | What reaches the reader | Fails if |
| --- | --- | --- |
| Screenshot | Vision transcription, verbatim: Korean, English and mixed all kept. Plus one scene sentence, in English even for Korean users (`image-description.ts`) | No OpenRouter key on the route, an image over 8 MB (the client allows 25 MB), an unsupported type or a refusal. Then an image-only save reaches the reader with **no text**, and nothing says so |
| Photo of a slide | Same path as a screenshot | Same |
| Link | On Home, a link attachment is fetched for title and excerpt (`Home.tsx:5993`) | **On /week the outbox never makes a link attachment** (`week-outbox.ts:130-133` sends only image and audio). The reader sees a bare URL, and who else's same-link match never fires. Instagram, YouTube and X often answer with no body (`page_silent`) even from Home |
| Voice note | Transcription through one provider, up to 300 s, language switches kept | Over 300 s or 12 MB, or no provider: no text |
| Marked line | The line's text; a mark with only a time is an empty save | — |
| Any of the above | — | The talk a save came from never reaches the reader, so a speaker's line the student marked reads as the student's own view |

"Share of saves WAKA could read" is countable from
`attachments.enrichment_status` and non-empty `inspirations.text`, but no
script counts it.

### O1·3 The reader

| Thing | Exists | Built from | Fails if |
| --- | --- | --- | --- |
| Tonight's line (F1) | **No** (`BackToYou.tsx:10` says so) | — | — |
| The week reading (F2, goal Phase 8) | **No** | — | The measure asks students to judge "their week's reading". /week instead shows the first unanswered entry of the *general* top of mind (`BackToYou.tsx:38-41`), without its saves; the goal and plan require them |
| Top of mind | Yes | ≤12 **signals**, `active` or `emerging` (`top-of-mind-synthesis.ts:118,465`). With no active signals, a new account backfills up to 3 emerging ones (`:399,971`), plus emerging with 2 evidence and one widening slot (`:593,973-1000`) | It does **not** need `active`. But 93–98% of live signals rest on one save, and live runs leave 0 active after 15–25 saves (`signals-that-gather.md`; `work/context-eval/`, Dec 10–11). So the reading is written from about 3–4 saves of a week of 8–20 |
| Publication gate | Yes | ≥2 save origins and ≥2 sittings 12 h apart (`top-of-mind-synthesis.ts:1518-1524`, `top-of-mind-quality.ts:339`) | Three talks on one day are one sitting, so day 1 gives nothing |
| `weekly-line.ts` | Yes, on Home | The lead top-of-mind entry, offered only if it moved in 7 days and rests on 2 of the week's saves 12 h apart | It is not a week reading, and /week does not show it |
| Hunch | Yes, from 1 save, reads save material directly (`hunches.ts:25,94`) | The newest 10 saves | Shown only on Home, only while no reading is live, and enqueued only for app saves with text |
| Save reaction | Yes, seconds after a save | One save, plus links to the last 8 | It is about the save, not the student |

### O1·4 Korean

- **There is no Korean-versus-English reading number, live or fake.** The
  only live record is an 8-persona total from about 2026-11-28 (mean 7.1,
  then 9.1 after #548; `wow-insights.md:14-22`), with no language split.
  The report has a locale column but never groups by it
  (`wow-report.ts:100-134`).
- **Fake run today** (`pnpm eval:wow`, 0 model calls; plumbing, not
  quality). The fixtures have three Korean personas, not two.

  | | Korean (jiho, hana, seoyeon) | English (maren, daniel, teo, ines, rafa) |
  | --- | --- | --- |
  | Mean total /12 | 5.00 (jiho 4.5, hana 5.5, seoyeon 5.0) | 5.90 |
  | Specific | 0.83 | 1.00 |
  | Evidenced | 0.83 | 1.40 |
  | Recall of the hidden truth | 0.25 | 0.05 |

  The Korean recall lead is an artefact of the judge, explained below.
- **The lexical judge is biased against Korean** (`top-of-mind-quality.ts:278-299`):
  - Particles stay on the word, and the Hangul "stem" is the first two
    syllables. So 숨을 and 숨이 never match, one-syllable nouns are
    dropped, and 회사에서 matches 회사원.
  - Korean truth markers over-match: 재 hits 재미, 손 hits 손님.
  - English markers under five letters under-match: "slowly" misses
    "slow".
  - The invented-name check sees Latin letters only
    (`wow-judge.ts:186-193,435`). A reading that names a classmate in
    Hangul is never flagged.
  - A reading in a different script from its saves scores specific 0, which
    matters for students who mix languages.
- **Fake mode promotes signals; live does not.** Fake reaches active in 7 of
  8 personas, live in almost none. A fake run cannot reveal a reader that
  silently depends on promotion.
- A live run of seoyeon, jiho and two English personas is estimated at about
  210 calls and $1.30. It was not run: it waits for the founder's budget
  numbers.

### O1·5 Speed

| First sentence | Saves | Condition |
| --- | --- | --- |
| Save reaction (about the save) | 1 | seconds |
| Hunch (about the person) | 1 with text | only on Home |
| Top of mind on /week | **2** | each yields a signal, in 2 sittings 12 h apart, and passes the reviewer: **day 2 at the earliest** |
| Tonight's line | — | not built |

The reading eval never measures saves-to-first-sentence. It writes the hunch
at exactly 3 saves and the reading after the last save
(`tools/eval/pipeline.ts:42,154,171`).

### O1·6 The answer

| Part | Exists | Missing | Fails if |
| --- | --- | --- | --- |
| True / Partly / Not true | `feedback.value` (`schema-feedback.ts:36-76`), written from /week | Nothing marks which entry was "the week's reading", because none is | A student answers several entries, or a second device re-asks (the "answered" memory is per-device localStorage, `BackToYou.tsx:24-27`). Rows are append-only |
| Knew / new | `feedback.novelty` (D #668, migration 0112), both languages | `seen-evaluation.ts` on this stack prints a placeholder for novelty | — |
| Per cohort, among ≥8 saves | — | No cohort column; `cohort-baseline.ts` (B #664) has no verdict or novelty count, no ≥8-saves filter, and no `--after` (plan §10 names it) | The measure cannot be read without a hand-written query |
| ≥8 saves | Countable | — | One press of 10 screenshots is 10 saves, and a time-only mark is an empty save. Both inflate "kept 8" and saves per day |

---

## Outcome 2: the people WAKA connects click

### O2·1 What who else kept this matches on

`who-else.ts:56-134`. A classmate is named for:
- (1) any save under **the same talk**, or
- (2) the same link, or
- (3) only if (1) and (2) left room under the cap of 8, nearness in
  meaning among the newest 400 cohort saves.

**Measured, 150 students, 9 talks, 25 hidden groups of 6, 1,443 saves:**

| Measure | Value |
| --- | --- |
| Classmates matching a save under a talk, before the cap | min 82, median 88, max 101 of 149 |
| Names returned per save under a talk | always 8; the meaning check never ran |
| Names from the asker's own group | **3.2%** (chance 3.4%) |
| Students never named to anyone, of 150 | **119** |
| Share of 10,456 namings taken by the 10 most-named | **80%** (the top name 1,291 times) |
| Students with a Latin-script name ever named, of 52 | **4** |
| Students who ever saw a classmate from their own group | 45% (37% of those with 1–3 saves) |

**Why: the names are sorted in Korean order *then* cut to eight**
(`who-else.ts:133`). The same eight are everyone's eight, and Hangul sorts
before Latin.

The 52-person pretend cohort agrees: 6.9% precision; 35 of 52 never shown
to anyone, one shown to 51.

### O2·2 Rare above common

**Nowhere.**
- Who else is a yes or no match.
- The pod former's talk overlap is plain Jaccard (`pod-former.ts:52-56`).
  Its centroid is not centred on the cohort mean (`pods.ts:106-112`), so
  what everyone shares pulls everyone together.
- A talk's own shared link (the slides URL) would count as a "same thing"
  for everyone (`who-else.ts:87-91`).

### O2·3 Meetings during the week

**Missing.** There is no suggestion to meet, no "keep talking / not now",
no "we met" press, and no mutual yes in pod formation. The outcome's
primary measure cannot be collected.

A pattern to reuse exists: `introductions.ts:34-43` already implements
"nothing one-sided" and "a decline looks exactly like silence", with a test
at `introductions.db.test.ts:557`.

### O2·4 Coverage

Every student is named somewhere, and 100% would look fine on a dashboard,
but the names are an alphabet artefact (O2·1). No pass guarantees each
student one scored suggestion, and none limits how often one person is
suggested.

### O2·5 Pods

| Part | Exists | Fails if |
| --- | --- | --- |
| Inputs | Opt-in, the talks kept (Jaccard), centroid of cohort-visible vectors, city +0.15 (`pod-former.ts`) | **Talk overlap alone gives purity 0.24, which is chance.** As built, purity was 0.61 on the 150-student fixture and 38.1% on the 52-person cohort, because talk overlap takes half the weight. With no vectors the centroid is null and pods are by chance |
| Sizes | 4–6 from the former; an organizer edit allows 2–8 | — |
| City | +0.15 | — |
| The one-line why | Written by the organizer. `introduction-leak-check.ts` is not wired | Only matters once ruling 4 allows a model line |
| Organizer review | `/cohort-console` | The organizer sees a count of saves per member, not the shared talks or words. The review is blind, so a rubber stamp is likely |
| The pod's first thing to make | **Not built** (F5) | "Pods that met twice" and "made something together" cannot be counted |

### O2·6 Privacy: every read of another person's save data

| # | Where | Scope proof | Verdict |
| --- | --- | --- | --- |
| 1 | `who-else.ts:60-74` | `group_inspirations` joined on the asker's own placement in a `kind='cohort'` group; other account; named | OK |
| 2 | `who-else.ts:87-91` links | attachments of rows from #1 only | OK |
| 3 | `who-else.ts:109-121` vectors | candidates from #1; `personal` scope; only names returned | OK |
| 4 | `cohorts.ts:253-266` `readCohortField` | `group_inspirations` of this cohort and talk | OK |
| 5 | `cohort-place.ts:45-51` marks | `profile_id = me` | own only |
| 6 | `cohort-place.ts:53-54` | through #1–#4 | OK |
| 7 | `pods.ts` `proposePods` placements | `group_inspirations WHERE group_id = cohort AND profile_id IN opt-ins` | OK |
| 8 | `pods.ts` vectors | joined through `group_inspirations` of the cohort | OK |
| 9 | `pods.ts` `listPodProposals` | `group_inspirations` of the cohort, members only, ids only | OK |
| 10 | `cohorts.ts:154-156` roster | counts only | OK |
| 11 | roster, people, pod standing | `group_members` / `pod_opt_ins` | no save data |
| 12 | `moment-notes.ts:104-105` | reads by inspiration id **without** `profile_id = me`; today the id comes from the caller's own row | OK today; add the filter |
| 13 | `profile-export.ts:279` | `profile_id = me` | own only |
| 14 | `introductions.ts` (outside cohorts) | consent rows and signal scope | outside |
| 15 | public profiles | public flags | outside |

The gap is in the tests, not the queries. The pods and cohort-place db
tests check payloads only. Only `who-else.db.test.ts:110-121,183-198`
records statements and checks their SQL scope.

---

## Proposed bar for outcome 2

**Both pressed "keep talking" in at least 35% of meetings that happened.
At least 30 meetings must have happened for the number to count, and a
result within 5 points of the bar counts as a fail.**

Why 35%:
- Two strangers put together at random rarely both want more. Mutual-match
  rates in speed-dating studies sit around 10–20% of pairs.
- A suggestion worth making should roughly double chance.
- Above about 50% is unlikely in one week of busy days, even for good
  matches.

Secondary bars, proposed:
- Every student receives at least one suggestion: 95%.
- No one is suggested to more than 3% of the cohort.
- At least a third of pods meet twice without a prompt.

The founder sets the bar; this is a proposal.

---

## Ranked findings

Rank weighs how directly a finding fails an outcome, how many students it
touches, and how small the fix is.

| # | Finding | Threatens | Severity | Smallest fix | Measured by |
| --- | --- | --- | --- | --- | --- |
| 1 | Who else shows the eight whose names sort first: 119 of 150 never named, 4 of 52 Latin names ever shown (`who-else.ts:133`) | 2 | Critical | Rank before the cut by a score, ties broken by a hash of asker and classmate; sort by name only for display | Pretend cohort: coverage (75%), never shown (35 of 52), most-shown (51) |
| 2 | Who else matches the bare same talk (82–101 of 149 per save); nothing weights rare above common | 2 | Critical | Score classmates by shared *rare* things: talk overlap weighted by inverse share of the cohort keeping it, shared links weighted the same way, meaning nearness. Drop the bare same-talk match | Suggestion precision (6.9%, chance about 8%) |
| 3 | No in-week suggestion to meet; no private "keep talking / not now"; no mutual yes into pods | 2 | Critical | Suggested meetings from the scores in #2; one private press each; reveal only a mutual yes; pods read mutual yes plus shared cohort saves | Simulated presses: pod purity (38.1%); a privacy test that a "not now" never reaches the other person, by payload and SQL scope |
| 4 | The week reading does not exist. /week shows one whole-history entry without its saves, written from about 3–4 saves when nothing is active | 1 | Blocker | A week reading over the student's own week saves, read from save material (not only signals), shown with its saves, answered with True / Partly / Not true and knew / new | Reading accuracy (Korean 29.4%, English 5.6%), also with signal promotion disabled; a db test at 8 saves and no active signal |
| 5 | The answer cannot be counted per cohort: no week-reading target, no ≥8-saves filter, no `--after`, novelty a placeholder | 1 | High | `cohort-baseline.ts --after <cohort>`: among members with ≥8 non-empty saves, the latest answer per week reading and novelty counts | db test on a fixture |
| 6 | Students cannot get back to /week: start_url `/`, nothing on Home, link-joined students sent to onboarding | 1, 2 | High | A cohort member opening `/` lands on `/week` | One web test; on a phone, reopen from the icon |
| 7 | Pod former: unweighted talk Jaccard takes half the weight (talks alone 0.24, chance); centroid not centred | 2 | High | Weight talks by rarity, centre centroids on the cohort mean | Pod purity (38.1%) |
| 8 | Links typed on /week are never fetched (`week-outbox.ts:130-133`), so the reader sees a bare URL and the same-link match never fires | 1, 2 | High | Build link attachments from the text in the outbox, as Home does | Unit test; the 52-person cohort's link saves become matchable |
| 9 | An image or voice save whose reading is unavailable reaches the reader with no text, silently | 1 | High | Count unreadable saves per cohort; downscale photos under 8 MB on the client; say on the save when it was not read | Share of saves read (secondary measure), by script |
| 10 | The eval misreads Korean: particles stay on words, two-syllable prefix stems, Latin-only name check; fake mode promotes signals live never does | 1 (measurement) | High | Particle-stripped Korean tokens in the lexical judge; the pretend cohort also run with promotion disabled; report by language | Korean/English gap on fixed fixtures before and after |
| 11 | No pod step: a pod leaves with nothing to make together (F5) | 2 | High | One small thing to make, written for each approved pod from the members' shared cohort saves; Done / Not for me per pod | Every approved pod has one; isolation test that it reads only members' cohort saves |
| 12 | The organizer reviews pods blind: save counts, no shared talks or words | 2 | Medium | Show each proposal's shared rare talks and a few of its members' shared cohort saves | The founder can say each pod's why from the console alone |
| 13 | No per-student suggestion guarantee; students with 1–3 saves see their group 37% of the time | 2 | Medium | A daily pass giving each student one scored suggestion when any clears a floor, with a cap per suggested person | Coverage; few-savers' coverage |
| 14 | Offline: no service worker, no fetch timeout, queued marks resent only by a mounted note | 1 | Medium | A 4–5 s timeout falling back to the cached seat; flush queued marks from `WeekOutboxFlush` | Web tests; airplane mode on a phone |
| 15 | A screenshot takes 4 taps (goal: 2); no iOS share path | 1 | Medium | G2 Shortcut | Taps on a real iPhone |
| 16 | No talk context reaches the reader, so a marked speaker line reads as the student's belief | 1 | Medium | Give the reader the talk title beside each save (not shown) | Reading accuracy |
| 17 | The "kept 8" threshold is inflated by 10-screenshot presses and empty time-only marks | 1 (measurement) | Medium | Count non-empty saves in the measure | db test |
| 18 | Gate E timings are localhost software latency, not a phone | 1 | Medium | E5 on the founder's iPhone at venue-like wifi | Founder |
| 19 | No Hangul check for invented names, though readings may name classmates | 1, privacy | Medium | Compare Hangul words of 2+ syllables, particles stripped, against the saves | Unit test |
| 20 | Pods and cohort-place tests check payloads, not SQL scope | Privacy | Low | The statement recorder from `who-else.db.test.ts` on `proposePods`, `listPodProposals`, `readCohortAfter` | A test fails if a statement reads `inspirations` without a `group_inspirations` anchor |
| 21 | `moment-notes.ts:104-105` reads by id without `profile_id = me` | Privacy | Low | Add the filter | Existing notes tests |
| 22 | Who else's meaning check sees only the newest 400 cohort saves | 2 | Low | Superseded by #2's scoring | Recall of an early-week twin |
| 23 | B #664 and D #668 both add migration 0112 | Merge | Low | Renumber whichever merges second | `pnpm db:check` |
| 24 | Marks get no creature line and don't update Back to you | 1 | Low | Enqueue the save reaction for marks with words | Web test |

## The three that matter most

1. **#1 and #2, who else, together.** They are what "connects" students
   today, and they connect by alphabet and by sitting in the same hall.
   Students would see the same eight 강 and 김 names under every save: a
   visible, daily failure in front of all 150 students, and an unfairness
   to everyone with a name late in the alphabet. Every later piece leans on
   this score: meetings, pods, coverage. Fixing it first makes everything
   after it measurable.
2. **#4, the week reading.** Outcome 1's measure is a verdict on "the
   week's reading", and that reading does not exist. What stands in for it
   is written from about three or four saves, because promotion rarely
   happens live. A student with fifteen saves who is read from four will
   say Not true. That is the 20% ceiling, and it will be broken.
3. **#3, meetings and the private "keep talking".** Without it, outcome 2
   has no primary number. It is also where privacy is easiest to get wrong:
   a one-sided yes or a "not now" that leaks would hurt a real person in a
   room of classmates. It reuses the introductions pattern, which already
   makes a decline look like silence.

## Order of work

Iterations follow the ranking, one pull request per finding, each re-run on
`pnpm eval:cohort` with before and after. The four the founder named are
#2, #3, #4 and #11. #1 goes first because it is the smallest change and
the measure of #2 depends on it. #5, #6 and #8 are small and follow.
