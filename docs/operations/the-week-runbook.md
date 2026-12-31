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
- [ ] **By January 7:** whoever runs the day has opened `/cohort-console` themselves (the one-minute check, there).
- [ ] `pnpm e2e:cohort-burst` passes on the commit that is deployed.
- [ ] The week's schedule is in the console, in Seoul time.
- [ ] Each speaker has said yes or no to being recorded.
- [ ] One phone has joined with the real link, saved a screenshot, and seen it in the cohort.
- [ ] The organizer has signed in **with Google or Apple** at the listed address. A
      password account with the same address is refused: its address is not proven.
- [ ] **Everybody comes in by the program's own link.** `waka.im` lets **50 new accounts an
      hour** in, for everyone together. Whoever comes with a program's link has that
      program's own places instead: **180 new accounts in seven days**, and none once 180
      people are in it. 150 can press in the same minute, from one wifi. Someone who types
      `waka.im` by hand and signs up has no link and counts in the fifty. Signing in to an
      existing account is not limited. **A leaked link** can make at most 180 accounts in a
      week. **링크 닫기** beside 참여 링크 in the console closes that one link: nobody new comes in, whoever is in
      stays, and 링크 열기 opens the same link again. The button is there only when
      `WAKA_ADMIN_HUB_PRODUCTION` is `1` ("The one switch", below). Without it the only way to stop a link is
      to turn the cohort off. **Do not post the
      link anywhere public before the first day, and look at the number of people who have
      joined that morning:** somebody with the link and invented addresses could use its places up.
- [ ] The link has been opened **from KakaoTalk, on one iPhone and one Android**: the large
      button there, 브라우저에서 열기, must open the phone's own browser on the same
      invitation. It uses an address KakaoTalk does not promise to keep, and nobody has
      tried it on a phone yet. If nothing opens: 다른 브라우저로 열기, in KakaoTalk's menu.
- [ ] Students are told to use Google: a forgotten password cannot be reset.

## The one switch, and what it does

**WHOEVER RUNS THE DAY MUST BE ON BOTH LISTS**: the organizers *and* the admins, with
the same Google address. On one of them alone the console does not open for them.

**The one-minute check. Do it before January 8, on the site students will use:**

1. The person who will run the day signs in on their own phone, **with Google**, at the listed address.
2. They open `<the site>/cohort-console`.
3. **프로그램 만들기**, or the program they already made: both lists are right. Done.
4. Anything else says **운영진만 볼 수 있어요**, the address they came in with, and what is missing:

   | It says | What is wrong | What to do |
   | --- | --- | --- |
   | 이 주소가 관리자 목록에 없어요. | `WAKA_ADMIN_EMAILS` | Type **every** admin again, theirs too, and deploy. |
   | 이 주소가 운영자 목록에 없어요. | `WAKA_COHORT_ORGANIZERS` | Add it there, and deploy. |
   | 구글이나 애플로 로그인해 주세요. | A password account | Sign out, and in again with Google. |
   | 이 사이트에서는 프로그램이 꺼져 있어요. | `WAKA_COHORTS` | The switch below was not turned on for this site, or not deployed. |
   | 이 프로그램은 만든 사람만 열 수 있어요. | Another address made it | Only who made a program runs it. They open it, or make a new one. |

   If the address it shows is not the listed one, they came in with another Google account.

**Only the person who makes a program can run it**, so it is made from the address of whoever runs the day.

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
4. Do the one-minute check above. It opens: it is on.

If the switch is on and an organizer is missing, or is not an admin as well, the
deploy stops before it changes anything and says which setting. **To turn it off**,
delete the variable, or make it `0`, and deploy again. Nothing saved is deleted.

The rule is in `scripts/stage-env-policy.mjs`, and
`packages/api/test/sst-config-env.test.ts` holds that empty means off.

**One more setting, to close a link.** The week runs without `WAKA_ADMIN_HUB`, but **링크 닫기** does not
show without it: closing a link is the admin menu's act. To have it, add the variable
`WAKA_ADMIN_HUB_PRODUCTION` (for `dev.waka.im`, `WAKA_ADMIN_HUB_DEVELOPMENT`) with the value `1`, and deploy.
It also opens the admin menu, `/admin`, to everybody in `WAKA_ADMIN_EMAILS`: every program, and the
people in WAKA by name and address. Turn it on before a leak, not during one, since it is a deploy.

**If the deploy stops at "Apply production database migrations"** (on dev, the step for the
database there), run it again. When WAKA is busy, a database change tries for about 15 seconds to
have what it needs, then gives up. It is all or nothing: nothing in the database has changed, the site
is still the old one, and nobody's save is lost. If it stops there twice more, wait for a quieter hour.
If it says something other than *lock timeout*, call whoever wrote the change.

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

## 23일 전에 대표가 정할 것 (2026-12-30)

아래는 코드가 대신 정할 수 없는 것들이에요. 한 줄에 하나씩이에요.

- [ ] **프로그램 하나의 한 달 한도**: 지금은 35달러. 150명의 한 주에는 모자라요. 200달러를 권해요.
- [ ] **한 사람의 한 달 한도**: 지금은 1달러. 많이 저장하는 사람은 먼저 멈춰요. 3달러를 권해요.
- [ ] **AI 회사 계정의 1분 한도와 한 달 한도**: 그 회사 설정 화면에서만 보여요. 우리 한도를 올려도 여기가 낮으면 똑같이 멈춰요.
- [ ] **서버가 한 번에 받는 요청 수**: 1월 7일 전에 Service Quotas → Lambda → Concurrent executions, Oregon에서 읽어 주세요. 150명이 같이 열면 1000이 필요해요. 10이면 거의 모두 오류를 봐요 (`production-readiness.md`).
- [ ] **데이터베이스가 한 번에 받는 연결 수**: 호스팅 화면에서만 보여요. 23일 전에 적어 두세요.
- [ ] **호스팅 회사가 한 번에 받아 주는 사람 수**: 1월 7일에 다시 보세요. 아직 낮으면 Google과 Apple 로그인이 알아서 다시 시도하게 고쳐야 해요. 지금은 흰 화면에 영어 한 줄이 나오면 10분 안에 새로고침하면 이어져요.
- [ ] **`WAKA_TRUSTED_PROXY_HOPS`는 비워 두세요.** 1로 넣으면 같은 와이파이의 모두가 한 사람으로 세어져요. 한 명이 비밀번호를 여러 번 틀리면 옆 사람도 못 들어와요.
- [ ] **링크는 우리 사람들에게만.** 새어 나가면 7일에 180명까지 가입할 수 있고, 콘솔의 ‘링크 닫기’로 그 링크 하나만 닫을 수 있어요. 이미 들어온 사람은 그대로예요. 이 버튼은 `WAKA_ADMIN_HUB_PRODUCTION`이 `1`일 때만 보여요. 미리 켜 두지 않으면, 샜을 때 배포부터 해야 해요. 켜면 관리자 화면(`/admin`)도 함께 열려요.
- [ ] **배포**: 이 변경에는 데이터베이스 변경이 하나 들어 있어요. 23일보다 며칠 먼저 배포하고, 링크로 한 명 가입해 보세요.

**150명의 한 주, 얼마가 드나요** (비싼 쪽이 아니라 지금 기본으로 쓰는 AI 회사 기준, 150명 모두 자기 한 주를 읽는다고 봤어요)

| 한 사람이 남기는 메모 | 한 주 전체 | 35달러가 떨어지는 때 | 떨어지지 않는 가장 작은 한도 | 두 배까지 틀려도 되는 한도 |
| --- | --- | --- | --- | --- |
| 3개 | 약 40달러 | 마지막 날, 한 주를 읽는 중에 | 40달러 | 80달러 |
| 10개 | 약 74달러 | 5일째쯤 | 75달러 | 150달러 |
| 20개 | 약 115달러 | 3일째쯤 | 115달러 | 230달러 |

WAKA와 나누는 대화는 따로 더해야 해요. 답 하나에 약 0.7센트예요.

| 한 사람이 받는 WAKA의 답 | 한 주에 더해지는 돈 |
| --- | --- |
| 10개 | 약 11달러 |
| 30개 | 약 32달러 |

가장 많이 쓰는 경우(메모 20개, 답 30개)도 약 147달러라 200달러 안이에요. 어림이 두 배로 틀리면 넘어요.

- 다른 AI 회사로 바꾸면 메모는 약 59, 92, 139달러, 대화는 10개에 1달러쯤, 30개에 3달러쯤이에요.
- 첫 한 시간에 150명이 하나씩 저장하면 약 9달러, 세 개씩이면 12~26달러예요.
- **한도에 닿으면 학생에게는**: 저장한 건 모두 남아요. 새 생각, 저녁 한 줄, 대화의 답은 오지 않아요. 휴대폰에는 이유가 나오지 않아요. 한 시간마다 다시 확인하고, 한도를 올리거나 다음 달이 되면 밀린 것부터 이어져요.
- **어림이에요**: 두 표는 정가로 계산한 어림값이고, 실제는 두 배까지 다를 수 있어요. 더 적게 어림했을 가능성이 커요.

## During each moment

| When | Organizer | Operator |
| --- | --- | --- |
| 10 minutes before | Save something on their own phone. If it is not kept in 5 seconds, use the fallback now. | Production alarms are all OK. |
| The first talk | The join link on the screen is for the few who have not joined yet. Watch the roster, not the room's phones. | |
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
| `model_gone` | A model cannot be reached any more: it is gone (404, 410, or its provider says that it is retired), or no provider that our privacy settings allow has it (also a 404). Everybody that work is for is failing. | Look at the model that the `[model-gone]` line names. If it is gone, replace it. If it is still offered, find a provider the privacy settings allow, and do not loosen them for it. The daily run also says it in Discord in words, one notice a day for each kind of work. |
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

**When Google or Apple sign-in ends on a page of raw text.** When more people
come at once than the host runs for us, it turns the way back from Google or
Apple away itself. The person sees a short line in English on a white page,
nothing of WAKA. Our code did not run and what Google or Apple sent back is
not used up: **reloading that page within ten minutes finishes the sign-in.**
With Apple the browser may first ask whether to send the form again: yes.
After ten minutes, open WAKA and press the button again. Nothing of theirs is
lost. No alert says it happened.

Say this when somebody shows you that page:

> 이 화면을 한 번 새로고침해 주세요. 그러면 이어서 들어가져요.

*Reload this page once. It carries on from there.*

We leave it so while the host's limit is being raised. If the limit is still
low after January 7, the page gets a small helper that reloads by itself, for
the sign-in addresses only.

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
