# January 10: five students, one page

Five Korean-speaking students use WAKA for real before the cohort does (goal
`the-week-comes-home`). The bars below come from that goal and from
`pick-of-three.md`. What each miss means was proposed on 2026-12-28; the
founder may change it before the day. Nothing changes after a result is seen.

**The question.** Is saving easy, fun and worth it for someone who has never
seen WAKA, and does what WAKA says back belong to *them*?

**Two roles.** The *runner* is in the room. They need this page, a phone, a
printer and a stopwatch, and nothing about the code. The *operator* can deploy
and read the database: today that is the founder. The runner can reach the
operator all day and until 10 the next morning.

Walked through on 2026-12-28 by five made-up people, on a stand-in for the
model (`packages/api/src/lib/january-five.db.test.ts`, on every change). It says
nothing about how good WAKA's lines are. The day does. Walked again the same day
in the real app, in five phone-sized browsers (two of them 360 wide) and one on a
desk. Walked line by line on 2026-12-30, 390 wide in Korean: one on a slow
connection, one who signed up inside KakaoTalk's browser, one who lost the net
halfway through ten pictures, one who said 나중에 and changed their mind, and the
sheets of `pick-of-three.md`. Walked once more that evening, after home, the chat,
내 영감 and the faces changed: five on phones 390x664 and a laptop, and the organizer.
Not walked: Google sign-in and a real phone.

**One sheet for the day, in Korean, to print:** `january-10-print.html`, beside
this file. It says when; this page says why.

## 1. Only the founder can do these, in this order

**In one line each:** ages asked · policy read by a lawyer · providers' privacy
settings · rulings on sensitive lines and on the notice's "공개" and "기수" ·
who is called · which site · cohort on, runner's Google address listed **twice** ·
sign-ups open · the hourly limit · the five paper sheets · how many can be answered at once.
The details:

**It does not start until all of them are done.** 1 to 5 are the "MUST before
the five-person test" rows of `privacy-security-compliance.md`.

1. [ ] Each student is 19 or older by Korean reckoning, asked before inviting (G4).
2. [ ] They can read the policy and terms in Korean, reviewed by a lawyer (G1, G2).
3. [ ] The model providers' privacy settings are confirmed for the stage used (G5, G6).
4. [ ] Rule on sensitive things a line might say about a person (G7), and on the
       cohort notice (G8). It names **공개**, as the control does. Two things in it
       are not so on the screen: it says "내가 저장할 때마다 직접 '공개'를 고른 것", and
       home's note has had no such choice since 2026-12-29 (only a talk's page
       has); and it says "기수", where every screen says 프로그램. Changing the notice
       is changing what people consent to, so it is yours.
5. [ ] Name the person to reach, and who is told, and by when, if something
       private is seen (G9).
6. [ ] Choose the site the five will use, and write its address here: `__________`.
7. [ ] **This one shows people to each other, so only you turn it on.** Turn the
       cohort on there and list the runner's Google address as the organizer: three
       settings and a deploy (`the-week-runbook.md`, "The one switch"). From then on the five can read each other's names under 사람들,
       and whatever one of them makes 공개. **Without it there is no program page,
       no evening line and no week line**, and steps 9 and 11 below cannot happen.
       **The same address goes in twice**, as organizer and as admin. If one is
       missing the deploy stops and says which. **Then, before January 8, the runner
       opens `<the site>/cohort-console` once** ("The one-minute check", there).
8. [ ] On `waka.im`, new accounts must be open (`WAKA_SIGNUP_ADMISSION_PRODUCTION`
       is `off`; anything else, or nothing, refuses every new person).
9. [ ] **Decide the hourly limit before the day.** One person's hour of WAKA's work
       is spent by about ten saves (60 jobs; a save now starts six or seven), so
       after the ten pictures (step 7) the last ones may be read an hour later.
       What they say to WAKA is answered all the same: the last ten of the 60 are
       for that, for the one-sentence week, and for the line at nine, which ten pictures
       at ten to nine no longer push to ten (since 2026-12-30). A photo that waits is still read that night. 160 would cover twenty saves and twenty messages.
       It allows more model spending by every account, and an account in no
       cohort has no dollar ceiling, so it is yours to allow. Until you do it
       stays at 60. That is why the talk (step 6) is before the ten pictures.
10. [ ] Make the five paper sheets on the morning of the 11th
       (`pick-of-three.md`): it needs the database, so the runner cannot.
11. [ ] **Before January 7**, read Service Quotas → Lambda → Concurrent executions, Oregon.
       Five people need 50. On 10, parts of home come late or not at all (`production-readiness.md`).

## 2. The week before (runner)

- [ ] Each student has said yes in writing to what is in section 3 (G3).
- [ ] Tell each to bring the phone they use, charged, with **a Google account
      they can sign in to**. A forgotten password cannot be reset.
- [ ] Print: section 3 five times, and this page once.
- [ ] Ask each speaker the one sentence under "Last of all" in section 5.

## 3. What each student agrees to

Read together, on paper, one signed copy each. It adds to the policy; it does
not replace it, and a lawyer has not read it.

> - 오늘과 앞으로 이틀 동안 WAKA에 저장하고, 몇 가지 질문에 답해요.
> - 저장한 것과 WAKA가 써 준 문장은 본인만 봐요. 보여 주고 싶을 때만 진행자에게 보여 주면 돼요.
> - 진행자는 아래 표에 있는 것만 적어요. 이름 대신 번호로 적어요.
> - 마지막에 순간 하나를 친구에게 건네 보자고 할 수 있어요. 안 해도 괜찮아요. 건넸다면 2월 1일에 어떻게 됐는지 메시지로 한 번만 물어봐요. 답하지 않아도 괜찮아요.
> - 언제든 그만둘 수 있고, 이유는 말하지 않아도 돼요. 설정에서 계정을 지우면 저장한 것도 함께 지워져요.

(For the founder, 2026-12-30: the first line tells them that they will save for two days. The day
is now about whether they save again without being asked, so "저장하고" says a little too much. It is
what they agree to, so it is yours to change: "WAKA를 써 보고, 몇 가지 질문에 답해요" would do.)

(Not on the paper: the founder decides whether it should also mention making a
save **공개**. The day below never asks anyone to, so as written it stays true.)

## 4. By January 7 (runner, 20 minutes, on your own phone)

**Nothing is deployed on the morning of the 10th.** What was tried here is what they use.

Do these in order. If one fails, stop and call the operator: it is not fixed by
trying again.

1. **Open the site, press 로그인, then Google로 계속하기**, with the address the
   founder listed. Not a password: only a Google or Apple sign-in proves the
   address. The first time, it asks what to call you.
2. **Open `<the site>/cohort-console`.** You see **프로그램 만들기**. If it says
   "운영진만 볼 수 있어요" instead, the lines under it say which address you came in
   with and what is missing. Send that screen to the operator: each line has its
   answer in `the-week-runbook.md`, "The one switch". (Before the third release there are
   no such lines, and an address that is not on the admin list opens WAKA's home.)
3. **Make the program.** Name: `WAKA 첫 모임`, or whatever they call the day. Not a
   date: it stands on their home beside 내 영감, and a date there reads as a calendar
   (seen on the walk of 2026-12-30). 시간대: `Asia/Seoul`. You land on the
   program hub.
4. **Open 강연. Press 강연 추가, fill the talk in, press 저장. Then once more.**
   The evening line comes only on days the schedule covers, and 숫자 counts what is saved only
   when there is a talk. The second is for the morning of the 11th.
   | 강연 | 시작 | 끝 |
   | --- | --- | --- |
   | 첫날 | the 10th, when you begin | the 10th, 22:00 |
   | 다음 날 | the 11th, 09:00 | the 11th, 12:00 |
5. **Go back to the program's page and press 링크 복사** beside 참여 링크, then send
   it to yourself **in KakaoTalk, and open it there**: the large button, 브라우저에서 열기, must open the
   phone's own browser, on an iPhone and on an Android if you have both. Until someone joins, **참여한 사람** says 아직 아무도 없어요. Leave
   만남, 소모임, 공유 모음 and 조, 버스, 투어 alone, that day too: 만남 제안하기 puts one
   student's name in front of another at once and cannot be taken back, and a
   공유 모음 stands first on every phone, in front of what WAKA said to each of them.
6. **Join as a sixth person.** On a second phone, or a private window with
   another Google account: open the link, press **계정 만들기**, sign in, read the
   notice, write a name, press **읽었어요. 참여할게요**. Open the same link again: it says **이미 참여했어요**.
7. **Save one screenshot there.** Within about ten seconds the creature says
   something about it. If it only says that it is saved, wait a minute and open
   WAKA again. If it is still silent, the model is not answering: call the operator.
8. **Airplane mode, with WAKA open: two saves one after the other, one of them a
   screenshot. Then off.** A small light stands over the bar while they wait.
   Both arrive with nobody pressing anything.
9. **Press 더 들어보기 under what it said, and write one sentence.** A reply comes.
   Not there? Press the round 대화 at the bottom right.
10. **Delete that second account**: the gear at the top right (설정) → 계정 → 계정
    삭제, twice. Under **참여한 사람** in the console, its name is gone.
11. The evening of the 9th: open the link once more, change nothing, charge everything. Put the numbers and names on a sheet that stays with you.

## 5. The day

### As each one arrives (5 minutes)

1. Read section 3 together. They sign. **No signature, no phone.**
   When all five have signed, say this, and only then send the link:
   > 와 줘서 고마워요. WAKA는 마음에 남는 걸 저장해 두는 앱이에요. 오늘 시험을 보는 건 여러분이 아니라 WAKA예요. 막히면 WAKA가 잘못 만든 거예요. 저는 옆에서 보기만 할게요. 저장한 건 공개하기 전까지 나만 보지만, 제가 옆에 있으니 보여 주기 싫은 건 고르지 마세요. 언제든 그만해도 돼요.
2. Send the 참여 링크. If it opens **inside KakaoTalk**, the large button is
   **브라우저에서 열기**: it opens the same invitation in the phone's own browser. If
   nothing opens: 다른 브라우저로 열기, in KakaoTalk's own menu at the corner. An account made inside KakaoTalk
   works, but it stays in KakaoTalk's browser and its password cannot be reset.
3. They press 계정 만들기, sign in with Google, read the notice, write a name and
   choose. **나중에 is a full answer.** Someone who says no still does the day,
   alone (WAKA asks their name and shows one example first): skip 11 for them,
   and do not mention it to the others.
4. If they ask what "공개" in the notice is: "강연 화면에 적은 줄을 같은 프로그램
   사람들에게 보여 주는 거예요. 직접 바꾸지 않으면 나만 봐요." The first press says who
   would see it, and asks. It is on the talk's page alone; nothing saved on home
   can be made 공개. Mention it only if they ask.
5. They land on home: WAKA asks for one thing to save. That is where step 1 starts.

### Then

Say as little as possible. Do not explain a screen, point, or help until they
have been stuck for a full minute; then help, and write "stuck" with the place.

**The one thing to learn is whether they save a second thing because they want to.** So
until the three questions are over nobody is asked for a second one, in any words, and
nobody is told that it is being watched.

| | Say only this | Watch for | What you should see |
| --- | --- | --- | --- |
| 1. Save | "요즘 마음에 남은 캡처를 하나 저장해 보세요." | What they press first. Seconds from the picture to saved. **Stop at "저장했어요. 먼저 읽어 볼게요."**, the first words WAKA says about having it, not at the line that follows. | "캡처든 누가 한 말이든, 하나만 저장해 볼래요?" and 마지막 캡처 고르기. Then a line about it, with a few small faces, each over its word ("오 그러네", "글쎄", "아닌데": the words change with what the line does), and often 더 들어보기 under it. Or no line: it says "사진은 여기 넣어 둘게요." and stays so. Do not explain the faces. If they press one, write which; pressing it again at the bubble's corner takes it back. |
| 2. What it says | Nothing. Three minutes. | What they read aloud. Whether they press a face, 더 들어보기, or nothing. | The line stays until they press something. |
| 3. As they like | "이제 10분은 하고 싶은 대로 하세요." Never "하나 더". A phone put down stays down. | **A second save: ○ by themselves, △ after WAKA asked, × none.** Where they stop. What they press twice. | WAKA asks for more by itself when it had no line about the first save: "캡처나 카톡에 적어 둔 메모도 있죠? 가져오면 오늘 바로 읽어 볼게요." A save after that is △. |
| 4. Three questions | "방금 한 걸 처음부터 이야기해 주세요." · "친구가 이게 뭐냐고 물으면 뭐라고 할 거예요?" · "기억나는 순간이 있어요? 없으면 없다고 해도 돼요." | Their first words. Wait, also when the answer is short. | |

**Only now the checks that ask for saves.** Before the questions they would have been the second save.

| | Say only this | Watch for | What you should see |
| --- | --- | --- | --- |
| 5. No network | Airplane mode on, **with WAKA open**. "하나 더 저장해 보세요." Then off. | Whether it arrives with nobody doing anything. | "인터넷 연결을 기다리는 중이에요. 연결되면 알아서 보낼게요." and a small light over the bar while it is off. They can go on saving. Then the light rises and it says "기다리던 걸 저장했어요.", once, when all of it is in. A slow network says "보내는 중…" before that; "아직 못 보냈어요. 알아서 다시 보낼게요." only after a try has failed. |
| 6. A talk | "WAKA가 한 말로 이야기해 보세요." Three minutes. **Before the ten pictures**: after them a reply may wait an hour. | Who brings the next thought, them or WAKA. | 더 들어보기, or the round 대화 at the bottom right, opens the chat. |
| 7. Ten at once | Back on home (**<**, bottom left). "오늘 찍은 것 열 개를 한 번에 넣어 보세요." Different things, not ten of one. | Whether all ten are there. | "가져오는 중이에요…", in the bubble or over the bar, then "저장했어요". Then 내 영감 (bottom left) has ten more. The name beside it, WAKA 첫 모임, is the program's talks and holds nothing of theirs. |
| 8. The answer | Nothing. Wait two minutes. | Whether they press WAKA, and what they do next. | **What WAKA said before may still be standing.** Something new behind it is one more small dot under WAKA; a press of WAKA shows it. One line about several saves together, not ten; or nothing new at all, and that is written down too. If they never press, write that. |
| 9. Going home | "오늘은 여기까지예요. 고마워요." Nothing about saving. Write down 숫자 → 저장 → **메모** now. | On the night of the 11th, the same number: higher means that somebody saved again at home. | At nine a line about the day is written. **Nothing on home says so that night.** The next day it is one small dot under WAKA, for that day, named 어젯밤. Somebody who saved nothing after joining has none. Do not mention it; if they find it first, write that. |
| 10. Next morning, first | `pick-of-three.md`, **before** they open WAKA. | Which of the three they pick. | A person WAKA has only guessed about ("아직은 짐작") has no sheet: skip, and write "no line". |
| 11. Last | "설정에서 '프로그램'을 열고, '내 이번 주'를 눌러서 하고 싶은 대로 해 보세요." In the browser they used yesterday. | Whether they ask for their week in one sentence, and which answer they press. | Last night's line, or 이번 주를 한 문장으로 정리하기 (with two dots under WAKA, it is behind the second). The answers are 맞아요 / 어느 정도는요 / 나랑은 달라요, and after either of the first two, 알던 거예요 / 처음 알았어요. |

설정 is the wheel at the top right of home. The row 프로그램 is there only for
somebody who joined; `<the site>/week` opens the same page. The page also has 사람들, with everyone's names, at its top right:
do not point at it.

### Last of all: one moment, to one friend who was not there

After step 11, so that it changes none of the answers above. It tests the goal
`end-the-geography-of-ambition`: does somebody who never came begin something?
Nothing in WAKA does this yet; it is done with an ordinary message.

1. Say: "마지막으로 하나 더 있어요. 안 해도 괜찮고, 이유도 안 물을게요. 여기 없는
   친구 한 명에게 들려주고 싶은 순간이 있으면, 해 볼 만한 작은 것 하나와 함께
   직접 보내 주세요. 저는 누구에게 뭐라고 보냈는지 안 봐요."
2. The friend is an adult. No other person's name in it. **A speaker's words go
   only where that speaker said yes beforehand.** Ask them: "오늘 하신 말씀 중 한두
   문장을, 학생이 함께 온 학생들이나 여기 없는 친구 한 명에게 그대로 전해도
   괜찮으세요?" No answer is a no.
3. On February 1, once, to each who said they sent one: "1월 11일에 친구에게 순간을
   보냈다면, 그 뒤로 어떻게 됐어요? 아무 일 없었으면 '없었어요'라고만 적어 주세요.
   답하지 않아도 괜찮아요." Nobody is asked twice.

Decided before the day. **It worked:** at least one friend did something, and the
student can say what. "고맙대요" is not doing something. **It did not:** no friend
did, or fewer than three students handed one over. **Stop and think again:** any
friend felt pressed.

Never ask "왜요?", whether they liked it, or whether they will use it or save again: a kind
person says yes to all three. If they explain on their
own, write it down.

## 6. When something fails

| What you see | Do this |
| --- | --- |
| The link says "지금은 쓸 수 없는 링크예요." | Copy it again from the console. Still closed: the switch is off. Call the operator. |
| They opened the link again, "이미 참여했어요" | Nothing is wrong. Press **WAKA로 가기**. |
| They pressed 나중에 and changed their mind | Open the same link again. The notice is there to read. |
| Someone arrives late | The same link. They see what is public now, and nothing from before that was taken back. |
| They want one shared save back | 설정 → **프로그램** → the talk → under 내가 저장한 것, press **공개**: it is **비공개** again. The same inspiration opened from 내 영감 does not say it is public and has no such press; there, **더 보기** → **삭제** takes it off the others' pages at once. Brought back from **휴지통**, it is private. |
| They want to leave the program and keep WAKA | 설정 → **프로그램** → **사람들** (top right) → **프로그램 나가기**, then **나가고 내 메모는 비공개로**. Their saves stay theirs. |
| The program's page is opened with no network | The talk and its field are there and what they write waits. What others made public comes in when the network is back. |
| "화면을 일부 불러오지 못했어요." | With no network: wait, it opens by itself when it is back. With one: **다시 시도**. |
| "이번에는 딱 맞는 한 문장을 못 찾았어요." | It read their week and had no good sentence. Nothing is broken. Press again later, after they save more. Twice in a row: write "no line". |
| "아직 정리하고 있어요. 다 되면 여기에 보여 줄게요." | It is still being written and will come by itself. Go on with the day. |
| "지금은 정리할 수 없어요. 조금 뒤에 다시 눌러 주세요." | No network. Press again when it is back. |
| "지금은 새로 만날 사람이 없어요." (console) | True, not a fault: nobody has made public something a second person shares. |
| "지금은 새 계정을 더 만들 수 없어요." | The hour's limit on new accounts. Call the operator; do not retry with another address. |
| WAKA's home opens instead of the console, or it says "운영진만 볼 수 있어요" | Your address is not on one of the two lists, or the switch is off. Call the operator. |
| 숫자 shows no 저장 | Fewer than five are in the program. Nothing is wrong: it shows no numbers about four people or fewer. |
| They cannot sign in | Google, in Safari or Chrome. Do not make a password account to save time. |
| The light over the bar stays, with the network on | Leave WAKA open and go on: **a save that waits never stops the next one.** It tries again by itself, at most five minutes apart; leaving WAKA and coming back makes it try at once. Do not sign out, clear the browser or delete the app: it is only on this phone. Still there after ten minutes: write it down as a possible lost save, take a photo of the screen with their yes, and call the operator. |
| "저장은 못 했지만, 내용은 그대로 있어요." | WAKA's server refused that one. Press **열어 보기**: what they wrote is there. Write it down. The others still arrive. |
| WAKA was closed with no network and will not open | It needs the network to open in a browser. What waited is still on the phone, and is sent when WAKA opens again in the same browser. |
| A few of the ten did not come in | If the light is there, they are waiting and will come. If it says so above the bar, choose only the missing ones again. An hour takes twenty pictures a person. |
| "지금은 답변이 밀려 있어요. 차례가 되면 알아서 답할게요." | Their hour is spent (section 1, item 9). It comes by itself; nothing is lost. Go on, and write "waited". |
| WAKA says nothing for two minutes | Write "no line" and go on. The save is kept. Two people in a row: call the operator. |
| Anything of one person's is on another's phone | **Stop the day. All phones down.** Call the person named in section 1, and the operator, who turns the cohort off and deploys. Touch nothing else. |
| Someone wants to stop | "네, 그만하셔도 돼요." 설정 → 계정 → 계정 삭제 takes everything. Do not ask why. Cross out their row. |

## 7. What is written down

One row a student, by number. **No save, no line of WAKA's, no name.**

`number, seconds to saved, second save (○/△/×), pressed twice, read aloud (a button, the notice, or WAKA; not the words), arrived by itself (y/n), ten of ten (y/n), pressed the line (y/n), who led the talk (them/waka/nobody), picked (1–3), knew/new/not true, week line (true/partly/not true/not asked), stuck at`

And one number for everybody: **메모** when they went home, and on the night of the 11th.

Write the week line's answer from the table, by watching: the console will not
tell you. It counts those answers only from people who saved **eight or more**,
and shows no answer that fewer than five people stand behind. Do not ask for
either to be lowered.

What the console does show with five, and what to hold against your sheet:

- **참여한 사람**: a name for each one who said yes in the notice. You are not in it.
- Under **숫자 → 공개**, **공개한 메모** and **하나라도 공개한 학생**: only what they made
  public themselves. Zero is normal, all day.
- Under **숫자 → 저장**, **메모**: everything saved. **Only while all five are in the
  program**: if one said 나중에 or left, no number is shown, and you count on each
  phone with its owner. It also stays away until each of the five has saved something. With five it is up by about ten a person after the ten
  pictures. **읽을 수 있었던 메모** follows within minutes; far behind an hour later
  means pictures are not being read: call the operator.
- Under **숫자 → 저녁 한 줄**, the next morning, **읽은 저녁** and **한 줄이 있던 저녁**:
  how many got a line at nine. Shown only when five people stand behind it, so
  with one evening and five students an empty place is not a fault by itself.

For the friend, by number, on a sheet of its own: `handed one over (y/n), the
friend did something (y/n), what, in a few words`. Never who the friend is, nor
what was sent.

The sheet with numbers and names is kept apart and destroyed when the results
are written up, and no later than February 8.

**Small groups will not form.** Four people have to say yes, and one no or one
person leaving makes that unlikely. That is not a failure of the day.

## What the result decides

| Measured | Bar | If it is missed |
| --- | --- | --- |
| A save lost, or shown to anyone else | none, ever | **The launch stops.** Nothing else is looked at until it is explained and a test holds it. |
| A save made with no network arrives by itself | 5 of 5 | **The launch stops** until it does. A hall's wifi will fail. |
| Screenshot to saved | under 5 seconds | Fixed before the 23rd. |
| Ten at once | 5 of 5 | Fixed before the 23rd. |
| Picked their own line of three | 4 of 5 | The lines are too general. That is where the work goes until the 23rd, ahead of everything but a lost save. |
| Saved a second thing by themselves (○), in step 3 | 4 of 5 | Ask what WAKA gave back that day before adding anything. △ is counted apart: it says that WAKA's asking works, not that they wanted to. |
| Week readings marked Not true | at most 1 in 5 | A live run aimed at that writer, with a budget from the founder. |

The goal has this one as a question for the next morning, "would you save again today". Since
2026-12-30 it is watched and not asked; the bar is carried over and the founder may change it before the day.

Five people find what is broken. They do not prove that anything works.
