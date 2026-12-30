# The week: one page

For the January cohort (goal `the-week-comes-home`, task H4). Students' words
are never opened to diagnose anything: every check below reads counts, codes
or the student's own phone.

**Two roles, named before the first talk.** The *organizer* is in the room and
speaks to students. The *operator* has the AWS console and Discord open. One
person can be both, except during a talk.

| Role | Name | Reach them at |
| --- | --- | --- |
| Organizer | | |
| Operator | | |

## Before the week

- [ ] Rulings 1–4 and 7 in the plan read **Confirmed**.
- [x] The two model ceilings are confirmed (2026-12-27): US$1 an account and US$35 a cohort, a month.
      `COHORT_MODEL_CEILING_USD` in `packages/api/src/lib/model-budget.ts`.
- [ ] The three settings are made for the site students use, and deployed ("The one switch", below).
- [ ] `pnpm e2e:cohort-burst` passes on the commit that is deployed.
- [ ] The week's schedule is in the console, in Seoul time.
- [ ] Each speaker has said yes or no to being recorded.
- [ ] One phone has joined with the real link, saved a screenshot, and seen it in the cohort.
- [ ] The organizer has signed in **with Google or Apple** at the listed address. A
      password account with the same address is refused: its address is not proven.
- [ ] **Decide how 150 people make an account.** On `waka.im` only **50 new
      accounts an hour** are let in, for everyone together (`createHour` in
      `packages/api/src/lib/signup-admission.ts`, which allows no more). With the
      link on a screen, a hundred would be told "지금은 새 계정을 더 만들 수 없어요". Send
      the link in groups of 40, an hour apart, before the first day, or have the
      founder decide to raise it. Signing in to an existing account is not limited.
- [ ] The link has been opened **from KakaoTalk, on one iPhone and one Android**: the large
      button there, 브라우저에서 열기, must open the phone's own browser on the same
      invitation. It uses an address KakaoTalk does not promise to keep, and nobody has
      tried it on a phone yet. If nothing opens: 다른 브라우저로 열기, in KakaoTalk's menu.
- [ ] Students are told to use Google: a forgotten password cannot be reset.

## The one switch, and what it does

It is off on both sites until somebody turns it on. **Turning it on is three
settings and a deploy; no code changes.**

1. On GitHub, in this repository: **Settings → Secrets and variables → Actions**.
2. Set three things. For `waka.im` the names end in `_PRODUCTION`; for
   `dev.waka.im`, in `_DEVELOPMENT`.

   | Tab | Name | Value |
   | --- | --- | --- |
   | Variables | `WAKA_COHORTS_PRODUCTION` | `1` |
   | Secrets | `WAKA_COHORT_ORGANIZERS_PRODUCTION` | the organizer's Google address; several with commas |
   | Secrets | `WAKA_ADMIN_EMAILS_PRODUCTION` | **the same address too**. A secret cannot be read back, and a new value replaces the old one: type every admin again. |

   The two addresses are secrets, because a variable is printed in the deploy's log.
   `waka.im` deploys from the GitHub environment `production`: if one of these names
   already stands under *Environment secrets* on that page, change it there, for it wins.
3. **Actions → Deploy production** (or **Deploy dev**) **→ Run workflow**, on `main`
   (or `dev`), and wait until it is green. Leave its other choices as they are.
4. Sign in with Google at the listed address and open `/cohort-console`. It opens:
   it is on.

If the switch is on and an organizer is missing, or is not an admin as well, the
deploy stops before it changes anything and says which setting. **To turn it off**,
delete the variable, or make it `0`, and deploy again. Nothing saved is deleted.

`WAKA_ADMIN_HUB` is not needed. The rule is in `scripts/stage-env-policy.mjs`, and
`packages/api/test/sst-config-env.test.ts` holds that empty means off.

| Who | What changes the moment it is on |
| --- | --- |
| Someone in no cohort | Nothing they can see. |
| A listed organizer | `/cohort-console` works: make a cohort, set its talks, read the roster (names, never words), suggest meetings, propose and approve pods, read counts. |
| Anyone with the join link | Reads the notice and says yes or no. Nothing is shared by joining. |
| A student who joined | Their settings have a row, 프로그램, that opens its page (`/week` opens it too). The day after an evening line, home has it behind the thought, one small dot, for that day. A save *they* put in the cohort is seen by classmates under its talk, by name. Who else saved the same, meetings, their own week read back, tonight's line, a pod if they say yes, the talk's note, and the iPhone shortcut. |
| Everyone's bill | Each member's account stops answering at US$1 a month, the cohort at US$35. Every save is still kept. |

**What stays off.** Sharing a principle needs `WAKA_SHARED_PRINCIPLES` as well,
and introductions between strangers need their own switch.

**Off again** is the same change taken back. Every door closes; leaving,
saying no to a pod and taking a save out still work; nobody loses a save.

**Rehearsed** by five made-up people through the whole app, January 10 from the
link to the next morning (`packages/api/src/lib/january-five.db.test.ts`), and
by thirty made-up students, whole week, on every change:
`packages/api/src/routes/cohort-rehearsal.db.test.ts`. After each stage every
one of them opens every page, and it stops if anyone is sent a word, an address
or a yes that was not theirs to see. It runs on a stand-in for the model, so it
says nothing about how good the lines are; January 10 does.

## During each moment

| When | Organizer | Operator |
| --- | --- | --- |
| 10 minutes before | Save something on their own phone. If it is not kept in 5 seconds, use the fallback now. | Production alarms are all OK. |
| The first talk | The join link on the screen is for the few who have not joined yet (50 new accounts an hour). Watch the roster, not the room's phones. | |
| The last 5 minutes | Say "keep one thing". This is when everyone saves at once. | Watch Discord. |
| Each evening | Open **만남** in the console, press **만남 제안하기**, and confirm once. | Read the day's fault codes (below). |

## After each talk: what the speaker was saying

In the console, open **강연**, tap the talk, and scroll to **녹음 또는 받아쓴 글**
(*Recording or transcript*). One field takes either. A transcript is quicker, keeps
no sound, and costs nothing to match.

1. Write down the time the recorder was started, to the second. Everything is
   placed by it.
2. Get a file **with times in it**. From Tiro, that is its command line tool:
   `tiro notes transcript <note> --format md --output talk.md` (or
   `--format json`), with times left on. **Tiro's app exports PDF and Word, and
   neither can be read here.** `.srt`, `.vtt`, and a `.txt` whose lines start
   with a time also work. With none of these, send the sound.
3. Choose the file. If it says it has no times, nothing was sent.
4. Check the time. For most files it is when the recorder was started. When the
   label says *The first words were said at*, the file brought its own clock and
   filled it in: compare it with the schedule.
5. Tick that the speaker agreed, only if they did, and send.
6. **Check one.** Mark a line on your own phone during the talk; afterwards the
   words beside it should be the ones you heard. If they are early or late, take
   it down and send it again with the right time.

Send it within a week of the talk: a phone holds a mark for up to seven days,
and WAKA holds the transcript for seven days after it is sent. **Taking it down**
removes the transcript and every quote made from it, at once, even with the
cohort off. Speaker names are removed before anything is sent, but a name *said
aloud* in a question is part of the words. If a talk's questions were private,
delete that part of the file first.

Try step 2 with a two-minute test recording before January 10. No real Tiro file
has been read by WAKA yet.

## What an alert means

All of these arrive in Discord as *ApplicationFault*. The `code` field in the
API or worker log says which.

| Code | What happened | What to do |
| --- | --- | --- |
| `save_failed` | The server could not keep a save. The phone still holds it and sends it again. | Two in five minutes: use the fallback. |
| `queue_late` | Work waited more than ten minutes before anyone took it. Saves are safe; readings are late. | Say "it will answer later". See `queue-recovery.md`. |
| `cohort_spend_half`, `cohort_spend_most` | The cohort has used 50% or 80% of its month. | At 80%, decide: raise the ceiling, or let readings wait. |
| `provider_failure` | The model provider refused or did not answer. | Nothing in the room. It retries. |
| `api_5xx` | Another request failed. | Look at the route in the log. |

At a ceiling **every save is still kept**. WAKA only stops answering, and looks
again every hour. Search by meaning and recall cannot wait, so at a ceiling they
answer that they are unavailable, and no model is asked. Raising a ceiling is a
change to the file above and a deploy. Costs are counted per finished job and
per finished request, so a worker that dies midway is not counted. The ceilings
cover members of a cohort while `WAKA_COHORTS` is on; an account in no cohort
has no dollar ceiling, only the hourly limits.

What people see then. A student's home says "WAKA가 잠시 쉬고 있어요. 저장한 건 모두 여기 있어요." where it
would say that it is still reading; thoughts already written stay and come first. In a chat: "지금은
WAKA가 쉬고 있어요. 쓴 말은 여기 그대로 있어요. 다시 깨어나면 이어서 답할게요." It does answer, within the hour
after the ceiling is raised or the month turns. Neither says why. Somebody who writes that they
want to die, or are being hurt, is answered at once all the same. The organizer sees on the
program's page that half, most or all of the month is used: never an amount, never about one person.

**One person's hour.** About ten saves an hour are answered as they come
(`MODEL_BUDGET_JOBS_PER_ACCOUNT`, 60 jobs; a save starts six or seven). Past that everything is
kept, and what WAKA says about it waits until the hour frees. The last ten of the
sixty are for somebody who is waiting: a chat reply, and the line about the newest
thing saved. So a talk after ten pictures is answered, for about ten turns. Past
those it waits too, and nothing on home says so.

**What no alert will tell you.** A phone that never reaches the server (venue
wifi) is invisible to us, and so is a queue no worker is looking at. That is
why the organizer saves on their own phone before every moment.

## The fallback

Say this, in Korean, as soon as saving is in doubt:

> 지금은 WAKA 말고 휴대폰 카메라로 찍어 두세요. 오늘 저녁에 한 번에 옮길 수 있어요.

*Use your phone's camera for now instead of WAKA. You can move it all across this evening.*

1. Students screenshot and photograph as they normally would.
2. In the evening each opens WAKA, presses the picture button in the bottom bar
   and chooses the day's pictures. **More than six at once** come in by
   themselves, one save a picture. Six or fewer open as one page, saved as one.
   **Twenty pictures an hour** is the most one person can send: the rest are said
   not to have come in, and can be chosen again an hour later.
3. A save already marked as waiting on a phone needs nothing. It is sent when
   the phone is back online and WAKA is open.

## If something private was shown

Turn `WAKA_COHORTS` off and deploy. The cohort closes for everyone; every
student keeps their own saves, and can still leave or take a save out. Then
find out what happened.

## After

- Day 3: students are asked to read their week.
- By day 10: propose pods, review each, approve.
- Paste `cohort-baseline.ts --mission <cohort id>` into the goal's Log.
