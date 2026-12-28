# Goal: lines worth reading

> "make humans smarter is my ultimate goal of waka"
>
> "make humans have bigger ambitions i guess is my goal as well"
>
> The founder, 2026-12-28

Status: In progress (2026-12-28). The bar, the target and the revert rule were written before any line was
produced or any prompt changed (2026-12-28). The held-out round is done: four line types
cleared the rule and ship, the chat opening did not and stays as it was.

The founder, 2026-12-28, looking at the line on their own home: "this doesn't feel too
impressive because what am I supposed to think or ask or do after I see this, right? It
should either help, again, top of mind needs to help the human either ask a better next
question, have a better next thought, have a clear, or like promote a clear next action."

## The bar

One person reads one line once. It passes only when every gate below holds.

**Gate 1, the next move.** After one reading the person has one of these, and a stranger
holding the line and the saves can say which one, in words that would not fit another line:

- a better next **question** than the one they were holding;
- a better next **thought**: a sharper or new idea, or something about themselves they had
  likely not noticed, that changes how they see a choice, a belief or a direction;
- a clear next **act**: small, doable, and already wanted in their own saves. Offered,
  never prescribed. A task nobody in the saves wanted fails.

"Huh", "that's true" and "I agree" are not moves.

| Gate | Passes | Fails |
| --- | --- | --- |
| 1. Next move | You can write what they now ask, think or do, and it belongs to this line only. | Nothing to do with it; or the move would follow from any line. |
| 2. New | It is in no single save. | One save said again, or two saves laid side by side. |
| 3. Matters | It touches a choice, a belief, a relationship or a direction. | It notices the language, format, length, date, time or number of saves, or that two words appear. |
| 4. True | Every fact is in the saves it rests on, and the reading is fair to them. | An invented fact, feeling or motive; a contradiction the saves do not hold. |
| 5. Theirs | Put under another person's saves it would be wrong. | It would fit anyone else in the set. |
| 6. One reading | Understood at once by a first-year student; about two lines on a phone. | A clause to untangle, an abstract noun doing the work, four lines. |
| 7. Offered | Something noticed. | A verdict on who they are, a diagnosis, a therapist's voice, advice. |

A line that is only interesting stops at gate 1. This is the difference from the six
criteria of [wow-insights](wow-insights.md): a line can be specific, surprising,
connective, tense, evidenced and confident, and leave the person with nothing to do.

## Anchors

All from invented people. The move is written after the arrow.

**Pass, Korean**

1. "포스터는 새벽까지 했는데, 누가 만들었냐는 말엔 과에서 만들었다고 했어요. 다음엔 내 이름을 적어 볼까요?" → act: sign the next one.
2. "회사에 없는 건 재미가 아니라 끝일지도 몰라요. 협탁도 가게도 그날 끝이 보였어요." → question: is it the job, or never finishing?
3. "단골이 안 떠나는 게 제일 중요하다고 들어 놓고, 투자자한테는 그 얘기를 한 줄만 썼어요." → thought: the strongest number is the one being hidden.
4. "베이스는 드럼이 기다려 줘서 늘었는데, 방학 계획은 혼자 도서관이에요." → act: say yes to the study group.
5. "엄마한테 숨긴 건 전과일까요, 아직 자신 없다는 마음일까요?" → question.
6. "반가웠던 건 찌개가 아니라 옆에 누가 산다는 거였어요. 룸메 글을 지운 이유가 정말 돈이었을까요?" → question.

**Pass, English**

7. "You fix their tickets because it's faster. The tomatoes you saved say that's what keeps roots shallow." → thought: helping is keeping them shallow.
8. "Leo said 'good' twice while stuck. Your old boss did the same to you." → act: tell Leo one thing you are unsure of.
9. "You save rooms after everyone has left. Would 14 months of rooms you strike by 6am feed that, or starve it?" → question about the tour.
10. "You can ask Grandma to tell the persimmon story again without it being a goodbye. She already does." → act: record it.
11. "The bakery scale calms you because someone else set the number. Who sets yours?" → question.
12. "You keep asking how to be braver on stage. Both times you were, someone was waiting for you." → thought.

**Fail, Korean**

13. "미국 진출을 준비하면서 목표는 영어로 적어 두었어요." Gate 3: the language of a note. Gate 1: nothing follows.
14. "의자 하나를 4년 만든 사람을 저장하고, 포스터 글자 간격을 스무 번 바꿨어요." Gate 2: two saves side by side.
15. "혼자 있는 시간과 함께하는 시간 사이에서 균형을 찾고 있어요." Gate 5: anyone.
16. "완벽하지 않아도 괜찮아요. 당신은 이미 잘하고 있어요." Gate 7.
17. "무언가를 원하는 일과 그것을 말하는 일은 같은 방향이 아닐 수도 있어요." Gate 6: true, abstract, unusable.
18. "요즘 무슨 생각 해요?" Gate 1: a bare question that fits anyone.

**Fail, English**

19. "You saved three things about chairs this month." Gate 3.
20. "You love finishing things, yet you saved an unfinished chair." Gate 4: a contradiction the saves do not hold.
21. "Something about empty rooms keeps coming back to you." Gate 1: "huh".
22. "You are someone who hides behind helping others." Gate 7.
23. "Try making a weekly plan for your goals." Gate 1: a task no save wanted.
24. "The stairwell lamp and the unpainted lease both leave something on for whoever comes next." Gate 6: pretty, and nobody can say what it means.

## How it is measured

- **People.** Sixteen invented people: eight to work on (`DEV_PEOPLE`), eight held out
  (`HELD_OUT_PEOPLE`), in `packages/api/test/fixtures/lines-people`. They include Korean
  first-year students, accounts of four to eight saves, mixed-language savers, picture and
  link savers, and a founder with a year of saves. All written for this.
- **Writer.** A stand-in, given exactly the instruction and material the code builds
  (`tools/eval/lines.ts`) and nothing else. It is not the production model. A rate here
  compares instructions; it is not how often production passes.
- **Two judges per line**, fresh, never told which version wrote it or that versions
  exist, lines shuffled. Each first writes the next move, then answers every gate, then
  names any other person in the packet the line would fit. A line passes when both judges
  pass it on every gate. Agreement is the share of lines they rule alike, with Cohen's kappa.

**Known gaps.** Signals and closeness come from a stand-in reader, not from derivation and
embeddings. The choice among close saves is the code's own scoring. Critique and revision
calls are not reproduced for either version, so both are measured as first drafts. The
judges and the writer may share tastes, since both are stand-ins.

## Added after the baseline was written: a stance

2026-12-28, after the baseline lines were written and before any approach was judged. The
founder: "우리 측에서 먼저 야 이런 생각은 안 해봤지, 야 이런 거는 어떻게 생각해, 좀 적극적으로,
정말 적극적으로 다가와야 돼. 좋은 생각을 할 수 있고 좋은 질문을 할 수 있도록."

**Gate 8, a stance.** The line puts a thought or a position on the table that the person can
agree with, argue with or run with in one reply. Only observing fails, and so does only
asking. The boldness is in the thought, never in a claim about the person, and a bold idea
is plainly WAKA's own. The boundary stands: WAKA reveals, it never prescribes, and it never
invents a want, a tradeoff or a principle the saves do not show.

From the side-by-side round on, every line, today's included, is judged on it, and rates are
given with and without it. The target and the revert rule below are unchanged and are read
without it, since they were set before it existed.

## Target and revert rule (set before the baseline)

- **Target**: on the held-out people, at least **60%** of home leads pass both judges.
- **Keep** a new version of a line type only when, on the held-out people, its pass rate is
  at least **25 points** above today's, with no more gate 4 (true) failures than today's.
- **Otherwise revert** that line type and say so here.
- The held-out people are written for and judged once. No prompt changes after that.

## Results

Every number: a stand-in writer, first drafts, invented people. A line passes when both
judges pass it on every gate. "With stance" adds gate 8.

### Held out (eight people, 96 lines, today's and new mixed and unlabelled)

Two different judge models. They rule 85% of lines alike (kappa 0.71).

| Line type | Today | New | Gain | "True" failures by either judge, today / new | Ruling |
| --- | --- | --- | --- | --- | --- |
| Home lead | 0/16 | **13/16 (81%)** | 81 | 4 / 0 | ships (target was 60%) |
| Other home entries | 2/8 | **7/8 (88%)** | 63 | 0 / 0 | ships |
| Early guess | 1/8 | **8/8** | 88 | 3 / 0 | ships |
| Save reaction | 0/8 | **5/8 (63%)** | 63 | 0 / 0 | ships |
| Chat opening | 1/8 | 2/8 | 13 | 0 / 1 | **fails; stays as it was** |

With stance the new column does not change; today's other entries and chat opening fall to 0.
One judge only passed: home lead 3 new and 2 today; early guess 0 and 1; reaction 2 and 0;
opening 3 and 2; other entries 0 and 1. Kinds of next move among the 32 judgements of the new
home leads: act 20, thought 8, question 2, none 2. Today's: none 26, thought 4, act 2.

The day's line (behind a cohort flag) was not changed or measured on held-out.

### Development

- **Round 1, today's prompts**: home lead 3/16, other entries 4/8, early guess 0/8, chat
  opening 1/8, save reaction 1/8, day's line 3/8. One judge model twice: 96% alike, kappa 0.90.
- **Round 2, nine ways to find a line, side by side** (88 lines, two judge models, 82% alike,
  kappa 0.61). Pass, then with stance: an unstated assumption 8/8, 7/8; a bold thought 7/8,
  7/8; the question they are circling 6/8, 3/8; a critic's reading 5/8, 3/8; write the next
  move first 5/8, 3/8; what is missing 5/8, 4/8; one act within reach 4/8, 4/8; what changed
  4/8, 1/8; a pull between two saves 3/8, 1/8; today's 0/16.
- **Round 3, the leading two built into the real prompts** (48 lines, 69% alike, kappa 0.32,
  so read only the home rows): home lead 15/16, other entries 7/8, reaction 2/8, early guess
  0/8, chat opening 0/8. Before freezing: varied endings, no comfort, a shorter opening, and
  the early guess reads the newest saves as the product does (it had been given the oldest
  while the judges saw all of them).
- **The product's own candidate judge**, with the new criteria and a floor of 3, on the 88
  lines: passed 46 of the 47 both judges passed, none of today's 16, and 14 of the 25 weak or
  split ones. The code check (`lineBarIssue`) refused none of the lines both judges passed and
  none of the merely weak ones: it stops only what is wrong on its face.

### Why the old lead said what it said

Code picked two saves by closeness and time apart, and the writer was ordered to find the pull
between them with one literal detail from each. With no real pull, the visible contrast was
the language a save was written in. The judge scored tension and specificity, had no floor,
and the best of two was always published.

## Next round

Each with its own baseline and fresh held-out people, since these are spent.

1. **A larger want.** Add a criterion: the line shows a bigger version of something the
   person's own saves already want. WAKA reveals, never prescribes, never invents a want. No
   line here was judged on it, and most new leads end in a small act, so expect a low baseline.
2. **Save reaction, the 3 of 8 that failed**: all for clarity, by compressing two saves into a
   phrase ("the longer answer to 'because' is 밥 먹었어?"). Try: say the thing first, the
   thought second, and one short next question in the person's own voice (`next`), judged with it.
3. **Chat opening.** Five of eight were unclear: exact quotes wedged into the sentence as
   proof. Try the home lead's shape, with the saves listed apart from the words.
4. **"Maybe" everywhere.** Most new lines still open or end on it.
5. **One paid check** of the production writer, since a stand-in wrote every line above.
6. **Old leads of people who do nothing: needs the founder's budget.** A lead written before
   the bar is written again at that person's next ordinary refresh, and not before. Someone
   who saves nothing keeps the old line. A nightly sweep would reach them, but it starts paid
   runs nobody asked for. Estimated from the code's calls and list prices, not measured: about
   $0.10 per refresh (four calls: two drafts, one scoring, one review), up to about $0.25 at
   the eight-call ceiling, once per account.

## Round two

The founder, 2026-12-28, on the table above: "keep exploring and iterating to make new 100%
or close to it".

**Target, set before any round two instruction.** On new held-out people, for each line type:
at least **95%** of the lines a person would see pass both judges, and a line is seen for at
least **85%** of people with enough saves. The two numbers are always given together. The
gates, the two judge models and "both must pass" are unchanged. A held-out set is judged
once; if a type misses, that set becomes development material and another is written, and
the number of times that happened is said.

### Why lines failed in round one

All 13 new lines of 48 that one or both judges refused, read with both reasons, one main
cause each:

| Cause | Lines | Example of what the judge said |
| --- | --- | --- |
| A second sentence of proof, with quotes or a parallel to untangle | 5 (4 openings, 1 lead) | "second sentence is hard to untangle" |
| The thought is compressed into a figure that must be decoded | 5 (3 reactions, 1 opening, 1 lead) | "leaves the meaning to be decoded" |
| It names a problem and proposes nothing | 1 (lead) | "raises workload vaguely; prompts nothing" |
| A pleasant errand that touches nothing they care about | 1 (other entry) | "touches no real choice" |
| They have already decided it | 1 (opening) | "she already highlighted that class" |

Ten of the 13 had a thought the judge called good and lost it in the wording. So the first
thing to fix is not where the thought comes from but whether it is said straight.

**The new held-out people** (`packages/api/test/fixtures/lines-people/round-two.ts`): twelve,
six Korean and six English, four with three to five saves, two who save only links, two only
pictures. Committed before any round two instruction.

### Result, held out, judged once

Twelve new people, six Korean and six English, 124 lines from both writers in one shuffled
list with no writer named. Every line was written by a stand-in writer, and scored and
judged by stand-in models. **The production models wrote none of this.**

| What a person sees | Both judges pass | 95% interval | Shown for | Judge one / two | Refused by both | Points at something larger |
| --- | --- | --- | --- | --- | --- | --- |
| **Usual writer** | | | | | | |
| Home line | **23/24 (96%)** | 80 to 99% | 24/24 | 23 / 23 | 1 | 18/24 |
| Second home line | **19/20 (95%)** | 76 to 99% | 20/24 | 19 / 20 | 0 | 10/20 |
| Early guess | **23/24 (96%)** | 80 to 99% | 24/24 | 24 / 23 | 0 | 15/24 |
| Reaction to a save | **21/23 (91%)** | 73 to 98% | 23/24 | 21 / 22 | 1 | 12/23 |
| **Small writer** | | | | | | |
| Home line | 4/5 | 38 to 96% | 5/12 | 4 / 5 | 0 | 3/5 |
| Second home line | none shown | | 0/12 | | | |
| Early guess | 3/12 (25%) | 9 to 53% | 12/12 | 3 / 5 | 7 | 3/12 |
| Reaction to a save | 2/16 (13%) | 3 to 36% | 16/22 | 2 / 6 | 10 | 2/16 |

The two judges agreed on 92% of lines (kappa 0.74).

**Against the target, with the usual writer:** home line and early guess meet it. The second
home line meets 95% but is shown for 83%, under the 85% floor. Reactions miss, at 91%. This
held-out set was read once, and it is the second one spent, after round one's. Nothing was
tuned on it. With two lines a person and about 24 a type, "96%" could be 80%.

**With the small writer nothing but home holds**, and home holds by staying quiet. Home and
guesses run on the stronger route in production; reactions run on the smaller one. So the
91% is what reactions do with a strong writer, and it is not a forecast for production.

A chat opens on home's line alone now. One more sentence was tried on development people
and passed 0 of 32 for being too long. Its number is home's number, and was not read apart.

Round one's held-out table, on other people: home 13/16, second line 7/8, guess 8/8,
reaction 5/8, chat opening 2/8.

**The five of 91 that failed, usual writer:**

| Line | Cause |
| --- | --- |
| Reaction, "자리가 많으면 손님 얼굴을 못 외우는 가게가 될 수도 있으니까요." | A fault in code: the first sentence said "2호점", its digit was refused, and the reason was left alone |
| Reaction, the day manager's award | Took a sarcastic save at its word |
| Guess, "교수님도 질문하는 학생을 좋게 볼지 몰라요" | The reason does not lead there |
| Home and second line, "wrong answers" (one person, two lines) | Leans on a link the reader has to remember |

The first was fixed after the reading: when the opening sentence is cut, what is left is
never said, and the next thought is tried. The table is from before that fix and is not
adjusted for it.

**What these numbers do not cover.** Left out because a safety check stopped a writer on
them: in development, the reactions of three people whose saves are about a baby's death, a
dead parent and losing hearing; held out, the small writer's reactions for one widowed
person. The usual writer's held-out set does include that person. Nothing here says how a
reaction reads on grief or illness.

### After the reading: faults a review found, fixed in code

The table above is what was read and stays as it is. A review then found eight faults, all
fixed with tests that fail on the code before them:

- A second home line could be put in the lead where the checks refuse it; the repair then
  published a lead nobody had scored. It now leads only if the checks take it as a lead.
- A line scored again after a revision, and now under the floor, was still published.
- A score sheet with one bad field was thrown away whole and the first draft went out
  unread. It is now read row by row, and a lead with no verdict is never published as passed.
  If the scoring call itself fails, the first draft still goes on to review unscored, as before.
- A reaction under the bar hid a link that stood, and cost a second call. The link is said,
  and being under the bar never costs a second call. With no link, "Saved" stands alone.
- A reaction could be stored that the read then never showed. Both use one rule now.
- "Time" was enough to tie a reaction to a save. Words any save might hold no longer count.
- A draft with no readable marks counted as good. It now comes after every draft that has them.
- One bad example in the writing rules was a close paraphrase of a real line from the
  founder's phone, which it should never have been. Both halves are now invented, about
  watering a plant, and say so. This is the only change to the prompts since the reading.

**The held-out answers put through the new checks, offline, no new model call.** Not a second
result:

| | At the reading | After the fixes |
| --- | --- | --- |
| Reaction, usual writer | 21/23 pass, shown 23/24 | shown 23/24: 20 pass, 1 refused, 2 never judged |
| Reaction, small writer | 2/16 pass, shown 16/22 | shown 16/22: 2 pass, 13 refused, 1 never judged |
| Home lines and guesses, both writers | as in the table | the same lines |

One of the small writer's 22 reactions arrived after the answers were collected and was
counted above as not shown; it is the one never judged here.

### What was tried on development people

Every number is both judges passing, over the lines shown, with stand-in writers and judges.
None of these is the result: they are the people the prompts were tuned on.

| Pass | What was new | Home line | Second home line | Early guess | Reaction |
| --- | --- | --- | --- | --- | --- |
| 9 | "Say it straight" rules, more room | 15/16 | 10/15 | 14/16 | 25/30 |
| 11 | "Check the reason", all home lines scored | 14/15 | 25/35 (up to three each) | 13/16 | 19/28 |
| 12 | Three thoughts per call, the writer picks one | 15/16 | 14/16 | 13/16 | 19/32 |
| 14 | The call marks its own drafts, code picks | 10/14 | 5/7 | 15/16 | 27/32 |
| 16 | Each draft reworded after its strongest objection | 13/16 | 13/13 | 13/16 | 19/32 |
| 19 | Rewording kept for home only, one idea per sentence | 14/15 | 12/15 | 12/16 | 25/26 |
| 18 | As 19, with a small writer | 3/3, shown for 3 of 16 | 1/1 | 6/16 | 9/22 |

From pass 14 on the judges were told which save a reaction followed; before that they could
refuse it for something saved later. Passes 18 and 19 leave out the reactions of three people
whose saves are about a baby's death, a dead parent, and losing hearing: a safety check
stopped the small writer on material like that. Those two reaction columns say nothing
about such saves.

**Are the judges' refusals noise?** The 77 lines of pass 16 were judged twice by the same two
judges. One refused 11 then 12 lines, 9 of them the same (kappa 0.74); the other 9 then 10,
5 the same (kappa 0.46). They mostly repeat themselves and object to different lines, so
"both pass" is a real bar, with a few points of error in any single reading.

**The writer decides more than the prompt.** With the same instructions a small writer's
guesses and reactions passed 15 of 38, and both judges refused 21. Home's separate scoring
call kept that writer's home lines quiet. Guesses and reactions mark themselves, and it
marked nearly all of its own lines as good.

### A scoring call for guesses and reactions: measured twice, not built

First with a usual writer (pass 14): on the same drafts, 33 of 37 lines passed with the call
and 42 of 48 without it, and it left 9 of 32 reactions unsaid. Then on what the small writer
showed in pass 18, where bad means refused by both judges and good means passed by both:

| | Bad lines stopped | Good lines lost |
| --- | --- | --- |
| Early guess | 10/10 | 4/6 |
| Reaction | 11/11 | 4/9 |

The rule set before that second reading was: at least two thirds of the bad stopped, at most
one good line in ten lost. It lost 8 of 15, so it is not built. The usual writer's half of
this table was not measured, since it could not change the decision. The stand-in scorer is
stronger than the production one, so these stops are an upper limit.

### A choice for the founder: reactions on the stronger route

Nothing here is changed. Early guesses and home already run on the stronger route; only
reactions run on the smaller one. Prices are the list prices in `model-prices.ts`. Tokens
are counted from the size of 16 real requests with invented people, and from the stand-in
answers: about 5,000 in and 510 out for a reaction.

| | Today | Reactions on the stronger route |
| --- | --- | --- |
| One save's reaction, default provider | about $0.008 | about $0.015 |
| The same, if the other provider is selected | about $0.001 | about $0.030 |
| One early guess | about $0.012 | the same |
| One home refresh | about $0.10, as estimated above, plus about $0.005 for rewording | the same |

A refused reaction is asked for once more, which doubles its row. Thinking tokens are left
out because they are not measured here: every 1,000 of them would add about $0.01 on the
default provider's stronger route, and $0.02 on the other's, so both columns are low and the
right one more so. A slower answer is likely too. The evidence for the switch is stand-in
writers, not the production models.

### Earlier rulings this round replaced

- A home line may run to 28 words or 65 Korean characters (was 20 and 50); a reaction to 150
  English characters (was 110), Korean stays at 80.
- A reaction may be an offer with its reason ("~면 어때요?"), not only a statement.
- Home publishes only lines that were scored and cleared, and at most one beside the lead. A
  cleared runner-up may lead when the first is refused.
- A reaction needs its anchor or a word that belongs to that save, not one any save might hold.
- A thought that passed is said over the line that only names what two saves share. The
  earlier save is still shown under it.
- One unreadable row no longer voids a whole score sheet; its line simply has no verdict.
- "~으니까" is plain Korean and allowed; only the formal ㅂ니까 is refused.

## The top of mind states, then a question and a claim (2026-12-28)

The founder: "top of mind는 확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런 thought
provoking questions and claims 있으면 좋을 듯."

**Weaker evidence than the rounds above.** One stand-in wrote the lines, scored them by the
candidate judge's instruction in a separate pass, and changed the instruction between rounds.
It knew which round it was scoring and there was no second judge. No production model was
called. First drafts, one a person, the two places to look taking turns. All people invented,
new each round, and each round's people were written before the wording they tested. A line
passes with 3 or more on all six criteria, read once, nothing invented.

| | People | Lead passes | Question and claim pass | All three pass | Leads built as "not this but that" or "it comes down to" | Refused or flagged by the code checks |
| --- | --- | --- | --- | --- | --- | --- |
| Round 1, the first wording | 10 | 5/10 | 7/20 | 1/10 | 6/10 | 5/30 |
| Round 2 | 6 | 6/6 | 8/12 | 3/6 | 5/6 | 1/18 |
| Round 3, what ships (thin and mundane accounts) | 6 | 5/6 | 8/12 | 2/6 | 2/6 | 0/18 |

Six people a round cannot tell 5/6 from 6/6. Read it as: leads better than round 1, the
lines after them better but a third still fail.

**What failed in round 1.** Leads: two facts set against each other with nothing said about
what follows (2), a reason that did not lead to the thought (2), a pointer to something
unnamed (1). Lines after: they leaned on words from the lead ("그 자리", "this"), stacked an
"if" on another "if", or offered a reason that did not hold.

**What changed.** The lead starts from what is still open, newest first, and looks in other
saves for what it turns on. The bold thought moved to the entries after it. Each entry is
read on its own and holds one idea. After round 2, the examples and one rule turned away from
the "not this, it turns on that" sentence.

**A fault found on the way.** Only a draft's lead and second entry are scored, and the
question was asked for third, so it could never be shown. One draft now writes its question
second, the other its claim.

Before and after, invented people, not the same ones:

- Lead, before: "손이 느린 게 걱정이지만, 환자들이 기억하는 간호사는 빠른 사람보다 이름을 아는 사람이에요."
  (nobody's saves say what patients remember, and nothing follows). After: "내년 회장은 투표
  공지로는 안 나올지도 몰라요. 올해도 할 사람이 없어서 맡은 거였고, 공지엔 둘만 답했으니까요."
- Lead, before: "You keep feeling the groups here are already closed, but the last time
  someone opened one, you said you don't climb." After: "Ripping out sleeve 2 is really a
  question about time: you want Grandpa to wear the sweater, and he sleeps most afternoons now."
- Claim, before: "빨리 다녀오는 것보다 3월 공연을 같이 하고 가는 게 그 자리를 더 오래 지켜 줄지도
  몰라요." After: "언니는 말이 돼야 간다지만, 일본어는 가야 늘지도 몰라요."

**Still open.** The production writer. A person whose saves hold nothing undecided: the one
lead that failed in round 3 only gave their feeling back. In the code, the losing draft's lead
can take one of the two places after the lead, and when neither lead clears the bar a claim
can lead and be called the top of mind.
