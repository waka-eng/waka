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
