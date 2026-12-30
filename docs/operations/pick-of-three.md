# Pick your own of three: one page

For the five Korean-speaking students on January 10, and later the cohort
(goal `the-week-comes-home`). A paper test, run by one person with a printer.
It is not a screen in the app: the founder has not decided whether a
three-card pick belongs there.

**The question it answers.** Shown three lines, one written from this
person's saves and two written the same way for somebody else, can the person
say which one is theirs? People call a kind, general line "true" about as
readily as a real one, so "true" proves nothing. A general line cannot be
picked out.

Code: `packages/api/src/lib/pick-of-three.ts`, `packages/api/scripts/pick-of-three.ts`.
Why: the research report "Top of mind wow best practices" (2026-12-26),
"What to measure in January".

## What it touches

- Reads, on a read-only connection: the people you name, and for each the
  line their own phone shows today. Nobody else's row.
- Writes nothing to the database. Calls no model. Costs nothing.
- Each sheet carries a random four-character code and three lines. No name,
  address or id.
- The **key** is the one file that ties a code to a person. It goes only where
  you say, never into the sheets folder, and is never overwritten.

## The foils

The two other lines on a sheet are about **no real person**. They come from
the pretend cohort (`pick-of-three-foils.ts`, 16 lines in each language, in
the shape of today's lead) and the eval fixtures' readings. A foil is in the
same language as the person's line, has as many sentences, and is close to it
in length. If two such lines cannot be found for one person, the run stops and
makes nothing; add lines about invented people with `--foil-file`.

Two things to know before reading a result:

1. **The pretend lines were written by hand, not by the lead writer.** If a
   real line reads differently in voice, a student can pick it by its voice
   alone. Before the day, read the five sheets yourself: if you can tell the
   real line without knowing the person, the foils are too weak.
2. **Pretend foils are about other topics.** A student whose line names their
   own project will find it easily. So with these foils a pass means "the line
   is about this person's things", not yet "it says something only this person
   would recognise". A fail is the strong result: the line is general enough
   to be anyone's.

`--foils-from-participants` uses other participants' lines as foils, which is
the harder and better test (same talks, same week). It shows one student's
line to another. **The founder has not ruled that this is allowed.** It is off
unless typed, prints a consent warning, and must not be used on January 10
without that ruling and each student's written yes.

## Before the day

From `packages/api`, with a read-only connection string in hand (no env file
is loaded):

```
DB_CONNECTION_URL=... npx tsx scripts/pick-of-three.ts sheets \
  --profiles <uuid>,<uuid>,<uuid>,<uuid>,<uuid> \
  --out ~/pick-jan10/sheets --key ~/pick-jan10-key.json
```

For a whole cohort use `--group <group uuid>` in place of `--profiles` (its
members, not its organizer).

It writes, into the sheets folder: one `<CODE>.html` per person, `all.html`
with everyone, and `results.csv` to fill in. Open a file in a browser and
print it **single-sided**: page one is the pick, page two is handed over only
after the pick.

- [ ] Make the sheets the same morning. A line can change overnight, and the
      sheet must show what the student's phone shows.
- [ ] The run says how many people have no line today. They cannot be tested.
      Someone whose home has only a first guess ("아직은 짐작") is one of them: in the
      walk of 2026-12-30 that was all five, after pictures alone.
- [ ] From the key, write each student's code on a slip you keep. Then put the
      key away. Do not have it open at the table.
- [ ] Separate page one from page two for every student.

## At the table

One student at a time. Do this **before** they open their reading that day.

1. Give page one. Say only:
   > "셋 중 하나는 OO 님이 저장한 것에서 나온 문장이에요. 어느 것인지 골라 주세요."
   > ("One of these three was written from what you saved. Pick which one.")
2. Wait. Write down the number they pick (1, 2 or 3). Their first answer
   stands.
3. Give page two. Say only:
   > "이게 OO 님 문장이에요. 셋 중 하나에 표시해 주세요."
   > ("This one is yours. Mark one of the three.")
4. Write down the answer: `knew`, `new` or `not_true`.

**Do not say:**

- "왜요?" / "Why?" Not about the pick, not about the answer. Asked for
  reasons, people say what is easy to say, and it changes what they report
  next. If they explain on their own, write it down and do not follow up.
- Whether they were right, until page two is in their hand. Page two tells
  them.
- Anything about how the lines were made, how many others passed, or what you
  hope to see.
- "Take your time, it's hard" or "it should be obvious". Both are hints.
- Do not read the lines aloud; your voice will mark one.
- Do not let them check their phone first.

A student who will not pick is left blank. That is a result, not a failure to
record.

## After

Fill in `results.csv` (codes are already there):

```
code,picked,answer
4MWW,1,new
6SVQ,3,knew
7F4V,2,not_true
```

`picked` is 1, 2 or 3. `answer` is `knew` (true and I knew it), `new` (true
and I hadn't seen it) or `not_true`. Leave a cell blank when there was no
answer.

```
npx tsx scripts/pick-of-three.ts readout --key ~/pick-jan10-key.json --results ~/pick-jan10/sheets/results.csv
```

For the cohort add `--cohort`. The read-out needs no database and prints
counts only: no line, no code, no id. When it is done, delete the key.

## How to read it

**Five people.** The bar is **at least 4 of 5** picking their own.

| Pick their own | By guessing alone, this many or more |
|---|---|
| 5 of 5 | 0.4% |
| 4 of 5 | 4.5% |
| 3 of 5 | 21.0% |
| 2 of 5 | 53.9% |

Three of five looks like a majority and happens by guessing one time in five.
It is a fail. If fewer than five pick, the read-out sets the bar for the
number who did (three people: all three; two people: no bar can be met).

Five people cannot give a rate for the second question. Read it one person at
a time:

- **True, and I hadn't seen it** is the only answer that counts as the line
  landing.
- **True, and I knew it** is not a pass. A kind, general line earns it too.
- **Not true** on a line the student picked as their own means the line is
  recognisably about them and wrong. Look at that line with the student's
  yes.

If fewer than 4 of 5 pick their own, wording is not the problem: the lines
are not particular enough to belong to one person, and that is where the work
goes next.

**The cohort (`--cohort`).** Three bars, all proposals with no published norm
behind them: at least 50% pick their own; at least 25% answer "true and I
hadn't seen it"; at most 10% answer "not true". About 51 people are needed to
tell a true 50% from guessing, and the read-out says so below that. It shows
nothing for fewer than five people, and when one part of a split holds one to
four people it prints "met" or "not met" without the counts.

## What is not decided

Held for the founder:

1. May one student's line be shown to another as a foil? Until yes, foils are
   pretend lines only.
2. Should a three-card pick be a moment in the app? This page is paper only.
3. Foils written by the real writer from the pretend cohort's saves would be
   better foils than hand-written ones. That is a paid model run.
