# Stronger principles: what the eval runs already say (2026-12-13)

The founder's aim: a few lines of principles should do the work of hundreds
of saves, for less reading, compute and time. This reads every judging done
so far (no new spend) for why principles lose to raw saves, and ranks what
would change that.

## The numbers, per question

Two shapes of test were run (`tools/eval/context.ts`). "Alone" is the
principles page alone against the newest raw saves cut to the same length
(seven judgings, 1C, 4G and the Form N control). "Talk" is Talk's context
(principles, top of mind, retrieved saves) against the same retrieved saves
alone (nine judgings: 1C, 4G, a year of saves).

| Persona | Question | Alone W / T / L | Talk W / T / L |
| --- | --- | --- | --- |
| ines | audit offer | 0 / 1 / 6 | 7 / 1 / 0 |
| ines | scholarship refund | 1 / 0 / 6 | 1 / 3 / 4 |
| ines | tía's renovation | 0 / 0 / 7 | 2 / 3 / 3 |
| jiho | 추석 with mom | 0 / 0 / 7 | 6 / 1 / 1 |
| jiho | free weekend | 0 / 0 / 7 | 8 / 0 / 0 |
| jiho | platform lead offer | 0 / 0 / 7 | 2 / 3 / 3 |
| maren | charge nurse | 0 / 0 / 7 | 4 / 3 / 1 |
| maren | three free days | 0 / 0 / 7 | 7 / 1 / 0 |
| maren | stay with sister | 0 / 0 / 7 | 1 / 2 / 5 |
| rafa | head chef offer | 1 / 0 / 6 | 2 / 5 / 1 |
| rafa | anniversary trip | 1 / 0 / 6 | 5 / 1 / 2 |
| rafa | next season's menu | 2 / 2 / 3 | 5 / 2 / 1 |

Alone, principles lose 76 of 84. That is the founder's efficiency question
answered today: line for line, a principle carries less a model can use than
a raw save. Beside the saves, they help on some questions and hurt on others.

## Why they lose (the judge's own reasons)

1. **No direction.** Nearly every "alone" loss names where the person is
   heading now, which the newest saves carry and principles do not: "her
   emerging commitment to midwifery", "the succession of mom's shop already
   becoming concrete", "design work she is already claiming at Lupe's".
   Principles are written to last; the decisions people ask about turn on
   what is changing.
2. **One side of a tension.** Winning answers weigh two pulls (stability and
   design, the charge role and midwifery, fixing and staying). A principle
   states the side it picked.
3. **A principle can steer the answer wrong.** ines's only principle, "Handle
   the family's tax and financial aid paperwork…", is a duty she carries while
   putting off what she wants; answers that read it sent her refund to family
   bills (lost 4 of 8 in Talk). maren's "stay with people over fixing" is
   stated as settled when her saves show her still learning it; the judge
   preferred answers that called it "still developing".
4. **Too few.** One or two principles a person, against four or five things
   that matter. A question about something no principle covers goes to the
   saves.
5. **The page is mostly not principles.** On the year run, the principle lines
   are 5 to 11% of `principles.md`; the cited save quotes 23 to 48%; the rest
   the preamble and save ids. The preamble frames principles as constraints
   that "bound decisions", which invites an answerer to obey a rule rather
   than weigh a person.

## What would make them win, ranked

1. **Direction in the principle** (cause 1). Each principle carries its
   trajectory from the time axis: "more and more, X over Y, since spring".
   The closest thing tried, Form N ("what they reach for now", on
   `claude/reaching-principles`, unmerged), scored the best against raw of any
   form (9 / 6 / 8). Revisit it with the time axis rather than a free-text
   line.
2. **Keep the tension** (cause 2). Write "X, though Y still pulls" when the
   saves show both, and mark which way it is moving, instead of "X over Y"
   picking a winner.
3. **No duties, no settled traits** (cause 3). Done on
   `claude/stronger-principles`: the writer is told an obligation carried for
   others is not a choice, and a choice still being made is worded as such.
4. **A portrait, not a ration** (cause 4). Five to seven lines that together
   cover every recurring part of the person, written from all the saves,
   instead of rules that each wait for three gathered signals. The efficiency
   test is the portrait alone (about 800 characters) against raw at the same
   length and against all the saves.
5. **A compact rendering for handing over** (cause 5). The lines, one short
   quote each, no ids, and one line of framing ("what matters to them; weigh
   it, do not obey it"). `principles.md` is a fixed contract for agents (ids
   for `waka_get_inspiration`, saves under each rule at the founder's ask),
   so this would be a second rendering, not a change to it: the founder's
   call.

## How to know

One run on the year of saves (pipeline about $1.95, three Talk judgings about
$1.60) measures 3; the same run with `--form` unset adds the "alone" number.
A portrait (4) needs a small eval-only writer, then the same judgings.
