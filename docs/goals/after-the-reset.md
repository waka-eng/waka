# After the reset: making WAKA better from 2026-12-28, 14:00 KST

Status: in progress (2026-12-28): the ordered plan for the next round; what went live before it is under Log.

The founder, that morning: ship the best finished version to waka.im before the
current token window is spent (the budget is the limit, not the hour), "but
have a plan of how we can make it even better after 2 p.m. … and beyond."

What waka.im got before then is listed under Log. This is the order after it.
Each item says what has to be true to call it done. No item waits on a
question; the ones only the founder can do are at the end.

## First, the same afternoon

1. **Look at the live version as a person would.** Every screen at phone width
   in Korean, from first visit to the third chat. Done when nothing ugly,
   dead-ended or inconsistent is left on the ranked list, or each is an item
   below.
2. **Finish what the cutoff left out**: the pieces each branch listed as
   "later" (chat, lines, settings, audit).
3. **Every line WAKA says passes the bar.** `docs/goals/lines-worth-reading.md`:
   the line types that did not clear the held-out test, one at a time. Done
   when a type clears it, or is quiet instead of weak.

## This week

4. **WAKA leads through the whole talk**, not only its first line. After a
   short reply it brings the next thought. Judged on whole conversations of
   five turns, by the same bar.
5. **WAKA learns what lands.** Which lines were opened, answered or passed
   over already exists as data; ranking should use it. Shadow first, on only
   after it beats today's order.
6. **Speed.** First words of a reply under two seconds at the median, measured
   in production logs. Streaming if the checks on a reply can run as it
   arrives.
   2026-12-28: trips to the database cut by a quarter to a half per message (local,
   simulated distance; not yet read in production). Still to decide: prepared
   statements in production, and the server beside the database.
7. **A first day that shows the point.** With three saves, WAKA should already
   be able to say one thing worth hearing.

## Before the January 10 test and the 150 students

8. **Finding people.** Today nobody can be found: both ways are built and off.
   Rehearse the cohort with 30 made-up members end to end, fix what it shows,
   and hand the founder one switch with a list of what turning it on does.
9. **The five-person test**: script, consent, what is written down, and what
   result would stop the launch.

## Only the founder can

- Turn on `WAKA_COHORTS` and `WAKA_SHARED_PRINCIPLES`.
- Put the sentence about lines shown and opened in the privacy policy, then turn
  on `WAKA_LINE_LANDING` (`docs/what-lands.md`).
- Try it on a real iPhone: the keyboard, a recording, the share sheet.
- A Korean lawyer's reading of the legal pages.
- The install link of the iPhone shortcut, from their own iCloud.

## Log

- 2026-12-28, item 6 (speed), first slice. Questions WAKA offers under a line
  or a new save are answered ahead; a waiting reply is first in the queue with
  two seats of its own; opening a chat starts the worker before anything is
  asked; the chat looks for its reply twice a second for the first ten
  seconds. **Not measured in production:** the median is still to be read from
  `[conversation-timing]` once this is live.
- 2026-12-28, item 7 (a first day that shows the point). The early guess home
  says before there is a reading asked only for a Yes. It now leads on with the
  person's next question, answered ahead, and opens a chat on itself with the
  saves it rests on. One more small model call for each new guess. **Not
  checked:** what the live model writes there.
- 2026-12-28, found on the way. The question WAKA asks after a save could not
  open its chat: the opening had carried a `reaction` key since 2026-11-28 and
  the table's check never allowed it, so the press ended in an error. Migration
  0139 allows it; a test presses the question through the real route and
  database.


- 2026-12-28, item 1's leftover. A tab left open kept its old line until a
  reload: coming back checked the line on screen again and never asked for a
  newer one. Now thirty seconds or more away asks for the newest, and it may
  take its place in the first three seconds back. After that nothing changes
  under the reader, as before.
- 2026-12-28, item 8 (finding people). Thirty made-up students now live the
  whole week through the real routes and database on every change
  (`cohort-rehearsal.db.test.ts`): join, five days of saves in and out of the
  cohort, two rounds of meetings, the week read back, pods, one no, one leaving,
  one erasure. Nobody was sent anything that was not theirs, and nobody was left
  without a meeting or, having said yes, a pod: also the five whose interest
  nobody shared. **What it showed:** when one member left, or a save it quoted
  was changed or taken out, a pod lost its one shared step until the organizer
  happened to ask again. Now those who stay are written another, once, when one
  of them looks (migration 0140). The switch and what it does are on one page:
  `docs/operations/the-week-runbook.md`. It stays off.
- 2026-12-28, item 5 (what lands), first slice, in shadow
  and behind `WAKA_LINE_LANDING`, which is off until the privacy policy says it.
  Beside each new home line WAKA then records which line the person's own past reactions would have
  put first (migration 0142). What people see is unchanged, and a test holds
  it. The map of what is recorded, how the past is weighed, and the rule for
  turning it on: `docs/what-lands.md`. Two reactions are kept nowhere today
  and will be: the line was on screen, and it was opened. **Not known:** whether the
  new order is any better. The weekly report says so when there is enough.
- 2026-12-28, item 9 (the five-person test). The page for the day:
  `docs/operations/january-10.md`.
- 2026-12-28, item 4 (WAKA leads through the whole talk), first slice. Twelve
  invented talks of five turns were written out under the instruction as it was
  and marked; then the causes were fixed and twelve new ones were marked. WAKA
  turns that pass: 23 of 60, then 55 of 60. Talks where all five pass: 0 of 12,
  then 7 of 12. **These are a stand-in's words marked by the same hand, not the
  live model:** they compare instructions and do not say how often a real reply
  passes. What was wrong: a short "응" was searched as a word, found none of
  their saves, and the writer was told to ask; the fifth turn lost the first
  message; nothing said which saves had been used; a no was argued with; a
  goodbye had no rule. No model call was added and the instruction is about
  the same length as before; a nod now also carries up to three saves it did not have. **Still to do:** the founders' marks on
  `docs/craft/five-turn-talks.md`, and ten real talks read after it is live.

- 2026-12-28, item 7, second slice: a first day, walked at 390x664 in Korean.
  **What was wrong.** WAKA wrote a thought about each of the first three
  inspirations and said none of them. The check for an earlier one lands about
  two seconds after a save, the thought about six; the check found nothing (a
  first day is one sitting, and one sitting was never linked), home said
  "nothing like this yet" and stopped looking. Twenty seconds later a second,
  different guess about the same few words was bought. **Now:** the lights stand
  until the thought lands; the first three may be shown over one another, both
  cards drawn, when the line holds words of both; with one inspiration its own
  thought is the guess, so a first save costs up to two calls fewer; the writer
  is told what a first, second and third each ask of it, and that silence is
  right for a bare word. A new account's work keeps its place in the queue after
  onboarding (it had asked for an account still in it, and nobody saves there
  any more). An empty home offers one act that chooses for them, the last
  screenshot, saved by picking it; closed empty, it asks for one word heard
  today. **Drawn and not chosen:** three photos at once as the first ask
  (15 to 30 seconds of nothing), WAKA speaking first (fits anyone), silence
  until the third (most would be gone). **Tried by a stand-in, not by the
  live model:** the coding agent wrote what the instruction asks for and marked
  its own lines, harshly, on the eight gates:
  before the last changes 18 of 37 lines shown and 9 of 15 invented days had one
  worth hearing by the third; on ten fresh days, 9 of 17 and 7 of 10. The three
  that failed were dull or one-word days. The rule against errands was tightened
  after that and has not been marked. **Not checked:** the live model's lines, and the real
  seconds in production.
- 2026-12-29, item 6 (speed), later slices, all live. A chat's first answer after
  home's question went from 8.2 to 5.6 seconds and a prepared one from 3.3 to 1.5;
  presses answer at once on a slow phone, answers travel packed, and home draws at
  half the rate while nothing moves. Local, on a simulated slow phone with the fake
  model. **Not measured in production**, and not on a real iPhone.
- 2026-12-29, item 8. The January 10 rehearsal was walked again end to end and what it
  showed was fixed. The cohort stays off.
