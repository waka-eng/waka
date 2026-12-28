# What lands: learning which kind of line a person does something with

Item 5 of `docs/goals/after-the-reset.md`. The founder, of home's line: "I like
it only sometimes; it should be good every time."

**Today: built, and OFF.** Nothing is recorded until `WAKA_LINE_LANDING=1`. When
it is on it runs in shadow: nothing anyone sees changes.

## Before recording is switched on

**The privacy policy must say it first.** It does not say today that WAKA keeps
which lines a person was shown or opened, so only the founder may turn this on,
and only after the policy is live in both languages. A proposal, for "Information
we handle" / the same list in Korean (not yet reviewed by a lawyer, and not
written into the legal pages):

> - How you use WAKA's lines. This includes which lines WAKA showed you on your
>   home screen, which ones you opened, and when. We use it only to learn which
>   kinds of line are useful to you.

> - WAKA가 보여준 문장의 이용 기록. 홈 화면에 어떤 문장이 보였는지, 어떤 문장을
>   열어 봤는지, 그 시각이 포함됩니다. 어떤 종류의 문장이 본인에게 도움이 되는지
>   알아보는 데에만 사용합니다.

The comparison report below also reads these rows, as counts over many people.
If that stays, the last sentence should add "and, as totals, whether WAKA is
choosing better" / "그리고 WAKA가 더 잘 고르는지 합계로 확인하는 데에만".

Then the switch, read by the API and the background worker, so it goes in the
block of `sst.config.ts` the two share. It is not there today, on purpose, like
`WAKA_COHORTS`: no deploy can turn it on by accident.

```ts
...(process.env.WAKA_LINE_LANDING === "1" ? { WAKA_LINE_LANDING: "1" } : {}),
```

Off: no line is scored by this order, no row is written, no query is added, the
door for "seen" and "opened" answers 404, and the page is not told to send (the
reading carries `lineReports` only while it is on), so it sends nothing. Turning
it off again stops recording; rows already kept stay until the account or the
reading goes, and stay in the person's export.

## How home's line is chosen

1. A background refresh writes two drafts. Code checks throw out what is wrong
   on its face, one scoring call marks up to four lines, and a line under
   `LINE_FLOOR` on any mark is never said (`top-of-mind-harness.ts`).
2. Of the lines that clear it and may lead, the best draft's own lead comes
   first, then the rest by score. The first is published. **This is the choice
   the shadow stands beside.**
3. Home says a pinned line first, else the first not dismissed. A line they
   kept, or said yes to lately, holds its place and nothing is chosen.

## What a person does with a line, and where it is kept

| What they do | Where | Read by the shadow |
|---|---|---|
| Yes, half true, not true, and "not quite" with what is closer | `feedback` | yes |
| "Not me" (dismiss), and taking it back | `top_of_mind_entries.dismissed_at` | yes |
| Pin or edit | `pinned_at`, `locked_at` on the entry | yes, as kept |
| Chat from it | `conversations.subject_hash`, a digest of the words, once they said something | yes |
| **It was on screen** (2 seconds, window showing) | `home_line_choices.seen_at`, **new** | yes: seen and left for 3 days is "passed over" |
| **They opened it to its saves** | `home_line_choices.opened_at`, **new** | yes |
| "I knew this" / "I hadn't seen this" | `feedback.novelty`, in a cohort only | no: too few people are asked |
| Home was served | `consultations` | no: that table is a receipt and never feeds a choice |
| Shared | nowhere | missing; not added |
| A deleted chat | gone with the chat | no, on purpose |
| Lines that cleared the bar and were not said | their kind and score only, **new** | no outcome exists |

Before this, "nobody saw it" and "they passed it over" could not be told apart.
The two new times are sent by the page after the line is up, once for each
wording on a device. Opening home waits for nothing new. Lines from before
migration 0141 have no row, so for them these two stay unknown.

## How the past is weighed (`packages/api/src/lib/line-landing.ts`)

A line has three labels: its type; the move it leaves (question, thought, act);
what it stands on (one save, or saves near or far apart in time). For each, the
person's own past lines of that kind are set against **their own usual**, so
only a difference teaches anything: someone who answers everything, or a kind
that was merely shown more, moves nothing.

- Few reactions barely move it: each kind starts with five reactions' worth of
  no opinion.
- No kind can disappear: a past moves a score by 15% at most, so a clearly
  better line of a kind they pass over still leads.
- It fades: a reaction counts half after 30 days.
- Being passed over weighs a tenth of an answer. Never seen is nothing at all.
- One person's past, only ever for that person. No model call.
- With no past it gives back today's order exactly.

Every number is a first choice, calibrated on nobody. They are in
`docs/generation.md`.

## When the new order may be used

```sh
cd packages/api
DB_CONNECTION_URL=... npx tsx scripts/weekly-seen-report.ts [--group <id>]
```

The section "today's order beside the order by what lands" splits seen lines in
two: the shadow would have said the same line, or another. Every part must hold:

1. at least 20 people who had lines of both kinds;
2. at least 60 seen lines it would have replaced;
3. within each person, the lines it agreed with landed (yes, kept, chatted,
   opened) at least 10 points more often, on average;
4. the low end of that margin's 95% interval is above zero;
5. the lines it agreed with were not refused or corrected more often.

**Look once.** Decide the first time 1 and 2 are met. Reading it every week
until it passes would pass by luck sooner or later. If it fails then, change the
rule (and `LANDING_RULE`, which starts the count again) or leave it.

`WAKA_LINE_LANDING` switches the recording, not the order. There is no switch
for the order: using it is a small change of code, made by a person who has
read the report.

## What this cannot show

**A line that was never said has no outcome.** Home says one line, so what came
of it is partly its place. The report shows whether the shadow is right about
lines that *were* said; it cannot show that its own picks would have done
better. The shadow also learns from lines today's order chose, so it leans
toward tastes already fed. The honest next step, if it passes, is to say its
line to some people some of the time and compare.

## Privacy

`home_line_choices` holds labels, a score, places in a list and times: no words
and no save ids. The database holds each row to a line of the same person's own
reading. It goes with the entry, the reading or the account, and is in the
person's export (`homeLineChoices`). The report prints counts only.
