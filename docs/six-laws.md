# Six laws, derived from what the founder actually said

Every design complaint in this product's history has been one of six things.
This document exists because the complaints kept arriving **one screen at a
time**, and each was fixed on the screen it arrived on — so the same law was
broken on four other screens nobody had looked at yet, and the next complaint
was inevitable.

Founder, on exactly this: *"really synthesize everything I told you to find
what else you should fix so that I don't feel this way for other parts of the
experience that I haven't pointed out yet."*

So each law below carries the quotes it was derived from, and — the part that
matters — **where it is probably still broken**. A law with no "where else" is
a law that has not been taken seriously.

---

## Law 1 — A control names exactly what it does, and does exactly what it names

> *"I didn't realise clicking on top of mind would leave me there."*
> *"make settings look like settings"* (pointing at a cog that didn't)
> *"this also is so useless"* (the "Close menu" row)
> *"rather than keep, say save inspiration for the button"*
> *"so many different buttons that I have no idea what its supposed to do"*

*(An earlier draft of this law also cited "why red" as colour used
decoratively. The full-transcript audit traced that message and it was about a
red row in Claude Code's own background-agent list — a batch killed by a
session limit — not about anything in the product. There is no red in
`claims.css`, `chat.css` or `home.css`. The quote is removed rather than
reinterpreted: a law argued from evidence has to drop the evidence that turns
out not to be evidence, or the law is just an assertion with decoration.)*

Five separate reports, one law. "Top of mind" changed the surface **and** the
owner, so it did more than it said. "Keep" was a verb that didn't name the
act. "Close menu" named an act nobody wanted. The chat console's controls
named plumbing. Red meant nothing, so colour was doing decoration.

**The test:** cover the screen and read the label aloud. If a person cannot
predict what happens, or if something *else* also happens, the control is
lying.

**Where else to look:** every icon-only control; every control with a side
effect beyond its label; every place colour or weight carries meaning that
isn't stated.

2026-12-26, *"i feel like we're not simplifying and making it the most
frictionless experience possible enough"* (home's bar on a phone): the pill
was drawn as a field, one word with a picture and a microphone at its end,
and it was a button. A tap left home for a separate page with its own date
line, its own toolbar and its own "Save", to write one sentence. **What is
drawn as a field is a field.** Now the caret goes into the pill where it
stands and the keyboard comes up under it; the pill grows upward with the
lines; the arrow that saves is drawn only once there are words, and it is the
notepad's own save, on the notepad's own draft, so nothing about keeping
changed. This sets aside two earlier rulings for words alone, on purpose:
*"i want save to open up a notepad"* (#463) and *"make this bar shorter so it
doesn't feel like a text [field] like chat"* (2026-11-10); at rest the pill
still hugs its word. The notepad stays for a picture, a recording, a saved
note and a draft that already holds one of those. Where else: the bubble's
"Save an inspiration" and the empty archive's "save" still open the notepad
for words alone; a picture or the microphone pressed while words wait in the
bar starts a fresh note and sets those words aside until it is done.

2026-12-26, home's one box (a question goes to chat, a thought to a save): a
thought sent to chat by mistake had no way to become a save. **Closed here:**
the person's latest message in a chat carries one quiet save mark; one press
saves those words (keyed by the message, never twice), the mark lights and
stays lit, and the message stays in the chat. This closes the item the
one-box piece logged as open under this law.

2026-12-29, broadcasted inspirations ("All caught up." said while more waited):
tapping Home's broadcast bubble opened only the single newest list, and deciding
the last card of a list skipped any earlier undecided cards — so the end screen
said "All caught up." while other broadcasts or earlier cards in the same list
were still waiting. **Closed here:** Home's bubble and Shared cards now open
`/lists/waiting`, one queue across all waiting broadcasts; deciding the final
card wraps to the first undecided card; `/lists/waiting` checks once more before
saying "All caught up."; and scoped views (`/lists/:id` direct links and
Archived cards) end with "That's all of this one." instead.

2026-12-26, *"one box, save by default; a question mark or an open chat sends
to chat"*, after *"Audit e2e experience against ... How easy it is to save
and chat"*: home had one place to type a thought and a different door, with
its own page and its own field, to type a question. **One box, and its button
shows what the press will do before it is pressed.** Words typed in home's
bar are saved; words that end in a question mark (`barSendFor`, the whole
rule, in `lib/bar-send.ts`) start a chat with them as the first message. The
ring holds the arrow for a save and the chat glyph for a chat; the other of
the two stands bare beside it while the caret is in the field (where the mic
stands otherwise), and one press turns them over. No word explains it. A wrong guess costs one press either way before sending, and a
question that was saved carries "Chat about this" on the bubble that said
"Saved". A chat that does not start leaves the words in the field and says
so over the bar. This sets aside, for home's bar: *"THE ANSWER IS NOT A MODE
… deciding after you type is an action"* and *"NOT AUTO-DETECTED from a
trailing ?"* (both notes in `Home.tsx`, kept there with the date they were
replaced). The round Chat stays, because it is the only way from home to a
chat that already exists; it steps out while the ring holds the chat glyph,
so two never stand side by side. Where else, still open: a thought sent to a
chat by mistake has no one-press "save this" on the chat page (the chat
screen is being redrawn on another branch); a draft holding a picture is
still written in the notepad, where a question mark sends nothing to chat.

2026-12-27, the past chats on a desktop with a mouse, *"삭제 위치도 좀 이상하고"* and *"새 대화도 버튼 좀 쓸데없이 큰 듯"* (and of the app that morning: *"이거 말고도 좀 이상한 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인 이쁘게 좀 고쳐봐"*):
with a mouse there is no pull and no hold, so the word Delete came up under
the pointer on hover, at the end of the second line INSIDE the card whose
whole face opens the chat (measured at 1440x900: the card 551 to 1021, the
word's press 977 to 1021 by 44 tall, over the card's corner). Unseen, it
still took the press: a slip in the corner of any row erased that chat at
once, with no question and no way back. A chat is erased now the way an
opened save is (`NoteTools`: "the ⋯ keeps the verbs about the note away
from Save"): a quiet ⋯ at the row's end opens the row's own menu and Delete
is a row of that menu. The ⋯ is all a slip on the card can reach, and it
erases nothing. With a pointer the ⋯ shows while its row is under it; from
the keyboard it is the stop after the row, Enter opens the menu, Enter on
Delete erases, and the keyboard lands on the next chat; on a phone the row
is pulled left or held as before and the same menu opens (the sheet from
the foot that ⋯ is on a phone). A press that puts the menu away does not
also open the chat under it. The card is 428 wide at rest, under the
pointer and with its menu open (258 at 390). **A destructive word never
stands on the control that does the row's main act; it is one deliberate
press away from it, on every kind of pointer.** Replaced: "Delete ... over
the card's own corner at the end of the row's second line" (2026-12-26),
and "with a pointer it shows on hover, as before". "dont confirm and just
delete" (2026-11-26) stands: no question is asked; with a mouse it is now
two presses (⋯, Delete) where it was a hover and one. Where else: Trash's
Bring back and Delete stand beside a row that is not a press, which is
right; any future row that is one whole press and can be erased. Not
verified: VoiceOver on a real phone.

2026-12-27, *"이거 커지기 보다 그냥 노트 화면 열던게 나았던거 같음"* (rather
than this growing, it was better when it just opened the note screen), on a
desk, of the pill that grew into a field under their press on "남기기".
**The two 2026-12-26 rulings above are withdrawn: "what is drawn as a field
is a field" (a thought is typed in the bar) and "one box" (a trailing
question mark sends the words to a chat).** The ruling they replaced stands
again, whole: *"i want save to open up a notepad"* (#463), *"make this bar
shorter so it doesn't feel like a text [field] like chat"* (2026-11-10),
*"THE ANSWER IS NOT A MODE"* and *"NOT AUTO-DETECTED from a trailing ?"*.
The pill's words are a button that opens the notepad with the caret ready;
the bar never holds a field, never grows and draws no send of its own; a
picture and the microphone open the notepad on a fresh page, as they did. A
question written in the notepad is saved like any other words, and the chat
about it is one press from where it lands ("Chat about this"). The round
Chat is the way to a chat. Kept from that day, because none of it was about
typing: the pill on the centre line in every state, no round Chat with
nothing saved unless a chat stands, what home says after a save, the lines
said once. Gone: `lib/bar-send.ts`, the bar's field, its ring and its four
strings in both languages. Where else, still open: a brand-new person with
nothing saved has no way from home to ask a question until the first save
(no round Chat, by the 2026-12-26 ruling, and nothing typed starts one now);
the chat page's one-press save mark on a message was built for thoughts the
one box sent there by mistake, and has lost that reason.
2026-12-27, *"아직 연결되지 않은게 있다고 대화 유도해놓고 이따구면 좀...ㅎ"*
(home said one of the saves is not connected yet, offered "이 내용으로
대화하기", and the chat arrived empty with a grey apology over the bar).
Cause: the bubble's foot offered a chat under EVERY line and sent the said
SENTENCE as the subject (`Home.tsx`, the generic foot), while the server
opens a chat only on a stored line, principle or save, a catalogue prompt,
or the day's sentence in its own wording (`conversation-opening.ts`,
`prepareConversationOpening`; `routes/conversations.ts` answers 409). Three
kinds died that way: the unconnected-save line, the day's activity sentence
in Korean, and the creature's own offer. **A line offers a chat only if the
chat can open on it** (`lib/chat-offer.ts`): the unconnected-save line opens
on the newest save nothing cites and that is older than the field's three
days; "still on your mind" on the newest save of the last two weeks; the
day's sentence on the newest save; the creature's offer opens a new chat;
a status, a date, a trouble and the quiet lines offer none. The save is
read whole at the press, so its words are the ones the server holds; a save
gone since opens a new chat, never an apology. **REPLACES "no matter what
the character is saying, clicking on what it says should open up a chat"
for lines with nothing stored behind them.** Held by
`test/chat-from-line.test.tsx`, which walks every kind through the server's
own rule and keeps a control that still lands on the gone state. Where
else, not changed: the waiting page's line in `PrinciplesGround` still sends
its sentence (it is a catalogue prompt, so it opens); not verified against
the founder's real data.

2026-12-27, the desktop audit, SET-05, *"two rows that both say only '지우기' (remove), each under a 12px label that sits outside the row's inset; the labels are the content and the acts look like the rows"*:
on Account each passkey was a small label over a row whose only word was
its act, so the list read "Remove, Remove". Each passkey is one row of
Account's list now: its name at the left in the row's size, Remove a word at
the row's end, named aloud with the passkey it removes. **A row names its
thing; its act is a word at the row's end.** Applied in the same commit to a
signed-in device (name over its state, its Disconnect at the end) and to
every confirm under Settings (Cancel at the row's left, the act at its
right). Where else to look: the Trash shelf's rows; a chat row's menu.

2026-12-30, home's faces on a phone, *"이뫁콘만 있으니깐 뭐가 뭔지 모르렜음"* (with only
the emoji I can't tell what is what). Cause: each face had its word only until one had
been pressed on two different days, on the guess that they were learned by then. They
were not. **A mark of our own making carries its word every time; being used twice is
not being understood.** Applied: the word stands under every face, for everybody, and
the count of days is gone. Held by `test/line-reactions-home.test.tsx`. Where else to
look: any press on home, in a chat or on an opened 메모 that is only a drawing WAKA
invented. On a window 501 to 630 tall the way on under the faces waits until one is
pressed, as it did for a newcomer; it wants a place beside them.

---

2026-12-28, the empty note's hint (founder, on a phone: *"the placeholder
text feels like it's a already written text, and then the current
placeholder text is also kind of the meaning is just kind of weird"*).
"마음에 남은 것" ("What stayed with you?") is a noun that reads as a title
already written, and says nothing about what the page takes. It is now
"영감 저장" ("Save an inspiration") on every save field, in the founder's own
words the same day (*"그냥 영감 저장 이렇게만 해"*, over "적거나 붙여 넣어
보세요", which read oddly), and the note's is drawn by the page itself, well under the words' ink. MEASURED
in the founder's own screenshot: the iPhone drew the browser's placeholder
in pure white, brighter than writing, though it was given 0.62 ink; two
other engines here drew it dim, so why is not known, only that the page no
longer depends on it. Replaced: that wording, and the browser placeholder.
Held by `test/compose-page.test.tsx`.

2026-12-28, one save at a time, found by the rehearsal of the January 10 test
(*"While one save waits, the next cannot be written"*). With no network the
note kept the save, said it could not confirm it, and Save on the next thought
was dead (Law 1: a control that cannot do what it names; the bar still said
"저장하기"). **The rule: saving is never held by the last save. What cannot go now
waits on the device and says so; it is never called saved before the server has
it.** A save that has not landed in 3 seconds leaves the note for the outbox the
week's page already had (`lib/week-outbox`), pictures and all. The press is
answered by the creature (waiting for the network, it sends itself), one still
light stands over the bar however many wait, and as each lands that light rises
into the creature, which then says "저장했어요". No count. Tried first and put
aside after looking at it: the reason only in a line over the bar, with the
bubble left alone; the creature then asked for "just one save" under a save just
made. The asks for a first save and for photos now wait while anything waits.
Held by `test/week-outbox.test.ts`, `test/home-capture-recovery.test.tsx` and
`pnpm e2e:saves-wait`, a real browser cut off for real. Where else, still open:
a chat message sent with no network, a correction, an edit of a saved note; and
the page itself does not open in a browser with no network.

2026-12-28, home's bubble on a desk, *"speech bubble 누르면 이게 보이고 길게
누르면 이게 보인다는건 전혀 유저가 모를 듯ㅋㅋ"*. Two gestures, neither said on
the screen: a press opened the saves and cut the line at four lines, a long
press rose a sheet with "Not quite", Edit and Share. **The rule: nothing is
reachable only by a long press, a pull, a swipe or a hover; the visible way
comes first and the gesture is a shortcut to the same thing.** The bubble has
one small chevron under its words, and one opened state: the line whole,
however long; its saves, which scroll if anything must; the three acts as
plain words; the chat act. The creature steps down to stand clear of it, or
is out of sight where the bar leaves no room: never half behind the words. Drawn three
ways (boxed saves, acts above the saves, saves as hairlined lines); the third
was kept. **REPLACES** the long press and its sheet (2026-11-26), the page a
long line opened on (`WholeLine`, 2026-12-26) and "nothing new is drawn to
say so" (2026-12-27). The sweep: a past chat's ⋯ (Delete) was unseen on a
phone, reachable by a pull or a hold only, and on a desk by hover only: it
is always drawn now (**REPLACES** "a finger: unseen and unpressable",
2026-12-27). Already had a visible way: a Trash row (a press on its card), a
review card's throw (its answers in words), a sheet's pull down (its grip is
a button), the edge swipe (the bar's "<"). A picture opened whole zooms by
double tap, double click or pinch, as pictures do everywhere, and hides no
act. Held by the last test of `test/reading-bubble-text.test.tsx`, which
names every listener for a hold or a right click with its visible way.

2026-12-28, the third look, of a principle's card: the whole card opens and
nothing on it said so. It wears the small mark every row that leads on wears.
In the same round: the principle share's
"수정" and "꾸미기" are one fold, its words first; a new note and an opened one
say their moment in one form; a picture's centred words are evened as the
page's are. Held by `test/page-trouble.test.ts`, `test/principle-share.test.tsx`
and `test/principle-artifact.test.ts`.

2026-12-28, the screens looked at again as a first-time person, *"one shape
for one job"*. A save that did not reach the server had two buttons and one
of them was dead: "다시 시도" over a dim "저장" in the note's bar; while it was
on its way, "저장하는 중…" stood beside a dim "저장", broken over two lines on
a phone (MEASURED at 390x664: 45px between the tools and the button). An
opened save that failed said "저장하지…" there and nothing else, cut to four
letters, in both languages. **A save has one button.** Under way it gives its
place to the three lights; failed, the bar's first line says so whole, and
the button that did not save is the one that says "다시 시도". The same on the
note being written and on an opened save (`AuthoredSaveNotice` `inBar`,
`noteBarSave`, `data-said`), as a chat's Send already becomes "다시 보내기".
Home, where there is no such button, keeps the words with the sentence,
centred. Held by `test/note-bar-trouble-line.test.ts` and
`test/authored-save-notice-ask.test.tsx`.

2026-12-28, the same walk, an open principle's row was a word, a pencil and
one or two bare arrows; "↓" beside a sentence reads as download, and it means
"matters less to me". Three were pictured at 390x664: the marks, a ⋯, words. A
⋯'s menu is cut by the list the card stands in and hides what fits; so every
act is **a word in one row**: Chat in full light, then Edit, Matters more,
Matters less, standing back. A step that goes nowhere is still not drawn.
**REPLACED:** the pencil and arrows of 2026-12-26 ("words on the left, marks
on the right"). Where else: none left; a save's and a line's other acts are a
⋯ whose rows are words. Held by `test/home-navigation.test.tsx`.

2026-12-28, the same walk, a search on a phone. The field stands where the
month's name was, so a save found in October said "14일 (수)" and nothing else,
in December. While there are words in the field the first month is named in
the thread, as the later ones always were; a desk kept its month and needed
nothing. Held by `test/archive-days.test.tsx`.

2026-12-28, the same walk, a failing save at 1000x760. The sentence shared its
line with four of the tools and the fifth fell under it; a wait's three lights
stood among the tools rather than where Save had been, their tops cut off as
they rose. The sentence has its line at every width now, and the lights stand
at the bar's end, whole. Held by `test/note-bar-trouble-line.test.ts`.

**2026-12-28, an audit of every press ("the most frictionless and beautiful"):**
*a press that shows nothing is a control that has not said it heard.* Held for
a tenth of a second at 390x664, 26 kinds of control on eleven screens changed
nothing: every save, every past chat, the star, the cog, every ⋯, a note's
tools, a principle's own words, the sentence that opens its saves. They now
answer as the bar does, from the one list (`lib/pebble`): a glyph or a word
lights; a card gives a little, less than a button because it is wide, with
light under the finger; the sentence in the bubble only gives.
Three were compared, held, on the saves list and under a line: light and a
small give (chosen); the whole card lit (it reads as chosen, not pressed); a
deep give with no light (the neighbours look moved).
REPLACES: a pressed state on the bar, the bubble's acts and the tags only
(2026-11-29). Held by `test/pebble.test.ts`. **Still silent on purpose:** a
text field (the caret is its answer) and WAKA itself in a chat and on Principles.

**2026-12-28, found by the first-ten-minutes walk: a server that failed was called the
person's internet, and a first visit was greeted "다시 만나 반가워요".** **Law 1: words name
what happened.** With the browser online and the server answering 500, the save bubble, the
bar and the note's line said they were waiting for the network, so a student would go and
look at their wifi. They follow the network now: no network, "waiting for the network";
online, "아직 못 보냈어요. 알아서 다시 보낼게요." The note under a save also really does it
(it never tried again after a server fault until someone typed). The welcome back is said
only on a browser that has been signed in to; a newcomer with a shared link meets the
hello, and what they were sent is there after they join. **The class: one sentence written
for the usual cause and shown for every cause.** Held by `home-capture-recovery`,
`saves-go-again`, `moment-note`, `share-arrival-gate` and `signup-way-on`.

### A mouse is answered before it presses, and a mark says its name (2026-12-29)

Found by walking the whole app at a desk (1000x800, 1440x900, 800x600, and at
125 and 150 percent). A row or a card lit under the pointer; the "<", every tool on the
two writing bars, 이어서 대화하기, a recording's play and the language row did
not, so half the screen said it could be pressed and half did not. And no mark
without a word said what it was: the cog, the "<", the search, the ⋯, the tools.
**The rule:** light answers the pointer, only where there is one; every icon-only
press has its own name as its tooltip; a dimmed one's tooltip is the reason.
**Held by** `desk-walk`. **Look next** at any new press drawn as an icon.

### January 10 walked again: three presses that did not do what they said (2026-12-30)

Once a face was pressed on a guess, no dot under WAKA did anything. The microphone
on a talk's page led to an empty note. 내 영감 opened the program they last looked at.
Each was a part that worked alone and failed one press after another, so a walk goes
on past the press that worked.

## Law 2 — Every surface you can enter has a visible way out, and it costs one press

> *"after I click on it, I feel like I'm lost how to go back to the previous screen"*
> *"I go to my agent and then now I have no way to get back to my top of mind"*
> *"I find it so annoying that from talk with Waka, there's no one click to go back to top of mind"*

This is the most-reported law and the one with the most surface area left.
Note what did **not** fix it: the archive had a URL, a working browser Back,
and a switcher that named it. It still felt like a trap, because reaching it
**unmounted the world** — and once the world is gone there is nothing to
return *to*, only somewhere else to navigate.

**The test:** on every surface, is there a visible control that goes back
where you came from, in one press, without choosing a destination from a
list? A list is not an exit. Browser Back is not an exit. Knowing Escape
works is not an exit.

**Where else to look:** `/days`, `/profile`, `/onboarding`, the public
profile page, the review surface, the principle-share surface, the room
form, the seek/find surface — **and every `DialogSurface` in the codebase.**

2026-12-26, the second whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."*:
Principles was the one page that left by a different mark in a different
place, a star at the left of the row under the creature, where every other
page leaves by "<" at the bottom left (16px in, on the bar line, 44 by 64).
It leaves by that "<" now, the same component in the same place, and Escape
still closes it. **A way out is one mark in one place, or it has to be found
again on each page.** The star keeps its other meaning: on home it is the
door to Principles, shown once there is a principle to see. Replaced under
the standing permission of this day ("Simplicity wins"): "there should be
the same star on the left to go back" (2026-11-19), "remove < and bring back
the star" (2026-11-26) and the star's place in the creature's row
(2026-11-29).

2026-12-26, the third whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."*:
in a window 496 wide and 578 tall (the founder's iPad split view) Principles'
column ended 4px inside the box of the "<" beside it, so a card scrolling
under ran right to the way back (measured with three principles: the column
ended at 490, the chevron's box began at 486). Every other surface with that
control keeps the foot's height and a step of air clear at its end ("ROOM
FOR THE WAY BACK", 2026-12-06); this page had been left out because its foot
stands beside its column, not inside it. The page keeps that room now and
the list a step under its last card: the column ends at 474 and the last
card at 450. At 390x760 nothing moves. **A way out keeps the same room on
every page, or it has to be checked again on each window.**

2026-12-27, the desktop audit, SET-01 (its P0), *"Settings is a 414px box in the top-right corner while its Back sits 780px away at the bottom-left, on every settings page"* and *"Home (bubble, creature, bar) stays visible underneath at 30% so two screens are read at once"*:
the way out had been moved to the bar's line on 2026-12-06 and the card it
leaves was never moved with it. Measured at 1440x900: the card x 1009 to
1423, its "<" x 440 to 484 at y 808. Settings, every page under it, and
Developer are a page now: the night's own ground over the whole window, the
words in the bar's column on the centre line (x 440 to 1000, the bar's own
edges), the title the page's first line at the column's left edge, "<" at
the left end of the bar's line with the bar's height kept clear above it.
The same on a phone. The press-away scrim went with the card: a page covers
what there was to press, and a button no press can reach is not a way out
(Law 8). **A way out stands beside what it leaves: moving one of the two
moves both.** Replaced, under the standing permission of 2026-12-26: "more
of a drop down ... rather than a new page" (2026-10), the card's right-hand
X (2026-11-27), "centred, and clear of the way back" for the split view
(2026-12-26). Where else to look: the share sheet and the week's card,
which are still laid out from the window; `/legal/*`, whose way out is an
underlined word at the top left.

2026-12-27, the desktop audit, SET-07, *"After 'sign out' the person lands on the first-run hello with '시작하기' (start), not on sign-in"*; the audit's proposed rule, *"leaving returns you to the door you came in by"*:
Sign out ended the session and nothing else, and the guard reads a
signed-out visitor at "/" as a first arrival (the account it had confirmed
is forgotten when the tree under the recording boundary remounts on the
change of owner). Settings' Sign out goes to the sign-in door, and the
session ends as home leaves the screen, so the first-run door is never drawn
between. **Leaving returns you to the door you came in by.** Where else to
look: `RequireAuth`'s `confirmedRef` does not survive that remount, so a
session that ends by itself may meet the same first-run door; not changed
here (sign-out ordering is held by docs/plans/session-expiry.md).
2026-12-27, the desktop audit, DEL-01, *"After a delete nothing is said and
nothing on the saves sheet tells where it went; recovery lives under
Settings → Trash."* The Undo line stays gone (2026-11-26, by ruling). While
Trash holds something, the saves list ends in the one word Trash, in the
sheet's own look for a word that acts (`MoreLine`'s), and Trash entered
there goes back there by its "<" and by Escape; entered from Settings it
goes back to Settings as before. With Trash empty there is no word. **A
thing that left a place is reachable from that place.** Held by
`test/saves-rows.test.tsx`. Where else: a deleted chat has no Trash at all.

---

2026-12-27, audit COH-03, ADDR-01, PUB-01. Three pages with no way out or a
wrong one. The organizer's console had none: it has the one way back on the
bar's line (`SurfaceHeader`). An address with nothing at it drew home, or
the first-run hello, without a word: it is `pages/NotHere.tsx` now, the
creature saying the page is not here in the sentence the public page uses,
and the pebble is the way to WAKA (`main.tsx` `*`, and a one-word address
that is not a handle). The public page's way on was a 13px word in the
corner that pushed the title aside on a phone: it is the pebble at the foot.
Where else: old addresses that still draw old screens (audit ADDR-02).

2026-12-28, the second look (SEAM-01), *"이거 뒤로 못 돌아가는거 별로인디"*
and *"Placement should also optimize for simplicity and beauty and
consistent across entire experience"*. Measured on dev at 1440x900 and
390x844: the "<" stood at x 440, y 808 on fifty-odd pictures (a chat, the
past chats, an opened save, Principles, Settings and its pages, Trash), and
on **one** place there was none: the saves list left by a 44px bar of light
at the very top of a sheet of its own grey, with home blurred under it, so an
empty, waiting or failed list showed the creature, its bubble and a button as
ghosts. Three treatments were drawn before building
(`scratchpad/look/board1/board-saves-way-out.png`): the "<" where every page
has it; at the wide board's own left edge; at the top beside the month. The
first: a second position for the same control is the seam this pass exists
to remove. **A page that is not home has one way out, in one place, on one
ground.** The saves list is a page on the night on every width, with the
"<" at the left end of the bar's line; on a phone its gutters are the bar's
16px (they were 22). REPLACED, under the standing permission of 2026-12-26:
"THE GRABBER, the place's way out … it goes back down the same way"
(2026-12-06) for the saves, and the `Grabber` component with it; "SAVES ON A
PHONE IS A SHEET" (2026-12-06); "HOME STAYS BEHIND IT, DIMMED … a veil over
the world" (2026-11-30); the phone board's 22px gutter (2026-11-30). Held
by `archive-days.test.tsx`, `nav-system.test.tsx`, `material.test.ts`. Where
else: the share sheets' "<" is 28px inside (their column is narrower so a
square card fits the window; left, with its reason); the week's card still
has a grabber (behind `WAKA_COHORTS`, not touched).

2026-12-28, the founder on a phone, of Settings, *"이거 뒤로 못 돌아가는거
별로인디? 이것도 약간 못생긴거 같고"*: the "<" was there, a thin mark alone on
the bare night at the foot, where home has a round door. It did not look like
something to press. Where it stands alone on the bar's line it is home's
round door now, 64px on the raised ground, on every page `SurfaceHeader`
draws and on Principles; beside a pill it stays the quiet mark. **A way out
has to look like one, not only be one.** Replaced: "never a pill or a fill"
(2026-12-06), for the "<" that stands alone.

2026-12-28, founder, of the cohort's week (decide without asking): home is
home for everyone, and the week is reached from it by one quiet door, with
the same way back every page has. REPLACED, both in full. (1) The redirect,
ruled 2026-12-23 in `docs/goals/the-week-comes-home.md` (phase 9, iteration
5, audit finding 6) and written in `RequireAuth` as "A COHORT MEMBER OPENING
WAKA LANDS ON THE WEEK": *"a plain open of `/` with nothing asked for goes
to /week when this device has seen the student's seat. A student who joined
by link and never did onboarding is asked about on the server: a cohort
member goes to /week, anyone else to onboarding as before."* A member's `/`
is home now; the member who never did onboarding is let into home and not
walked through it; anyone else who never did it goes to onboarding as
before. (2) This document's 2026-12-27 entry under Law 5: *"the page has no
'<', because a member's plain open of `/` comes straight back here
(`RequireAuth`), so a way back would loop."* With the redirect gone the loop
is gone: the week has the way back on the bar's line, the left circle of
home's own bar (`HomeBar` `back`), and Escape. The door: three places were
drawn (a word in the corner; a second answer in what the creature says; an
entry at the head of the saves list). Built: one word, "기수" / "Cohort", in
the top-left corner home keeps empty, across from the cog (`Menu` `left`),
because it adds nothing to the sentence home is at rest for, it is where a
place's name stands on every other page, and it is one press. In the bubble
it was a second thing to press under every line the creature says ("now two
things to read", 2026-12-27); in the saves list it was two presses and read
as a save. Only a member sees it, it is a word and never a count, and for
anyone else, and for everyone while `WAKA_COHORTS` is off, the corner stays
the empty one. Where else: `/week` is still its own address, so the week is
a page and not a sheet over home; a press on the bar there goes to home's
note screen and Save leaves the person on home. Held by
`test/member-home-is-home.test.tsx`, `test/home-cohort-door.test.tsx`,
`test/week-page.test.tsx`.

**2026-12-28, found by the same walk: a connection lost at sign-up was a dead end.** The
button went dead, and nothing on the page brought it back but starting over. **Law 2.** The
hold was there so one address could not be made twice; the server already sees to that. The
button stays, the words say to press again, and if the first press had made the account the
second one signs in to it with the password in the box. A check the server uses up, a full
day and a closed door are held as they were. Held by `signup-way-on` and `signup-admission`.

### The second day: a way back to WAKA itself (2026-12-29)

Found by walking six ways in and coming back the next day, not said by the founder. **Law 2,
for the product and not a page of it.** Somebody who signed up inside KakaoTalk was signed in
only there; in Safari the next day it took an address they had to remember, five presses and a
password typed once in a hurry. **The class: a way out was drawn on every page and a way back
in on none.** Behind the thought WAKA says of an inspiration, the creature now says once what
the home screen gives, with one act and "괜찮아요"; any answer is the last, and it never stands
on arrival, first, or in front of a thought. `/home-screen` says how for the browser it stands
in; inside another app it opens itself outside with the fields open and, from KakaoTalk on an
iPhone, the address filled in. Settings keeps the same row. No date, no count, no "you haven't".
**Law 9, beside it:** WAKA cannot reset a password and nobody could read the one they were
typing. It can be shown now, on both forms, and both name their fields for a password manager.
Held by `home-screen`, `kept-bubble` and `browser-locale`.

### Law 2, for the way in as much as the way out: it is where the thumb already is (2026-12-29)

On a phone every page's "<" stands at the foot, and search stood in the far top corner of the two
lists that have it, 572px over the "<", and opened up there too. It is the round door at the other
end of the "<"'s own line now, opens where it was pressed, and stands on the keys while they are
up, with the list ending over them. The month and the title no longer make way for it. An
always-open field was weighed: it stands where home's 영감 저장 does and looks like it.

The same walk, of what a first visitor meets: **a thing takes the room its words need, and no
more.** The two to pick between were always 128 tall, so two short ones were half empty, and on a
320 phone WAKA left the screen to make way for the empty half. On a phone on its side the last step
to the home screen, and the way back, were past the foot. And **one sentence says one thing**: the
home screen's offer on Android said two, and its steps read out the names of three browsers.

Found by the lead, rereading the quiet corners. **Held by** `archive-days`, `home-screen`.
**Look next** at any act that stands alone in a phone's top corner: home's settings, an open save's.

## Law 3 — A change to the system lands on every surface, not the one being looked at

> *"why this screen so different? it should get the full changes from [the other screen]"*
> *"these 3 things should be same text size font color etc."*
> *"help me clean up this aesthetic so it's more simple and clean UI"*

The mechanism of this failure is known and documented: `claims.css` and
`chat.css` were not in the type-scale gate's `GOVERNED` list, so two parallel
design systems grew (type tokens vs raw px, `--sp-N` vs `--space-N`) and
neither gate noticed. The same shape recurred in logic: controls gated on
`atWall.kind !== 'self'` only ever rendered on walls nobody audited, so every
home-screen ruling missed them.

**The test:** when a ruling is made, grep for every call site of the thing it
governs — not every call site *on this screen*.

**Where else to look:** any stylesheet not in `GOVERNED`; any component
rendered only in a state the founder has not happened to open.

2026-12-15, *"when there's nothing saved, make … the bottom bar centered with
what's already there"*: the empty Saves circle was held in place, unseen, so
the pill sat on the creature's line, and the pair it left looked off centre
on the first screen every new person sees. A rule made for the full bar was
judged only in the full bar. At none the circle now gives up its place.
Where else: any control kept `visibility: hidden` to hold a layout.

2026-12-28, the second look (SEAM-02), *"Placement should also optimize for
simplicity and beauty and consistent across entire experience"*. Measured on
dev, the top of the first line of a page: at 390x844 the note, an opened
save, Settings and Trash 20 to 26, the past chats 56 (46 with none), the
saves' month 80; at 1440x900 Settings and Trash 21, the note and an opened
save 48, the past chats 54, the saves' month 94. Every step from one page to
the next moved the first thing read. **A page's first line stands in one
place** (`--page-top`, 20px under the safe edge, `system.css`), and a page
takes the token rather than a number of its own. On a desk the saves' search
glyph stands on the month's line and its field opens there, as on a phone;
it held a row of its own over the month. Heights of 21, 36 and 54 were drawn
(`scratchpad/look/board2/board-first-line.png`); the lowest number of moves
won: the phone, which most people hold, already stood at 20 on four pages of
six. The past chats also stand on the bar's 16px gutter on a phone now, as
the saves do (they were 22 in). REPLACED: "when it is stands 48px under the top" on a desk
(2026-11-30); "it stands where the field will open … 28px of air"
(2026-11-30). Where else: the share sheets' centred title (26) and a chat's
"Past chats" (22) are within a line of it and were left.

---

2026-12-28, found by comparing pages after the "<" became home's round door:
the past chats kept a bare mark, across from the round new-chat door on the
same line. It is the round door there too. Held by
`test/past-chats-desktop.test.tsx`.

2026-12-28, the same walk: one page, two places for its one sentence. An
empty page spoke from the middle; a page that could not load put a small grey
line in its top corner. REPLACED, under the standing permission of
2026-12-26: "a trouble stands where the list would have begun" (2026-12-26)
now holds only beside a list; with nothing else on the page, the trouble
stands in the middle with Try again under it (saves, past chats, Principles).
And one picture, two sizes: a screenshot opened at 45% of a phone's height,
176px wide in a 346px column. On a phone it may take 68% of the height, in
the page being written and in the opened save alike; a desk is unchanged.
The words under a contested principle wear the voice of every other line
under a principle. Held by `test/page-trouble.test.ts`. Where else to look:
two date forms for one save; the principle share's two folds.

**2026-12-28, Principles on a phone on its side (844x390):** the question was
laid over WAKA and the column's foot cut WAKA to a slice of its head; with a
principle of two lines nothing of it showed. The upright layout had been given
to a window with no height. WAKA now stands beside what it asks, whole, and its
light ends before the column's edge. Drawn first: WAKA beside (chosen), WAKA
small under the bubble (still cut), and no WAKA (then nobody is asking).
Upright is untouched, and so is 1000x760. REPLACES the column of question over
creature (2026-12-27, "one form") on a short wide window only.
Held by `test/carry-to-save.test.ts`. **Where else to look:** any column that stacks the
creature under words, seen at 390 high.

### A name used twice, and what arrives by hand (2026-12-29)

The small 비공개 / 공개 word took the class a public page already had, and its
rules landed on the page: at a desk the whole page was 369px against the left
edge with its sentence cut. Nobody looked at the page when the word shipped.
The word has a name of its own now (`waka-public-choice`), so the page is right
at every width, a phone too, and its bubble is home's: same measure, label and
sentence, centred. No ruling had set it to the left.
And "drag and drop screenshots right into the Waka surface" (2026-12-27) was
true of home and the notepad only: over a chat it did nothing, and over any
other page the browser opened the picture in WAKA's place. Pasted words on home
did nothing where dropped words opened the notepad.
**The rule:** a class names one thing; what home takes by hand, a chat takes too,
and a page with no place for it refuses it by the pointer itself.
**Held by** `desk-walk`, `home-drop`, `chat-composer-attachments`.
내 영감 refused a picture too, the very thing it is made of: it opens the
notepad with it now, a link and words as well, and its days' lights answer
while something is held. An open inspiration keeps what is dropped on it.
**Look next** at Principles: it refuses a picture; that is right only while a
principle is words.

### One menu, one line, one label (2026-12-29)

A line's ⋯ had a mark on each row and a principle's had none, for one menu: the
words are enough, so neither has, and nor has the ⋯ of an opened inspiration or of a
chat's row. A talk's two acts on the organizer's page
stood one under the other; they share a line. A principle's choices began 14px
left of its card on a short desk; they are as wide as the card. The question
of who sees a talk's line stood between that line's acts; it stands under them
all from 640px up. And the
notepad said "영감 저장" to eyes and "메모 저장하기" to a screen reader; it says one.
**Held by** `line-page`, `cohort-console`, `share-looks-on-the-edge`, `desk-walk`.
**Look next** at the notepad's own overflow: its rows keep the marks because they are
the bar's tools, folded away.

## Law 4 — Don't print what the person can already see or already knows

> *"remove things not 100% necessary"* (pointing at "Enter to keep")
> *"so crowded!"*
> *"make it a single paragraph, don't split it into separate sentences"*

Founder law already on the books: *states render, numerals never.* "Enter to
keep" explains a convention the box already implies. A page heading that
repeats the switcher above it names the surface twice. A three-clause list
reads as a specification to memorise when the question was only "what is
this".

**Where else to look:** placeholders that restate their label; `aria-label`s
that duplicate visible text; empty states that explain the obvious; field
hints on the settings page; every count and every number on screen.

2026-12-10, *"sending showing in 2 places"*: one message in flight said
"Sending…" under its own bubble and again in WAKA's waiting row, with "Send
again" in the pill beneath both. **One state, one place, and the place is the
thing it is about**: the message's line says it is sending; WAKA's row says
so only to a screen reader, and shows text only when it adds something (that
delivery is taking long); the pill offers "Send again" only once the send has
stopped. Look for any status a second region repeats for the same moment.

2026-12-14, *"so ugly"* (the account screen's foot): five lines in four
treatments, one of them a note explaining "Not now" ("Nothing is kept until
you make one."), and "Terms of Service" lit white beside a dim "Privacy
Policy". The note went (Law 4); the quiet lines wear one style; the legal
links are one line of fine print. The white was not a style at all: **a phone
keeps `:hover` on the spot of the last tap**, and the intro's Skip sat where
the next screen put Terms. Every `:hover` now lives in `@media (hover: hover)`
(onboarding, the global link rule, the door's legal links), with
focus-visible outside it. **Where else to look:** any `:hover` outside such a
query, above all on a control that a screen change can slide under a finger.

2026-12-26, *"this current top of mind feels so complex and not wow"* and
*"idk why we're having such a hard time making wow-inducing top of minds"*:
the lead sentence had to carry every save in words, so it read like the
summary of a post. The person already has the saves; printing them again as
prose is this law. **The decision: the lead is ONE short sentence, and
directly under it stand the two or three of the person's OWN saves it rests
on, shown as saves** (their own words, or the picture), side by side, each
opened by a press. They see their saves collide and judge with their own
eyes. **This REPLACES the 2026-11-12 ruling that the bubble holds the whole
reading** (*"on your mind lately should never be cut off like this"*): there
is no longer a whole reading for the bubble to hold in words. A reading
written before this is still long; it is clamped with its foot faded and a
press shows all of it, until its next rewrite. It also replaces the "one or
two sentences" asked of the writer earlier the same day (Law 10's entry),
and the "From your inspirations" act of 2026-11-26, which the cards now say
by standing there. The server picks the saves each time the reading is
served (`packages/api/src/lib/ground-saves.ts`: a save from each cited
signal first, never two from one half hour, none when fewer than two
stand); the writer is asked for about 18 words, or 40 characters in Korean,
naming the pull between the saves and retelling none.

Later the same day, *"idk why we're having such a hard time making
wow-inducing top of minds"* again: the saves under the line were picked
AFTER the line was written, so the proof was not necessarily what the line
was written from, and the line drifted to a theme. **The order is turned
round: code chooses one pair of saves first, the writer writes one sentence
from exactly that pair, code checks the sentence carries a word from each,
and the pair is stored with the line** (`packages/api/src/lib/lead-collision.ts`,
`docs/generation.md`). What stands under a line written this way is what it
was written from; older lines keep the serve-time choice. When no pair of
saves is close in meaning without being the same, no new line is written
and the current one stays, for at most seven days; a first line, and a line
older than that, is written the earlier way, because the closeness numbers
are not yet tested on real saves. **Where else to look:** any sentence shown over
evidence that was chosen after the sentence (a principle's saves, the weekly
line's two saves, a chat reply's sources).

Two rulings the same day ride with it. **"An early guess"**: before there is
a top of mind the hunch keeps speaking, in the same shape (one sentence over
the one or two saves it names), under one quiet label saying it is a first
guess. This puts back one of the eyebrows stripped on 2026-11-12 (*"strip
all unnecessary descriptive text"*), on purpose: a guess that does not say
it is one reads as a verdict. **"A soft glow, once"** (Law 6): a new line is
never swapped in under the reader. It is held until home is left and come
back to, then it is simply there, and its bubble glows once, the first time
that wording is seen (`packages/web/src/lib/held-lead.ts`). No badge, no
word; nothing plays under reduced motion.

**Where else to look:** a principle and its saves; the weekly card (it still
prints the line alone, by design, and its saves stay ids); any sentence
WAKA says about the person that retells something they can be shown instead.

2026-12-26, *"I took screenshots of all the things that look 'off'"* and
*"The experience just isnt too great imo"* (the first-run pages): the first
page stacked seven things and spoke in two voices, a bubble saying hello and a
headline asking a question; four beats each explained the app before the
person had saved anything; four dots filled up like a meter while pretending
to mark a place. The bar set the same day: *"Every single text and design
component must earn its place so we strip out anything not absolutely
necessary."* Now the hello is one page: one sentence and one line, both in
the creature's bubble, and one act. No dots, no Skip, no headline.
**A second voice on a screen is a second screen laid over it.** Where else to
look: any surface where the creature's bubble and a heading both speak; any
tour or coach mark that explains what the next press would have shown.

2026-12-26, *"chat experience SUCKs right now"*; asked what was worst (generic
replies, slow replies, replies too long, the screen itself): *"Literally all
of this"*; *"chat about this from top of mind leads to this which feels like
extremely ugly and poor ux"*. The screen printed what the person could see or
did not need: "Past chats" under a second, smaller creature on every chat; a
label ("The saves behind this:") over two cards that were plainly saves; the
line the person had just pressed, said back to them as a WAKA turn;
"Still waiting for the reply…" under three waiting lights. And the replies
printed the person's own message back, with praise, at length. Now: the line
and its saves stand at the top as the subject with no label; the creature
stands only in the empty chat, with nothing over or under it, and the field
asks; Past chats is one mark in the corner; while the lights show they are
the status; and a reply is one to three sentences held in code
(`conversation-reply-gates.ts`), never a summary of what was just said.
**A reply is a surface too: the sentence that repeats the person is the label
that repeats the screen.** Where else to look: the save card opened from
chat, the chats list's previews, any model-written line with no length gate.

2026-12-26, the same bar, *"I took screenshots of all the things that look
'off'"* (Settings and Connect): Settings was four boxes under three small
headings ("Account" over the one row that was the account), with a chevron,
a download mark and an arrow at the ends of rows, three marks for "press
me". Connect stood beside the cog on home as a second icon, offering Claude
Code and Codex to students who will never use them, each row saying "Not
connected" and then "Connect". Now Settings is one list of rows whose words
are enough, with no heading and no mark; home's corner is the cog alone;
what a developer connects is one quiet word, "Developer", at the foot of
Settings, and its page has no headings. Every control is where it was or
one press from it: export, bring in, Trash, the introductions switch and
its note, terms, privacy, sign out, and Account's password, devices and
delete. **A heading over one row says the row twice; a mark on every row
says nothing.** Replaced: "Connect, a door of its own ... a separate button
outside of settings with a connector icon" (2026-11-27), "four blocks"
(2026-11-27), the group headings and their 14px edge (2026-11-26,
2026-11-29), the arrow on Trash (2026-11-27). Where else to look: Account's
own page (labels over fields), the devices list.

2026-12-26, the same bar (the saves sheet): above the list of days stood a
row of thirty dots, one per date, that said what the list under it says and
scrolled to a day anybody scrolls to; and while a search ran the sheet was
one sentence, "Searching…", alone on an empty sheet. The row of dots and the
line that explained it are gone; the thread keeps each day's date and its
light, a busier day a step brighter. Waiting is the app's three lights, with
the words kept for a screen reader. A save is the soft card it is on home.
**A summary drawn above the thing it summarises is the thing twice.**
Replaced: the strip of "C · Days" and its legend (2026-11-30), "no lifted box
on a row" (2026-11-30). Where else to look: every "…ing" sentence that stands
where content will be (Connect's keys, the devices list, search in chat).

2026-12-26, the same bar (the week's share card): a framed card stood inside
a framed sheet; an English line sat under Korean labels; and two lines
("From your inspirations", "My week ·") said what the label over them had
said. The sheet is now the one frame and the picture stands on it bare. The
card's label and dates are in the language of its line, never the menus'
(`cardLocale`; the top of mind's share card takes its frame line the same
way). The words are the label, the line, the week's dates and WAKA. One act:
Share. **A frame inside a frame is one frame too many, and a card speaks one
language: its line's.** Replaced: "the picture is the first principle's
reveal, exactly" (2026-11-26) for the two lines removed, and the cream/night
card with its own outline and shadow. Where else to look: the principle's
share sheet (`jar-thing-share`: a header, a stage and a card).

2026-12-26, the same bar ("How WAKA works"): four steps, each a title and up
to three lines naming buttons the person can already see. Each step is now a
title and one short sentence. It is reached from Settings only.

2026-12-26, the same bar (error words): home said "Failed to load your
captures (HTTP 404). Please try again." That sentence was never in a
catalogue: it is the note the API client writes for the console when the
server gives no reason, and `whyOf` printed it in English. Now a note of the
client's own (`ApiError.unsaid`), an answer the client refused, and a
program's error ("Failed to fetch") are never said in either language; the
screen's own sentence stands alone, and a trouble that may pass adds "Try
again in a moment." **A sentence written for the console is not copy, and
no number that is not the person's is ever shown.** Where else to look: any
place that prints `error.message` (today only `whyOf` does).

2026-12-26, the second whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."*:
on a phone every past chat printed "Delete" at the end of its row, so a list
of ten chats said it ten times, and none of them was what the list is for.
Where nothing hovers the word is now reached for: pull a row left, or hold
it, and that row shows its Delete; pull right or press the row and it goes
away. With a pointer it shows on hover, as before, and a keyboard still
reaches it. One press still deletes ("dont confirm and just delete",
2026-11-26, stands). **A control for the rare case is reached for, not
printed on every row.** Replaced: "Where there is no hover ... it is simply
always there." Not verified: that VoiceOver reaches the unseen Delete on a
real phone; the button stays in the row for it.

The same walk, a server's sentence on the screen: with a server answering
`{"error": "no"}` and a 500, an English screen said "no. Try again."
English printed whatever a response's `error` string held; Korean never had.
Now neither does. A response's status picks one of six sentences this app
wrote, each in both catalogues (`SAID_REASONS` in `lib/why-failed.ts`,
held by `test/why-failed-reason.test.ts`); nothing from a response's body
is printed. This narrows the entry above ("only the server's own reason is
said"): the reason is still the server's, in this app's words. Replaced:
"a refusal says the server's reason" (code review, 2026-11-09), for English.

The same walk, one noun: English called what a person saved "an inspiration"
in fifty rows and "a save" in twenty-five; Korean said 메모 almost everywhere
and 저장 as a noun in seven (the week page and the organizer's console). The
founder's word is the first one ("say save inspiration for the button", Law
1). The verb is Save, the thing is an inspiration, 메모 in Korean; held by
`test/walk-two.test.tsx`.

2026-12-26, the third whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."* and, of the deployed app that
night, *"i cant tell what changed lol"*: home at rest was pictured in every
state a returning person can meet, which no earlier walk had done (they
pictured what follows a press). With nothing saved, the creature asked
"What's something that recently inspired you?" and its second line asked
again, "Any moment staying with you? Save your first one.", over a word,
"Save a thought", that opened what the bar under it already is. Two dots
stood under the creature to step between the two. With nothing saved there
is one line now, and one line draws no dots; the dots stay wherever there
is a second thing to say ("it's not very intuitive that you have to keep
tapping on it", 2026-11-20, stands). And on the sign-up form
(`/login?signup=1`) the "Or" rule between the form and Google, and the
sentence under "Welcome." saying what WAKA is, went with the frame that
held them (see Law 5). **A second line has to say a second thing.** Held by
`test/walk-three.test.tsx` and `test/empty-home-asks.test.tsx`.

2026-12-27, of the list of saves behind a sentence in a review sitting, on a
desktop, *"this design is ugly"*, under the standing bar *"Every single text
and design component must earn its place so we strip out anything not
absolutely necessary."* The page printed things the person already had: the
sentence again (they had just pressed it), a label saying "Source", the line
"From what you saved" under the sentence on the card, and under each save
**the system's working note about that save**, in the third person and with
a word the product bans ("the capture shows the user is interested in...").
For a picture saved with no words the note was the ONLY thing in the row, so
the machine's note stood where the person's save should be. All of it is
gone. A press on the sentence opens the saves it stands on in the saves
sheet (Law 5), each one as their save, a picture as its picture. The note
(`signal_evidence.reason`) is printed nowhere: its one reader was that row.
The API still returns it on `/signals/:id`; nothing draws it. `/api/claims`
already carried the saves, so nothing new is asked; it now carries up to
twelve standing saves instead of four, keeps a picture saved with no words
(the web dropped rows with an empty preview), and the query itself leaves
out a save left out of the reading. On the sitting's cards, gone too: "WAKA
noticed this in your work" over a pick (the line under it says who noticed
and when), the date line under an own save (it is the reader's title), the
word on the card's edge during a swipe, and the search field over a
reading's saves, which searched nothing there. **What the system wrote down
for itself is never shown as what the person saved.** Replaced, and their
tests moved with a comment: "each row names a memory AND why it was read
that way" (`test/home-poster.test.tsx`), four saves per claim, "WAKA noticed
this" (2026-10-15), the card's date line (2026-11-12). Held by
`test/walk-four.test.tsx` and `packages/api/src/routes/claims.db.test.ts`.

2026-12-26, home at rest, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary."* and
*"also this current top of mind feels so complex and not wow"*: the top of
mind's bubble stood about nine lines tall, because each of the saves under
the sentence took three lines of its own. A save is there to be recognised,
not read again; the person wrote it. **Each save clamps to two lines with an
ellipsis, the same clamp in both languages, and a tile is as tall as its two
lines** (measured at 390x760: the bubble 226px, now 206px; a tile 72px, now
52px). *"Fading never deletes"*: a press on the bubble shows every save
whole, one under the other (`WholeLine`), and a press on a save still opens
it, there and in the bubble. What the saves are and their order did not
change. The same for an early guess (Law 7). **This replaces "the words on up
to three lines" of the entry above, same day.** And the same bar on the bar:
with nothing saved the round Chat had nothing to chat about, so it is not
drawn in that state (nor while the count is unknown, the Saves circle's own
rule); the pill stands alone on the centre line, where it stands between the
two circles in every other state (see Law 6). A question typed in the pill
still starts a chat, and that chat's "Past chats" still reaches an earlier
one. **This replaces, in part, "make … the bottom bar centered with what's
already there" (2026-12-15), which centred the pill and Chat as a pair, and
narrows "the round Chat stays" (2026-12-26, `HomeBar`) to homes with a
save.** Held by `test/reading-bubble-text.test.tsx`,
`test/home-bar-types.test.tsx` and `test/empty-home-asks.test.tsx`. **Where
else to look:** a person with nothing saved and an earlier chat reaches it
only by asking a question in the bar and then "Past chats"; home does not
read the list of chats at rest, so it cannot know to draw the circle for
them.

2026-12-27, home at rest, *"I feel like showing these preview of the inspirations make it more confusing… now two things to read"* and, the same day, at the
row of save tiles under the creature's sentence (a text tile, a picture
tile, a link tile), *"didnt we decide this is too noisy"*: the sentence was
written FROM the saves, so the saves under it are the sentence said twice,
and the eye had two things to read where the creature says one. **At rest,
what home says stands alone. Nothing is drawn under the sentence but its one
act.** This is the class, not the lead (Law 7): the top of mind, an early
guess, the day's activity, the frontier line and "still on your mind" all
stand alone, and `test/home-line-alone.test.tsx` reads the page itself so a
line added later with tiles under it at rest fails. **A press on the
sentence opens the saves it stands on, in place** (the same bubble, grown
upward by the press and by nothing else): the existing tile (`GroundSaves`,
`whole`), each save in full, one under the other, **with the words the saves
share lit**. Lit is light only: the save's other words step back to 58% ink
and the shared words keep the full ink; no underline, no fill, no weight, no
numeral. The server says which words (`packages/api/src/lib/shared-words.ts`)
and a span is lit only when the shown words hold exactly that text at
exactly that place (`lib/lit-words.ts`); otherwise the save is shown and
nothing in it is lit. A press on the sentence again, a press outside the
bubble, or Escape puts the saves away; a new sentence starts shut. The saves
take the bubble's width and add none, so the sentence keeps its lines while
they open (measured at 390x844 and 1440x900, Korean and English: the bubble
320 wide before and after, the sentence on two lines before and after, the
bubble's foot and the creature where they were). Nothing moves at rest when
the saves' data arrives, because nothing of it is drawn. **The pair is shown
without a press only right after a save** (`LinkedSave`, `LookingSaves`),
unchanged. "Chat about this" and its rule (`lib/chat-offer.ts`) are
unchanged, and the chat a line opens still stands on the line's saves: home
sends them from what the server served, not from what it has drawn.
**What says the sentence can be pressed is nothing new**: a pointer, the
sentence's own ink answering under it (78%, as an act in the foot row
answers), a focus ring, and the sentence named as the control for a screen
reader (`aria-expanded`). Three were pictured: bare (chosen); a second word
in the foot row ("From your saves"), which is a second thing to read and
the act 2026-12-26 removed; two small lights under the sentence, which
repeat the two dots under the creature and read as waiting. **On a phone
nothing at rest says the sentence opens**; that is the cost of "quiet and
existing", and it is named here rather than hidden.
**REPLACES:** "directly under it stand the two or three of the person's OWN
saves it rests on, shown as saves … side by side" (2026-12-26, the entry
above) for home at rest; "an early guess … one sentence over the one or two
saves it names" (2026-12-26) for the same; "each save clamps to two lines …
and a press on the bubble shows every save whole, one under the other
(`WholeLine`)" (2026-12-26, home at rest): the two-line clamp stays where
saves stand in a row (a chat's subject, a principle), home's opened saves
are whole from the start, and `WholeLine` is now only for a sentence too
long for its slot with no saves behind it; and "home's own tiles under it
… the words home showed" (2026-12-27, the chat a line opens) now means the
saves home opens on a press. The 2026-11-26 "From your inspirations" act
stays removed. Held by `test/home-line-alone.test.tsx`,
`test/reading-bubble-text.test.tsx`, `test/lit-words.test.ts`,
`test/hunch-bubble.test.tsx`, `test/reading-from-saves.test.tsx` and
`test/saves-beyond-window.test.tsx`. **Where else to look:** the chat a line
opens still draws the tiles under the line at rest, and an opened principle
draws its saves under the statement; both are the same "two things to read"
and neither lights the shared words yet, though the server sends the spans
for a principle. The review sitting's question (`ClaimSlip`, 2026-12-27)
draws its saves under the statement too; it is a question the person
opened and answers by those saves, so it was left, and named in the test.
The earlier save after a save (`LinkedSave`) does not light
`lit` / `ownLit` yet either. A reading written before 2026-12-26 that is
both long and has saves scrolls in the bubble when opened; it no longer
opens in the middle of the screen. **And the two lines**: the writer is
asked for about 18 words, or 40 characters in Korean. Measured in the 320px
bubble (17px type, 284px of text): Korean holds 43 to 51 characters on two
lines, so 40 fits; English holds 12 to 16 words (64 to 76 characters), so
an 18-word English line runs to three. Of the lines in the repository: the
five one-sentence leads in `lead-collision.db.test.ts` all take two lines;
home's own 16 catalogue lines take one or two in both languages; all 20
"good reading" fixtures (`test/fixtures/specific-readings.ts`, two
sentences each, written before the one-sentence rule) take three or four.
No writer output is recorded in the repository, so the share for real lines
is not known. Nothing was clamped and no prompt was changed. Not verified:
on the founder's own browser; against a live stack; with real served spans.

2026-12-26, the whole-flow walk (the day's eight pieces pictured together for
the first time), *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."*: waiting still spoke in three places after the
ruling that waiting is three lights. Arriving printed the spaced-out word
LOADING under the creature, an opening chat printed "Loading…" at its top,
and first run printed "Keeping your saves…". All three are the lights now,
and the words stay only as the screen's name for a screen reader. And the
saves sheet, when everything was down, said two sentences with two Try
agains: one for the saves, one for the deleted saves nobody had asked to see.
The second is said only in the trash. Replaced: "LOADING" as the one line
under the loading creature (2026-08-27).

2026-12-26, the gap named under "home at rest" above (*"Every single text
and design component must earn its place"*): with nothing saved and an
earlier chat, the round Chat does earn its place, because without it that
chat was reached only by typing a question first. Home still makes no
request about chats. `GET /api/auth/me`, which every load already makes,
carries `hasChat` (one probe by the owner index, scoped to the profile; the
same predicate the "Past chats" list reads, so the circle never opens onto
an empty list: not deleted, and not an opening question nobody answered), a
sign-in's own answer carries it too, a chat begun or sent into makes it true,
and a chat's delete answers with whether one is left (`lib/chat-stands`).
The cached viewer keeps it, so the circle is there at first paint. **The
round Chat is drawn with nothing saved when a chat of yours still stands,
and not otherwise.** The pill stays on the centre line (Law 6): while Chat
is drawn alone the Saves circle holds its place unseen, and gives it up
when Chat goes, so the first save and the last chat's delete move nothing.
**This sets aside, for a bar that shows Chat and no Saves (this state, and
an agent's wall with nothing saved), "the pill and Talk centre as one
group" (2026-12-15).** Held by `routes/chat-stands.db.test.ts`,
`test/chat-stands.test.tsx`, `test/empty-home-asks.test.tsx` and
`test/home-bar-types.test.tsx`. Measured at 390x760 against a mocked API:
the pill at 102 to 288 with neither circle, and at 102 to 288 with Chat
alone at 296 to 360. Not verified: against a live stack.

2026-12-27, *"이것도 진짜 못생김.."* (the first principle, on dev in a desktop
browser) and *"이것도 진짜 못생겼고"* (a principle opened): the same thing was
said three times and the one thing nobody had said was printed. On the
first principle's screen the creature said "첫 원칙을 찾았어요.", a label
under it said "나의 첫 원칙", the statement stood in large type, and under
"내 메모에서" the statement stood AGAIN, small and grey. That second copy was
not evidence falling back to the statement: it was the page's own held
card showing through a veil drawn over the page (Law 5, this day). Under an
opened principle the grey English sentence on a Korean page was the
PATTERN's own statement (`citedSignals[].statement`), the system's working
note, printed over each quote as if it were the person's. **What a
principle stands on is the person's saves and nothing else**
(`principleSaves`, `PrincipleEvidence`): never the pattern's sentence;
never a save whose words are the statement (compared by letters and digits
alone, so punctuation and case do not sneak it back); never an empty card
(a save with no words of its own is its picture or a link's title, from
the saves the page already holds, and is left out when the page cannot say
which). With nothing left, nothing is printed. Replaced: the pattern
excerpt over each quote, and the "An inspiration you saved · date" caption
(the save's day is on the save, a press away). Kept, and logged because
the coordinator's read of the screenshot asked for the opposite: no title
over the held cards (founder, 2026-10-16: "remove your principles text at
the top"). Held by `test/principles-desktop.test.tsx`. Where else to look:
`worldPrinciplesNoCandidate` and the waiting ground's seats still print
pattern statements (`PrinciplesGround`, `.waka-ground-words`), the same
machine sentence in whatever language it was written in.

2026-12-27, the Korean voice audit, *"남겼어요 도 좀 이상해. 그냥 전체적으로
audit the language and korean term used to make it feel natural for 대학교
1학년 학생들"* (pointing at the bubble after a save: 남겼어요 over 이 내용으로
대화하기, with 남기기 on the bar) and, the same day of another screen, *"이
내용으로 대화하기 눌렀을때 이건 좀 이상한데?"*: Korean had two verbs for the one
act. The bar, the bubble and the picked-sentence card said 남기기 / 남겼어요;
dozens of other strings said 저장. 남기다 needs an object and its doer is the
writer, so WAKA saying 남겼어요 had the wrong subject and nothing after it;
bare, it reads as something left behind. English had been ruled already
("rather than keep, say save", Law 1) and Korean had not followed. **The act
is 저장 and its done state is 저장했어요, on every surface; a field that
invites writing says 적다.** All 1,091 catalog strings and the API's Korean
were read against one written voice (`docs/korean-voice.md`: who speaks, to
whom, 해요체 confirmed, what it never sounds like, one word per thing), and
228 strings changed. The classes, each fixed everywhere it occurred: two
names for one thing (남기기 beside 저장; 기록 beside 메모; 요즘 마음에 있는 것
beside 요즘 드는 생각; 읽어 주기 beside 정리; 다음에 and 지금은 아니에요 beside
나중에; three ways to say no beside 아니에요); translated English (가까이
둘게요, 돌아온 생각, 이게 나인가요?, 한도에 도달했어요, 나를 읽어 주기); a
planner's words (이 내용으로, 바탕이 된, 반영되는 비중, 검토, 제외, 여부,
초안, 작성한); raised honorifics a friend does not use (처음이신가요, 보여
드릴게요, 남겨 주시면); and WAKA declaring what is on the person's mind
where it can only guess (자꾸 떠올라요 is now 떠오르나 봐요). Held by
`test/i18n.test.ts` (남기기, 남겼어요, 초안, 드리다, 작성한 and 바탕이 된 are
retired there). **Where else to look:** a new string that names saving, a
draft or a source; the lines the model writes, whose prompts were read and
not changed because no live run was allowed (the first top-of-mind line the
founder pictured, "…층위를 어떻게 바꿀지에 관심을 두고 있어요", is the same
translated voice, written by the model); the cohort notice, which still says
코호트 and 함께 보기 where the screens say 기수 and 함께 두기 (the founder's
open decision, not touched). Not verified: on a phone, and by a native
reader other than the editor; the fifteen least certain choices are listed
for the founder in the audit's report.

2026-12-27, the past chats on a desktop with a mouse, *"삭제 위치도 좀 이상하고"* and *"새 대화도 버튼 좀 쓸데없이 큰 듯"* (and of the app that morning: *"이거 말고도 좀 이상한 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인 이쁘게 좀 고쳐봐"*):
three things on that page said what was already said, or said it too
loudly. *The label over everything older than a week was "지난 대화", the
page's own title, 250px under itself.* The saves sheet groups what is older
by month and names each day; the chats list does the same now, in the same
words: a day is `dayWords` ("18일 (금)", "Fri 18"), and an earlier month is
named once where it begins (`monthWords`; another year carries its year).
This month is not named, the title is over it. Today and Yesterday stay
words, a chat's own. `worldChatsOlder` is gone from both catalogues.
*The title was a small grey word centred over a column that starts at the
left, and the search field under it was the heaviest thing on a page of
three rows.* The title is said the way the saves sheet says its month (the
same size, in ink, at the column's edge), and search is the sheet's glyph
at the end of the title's line: it opens into the field, which takes the
line, and is the glyph again once emptied and left. It is there from the
first chat, because it reads inside chats and not only their first lines;
with no chat there is none ("like wtf is this", 2026-12-06, stands).
**A label never restates the title over it, and a tool is a glyph until it
is asked for.** The saves sheet follows the same rule on a desk now, where
its field stood open over a 920px column above five saves: the glyph is at
the end of the top's line and the field opens in that same line, so the
month under it does not move (measured: 94 before and after). Replaced:
the "Older" bucket ("TODAY, YESTERDAY, THE DAY ITSELF, THEN OLDER"); "the
title alone at the top" as a centred grey word (2026-11-30); for the field
only, "on a desk it is search and the chips" (2026-11-30). Also: waiting
for the list is the app's three lights, as on the saves sheet, where it
was the word "Loading…".
2026-12-27, the new chat page, *"이것도 항상 suggested convo starter 몇개
추천해줘"*: the empty chat was a creature over an empty field. It now
offers up to four things to begin on, each made from what the person
already stored: the line home says (as the question its writer stored
beside it, else the line), a principle they hold, their newest save, and a
save three weeks old or older, each quoting their own words
(`api/lib/conversation-starters.ts`). No model is called and nothing is
written when the page opens; the question is asked when a row is pressed,
by the path "Chat about this" uses. Never another profile's, never a save
left out of memory or deleted, never the subject of one of the three newest
chats; read once per opening of the page. With nothing saved there is
nothing true to offer, so none are shown. **REPLACES the removal of the
three starter pills ("so many different buttons that I have no idea what
its supposed to do"): those were fixed sentences about anyone, each SENT
as the person's message; these are the person's own things and a press
only opens a chat on one.** And one placeholder for the one bar: the empty
chat's field read "무슨 생각 중이에요?" and every other chat's "메시지
입력"; it is "메시지 입력" everywhere (**REPLACES 2026-12-26 "the field
asks"**). Held by `conversation-starters.db.test.ts` and
`test/chat-from-line.test.tsx`.
**The rows are REPLACED, 2026-12-28 (below); the one placeholder stands.**

2026-12-28, the chat, *"이거 누르면 대화 이어가는줄 알았는데 아니라 좀 놀랐도 /
체팅 경험 너무 느리고 / its not like ur initiating the convo so idk what to
do"*, *"유저한테 왜 저장했냐고 그렇게 다 물어보기전에"*, and of the bubble after a
save, *"이걸로 대화하기는 너무 내가 추구하는거랑 왜 다른지 너도 알지?"*. One cause:
WAKA offered a chat where it had said nothing, and left the person to find
what to talk about. **The rule: a chat act stands only under a thought WAKA
has said, and its words are the next move that thought opens.** The two or
three questions the person might ask next are written when the reading is
(`api/lib/chat-openings.ts`), kept with the line, and served with it: the
first is the act on home, and all of them stand over the bar in the chat.
Pressing one says it, at once. A line already talked about says "Keep
talking" and goes back to that chat (`subject_hash`, `lib/chat-subjects.ts`).
The round Chat opens on the first line not yet talked about; "Another one"
goes to the next. Nothing stored, nothing offered, and no stock sentence
stands in. "Saved" stands alone.
**REPLACES:** 2026-12-26 "WAKA asks one sharp question", for a line (it is
kept for one save and a principle); 2026-12-27 "the question is asked for at
the press", for a line; the quoted-save starters of 2026-12-27, and with them
"a press never sends"; 2026-11-20 "after you save something it should prompt
the user to chat more about it" and E4's "Chat about this" under a save and
under a link; 2026-11-12, the chat on "Does this still matter to you?" and on
the principles page's status line; 2026-12-27 a home line that opens on one
of its saves (`lib/chat-offer.ts`). Also gone, because no save had said them:
"Want to chat about what's on your mind?", "Which principles are guiding you
lately?" (a principle of theirs is said instead), "Last week is still on your
mind", "Some of what you saved isn't part of a pattern yet". Held by
`chat-openings.db.test.ts`, `chat-opening-gates.test.ts` and
`test/chat-from-line.test.tsx`.

2026-12-27, the desktop audit, SET-04, *"every device prints a timestamp to the minute; the list has no group; an unnamed device is '이름 없는 기기'"* (the evidence: "마지막 사용 2026. 12. 26. 오전 2:53" at 12px under each of four rows):
the founder law is *states render, numerals never*. What a person decides
on that page is whether a device is still theirs to keep signed in, and
three states answer it: used today, this week, not for a while
(`deviceUsed`, by calendar day). No numeral is printed on the page. A device
with no name is "another device", which is what it is to the person, not a
report that a field is empty. **A time shown to decide something is the
state that decides it.** Where else to look: Developer still says the day a
tool last read ("Dec 26"), under the standing ruling that a calendar date is
a label (`dateWords`); an opened save's stamp.

2026-12-27, the desktop audit, SAV-05, *"Saves search with no result offers
two ways to clear"*: the field's own x and, 700px to its left, the words
"Clear search". The x is the way; the words are gone, with `worldClearSearch`
from both catalogues. "Clear filters" stays only for what the x does not
clear (a tag, a reading's saves). Trash's search field went the same day
(TRASH-01: *"Search field ... is present though the shelf holds three
things"*): a month of deletes at most is read, not searched. Replaces "Trash
keeps its field" (2026-12-27, the past-chats pass). Held by
`test/saves-rows.test.tsx` and `test/deleted-shelf.test.tsx`.

2026-12-27, first run, *"onboarding도 더 공감되고 이쁘고 좋게 만들 수 있으면
고쳐봐"*, *"제발 one shot하지 말고 explore broadly"*, and the same day, of saves
shown under a sentence, *"now two things to read"*. Walked as a stranger at
390 and 1440 in both languages, the first run never said anything a
first-year would call their own. The hello introduced the app ("Hi. I'm
WAKA.") and gave an instruction before a reason ("Save what stays with
you."). Home then asked two things before one save: first for what was saved
in other apps (Photos, Files, Not now), then "What's something that recently
inspired you?", which asks a person to recall something and to judge it
worthy. The first save was answered "Nothing like this yet. I'll keep it
close.", which is true of a first save and says nothing. Six ways to spend
the first two minutes were written and three were built as pictures
(the first save before the account; three example saves and a connection
"found"; one question a person can answer). The first reverses "account
first" (2026-12-14) and needs an answer to outlive a reload before an account
exists; the second is the tour that was removed on 2026-12-26 and shows an
insight nobody earned. What shipped is the third, cut down again to one thing
to read on each screen: the hello is one sentence that starts from the habit
(things screenshotted and forgotten) and says the one thing WAKA does with
them; with nothing saved the creature says one sentence that names what they
already have (a screenshot, something someone said) and the bar's photo
button is lit; the bring-in ask waits for the first save; and the very first
save is answered with what a second one makes possible. No
request and no model call is added. **Before a person has saved anything, the
only thing worth saying is something they already know about themselves.**
Replaced: "one sentence and one line" for the hello (2026-12-26); "a new
person is asked on landing: Photos, Files, Not now" for a home with nothing
saved (2026-11-27, flow A); the first ask's words (2026-12-15). A version
with three foot words under the question (a screenshot, words I heard, a
thought) was built and taken out the same day: four things to read. Where
else: the account page still has a line under its sentence; a person who
arrives with an account (the door, a join link, the share sheet) is still
shown the hello once, with Start; after the bring-in ask is answered, a
home with one or two saves says "아직은 할 말이 없어요…" and nothing about
what a next save would do. Not verified: on a phone with a real keyboard, or
against a live stack.

---

2026-12-27, a picture-only row in the saves list. On the one-width row it
was a thumbnail in an otherwise empty row. What is true of the picture
stands beside it in quiet ink: the line read off it, else the name the
person gave the file. A camera's or a phone's own file name ("IMG_4001.jpg",
"Screenshot 2026-12-27…") is not a name and is not printed, and when there
is neither the picture stands alone: an empty row is better than a made-up
line. Held by `test/saves-rows.test.tsx`.

2026-12-28, the second look, the past chats (CLIP-01): a chat that opened
with a long message drew its first eighty characters, cut inside a word, and
then printed the tail beside the hour: "오후 11:54 ght", "오후 11:54 더
중요해졌거든." (*"Every single text and design component must earn its
place"*). A tail of a sentence beside a time is not a second fact, it is the
first one spilled. **A line is cut by the style sheet, once, with an
ellipsis; code never cuts it and prints the rest somewhere else.** The row's
lead is the whole opening, held to three lines; beside the hour there is
nothing, except in a search, where it is the place the words were found.
REPLACES "then whatever did not fit on the first line" (2026-12-06). Held by
`past-chats-desktop.test.tsx`. Where else to look: any `slice(` on words a
person wrote (`ReviewEvidence` cuts at 240 with its own ellipsis and prints
nothing after it, which is the allowed form).

2026-12-28, the second look (NOTE-01), *"Every single text and design
component must earn its place … consistent across entire experience"*. On a
phone an opened save being edited read "아직 저…" between its tools and
Save, and a picture going up read "업로드…": the bar has about 45px there.
"Unsaved changes" had left the notepad's bar on 2026-11-08 because Save in
full ink already says it, and was missed in the opened save's bar. It is
gone there too. Work under way in either bar (uploading, saving) is the
app's three lights, its words kept for a screen reader (`WorkingLights`); a
failure is still words. **A bar never holds a sentence it has to cut.**
Where else: a trouble said in the bar can still be longer than a phone's
slot; the bar's tools do not yet give way to it.

2026-12-28, the second look (SHARE-01), *"simple design is best design…
apple style"*. A principle's share sheet offered four long words ("어둡게 ·
정사각형", …) that broke over two lines at 390, over a checkbox, over the
line "카드에만 적용돼요." The ground and the shape are two choices now, two
short words each, all on one line, the chosen ones in full ink; the fine
print is gone, because the field that edits the words is named "Card
wording". **A word names one choice, not a combination of two.** REPLACED:
the four combined words (2026-12-27) and the four swatches (2026-10-15).
Held by `principle-share.test.tsx`. Where else: Edit and Customize on that
sheet are still two folds for one act.

2026-12-28, the founder on a phone, *"I just feel like the settings section
can be even better. I don't know how to explain, but it just feels really
ugly"*, with *"simple design is best design"*: nine rows of one weight, from
a person's own things to a key for a program, and the name and address
twice, as a row and again behind it. The person is the page's title now, the
name changed where it stands; three short groups by what somebody came for;
and what is read once or by few (how it works, terms, privacy, developer) is
four quiet words at the foot. Six layouts were drawn at both widths first.
**When every row weighs the same, none has been placed.** Replaced:
"Settings is one list of rows" (2026-12-26); "Developer is a row of the
list" (SET-08, 2026-12-27); the name, address and language as fields of
Account (2026-12-26).

2026-12-28, the same walk: with two field errors showing, sign-up's own
button ran off a 390x844 screen under 290px of empty sky. Opening the form is
the person's move, so on a phone the creature rises and the form fits, the
legal words untouched. Held by `test/page-trouble.test.ts`.

2026-12-28, of sign-up with its errors showing: *"조잡하고 못생겼는데?"*. The
fix above only made it fit. The page held two ways in at once (Google and its
explanation over an email form), and a sentence under each field cut the one
card in half. Now one way in at a time: choosing email puts the others away
and the quiet line's "뒤로" brings them back; one thing to fix at a time, in
air already kept for it, the cursor in the field it is about; the fields are
two pebbles like the button. Sign-in and "Want me to remember this?" are the
same page and changed with it. What Google hands over is said wherever Google
can be pressed, unchanged. REPLACED: "email and password: one card of two
rows" (2026-12-25), "접기" (2026-12-26). **A page asks for one thing. Making a
crowded page fit is not fixing it.** Held by `test/walk-three.test.tsx` and
`test/page-trouble.test.ts`.

2026-12-28, the same walk, the first minutes. The first page offers the other
language as a quiet word; four presses later the name page asked it again,
as two chips in the middle of the page. It is **the same quiet word at the
foot** there, and only for whoever did not come by the first page. And with
the email fields open, the bubble still gave its reason ("어디서든 다시 볼 수
있어요") over them, which pressed it against the top edge (MEASURED at 390x664:
8px above it); the reason is read before the way in is chosen, and is put away
once it is. News (a refused email, a closed window) always stays. The join
page's words begin at the page's own top line, so whom to ask is on a 390x664
screen in Korean even when joining failed; not one word of the notice changed.
**REPLACED:** the radio group of 2026-11-29. Held by
`test/onboarding-flow.test.tsx`.

2026-12-28, the same walk: an empty list of past chats said "새 대화" in the
middle and drew the round door that does the same at the end of the bar's
line. One new chat on a page: with nothing listed, the word is it. Held by
`test/no-dead-ends.test.tsx`. And on a phone on its side a line of two lines
faded its second at rest with 260px of night on either side (MEASURED at
844x390): the bubble is wider there and its own margins smaller, so the line
is whole. On the shortest phones (667x375) a second line still fades until it
is pressed.

**2026-12-28, found by the same walk: a chat message that did not get through said so twice,
with two "다시 보내기", and stayed there when the connection came back.** **Law 4.** The line
under the message says it, with the one press; the notice over the bar is quiet while that
line is there. It goes again by itself on a reconnect, on coming back to the page and on
growing pauses, under the same id, so what already arrived is not sent twice. Held by
`chat-goes-again` and `conversation-panel`.

## Law 5 — The product is one material, and every surface wears it

> *"Speech bubble doesn't match the grainy texture of the character and the product"*
> *"why this screen so different?"*
> *"and talk about this rather than put it in a button"*
> *"so uglyyyy"* — the first screen's pile of saves (2026-12-10)

The grain, the near-black ground, the Jost ladder, the single meaning channel
(light). A surface that doesn't wear these reads as another app, and the
founder notices immediately and every time.

**Where else to look:** `Login`, `Onboarding`, `PublicProfile`, `Days`,
`Profile` — none of these has been through a craft pass. Also every surface
built after the grain landed, which must *opt in* rather than inherit.

The onboarding pile was this law exactly: five blue-grey wireframe cards drawn
in another app's palette, printing "(148)", "0:42" and a filename (Law 4's
numerals), sinking on a loop nobody started (Law 6). Its fix is the pattern
for any *illustration of the person's stuff*: slips in the ground's own
material, a line in a person's words, dimmer as they recede, still until
pressed. Look for the same in any other mock content drawn on a surface.

2026-12-25, *"did u audit existing design too"*: the main app, looked at place
by place. One save had two pages: pressing it opened the calm one, a link to it
opened an older card with its controls elsewhere. Every line set in italic
slanted Korean, which has no italic. Now one page, and Korean stands.

2026-12-25, the same audit, on principles: the list was calm cards; opening one
led to a second design, a rail of dots with lopsided boxes, a label naming what
had just been named, and when the next review runs. Now the same cards with one
open. The waiting bubble also offered to chat about its own schedule (Law 1).

2026-12-25, *"tbh all screens here are too messy and ugly"* (join, sign-up,
consent, joined): the pebble material had been laid over screens nobody had
made simpler. The newer sign-in screen was already calm, so there were two
materials at one door. Now one flat ground, the creature's light as the only
light, one solid button in one place, and one thing asked on each screen.
**Dressing a messy screen does not calm it: take things off it first.**

2026-12-25, *"simple design is best design"* (the week, a phone surface built
gate by gate and never looked at whole): two tall boxes and ten bare words
stacked down the page, chosen photos shown as filenames, a list of names with
stray bullets, saved lines printed twice, and no creature anywhere. Every
behaviour passed its test; nothing wore the material. Now one page and one
composer: the note is the page, a saved line lights where it stands, a photo
is shown as itself, and the line about the student is the largest thing on
its screen. **The check that was missing is a picture of the whole screen
beside home's.** Where else: the organizer's console, Join and Share setup.

2026-12-26, *"I took screenshots of all the things that look 'off'"*; *"The
experience just isnt too great imo"* (first-run and sign-in): each page was
calm alone and none shared a frame with the next. The creature stood at three
sizes in four places, the button changed width and sat 20px lower after
"Next", the account page's bubble was twice the hello's, and Google sat in
the same grey as the two links under it. Now one skeleton
(`components/onboarding/Skeleton.tsx`) for the hello, the account page,
sign-in and the name: the creature at one size and one height, its bubble the
only voice and growing upward so nothing under it moves, one solid act (the
door's, from the day before) at one width in one place, one quiet line under
it, one row of fine print. **One material is also one frame: the same thing
in the same place at the same size on every page of a run.** Replaced under
the founder's standing permission of that day ("Simplicity wins"): the four
continuous intro beats (2026-11), Skip and the swipe (2026-11-26), "Begin
hugs its word" and the lit ring (2026-12-15), "never a filled slab". Where
else to look: the cohort's door (`Door.tsx`) still draws its own creature at
its own size with a headline instead of the bubble; Join, consent and joined
should move onto the same skeleton.

2026-12-26, *"so slow and chat experience kinda ugly"*; *"Placement should
also optimize for simplicity and beauty and consistent across entire
experience"* (the chat): its bar was 88px narrower than home's and stood
beside an empty 44px column, the creature came in two sizes, and a save
looked different in each place it appeared. Now the chat's pill IS home's
bar (same width, line and height, Back inside it), and one save card
(`.chat-save-card`) is used under the line and under a reply. Replaced under
the same standing permission: "the pill is centred, not the row" (2026-12-06,
for the chat only), "the creature settles small at the top" and "Past chats
is the one quiet word under the creature" (2026-11-30), "References …
deleted outright" (2026-10-10; back as at most two save cards), and Why?'s
saves told as chat turns (2026-11-12). Where else to look: the chats list
still wears the three-column row; the save card on home (`GroundSaves`) and
this one should become one component.

2026-12-26, the same day, *"tbh all screens here are too messy and ugly"*
and *"Every single text and design component must earn its place so we strip
out anything not absolutely necessary"* (the cohort's door: join, consent,
joined, share setup): done. `Door.tsx` is now the skeleton itself. The
invitation, "you're in", "this link isn't open" and the share key are the
creature saying one thing in its bubble; the one act is the skeleton's
pebble at the skeleton's width and height from the top; the other way is the
one quiet line. The notice cannot be a bubble, so it is the one block on its
page in the creature's place, whole and word for word, scrolling inside
itself so the yes under it stands where every other page's act stands. A
closed link's way home is now the page's one solid act, not a grey word.
Replaced: the door's own 112px creature and headline, the boxed error
banner, the visible label over the name field (the field now says it).

2026-12-26, the whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."* and *"simple design is best design … apple style"*: each of the day's
eight pieces had been pictured alone; laid side by side, the same thing was
drawn several ways.
**A save as a card, four ways:** a tile under a top of mind line (14px
corners, 8/10, 13px), a card in the chat (12px, 6/12, 12px, a raised rim), a
card on the saves sheet (14px, 12/14, weight 300) and a ruled row after a
save. One card now (`--save-card-r`, `--save-card-pad`, `--save-card-fill`
in `system.css`): the tile, the chat's card, the sheet's card, and the
earlier save shown after a save, on the week page and under an opened save.
Replaced: "the row over the foot's hairline" for the earlier save, whose own
rule was "drawn as the saves list draws a save" on the day the list became
cards. **Waiting, three drawings:** the lights were 4px in the chat's sheet,
6px on the chat's page, and drawn a third time, still, for the week page; one
drawing now, in `claims.css`. **A screen that cannot load, four looks:** home
(a 190px creature, another typeface and ink written inline, two outlined
buttons of equal weight), first run (an 88px creature, a grey line, up to
three bare words), the saves sheet (a boxed button under its sentence) and
the chat (a quiet word beside its sentence). The two full screens now stand
on the one skeleton (`Door`): the creature says it in its bubble, Try again
is the one solid act, any other way is the quiet line. On a sheet and in a
chat, Try again is the quiet word beside its sentence, brighter than the
sentence. Smaller: the chat's send ring stood 2px right of home's; the mark
that saves your own message stood up to 135px from a short bubble; "Past
chats" was set larger than every other surface's title; a day's date broke
onto two lines for some days and not others. **The check is the walk
itself: every state of every piece, in order, on one sheet.** Where else to
look: the principles page still leaves by a star at its left where every
other page leaves by "<" at the bottom left; the creature is 104 there, 112
on the skeleton, 132 on the week page and 60 in an empty chat; the week's
share card sets English in a different face from the rest of the app; the
chat's trouble line is centred at the top while a sheet's is at the left.

2026-12-26, the second whole-flow walk, the same words and *"simple design
is best design ... apple style"*: the four things that entry left open, and
what the second look found beside them.

**The act that matters most has five looks, and each one means something.**
They were counted as six and none was written down, which is how a seventh
arrives. The rule:

1. **A solid pebble** is the one act of a full page that has no bar: every
   page before home, a door, a screen that cannot load.
2. **A word in the bubble's foot** answers what the creature just said.
3. **A ring at the end of a pill** commits what the pill holds: an arrow or
   the chat glyph in the bar, the word Save in a pill of tools. One token
   (`--act-ring`; unready it is `--act-off`) wherever a pill is. It had been
   written out by hand four times.
4. **A word in full ink with no box** is a sheet's one act (Share) and the
   way on beside a sentence of trouble (Try again).
5. **Raised material is a door**: the bar itself, the round Saves and Chat
   beside it, "New chat" over the list of chats, "Read my week" under the
   creature on the week page.

A new primary act takes the one of these its place names. Nothing was
flattened: "New chat" keeps its pill ("isnt this new chat button too big
lol", 2026-12-09, already fitted it to its words) and Share stays a bare
word (ONE FRAME, this day: "never filled").

**What is read is one size and one weight.** A chat's turns were 18px, a
save on its page 18px at weight 300, a principle 17px in English and 16px in
Korean, the creature's bubble 17px. One token now (`--t-read`, weight
`--w-read`): the bubble, a chat, an opened save, the compose page, a
principle card. Replaced: chat at 18 and the save page's "18px on a desk" at
300 (2026-11-30), the Korean principle card at 16 (2026-11-28).

**One face.** `body` names Pretendard alone, and the week page and every
sheet are drawn outside the app's root, so English and numerals on the
week's share card were set in a different face from the creature's bubble
beside them. Those roots now wear `--waka-face`. The picture that leaves the
app already drew in it.

**Settings, Account and Developer are one list.** Settings was rows in one
soft group; Account was loose labelled boxes, then a group, then loose rows;
Developer was one soft card per tool. Each is one group of hairlined rows
now (`--list-group-fill`, `--list-group-r`, `--list-row-pad`), a field being
a row with its label over it. Replaced: "one soft card per tool"
(2026-11-27).

**Trouble has one place.** It was centred at the top of a chat, centred
under a creature on Principles with a boxed button, and at the left on a
sheet. Everywhere now it is one line at the left where the content would
have begun, Try again a word inside the line in full ink, with a 44px area
under a thumb although the word is small. A full screen that cannot load
keeps the skeleton (rule 1).

**Dead rules.** 213 rules for 111 class names that no component, test or
script names were deleted from the stylesheets (`.onb-go` and its family
from the old first run, the agent profile and session cards, the note
hero). The two tests that look for the unreferenced follow imports and
rendered classes; neither reads a stylesheet for a class nothing wears.

Where else to look: `body`'s own font-family is the root of the face
problem and still names one face; the saves sheet's "more" and its retry
are still boxed (`.waka-over-retry`); a row of the chats list and a row of
the saves sheet are still two components.

2026-12-26, the third whole-flow walk, *"Every single text and design component must earn its place so we strip out anything not absolutely necessary. Placement should also optimize for simplicity and beauty and consistent across entire experience."* and *"simple design is best
design ... apple style"*: the three things that entry left open, closed.

**The sign-up form is on the skeleton.** `/login?signup=1` (a cohort link's
"sign up", and the browser the app opens to make a password account) was
the last page before home with a frame of its own: a creature over a
headline, an "Or" rule, boxed buttons in a card. It is the frame sign-in
and "Want me to remember this?" stand on: the creature says the headline
and whatever came back wrong, Google is the one lit pebble, email and
password unfold from the quiet line's first word, the switch to the other
face is its second word, the legal links are the fine print. Every field,
check, error and legal link is the one it was (the same two form
components), and no legal sentence changed. The fields start open where
they are the way in: the app's handoff, and inside KakaoTalk, whose browser
Google refuses. What Google hands over is said above the pebble, because
under the fine print it pushed the pebble 47px up from where sign-in keeps
it. Replaced under the standing permission of this day ("Simplicity wins"):
"the alternative comes after the thing it is an alternative to" for this
page (Google had already become the one act on sign-in, 2026-12-06: "so
many buttons. dont make it overwhelming"), the "Or" rule, the sentence
under "Welcome.", and "the creature answers the person" (it brightened as a
field was typed in, here and on no other page).

**A sheet's "more" is a word.** The saves sheet's "See more", "More
results" and their retries were the last boxed buttons on a sheet, a
failure stacked over the box as its own sentence. Each is one line now, by
the fourth look of the rule above: the word in full ink, a failure beside
it with Try again, and the three lights while it reads on (waiting never
speaks). `.waka-over-retry` has no rule and no wearer.

**The face, at the root.** `body` named Pretendard and the platform sans,
over `global.css`'s own `html, body` rule that names the token. Two passes
patched the roots that showed it (the login shell and the public page in
2026-11, the week page and six sheets in the second walk). The body wears
`--waka-face` and both patches are gone. Measured by computed style on
every root after the change: the app, the week page, the saves sheet, a
chat, settings, the share sheet and its card all resolve to Jost with
Pretendard behind it.

Where else to look: the creature's second line at home ("activity") shows
its question for an instant and is then replaced by what it found to say
(`sayTheWeather`'s grace), so its words change once without a press.

**One row, and the door's dead sheet (2026-12-26).** Founder: "Every single
text and design component must earn its place so we strip out anything not
absolutely necessary. Placement should also optimize for simplicity and
beauty and consistent across entire experience." Two things the paragraph
above this one named.

*A row of the past chats and a row of the saves were two sets of rules.*
The saves sheet became a thread of days (2026-11-30) and its rows soft
cards (this day); the chats list stayed the ruled list under headings the
sheet had left, so the same kind of thing was drawn two ways one press
apart: 14/0 against 8/10 of padding, a 1.4 line running to four against
1.55 clamped at three, a hairline against a card, a heading above against a
date at the left, no press state against a step of light, and 40px of every
chat's row given to an unseen Delete. Both are one row now ("ONE ROW",
`claims.css`): the day at the left of the thread, said once (`ThreadDay`,
one component, drawn by both lists); the row the save card
(`--save-card-*`), 44px at least, a step of light under hover, focus or a
press; the words at the reading size, three lines at most; Delete, where a
row has one, over the card's own corner at the end of the row's second
line, unseen until the row is pulled left or held, so the row's words keep
the whole card. Measured at 390x760 in both languages: a chat's row and a
save's row start at 110, are 258 wide, 8/10 inside, 15px on a 23.25 line,
18 apart; a chat's row is exactly as wide reached for as at rest (and at
320). The saves sheet is pixel for pixel what it was, at 390, 496 and 1280.
What a row holds is still each list's own, so the rows are one rule and one
day component, not one row component: a save's row measures its pictures,
a chat's row carries its hour, the pull and the hold, and Delete.
Replaced: "HAIRLINES, AND NO SHAPE AROUND THEM" for the chats list (it
still rules Trash, which is not a thread); the chats' day heading above
its rows; `dateWords` for a day inside the last week ("Dec 23"), which is
now the thread's own `dayWords` ("Wed 23", the saves sheet's word in the
same place; "12월 23일" is 58px in the thread's 56px column, and in the first
week of a year it carried the year); and the 560px block that gave the
delete question its own line, a question nobody has been asked since
2026-11-26.

*`door.css` dressed a page nothing renders.* 539 lines scoped to
`.login-shell.waka-door`, which no component has drawn since sign-in and
sign-up moved to the one skeleton. Every class in it was checked against
`src` (the lazy routes, the public page, the join page, the share card, the
legal pages and `index.html`): one rule was alive, the passkey mark's size,
and it moved to `onboarding.css`. The sheet is gone and sign-in is pixel
for pixel what it was. Its tests are repointed at the skeleton, not
deleted (`test/skeleton-material.test.ts`, one case of
`test/material.test.ts`), and repointing found the reason this law has a
"measured" habit: **the skeleton's focus light was written and never
rendered.** `onboarding.css` said `outline: 2px solid` for every button;
`layers.css` holds an unlayered `:focus-visible { outline: none }`
(founder, 2026-08-27: "never show this white border ANYWHERE"), whose
replacement light is scoped to the world. With the keyboard on `/login`,
Continue with Google and Sign in computed no outline and no shadow. A test
reading the sheet would have passed on a rule nobody ever saw. The pebbles
wear the old door's soft rim of light again, as a shadow no hover or press
redraws; measured after, focused and focused under a pointer.

2026-12-27, of the review card on a desktop about 1440 wide, *"why not
centered"* and *"i also think this design can be prettier"*; of the list its
sentence opened, *"this design is ugly"*; the bar that day, *"simple design
is best design ... apple style"*. The sitting was the last place that kept a
material of its own: a dark slip 416 wide hung under a creature that had
risen to the top third, the sentence set left in it, the two answers at the
slip's two edges in 13px, "Later" a 12px word 76px lower. Measured before, at
1440 by 900: creature at y 136 (home stands it at 390), text-align start.
The creature SAYS these things, and it has one way of saying anything: the
light bubble over it. **A review sitting is said in the bubble.** All three
cards (a reading, a pick an agent noticed, an own save asked about again)
are now the bubble home speaks in, centred over the creature where home
stands it, the sentence in the reading step, the answers in the bubble's
foot by the rule "Is this you?" already follows (Law 11). Measured after:
creature y 390, bubble 320 wide with its centre at 720, sentence 17px
centred, answers 15px. A pick and an own save stand in the bubble as the one
save card (`GroundSaves`), which is how a save stands under any line. And a
reading is the SAME OBJECT as a principle's "Is this you?" that merged the
same day (`PrincipleQuestion`): the sentence, the two or three saves it
stands on under it as saves (a press opens that save), then the foot. So the
list the founder called ugly is mostly not opened at all: the saves are in
view. Only when a reading stands on more than the three shown does a press
on the bubble open them all.
Swiping and the arrow keys still answer. The list the sentence opens is the
saves sheet itself, in the mode that shows a named few (grabber, the thread
of rows, a press opens the save), not a page of its own. Replaced, each
test moved with a comment: the dark low slip and "the card is the save
itself" (2026-11-29), the pixel-cornered cold slip for a pick, the edge of
the next card behind, the swipe tag, the film of grain (all 2026-10-15), the
round "Chat about this" between the answers (2026-11-12; it is a quiet word
in the reader's foot), and the page of roots a tap opened from the sitting.
The creature's reply to an own-save answer (2026-11-19) stays, as the line
that opens the next question in the same bubble; after the last card it is
the creature's own line. A save made by keeping a pick is not announced over
the next card. Found on the way, and the reason this law says "measured":
the bubble rendered pure white because the world's focus light is
`filter: brightness(1.75)` and the sitting focuses its card; the card takes
a ring instead (`layers.css`). Held by `test/walk-four.test.tsx`.

Where else to look: Trash's rows are still the ruled list (a third row, in
a list that is not a thread). `chrome.css` still dresses `.login-card`,
`.login-divider` and `.login-google-hint` for the flat screens; the door no
longer wears them, and what still does should be counted before they are
trusted. On the skeleton the creature's own press and the quiet lines'
focus are colour only. With nothing saved and an earlier chat, home draws
no round Chat (2026-12-26) and nothing home reads at rest says a chat
exists (measured: fifteen requests, none of them about chats), so that
chat is reached only by typing a question; drawing the circle for it needs
the server to say so on a read home already makes.
After 2026-12-27: the "why not" panel that follows a declined pick is still
its own dark panel under a creature that steps aside; the page of roots
still opens from the poster's "built from" (without the working note, Law
4), not yet as the saves sheet; a lone picture in the bubble is the ruled
72px tile, small for recognising a screenshot; the saves sheet in its
named-few mode keeps the month heading and the date rail for one save.

2026-12-27, *"i dont want first sentence to be big title like this"* (a
bulleted list pasted into a new note, on a desk): the first line stood in a
36px serif, twice the size of the rest and in another face; every bullet was
a little grey box; and the words were a 680px column over a 560px bar, so
the page had two pairs of edges. Three faults of one material.
**No line is a title.** This replaces "a short first line may be drawn
larger on the opened page, unasked" (2026-11-30, the J boards): the first
line was its own block, its own field and its own class; it is now in the
one field of words with the lines after it, at `--t-read`, and the title
class and its rules are gone from both sheets. It was only ever drawn in the
editor: the opened save, the saves sheet, home's tiles, the chat's pinned
save and a principle's evidence show a save's words as one text or a
truncation of it in the same style, never a headline (checked; nothing
there changed). **A pasted list is plain bullets**: the boxes were "▪" with
the emoji selector (drawn as a glossy emoji square) and word processors'
private-use marks (drawn as empty boxes); a line that begins with one gets
"•" in the reading face, its indent kept, a tab after a mark becoming one
space (`lib/pasted-list.ts`). Only the clipboard's plain text is read.
**One column, the bar's**: the writing page, its quick paper and the opened
save (its day, words, picture, read words and what it became) are
`--bar-width`, and the opened save's pill runs to the row's end as the
writing page's does (it stopped 44px short). Measured at 1440: day, words
and row all 440 to 1000. Where else, still open: a quote line is still an
italic serif at `--t-lead`; a list line that wraps has no hanging indent (a
plain field cannot draw one); a list already in a draft or a save keeps the
marks it was pasted with; on a phone the words begin 6px inside the bar's
edges, as before.

2026-12-27, *"I also want to build ability to just drag and drop screenshots
right into the Waka surface"*. On a desk, with home at rest, the whole
window takes a dropped or pasted picture: the notepad opens on a fresh page
with it attached and the caret ready, by the bar's picture button's own
path, so the checks, the refusals and the upload are the same ones. Words or
a link dragged in open the notepad with them. **While something is held
over home only light answers**: the creature brightens and the pill, where
the page will open, wears the lit edge of a primary act; no box, no banner,
no word; a drag that leaves the window or ends puts everything back
(Law 6). A drag begun inside the window is not an arrival; a phone is not
listened to; a drop while a save is being prepared, on home or on the note,
is refused in words and never lost. Where else, still open: the notepad's
own held state is still the dashed line and sentence the founder chose on
2026-11-30 ("Dump anything"), so home and the note answer a held file two
ways until they say which; the chat page takes no dropped or pasted picture
(it did not before). A dropped file that is not a picture goes through the
note's file button's door, so a PDF is taken and what that button refuses
is refused in its words.

2026-12-27, at a picture dropped into the note, *"I honestly think it's kind
of ugly though like I don't know why but this feels ugly"*. Measured at
1440x900: the day and the words began at 440 and a tall picture floated
centred at 606-834, so one column held three alignments, and the gap above
the picture (16) was not the gap under it (18). **One left edge for the
day, the picture and the words; one gap; nothing centred alone in a
left-aligned column.** The picture keeps its own shape, never taller than
45% of the window, a wide one reaching the column's right edge, with the
save object's 20px corner; two stay a pair and more stay a grid, both from
the same edge to the same edge. The opened save draws it the same way.
Chosen from five treatments drawn side by side on six cases. Rulings
replaced: the centring in "a picture first leads" (2026-11-30) and in "the
picture is the page" (2026-11-27, with its 6px corner and its height of the
window less 20rem). Where else, still open: the week page and a principle's
evidence were not looked at for a picture centred in a left-aligned column.

2026-12-27, *"폰트도 다양하게 봐봐 젤 이 프로덕트에 맞는 깔끔한 옵션으로
부탁해"*, *"i dont want first sentence to be big title like this"*, *"simple
design is best design … apple style"*: the product was one material in two
typefaces. Latin letters and every numeral were drawn in Jost, Hangul in
Pretendard, so "실리콘밸리에서 Try to be comfortable 라고 적었다" changed face
twice in one line and "10:46" changed face beside "오전"; the note page's
first line wore a third (Fraunces, which has no Hangul). Sixteen faces and
five pairings were pictured on the real screens before choosing
(`fonts/REPORT.md` in the session's scratchpad). **One family carries every
script, or a mixed sentence has a seam.** Now Pretendard Variable alone,
from the app's own origin: `styles/fonts.css` bundles upstream's slices for
the web and the phone build alike, `index.html` asks no other host for a
font (it asked Google Fonts and jsDelivr for six families, in three
render-blocking stylesheets), and every face token points at `--waka-face`.
Mono is the device's own. Measured in a browser, Korean and English, phone
and desktop: Hangul, Latin, numerals and 「」→… all drawn from the one family,
every font request to the app's origin. `test/type-scale.test.ts` holds it:
no stack spelled outside the token definitions, exactly one family loaded,
no face named in a script outside `lib/face.ts`. Replaced, under the
standing permission of 2026-12-26: the two-face system (*"TWO faces for the
world"*, `index.html`; *"JOST FIRST, PRETENDARD BEHIND IT"*, 2026-10-15,
the share card); "the Jost ladder" in this law's opening lines; the serif
face of the note page's title and quotes (2026-11-30, the chosen mockups);
JetBrains Mono as the monospace. With one family that has no italic, and
the browser told not to fake one, a line set in italic now stands upright
in every script, not only in Korean (2026-12-25). Where else, still open
and listed line by line in `fonts/SWEEP.md`: weight 300 under 22px (a Jost
habit that thins Hangul on the night ground), the bubble's 1.4 line height
for Korean that wraps, label tracking of 0.16em on Hangul, the note page's
first line still at title size (being removed on another branch), and the
fallback face's metrics, which need a look on a real Mac, Windows machine
and Android phone.

2026-12-27, *"이것도 진짜 못생김.."*, *"얘도 못생김"*, *"이것도 진짜
못생겼고"*, *"why not centered"* (Principles in a desktop browser: the first
principle, one held, one opened). The first was broken, not plain: things
were drawn on each other. Reproduced at 1440x900 against a mocked account
with one newly found principle of three Korean lines and measured, it was
the RESTING state, identical six seconds later, not a frame of the motion.

**A screen drawn over a page shows the page.** The first principle's
reveal was `position: fixed; inset: 0` at 82% of the ground's colour, laid
over the Principles page it belonged to. So the page read through it at a
fifth of its light: the creature (its body at 659 to 781, 117 to 239)
stood under the label at 684,144 and the statement at 480,179; the page's
bubble showed dim above; the held card at 448,317 to 992,429 showed its
own copy of the statement, and the reveal's answers at 628,371 lay across
that card. The veil was a child of the page's scrolling column, which
wears a mask (`.waka-over:has(.waka-ground-being)`), and a mask clips what
is inside it: the "whole screen" veil was painted only in the column, 650px
wide (395 to 1045), a dark stripe down the window. And it carried its own
answers, two of them ("That's me", "Not quite") when the sentence was
already held, three in other words when it was still asked, beside
`PrincipleQuestion`'s three.

**Principles is one form now** (`PrinciplesOverlay`, "ONE FORM"). Every
state with something to show is one group in the bar's column
(`--bar-width`: the group, each card and the "<" share one left edge, 440
at 1440; the cards had been 34rem, 448 to 992, in a 650px column) and on
the centre line both ways, as the waiting ground stands: the creature's
bubble only when it speaks (the question, in the component and words home
uses, with the saves it stands on as the shared save card; or, once,
"첫 원칙을 찾았어요."), the creature at 120, then the held cards, each
statement once, in the middle of its card, the whole card the way in.
Nothing is drawn over the page. **The opened principle is that card
opened** (`home.css`, "THE HELD CARD, OPENED"): the same width (it was 580
beside 544), the statement in the card's own type (`--t-read`, centred; it
was the lead size at the left), its saves as the shared save card two
across (`GroundSaves`; they were a ruled quote with a caption in a third
size), and one centred row to act (words, then the marks; they were words
at the left and a pencil at the far right). A press on a save opens the
save. Both fields that open a sentence are as tall as their words (two
rows cut a three-line principle as it opened, in the bubble and in the
opened card).

Measured after, Korean and English, at 1440x900, 390x760 and 496x578: the
statement is one text node in every state; no word's box meets the
creature's body; the first principle found at 1440 is bubble 627,225 /
body 660 to 780 / card 440,479 to 1000,591; one held is the body over the
card at 440,445; an opened one is 440 to 1000 wide. Walked: none, first
found (held, and still asked), after each of the three answers, Not quite
with a long sentence and its save and its failure, a Yes that fails, one,
two, three and four held (three shown), a long statement, asked and held
together, loading, failure, opened with one save, three, seven, a picture,
a link, none and a save that is the statement, the opened card's edit,
arriving by home's star and with home's question up, and leaving by "<".

Replaced under the standing permission of 2026-12-26 ("simplicity wins"):
the first principle's reveal (insight goal, phase 5: the saves drifting
into the creature, the large type, "the meeting's wow moment"); the
question's `card` form on Principles (2026-12-26); "the creature still
rises to its place above them" for a held page hung from the top
(2026-11-26; it is centred with what it holds); the statement at the
card's left; "one row, two registers: words on the left, marks at the
row's far end" (2026-12-26; one centred row); and the 580px sky column.
Held by `test/principles-desktop.test.tsx`, `test/principles-ground.test.tsx`
and `test/principle-question.test.tsx`.

Where else to look: the opened principle stood on home's sky while the list
stood on the Principles page; one page since 2026-12-28. Loading and trouble on Principles are one line at the
column's top left with the rest of the page empty (the rule of
2026-12-26), which on a desktop window is a very quiet failure. An
agent's wall keeps its name, date and Share under each statement and was
not walked in pictures.

2026-12-27, the past chats on a desktop with a mouse, *"삭제 위치도 좀 이상하고"* and *"새 대화도 버튼 좀 쓸데없이 큰 듯"* (and of the app that morning: *"이거 말고도 좀 이상한 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인 이쁘게 좀 고쳐봐"*):
*"New chat" was a pill of two words, 109 by 64 (118 by 74 with its shadow),
alone at the centre of the foot with the "<" 240px to its left: a phone's
bar stretched across a desk.* It had been fitted to its words on 2026-12-09
("isnt this new chat button too big lol") and left a pill. It is home's
round Chat now: the same door, the same glyph, the same 64px circle of the
raised material ("raised material is a door"), at the END of the bar's
line, named by its label and its tooltip. The "<" is where every page keeps
it, at the line's start. *The column and the bar were two widths* (419 to
1021 over 440 to 1000): the page is the bar's width now, so at 1440 the
title starts at 440 where the "<" box starts, and the rows, the search
glyph's box and the door all end at 1000, on one centre line (720). At
390: 16 to 374 for the bar, the door 310 to 374. *The thread's line ran
past the last row and stopped in mid-air* (38px under three chats): it was
one line the height of the thread; it is drawn by each day that has a day
after it, from its light to the next, so a thread ends at its last light,
on the saves sheet too. What scrolls under the foot goes into the night
(a row's words stood between the "<" and the door). **The same act is the
same object at the same size wherever it is, and a column and its bar are
one width.** Replaced: "it HUGS ITS TWO WORDS" (2026-12-09); "New chat
keeps its pill" in the five looks above (it is still the fifth look, a
door of raised material); the title "alone at the top" centred. Not
verified: on the founder's own browser; against a live stack.
2026-12-27, *"이 내용으로 대화하기 눌렀을때 이건 좀 이상한데?"* (the chat a
top-of-mind line opens). Measured at 1440x900 before: the line at the top
left corner at 13px in soft ink, starting at x380 while the bar starts at
x440; its saves as one-line cards (home's are two lines); the waiting
lights at y744, some 700px under the line; and home had shown the line
with no saves while the chat showed two. Now: the line at `--t-read` in
full ink; **home's own tiles under it (`GroundSaves`, the words home
showed)**; **one column, the bar's** (`--chat-measure` is `--bar-width`
here, **REPLACING the 680px chat measure of 2026-11-30**; subject, thread
and bar start at x440 and are 560 wide); the lights directly under the
saves and the question arriving in that same place (y241, no jump). The
server reads the chat's saves by home's rule (`loadGroundSaves`), so the
two surfaces agree, including on none. **REPLACES "small" in 2026-12-26's
"the line small at the top".** The gone state (a save deleted in another
tab) was a grey run-on line in an empty page: it is the creature at the
empty chat's size with one sentence in its bubble and the way on as the
word at the bubble's foot; what was typed stays. When the question cannot
be made, one line says so where it would have stood (trouble has one
place); it no longer says "your message is still here" about a message
nobody sent. No creature was added to a chat with a subject (2026-12-26
stands). Held by `test/chat-from-line.test.tsx` and
`conversation-opening-grounds.db.test.ts`.

2026-12-27, the desktop audit, SET-02, *"five layouts under one menu, and three button looks that exist nowhere else"*; SET-03, *"the browser's own validation bubble appears, white with an orange icon, in English ('Please fill out this field.') inside a Korean product"*; SET-08, *"the 'introductions' row carries a two-line explaining note inside the list, and '개발자' hangs below the group as a 13px grey word"*:
"Settings, Account and Developer are one list" (2026-12-26) was applied to
three pages and five more hung under them. Devices was bare hairlined rows,
Password and Delete a sentence over an outlined pill, How it works bold
headings over small lines, Developer grey filled pills, a tool that would
not load a boxed Try again. Every page under Settings is the one grouped
list now, in three sizes (the title, the row, the small step). **A page's
committing or destroying act is the last row of its group, a word in full
ink (the fourth look); a confirm asks in that row, Cancel beside the act.**
Change password is dim until both fields hold something and the form takes
no browser validation, so the only words on the page are the product's; a
refusal is the page's one trouble line. Refresh is gone from Devices: the
page reads when it opens, and a failed read carries Try again inside its
line. Copy, Make a key, Done and Disconnect in a tool's row are the same
word. The bookmarklet, a door carried to the bookmarks bar, wears the
raised material (the fifth look) instead of an outline. On the overview a
row is one line: Introductions opens its page, where the unchanged sentence
of what is shared stands beside the switch, and Developer is a row of the
list above Sign out. `.waka-settings-erase`, `.waka-session-*`,
`.waka-connect-button`, `.waka-settings-quiet` and the unreachable "How it
works" corner card are deleted. Replaced, under the standing permission of
2026-12-26: "the answering act is the edged pill" (ONE BUTTON, ONE SHAPE,
2026-11-27), "the tool card's own filled pill" (2026-11-27), "one quiet
word at the very foot" (2026-12-26), "a pill ... edged, not filled" for the
bookmarklet. Where else to look: the checkbox in a tool's first step is the
browser's own; Terms and Privacy inside Settings are English prose in a
fourth size (the founder's text, not touched); the public profile and the
cohort console still draw their own buttons.

2026-12-27, the desktop audit, batches B and C (saves rows, Trash).
SAV-01, *"A save that is only a link or only a voice note is a blank card in
the saves list"* and A11Y-01, *"Screen-reader names in English inside the
Korean product"*: the row drew the person's words or a picture and, having
neither, drew nothing but an English word for a screen reader. Every kind
draws something true of it now, with the marks the notepad already uses: a
link its mark and its title (with no title, its host, never the raw
address), a recording its mark and the word for one, a file its mark and its
name (`keptLines`, `ArchiveDays.tsx`); the words come from `attachmentLabel`,
so what is heard is what is seen. A recording's transcript is not shown: the
server keeps it off every list (2026-11-28). **A save that cannot be seen is
deleted to the eye.** SAV-06, *"Save card radius and padding are not the
converged ones ... Rows are 41px tall for one line"*: `--save-card-r` is 20
and the padding 12 by 16, changed once in `system.css` for every surface
that wears the card (replaces 14 and 8/10, 2026-12-26). TRASH-01, *"Trash is
a ruled table with 12px acts at the far right and four type sizes"*: Trash
is the thread and the card the saves are (`ThreadDay`, `TrashRow`), by the
day each was deleted, on the bar's column (title, rows and "<" from one left
edge: 440 at 1440), in three sizes (the title as the sheet says its month,
the saves, the small step). Restore and Delete for good are rows of the
row's ⋯, the menu a past chat's Delete is in; the card's own press opens it
too, because a finger has no hover and a deleted save cannot be opened.
Delete for good still asks in place, on one line under the card. A deleted
picture is named "Photo" with the picture mark, never by its file name.
Replaced: "HAIRLINES, AND NO SHAPE AROUND THEM" for Trash; the two verbs at
the row's far end and "on a phone they go under the words" (2026-11-26,
2026-11-27); the centred grey title on this page. SAV-05, *"the empty list
is one 13px grey line in the corner of an empty screen"*: said once on the
centre line, as the empty chats list says it. TRB-02, *"nothing is said. The
list simply shows."*: an address to a save that is not here says "That
inspiration isn’t here anymore." (그 메모는 이제 없어요.) where the list begins, and a
refused delete says so on that same line; it was a boxed pill held at the
sheet's foot, the one trouble on the sheet said elsewhere in another shape
(`.waka-over-undo`, removed). **An address that leads nowhere, and an act
that did not happen, each say so in one line where the content begins.**
Also, for every row with a ⋯ (the past chats too): the words now stop short
of it (measured at 1440: they ran to 968 under a ⋯ whose box starts at 952;
the rule that kept them clear lost to the card's own padding). Held by
`test/saves-rows.test.tsx`, `test/deleted-shelf.test.tsx`. Where else, still
open: the opened save's own names for an unnamed picture or recording are
English (`lib/data.ts`, "Photo" / "Recording", the note page's branch); the
empty list is not yet said by the creature (the audit's proposal), because
the sheet has no creature; Trash cannot draw a deleted picture, since the
server's list of deleted saves carries only that there was one; the
"30 days" in Trash's one line is a numeral, left for the founder to rule.
Not verified: on the founder's own browser; against a live stack.

2026-12-27, the audit of the opened save (NOTE-02 to NOTE-06), after the
founder's *"이거 말고도 좀 이상한 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인
이쁘게 좀 고쳐봐"*: an opened save was not the note it was written as.
**An opened save and a note being written are one object.** Measured and
fixed:
- pictures stood with no gap and ran on under the bar; on a phone a
  screenshot was 775px tall in a 760px window and began 6px left of the day
  and the words. One column, one 8px gap, at most 45% of the window on a
  desk and on a phone, and the ground closes over what scrolls behind the
  bar.
- "not used" and its trouble line began at x=0, 440px left of the words;
  they take the words' column, and the trouble line no longer calls the act
  an answer.
- a link-only save stood under 360px of nothing, in an outline; a save with
  something attached has no empty floor and the link wears the save card.
- a recording was played by the browser's white player, the brightest thing
  on the page; it has the page's own press and a line of lights, and "try
  again" under it is a word with no box.
- a link with no title printed its whole address with the query string; it
  says its host and its path.
- a picture or recording with no name was called "Photo" / "Recording" to a
  Korean reader; it is 사진 / 녹음.
Ruling replaced: "on a phone the picture keeps the column" (2026-11-27
board). Where else, still open: the saves list, the trash and the chat's
cited save still read `label` and can say "Photo" in Korean; the browser's
player is still used wherever else a saved recording is drawn outside the
opened save; a transcript's own acts under a recording keep their boxes.

---

2026-12-27, audit PUB-01 (the public page `/@handle`). The one page a
stranger sees had no creature and no light, five sizes of type from a left
edge of its own, and its one act as a 13px word in the corner. It stands on
the skeleton every page before home stands on: the creature on the centre
line at its present size, what is most on the person's mind in its bubble at
the one reading size with whose page it is above it, the rest as a short
list under the creature in falling ink, the act as the lit pebble at the
foot. Opening, not opened and not here go through `components/Door.tsx`, as
a closed cohort link does. Where else: `/share-setup` and the cohort console's
"not the organizer" were the other one-line pages; the console's is on
`Door` in this change. Held by `test/public-page.test.tsx`.

2026-12-27, audit JOIN-01 (`/join/:code`, the notice). At 1440 the notice a
student reads before saying yes was a 297px strip of grey at the top with
500px of nothing under it, and what went wrong was centred over the pebble.
On a desk window the words to read take the 560 column in full ink and
stand in the middle of the room above the act; the trouble line is one line
at the notice's left edge. The notice's words, the consent and its version
are untouched. Where else: `/share-setup`'s steps use the same block and
take the same column.

2026-12-27, audit COH-03 (the organizer's console). A raw form: a 36px
title, a 664 column, four fields to a row so a talk's title was cut at
162px, two loose tables of counts. It is the 560 column with grouped lists
on `--list-group-fill`: one talk to a group, the title the whole width, the
two times side by side where there is room and stacked where there is not.
The counts stay, because they are what the organizer's gates read and only
the organizer sees them; "numerals never" is not waived anywhere a student
looks. The date fields are the browser's own and follow the browser's
language, not the product's.

2026-12-27, audit SHARE-01 and SHARE-02 (the three share surfaces). The
week's line was set at 28 whatever its length: a long one ran twelve lines,
pushed the dates and the creature through the picture's foot, and could not
be drawn as a file at all. The line steps down with its length (28, 22, 17)
by one function the sheet and the file both ask (`weekLineSize`), and the
creature's place is fixed. And the one act had three designs: two bare
icons on a save, a word on the week, a white square button beside four
unlabeled swatches on a principle laid out in two columns. All three are the
picture on the centre line with the word "Share" in ink under it; a save
and a principle put "Download image" beside it as the quiet word, and a
principle's four looks are their own names, the chosen one in ink. Replaced:
"a save button icon and a share button icon ... just put the icon"
(founder, 2026-10-16) and the looks "shown rather than named" (2026-10-15).
Not done: the week still stands on its own sheet with a grabber, where the
other two are pages with the way back on the bar's line. Held by
`test/share-sheet.test.tsx`, `test/principle-share.test.tsx`,
`test/weekly-card.test.tsx`.

2026-12-27, second pass on the share sheets (the coordinator's read of the
principle share at 1440 by 900). Three faults in one picture: the page's
column was 602, the bar's line 560 and the card its own 450, so the looks
started left of the card and the way back left of both; a heading under the
choices was cut through its letters by a footer standing in the flow; and
the act floated between the choices and the way back. A share sheet has one
measure now (the bar's 560, less on a short window so a square card fits)
taken by the card, the choices and the bar's line alike; the act stands ON
the bar's line beside the way back; what scrolls fades out above that line.
MEASURED at 1440 by 900: card, looks and the way back all start at x468;
at 390 by 844 all at x16. The same on a save's share sheet. Where else:
search and "what changed" still take the 602 column over a 560 bar line.

2026-12-27, the saves list on the 1040 measure (founder, of this list:
*"this design is ugly"*, *"simple design is best design… apple style"*). A
picture with one line of words was a 210px card, mostly empty, and because
a picture's card hugged what it held the right edges were ragged (190 wide,
then 580). Three treatments were drawn on one board (thumbnail at the row's
start; words left and thumbnail right; bare picture tiles in a grid) and
the first is built: on a desk every row takes the column, and a picture is
a 48px thumbnail at its start with the words beside it, the first three
when a save holds several. The second left a picture-only row looking
blank; the third made a second object beside the card. Replaced: "the card
is as wide as what it holds" (audit SAV-02) and the 130 / 160 / 190px
frames (2026-11-30). Kept: one frame from the first paint, no blank rows,
Trash on 560, the phone's own frames. Held by `test/saves-rows.test.tsx`.

2026-12-27, audit COH-01 and COH-02 (the week page, behind `WAKA_COHORTS`,
which stays off). A first pass in dress only. The column is the bar's 560;
a talk's title is a line at the reading size, not a 30px heading (the "big
title" the founder refused on the notepad); a line about the person is at
the bubble's reading size; a classmate's save wears the one save card with
the saver's name as its quiet line; a save that is only an address says the
site and the page instead of the raw address; leaving the cohort stands
apart at the foot. NOT done, and still wrong by this law: the three places
are tabs across the top and not in the bar's pill; the page has its own
composer and not home's; the reading shows two lines at once with answers
as loose words. Kept on purpose: names wear their hue as a glow (founder:
"names or hues, never a count"), which the audit read as colour used for
meaning; "leave" stays on this page, because it is the way out of a consent
and moving it is the founder's call; a classmate's picture is the word
"사진" because the picture itself is never sent to another member; and the
page has no "<", because a member's plain open of `/` comes straight back
here (`RequireAuth`), so a way back would loop. COH-04 (the Shortcut's
install page cannot be reached) is not changed: it waits on the founder's
own iCloud link (decision 9). Held by `test/cohort-save-words.test.tsx`.

2026-12-28, the same pass finished (audit COH-01, COH-02), ONE BAR. The
three things the 2026-12-27 entry above left "NOT done" are done in this
and the next two entries. The week's own composer is gone: the page wears
home's bar (`HomeBar`), and each of its doors hands the press to home
(`lib/bar-handoff`), which opens the one note screen. "In the cohort" is
chosen there, where the save is made: a quiet word at the end of the note's
day line, "기수에 함께 두기" / "In the cohort", lit when on, off for every
save until chosen, and drawn only for a member. The save is made as any
save; the placement is the request it always was, sent after the save
exists and kept on the device until it lands (`lib/cohort-placement`), so
no API changed. The choice is written against that save's own draft at the
press, so a save resent later still goes and no other save picks it up; in
a talk's note it goes back to off after each line. A placement the server refuses is dropped and the save
stays private. REPLACED: "ONE PAGE, ONE COMPOSER" (`pages/Week.tsx`,
2026-12-25, and the goal's table row "words, photo, camera, voice and Save
are one composer at the foot"); "open it during a talk and be typing at
once" (the caret landing in the talk's note; the page takes no caret now);
the talk changed with one tap (a save goes under the talk on the clock, as
`momentAt` says); the week's own camera door (home's note screen has the
phone's); the week's own offline outbox for new saves (`lib/week-outbox`
only sends what an older build left waiting; a new save is home's, and
the placement waits in its own queue); and what the last save became drawn on the
week, with who else and the offer of a first reading after a save (home
answers every save in the creature's bubble). Its words went with
it (eleven messages, `weekReadingOffered`); `SavedMoment` in
`SaveBecame.tsx` is left with its test and nothing draws it. Not changed: the consent
words, the notice version, erasure, leaving, and what the server returns.
Where else: the voice door pressed on the week reaches home's note screen
after the page has changed, so a browser that wants the press itself for
the microphone may ask for one more. Held by `test/week-page.test.tsx`,
`test/cohort-placement.test.ts`, `test/home-cohort-door.test.tsx`.

2026-12-28, the same pass, NO TABS. Three arrangements of the week's three
places were drawn (one scrolling page with quiet section words; the cohort
as the page with the other two folded into home; a row of three words in
the bar's column). Built: the cohort is the page. "My saves this week" are
saves, and home's saves list already holds them by day; "back to you" is
what the creature says, so it is the creature's bubble at the head of the
page; what is left is the cohort itself (talks by day, classmates' saves,
people, pod, leaving), one column under the creature, and the bar at the
foot. That is the skeleton every page has, and it needs no words to move
between places because there is one place. The scrolling page put three
labels and a second list of the person's own saves on one screen; the word
row was the tabs again, lower down. A talk's note ("save this line") stands
inside its talk, with the same quiet "In the cohort" word beside it.
REPLACED: "Three places and nothing else: Save, Back to you, Cohort"
(`pages/Week.tsx` and `docs/goals/the-week-comes-home.md`, 2026-12-23 and
2026-12-25); the light on the "Back to you" tab for an evening line not yet
looked at (the line is what the creature says first on arrival, so there is
nothing to point at); and, in the cohort place, "a talk only just begun,
with nothing kept yet, gives way to the last one that has something": the
talk on the clock is the one opened, because it holds the student's note,
and it is never called empty (a talk that ended empty still gives way).
"Leave the cohort" is where it was, apart at the foot of this page. Held by
`test/week-page.test.tsx`, `test/cohort-place.test.tsx`,
`test/cohort-save-words.test.tsx`.

2026-12-28, the same pass, THE READING IS ONE LINE AT A TIME (and Law 11:
under a statement about the person, the controls answer it). Tonight's line
and the week's reading stood one under the other, each a large sentence
with its answers as loose grey words. They are said the way every question
the creature asks is said (the review sitting's `ClaimSlip`, home's
`PrincipleQuestion`): one bubble over the creature; a quiet line saying
which this is; the sentence at the bubble's reading size; the saves it
rests on as the save cards a sitting shows; the answers in the bubble's
foot, the yes in ink and the others quiet; after a Yes or a Partly, known
or new stands where the three stood. Two lines are stepped between with
the dots under the creature, as home's lines are; the press that asks for a
reading ("Read my week") is a line of its own. Waiting is the three lights
and the glasses, never a sentence. REPLACED: `BackToYou`'s "The line is the
largest thing here; the saves under it are quiet" (2025-12-25), for the
bubble's one reading size and its save cards; the talk a save was made in,
printed over each save under a reading (the cohort's own list says it); and
"reopening shows what was pressed" for the second answer only: the first
answer is redrawn in ink, known-or-new is kept on the server and not drawn
again. `components/BackToYou.tsx` is gone; `components/WeekSaid.tsx` is
what says it. Held by `test/week-said.test.tsx`.

2026-12-27, audit ADDR-02: old addresses still drew old screens. A link to
`/?inspiration=<id>` opened a fourth design of a save, `/?view=field` a
home with no creature and no sentence, `/?find=1` a third search surface.
On arrival each is now rewritten, in place, to the saves sheet
(`/?open=saves`, and `&note=<id>` for a save), before the router reads it
(`lib/old-addresses.ts`). Only on arrival: home still writes some of these
for its own open states, and those are not moved under the person. NOT
done: the old branches in `pages/Home.tsx` are still there, because home
still reaches them from its own states; `/?view=sky` is left because a
deploy check opens it (`tools/e2e/dev-generation.ts`); `/days` is left
because a ruling set it aside and says it still answers
(`lib/page-menu.ts`). Held by `test/old-addresses.test.ts`.

2026-12-28, the second look, a finding handed over by the founder's own
circle: a Korean list said **"Inspiration"**, and a save of three pictures
was "3 photos" (*"Every single text and design component must earn its place
… consistent across entire experience"*). The name of a save with no words
(`inspirationPreview`) is English and is stored on the loaded row, because
it is compared against (`onlyAttachments`) and must survive a language
switch; the mistake was drawing the stored name. **A stored name is never a
drawn one**: every place that draws a preview passes it through
`shownPreview(locale, …)`, which says it in the reader's language and as
what it is, never how many (사진, 녹음, 링크, 파일, 저장한 순간; states render,
numerals never). Applied to the saves list, search, the chat's save cards
and their reader-only names, the review's pair, the creature's list of
saves, and the stand-in an opened save shows before its text arrives. A
person's own words are never translated, even the one word "Photo". Held by
`saves-rows.test.tsx`, on the rendered Korean list. Where else to look: any
other value computed once at load and drawn later (dates are already said
at draw time; an attachment's `label` goes through `shownAttachmentLabel`).

2026-12-28, the saves list's tags (founder, on a phone: *"this selection of
the tab is kind of ugly. The design."*). The chosen tag was an underline on
a desk and a ring on a phone, and a press filled its 44px box with a bloom
behind a 30px ring, so the light stood out past the ring and was cut flat.
Drawn at 390: the ring with no press light, the word alone in full ink, a
soft filled pill, a dot under the word. The founder picked the ring
(*"이거"*), and it is built on every width. The same press left the sheet empty behind three lights while
the server was asked; the saves already held under the tag now stand at
once. Replaced: "a soft lit line under it" (the desk's
underline). Held by `test/archive-days.test.tsx`.

2026-12-28, the founder on a phone, *"after I click on the first section,
like my name and email, the next page, it's not consistent. Like this one
changes size, so it feels weird"*: measured at 390, rows were 44, 45, 55, 60,
62, 65, 66 and 69px by page, the first group's top moved, and Account's grew
from 329 to 374px about 60ms after it was drawn, when the passkeys came.
Every settings page is drawn by one frame now (`SettingsFrame`): title at 20,
a quiet line at 48 whose room is kept when it is empty, the first card at 84,
rows of 56, the way out at one place; what a page needs is asked for when
Settings opens. `test/settings-one-frame.test.tsx` finds every page by
pressing and holds it to that. **Sharing a style is not sharing a frame: if
a page can lay itself out, it will.** Replaced: a device's and a passkey's
word at the row's end (SET-02, SET-04, SET-05, 2026-12-27; the row asks now,
and a passkey is no longer removed on one press); "Disconnect" for a device
(it is Sign out, as its question says); How WAKA works as rows (SET-02);
Trash from Settings in the saves' sheet (2026-11-27; the sheet's own Trash
stays). Where else to look: Principles, past chats and the week each still
lay out their own title.

2026-12-28, the week page looked at on a phone before the January 10 test,
under *"simple design is best design"* and *"every single text and design
component must earn its place"*: ONE TALK IS THE PAGE. The pass of the day
before had given it the product's skeleton and left its middle as one list by
day. Measured at 390 by 844: the talk on now stood under every talk before it,
so on the third day its note began at y 612 with the bar at 752; a title that
wrapped sent its time to a line of its own that began with a dot, the title
hard against the day's name; five labels of one grey 13px ("what you marked", "the speaker
was saying", "also kept by", "what classmates saved", "yours, in the cohort")
stood in one column, and one save was printed twice under two of them; the
note was a grey word with no edge, its two acts at opposite ends of the page;
the asking bubble's words sat about 6px under its middle, because a row made to be a
foot was alone in it; and the bar held an unseen circle at its right.
**When one thing on a list is what the person came for, it is the page and
the list is what is left.** Three structures were drawn in the real app, each
in every state, and compared: (A) one talk open as the page with every other
talk a row under it; (B) the days' thread the saves and the past chats wear,
the open talk inside its day; (C) a grouped list for each day, the talk
opening inside its card. B gave almost a quarter of a phone to the days'
names and line, the note the narrower for it, and left the note some 250px lower; C put a
card in a card in a group and the note under the fold. A is built, B and C
are deleted. Now: the open talk's title, its day and time under it as one
quiet line; the note, an edge that lights while it is written in, "이 줄 저장"
and "기수에 함께 두기" beside each other inside it; a save of mine is one card
with what the speaker said, who else saved it and the way to take it out; one
named part, "같은 기수 사람들이 저장한 것", its first three and the rest behind
"더 보기"; then the other talks, the pod, the people, and leaving. A press on
a talk is answered at once, the rest follows. With nothing written the note's
act says what it saves ("이 순간 저장"), and the cohort word waits for a line
it could be about. **What is written in has an edge; what was written is a
card; what is pressed to go somewhere is a row.**
*The bar.* The right circle is home's Chat; this page has none, and held its
place unseen so that the pill stayed on the centre line, which left what could
be seen leaning left (founder, 2026-12-15, *"make … the bottom bar centered
with what's already there"*). The "<" is at the column's start as on every
page, and the save, hugging its words, at its end, as the past chats' door is.
*Law 12.* The bubble says what a press gives ("이번 주를 한 문장으로
정리하기"); too few saves, no talks, and a talk with nothing in it each say the
one thing to do. *Law 8, found on the way:* the organizer's page could not be
scrolled. `.waka-page` hides what does not fit and expects a scroller inside
it; this page had none, so of 4071px the first 844 could be reached, and the
people, the counts and the pods could not. It scrolls, and what runs under the
"<" there and on the week is gone before it reaches the circle.
**REPLACES:** the talks listed under their days with the open one among them,
and a press that closed the open talk (2026-12-25, 2026-12-28); someone to
meet before everything (2026-12-25), during a talk only; "내가 저장한 줄" and
"기수에 둔 내 것" as visible labels; "만나고 나서" as a line of its own; "the
pill stays on the centre line because the right circle holds its place
unseen" (2026-12-28), on this page; "이번 주 정리해 보기"; "Also kept by"
(now "Also saved by"). Held by `test/cohort-place.test.tsx`,
`test/week-page.test.tsx`, `test/week-page-calm.test.ts`. Where else to look:
the organizer's talk title is still cut in a one-line field on a phone; "소모임에
넣어 주세요" does not say what a pod is or who is put in one, and was left
because that press is a yes; any page on `.waka-page` with no scroller inside.
Not verified: on a phone, with a real keyboard, or against a live stack.

2026-12-28, the screens looked at again as a first-time person, one Trash.
It was drawn twice: from Settings a page of rows that open in place, from the
saves a thread of dated cards with a ⋯ on each, on its own ground. The saves
open **Settings' own page** now (`SettingsFrame`, `TrashGroups`), over the
list, and its "<" is the list, where it was. And its door had been the list's
last word: at the foot of ten months of saves, and not there at all until the
last page was read, so a person who had just deleted something was told
nothing where they stood. Three were pictured at 390x664: the foot word, a can
beside the search, the word beside the search. The word: a bare can beside a
search glyph says "delete" (Law 1). It stands only while Trash holds something.
**REPLACED:** "Trash is the saves' own rows" (TRASH-01, 2026-12-27) and its
`TrashRow`; the list's last word (DEL-01, 2026-12-27). Held by
`test/deleted-shelf.test.tsx` and `test/saves-rows.test.tsx`.

2026-12-28, the same walk: where a device has no share sheet, a principle's
share page lost its word Share and a save's kept it (it copies the picture).
The two words are on both, always, and do the same. Held by
`test/principle-share.test.tsx`.

2026-12-28, an opened inspiration is drawn (Law 12's section has the ruling): the
drawing is made of forms this product already has, and one lit point is its only
emphasis. Its thing-in-the-night, card, pale line and ruled principle are the
four; a fifth kind of thing needs a ruling, not a new shape.

### A photo is its own card (2026-12-29)

"Aren't we wasting so much space on the right?" (2026-11-30), again: a photo with
no words stood in a card as wide as a sentence's, 88px of picture in 668.
Three were drawn at 1000x800: as it was; the same card drawn close round the photo,
following photos beside it; the photo alone, the same. The last is built, being
the least: a box round a picture is a second box. From 641px up; a phone is as it
was. This narrows "one row, one width" (2026-12-27), which still holds for every
row with words. **Held by** `desk-walk`.

## Law 6 — Nothing moves unless the user moved it, and nothing is measured once

> *"the page just feels unbalanced to my eyes"*
> *"the bottom of the page still has the old floating circles, I can see it float up and down once in a while"*

The sag had one cause: a `ResizeObserver` that didn't watch the async voice
block, so the layout was *measured once*, which is the same as hard-coded.
The circles were motion nobody asked for.

**The test:** every measurement feeding layout is observed, not sampled. Every
animation answers "what did the user just do?"

**Where else to look:** every `offsetHeight` / `getBoundingClientRect` read
that is not inside an observer; every mount-time animation.

2026-12-10, *"alignment of things messed up, super low quality"*: a sixty-word
top of mind printed past the bubble's foot and pushed its acts behind the
creature, because one wrapper inside the capped bubble refused to shrink. A
box with a ceiling must let every child shrink, and content that does not
fit scrolls *inside* it with its foot fading while more is below (observed,
`ReadingBubbleText`). Look for `flex-shrink: 0` inside any capped column.

Same day, *"lol wtf"*: home after the note composer with the creature gone
behind the Save pill and the bubble's tail pointing at it. The clamp meant to
keep the body above the bar was computed from the same `view.h` it was
guarding, so one transiently tall reading during iOS's keyboard dismissal
moved both. **A guard must not share the error it guards against**: the body
is now clamped against the bar's own box, and the world measures again two
frames after the viewport settles.

2026-12-11, *"it scrolls down weirdly when coming to home from chat or from
inspirations"*, then *"just dont make the main screen and principles page
scrollable no matter what"*: Safari's bars expanded on arrival, collapsed a
moment later, and the fixed world re-laid itself, because the DOCUMENT under it
could scroll: `100vh` on iOS is the collapsed-bars height, so the body was
taller than the screen. While the world is mounted the document now cannot
scroll at all (`html.waka-still`, `lib/pin-document.ts`), and any offset that
appears is put back at once. **Look for** any full-screen surface whose ground
is `100vh`, and any document that can scroll under a fixed layer.

Same day, *"still blurry"*, after the device-pixel fix had shipped. The
creature's edges measured device-sharp on the founder's screenshots; what read
as out of focus was the film over the world, 2-CSS-px cells magnified 3x into
a soft mottle on the ground and the creature's nubs, where the principles sky,
called crisp, has pixel-fine film. The film is now baked at device pixels
(`rasterFilm`). **Look for** any texture sized in CSS pixels and laid by the
browser: it is magnified on every retina screen.

Same day, *"its crisp and sharp in principles but why not the main page?"*:
home's whole world was a picture of one sample per CSS pixel magnified 3x
(measured on the screenshot: second-difference energy on one column in three,
edges ramping in straight three-pixel runs), while the sky's creature on the
same phone was exact. iOS browsers are web views, and a web view can report a
`devicePixelRatio` of 1 before it is shown; the world sized itself then and
nothing told it the ratio became 3, because no box resized. **The screen's
ratio is a measurement too**: `onViewportSettle` now settles on it (a
`resolution` query, and again whenever the page is shown), every live canvas
listens through it (world, `Companion`, the sky), and a re-measure at rest
draws a frame rather than leaving the old picture stretched. Look for any
`renderScale` read outside an effect that re-runs on it.

2026-12-14, *"why character in home still blurry when its fine in
principles"*, with that shipped. The web view moved its ratio and fired
neither the query nor the page-shown event, so the ratio is now also read once
a second while the page is shown (`onViewportSettle`, every listener at once).
And the world's re-bake left one thing behind: the film over it was laid once,
at mount, so a home that started at ratio 1 kept 1x film cells magnified 3x
over a creature that had itself become sharp. The film is laid again whenever
the palette it came from is rebuilt. **A re-bake has to reach everything the
bake fed**: look for any value copied out of a palette into the DOM once.

Same day, a screenshot of home with the bubble over an empty field and its
tail on the Save pill: the creature placed at the middle of a screen about
1180px tall on one 673px tall, behind the bar. The same unshown web view, this
time for size. **Anything a web view can report before it is shown is read on
the clock, not only heard**: the settle's poll now compares every reading it
keeps (zoom, visible height, the layout viewport, the ratio).

Then the real cause, same evening, *"the character doesn't show and only this
shows ... it's just stuck here because we made it unscrollable"*: home's
compact mode (creature off screen, bubble stretched to the bar) was chosen
from the `scrollHeight` of a band that had yielded to the bubble, height 0
and unseen, so a long top of mind voted for room on behalf of content nobody
could see. **The room a thing asks for is the room it takes**: look for any
layout decision fed by `scrollHeight` or content size of something hidden.
The size theory above was a wrong guess; its checks stay because they are
cheap and true.

And in the same pair of screenshots, *"principle page's character's bottom
light is cut off"*: `overflow-x: clip` on the row holding the creature, meant
only to stop its light widening the page. WebKit clipped down as well, at a
row edge that sits inside the light. **Clip at the edge of the screen, never
in the middle of the light**: the sideways spill is now hidden by
Principles' scrolling column. Look for any clip on a box smaller than the
light it holds.

Then, 2026-12-14, after the ratio was listened for, polled and still soft on
the founder's phone: *"look at how the character is rendered in the
principles page and do that same exact code ... in the home page as well."*
Principles' creature owns its canvas and sizes it when it draws; home's was
painted into the world's canvas, sized once and re-sized only when an event
said so. Home's body, eyes and glasses now draw on a canvas of their own
(`canvas/creature-layer.ts`) whose scale is asked of the screen every frame,
and the world asks too before each frame. **Ask the screen when you draw,
don't wait to be told it changed**: look for any backing store sized from a
measurement and kept until an event.

2026-12-26, the whole-flow walk, *"Placement should also optimize for
simplicity and beauty and consistent across entire experience"*: on every
arrival the creature stood at 190px on the loading screen and shrank to
home's 120 in the same spot the moment home was ready. Nobody had pressed
anything. The loading screen now draws it at home's size (see Law 7).
Measured at rest on the same walk (two pictures 2.5s apart): saves, settings,
chat and sign-in do not change by one pixel; home changes only in the
creature and the dust around it ("the atmosphere, not decoration", in
`canvas/simulation.ts`). Left as it is, and named here so it is a decision.

2026-12-26, the second whole-flow walk: the pages before home drew the
creature at 112 with its centre 300px down a 760px window; home draws it at
120 with its centre at 380. So the first thing home did on arrival was move
the creature 80px and grow it, and nobody had pressed anything. The
skeleton now stands it where home does (measured: centre 380 on both at
390x760), at home's size. Still apart, on purpose: in a 496x578 window the
door's creature is at 289 and home's at 316, because the door has to fit a
pebble and a quiet line under it; and the sign-up form (`/login?signup=1`)
is the older page, its creature above a headline.

The same walk asked again whether home at rest should move at all (two
pictures 2.5s apart differ only in the creature and the dust). The rulings
stand and were not touched: "AND THE BREATH NEVER STOPS" and "the
atmosphere, not decoration" in `canvas/simulation.ts`, and the entry above.
Reduced motion stills it.

2026-12-26, the third whole-flow walk, *"Placement should also optimize for
simplicity and beauty and consistent across entire experience"*: with
nothing saved, home stood the creature 184px above where every other home
has it (measured at 390x760: centre 196 against 380), glasses on, over an
empty screen. Nobody chose that. The glasses go on to ask for a first save
(2026-12-15) through `think()`, and `think()` also carried the review
sitting's rise ("up out of the save's way while it asks", 2026-11-29), which
exists to clear the save shown beneath the creature. With nothing beneath
it, the rise only moved the creature away from its place. The rise is the
sitting's own call now (`sit`); the glasses move nothing. So the creature
stands at one place on home in every state at rest, the same place the
pages before home hand it over at. Both rulings stand: glasses for the
first ask, the rise for a sitting.

The same walk, the sign-up form: its creature stood above a headline at its
own height. It is on the skeleton, at home's place (centre 380 at 390x760),
and its pebble is where sign-in keeps its own. This closes "the sign-up
form is the older page" in the entry above.

2026-12-26, home at rest, *"the world never moves unless the user moved
it"*: three places where a line was drawn before its words were known, so
the words changed under the person's eyes with no press. **The cause each
time was data arriving after first paint, and the fix each time is to hold
the line until it is known, never to draw a stand-in.**
(1) The creature's second ("activity") line. Its words come from a request;
the press drew the line's resting question ("Want to chat about what's on
your mind?") and the answer replaced it (measured at 390x760 with the answer
60ms away: the question at +639ms, "You saved two thoughts today." at
+706ms). The line is held for that press (`activityHeld`), the request is
made at the press and not after the old line has dissolved, and the line
wells up once in its final words; a request that does not answer is given
the grace it always had (220ms) and the creature then says its own line,
which a late answer never replaces. The bubble stands outside the flow, so
nothing shifts when it arrives. *"sometimes clicking on the character
doesn't do anything for a while. It feels stuck"* stands: a press is always
answered within the grace. **Replaced:** that the resting question is drawn
at once while the answer is out (`test/speech-on-switch.test.tsx`, updated).
(2) The first line, with saves and no top of mind: "Nothing to say yet…"
stood for 76ms and was replaced by the early guess, or by the day one ask
(measured; 430ms with the read 400ms away). It waits for the first read of
the guess, as it already waited for the reading itself, and its dots come
with it; a read that has not answered in 3s gives the line back.
(3) The bar. With nothing saved the pill stood 36px left of centre beside
Chat (66 to 252 of 390), and jumped to the centre (102 to 288) when the
first save brought the Saves circle in. With no round Chat at none (Law 4)
the pill is at 102 to 288 in every state, from first paint, and the first
save moves nothing: the two circles come in around it.
And the press that *"should reveal whole thing"* (2026-12-26) had never
shown anything by touch: the whole was opened at the finger's lift, the
browser then sent the tap's click, it landed on the whole, and "a press
anywhere puts it back" put it back at once. It also drew with no fill (it
stands outside `.jar`, where `--jar-deep` is not named) and ran off both
ends of the screen when long. It opens on the click, has the bubble's fill,
and is never taller than the screen. Held by
`test/activity-line-once.test.tsx` (every text the bubble shows after a
press is recorded, and a second text fails), `test/hunch-bubble.test.tsx`
and `test/reading-bubble-text.test.tsx`. **Where else to look:** any line
whose words come from a request and that has a default to show meanwhile;
"it should return to top of mind after a few sec" (2026-11-09) still takes
a pressed line away after six seconds with no press, a ruling left
standing; the reply to a save (`keptReaction`) arrives after "Saved" by
design.

2026-12-26, the whole journey walked on the API
(`packages/api/src/lib/whole-pipeline.db.test.ts`), *"the world never moves
unless the user moved it"*: the same law, off the screen. The line on the
home screen is the one thing the backend shows a person every day, and it
moved when they had not touched it. A yes or a no to a proposed PRINCIPLE
replaced it, because every verdict asked for a "manual" refresh and a manual
refresh always rewrites, though the reading reads no verdict on a principle
(8 to 9 model calls an answer in the walk, 0 now). And a person who said
"yes, that's me" to the line itself watched the next refresh replace it:
punished for the best answer they can give. **A refresh is "manual" only
when the person's own act was on the reading; everything else joins the
day's refresh, and a line they said yes to stands.** Now: a principle
verdict asks for no reading; a plain yes holds the lead for up to 14 days
from the yes, through every refresh including one they ask for, until a
save it was written from is deleted or left out or they answer it again
(`acceptedLeadHold`; section 6 of the top of mind in `docs/generation.md`).

The law has a second half, and the walk found it broken too: **when they
did move it, it may move, and it should move now.** Dismissing the line
asked for nothing, so home said nothing until the next save or the daily
refresh; leaving out or deleting a save the line was written from waited
for the same refresh while the sentence went on naming it. Both now ask for
the reading at once. Fading never deletes: the dismissed line is kept on
its row and is never said again in other words; when no other line can be
written honestly, home says nothing rather than something weak (asserted,
`packages/api/src/lib/line-holds.db.test.ts`).

The prediction was that other call sites ask for "manual" without the
person having touched the reading. Audited, every one
(`enqueueTopOfMindRefresh(…, 'manual')`; the list is in "The whole journey"
in `docs/generation.md`): one more was found and fixed. The NIGHTLY sweep
(`principle-refresh.ts`, through `requestPrincipleRefresh`) asked for a
manual refresh for every eligible profile whose evidence was waiting on its
review, which skips the day's floor and rewrites the line while the person
sleeps; so did a plain visit to the principles page. Both now join the
day's refresh; only their own "Try again" is manual. Left as they are, on
purpose: "Read it again", a language change, a yes to a hunch (shown only
while no reading stands), and a verdict on a signal. Where else, not
changed: a yes to a SIGNAL still asks for a manual refresh, so it rewrites
the line unless a yes holds it; a save that is edited (not deleted) under
the line still waits for the day's refresh; a lead written before pairs
were stored has no stored saves, so losing one of its saves still waits.

2026-12-27, the same chat: between the press and the question the lights
were drawn in three places and switched off twice (bottom of the page, off,
over the bar, off, over the bar). They are one drawing in one place from
the first frame to the question. The opening is asked for at the press
(`lib/opening-ahead.ts`), not after the page has mounted and read the list
of chats, and the page shows its subject from what home already held
instead of waiting for the server to repeat it. The starters on the new
chat page are read once and do not change while the page is looked at.

2026-12-27, *"why not centered"*. The creature rose to the top third for a
review sitting (2026-11-29, so a tall save had room under it), which is why
the review looked like a different screen from the home it was entered from:
the one thing the person had not moved was the first thing to move. The
sitting is in the bubble now (Law 5), which needs no room under the
creature, so **the creature stands where home stands it for a sitting, at
every size**, and the rise has no caller (`sit` stays in the simulation,
uncalled; `test/walk-three.test.tsx` now holds that nothing calls it).
Replaced: "the creature rises for a review sitting only" (2026-11-29, and
the third walk's reading of it on 2026-12-26). It still steps aside for the
"why not" panel, which is the next thing to bring over.
2026-12-27, the desktop audit, SAV-02, *"A picture save in the list is a
788px card that is 80% empty, and it grows from 226 to 376px when the
picture loads"*: a tall picture was given a taller frame on its `load`, so
every row under it jumped when its bytes landed. The list carries no
dimensions, so every picture stands in one frame from the first paint
(`--frame-w` by `--frame-h`); a tall one is only read from its top in that
frame, which moves nothing (measured at 1440: 234 before the bytes and
after). On a desk a picture's card is as wide as what it holds, up to the
column; a card of words keeps the column. **A box is reserved before what
fills it arrives, or the arrival moves the page.** Replaced: "a tall picture
gets a taller frame once it has loaded" (2026-11-30). Held by
`test/archive-days.test.tsx` and `test/saves-rows.test.tsx`. Where else,
still open: a picture at its own proportion in the list (as the opened save
draws it) needs the list to carry width and height, which is the server's
to add.

---

**2026-12-28, between places ("frictionless and beautiful"):** *the thing pressed
becomes the place it opens.* Filmed at 390x664, every save opened the same way:
the place vanished in one frame, the screen stood black for 100 to 250ms, and
the page cleared in from nothing; back did it again. Now the old place stays
until the page is ready, then the save's own picture or words travel to where
the page keeps them while the two cross; back is the reverse. The saves list
goes back into the button it rose from with home already under it. One way for
every door (the list, under a line, after a save, a principle, a chat, the
week), `lib/carry`, one tempo (320ms) and one easing. Three ways for words that
wrap differently were filmed: stretched, both at once (double text), and the
first gone before the second is in (chosen).
It is bounded: 280ms going in, 90ms coming back, because a list asks for its
pictures again as it returns, and "<" may not wait for them; a picture that has
not come is not carried into an empty frame.
Less motion asked for, or a WebView without it: the change simply happens.
REPLACES: the opened save's page fading in from nothing, and the list's own
420ms shrink over black (kept only where the platform cannot).
Held by `test/carry-to-save.test.ts` and `test/motion-tokens.test.ts`.
**Where it is still broken:** settings still arrives in one frame, and a chat
fades in rather than growing from the line that asked.

### The keyboard's place is kept (2026-12-29)

Closing any page (내 영감, the notepad, a chat, a line's page, Settings) left focus
on nothing: the page gave it back while home could not take it yet. Settings
never took focus at all, and Tab walked on into home's controls behind it. Escape
while changing the name closed the whole of Settings. The creature took focus and
nothing showed it. At sign-in, unfolding the email fields, or a wrong
password, left the caret nowhere.
**The rule:** what opened a page has focus again once it closes; Escape undoes
the innermost thing; at a desk the caret is in the field just asked for, and on a
phone the keyboard is never raised by it.
**Held by** `desk-walk`, `home-navigation`, `settings-panel`, `signup-way-on`,
`onboarding-regressions`. **Look next** at any control turned off while it waits:
that drops its focus too.

### An answer comes in under words that stay still (2026-12-30)

*"이거 이후에 갑자기 답이 갑자기 나타나서 좀 i felt disoriented for a sec"*, *"it should load the
message"*, *"not show the full message from 0 to 1"*. MEASURED at 1728x993: in one
frame a whole answer, what it came from and two questions were there, what they had
just said went up 286px, and WAKA went 620px, because it was two bodies. The page was
held by its END, so whatever grew moved everything above it.
**The rule:** *what arrives takes room that was already made.* Their press makes it
(they move the page); from then on the page is held by their words. A thing that is
said begins where the wait for it stood, comes a few words at a time in lines already
laid out, and is followed only down to its own first line, never under somebody who
scrolled, touched or typed. One WAKA, by its newest words. Help, and an answer to
something hard, is never held back; nor is one opened again.
Filmed and left: by line (blocks), light over dim words (the whole of it is there at
once, which was the complaint), a sentence at a time with WAKA walking down (it walks
while they read); WAKA back at the top, and WAKA gone small.
What to ask next ends the thread now: over the bar it lay across the inspirations.
REPLACES: the thread put at its end whenever it grew.
**Held by** `answer-comes.test.tsx`. **Where else to look:** any list held by its end
(`scrollTop = scrollHeight`), any second body of WAKA shown as the first is hidden, any
`calc` that sets room under `* { transition-duration: 1ms }` and reads it back in the
same frame.

#### And everywhere else WAKA says something by itself (2026-12-30)

Filmed, not read: last night's line, which they press for, came a phrase at a time.
Home's first thought and the one after a save did not; they stood whole. They come as
the chat's words do now (`ComesIn`), once; heard before, painful, or with less motion
asked for, whole. On an opened inspiration with a slow read: the page, then WAKA, its
bubble, its words, the talk under it, each in the place it keeps (`SaveBecame`).
**Five things moved, or went, that no code said would:** beside a picture their words
went up 200px when WAKA came (the column stood at its middle); under one, 190px as the
picture was shown; WAKA itself was gone for most of a second as home came in, and its
thought stood over nobody (`UntilDrawn`); a photo in a chat had no height until it had
loaded, and then pushed the answer down 170px (a width in `%` inside a box as wide as
what is in it); and the answer to something said on their other device put the thread at
its end again, 432px.
**Held by** `memo-comes-in.test.tsx`, `answer-comes.test.tsx`. **Where else to look:**
anything centred in its column that something can still be added to; a `%` or `min(100%, …)`
width inside `fit-content`; the frame between a waiting screen and the canvas it waits for.

*"text size maybe too big...?"*, the same page: 17px is a phone's reading size. On a
laptop a chat (theirs, WAKA's, the field) is 15px. Home's bubble, an opened inspiration
and a principle are a few words alone on a page, and stay 17.
**Held by** `walk-two`.

#### And a save with nothing to say of it (2026-12-30)

Found walking the batch with a real server. A save whose line was refused said "I'll put it in here."
for sixteen seconds; then the sentence about the save BEFORE it came up by itself, named a guess, with
faces to press. It read as the answer to what they had just written. "Saved", that a save waits, and
that what waited is in now have no clock: they stand until a press, and a press goes to what stood
before (`overLine`, `kept-lines` `before`). REPLACES "passes in its own time" (`bubbleStayMs`). Only a
whisper about a press they made (a failed talk, a kept sentence) still goes after four seconds.

**But what is made from the save is the answer to it.** With no clock, a guess that rested on the save
just made waited behind "Saved" for a press nobody was told about, and the first minute with WAKA ended
there. Such a guess comes by itself in place of "Saved", as the save's own line does, once "Saved" could be
read and after the save's own line had its turn. One about earlier saves waits for a press; so does any
once they pressed on or began another note; and none comes over words of pain. Held by `hunch-bubble`.

**And never two sentences in the time it takes to read the first.** A picture said "I'll put the photo in
here." for a tenth of a second, then "Saved. Let me read it first.". A picture, a link or a recording now
says from the start that it is read, and whatever the server is quick with waits until what stands has
been read (`readFor`); where somebody answers never waits. The same was so of a second written save
("in here" for half a second), and of the word for sending, back online. Held by `kept-bubble`, `kept-lines`.

**A short answer in a chat stood whole in one frame**, under the ruling "not show the full message from 0
to 1": two plain sentences were let through as read in a glance. Every answer of more than one phrase
comes a phrase at a time, a short one in about a second. Help, what follows something hard, what was
heard before and what was looked away from still stand whole at once. Held by `answer-comes`.

### And an answer is written, whatever way it comes (2026-12-31, the second time)

*"still doesnt reply with typing and shows everything at once so response feels sudden"*, a day after
*"it should load the message"* and *"not show the full message from 0 to 1"* (2026-12-30). A laptop, a chat
opened on a line of WAKA's, one of its suggestions pressed: the FIRST answer. MEASURED on the page as it was:
80 letters of 80 in one frame, with the inspirations and the next question, four times of four.
**Why the first mending did not hold:** an answer came in only on a page that had been seen to wait for it. The
answer to an offered question is written ahead and comes with the press's own response, and a new chat is drawn
again under its address: the page that had asked was gone. That page also put what they said 213px lower, in one
frame. And where an answer did come in, all of it was there in 1.1 s: phrases over each other read as one fade.
**The rule:** *who asked is kept with the chat, not with the page* (`askedHere`). For somebody who asked here and
is looking, every answer is written: ahead, at the first look, late, asked for again, on a page drawn twice. A
chat opened later stands whole. It is written at the pace of talking, about 70 ms a letter at first, quicker as it
goes on, six seconds at the most, a word at a time with a soft light where it is now.
**Only a press ON the answer asks for the rest**, and the rest comes in one breath. A scroll, a press beside it, a
word chosen in it and the first letter of a reply cut it short before, in one frame. With less motion asked for,
a sentence at a time by light alone, not all of it at once. Help, and an answer to a hard time, stand at once;
but a word in a question WAKA itself offered is not how they are.
Filmed and left: two letters at a time (words come apart, and the light flickers), the phrases of before made
slower (steps with a stop between, no hand to be seen). Home's own lines keep their pace.
REPLACES: "only one that was waited for on this page comes in"; "a press, or a word typed: all of it is there";
"looked away while it was written: whole", for somebody who is back before it comes.
**Held by** `answer-typed.test.tsx`, one test for each way in. **Where else to look:** anything a page remembers in a
`ref` that must outlive a change of `key`; any rule tried only against a slow server.

## Law 7 — A ruling is applied to the class, not the instance it was pointed at

> *"all of it should say 'You're' in front. Make sure that like everything has
> the first character of the word capitalized."* → applied to eight rows; 141
> lowercase strings still rendered.
> *"make it a single paragraph, don't split it into separate sentences."* →
> applied to the switcher; the MCP hover card is still three spans.
> *"All buttons should be a single line. Never make it into a two line thing."*
> → fixed on the control being pointed at; never verified anywhere else.

This is **not** Law 3, and the difference is worth holding. Law 3 is one
*change* that failed to reach other screens. This is a *general rule*, stated
in general words, applied only where the founder's finger happened to be.

The tell is that the founder says "all", "everything", "never" — and the fix
touches the one instance in the screenshot. They then have to restate the same
rule on the next screen, which reads to them like being ignored, because it is.

**The test:** when a ruling is stated as a rule, enumerate everything its own
words cover — every string, every control of that kind — and fix them in that
commit. If the set is large, that is a reason to write a gate, not a reason to
do one.

*2026-12-10, after "lol wtf" (the creature under the dock) and "why stop":*
the sweep of every phone sheet found the same overlap class elsewhere. Back on
the Settings, Connect and How it works sheets sat on a ghost of home's dock
under the scrim, so the dock now hands the bar line to any corner sheet, as it
already did for pages. And Saves and Chat, opened offline, mounted nothing at
all: a page of sky and a lone Back. That page now says it opens once you are
back online.

2026-12-26, the whole-flow walk: "character shouldnt be responsive to
screensize. it should always be consistent size" (2026-08-28) was applied to
home's canvas and nowhere else, so the loading screen kept its own 190. It is
120 now. Still open under the same ruling: 104 on the principles page, 132 on
the week page, 112 on the pages before home, 60 in an empty chat.

2026-12-26, the second whole-flow walk, closing that list. The creature was
drawn at eleven sizes chosen page by page (120, 112, 96 and 140 by window on
sign-in, 104, 96 and 88 on Principles, 132 and 104 on the week page, 100 on
first run, 72 and 60 in a chat, 64 on a sheet). **It has two, and a rule for
which** (`character/sizes.ts`, `--creature-present`, `--creature-mark`):

- **Present, 120**, wherever the page is the creature's and it is the one
  speaking: home, loading, every page before home, Principles, the week
  page, the week's picture.
- **A mark, 60**, wherever it stands at the head of something else: an
  empty chat, an introduction's sheet.

A creature drawn inside a control or as one of a pair is sized by that
control or pair and is not this rule's (the listening button's 40, the two
at 56 on an introduction). `test/creature-sizes.test.ts` fails on any other
number passed as a size.

2026-12-26, the third whole-flow walk, two rulings that had been applied to
the instance. "Can we make the font consistent across all the experience?"
was answered root by root for three passes while `body` itself named
another face; it is answered at `body` now (Law 5). And "it should wear the
glasses" for the first ask (2026-12-15) reused the review's call and took
the review's rise with it (Law 6). **When a fix is applied to each place
that shows the fault, look for the one place that causes it.**

2026-12-26, home at rest. The two-line clamp and the press that shows a save
whole were asked for on the top of mind; an early guess stands the same
saves under its sentence, so it has both (`WholeLine` is one surface for the
two). And "the second line changes its words without a press" was reported
on one line; the first line did the same thing for the same reason, and so
did the bar (Law 6). **A fault reported on one line is looked for on every
line that gets its words the same way.**

2026-12-27, the past chats on a desktop with a mouse, *"삭제 위치도 좀 이상하고"* and *"새 대화도 버튼 좀 쓸데없이 큰 듯"* (and of the app that morning: *"이거 말고도 좀 이상한 디자인 많아ㅠㅠ 제대로 다 audit해서 디자인 이쁘게 좀 고쳐봐"*):
**last night's pass (2026-12-26, "ONE ROW") judged this list only at phone
width, 390, and never with a mouse.** Everything the founder saw the next
morning on a desktop was in the part nobody had looked at: what hover does
to a word laid over a card, what a phone's foot looks like 1440 wide, what
a label reads like when the title above it is the same words. **A surface
is not judged until it has been looked at on a desk with a mouse and the
keyboard, and on a phone with a finger; "measured at 390" is half a
verdict.** This pass was pictured at 1440x900 with a mouse first, then
390x760 and 496x578 with touch, in Korean and English, in every state: no
chats, one, many across months and a year, a long first line, loading, a
list that will not load, a search with and without results, the ⋯ under
the pointer, the menu from the mouse, the keyboard and a held finger, a
delete the server refuses, and the last chat deleted. Where else: every
surface the three walks of 2026-12-26 judged at 390 and 496 only.
2026-12-27, *"아직 연결되지 않은게 있다고 대화 유도해놓고 이따구면 좀"*:
reported on the unconnected-save line; the day's sentence and the
creature's own offer died the same way for the same reason, and status
lines ("저장했어요", a failure) carried the same control. All of them are
decided by one rule now (`lib/chat-offer.ts`), and the test lists every
kind of line home can say rather than the one that was reported.

2026-12-27, the review sitting. The two screenshots showed one card (a
reading) and one list. The sitting has three cards and the list has two
entrances, and "why not centered" was true of all of them for one reason:
they shared the slip. So the slip itself was changed (`ClaimSlip`), not the
reading's use of it, and a pick, an own save, the "asked again" line, the
saving and failed states, and the reader's foot came with it; the working
note was removed from the row that printed it, which also served the
poster's "built from". Each state was then looked at, at 1440 by 900, 390
by 760 and 496 by 578, in both languages. **When the pictured card is one
of a kind of card, change the kind.**

---

2026-12-27, decision 1 (made on the founder's behalf). A desk has two
measures and no third: one column is the bar's 560, more than one is
`--wide`, 1040. The saves list had its own 920 (founder, 2026-11-30) and
1120 past 1600; both are replaced by `--wide`. Trash stays on 560. Held by
`test/wide-measure.test.ts`.

2026-12-27, decision 3 (made on the founder's behalf). The converged save
card (12 by 16, audit SAV-06) reached home's tiles too, where two or three
stand side by side about 100px wide at 390: a title lost 12px of its measure
and clipped. The tile keeps the card's corners and fill and its own tighter
room, 8 by 10 (`--save-tile-pad`). A ruling for the class has to name the
members it does not fit. Held by `test/wide-measure.test.ts`.

## Law 8 — A control's handler must be reachable, and a test must press it

> The one-press return to the top of mind rendered, read "Your top of mind",
> was enabled, and did nothing: it found its destination with
> `items.find(i => i.id.endsWith("top-of-mind"))` and the rows had been
> renamed to `me` / `agent:<id>`. `find` returned `undefined`.

A dead press is worse than a missing control. A missing control reads as a
thing not offered; a dead one reads as the product being broken. And nothing
catches it — it type-checks, it renders, and the suites that covered that bar
asserted the control's *text*, which is true of a dead button.

This shape has now appeared repeatedly here: `pointer-events` inheritance
three times, an interactivity check missing `[role="button"]`, a scrim losing
on source order, and an optional `onOpen?.()` with no default. Every one
rendered perfectly and did nothing.

> *an exit must not be computed from where you are standing, because the state
> it rescues you from is a state you are standing in.*

**The test:** a new control gets a test that **presses it and asserts the
effect** — never that it is on screen. Prefer structure over lookup: a visible
close on an overlay cannot go stale, because there is no destination to
resolve.

2026-12-26, the third whole-flow walk: three scripts in `tools/e2e`
(`journeys.ts`, `when-it-fails.ts`, `source-processing.ts`) pressed classes
no component renders (`#login-tab-signup`, `.waka-home-bar-pull`,
`.waka-stream-door`, `.waka-settings-add`, `.jar-char-face`,
`.waka-reading-open`, `.jar-source-previous`). A script that presses
nothing proves nothing, and two of the three are wired into CI as blocking
gates. Repointed to what renders today, by reading the markup, not by
running them: signing up, counting the archive (by its rows; the sheet
prints no count), sharing a reading. Marked RETIRED, kept and skipped with
the reason printed where the journey itself is gone: making an agent from
the web (`agent-ground`, `make-agent`), the email submit outranking Google
(`doorway`, which the ruling of 2026-12-06 reversed), and
`source-processing` as a whole. **A journey that is gone is said to be
gone, in the run's own output, not left failing or deleted.** Not verified:
that the repointed journeys pass against a live stack.

2026-12-27, audit NOTE-01: on a desk the opened save's "more" menu opened
downward from a bar 38px above the window's foot, so Share was cut in half
and **Delete could not be seen or pressed at 1440x900**. No test pressed it
at a desk's size; the phone's sheet was correct and was the size every
picture was taken at. It opens upward now. Where else, still open: every
menu hung from the bar line should be opened once at 1440x900 in the walk;
the past-chats row's menu shares the class and opens downward from a row,
which is right there, and was not changed.

---

2026-12-28, the founder on a phone, *"Some of these are dead ends, such as
like bring from a different app"*: the row closed Settings and had the
creature ask in its bubble, and the bubble says a reading, a first guess and
a forming pattern before that ask, so for anybody who had one the press did
nothing at all. Bringing in is a page now, finished where it begins:
screenshots, files, or a copied link or words pasted in, then "Saved" and
the way to see it. It promises no connection to another app, and no share
menu on an iPhone, because neither exists. The others found by pressing
every row: my data never said it had arrived; Change password was offered to
accounts with none; the English legal text left for a page with no way back;
How WAKA works had nothing to do on it; Developer offered a phone a step only
a computer can finish; an empty Trash was a press. **A row is finished when
the person is, on the device in their hand.** Replaced: "Settings closes and
the creature asks again" (principles-as-context, Phase 5).

## Law 9 — A feature the founder cannot exercise is not shipped

> Photo moments: `ATTACHMENTS_BUCKET` is unset locally, so uploads 500 on the
> only machine they use. They asked for it and have never seen it work.
> Google sign-in: the redirect URI was never added, so the door does not open.

Local-dev configuration is part of the deliverable. "It works in principle" is
not a state this product recognises anywhere else — it is the same honesty the
empty states are held to.

**The test:** before calling a feature done, exercise it the way the founder
would, on their machine. If that is impossible, say so in the same sentence
that reports it built.

2026-12-27. On 2026-12-26 I replaced a standing ruling ("i want save to open
up a notepad") with typing in home's bar, and built "one box" on top of it,
on my own reading of "simplicity" and a standing permission to replace
rulings. The person who uses it reversed both the next morning, in one
sentence, the first time they pressed it on their own desk: *"이거 커지기
보다 그냥 노트 화면 열던게 나았던거 같음"*. Fewer screens was my measure of
simple; theirs was a bar that stays the size it is and a page to write on.
**A ruling the founder made by using the thing is replaced only by the
founder using the replacement. Until they have, it is a proposal: say so in
the report, name the ruling it sets aside, and keep the way back short.**

---

2026-12-27, decision 8 (made on the founder's behalf): the Terms and the
Privacy Policy in Korean. The translation had been written and bundled, and
shown to nobody until a review, so Settings linked a Korean student to
"이용약관(영문)": a text they agree to and cannot read. It is shown now,
under one line that says what it is ("영문 원문을 한국어로 옮긴 번역본이에요.
내용이 다르면 영문 원문이 우선해요.") with the way to the English, which
stays the text in force (`?text=en`). Replaced: "nobody sees them until
they are reviewed" (goal `the-week-comes-home`, task C). Still pending and
not claimed on the page: a lawyer's review, and the university's word. The
cohort notice, its consent wording and `COHORT_NOTICE_VERSION` are another
text and were not touched. Held by `test/legal-korean.test.tsx`.

## Law 10 — An answer collected is an answer read

An input the product collects and then ignores is worse than one it never
offered: it spends a person's attention and returns nothing, invisibly, so
nobody can tell it is happening.

**This law has no confirmed violation in the product, and the story of its
candidate is the useful part.**

The full-transcript audit reported one: `"partly"`, the middle answer to "is
this true of you?", was said to be written to the database, fenced into
prompts, asserted in six test files — *and read by nothing*, because
`top-of-mind-synthesis` compares `=== "true"`. A third of the answers the
confirmation loop was built around, changing nothing.

That reading was wrong, and checking it is why it is written up here rather
than fixed. `recentFeedback()` passes **every** verdict value, `partly`
included, into the generation payload beside the statement it was given about;
the prompt then says what to do with it — *"A verdict of partly is an
invitation to sharpen, not to repeat."* So it is read, by the only reader that
could act on it. What it does **not** do is move the selection arithmetic, and
that is deliberate, stated in three separate places: *"a `partly` verdict
resolves nothing — it is an invitation to sharpen, not an arbitration."*

Two things worth keeping from the near-miss:

- **"Read" includes "read by the prompt."** An audit that greps for an input
  in scoring and ranking code will call every soft signal dead. The generator
  is a consumer.
- **A documented non-effect is not a bug.** `partly` is designed to refuse to
  arbitrate. The test for this law is "name the code that reads it", and the
  answer may legitimately be "the prompt, which is instructed to sharpen" —
  it may not be silence.

**The test:** for every input the product collects, name the code that reads
it. If there is none, either wire it or stop asking. If there is one and it
deliberately changes no number, say so where someone auditing will look.

2026-12-26, *"right after someone saves is just like not providing immediate
opportunities to follow up on that, find connections with other things that
they saved throughout the week or in the past"*, and *"a well moment feature
from day one"*: the server already knew what a save was close to, had a
question about it, had a first reading to give from the third save, and wrote
a line every evening. The week page said "Saved" and none of it; the evening
line landed with nobody told. What was made for the person has to stand where
they are, when it is made. And ONE of it: the first version stood the line,
two saves, a question and its answers together (*"is this clean and simple and
abstracted design? really?"*), which is Law 4 broken to keep this one. Pick
the one that matters most now; the rest waits. The same day, of the chat and
home on their phone: *"i feel like we're not simplifying and making it the most
frictionless experience possible enough"*, *"chat experience kinda ugly"*,
*"this current top of mind feels so complex and not wow"*. Fixed there: one
plus instead of Photos and a "···"; no minute under every turn; a line opened
in chat is a first turn, not a bubble cut by the top of the screen; the lead
reading is one or two sentences. Where else: anything written by a job, with no
surface that says it came.

2026-12-26, *"chat experience SUCKs right now"* (generic replies): the server
held every save the person had made, and a reply could be written without
touching one. **What was collected must be what answers.** Now a reply is
held to resting on a save whenever code found one close, quotes are checked
against the person's own words, an older save comes back as an echo, the
saves a reply used are returned and shown under it, and a chat opened from a
line begins with one question about the saves under that line. Where else to
look: the reflection question and the week reading, which can still be
written without citing a save.

2026-12-26, the same complaint ruled on (*"the experience project right after
someone saves is just like not providing immediate opportunities to follow up
on that, find connections with other things that they saved throughout the
week or in the past"*): what follows "Saved" is THE EARLIER SAVE ITSELF, drawn
as the saves list draws a save, with one line why when one stands, on home, on
the week page, in Back to you and under an opened save (`LinkedSave`). Whether
there is a link is decided in code (`lib/save-link.ts`); the line must hold a
word of each save and may claim no time or cause. The reaction's free-standing
line and the "Close to" pill with its label are gone (Law 4: the save says
what it is). Of the wait: *"Light while it looks, but also if it found
nothing, make clear what happened. Also the light should make clear what its
trying to do so the user has anticipations. But i dont want to kill those
expectations and anticipation with nothing found every time."* So a cheap
check runs first with no model: nothing near means no lights and one plain
line, "Nothing like this yet. I'll keep it close."; something near means the
lights, with the saves being gone through passing dim under them (motion
explains; reduced motion keeps the lights only), and that looking always ends
in a save, with its line or alone. Contradicted, simplicity winning: the
2026-11-28 ruling that the creature says a reaction line to every save (the
line is still written and stored, and chat still opens on it; it is no longer
said), and on home the question now shows only when there is no earlier save.
Where else: the evening line and the week reading still arrive as words about
saves without showing the saves.

2026-12-26, the promise in that plain line (*"i dont want to kill those
expectations and anticipation with nothing found every time"*; people should
*"want to save all their inspirations in waka and nowhere else"*): "Nothing
like this yet. I'll keep it close." was said and then never read again, since
the outcome of a moment was only counted. It is now kept for the save, in its own row
(`save_moments`, migration 0130, `lib/save-moment.ts`: the outcome, the
earlier save's id, when it was shown and pressed; never words; it does not
need the model's line, so a save whose line failed still made the promise
and can have it kept), and when a later save
links back to a save that was told that, the moment shows THE PROMISE KEPT:
the same earlier-save row, lit, and where "Saved" would have stood alone, one
line in the promise's own words, "The one I kept close." / "가까이 뒀던
거예요." With a line why, the why is the one line and the light says the
rest. Compared in screenshots against light alone: in the bubble, which is
already light, a lit row under "Saved" cannot be told from an ordinary one, so
the line earns its place; it takes the place of "Saved" and adds nothing to
the count of things in the bubble. Once per kept save, and only in the moment
after a save (home, the week page), never as a mark on an opened save. Where
else: a principle or a top of mind line that a person corrected is not yet
shown to have been read when the next one is written.

2026-12-26, *"We did a lot of explorations on creating the top of minds but why are they still not wow-inducing?"*: the audit this law asks for, run on every answer a person can give, found that "read" had been met at its weakest. A "Not quite" with the person's own words did reach the writer, as one unlabelled line among twenty verdicts, and moved nothing else: not which signals were picked, not which two saves the next line was written from, not any gate. A dismissal was read by an exact-wording check and by no writer at all, so the same line could come back in other words. A principle the person refused was shown to the proposer under "Principles the person already holds". And a fresh lead the person had just answered could be held unchanged for a week because no new pair of saves qualified. **Read by one consumer is not read: name every place the answer should change the outcome, and the ones where it deliberately does not.** Now (`packages/api/src/lib/person-answers.ts`, section 6 of the top of mind in `docs/generation.md`): a no to a line lowers, and never removes, the signals and saves under it for 30 days; a line they accepted or corrected protects them; the writer is shown their corrections as before and after and the refused lines as never again; a new line that says a refused one again is refused in code; an answered lead is never held; the principle proposer is shown what they refused as refused and how they rewrote as the register to write in. Only the person's own answers, and no added model call. Not verified against a live model. Where else: "I hadn't seen that" (`feedback.novelty`) is still read by no generation; a declined hunch teaches the next hunch and not the top of mind; a top-of-mind line edited in place keeps no "before", so there is nothing to show the writer; the week reading and the evening line have their own answers, not audited here.

2026-12-26, the whole journey's walk: the one answer the entry above left unread was the best one. "No" and "not quite" each changed what was written next; **"yes" changed nothing the person could see, and the line they had just accepted was replaced at the next refresh like any other.** The three answers now read as one rule: no, the line is rewritten and never said again; corrected, it is rewritten using their words; yes, it holds (`acceptedLeadHold` in `packages/api/src/lib/person-answers.ts`: up to 14 days from the yes, twice the 7 an unanswered lead may be held, ending sooner when a save under it goes or they answer it again). This replaces "an answered lead is never held" above, which is still true of a no and a correction. Also from the walk: a lead already said lately, word for word, was held back by a prompt line alone; code refuses it now (`already_said`), with the one retry. Not verified against a live model. Where else: a yes to a line under the lead, and a yes to a signal, hold nothing.

2026-12-28, found by the audit of a student's first week: **a no was turned into a
principle about them.** They pressed 아니에요 to a pattern, and days later their first
principle was written from that pattern alone. Home's reading had lowered a refused pattern
since 2026-12-26; nothing else that reads patterns looked at the answer. **The class: an
answer read by the surface it was given on, and by none of the others that use the same
sentence.** One predicate now (`signalRefused` in `packages/api/src/lib/signal-refusal.ts`),
used by every path that says something from a pattern: both principle paths, what stands
under a principle, guesses, a save's own page, what other AIs are given, the graph, a shared
principle and introductions. A yes to a guess also used to file a yes on every pattern behind
its saves, a refused one included; it no longer can. What stood on it is not deleted: their
own words stay and are marked, WAKA's sentence leaves view and comes back with a yes. Home's
reading still only lowers it, on purpose. Held by `signal-refusal.db`.

The same no, on home (decided 2026-12-28): the refused pattern could still come back as a
line, because only the prompt said not to. Code refuses it now, and a line already standing
that is that sentence stops being said at the no. The inspirations under it may still say
something else. Held by `person-answers.db` 10 and `hidden-lines.db`.

The same audit: **a correction was never answered.** They typed what was closer, and about
seventeen seconds later the line was about something else; where no new line came, the one
they had just put right was said again after a minute and a half. The writer had read their
words since 2026-12-26, but the pair under the line was "already said", so the subject was
closed at the moment they opened it. **The class: an answer that is read, and changes
something other than what was answered.** The next writing now goes back to the same saves,
once, in the same calls; it may not repeat the line, nor only hand their words back. When
nothing better comes, nothing is said about it: their words stand where the line was, and
the line stays crossed out, on home, on its page, and for an early guess. The public page
and chat stop using the crossed line too. Held by `person-answers.db` and
`reading-not-quite`.

And: **a yes was answered with a survey.** After 맞아요 to a principle the bubble asked
알던 거예요 / 처음 알았어요 and then went away. That question is a measure of ours (goal
`principles-find-people`, phase 3) and stays, but it may not be the last thing. The class:
**a question asked for WAKA's sake, with nothing after it for the person's.** The same
bubble now goes on once: to a day of their own that went another way, in its own words,
where one is known; else to their next question. WAKA does not argue the other side: with
no such day it is quiet about it. Held by `principle-question-home`.

And: **a thought about one inspiration could not be called wrong at all.** 조금 달라요 was
on every line of the reading; what WAKA said on an inspiration's own page, and of two found
together, offered share and delete. The class: **WAKA says it, and there is no way to
answer.** Both have the same act now, on the same path home, with the same field. Nothing
is written again for one inspiration, so it says so by not saying "rethinking": their words
stand where the line was at once. Held by `save-closer.db`, `pair-to-find`,
`became-beside-words` and `save-became`.

---

## Law 11 — Under a statement about the person, the controls answer it; they never administer it

> "Just changing the text and removing duplicate is not enough. Just rethink
> the full interaction here. When the user looks at this top of mind, what
> would they want to do? How would they want to do that interaction? This is
> definitely not the right way." — 2026-10-11

This is the law that none of the ten above catches, which is why it took a
second complaint about the same block to find it. Law 1 asks whether a control
names what it does; all four of these did. Law 4 asks whether it prints
something already known; none of them did. They were each individually
defensible and collectively wrong, because the question was never "is this
verb correct" — it was "is a verb what belongs here at all."

**The test.** When a surface shows a sentence claiming to describe a person,
read the controls under it and ask which side they are on:

  RESPONSE — yes, not quite, not me, that matters more to me, here is what
  is closer. These are the person speaking back about themselves.

  ADMINISTRATION — regenerate, pin, reorder, rename, edit, discard. These are
  the person doing upkeep on an object.

A surface may offer administration. It may never offer ONLY administration,
and administration may never sit in the same row, register and rhythm as the
answers — because then the person has to work out which of five things is the
reply to the question they are already silently asking.

**Why this one is expensive to get wrong.** The reaction to a sentence about
yourself is involuntary and immediate. If there is nowhere to put it in the
second it happens, it is gone, and the product has turned the most alive
moment it will ever get into a filing task. That is also why the answer row
cannot hide behind a gesture nobody has reason to make: the question itself
must be visible at rest, even when the answers are not.

**Where it was broken, and what each one became.**

| surface | had | now |
|---|---|---|
| top of mind (home) | `Write a new one` · `Keep on top` · `Edit wording` · `Not this` — four administrations, no answer | **Edit · Remove · Write a new one** — see the exception below |
| principles | `Move up` / `Move down` — the ranking act, labelled as list mechanics. The i18n keys were `worldMattersMore` / `worldMattersLess`, so the code knew what it meant and the person was told where the row would go | **Matters more to me** / **Matters less to me** — the key's own meaning, said out loud |
| the creature's claim | — | nothing. It was already right, and it is where the answer came from |

**THE ONE EXCEPTION FOUND SO FAR, and it sharpens the law rather than
weakening it.** The top of mind was given `Is this you? / Yes · Not quite ·
Not me` under this law, and the founder's answer was "weird... for now maybe
just let user either edit it or remove it and ask it to reread."

Two reasons, both of which the law should have anticipated:

**A sentence you wrote yourself cannot be answered.** The provenance band
directly above those buttons says WRITTEN BY HAND. Asking the author to
confirm their own words is not a question, it is a tic. The law assumes the
sentence is a CLAIM ABOUT the person made by something else; a top of mind
can be either, and it was wearing one set of verbs for both cases.

**A page gets one ask.** The creature's claim sits four inches below the top
of mind and asks a real question. Answering is the strongest thing a control
can do, which is exactly why two answer rows on one screen is worse than one
answer row and one toolbar — the person cannot tell which question is the one
that matters. Maintenance verbs do not compete with a question.

So the test gains a precondition: **apply it when the sentence was written
about the person by something else, and when the page is not already asking
them something.** The richer version — ask when the reading is WAKA's own,
offer maintenance when it is theirs — is not built; `lead.locked` and the
provenance band already know which it is, so it is available when wanted.

**The model is in the product, not in this document.** `ClaimSlip` is the
register: a question, two peer answers, no primary, and both reachable by a
gesture AND by a named button. Since 2026-10-15 the two answers are
directions — the slip is thrown left for "Not anymore" and right for "Still
true" — and "Chat about it", between them, is a third way out rather than a
third answer: pulling the slip down (or pressing the middle label) opens a
conversation and files nothing. After a no, the receipt offers the same
conversation. Before the slip it was `ClaimCard`, swiped up toward the
creature or down away from it, and before that `jar-char-claim-answers`,
three peer words under the sentence, which is where this law was first
written. Any new surface that shows a person a
sentence about themselves wears it. When the top of mind did not, the home
screen carried two sentences about the same person asking for the same thing
in two different languages — which is Law 5 as well, arriving by a different
road.

2026-12-26, *"This design is also just very very ugly"* (the principle card):
under an open principle stood three grey text links, a fourth ruled off under
them, and a pencil on a line of its own, in a card floating mid-screen. It was
this law broken twice. The sentence was the system's claim about the person
and was shown as settled fact, with the answer ("Not really") one of four
equal links; and the upkeep (the pencil, the rank arrows) had a row to itself.
Fixed there: a principle the system writes now ARRIVES as the question, "Is
this you?", asked by the creature in its bubble on home, one at a time, with
exactly three answers (Yes, Not quite, No) and Yes the one in full light; the
Principles place holds the same question above what is held, and answering in
either place answers both. Until it is answered nothing reads it as a
principle. A held principle's open card is one row: the one thing to do in
words, then the marks at the row's far end, and "Not really" behind the
pencil with the wording. Two of this law's earlier readings moved with it and
are logged, not hidden: the register here has one primary answer where
`ClaimSlip` has two peers, and the marks share the answers' row (in another
register, at its other end) where the law said never the same row. The
founder's rule that day decided both: simple wins. Where else: any sentence
the system writes about a person and shows without asking (the top of mind's
lead, a week's line, an early guess on home).

2026-12-27, *"이것도 진짜 못생김.."* (the first principle): the question
this law's last entry made had three drawings one day later. Home asked it
in the creature's bubble (`PrincipleQuestion`); Principles asked it in a
dark card under a silent creature; and the first principle's own screen
asked it a third way, in large type with its own words for Yes ("That's
me" beside the component's "Yes"), and with only TWO answers when the
sentence had already been taken as held, so "No" was missing from under a
statement about the person. One drawing now: on Principles the creature
asks in its bubble with the same component, so the label, the three
answers, their order and what each does cannot differ (the test compares
the page's markup with the component mounted alone, in both languages). A
sentence already held is not asked about at all: the creature says it is
here, once, and the card opens to the pencil. Under the sentence stand the
saves it rests on, so the person answers with their own words in view.
Where else: home's bubble asks the same question with no saves under it.

2026-12-27, the review sitting (*"why not centered"*, *"i also think this
design can be prettier"*). The entry above logged a split: "Is this you?"
has one primary answer in a bubble, `ClaimSlip` had two peers at a dark
card's edges. Simple won again and the split is closed: a sitting's card is
asked in the bubble, yes first and in full ink, the no a quiet word beside
it, and "Later" the quiet last one (it was a line of its own under the card,
2026-11-29 and 2026-12-06). Korean answers for an own save were shortened to
fit three in the foot ("중요해요", "아니에요"). While an answer is being
saved the foot shows the three lights and no answers. Replaced: two peer
answers with chevrons, no on the left and yes on the right (2026-10-15);
"Later stays under the answers" and "Later is a line of its own". Nothing
here administers: no pencil, no rank, no chat door on a reading. Held by
`test/walk-four.test.tsx` and `test/later-stands-apart.test.ts`.

## Law 12 — WAKA brings the thought; it never hands the person the job of finding one

> "make humans smarter is my ultimate goal of waka" and "make humans have
> bigger ambitions i guess is my goal as well" — 2026-12-28

> "모든 곳에서 사용자에게 떠넘기기보단 사용자가 더 좋은 질문과 생각과 행동 중 뭐
> 하나라도 할 수 있게 계속 도와줘" — 2026-12-28

> "이걸로 대화하기는 너무 내가 추구하는거랑 왜 다른지 너도 알지?~" — 2026-12-28,
> of the bubble after a save that said "저장했어요" and offered only a chat

**The test.** Read every line and act on a surface and ask what the person can
do after it that they could not do before: ask a better question, think a new
thought, or take a next step. One of the three, or the line goes.

- A chat act stands only under a thought WAKA has said, and its words are the
  move that thought opens. A bare "Chat about this" is the job handed back.
- "Why did you save this?" and "What stuck with you?" are the same job in the
  form of a question. WAKA says what it sees first.
- An empty or waiting place offers the one step that fills it.
- With nothing worth saying, WAKA is silent. Filler is not help.

**Bigger ambition, inside the boundary that already stands.** WAKA reveals, it
never prescribes. A larger want is shown only where the person's own saves
already point at it; WAKA never invents one, and never tells them to want it.

**Fixed here first.** Principles, before the first one: with its seats full the
creature said it was still looking and offered "Chat about this"; when no
principle was clear it offered nothing. Both now offer the next save
(replaces "make this also have the chat about it thing", 2026-10-15). Held by
`test/principles-ground.test.tsx`.
**Where else:** the bubble after a save, home's fixed invitations, the lines
about saves that connect to nothing, the question under a new photo, the
arriving share, the review card's reader.

The empty saves list and the empty chats list said only that nothing was
there. Each now has its one step (2026-12-28): save one, start a chat.

2026-12-28, four more lines held to it. After a share landed, WAKA asked why
it stuck; it now says what saving it will do. "Which principles are guiding
you lately?" asked the person to remember their own list; home now says one of
theirs, in its own words, and the question is gone. "No principle is clear yet"
and "Nothing new yet" ended there; each now names the one thing that helps.
Held by `test/claim-correction.test.tsx`, `test/share-lands-in-notepad.test.tsx`
and `test/principle-read.test.tsx`.

2026-12-28, the same day, editing a principle. Two ruled fields made the open
card a form, and "Not really" beside "Cancel" did not say what it would do.
The sentence is now edited in its own type, one hairline sets the second field
apart, and the act says "Not my principle". REPLACES "Not really" there only;
where WAKA asks a question it is still the answer.

2026-12-28, home with little new. "Quiet lately", "It has been quiet",
"Nothing new in a while", "Only a few so far" and "Not enough yet to see a
pattern" were statuses: true, known, and nothing to do with them. Each is a
question now, about nothing WAKA claims to know, with the save under it as the
way to answer. An agent's page, where no one can answer, says nothing.
Held by `test/aura-reach.test.tsx`.
The two for one to three saves had never been shown: the world counted saves
in a field nothing set. It counts the saves now. And the thought WAKA says
after a save brings the person's own next question, written in the same call
(`next`), as its one act; a thought that opens none has no act, and a bare
"Saved" still offers nothing. Held by `test/kept-bubble.test.tsx`.

2026-12-28, when a save fails. The sentence and Try again stood between the
bar's tools and Save, one word wide and eight lines tall on a phone. It takes
the bar's first line now. Held by `test/note-bar-trouble-line.test.ts`.

2026-12-28, a wrong password. Google came back above the fields with a
paragraph under it, and the last line ran off a phone. What was wrong is said
under the fields like every other trouble; then the words that offer Google,
then Google. An empty search was one grey line in the corner; it is said in
the middle, with one step, as the empty lists are. Both held by
`test/page-trouble.test.ts`.

2026-12-28, the chat's loose ends, found by looking. A failed reply opened
with the person's own question below the fold: the browser settled the page
two pixels as the thread grew, and that was taken for someone reading older
words. A few pixels are not a move now. Words were cut in half by the bar; they fade into it. A second save
under a reply was "How …"; it takes its own line. A picture sent alone stood
in paper wider than itself; it wears none. An unsent message said "Your last
change isn't confirmed yet"; it says sending again is safe, which it is (the
server knows the message by its id). Held by `test/conversation-panel.test.tsx`
and `test/page-trouble.test.ts`.

2026-12-28, the last bare "Chat about this" (law 12), on a principle's own
page. The founder: "이걸로 대화하기는 너무 내가 추구하는거랑 왜 다른지 너도 알지?"
It handed the thinking back. The act is now the question that tests the
principle, "When would this be wrong?", and the chat opens with it said, so
WAKA answers from their saves. REPLACES the principle chat that opened on a
question from WAKA. Held by `test/chat-from-line.test.tsx`.

2026-12-28, one save in words (law 2). Beside the person's latest chat message
the save was a floppy disk, a shape most students never used, and it only lit
when pressed. It is the word "Save" and then "Saved", as everywhere else, and a
question WAKA wrote and the person pressed offers no save: it is not their
thought. REPLACES 2026-10-15 "have a save icon" for this one place; every other
save had already become the word. Held by `test/chat-thinking-with-saves.test.tsx`.

2026-12-28, a new chat is never silent while WAKA has a thought (law 12). The
founder: "its not like ur initiating the convo so idk what to do". It opened on
a line only if that line had its next questions and no chat yet, so once every
line had a chat, or before the questions were written, it was a small creature
and an empty field. After those lines come the ones without questions, then
one of the person's own principles, each with "When would this be wrong?" to
press. Until the person speaks, the creature says it in its bubble, as on home
(a line at the top, a question at the foot and an empty page between them
looked filed rather than said); then it takes the top. This replaces
2026-12-26's subject at the top from the start. Home's line has the same act until its own questions are written; a line
that is itself a question has none. Held by `test/chat-from-line.test.tsx` and
`test/conversation-panel.test.tsx`.

2026-12-28, home says a thought once (laws 12 and 5). The founder: "now two
things to read"; "didnt we decide this is too noisy". A week after the
reading moved, home had a second bubble: "이번 주를 한 줄로 적어 봤어요." with
"볼게요". Behind the press was home's own first line again, on a card, because
the week's line was the lead reading by design (2026-11-26). It announced a
thought already read. The bubble, the card, its picture and its route are
gone; the line opened on home still has Share. Replaces "your week, in one
line" (insight goal, phase 5). The principle's bubble ended in "모두 보기", a
place rather than a thought, and the star beside it already goes there: its
act is now "이게 안 맞을 때도 있어요?", which opens a chat on that principle
with the question asked. A re-read that finds nothing new no longer says
"바뀐 게 없어요." but what brings the next one. Held by
`test/home-says-once.test.ts`.

2026-12-28, a line nobody can read once (law 5). The founder, of their own
home's line: "너무 이상한데?" The save was in English, and one English word
stood in the middle of the Korean, in a sentence squeezed until neither of its
ideas was clear. A Korean line with a plain English word left in it (a name or
a quoted word is not one) is refused when written, not shown when it was
stored before, and written again at the next reading. A line the person kept
is theirs and stays. Held by `line-bar.test.ts` and
`top-of-mind-reader.db.test.ts`.

2026-12-28, whose question it is (law 12). The founder, on the presses in a
new chat: "im starting a convo, but then im asking myself a question by
clicking on these options? u get what i mean?" A press is said in the
person's name, so it has to be the person speaking to WAKA. "Why did you save
this?" had gone the day before; what was left ended in "~까요?", which in
Korean is WAKA wondering aloud. The stock one is "이게 안 맞을 때도 있어요?", the
writer is told to end that way, a set ending in "~까요?" is refused, a stored
one is written again, and WAKA answers a question before it asks one. Held by
`chat-opening-gates.test.ts`.

2026-12-28, the field under a photo (law 5). The founder: "make clear 사진에
한마디 is optional". "한마디 덧붙이기 (선택)", and it goes while the photo is
being saved. Held by `test/compose-page.test.tsx`.

2026-12-28, the way back at a desk (laws 3 and 2). The founder: "back button
placement 좀 이상하지 않아? pull down and up sheet이 나은거 같기도.. 잘 모르겠당".
On the wide saves list it stood at the left end of a bar that page does not
have, over the cards. In a window with room it stands at the top, just outside
the column, beside the title, on every page the same; a phone keeps it by the
thumb. The sheet was weighed and not taken: a drag is slower than a press with
a mouse, and a gesture nobody sees is one nobody finds. REPLACES, for a wide
window, "the left end of the bar line" (2026-12-06). Held by
`test/back-at-a-desk.test.ts`.

2026-12-28, found by looking at every screen on a phone with the browser's
bars showing. A chat opened from a line that had just been removed still held
WAKA's question about it, "이게 안 맞을 때도 있어요?", with nothing for "이게" to
mean (law 12); the question goes with its line, and words the person wrote
stay. On a small phone the name's page left its top empty and pushed the way
out under the foot (law 3); the creature rises there. Held by
`test/conversation-opening.test.tsx`.

2026-12-28, found by reading every fixed line in both languages against law 12. Four said the wrong thing. (1) The older save box still asked of a photo "What about it stuck with you?" / "어떤 점이 마음에 남았어요?", which is asking why it was saved; the box is gone, and a word beside a photo stays optional where it is written. (2) After a first of its kind WAKA said "I'll keep it close." / "잘 기억해 둘게요.", which gives nothing to expect; it now says what WAKA will do, "I'll tell you when something connects." / "이어지는 게 생기면 알려 줄게요.", and the line that answers it says that something now does. REPLACED: the two lines of 2026-12-26. (3) "Remember with email" is "Continue with email", as Google's button beside it says and as Korean already did. (4) "your three inspirations" / "메모 세 개" at sign-in named a number that is not always true, and a numeral.

2026-12-28, "keep exploring and iterating to make new 100% or close to it" (law 12, WAKA's written lines). A line gives its reason in the same sentence, three thoughts are written and read back in one call, and only a line read against the bar reaches home. The readings, what was missed, and the rulings replaced are in `docs/goals/lines-worth-reading.md`, "Round two".

2026-12-28, from a line to the save behind it and back (laws 1, 3 and 5). The
founder, screen by screen: "so uglyyyy" (the opened bubble), "im confused" (a
new chat on a phone), "so messy design" (a saved photo at a desk), and of all
of it, "this e2e journey to deep dive into the saved inspiration is so messy
and long". One press opens the save and one press goes back to where it was
pressed; the list is never drawn between. The opened bubble shows each save as
a soft two-line place to press. A photo is as tall as the page lets it be, its
place held at its own shape while it comes, and the words read off it are one
folded row. Save appears with the first change. A chat opens on the line and
its next questions only; a save appears under the reply that uses it. REPLACES:
closing a save always lands on the list; every word of each save between ruled
lines; a picture held to 45% of the window so its words showed, and those words
in quotes; a dim Save on a save opened to read (the empty notepad keeps it);
home's save tiles under a chat's line (2026-12-27). Held by
`test/note-address-history.test.tsx`, `test/note-address.test.tsx`,
`test/image-words-ui.test.tsx`, `test/one-note.test.tsx`,
`test/chat-from-line.test.tsx`.

2026-12-28, what the creature goes between (laws 2 and 12). The founder:
"1번이랑 2번 똑같은데? 심지어 2로 넘어가려다 1로 돌아와". The second dot was the day's
activity; with none it fell back and said the first sentence again. A dot now
stands only for a different thing to say, one thing draws no dots, and a tap
then answers in light. REPLACES the day's activity line, its request, and the
stock questions for a quiet or a young wall. Held by
`test/speech-on-switch.test.tsx` and `test/home-line-alone.test.tsx`.

2026-12-28, one question for every thought (law 12). The founder: "이게 안
맞을때도 있어요? 도 엄청 이상하고, 그 이후 경험도 이상함". A question that can be
asked of any line belongs to none, and the answer to it had nothing to hold.
It is gone from both languages: a line is followed by questions written for it,
or by none. REPLACES the stock test of a principle and of a line without its
own questions (earlier the same day). Held by `test/chat-from-line.test.tsx`
and `test/home-says-once.test.ts`.

2026-12-28, what comes after an answer (law 12). The founder: "그 이후 경험도
이상함"; and earlier, "모든 곳에서 사용자에게 떠넘기기보단 사용자가 더 좋은 질문과
생각과 행동 중 뭐 하나라도 할 수 있게 계속 도와줘". WAKA offered questions before the
first message and none after it: an answer ended in an empty field. Every reply
now leaves one way on: a question to them, or up to two they could ask next,
one deeper and one further, written with the answer in the same call. Never
both. One that breaks a rule is left out in code; they go with the saves they
were written from and with the chat. REPLACES "the presses are for a new chat
only" (2026-12-28, earlier). Held by `chat-opening-gates.test.ts`,
`conversation-thinking-with-saves.db.test.ts` and `test/chat-from-line.test.tsx`.

2026-12-28, a line that points at nothing (law 12). The founder, of their
home's line: "이게 뭔뜻이여ㅋㅋㅋ". Three saves had been pressed into one
sentence about "그 방", a room no save held and the line never named, and the
question under it asked about the same room. A line may only point at what it
has already named (`pointsAtNothing`, line-bar.ts): one that does not is
refused when written and no longer said if it was written before. The writer
may leave a save out rather than join three. REPLACES nothing; it narrows
"SAY IT STRAIGHT".

2026-12-28, an answer that is one, at once (laws 1 and 12). The founder: "답변
속도도 너무너무너무 느리고.."; "대화 수준도 너무 이상해..ㅋㅋ"; "이것들이 inspiration인것도
티가 하나도 안 나고". A pressed question waited on a queue and one or two model
calls, for an answer that said a save described something only WAKA had said,
called it still open, and asked the question back. An offered question now has
its answer written with it; a reply answers first and owns its own words; the
saves under it say whose they are, in home's words. A typed question is
claimed before any other work. Held by
`chat-openings.db.test.ts`, `queue-fairness.db.test.ts`,
`conversation-reply-gates.test.ts` and `test/chat-thinking-with-saves.test.tsx`.

2026-12-28, from a save to the saves around it, walked by pressing on a phone
and a laptop (laws 2, 5 and 12). Each ruling, what it replaces, what holds it:

- *A connection opens and stays open.* Pressing a save under an opened save
  drew it for a moment and fell back to the list: the first save, losing its
  place, asked for its own close while the address still named it. REPLACES
  that close; only a press on "<" closes. One press in, one back to the save it
  was pressed on, one to the list, search and scroll as they were. Held by
  `test/save-became.test.tsx`.
- *One shape for a save under a save.* There were four: WAKA's line larger than
  the person's own words, a card, raw text with a small mark, and WAKA's filed
  readings ("늦게까지 일하는 사람을 믿는다"), which nobody could press. Each is the one
  save card; an earlier save with nothing said about it stands under "비슷한 메모"
  ("Similar", which was "Close to"). REPLACES the raw list and the readings
  under an opened save (journeys audit, item 7). Held by
  `test/save-became.test.tsx`.
- *"Saved" never stands over another save.* It read as if the old one had just
  been saved. An earlier save with no reason to give says "저장한 것 중에 이게
  떠올랐어요." / "This one came to mind." REPLACES "an earlier save alone leaves
  Saved" (2026-12-26). Held by `test/kept-bubble.test.tsx`.
- *A link is said by its title, everywhere.* A pasted address is stored as the
  save's words, so the list read the whole address over three lines; a link
  saved with a word ("나중에 다시 읽기") showed the word and never the link. The row
  is the link, under the word when there is one. Opened, the address steps back
  and the title may take two lines: it was cut mid-word with no mark. REPLACES
  "one line each" for the title (NOTE-06). Held by `test/saves-rows.test.tsx`.
- *A delete is in Trash when it leaves the list.* Undo went on 2026-11-26 and
  its six second wait stayed, in which the save was nowhere. REPLACES the wait.
  Held by `test/home-navigation.test.tsx` and `test/saves-rows.test.tsx`.
- *Nothing is said about nothing.* An empty list had a month and a search; the
  Trash whose last save was just restored still said when things are erased.
  Held by `test/saves-rows.test.tsx`.
- *An open microphone is lit.* On the save page it was a black screen and one
  small grey word. The breathing light stands beside the word; the creature
  still does not listen there (2026-11-30 stands). Held by
  `test/inspiration-composer.test.tsx`.

Where else: with a long archive, the word Trash is at the end of all of it.

The same day, two small ones: "그 메모는 이제 없어요." has its own space above the
first row, and a microphone nobody has spoken into shows its light in the middle
of the page instead of at its top edge (law 5).

2026-12-28, a principle opens where it stands (laws 1, 3 and 8). The founder,
of a journey like this one: "so messy and long", and of two things alike,
"1번이랑 2번 똑같은데?". A press on a principle left its page for a second list of
the same sentences on another ground, with no creature and more of them than
the page had shown, and the way home went back through the first. A card now
opens in place: its saves, chat, pencil and only the arrows that go somewhere;
pressed again it closes. From home, three presses in to a save and two back.
The old sky address goes to this page. REPLACES the opened principle as a
second list in the sky (2026-09-01, 2026-12-26), "`/?view=sky` is left alone"
(ADDR-02), and the greyed arrow at each end of the list. Held by
`test/home-navigation.test.tsx`, `test/principles-desktop.test.tsx`,
`test/view-location.test.ts` and `test/old-addresses.test.ts`.

2026-12-28, one press back to where it was pressed, everywhere a save opens
(laws 3 and 8). A save opened from the question on Principles closed onto the
saves list; one opened from home's second or third line came back to the
first; and in the week, the same card that opens everywhere else did nothing.
All of them open, and each closes to its own line. A line a person has opened
is not taken away while they read it (a finger neither points nor focuses, so
on a phone it was, after six seconds). REPLACES "the saves a line rests on are
read, not pressed" in the week, and a note's return being kept only from home.
Held by `test/note-address-history.test.tsx`, `test/week-page.test.tsx` and
`test/speech-on-switch.test.tsx`.

2026-12-28, the principle home says shows that it opens (laws 2 and 8). It
stood as a sentence with nothing to press; the only way on was a star across
the screen that nothing tied to it. It has the ⋯ every line has, and
opens on the saves it rests on; the star is still where the rest are. A
bubble holding one short press, or two short halves of a sentence, is as wide
as its words. REPLACES the star as that line's only way in (earlier the same
day). Held by `test/speech-on-switch.test.tsx`, `test/home-line-alone.test.tsx`
and `test/first-run.test.tsx`.

2026-12-28, the bubble keeps its shape (laws 5, 4 and 2). The founder, of the
opened bubble, "so uglyyyy", and after its first redrawing, "여전히 못생겼다고
생각합니다만"; and of the saves under a line, "이것들이 inspiration인것도 티가
하나도 안 나고". Both drawings opened the bubble on itself: six layers in one box,
with three grey words that did not look pressable. Nine directions were drawn in
the running app, open and shut, and looked at side by side. The bubble is one
line and one question now, open or shut, with the product's own ⋯ at its foot:
what the line came from, Not quite, Edit, Share. What it came from stands under
the bubble as the person's own saves, up to three cards of one height, with one
caption and the mark the bar opens the saves with: "내가 저장한 것" / "What you
saved". The creature steps down to make room; the words being read stay where
they are when there is room, and rise only as far as they must. The drop under
the bubble no longer lies on its edge. REPLACES: the chevron under the words,
the soft tiles inside the bubble and the row of words under them (all
2026-12-28, "from a line to the save behind it and back"), and an early guess's
saves opened inside its bubble (2026-12-27). Held by
`test/reading-bubble-text.test.tsx`, `test/home-line-alone.test.tsx` and
`test/hunch-bubble.test.tsx`. **Where else to look:** any box that grows a
second box inside itself to answer a press.

2026-12-28, two dots, one sentence (laws 2 and 12). The founder: "아직도 밑에 ..
두개임 두번째로 가다가 1번으로 돌아가 둘이 같은거라서". A dot was drawn for every
kind of line, and a principle can be the very sentence the reading says. A
principle whose words already stand (whatever their case, spacing or last stop)
is passed over for another they hold; with none, there is one line and no dot.
Adds to "what the creature goes between" (2026-12-28). Held by
`test/speech-on-switch.test.tsx`.

2026-12-28, a question WAKA offers never makes them wait (law 8). The founder:
"답변 속도도 너무너무너무 느리고". The questions under a line had their answers
ready and the ones under a new save did not, so the first chat most people
have was the slow one. They are answered while the reaction is being read.
Adds to "answered the moment it is pressed" (the same day). Held by
`chat-openings.db.test.ts`.

2026-12-28, the first thing WAKA says to someone new (law 12). The founder:
"모든 곳에서 사용자에게 떠넘기기보단 사용자가 더 좋은 질문과 생각과 행동 중 뭐 하나라도 할 수
있게 계속 도와줘". Before there is a top of mind home says one early guess, and
it asked only to be marked: "Yes" or "Not quite". It now has the shape of every
other line: the sentence, the person's next question with its answer ready, and
⋯ for what it came from and "Not quite". A new chat opens on it too.
REPLACED: Yes and Not quite at the foot of a guess (2026-11-26), and the thanks
a Yes was answered with. Held by `hunch-bubble.test.tsx`,
`home-line-alone.test.tsx` and `chat-openings.db.test.ts`.

**2026-12-28, a founder meeting, of the moment after a save:** "저장하자마자
갑자기 막 애니메이션 나오면서 이거랑 이거랑 이런 이런 연결점이 있어요." *Law 12 (and
Law 5: one material).* The bubble said why two saves connect while one of the
two had just left the screen. Now both stand under the sentence as the cards
every line's saves are (`SavesMeet`): the shared words light in the new one, a
light crosses to the earlier one and its words light where it lands. Once,
because the person saved something. The server had been sending which words
since 2026-12-27; nothing drew them. The same words are lit on an opened
save's earlier one.
REPLACES 2026-12-14 ("instead of rereading what I say…": the new save's words
are never shown back) for the pair only: alone they were an echo, beside the
save they meet they are half of what is said. Still never in the sentence, and
never when nothing was found. Not chosen, drawn first: both saves inside the
bubble (three texts in one box), and the two adrift in the night over the
sentence (a layout nothing else here has).
**Left different on purpose:** the week page after a talk, where the new save's
words are not on the page yet; it lights the earlier one's words only.

**2026-12-28, a pair to find (law 12).** The founder: "make humans smarter is
my ultimate goal", and "design the most frictionless and beautiful and existing
and gamified experience possible". WAKA always said which earlier inspiration a
new one belongs with. Once a day, as the last dot at home, it asks first: one
of theirs across the top, two earlier ones under it, one of them joined to it.
They remember their own things and see the link a beat before it is said. The
other one goes, the two that belong come together into the pair a save makes
(`SavesMeet`), and WAKA says its stored sentence and their next question.
Nothing is scored: either press gets the same light and the same ending, and
WAKA only says which one it had. What was picked stays on the device. Leaving
it alone is never remarked on, and there is no second one that day.
NOT BUILT, the same game drawn in the sky, each inspiration a star and the pair
a line between two of them. The founder had ruled on both: "these balls for
inspirations being saved should FULLY BE DELETED" and "I don't want the
connections with the other balls to appear. It's confusing". A star also shows
nothing to choose by; a card shows their own words.
Drawn and not chosen, for the picking: all three on one ground (nothing said
which one was being asked about), and the one asked about centred over the two
(pretty, and it pushed WAKA and its dots off a 390x664 phone). For the
crossing: the three fading into the pair (the same two texts in new places,
with nothing saying they are the same ones).
Held by `pair-to-find.test.tsx` and `inspirations-pair.db.test.ts`.

2026-12-28, WAKA leads through a whole talk (law 12). The founder: "정말
적극적으로 다가와야 돼. 좋은 생각을 할 수 있고 좋은 질문을 할 수 있도록"; "대화 수준도 너무
이상해..ㅋㅋ". The first line was good and by the third turn WAKA was asking
question after question. A short "응" found none of their saves, so it had
nothing to bring. Now a nod gets the next thought, from a save the chat has not
used; a no changes the direction; there are never two questions in a row unless
they asked; a change of subject is followed; and a goodbye is let go with one
warm line. REPLACES asking a neutral question of anyone weighing a change
before saying anything: what their saves put on each side comes first. Held by
`conversation-five-turn-talks.test.ts` and
`conversation-thinking-with-saves.db.test.ts`.
**Where else:** the questions answered ahead under a line may no longer say the
line, or each other, again. The one opening question is unchanged.

*(Removed 2026-12-29: "nothing is drawn", below.)* **2026-12-28, of what WAKA does with a saved inspiration:** "Claude does a
really good job of like using visuals to really like help me think better ...
visualize that inspiration in a way I can like understand it further." And:
"that same visual should also like bring in things they saved before, their
current top of mind principle, etc." *Law 12 (and Law 5: one material).* The
first time an inspiration is opened WAKA draws it: a few of its own words, how
they stand to each other, one of them lit, with an earlier inspiration, a line
home says or a principle they said yes to woven in only when its words bear on
it. Under it one sentence and one question that opens a chat. The model says
what the things are and how they relate; the app decides every place, so no
word ever meets a line (`drawing-layout.ts`). It draws itself once, in the order it
is thought, then stands. "None" is a common and proper answer.
REPLACES the written thought (or the line why and its card) on the opened
inspiration, when there is a drawing: never both.
**Not the connection lines and previews removed before because "It's
confusing" and "too noisy"** (Law 4, 2026-12-27; that ruling on home stands):
those showed THAT two things connect, across a night full of them, with no
words. This says HOW, in words, about the one thing they opened.
Where a thing comes from is its form, with no legend: an inspiration is the
card it is everywhere, WAKA's line is the pale light WAKA speaks in, a
principle stands between two rules. Compared: three treatments of line and
type; and at 390x664 three ways to have it in the moment after a save. In
place of the two cards it is taller than the night over WAKA and covers its
face; on a press of the pair it is a second layer over home; so home keeps the
pair, and pressing the new one opens the page where it is drawn.
Also found: under anything taller than the screen the opened inspiration's own
words were squeezed to half a line. They no longer give way.
**Left different on purpose:** Back to you and the talk's page keep the written
thought; they are one line in passing, not a page to think on. Not verified
against a live model. Held by `drawing-layout.test.ts`,
`save-drawing.test.tsx`, `save-drawing-gates.test.ts` and
`save-drawings.db.test.ts`.

*(Removed 2026-12-29, the same.)* **2026-12-28, the same, of what WAKA says in a chat:** "help me visualize my
thoughts, ask the next questions better", "generated upon demand". *Law 12 (and
Law 5: the opened inspiration's drawing, not a second kind).* When a reply is
about how things stand to each other, one act stands under it, "See it as a
picture". Pressed, or typed for, the picture stands in the act's place, from what
they said and the inspirations the reply stood on, and its one question takes the
place of the next questions, where every next question is.
Compared at 390x664: WAKA adding it by itself (lands under someone already
reading or typing: Law 6), only on typing "그려 줘" ("no user would know"), and
this. The act in bare words read as a caption; in the filled shape it read as one
more saved card; in an outline it is plainly pressed, and it stands on WAKA's side
with its mark, where the questions stand on theirs.
Nothing moves for it: the wait has the act's own height, and the talk goes up only
to bring in the picture they just asked for, not if they went elsewhere. One that
lands after they have gone on is there the next time.
**Left without it on purpose:** a goodbye, a nod, a no, a heavy day; older
replies (the act is under the newest only). Not verified against a live model. Held by `talk-drawing.test.ts`,
`conversation-drawings.db.test.ts` and `reply-picture.test.tsx`.

**2026-12-28, a first day walked as a new person (no founder words; found by
walking).** *Law 12 (WAKA brings the thought), and Law 4 (one state, said once).* A bubble said "nothing like this yet" while the thought about that
very save was still being written, and a guess twenty seconds later said a
second thing about the same words. The class: **a screen that takes one check's
"nothing" for the whole answer while another is still running.** Fixed for every
save, not only the first, in `savedMoment`, which home, the week page and an
opened save all read.
REPLACED: "nothing found is said at once, with no lights" (2026-12-26): it is
said once nothing is still being written. "No acts in the empty home's bubble"
(2026-12-27): one act, the answer to its one sentence. "One sitting is never
linked" (2026-12-26), for a person's first three only. "The queue's place for a
new account ends with onboarding" (2026-12-06). Held by `kept-bubble.test.tsx`,
`empty-home-asks.test.tsx`, `first-day.db.test.ts` and `queue-fairness.db.test.ts`.

**2026-12-28, of the wait for a reply:** "답변 속도도 너무너무너무 느리고..",
"체팅 경험 너무 느리고". *Law 12 (WAKA brings the thought), and Law 7 (the class,
not the instance).* The offered questions were answered at once that morning; a
message someone typed still took most of its time in travel. The database is far
from the server, and a reply asked it a hundred things one at a time, several of
them twice. The class: **a person waiting while a server asks one question after
another that did not need each other's answers.** Questions that do not need each
other now go together (`lib/together.ts`, in the order written, so locks are
still held first); the writer is woken before the send's own response is read;
what was read for "has anything changed" is not read again in the same breath;
and the reply arrives with the news of it. Every check a reply passes is where
it was, and no word is shown before all of them. REPLACED: "a check cut off at
the next one's slot is thrown away" (2026-12-28, earlier): once it has found the
reply it is kept, and whichever brings it first is shown. Where to look next:
the reading page and a save's own page, which still ask in single file. Held by
`conversation-sooner.db.test.ts`, `use-conversation-reply.test.tsx` and
`conversation-window-api.test.ts`.

**2026-12-28, every screen looked at as a stranger (found by looking).** *Law 5
(one material), of what can be pressed.* The founder: "simple design is best",
"every text and component must earn its place, consistent across the entire
experience", and of hidden gestures, "no user would know". On the dark ground a
drawing's question and an empty page's one step were words alone, and read as
another sentence; a chat's next questions already stood in an outline. The
class: **words that can be pressed and words that can only be read look the
same.** The rule: **the ground says which.** In WAKA's pale bubble an act is the
row under the hairline (the founder, 2026-10-15, "i like this the most"; and
"rather than put it in a button", 2026-10-12), wherever a pale bubble stands. On
the dark ground, where there is no bubble to be the foot of, it is one outline,
`--ask-ring`: a drawing's question, a new chat's and a reply's, an open
principle's first word, an empty page's one step. A filled card is only ever
something the person saved. The outline was tried inside the bubble too: a box
in a box, and it cost a line of WAKA's sentence. Held by `bubble-spec.test.ts`.
(The row went on 2026-12-30: nothing that is pressed is in the bubble. See "the
bubble is only what is said", below.)
Also the same walk. In the moment after a save the question stood for half a
second under an empty bubble; it comes with the thought. WAKA's line on an
opened inspiration stood at the edge in the size of their own words, as their
next paragraph; it is centred, as the drawing's sentence is. On a phone on its
side: the words written and the words opened keep the bar's column, a new
chat's questions stand side by side clear of WAKA, a page shared in is named
once, so its first words are on the screen, and the saves list's way back
stands under the days, not over a card. On a desk a new chat's bubble no longer
touches WAKA's head.
**Left on purpose:** a wrong turn's "Try again", a sheet's Save, and settings'
rows keep their own looks: they are controls, not something WAKA said.

**2026-12-28, what WAKA made of an inspiration waited its turn (law 6,
nothing moves under the reader).** Its thought, its drawing and what it connects to were asked
for only after the full words had come back. They are asked for with the press,
in parallel, and shown only once the words stand, so nothing moves under the
reader. Held by `became-beside-words.test.tsx`.

**2026-12-28, five made-up people walked January 10 (law 1, a control that cannot do
what it names is not offered, or says why).** Three screens broke it.
Ten screenshots opened a note whose Save was dead, with the reason only in a
`title` a phone never shows; the week page's first words to someone who had
saved nothing were an offer to read their week, which the press refused; the
invitation said "with email" over a page that leads with Google. Ten now come in
as ten, a note too full says so in the bar, the offer waits until there is a
week to read, and the invitation says what the next page does. The other reasons
a Save can be off already stand where they are (a marked file, a running
recording). Held by `day-one-import`, `week-said` and `join-cohort`.

**2026-12-28, a game that ended with the person alone (law 12, a moment leaves
them with somewhere to go).** Founder: "The fun is people and the creature;
never points, counts or streaks." Found by playing the pair through: once it was
found there was a question for WAKA and nothing for anyone else. Under it now
stands "Ask a friend": the two as a picture, WAKA asking what they share, the
answer left off. **The class: a share says what was concluded; this one asks.**
A machine's description of a photo is never said as their words, on the picture
or to a screen reader. Held by `pair-share` and
`pair-to-find`.

**2026-12-28, a fresh look as a stranger and as someone with a year in it.**
Found by walking every screen in both languages, upright and on its side.
**Law 1, a control says what it will do:** "Delete for good?" stood where the
words it would delete had been; it is asked under them now. **Law 4, once is enough:**
the same thing written twice was two identical cards wherever WAKA showed what
a line rests on; it is one card (`eachOnce`). Right after a save, when WAKA has
no thought of its own, it says the day: "You wrote this on Oct 14, too." A picture's file
name ("shot9.png") stood in the size of the person's words; it is gone, even a
tidy one (REPLACES 2026-12-27, "the name the person gave the file"). **Law 12,
do the work:** a search that found nothing opened an empty page; the words come
along. "ㅋㅋ" was told that nothing like it was here yet and that WAKA would say
when something connects; it is only saved. **Law 6, measured in one window only:** on a
phone on its side WAKA stood over what it says and pushed it off the screen;
wherever a page stands on that skeleton (Principles, its waiting, the week) it stands
beside. A chat's picture lost its lit word under the question, a share sheet's
words broke letter by letter, and sign-in's second line was cut. Upright and short, the week
page's field to write in is on its first screen. Held by `same-words`,
`saves-rows`, `settings-one-frame` and `save-close.db`.

*(Removed 2026-12-29, the same.)* **2026-12-28, one figure, one light, three words (law 4, everything earns its
place).** Founder, of the drawings in an opened inspiration and in a chat: "I
feel like Waka's drawing can be even more simplified and simple beautiful." It
drew all that was named: up to seven things in three kinds of box, trays and
arrowheads, a diagram to read. It is one line or one circle now, the light
where the point is, and at most two other things truly linked to it (three,
only where they go round); what is theirs is chosen first, and opens by a fine
line under its words. What the figure leaves out is not read aloud either, and
an inspiration left out is still listed under it. Held by `drawing-layout`
over 4,000 specs.

**2026-12-28, WAKA texts first (law 1, a thing looks like what it is).** Founder,
of the bubble over a small creature in a new chat: "이것보단 그냥 유저 또는
상대방한테 온 텍스트로 보여주는게 나은 듯". It comes from WAKA's side: WAKA is who
thought it, and what the person might say back already stands on theirs. It is
a turn like any other, over the bar, with WAKA small beside it, and it stays
when they answer. REPLACES the bubble before the first word and the title over
the talk after it. **The class: in a chat everything said is a message.** Held
by `chat-from-line`.

**2026-12-28, all of them together are "내 영감" (law 4, one word for one
thing).** Founder, of the label over what a line came from: "내가 저장한 건 말고
그냥 내 영감 이렇게 하는 게 나을 것 같아." The same things were "내가 저장한 것"
there and "저장한 메모" on the bar and over the list. One name now, everywhere it
stands as a name; inside a sentence one of them is still 메모. REPLACES the ban
on 영감 for this one name. Held by `i18n`. The gap at the left of the message
field, reported again the same day ("too much space on the left that is being
unused"), measured at six sizes: 16 from 900 wide, where the "<" stands outside
it; under that the "<" is what stands there.

**2026-12-28, the small faults the January 10 rehearsal left (no founder words;
found by walking the day as five made-up people).** **Law 4, once is enough, on the
server too:** the same words written twice took two of the places a week's
reading, an evening's line and the close list have, and a line could rest on one
thought as if it were two. They take one. **Law 12, do the work or say
less:** one bare word was still told that nothing like it was here yet, which
fits any word (REPLACES "one word is enough", earlier today); an emoji, a letter
or a picture nothing was read from stood over an earlier inspiration that "came
to mind" by chance, and was sent to the writer. They are only saved. **Law 1, a
control that is somewhere is where the thing is:** "In the cohort" stood only
where a save is made, so one saved without it could never go there; it stands at
the same end of the day's line on the opened inspiration. Once in, it is lit and
reads "Take out of the cohort": a lit and an unlit "In the cohort" on something
saved days ago looked alike. **Law 1, a zero is not an answer:** the console's row of
zeros read as "nobody answered" when nobody could be counted yet; it says so. Held by
`week-reading.db`, `save-close.db`, `january-five.db`, `cohorts.db`,
`save-in-cohort` and `cohort-console`.

**2026-12-28, the founder's notes on the audit page: public or private, one that
did not save, "nothing to say yet", the week.**
*"기수라는 단어가 이상해. public vs private으로 가자"* (**Law 1:** a control says
what is so.) One control wherever someone decides who sees something of theirs:
비공개 / 공개, the word with its own mark, so it is never told by brightness
alone. The first press says who public is and asks; it starts private every time.
기수 is gone from what a student reads except the sentence they consent to when
they share a principle, which is a stored yes. REPLACES "In the cohort" and "Take
out of the cohort" (earlier today). Looked at and not taken: both words side by
side (only brightness told which), and an outlined pill (louder than the words).
*"저장하지 못한 게 있다는 문구랑 열기 버튼의 위치가 별로야"* (**one thing is
said, by WAKA.**) It is WAKA's line, with one row that opens it, and stands alone
until opened. *"아직은 할 많이 없다는게 좀 이상해"* (**Law 12.**) When what waited
arrives WAKA says that; a home with no reading yet says what WAKA is doing and
when it will speak. Not taken: "하나만 더 들려줄래요?" (asks for more right after
a save, ruled out 2026-12-06), "오늘 눈에 들어온 거 있어요?" (fits anyone, any
day), "천천히 읽고 있어요" (a wait with nothing after it), a line from an old
inspiration (a second thing to read). *"뭔지 모르겠는데 좀 이상함"* of the week:
WAKA, a label, a sentence and two cards stood over the talk they had come for.
During a talk its time, title and field are first, then WAKA with the sentence
and its answers; what it came from is behind the ⋯. With no talk on, WAKA is
first. Three were pictured: where it came from as the one row (it put January's
three answers a press further away), both rows (a stack), and this. Held by
`public-save`, `cohort-place`, `week-page`, `week-said`, `home-capture-recovery`
and `home-reading-state`.

**2026-12-28, the desktop at 1000 and 1440 wide, and a phone on its side.**
Found by walking every screen; the founder's words: "back button placement 좀
이상하지 않아?", "this e2e journey to deep dive into the saved inspiration is
so messy and long". **Law 6, measured in one window only:** Back stood at the
top beside the title from 1200 wide, so at about 1000, where the founder looks, it was
still at the foot in three places; it is at the top from 900 (REPLACES the 1200 of
the same day), and the list gives up the room for it. On its side, home drew WAKA under what
it says and pushed the words off the top; it stands beside them now, as on Principles, and so does
sign-in while there is something to type. A share card left its last choice in the
fade; the card gives way. **Law 12, do the work:** an opened inspiration asked what comes
next only when it had a drawing; a written thought asks too, in the words home uses.
**Law 2:** Escape in a search left the whole list; it leaves the search. Waiting for
Principles is the three lights in the middle, not a word under the "<". Held by
`back-at-a-desk`, `waka-beside-what-it-says`, `became-beside-words` and `leaving-a-search`.

**2026-12-28, the top of mind states, then asks and claims.** The founder: "top of mind는
확실히 질문이 아닌 top of mind가 있어야하고, 그 뒤에는 이런저런 thought provoking questions and
claims 있으면 좋을 듯". **Law 10, written and never read:** the writer was told to put a
claim second and a question third, and only the second is scored, so no question could reach
home. One draft now puts its question second, the other its claim. The examples taught one
sentence ("not this, it turns on that"), and five leads in six copied it; they no longer do.
Numbers, all from stand-ins: `docs/goals/lines-worth-reading.md`. Held by
`personal-synthesis-policy`.

**2026-12-28, every page waited for one answer before asking the next question
(the same complaint as the slow chat; found by counting trips on a slow
wire).** The server and its database are far apart, and home, the list, one
inspiration, its thought, Principles and a save each paid that distance once
per question. Questions that do not need each other go together now; every lock
is still held before what it guards is read. A save's words leave at the press,
because what had to be asked first is asked while they are being written. Home
and the week load while the session is being checked, and show nothing before
it is. And a thought already written no longer waits fifteen seconds because
the save's own other work held the memory for a moment: the write tries again.
Held by `pages-sooner.db.test.ts`, which counts the trips, `home-ahead.test.ts`,
`authored-save.test.tsx`, `cohort-place.test.tsx` and `save-reactions.db.test.ts`.

**2026-12-28, home says one thing; where it came from is a page.** The founder, of the
bubble with its saves, its question and its acts in and under it: "I think where the
thoughts came from and these specific inspiration save should never be shown here like
this but it should open up a page just to show it ... I feel like it's too much going on";
of the pair and of the friend's card: "디자인이 이상해"; of the moment after a save: "this
design is a little ugly and weird"; of an opened principle: "this is also too ugly".
**The class: a surface that opens inside itself (Law 5, and Law 4).** The sentence, its
evidence, the next question and every answer to it were each given room where one
sentence stands, so each screen was redrawn alone, several times in one day, and came back.
One page now (`LinePage`), an address of its own, for the top of mind, an early guess, a
pair, the moment after a save, a principle and the week's line; the bubble has the line
and one row. REPLACES `LineSaves`, `SavesMeet`, `BubbleMore`, `useClearBelow`. The first
bubble is labelled Top of Mind when it states one ("first speech bubble should be labeled
in smaller text as Top of Mind"), and never when it asks. Held by `line-page` and
`home-line-alone`.

**2026-12-28, a wait that did not say what for (note 26 again).** "이거 좋긴 한데 이거랑 비슷한
영감을 찾고 있다든지 뭐 지금 보이는 이 과정이 대체 뭘 위한 과정인지가 너무 뭐가 없어서 좀 별로인
것 같아. 그리고 솔직히 이 디자인도 좀 조잡한 것 같고." **Law 4, cut too far:** the reason had been
taken off the screen because a second, greyer line was "so ugly" (2026-12-22), and was left
for a screen reader only. What was wrong was the second voice, not the words. It is one
sentence in one ink now: saved, and what it is doing. It says it is comparing only while
there is something to compare, that it is reading only while it reads, and otherwise only
"Saved", with no lights. The answer comes up in the same bubble, at the same width, on the
same line. The same silent lights stood on an opened inspiration; the same words are
there. `SavedMoment`, which no page drew any more, went. Held by `kept-bubble` and
`saved-moment-payoff`.

**2026-12-28, a button wearing another question.** "질문도 질문인데 밑에 써 있는 그 버튼 누르는
버튼 저걸 왜 눌러야 되는지 사실 감이 안 잡히거든. 그러니까 좀 뭔가 이상해 아직도." **Law 1: a row
says what pressing it gives, never a sentence that could be another line.** Under a
question stood the same question in other words, as the button. Every row on home now names
what it opens: where this came from, the one it connects to, an answer, more. The person's
own next question stands on the line's page, and is still what the press says for them;
one that rewords its line gives way to the next (`askBeyond`), there and on an opened
inspiration. Held by `line-page`, which reads every row in both languages.

**2026-12-28, two dots said the same thing, the third time (found by a review, before the founder met it).**
"1번이랑 2번 똑같은데?", then "둘이 같은거라서", and it could still happen. **The world never
moves unless the user moved it, half kept.** Each earlier fix compared the lines with each
other: the day's activity went, a principle that repeats the first line is passed over, two
lines of one reading are compared. It came back because the two were never of ONE reading:
the first line was held while it was looked at and the dots were not, so a reading that
landed put the held line's own words behind it as a second one, and took away a dot being
read. **The class: holding part of a thing.** The whole reading is held now
(`useHeldReading`) and the first line and the dots are both drawn from it, so there is no
second source to disagree with. The same fault stood on a line's page, which followed the
newest first line: it holds the line it was opened on, and what is pressed there acts on
that one. Held by `held-lead` and `home-line-held`.

**2026-12-28, a line that could not be answered, and an answer that went nowhere (the same
review).** **Law 8.** A question had a row to the chat and no page, so what it came from and
Not quite were out of reach, and a reading of questions could not be corrected at all:
its words open the page now, and say so to a screen reader. Not quite asked "What's
closer?" twice and hid the sentence it asked about (Law 4 and Law 11): the sentence stays,
unstruck, and only the field asks. An answer that did not go was "Rethinking" for a minute
and a half: the words come back to the field and it says so. "Let me see what it connects
to" was said over a drawing being made, and with no network, when nothing was being looked
for: a wait says what is running, or nothing. A phone's own back skipped the list, and "<"
threw away typed words: it is the same "<" everywhere, and typed words are asked about.
Held by `home-line-held`, `surface-header`, `kept-bubble` and `hunch-bubble`.

**2026-12-28, "Is this you?" asks, and nothing else.** The founder's words are the entry's
above, "home says one thing": what a thought came from "should open up a page just to show
it", and "I feel like it's too much going on". **Law 7: that ruling reached the lines home
says and stopped before the ones it asks.** A question on Principles and a reading in a
sitting still had up to three save cards under the sentence, a pick and an inspiration
asked about again were each a card, and the same question on home had no way at all to
what it came from. The bubble is the sentence and its answers now, everywhere it asks.
The sentence is the way to its saves: it wears the small "›" the statements on Principles
wear, says to a screen reader where it goes, and opens the page every line opens
(`LinePage`), which asks nothing, since the bubble is still waiting under it; "<" is back
at the same question, on home, on Principles and in the sitting. An inspiration asked
about again is said over the question in quieter ink, with no box (`OwnSave`, the pair's
own drawing). While they write their own words the field asks, so the label goes: one
question at a time. REPLACES `GroundSaves`, the three cards under a sitting's sentence
(2026-12-27), and the saves list narrowed to one reading, which was a second page for the
same thing. Held by `principle-question-home`, `claim-correction` and `home-line-alone`,
which fails on a save drawn in any bubble that asks.

**2026-12-28, a principle was the one line that asked back.** Of what was already said of a
line and a save, "이걸로 대화하기는 너무 내가 추구하는거랑 왜 다른지 너도 알지?~", and of every
surface, "모든 곳에서 사용자에게 떠넘기기보단 …". **Law 12, on the surface it had not reached.**
A line, a save and an early guess had their next questions written ahead; a principle the
person holds had "Talk about this", which opened three lights while a model wrote a question
to ask THEM. Its page now shows what they might ask next, from the saves the principle rests
on, and the row under it says what a press gives: the chat opens on the principle with the
answer there. One already talked about goes on with that chat. **The class: a fix made where
it was reported.** The questions were filed for the three kinds of line in hand, and
nothing listed what else can be opened and talked about. Still so: a principle confirmed a
moment ago, or one the writer had nothing sound for, keeps the old words until a later save
or reading. Held by `principle-openings` (who it is written for, when it goes, and
that no reader but its owner is served it), `home-navigation`, `home-line-held` and
`chat-from-line`.

**2026-12-28, the best moment removed itself (found by walking a new student's first ten
minutes).** **Law 6.** The first line WAKA says about a save, and the way to the page of the
two, went after twenty seconds with nobody touching anything, and opening the page it leads
to lost it for good. **The class: a timer that takes away what is being read.** A whisper
may pass; a line about the person's own save is not one. It stays until they press on, save
again or leave home, it is a dot that can be come back to, and it is there after its page or
its chat is closed. What lands while something else is being read joins behind it as one
more dot, an early guess is not swapped for a newer one, and a line that landed while they
were away is what home opens on rather than what it changes to. A save that is deleted takes
its line with it, wherever it was deleted. "Saved" with nothing to say after it is still a
whisper. REPLACES the twenty seconds (2026-12-26) and the twenty-second give-up. Held by
`kept-bubble`, `pair-to-find` and `hunch-bubble`.

**2026-12-28, the first save waited in silence (the same walk).** "이 과정이 대체 뭘 위한 과정인지가
너무 뭐가 없어서", said of pictures, was fixed for pictures. **Law 7.** Words stood under a bare
"Saved" for up to twenty seconds while their thought was written. It says it is thinking
now, only while the server says something is being written, and promises nothing, so ending
with nothing is not "nothing found". Held by `kept-bubble`.

**2026-12-28, "이런 건 처음이네요" about the second of two (the same walk).** **Law 4.** The looking
leaves out what was saved in the same half hour, so two thoughts on one thing ten minutes
apart were each the first of their kind. **The class: a claim wider than what was read for
it.** Every save in memory is asked before that sentence is said, and with one near it says
nothing. Same-sitting saves are still not linked. Held by `save-close.db`.

**2026-12-28, "메모를 보다가 궁금한 게 생겼어요 / 질문 보기" (the same walk).** **Law 1 and Law 12.** The
line hid what it wanted to ask, the row promised a question, and the press opened a
statement. **The class: a line about a line.** WAKA's bubble says the thing itself: a dot
that has something to ask is the sentence, "Is this you?" over it and its answers under it,
at the first press, with home as it was. "Later" goes on to the first line. The same fault
stood in "이게 떠올랐어요" and "이것과 이어져요", which pointed at something not on the screen: they
say the earlier save's own words. REPLACES the invitation (2026-10-15); a sitting is only
what an old claims link opens. Held by `claim-correction`, `home-asks-of-no-old-one` and
`kept-bubble`.

**2026-12-28, an address stood as their words (the same walk).** **Law 7.** The page of
where a line came from, a claim, a principle and a chat all quoted a pasted link as
`https://…` though its title was known, and the saves list said both. **The class: a fact
about how a thing was kept, shown as the thing.** A save that is only a link is quoted by
what the link calls itself, in one place on the server (`quoted-save`) and one on the web
(`inspiration-preview`); anything they wrote beside it, one emoji included, and it is quoted
as written. The address is on the save's own page. A cohort's shared list still shows the
address: a page's title is not among what a person chose to share. Held by `quoted-save`,
`save-close.db`, `ground-saves.db` and `inspiration-preview`.

**2026-12-28, the next day was yesterday (the same walk).** **Law 12.** Home opened the next
morning on the line it had closed on, while thoughts written for the saves in between had
been marked as said and never seen. **The class: what was written is spent without being
said.** Only a line that was in front of them is marked now. On the first return of a later
day home opens on the newest thought nobody has seen, one a day and a week at most, or on a
statement of the reading not read yet, under the same name as the first line; what asks or
suggests stays behind it. No model is called for it, and with nothing unseen the day opens
as it did. REPLACES "never the older ones after it" (2026-11-28) for a later day only. Held
by `save-reactions.db`, `held-lead`, `line-page` and `kept-bubble`.

**2026-12-28, home asked for a screenshot and the phone could not send one (no founder words;
found by reading what WAKA tells Android it takes).** **Law 1, it asked for what it could not be given:**
WAKA stood in Android's share menu for a link and was missing for a picture, the thing it
asks for first. A picture shared from the gallery now arrives in WAKA's bubble as what will
be kept, with the words it came with, and one press saves it. It starts on a blank page, so
a draft under way is never mixed in (what a picture chosen from the bar already did). What
could not be taken is said, with the photo button beside it: too large, not a picture, no
space, or it never came. **The class: asking for a thing at one door and refusing it at the
next.** A small worker reads the picture on the phone; it is given one address no page lives
at, so nothing else can pass through it, and one word in it turns it off
(`packages/web/public/share-worker.js`). Not done: a picture shared while signed out is
deleted and asked for again, since nothing is kept on a device before an account; whether it
should wait is the founder's to say. Held by `share-worker`, `share-pictures` and `share-in`.

**2026-12-28, found by the same walk: a stranger pressed six times and typed four things
before WAKA said anything.** The hello said what it does ("캡처만 하고 잊은 것들, 제가 이어
볼게요."). **Law 12, on the first screen: it does it once, there.** Two examples, the word
they share lit in both, and WAKA's sentence joining them; "이런 걸 저장해 두면" over them says
they are examples. Tried as four pictures: the saves over the sentence (chosen: it reads in
the order it happens and WAKA stands where it stands on every page), under WAKA (the answer
came before what it was made from), side by side (both broke mid-line), and with a line
page's light between them (it pushed WAKA down on a phone). REPLACES the sentence about
what WAKA does. Told once a visit; still, it is all there at once. Held by `first-run` and
`onboarding-intro-skip`.

**2026-12-28, the ⋯ of an opened line was a stub on a phone (no founder words; found in a
picture taken for something else).** **Law 3, one thing drawn two ways:** every ⋯ opens a
sheet across the foot of a phone, and this one opened a small box against the right edge,
over its own button. One rule placed it for every screen and outweighed the phone's. Every
page a line, a guess or a principle opens has that menu. A page now places its menu only for
a mouse, and in a narrow window it opens upward, where it used to hang off the foot. Held by
`line-menu-sheet`.

**2026-12-28, a line lost, wrong or unpressed (found by a review of the stays above).**
**Law 6.** The line that stays could still go: a waiting save that landed took its place for
good, one that landed on a phone in a pocket was marked as said and cleared by morning, and
one bad request ended the looking on a lesser line and spent the real one. It could stand
wrongly, about a save since edited or left out. And a choice outlived its dot, so the next
line of that kind came up with no press. **The class: a fact about the request, the clock or
the arrival, taken for a fact about the person.** What came by itself is always a later dot;
said means it was on a screen they had in front of them, in those words; a line whose save
changed is asked about again and stays only if it still holds; what is chosen ends with its
dot. A guess is held while its page is open and while they say what is closer. A later day
opens on a statement even when a newer thought asks. One list holds it (`kept-lines`). Held
by `kept-lines`, `kept-bubble`, `hunch-bubble`, `home-asks-of-no-old-one`, `held-lead`, `api`,
`save-reactions.db` and `save-close.db`.

**2026-12-28, the word that joins two saves was a gap (found by walking a student's first
week).** **Light is the only meaning channel, and it was off.** Under an opened inspiration the
earlier one lit the word they share in the dark ink made for WAKA's pale bubble, on a dark
card: 1.07 to 1. **The class: an ink named for one ground, used on another.** A lit word is
light wherever it stands now, and dark only inside the pale bubble; the words beside it step
back a little. Held by `lit-contrast`, which works out the real contrast in each place a lit
word is drawn and fails when a new place draws one unmeasured.

**2026-12-28, "Saved text: http://… Link content: …" in a Korean chat (the same week).** **Law 7,
the second time: how a thing was kept, shown as the thing.** The card under a reply was cut
from the text prepared for the model, labels and all. **The class: one string with two
readers.** What a save is called on a card is its own answer now, and the model's text never
reaches one: their own words, else the link's title, else its site, else what they answered
about it, else what kind of thing it is in their language. The same leak stood in the reading
of a picture ("Words: … Image: …"), in the name a screen reader was given for a save with no
words, and as an empty card for a voice note a line rests on. Held by `cited-save-words` and
`attachment-preview`.

**2026-12-28, words half typed went with the app (the same week).** **Law 10, before the
answer is even sent.** A phone closes an app whenever it likes. A new chat has no address of
its own, so it came back empty, and the words were found only by pressing the same line
again; what was typed under "Not quite" was gone. **The class: kept on the device and not
given back, or not kept at all.** A new chat with words left unsent opens on them and on
the thought they answer, from an address or from home's chat button, before any new thought.
A correction to a line, a guess or a principle comes back in its field with the line it
answers. What is written down is the words and an id, never the thought's own sentence; it
goes when it is sent, put away or a week old, and signing out takes it, as every draft. A
thought deleted meanwhile leaves the words and WAKA says it is gone. Held by `left-unsent`,
`home-line-held` and `principle-question-home`.
"조금 달라요" about what WAKA said of an inspiration keeps its words the same way, each page's
its own (`save:`, `drawn:` for the line of its drawing, `pair:`); the sentence they answer is
never put on the device, so it is read again, and if it is gone or put right the words go.

**2026-12-28, the last places an address stood as a name (the same week).** The entry above
("an address stood as their words") reached what is quoted. **Law 1.** Two places were
left: an older chat opened from a save stood under the raw address, and a link that never
said its title was its whole address in the list, in search and on a line's page, with its
site said again beneath. A chat's save is now `called` what its link calls itself, and an
untitled link is its site. A word written beside a link always wins, and nothing sent to a
shared view changed. Held by `inspiration-preview`, `conversation-panel` and
`conversations.db`.

**2026-12-28, "더 들어보기" spoke for them (the same week).** The founder had said it of the
starters: "this is weird because im starting a convo, but then im asking myself a question
by clicking on these options". **Law 1.** The row that says "Tell me more" sent their next
question as their message, and they had never seen it. **The class: words put in their
mouth.** A question on the screen that they press is theirs, and stays so. Where no
question is shown, WAKA goes on: the chat opens on its thought and it speaks first, told
the thought so it does not say it again (`say: null`, `goesOn`, `requestOpener`). If it has
nothing to go on with, the questions stand there to be pressed. A line pressed inside a
drawing sent a hidden question too, and now only opens. Held by `chat-thinking-with-saves`
on both sides and `kept-bubble`.

**2026-12-28, the last question's goodbye promised something (the same week).** The line
about a line was already gone (the entry of the same day above). What was left was the end
of it: "I'll think about what you said", and nothing they could see came of it. **Law 12.**
It ends and thanks them. A chat already begun on the old words still opens on them. Held by
`harvest-card`.

**2026-12-28, the same thing said again, and a search that did not help the search (the same
week).** A chat about an inspiration showed it whole at the top and again under every reply;
the picture of a thought said "On my mind" in its date, over its bubble and in the sheet's
title; a search that found nothing offered only to save something, and was gone after a
reload. **Law 4, and Law 10 for the search.** A reply points only at other inspirations. The
picture says what it is once, in the bubble; its line is the date. A search that finds
nothing offers other words first, in the field, then the save. A search is kept in its own
tab, for its own account, and leaves on signing out. Held by `chat-thinking-with-saves`,
`share-sheet`, `saves-rows` and `list-view-state`.

**2026-12-28, the answer row had no seen way out.** It takes home's whole bar, and since the
words left in it come back, home could open on it with nowhere to save. **Law 2.** It has the
one "<", in the pill as in a chat, and a press puts the correction away. Held by
`home-line-held`.

**2026-12-29, the first line was a question, or a line about a save, and had no name.**
*"I feel like the first one should always say top of mind and then show the top of mind."*
**Law 1, the same place said a different kind of thing each time, and named it only when it
fitted.** The ruling of the day before ("first speech bubble should be labeled in smaller
text as Top of Mind") was kept with two exceptions: a reading of only questions led with one,
unnamed, and what WAKA said of a new save, a thought from yesterday, "is this you?" and an
introduction each took the first dot. **The class: a rule with an exception for the case it
was made for.** Now, once there is a reading, the first dot is the name over a statement and
everything else is a dot behind it. With no statement in the reading it is the pattern one of
its questions was written from, with that pattern's own saves, page and "Not quite"; with
none that can be said as they would say it, the newest line of an earlier reading that still
holds, said last within a month; then a principle they said yes to. Only with none of these
does it say "It's too soon to say it in one line. I'm still reading.", which would be false
of someone who has saved for months. Nothing is made up and no model is asked. REPLACES
four rulings of 2026-12-28: the line about a save is on screen when they save in front of it,
but its dot is behind the first; opening home is always the first line, a later day or the
same one, and what they have not seen is the next dot, unmarked until it is shown; so home
no longer waits in silence to learn whether something landed; a question that is all there
is no longer leads. An early guess, before any
reading, keeps its own name. Also found: "상부터 차려 봐요" passed for a statement, because
its verb and ending are one syllable; it is an offer now (`line-asks`). Held by
`top-of-mind-first`, `stated-for.db`, `earlier-statement.db`, `line-page`, `kept-bubble`, `home-line-held`,
`pair-to-find` and `line-asks`.

### 2026-12-29, "이 메모, 지금도 중요해요?" asked the same thing every day (found by using it for months)

**Law 6, a question that never moves on, and Law 10, an answer not taken as one.** The
one asked about was always the one due longest, so one left unanswered stood there every day,
and a yes was asked again a month later. **The class: a queue whose front never changes stops
being read.** Those due take turns by the day now, the same one all day; a yes holds for a
year, one given before this day too, and "later" for a week. Held by `inspiration-relevance.db`.
*(Gone the same day: home asks this of none of them now. See "asked it of a death too".)*

### 2026-12-29, "원칙끼리 서로 부딪혀요" never said with which (found by using it for months)

**Law 12, a finding handed over without the finding.** The page of a principle in conflict
said that principles conflict, and offered a chat to find out which. **The class: WAKA names
what it knows.** The other one is said there in its own words and opens on its own page, with
its own inspirations, and says this one back; "<" returns to the one it was opened from.
Neither is called the right one. With the other one gone, no conflict is claimed. Home's
principle of the day passes over a contested one, which read as settled there. Held by
`home-navigation`.

### 2026-12-29, home opened on the same sentence every day (found by using it for months)

**Law 12 and Law 6, a door that opens on yesterday.** Someone with hundreds of inspirations
who saved nothing for a while met one sentence every day until they did. What else is true of
them was there, and was asked for only when nothing in the reading stated. **The class: a
fallback written for "there is nothing" was the answer to "you have read it" as well.** Now a
day opens on a statement they have not just read, under the same name: the reading's, the
pattern under one of its questions, an earlier line that still holds, a principle they said
yes to; then the one read longest ago. Nothing is written for it. It does not change within
a day, and a pinned line keeps its place. Held by `held-lead` and `earlier-statement.db`.

### 2026-12-29, "잠깐 생각해 볼게요" over something nobody was writing (found by using it for months)

**Law 5, light that means nothing, and Law 1.** After about sixty background jobs in an hour the
thought about a new inspiration is put off for up to an hour. The lights went on for the full
minute home waits, as if it were being written, on every one saved in that hour. **The class: a
wait is shown only while something is on its way.** The server says when it is put off past
the time anyone waits (`later`), "저장했어요" stands alone at once, and the thought is said the next
time they are home, as one that lands while they are away already was. The limit and what counts
are unchanged; the thought is only taken before a drawing now when both want the last start.
Held by `save-reactions.db`, `kept-lines` and `queue-fairness.db`.

### 2026-12-29, four hundred inspirations and nothing new to say (found by using it for months)

**Law 1.** With no new inspiration no reading is ever written again, though code would find
another pair of theirs to write from. **The class: what WAKA can say must not depend on the
person feeding it today.** Built and OFF (`WAKA_NEW_FROM_OLD`), because nobody's act pays
for it: only for someone who opens home and has read all of it, one a day at most, for the
next day, never over a line in front of them. Cost and calls are in `docs/generation.md`.
Held by `new-from-old.db` and `all-read`.

### 2026-12-29, a day over an empty place (found by the lead, in a picture)

**Law 1.** Where a picture stands for an inspiration its words are not drawn, so a photo that
was slow or never came left a date and nothing under it, though the words were there. **The
class: whatever stands in place of words says them until it is really there.** `SavedPhoto`
takes `instead` (their words, else 사진) wherever the picture is alone: the page of a line or
a principle, the two to pick between, the one a question is about. A recording or a file with no
words is said by what it is, never by its file's name. And on a phone held sideways three
inspirations stand side by side and four or more one under another; five side by side were two
characters wide.
Held by `line-page`.

**2026-12-28, seven months of inspirations, and the old ones could not be reached.** Found by
walking an account of seven months, not said by the founder. **Law 7, a rule kept only where
it was first pointed at,** and **Law 4** for the last two. **The class: a page built on a week of
use.** The page of where a line came from put the line itself under its photographs, so with
three of them it was off the screen: it stands still at the foot now, and three or more
photographs are small. The one search field read "8월", "지난 여름" or "last December" as
letters: it reads a time as a time now, alone or beside other words, says so when that month is
empty, and shows apart what only has the word in it. It finds words in any order, whatever
particle they carry, the phrase itself first, in chats too; "비슷한 내용" starts with the closest,
and a recording shows the words it was found by. An address pasted beside words had been
taken out only where it was the whole text: it goes wherever they are quoted or listed, and
their field has it once it is pressed; one that the sentence is about stays. A list fetched
whole photographs to show them small: each new one brings a small one, kept on its own row
(migration 0146). An older one is opened whole by a list once: the owner's browser draws
its small one from that same image when the list is still, and stores it (`older-small-pictures`,
`attachment-small.db`). It is no new material, so no reading is made again for it (0147). "그림으로 그려 볼게요." held back the close
inspirations and left without a word: it is said under them, the drawing lands there, and it
says when there is none. Held by `line-page`, `time-words`, `archive-search`,
`inspiration-find.db`, `find-words`, `conversation-search`, `conversations.db`, `quoted-save`,
`inspiration-preview`, `saved-note-full-text`, `small-picture`, `attachment-read.db`,
`thumbnail-reads`, `save-drawing` and `principles-asked-once`.

**2026-12-29, an answer that home did not seem to have heard (walked, not reported).** Edit
on a line they had put right said the line had changed. A pattern they had just said no to
came up again as the first line until a reload. A pattern was asked about beside the line
that said it. A principle stood on two dots for as long as its yes was being thanked. And a
pattern or an earlier line they put right gave its place to another one, their words with it.
**Law 1: one sentence, and each reader of it asked a different thing: its id, its exact words,
or the words from before they changed it.** Now what they put right is found by the words home
shows, and stands until something closer is written from the same saves; a new chat does not
open on it; "the same sentence" is one rule, for home and the server (`isTheSameSentence`),
and it knows that "찾고 있다" and "찾고 있어요" are one; and a no takes the sentence off home at
the press, before anything is read again. On a later day, when home takes turns among what
is true of them, their words come before a pattern or an earlier line, with a reading that states
or without; they have one day of standing there even when a new reading
landed over them first, and then take turns; and nothing that takes a turn is
a sentence they refused or put right. Nor is a pattern that stood first in the morning asked about
in the afternoon, when an answer brought a new line. Held by `held-lead`, `just-refused`, `top-of-mind-first`,
`reading-details`, `principle-question-home`, `home-line-held`, `earlier-statement.db` and
`person-answers.db`.

**2026-12-28, "답변 속도도 너무너무너무 느리고", still.** The founder's words from before; found again by
timing every way into a chat with each question to the database taking as long as it does where
it is hosted. Of the wait for a first word, the model was the smaller part: the rest was ours.
**Law 12. The class: a thing asked for later than it could have been, or asked twice.** What
a line's question stands on is bound while the page of the line is read (`opening-ahead`), so the
press sends at once; a first message no longer waits to hear from the list of chats whether
replies are on, because the server decides and says so; the worker reads only the person's words
before the search, which is all the search is asked with, and reads what the reply stands on
once after it; the locks and what they guard travel in one journey, in that order; and the past
chats come thirty at a time, the rest as the list is read (every one came at once, and home asked for
them all to know if there was a second). NOTHING THAT KEEPS A FALSE LINE OFF THE SCREEN WAS TAKEN OUT:
what a reply stands on is still held to the press before it is written and again before it is
shown. REPLACES the check of everything before the search (2026-12-26). Held by
`conversation-sooner.db`, `conversation-replies.db`, `chat-from-line` and `chat-list-pages`.

**2026-12-28, a web address WAKA made up.** Found by asking what a reply could still carry that nobody
gave it. **Law 12: the thought it brings is one it has.** **The class: anything a model can write that looks like
a fact and is checked by no one.** An address that is not, whole, in what the person sent or saved is
cut out with its sentence, at once and with no second wait; no question to press, opening question,
line, thought about an inspiration or answer under it may carry one either. One they sent may be said
again. And an address on the screen is words: nothing in a reply is ever a link. Held by
`made-up-address` and `conversation-text`.

**2026-12-28, a message left in a closed chat.** Found by writing on a train and closing the chat. **Law 7,
a rule kept only where it was first pointed at:** an inspiration that could not leave went by itself
from any page, and a message only while its own chat was on the screen; closed, it waited there and
nothing said so. It goes from any page now, once, by the same clock (`chat-outbox`); words never sent
are never sent for them. **And Law 1, one name for one thing:** one chat page said 내 영감 over the
inspirations a reply used and 내 메모 over the one it began from. 내 영감 is the name of all of them
together, and each one in a chat is 내 메모 (since 2026-12-30 the mark is 내 영감 in a chat too). Held by `chat-outbox` and `chat-thinking-with-saves`.

**2026-12-28, a reply that waited for a press after the network came back.** Found by pulling the
connection while WAKA was thinking. Two failed reads stopped the watch with "could not check", and the
network returning changed nothing: the reply was written and stayed unseen until a press. **Law 12:**
it asks again by itself. **And Law 1, where a picture stands for an inspiration:** the card under a
reply still said 사진 for one that is only a photo; it is the photo, and the word is for a screen
reader. Held by `use-conversation-reply`, `chat-thinking-with-saves` and
`conversation-thinking-with-saves.db`.

**2026-12-28, one lost network said twice, and a long paste cut and not said.** Found on a phone with its
network pulled. **Law 4:** under one message stood "goes when connected", "could not check the reply" and
two buttons; a message that waits to go says it alone. **Law 1:** a paste longer than a message holds
lost its end without a word; the chat says where it stopped. Held by `chat-goes-again`.

**2026-12-28, the chat button that opened a deleted chat for ever.** Found when a chat with a half-written
line in it was deleted elsewhere: home goes back to words left unsent, the chat was gone, and every
press of 대화 opened "couldn't open". **Law 2, and Law 7:** "a deleted chat takes its unsent words with
it" held only where the deleting was done. It holds wherever the chat is found gone. Held by `chat-outbox`.

**2026-12-29, a question WAKA asked was never heard of again (found by reading seven months of
one person's lines; no founder words).** **Law 10, before the person: it asked, they answered
months later without meaning to, and nothing noticed.** The class: a thing WAKA says and then
forgets saying. A question that was on their screen may come back once, a month or more later,
when something they saved since really answers it: on a dot behind the first, named by its
month ("6월에 물어본 것"), over the answer in their own words, with the question and the
inspiration one press away. Two wordings were looked at; "6월의 질문 보기" said the month twice
in one bubble, so the row is "그때 물어본 말 보기". Off until `WAKA_ASKED_BEFORE=1`. Held by
`asked-before.db`, `asked-before-gates` and `asked-before` (`docs/generation.md`).
It is not there while one of today's lines says the same, nor once they said no to it, and a
question about the same sentence waits for another day.

**2026-12-29, "나중에" lasted until a reload (found while joining the above; no founder words).**
**Law 10: it was told not now, and asked again a minute later.** The class: an answer a screen
forgets. Under a question on home it now means not today, on this device and for this person;
another question may be asked in its place, and the next day it may come back (`put-off.ts`).
Leaving a question any other way still means nothing. Held by `put-off`.

### Law 12, again: what is pressed must look pressed, and must answer (2026-12-28)

Found by playing January 10 with five phones and an organizer's desk. The class:
an act that does not look like one, or that answers with something untrue or
with nothing. The console's acts were grey words beside grey labels. A link
opened twice read its notice again. "Could not suggest, try again" stood where
nobody was new to meet. The week's press did nothing with no network, and 강연
with no network gave the browser's error page. A save made while a pattern was
asked got one word and lost its thought. **Held by** `cohort-console`,
`join-cohort`, `surface-boundary`, `week-said`, `cohort-place`, `moment-note`,
`kept-bubble`, and the five-person walk in `january-five.db.test.ts`.
**Look next** at any `catch` that sets a page back to rest without a word.

### Law 12, again: a press answers at once, on an older phone too (2026-12-28)

Found by opening every page on a slowed phone and a slow line; no founder words.
The class: work nobody sees. Home painted the whole screen sixty times a second
with nothing happening, and every press waited behind it; it baked clouds and
bodies nothing draws before it could show a line; the page's code, its first
inspirations and its patterns were each asked for one trip after the last; an
API answer travelled unpacked; the week's parts pushed each other down the page
as they came. **Held by** counts, never a clock: `covered-canvas` (frames at
rest, what is painted on the full screen), `home-bakes`, `home-ahead`,
`pages-ahead`, `smaller-answers`, `motion-tokens` (a loop paints nothing),
`cohort-place` and `week-said` (asked together, laid down once), `line-page`.
**Look next** at anything drawn every frame, and at any read that starts only
when another ends.

### Law 12, again: the first line before everything behind it (2026-12-29)

Found on the same slowed phone; no founder words. The class: what this person
came for waiting behind what they may open later. Every page home can open
travelled in home's one file, the typeface travelled before the words it is
for, home baked all its light before it showed its line, and its reads left
only when its code had come. Now each page is a file of its own, fetched
quietly once home stands (`home-pieces`, `LatePiece`); the document asks home's
first reads itself; the line stands first and the light follows. Splitting made
one new way to be stuck, and it was real: Principles whose file never came held
home for a walk nobody would draw. The waiting creature also went out and came
back at each hand-over on the way in; it stays now. **Held by** counts and
bytes, never a clock: `late-piece`, `asked-ahead`, `pages-ahead`,
`words-before-light`, `waiting-stays`. **Look next** at both languages' words,
which still travel together, and at any part home waits to hear back from.

### Law 12, again: the hello waits for nothing but itself (2026-12-29)

Measured as a hall of newcomers on one line (400 kbit/s, 400 ms); no founder
words. The same class one door earlier: eleven sentences, a creature and a press
stood behind the whole app, both languages and the typeface, nine seconds. Now
the document sends a newcomer the hello alone, in rules the build cuts from the
app's own sheet and letters cut from the typeface, and the app comes in behind
it unseen. The press is where they change places, and what follows the account
is fetched while they make it. Two of the fixes would each have broken Law 6:
the next page came before its letters and its bubble stood a line taller, then
moved, so those letters now come with it;
and the small first file renamed most of the app at every release, two seconds
for everybody who was already here, until what does not change had files of its
own (`STEADY`). **Held by** `HELLO_BUDGET`, which stops
the build, and by `first-hello`, `hello-only`, `pages-ahead`. **Look next** at a
press made before the app is there, which waits, and at both languages' words,
which still travel together in the app.

### Law 6, again: WAKA faces what it is attending to (2026-12-29)

Founder: "keep auditing design and exploring broadly to design the most
frictionless and beautiful and exciting and gamified experience possible."
Asked of it: how does it feel that WAKA pays attention to me? It did, and could
not be seen to. "저장했어요" was said over nothing; "이어지는 게 있는지 찾아볼게요" was
said staring straight at the person; a yes to a principle went nowhere. The
class: words saying WAKA is busy with something while its body says nothing.

Two motions, each with one true cause. **What is saved goes to WAKA**
(`give-to-waka`): their own words or picture travel into it in 0.4s, only once
the server has them, and then it says so. **WAKA faces what it is attending
to** (`SimApi.look`, `Companion look`): 내 영감 while it goes through them, what
was just said in chat while it thinks, the star a yes went to, a picture held
over home on a desk; and it turns back to them when it has something to say.
Never at words still being written, because it does not have those.

Chosen over eleven others, listed in `docs/goals/after-the-meeting.md`. Less
motion asked for: nothing travels and a look is simply there. One thing found on
the way: a save made WAKA hop when it landed AND when the words arrived; `born`
is told when somebody else will answer.

**Held by** `give-to-waka`, `waka-attends`, `companion-move`, `chat-from-line`,
`principle-question`. **Look next** at a share taken in from another app, and at
any new "I'm doing X" line: if X has a place on the screen, WAKA faces it; if it
has none, leave it facing them.

### Law 9, again: checked in a browser nobody here holds (2026-12-29)

Found by walking the whole app in a real WebKit, the engine of every browser on
an iPhone; no founder words. The class: a press that works in Chromium and ends
in nothing on the phone in their hand. A photo or a recording could not be
saved in a private tab. A link opened inside KakaoTalk, Instagram or Threads
led to a lit Google button that Google refuses there. The pencil opened the
note with no keyboard. Paste pasted nothing. An iPhone was asked for HEIC and
gave it, which no laptop's Chrome draws. A chat box stayed one line before iOS
26.2. What was tapped last stayed lit, from 104 rules that said `:hover` bare.

Each is fixed where its class lives, not where it was seen: one field-grower,
one place that knows an app's browser, one list of picture kinds, one step in
the build for every hover there is or will be. **Held by** `in-app-browser`,
`keyboard-in-the-press`, `read-clipboard`, `picture-ask`, `field-grows`,
`hover-for-a-pointer`, `inspiration-draft-store`, `note-bar-trouble-line`.
**Look next** at any field opened through state or an effect that sets state
(the caret must arrive inside the tap), and at any second ask of the clipboard,
the share sheet or the microphone in one press.

### Law 9, again: a photo only its own phone could show (2026-12-29)

No founder words: found by asking what the picker's fix left behind. The iPhone
stopped handing over HEIC, but every one already saved, and every one that
still comes by a share, a drag or a file, was a blank tile and "Couldn't open"
in any browser but Safari. The class: a thing kept safely and shown to nobody
but the device that made it.

The browser is asked whether it draws HEIC, by handing it a tiny one, and only
when there is one to show. If it cannot, the server makes one JPEG beside the
photo, once, and every place that shows a picture is given that address.
Download, export and files stay the original, and what deletes the photo
deletes both. Many at once wait their turn and come by themselves. One that has
no other form says so and offers the original. One still held, not saved, goes
nowhere to be looked at: it shows the photo's mark and that it still saves.
**Held by** `heif-image`, `heif-image-guards`, `attachment-seen`,
`heic-anywhere`. **Look next** at
recordings: a voice note made on one phone and silent on another is this law.

### Law 2, again: trouble is never the end of the page (2026-12-29)

Walked with everything going wrong (server down, half an answer, a hall's login
page, a stalled model, a ceiling reached, two devices, a full phone); no founder
words. The class: a thing that failed once standing there until somebody pressed
it, or standing there for ever. A page that could not be read stood on "Try
again" after the network was back. The way in showed a stranger's first screen,
or three lights, to somebody signed in. A reply put off for an hour by a ceiling
was three lights for an hour. A note deleted on another phone could not be saved
or left. A full phone could save nothing, with the server right there.

What WAKA can do again it does again, on one clock (`useAgainByItself`,
`usePressGoes`), and says so once, where it was pressed; what it cannot, it says
in one sentence with one act. **Held by** `read-again-by-itself`,
`home-capture-recovery`, `authored-save`, `chat-goes-again`, `note-recovery`,
`cohort-place`, `week-said`, `join-cohort`, `principle-question`,
`conversation-replies.db`. **Look next** at any `catch` that only turns a light
off, and at any new wait: what does it say after a minute, and after an hour?

### Law 10, again: written once, it lands once (2026-12-29)

Same walk. The class: words that were safe and could not be seen to be, or were
there twice. Signed out as Save was pressed, the note came back still written
while the same words went by themselves, so one more press saved them twice. A
note open on two devices kept the last one saved and dropped the other. A
message over the limit was cut at the paste. An edit was refused because the
list after it could not be read. Words left in a principle were behind its menu. A
message sent into a chat deleted on another phone was refused at every press,
and words left typed in one went with it.

Now a save has one id for every try; two devices' words stand in one field; words whose place is
gone get a new one; the limit is said, never cut; what landed has landed whatever is read after it.
**Held by** `home-capture-recovery`, `note-recovery`, `full-text-edit`,
`chat-outbox`, `keep-ready`, `conversation-panel`, `home-navigation`,
`session-return-path`. **Look next** at any `maxLength` on a field a person can
paste into, and at any act whose success waits for a second request.

### Law 1, again: a sentence about trouble is true, and is in their language (2026-12-29)

Same walk. The class: the nearest sentence said instead of the true one. "This
link cannot be used now" of a good link nobody could reach. "Nobody has put
anything in" of a talk that could not be read. "Good to see you again" to
somebody signed out while writing. The server's own English under Korean. Why a
file cannot go, in a tooltip no thumb can open. What went wrong with a principle,
said by a creature that is not on its page. A reply written in another language.

**Held by** `join-cohort`, `cohort-place`, `session-return-path`, `home-drop`,
`home-navigation`, `conversation-reply-gates`. **Look next** at every `empty`
sentence: is it drawn when the read failed?

### Law 3, again: one opened inspiration, on the screen it is opened on (2026-12-29)

Found by the opened page's own walk: every kind of saved thing, opened at 320,
390, 844x390, 1000 and 1440 wide. No founder words. The class: a page drawn for
one shape of screen and one shape of thing, so on any other the thing was not
there to see. A photo on a laptop put its words under the bar and left the
right half empty; on a phone's side the first screen was its sky. A long
screenshot was a 40px sliver, on the page and pressed. A drawing at 320 was cut
with its sentence. A voice note could be played and not read. A link opened on
its bare address. A photo's empty line could be written on and nothing said so.

Where there is room the picture and what it became are two columns of `--wide`;
anywhere else the one column stands. Of four pages looked at (one column, two,
a wide picture over the words, words over the picture) this one alone had all
of it on one screen; for words alone three others were worse and it stayed,
with more air before WAKA speaks. REPLACES "a tall picture is held to 68dvh"
and "the words in the picture's column", for a window with room beside it.

Two more of laws already here. Coming back is to where you were (law 2): the
list's place now outlives a reload, as its search does. And an act already done
is not offered: a line that is saved says so, without the choice of who sees it.
Principles takes a dropped picture; words let go there are left alone.
**Held by** `opened-beside`, `list-view-state`, `week-page`, `home-drop`,
`give-to-waka`. **Look next** at the page being written: on a laptop it still
puts its words under its picture.

### Law 3, again: the page it is written on is the page it is opened on (2026-12-29)

Found by the save page's own walk: every kind of save, from home to "Saved", at
320, 390, 844x390, 1000 and 1440 wide, and with the keys up. No founder words;
the entry above named it. The class is that entry's: a page drawn for one shape
of screen. On a laptop a photo stood over its words here and beside them once
saved, so the page rearranged itself; on a phone's side the photo hid the line
under it. Now the same windows get the same two columns, at the same pixels.
Of four drawn on the real page (words under; photo left; photo right; a small
photo beside) photo left kept the photo largest and the words at the top. A
phone held upright keeps the photo over its words: beside, it was a stamp.

What else could not be seen: "/" opened a menu inside a box that cut it off
whole; More's first rows were off the top of a phone on its side; the line being
written slid under the bar when a letter's face arrived late; a long screenshot
was a sliver; a link, a file or a recording left the line under it unsaid; and
Link began an address that a pasted one then repeated.

REPLACES, for a window with room beside it, "a picture leads at 45%, in the 560
column" (2026-12-27) and "a picture stays at the line it came on" (2026-11-30):
there it is drawn beside the words, and the draft still keeps its line.
**Held by** `written-beside`, `compose-page`, `home-drop`, `page-trouble`.
**Look next** at several pictures: written they are a set, opened they are a
column of large ones.

### Law 5, again: the same WAKA to somebody who does not see, press or move as most do (2026-12-29)

Found by walking it with large text, a keyboard, and what a screen reader is
given; no founder words. Three things WAKA says in light alone had nobody
saying them any other way. **What home says** was heard in up to five pieces,
and a new line, "저장했어요" and the thought after it were silence: each was a
region born already holding its words. One region stands on home and says each
new thing once, in the voice of its own language (`BubbleHeard`). **Where you
are** was lost each time a page closed on a phone, and the keyboard's light
changed nothing on a mark already white; focus now goes back unseen under a
finger, and a white mark takes a halo. **How large words are** ignored the
size a person set, because every step was px; the steps are rem, and at twice
the size no bubble grows off the top of the screen. At the size WAKA is drawn
at, the pictures before and after are the same but for the legal links under
the way in, which could not be read (3.3 to 1). Increase Contrast and a
system palette are answered, and only for who asked.

The same day, the last pass: with larger text WAKA stands lower and its words
take the empty third under it (`useSpaceForWords`); a question outlasts the
inspiration quoted over it; the notepad's bar takes a second row where the page
is zoomed; home is out of reach under settings; "저장하는 중…" is said once; and a
photo with no words is called by its day.

**Held by** `heard-and-large`, `desk-walk`, `kept-bubble`, `claim-card-one-surface`.
**Look next** at the iPhone's own text size, which a web page does not hear.

### 2026-12-29, a week read as three new people (found by using it as them)

No founder words. Three made-up people met WAKA for the first time and used it for days.

**Law 2 and Law 10, "WAKA is writing" over a reply that had failed.** A reply refused twice was
asked for again each time its chat was opened, up to three times an hour, because only the page
remembered it had tried; after the third, "Try again" was answered with nothing. The count on the
server compared a message with a reply and was always none. **The class: how often something was
tried is known where it is kept, never on the page alone.** Now one quiet retry, then it waits for
a press, however often the chat is opened. Held by `conversation-replies.db`, `conversation-panel`.

**Law 1, "That has changed or been deleted." over an inspiration nobody had touched.** A chat was
bound to all that is read with an inspiration, so a description of its picture, an answer or a
photo added later broke it; and so was every chat begun on a principle before 2026-12-28. **The class: what something
stands on is what the person wrote, not what was found out about it since.** Edited words and a
deleted one still say so. Held by `conversation-opening.db`.

**Law 1, one word for two different things.** A yes and a no to "is this you?" got the same
thanks; now each is answered as what it was. The person's own correction stood under "An early
guess"; it is theirs, so it is Top of Mind. "저장하기" on home's button read as saving the
sentence above it: 영감 저장, and "New" in English, the longest that is not cut at 320.
"맞는 것 같아요?" asked if a sentence was correct: 내 얘기 같아요? "첫 짐작" sounded like a
competition: 아직은 짐작. The first page's example said nothing of WAKA; the import page did not name
Apple Notes or say that one paste is one memo. Held by `harvest-card`, `hunch-bubble`,
`onboarding-first`.

**Law 2, two ways to say no at sign-up, and a step with neither.** 나중에 did what 뒤로 does.
One word, 뒤로, on every step. Held by `onboarding-first`.

**Law 5, light over nothing.** An empty quote, and the "https://" a link starts with, lit Save and
could be saved. Neither is text now. **Law 2:** Paste did nothing when the browser refused; it says so,
with the way that works. A refused Link left an empty line; the address is begun, the caret after it. **Law 3:** the words over a line's inspirations wore a menu's mark
and could not be pressed; the mark went, and the words that say whose they are stay (REPLACES the
mark of 2026-12-28, drawn when nothing said they were inspirations). A yes or no to the first
week's guess was followed by the next thing WAKA wanted; it is answered first (Law 10). Held by `day-one-import`, `home-bar-opens-notepad`,
`inspiration-composer`, `compose-page`, `line-page`.

**Law 12, a refrain.** "이런 건 처음이네요" was said of every save in a row. It is said once, and
again only after something else was; the others are "저장했어요". Held by `kept-lines` (Since then it is not said at all: "in the first minute", below.)

LEFT AS IT WAS, the next day with nothing new. What else is true of them already takes turns at
the first line (above); in a first week there is one reading and nothing to take turns with. The
one other thing held, a thought about another inspiration, may not open home: that is the exception
the founder ended ("the first one should always say top of mind"), and it was said the day it was
written. **Look next** at a person's third day, if a second reading were written sooner.

**2026-12-29, Law 5 & Law 1 — one page, one subject for programs (no tabs still stands).**
Founder: *"there are too many things going on right now. there is something where i can save
moments, shared lists, people, and it's not easy to comprehend."*
REPLACES the single-scroll cohort page (opening straight on a live talk with `MomentNote`,
WAKA's `WeekSaid` bubble, shared lists, pods, people, leave, and Home's full `New | photo | mic`
bar stacked together). **No tabs still stands.** Instead, each subject owns one quiet page and
the program page (`/together/c/:id`) is a short list of doors (`Now` live talk card, `Your week`
when ready, `Shared lists`, `Talks`, and `People` in the top right) with `<` alone at the foot.
With one program, Home's corner shows the program's name directly; with two or more, `Together / 함께`
opens a plain list of programs. During a live talk, words go into `MomentNote` (hiding
"Save this moment" until touched) and the bottom bar holds only photo and mic; every other
program page holds `<` alone. Global WAKA lists are removed from the product for now; `/admin`
picks any cohort and publishes cohort-scoped lists one program at a time.

### Law 1, again: "it will send itself" is a promise (2026-12-29)

Found by a review; no founder words. The class: one sentence for two different
things. A save was kept on the phone and did send itself. A press was held by
the open page, in one place for all presses, under the same sentence. So "make
it private", pressed with no network, was lost when the page was left, and the
save stayed public for good; pressed on a second save, the first was forgotten
and its line went with it. A principle taken out of the cohort was forgotten
when another was edited. An answer about one meeting took the place of the
answer about the last.

Now what takes something back, or is about another person, is kept on the phone
with the saves going in (`cohort-placement`): one line for each thing, the
newest press on it is the one that lands, and until it has, the page says it is
still public, on coming back too. Signing out leaves it; it goes when they are
back, and the server refuses it under anybody else. Refused, it says to press
again and is not dropped. What only the open page holds has its own place for
each thing (`usePressesGo`) and says so: "이 화면을 열어 두면 알아서 보낼게요."

**Held by** `cohort-placement`, `cohort-place`, `public-save`, `saves-go-again`,
`week-outbox`, `week-said`, `home-navigation`, `cohorts.db`. **Look next** at any
new use of `worldSendsItself`: is it on the phone, and does something on every
page send it?

### Law 10, again: a no is read everywhere it was not said (2026-12-29)

Founder's boundary: a refused pattern must not return as a line on home. Found by reading every
path that writes one. After "조금 달라요" the
early guess, the thought after a save and "Is this you?" were only TOLD what had been put right, and
could write it again; a no to one kind of line was not known to the others. One list now
(`said-no.ts`), asked before anything is written or shown, in code: the same sentence or nearly it is
let go, for the next draft of the same call, what stood before, or nothing. Held by `stays-refused`,
`person-answers` 13.

### Law 12, again: understood sooner (2026-12-29)

Three people told nothing could not say what WAKA is; one understood on the page where two of their
own stand with a light between them. Found by timing four first days: two that relate meet on the
second save, one press after WAKA's line, which is as early as is true. What was wrong was around it.
- The meeting was lost when WAKA's line named the earlier one by a word of one syllable (국, 눈): both
  were said and neither could be opened. Counted now, when only that inspiration says it.
- The first page told of two and did not look like it. The light stands between them there too.
- The wait said "잠깐 생각해 볼게요" while the second was being looked at with the first. It says
  what it is looking for, on the second and third only; finding nothing, it says so once, as before.
- The row said "이어진 메모 보기" and opened both. It says two (Law 1).
Tried and dropped: two lights inside WAKA (read as a mouth), the page opening by itself (the world
moves), their words in the row (a saved card in the bubble). Held by `save-link`, `first-day`,
`kept-bubble`, `onboarding-intro-skip`.

### Law 12, again: years of notes, brought in with one press (2026-12-29)

A new person's two saves rarely relate, and their years of notes to themselves sit in KakaoTalk and
Apple Notes. One paste was one save, a whole chat export came in as one block with its dates and
names, and **a chat with somebody else came in with everything they had said**.
- **What is plainly several is shown as several** (`many-notes.ts`, rules in code, on the device). In
  doubt it is one: a poem, a lyric, a letter, an essay and a recipe have blank lines too.
- **Other people's words stay out.** Two names in a chat: nothing is offered and it says why. No
  "which one are you?": the same page would then hold the other's half. One name that is not theirs is
  asked about first, because a mother nobody answered is one name too.
- **A light beside it says it comes in** (`BringNotes`). Six drawn at 390 and 1000: filled cards (a
  card is a saved thing), hairlines with faded words (did not say they could be pressed), one at a
  time (a press for every note), by month (most sources give no date), two columns (no order to read
  in), and the light, kept. Passwords and numbers begin unlit. Never how many.
- **Thirty in is one act**: one line while they come, one light, one thought. The two likeliest to
  meet are sent last, so that thought is about a pair of their own.
- Two brought in may meet although they came in one minute: they were not written in one sitting. One
  brought in and one written here in the same half hour still may not.
Held by `many-notes`, `day-one-import`, `day-one-import-queue`, `week-outbox`, `brought-together.db`,
`save-link`. **Still open:** a day over each note is not kept as its date (`data-model.md`).

## No word lost (2026-12-29)

No founder words. An independent review read the day's releases for ways a person's words could go.

**Law 1 and Law 2, a late answer acted on whatever was open.** A note can be left while its save is
going, and the answer then closed the next note, stopped its letters being held on the device, or
put its words in the first note's draft. **The class: what comes back after a wait belongs to what
was sent. It may touch the page only if the page is still the one that sent it.** Every wait in
`SavesOverlay` asks that now; whoever is open, an edit that was not saved is marked, and found.
Held by `late-answers`.

**Law 2, "saved" with nobody told it was not.** An edit saved with no network, then changed on
another device, stopped waiting, said nothing, and went at sign-out. It is held as one that needs a
look, sign-out leaves it, and home says so in the bubble that already spoke for a save that did not
go; the press opens that note with both versions. REPLACES the silent end of `send`. An edit that
becomes a new inspiration in a companion's own place is sent too: the outbox went out for the
signed-in profile alone. Held by `note-recovery`, `home-capture-recovery`.

**Law 1, "Your words are in a new one" with no words, and a photo gone.** A photo waiting in a chat
deleted elsewhere goes to the new chat if this page still holds it; if not, the chat says it could
not come. Opening such a chat says where the words went. In the pictures "New chat" also lay under
"Past chats" once that line took two rows, and could not be pressed: the line stands under it.
Held by `chat-composer-attachments`, `chat-outbox`; the two rows by the pictures only.

**Law 2, words thrown away for a picture of them.** Word, Excel and PowerPoint copy both. Real words
go in as words; a picture copied from a page, with its address or its name beside it, is still a
picture. One rule for every field (`lib/pasted`). Held by `pasted`, `read-clipboard`, `compose-page`,
`home-drop`.

**Law 2, letters typed while home loads.** With unfinished words already there they were dropped;
they go on a new line after them. Held by `keyboard-in-the-press`, `home-capture-recovery`.

**Look next** at a file picked while its page is being replaced (it lands on the newer page), and at
any screen that waits for an answer and can be left before it comes.

### Law 1, again: "not sent" is said of a try that failed, and "saved" once it is so (2026-12-30)

Back online home said "Not sent yet. It will send itself." for the second and a half in which everything
was arriving, and never that it was in, because the line that waited had gone after four seconds. **The
class: what a wait says is what is so.** "Not sent yet" needs a try that failed with a network there
(`outboxFailing`, asked by home, its bar and a list's page); until then what it said stays, and after two
and a half seconds it says that it is sending. When all of it is in, "What was waiting is saved." is said
once, in the bubble that said it waits, or over the bar where they had pressed on.

Ten pictures at once were met with three lights and no word that they were in. The bubble says that they
are being brought in, and "Saved" once the last is; pressed past, the bar says both. The reading after it
is still drawn, not printed. Held by `home-capture-recovery`, `day-one-import`.

### Law 1, again: what the page says is over must be over (2026-12-29)

A reviewer read the parts nobody had. Six places said a thing was done, or
said nothing, while something else was true.

- **A talk's note.** A line saved with no signal waited with its own copy of
  the whole note, and went last, over the newest words. Now one text is kept
  and only that is sent (`lib/talk-notes`); a line waits as its own words and
  is found again where it stands. A late answer never wipes what was typed. It
  goes from any page, so it says "It will send itself" again.
- **The server keeps whatever text arrives last.** Another device's lines are
  read first and put with these. (Two devices within the same ten seconds:
  closed by the next entry.)
- **Sign out with no network** cleared the page and left the session good. It
  is owed now (`lib/sign-out-owed`): ended before anybody is asked for, and it
  never ends a new session or holds the door shut.
- **What stays on the device** is one list (`ON_THIS_DEVICE`). A kind of key
  nobody has decided on fails `device-keys.test.ts`.
- **"Make it private" still waiting at sign-out** is tried once more, then said
  in one sentence, with stay or go on. Nothing else that waits stands in the way.
- **"Only the organizer sees this"** was said of a dead network. Who somebody is
  may be said only from the server's own answer.

Where to look next: any `catch` that sets a state about the PERSON (not a
member, not found, signed out) without reading what the failure was; and
anything sent later that carries a copy of more than it is about.

### Law 1 and Law 2, again: a seat, a note and a share that went without a word (2026-12-29)

No founder words. A second independent review proved six faults, each with a
failing test. In all of them something of the person's was gone, and nothing on
the page had said it would be.

- **Law 1, one press on Google and the seat was gone.** An address used at
  password sign-up is proven by nobody, so when Google or Apple proved it, the
  account was made safe by emptying it: seat, public saves, password, sessions.
  A student who had signed up inside KakaoTalk did that to themselves. The
  protection stands whole. What changed is that it asks first: one page,
  `/login/password`, one act, the password typed once, and nothing is lost.
  Whoever does not know it is told in a sentence what happens, before it does.
  From the KakaoTalk page a password student is sent to the e-mail form and
  told so, since pressing Google was a habit. Held by
  `auth-password-first.db`, `password-first`, `home-screen`.
- **Law 2, a talk taken off the schedule took the notes in it.** They were in
  the database and reachable from nowhere. The talk now stays for whoever wrote
  in it, and for nobody else; the organizer is answered the same either way, so
  they do not learn that somebody wrote. A save pressed while it stood goes in.
  Held by `talk-off-schedule.db`, `week-page`.
- **Law 2, a share was taken out of storage as it was drawn.** A reload, or a
  second share, and the first was gone. It stays until it is saved or put
  away, one at a time, and says when another waits. REPLACES "ten minutes, so
  that nothing is met later as a surprise": it is still that before anybody is
  signed in. Held by `share-lands-in-notepad`, `share-pictures`, `share-worker`.
- **Law 1, a page left open told yesterday's truth.** Home and the week read
  the talks once, so an afternoon's save went under a morning's talk; the talks
  page stood on a talk that was over. Both look again on coming back. Nothing
  moves under a finger: a change that arrives after a touch waits for the
  person's next turn, and somebody writing is left where they are. Held by
  `seat-again`, `week-page`, `cohort-place`.
- **Law 1, "only a picture, a link or words", said to words.** They were too
  long, and it says that. Held by `share-door.db`.

**The class: something is removed, and the only one who could object is not
asked.** Where to look next: every `delete` and every `ON DELETE` that one
person's act can set off in another person's things; and anything read once
when a page opens and used hours later.
## What is theirs (2026-12-29)

No founder words. An independent review read the cohort evening, Trash and the export.

**The boundary: "Nothing about a person reaches another person unless they chose to share that exact
thing."** A pod's step is read by every podmate, and its writer was given the private answer under each
inspiration, the words read in its picture, its transcript and its page. **The class: a sentence others
read may be made only from what others are shown.** One function says what a cohort shows
(`lib/cohort-shown`), the page and the writer both read it, and a word hidden in every private column is
looked for in every answer. A private answer had also moved whose name was offered. Steps stored
before are served to nobody. Held by `cohort-shown`, `cohort-shown-scope`.

**Law 2, a choice forgotten.** Left out of memory, deleted and brought back, it was in memory again and
read again. What comes back comes back as it was; only its place in a cohort is theirs to choose
again. And a yes both had said, taken back, told the other: once both said it, it stands. Held by
`inspirations-deleted`, `meetings`, `cohort-place`.

**Law 2, "everything" that was not.** The export refused anyone past about 700, and left out what WAKA
said and what they answered. It comes in parts now, and every table is in it or named with why not.
Trash stopped at two hundred and did not say so: it goes on. Held by `export`, `profile-export`,
`whole-export`, `settings-one-frame`.

**Names or hues, never a count, for whoever organizes too.** "2 suggested, 1 answered" beside six names is
about somebody. No figure about fewer than five, and figures that add up are shown together or not at
all. Held by `organizer-totals`.

**Look next** at any new table, model call or total: each now fails a test until somebody says whose it is
and who reads it. And at `cohort-shown`'s list when an inspiration gets a new column.

### Law 1, again: whose it is, and what it was begun from (2026-12-29)

Everything the app sends later by itself is sent into a place that may have
changed: another device wrote there, or another person signed in.

- **A text says what it was begun from.** `PUT /notes/moment/:id` takes `was`.
  Where the server holds another text it writes nothing and answers with what
  it holds; the phone puts the two together and sends again. Two tabs the same:
  a tab whose words were written over puts them back.
- **What is sent says whose it is.** `?as=<profile id>` is one check in
  `middleware.ts`, asked on every signed-in route. Another person's session
  answers `another_account`, and what waited goes on waiting for its writer.
- **"There is no such thing" is not "it was deleted".** To another person's
  session everything of the first is 404. An edit became a new inspiration and
  a message moved to a new chat on that word alone. The server is asked who is
  here before anything is taken for deleted (`lib/whose-session`).
- **A deleted account** left waiting recordings in the browser's database, and
  its agents' drafts. Every database is in one list (`DEVICE_STORES`), read
  against the source by `device-keys.test.ts`.
- **Made private in one tab**, the other went on saying public. Every tab is
  told what became of a press.
- **Law 4:** the door said it could not connect, and the way in that was
  pressed said it again under itself. One place says it.

Where to look next: any write with no `was` where two devices can hold the same
thing open (a principle's words has its revision; a name has nothing); and any
404 that is read as "deleted".

### Law 1, again: a picture of home is home (2026-12-29)

> "I want a way to take a screenshot of this view and basically I want it to be exactly
> the same thing as what I'm like seeing basically here but just remove the bottom thought
> remove the settings icon and the bottom bar I don't know what the best way to put that
> capture experience is"

There was a way to share a top of mind: a drawn card, with its own night, its own bubble and
its own WAKA, each measured off home once and each a little off since. It claimed to look like
home and did not, so they cut screenshots by hand. **A second drawing of a thing drifts from
it. Draw the thing.** The card is gone; a save's and a principle's stay.
- **The same `draw`, on larger paper** (`SimApi.still`), at the moment on screen, eyes open. The
  bubble is painted from what the browser computed for it, its words where the browser put them.
- **No sheet.** Pressed, the corner, the bar, the dots and the bubble's row step away, and what is
  left is the picture: the file itself lies where it was taken. "<" or Escape brings them back. A
  desk window goes dark round what the picture holds.
- **The way in is the end of the thought's own row.** Eight drawn at 390 and 1000: the empty corner
  and a mark under the gear (about the app, not the thought), beside the dots (gone when there are
  none), the bubble's top corner (on its name), a word under the dots (home says one thing), beside
  WAKA (something it holds), the line's own page (kept as well, under its ⋯: the same picture), and
  the row. It comes and goes with the thought, and leaves with the row when it is pressed.
- **It keeps all of a long thought**, which home may cut: WAKA stands lower, then the words come down.
- Nothing is added to it, nothing is sent anywhere, and nothing says it was shared.

Held by `picture-of-home`, `share-sheet`, `way-out`, `nav-system`, `dismissal-ledger`. **Look next**
at the two cards that are still drawings (`principle-artifact`, `pair-card`): their WAKA is a second
one too. And at anything that says "exactly as on home" in a comment.

### Law 5, on the admin program console (2026-12-29)

The program console held four different jobs on one long scroll — setup (link,
talks, shared lists), the evening round of meetings, forming pods, and reading
numbers — with buttons that hid live, irreversible effects and a whole-schedule
form where reading and editing were the same screen. It is now one short hub
per program (join link plus six doors; never reading pod proposals on the hub)
with one focused page behind each door: read-first talks list, single-talk
editor with per-talk drafts and re-read-before-save, two-press confirmations on
irreversible acts, a three-step pods queue with read-first cards, single-line
consent summary on Who joined, and read-only grouped Numbers. `/admin` and
`/cohort-console` are each named by what they do and share one per-program
draft key (`cohort:<id>`). Held by `cohort-console`, `talk-recording`,
`broadcast-lists`, and `week-page-calm`.

### Law 1, before there is a screen: what is not said can be read too (2026-12-29)

Two people are asked the same question apart. The page that says "they have not answered yet",
the notice that comes when they do, the list that moves up, the proposal that disappears an hour
after the other's no: each says what we promised nobody is told. **A silence that looks different
is an answer.** So the ground for people who find each other holds one rule in one place: what the
others did changes nothing that is sent to me until what I gave has been met.
- A no, a yes alone, silence, turning off and an ended proposal are the same bytes, and the
  closing day is set when it opens, for everybody.
- Leaving, blocking, reporting and erasing end a talk of two in one way.
- A notice is written only for what its reader could already see, from fixed sentences.
- A link that is wrong, old, turned off or full answers in one way.

Read again by somebody else the same day, it was still broken in four places nobody had asked about:
WAKA's own turn came at the moment one of them opened the talk; a colour could be worked out from
a list of people; a block closed a link only to those outside; and an erased account lost its line but
kept its name. **What moves because somebody looked is an answer too.** The other way round, silence must not
be a way to hide: abuse written just before leaving can be reported for a week.

Held by `people.db.test`, `people-notices.db.test`, `people-isolation.test`. **Look next** at any
screen that will wait on somebody else: a spinner, a "sent" or an order can say it as well.

### Law 2, again: what WAKA brings can be put away (2026-12-29)

Founder, at a new chat with WAKA's line, "다른 생각" and three questions: "how to
clear this convo". A new chat always opens on something WAKA brings, and the
only way past it was another one. The class: a thing WAKA puts in front of the
person with no way to have nothing. Now "빈 대화로 시작" / "Start empty" stands
beside "다른 생각" wherever a line's chat is unsaid, and alone when there is no
other line. It opens the empty page that was already there: no line, no
questions, and what is written is no answer to it. It leaves while words or a
picture stand in the field, so no press can put those away; words left unsent in
another chat stay there; and the next new chat begins on a line again. **Held by**
`chat-back-to-past-chats`, `chat-from-line`. **Look next** at the day's sitting and
at home's bubble: each can be passed, neither says how to have it quiet.

### Law 1, again: a light is a claim, so it is never made falsely (2026-12-29)

Found by drawing two of their own side by side: "둘 다 ‘아직’에서 멈췄어요" stood
under two inspirations that both say 아직, and nothing was lit. 아직 was on the
list of words any two share, and a verb under two endings was two words. Counting
thirty invented pairs found worse: eight of twenty Korean pairs lit something
false (있었다 in both, an apple and an apology, 사이 in 사이다).

The class: what is lit says "this is where they meet". Held by: a small word is
lit only when the line is about it (quoted, or standing alone in it); a verb is
one word under its endings (`shared-verbs.ts`); one spelling that is two words, a
word of any day and a particle never are. Thirty pairs, none lit falsely
(`test/fixtures/shared-words-pairs.ts`): a new false light is added there first.

And "다른 메모 옆에 놓기" (the founder): one stays, another they are already
written about with comes beside it. WHICH LEADS: this one, and the next question
is the first thing behind the ⋯. Law 12: another of their own is brought in one
press, and a question asks them to go on. When there is no other, the question is
the row, so going through them ends in it. One row, never two (Law 4). The one
that stays is never drawn again and never pushed under the fold (Law 6): beside a
photo at 320 it was, so on a short phone the photo, not their words, gives way.

### Law 1, again: near is not alike (2026-12-29)

No complaint; from two organizers' talk about how to find somebody's people.
One rule said only those on the same bus, another said the bus is no reason.
**The class: a fact about where somebody is must not pass for a fact about who
they are.** What two people share decides who is suggested, at a floor no place
can lift. Being about to be in one place only settles which of nearly equal
ones comes first. A chance to meet is said only while it is true: ahead of now,
on the schedule, both still in it, and no evening where the schedule fills it
or the week is over. Held by `meeting-round`, `cohort-groupings.db`.

**Look next** at whatever shows a match: the chance says where the other one
will be, and nobody has been asked about that.

### Law 1, for a clock: the first in the list is not an answer (2026-12-29)

Found by building it. With two tours on at once, three clocks each took one by
its place in the schedule: the web's, the share button's and the week's reading.
A save made at one was filed under the other, and nobody was told. **The class:
where two things could be true, picking one is making it up.** Their own word
settles it; without it there is none, and WAKA asks while the tour is on, once.
The same hour given to two talks for everybody is nobody's either. Held by
`moment-clock`, `week-moment`, `cohort-groupings.db`, `grouping-ask`.

**Look next** at every `find` over the schedule, and at a save already filed:
saying the tour later corrects what the week reads, not a save made public
under no talk meanwhile.

### Law 2, again: the line went before it was enjoyed (2026-12-29)

> *"i really liked these but they're gone already omg why switched so fast?"*

**The world moved and they had not moved it.** The clock ran from when a line was WRITTEN, not from when it was
met; any answer about anything asked for a new reading; and the turns that ended "the same sentence for a
month" gave a line one day. **The class: a clock that counts from the machine's act and not from theirs.** The
first line now stands three days of being opened, the newer one waits a dot behind, and a day begins at four
in the morning. Held by `first-line-stands`, `held-lead`, `earlier-statement.db`.

**Look next** at anything that ages from when it was made (the late thought about an inspiration, an old question).

### Law 2, the other half: what goes must be somewhere (2026-12-29)

> *"i also think its valuable to show uer how their top of mind evolved over time"*
> *"since im sad to lsoe history like this too"*
> *"seeing progress of it evolving via certain inspirations being saved"*

**Fading never deletes, yet to them it had.** Every line was kept and none could be reached. **The class: kept
where only the machine can see it.** What was on their mind before now has a page, one press from the line home
says: a thought, what they saved after it, the thought it became. Only what is stored is said, so nothing stands
between two thoughts when nothing was saved between them. Held by `past-thoughts.db`, `past-thoughts.test`.

**Look next** at old wordings of a principle, and at questions that were answered.

### Law 4, again: nothing is drawn (2026-12-29)

Founder, of the figures of words and lines on an opened inspiration and under a
chat reply: "also too many things dont generate a good image to view sinpirations
so lets just remove that functionality?" *Law 4, everything earns its place, and Law
12: it gave less to think with than the sentence it stood over.* REPLACES the three
entries of 2026-12-28 on drawings ("visualize that inspiration", "help me visualize my
thoughts", "one figure, one light, three words") and "그림으로 그려 볼게요." of the same day.

**The class: a second telling of one thing, put in front of the first, that most of the
time cannot be made well.** It cost a wait on every opening, held the close inspirations
back, and moved what they were reading. An opened inspiration now shows WAKA's thought,
the question under it and the close ones together, at once, where they stood when there
was no drawing; with nothing to say it says nothing and waits for nothing. A reply ends in
its next questions. Asked "그려 줘", WAKA says it cannot and says it in words.
**What stays:** what was drawn, in the export and in erasure; a chat begun on a drawing;
their own photos, link previews and small pictures, which were never this.
Held by `became-beside-words`, `saved-moment-payoff`, `drawings-gone.db` and
`conversation-asks-for-picture`.

**Look next** at anything else that stands in place of a sentence, or that a page waits
for before it says what it already knows.

### Law 1, again: the file a phone really hands over (2026-12-29)

Found by reading what KakaoTalk exports: a chat that holds photos comes out as a
.zip, and "파일 고르기" said "나와의 채팅" and would not take it. A file of a kind
nothing takes ended the press in silence too.

**The class: a door that names a thing and refuses the shape it comes in.** The words
in a zip are now taken out on the device and shown before Save, as a plain file's are.
Photos in it stay out and the page says so. A chat with somebody else in it stays out,
also when it is split so that each part holds one of them alone. A zip that is locked,
holds a zip, has a name that climbs out of its folder, or unpacks past what one file
may be is turned away in one sentence, by what comes out of it and never by what it
says of itself. **Held by** `zip-words`.

**Look next** at what each other row in Settings names, and whether that is what the
other app gives.

### Law 1, again: a round says why somebody may be left out (2026-12-29)

Found on the console: when one or two pairs came out of a round, it said "New pairs
suggested", as if the class had been matched, and the organizer could not know why
most were not. It now says that some may be left out and the reason: only people who
share something public and were not paired before are paired. No number, because the
server gives none when fewer than five people are in the round or left out of it. **The class: a result told without its size or its
cause.** **Held by** `cohort-console`.

### Law 5, inside the installed app (2026-12-29)

Found by asking, of every place the web asks its browser for something, what answers it inside the app.
Some did not answer and said nothing: a download went nowhere, "take a photo" opened the files on
Android, an invitation opened the browser where nobody was signed in, a signed-in person in a tunnel
met the door, a white page came first. The class: **a press whose other half is the browser's**. What
leaves the app now goes by the phone's own sheet, and a door the app does not have is not drawn.

The phone's question about notifications is asked once in a life, so it waits for something to be
about: somebody to hear from. WAKA says in one line what will be told, the press brings the question,
any no is the last, and Settings keeps the way.

Held by `app-hands-over`, `app-opened-offline`, `native-navigation`, `notices`, `native-notices` and the
mobile workspace's `shell`. **Look next** at anything new that calls `window.open`, `download`, `navigator.share`
or `location.origin`; and at sharing INTO WAKA from another app, which the installed app cannot do yet.

### Law 6, on staying signed in: thirty days of what (2026-12-29)

They did nothing, and were put out. A session ended thirty days after signing in, however often WAKA was opened. A student who
joined on January's first evening and came every day met the first screen a stranger meets in
February. **The class: a clock that runs from when something began, over a person who is using
it.** Now thirty days from the last use, 180 at the longest, moved at most once a day on the
first thing WAKA asks when it opens; the cookie and the row move together, and signing out, a new
password and deleting the account end one that was moved as they always did. What was given an
end of its own keeps it: a connected tool, a first visit. When it does end, the sign-in page
says "로그인이 풀렸어요" and the first screen is for strangers again. **Held by**
`stay-signed-in.db`, `session-ended-says-so`. **Look next** at the app on a phone, which still
opens on the first screen when its session ends, and at the other clocks that run from a
beginning (a join link, a waiting password sign-up).

### Law 12, again: an answer can be one press (2026-12-29)

> *"user should be able to react to these top of minds"*
> *"i want them to be able to react via emoji somehow"*
> *"so reacting is so easy"*

**WAKA said something about them every day, and to answer they had to open a page and find words.** Everything
between "that is so me" and a sentence typed in a chat was lost. **The class: a statement whose only answers
cost more than what they feel.** Five emoji stand under WAKA where there was only dark, one press each, and the
same press takes it back. Six ways were drawn; the others hid them behind a hold, a mark or a menu.

- **Each one changes something, and WAKA says what in the same breath.** 💓 stays days longer, 😳 is a yes the
  next writer reads, 🔥 turns the row into one small thing to do, 🤔 goes and comes back once, 🙅 is never said
  again. One that would do nothing is not offered. A promise that could not be kept was reworded: "the next
  thought goes on from here" became "I'll look at this when I write the next one".
- **No second rule.** The yes and the no are the ones there were, so everything that reads them already knows.
- **Taking it back takes all of it back**, on every device. The line does not move until they leave.
- No counts, no history of presses, nothing asked why.

Held by `line-reactions.db`, `line-reactions.test`, `line-reactions-home`. **Look next** at what else is said
to them with no light answer: a reply in a chat, what WAKA says of an inspiration just saved.

### Law 12, in the first minute: it did not say it had heard (2026-12-29)

Found by walking a new person's first minute with a clock, not by a complaint. **They wrote the first true
thing, and WAKA said "저장했어요" for nine seconds and then asked for another.** The one thing they were
waiting to know, did it hear me, was answered with a word any form says. **The class: a moment of theirs
answered with a receipt.**

- **Their sentence is lit over WAKA as they wrote it, once**, and the bubble answers in WAKA's words: "잘 들었어요.
  여기 넣어 둘게요." First three only. A first build also quoted the end of it in the bubble, the same words twice a
  centimetre apart, with sixty lines of rule to pick a good end. *"instead of rereading what I say…"* and *"1번이랑 2번
  똑같은데?"* had already refused that: **showing the words is the proof; repeating them is an echo.**
- **Pain is never shown back**: "저장했어요" and no more, where the words are ones we know. Worn out or not living,
  said plainly or perhaps, is read from the one list the chat reads (`weary-words.ts`).
- **And nothing found is not said, to anybody.** "이런 건 처음이네요. 이어지는 게 생기면 알려 줄게요." met 181 of
  184 invented painful lines, because it fits anything. No list closes that, so the line is gone: with no thought,
  "저장했어요", and the bubble settles. **The class: a cheerful line said because there was nothing to say.**
- **Where it went was named once**, over a mark in the bar. The place is its word since 2026-12-30, so nothing is named.
- **The next day home opens on the thought that landed overnight, and with none on their line**, once, with the
  way to it. It used to ask them for photos. Their top of mind, once there is one, still comes first.
- **Inside another app the browser is the way to an account.** The page held them there for answers it had
  not kept since 2026-12-14. **The class: a guard that outlived what it guarded.**

Held by `own-words.test`, `last-words-home`, `in-app-browser`. **Look next** at a photo and a recording, which
still get a line about themselves and nothing of what is in them, and at other comments that say "or it is lost".

### Law 12, again: nothing of theirs is lit for them (2026-12-29)

The film of a season chose six of their lines by rules and played them. Of 150 invented lines that hurt or
name a friend, 131 got through, most in words no list will ever hold. The class: **a rule deciding what of
somebody's is fit to be seen.** Rules may leave out what is plainly dark; the person lights the rest, one
press each, and nothing is lit when they come. Held by `season-film` and `season-film-page`. **Look next**
at anything of theirs that is shown large, or offered for sending, before they touched it.

### The world never moves, again: the film's own page (2026-12-29)

Found by looking at two pictures of one page, playing and over: when the film ended, the words under it
came in and the picture shrank to make way. The class: **a thing that arrives and takes its place from
what was already being looked at.** Its place is kept from the start now, empty. On a phone on its side
the words stand beside the film.

Held by `season-film` and `season-film-page` for the words; the places by looking. **Look next** at any
row that appears when something finishes: a saved line, an answer, a loaded photo.

### Law 3, at its gravest: it argued with "다 끝내고 싶어" (2026-12-30)

**The class: a clever reply where only listening was wanted.** Words that may mean the exam and may mean
being alive were met as any short message is: with a thought to argue with, or a save.

- **When it is not known which, ask which.** One gentle question. Never a guess, in either direction.
- **A list hears only what is on it.** So the writer is told too, and may set the job aside on its own ear.
- **Saved is said.** The bubble after a save, themes, openings and the game are quiet over the same words.
- **The one turn that never ends in "try again".** If no writer answers, WAKA says the plain words itself.

Held by `weary-words.test`, `save-reactions.db`, `inspirations-pair.db`, `automatic-support.db`,
`conversation-replies.db`. **Look next** at lines already standing on home when such words are saved.

**And after a save (2026-12-29).** "Saved" alone over "죽고 싶어" was quiet and also left them with nothing.
Under it there is now one row, and behind the row a page with two calls and what each is for.
**It is somewhere to go, never something that comes:** no popup, no question about them, one press to leave,
and nowhere is it written that it was shown. Only where the words are plain; where they may mean the exam it is
only "Saved". Two others were drawn and lost: one number large (it shouted, and hid the other), and the calls in
WAKA's bubble (no room to say which is for what). In English no number is guessed. Held by `kept-bubble`.

### Law 1, and the picture with their own words (2026-12-29)

The founder: "when taking capture to share boradly, i want to help user 꾸며 their image to insert
actual phases from their inspirations", and "WAKA arranges, I drag".

Eight ways were drawn and tried on a white beach, a face in the middle, two words, a long line, English,
three short inspirations and no photo at all. **What stands:** WAKA comes up inside their own photo holding
one line of theirs, and the photo turns to night round its light; WAKA is dragged. With no photo it is home,
with up to three lines in WAKA's light. **What lost, and why:** shaking the phone (a permission asked first), picking two for WAKA to
find a third (homework, and nothing to find among three), dragging a light about to find the words (the
best to do, the worst to look at), WAKA bringing them one at a time (a wait, the second time), a friend
choosing (nobody shy sends it), more lines on the photo (the eye goes to two places).

**The class: a photo is not paper.** Words laid on a pale sky could not be read and looked like any other
app's. However light a photo is, it comes down to the same dark and WAKA is the light in it.

**Never:** a sentence cut short; somebody else's words without their name; words beside a link, which may be
the page's; a line WAKA wrote; a picture that is itself a page or a chat. Held by `phrase-picture` and
`picture-of-home`. **Look next** at a photo that is a chat whose words were not read: it is offered as a photo.

**WAKA never picks (the next round, 2026-12-29).** The first one stood at one press, with a line WAKA chose.
A reviewer wrote a hundred and fifty lines, and most of the hard ones went through the words the server
matches: "성추행 당했다" could have been held up by a smiling WAKA, before anybody asked. **The class: a list of
words cannot make a smile safe, only the person can.** So nothing of theirs is drawn before they press it: the
newest lines stand in rows, in the order they were saved, with no WAKA and no light on any; the line pressed is
the one, in the photo it was saved with or with none. Other words, one more line and a photo go back to the
rows. It costs one press. Held by `picture-of-home`. **Look next** at every place WAKA says or shows a line of
theirs on its own to somebody else.

**Nothing of pain on a sign (the same day).** WAKA's face does not change with what it holds, so "죽고 싶다"
held up would be WAKA making light of it. An inspiration that speaks anywhere of wanting out, an illness, a
loss, or somebody by name gives this picture no line, first or later, and not its photo either. With nothing
left there is no button. The server reads all of the inspiration and says so when it is opened
(`fit-to-show.ts`); unsaid is no. "배고파 죽겠다" and "웃겨 죽는 줄" stay. **What it cannot do:** it matches
words, so a pain said in others gets through, and so does a photo whose words have not been read yet. The
rows are pressed by them, and the line stands whole and large before Send, for that reason. WAKA comes up in a corner of the foot where the
middle is plainly busier, as with a face low in the photo.

**A wake is not a card (the same day).** Found by a review that ran 184 invented lines through what is live,
not said by the founder. *Law 12's other side: a thought to argue with is WAKA at its best, and over somebody's
death it is WAKA at its worst.* **The class: a list of words stood where understanding was needed.** The calls
that already read an inspiration now say whether it speaks of a death, an illness, harm, or a wound still open;
yes, and WAKA is quiet and never brings it up. A game lays its own cards and takes only what was judged clear; a picture's line and a film's are pressed by them, and only a yes is left out. A reply does not bring one into a talk of something else. Two inspirations that
share only a person are no pair. Home is not quieter for anything else. Held by `tender.db`,
`tender-everywhere.db`, `tender-in-reading.db` and `tender-words`. **Look next** at what no reading ever picks:
saved before this and never read again, it stays not judged. A second review found the other half: a yes that
deleted what they had typed and pressed, and a check of the evidence that put it back under a pattern. **A
judgement of WAKA's is never a reason to lose their words, and a thing let go is let go by every writer, not by
the one that was looked at** (`tender-yes-and-no.db`).

### Law 12, again: what stands for them is picked by them (2026-12-29)

The founder: "자랑 가능이 젤 중요한듯". The film of their season first chose its lines by rule,
and a review put 150 lines of pain or somebody's name to it: 131 went by. A speaker's words, an
answer WAKA had worded and half of a pasted chat went by as theirs. **The class: a rule standing
in for the person where others will see it.** Now nothing is chosen: they are given their own
lines to pick from, and anything that may be somebody else's is not among them. Its first look,
coloured papers and a serif, was refused ("이건 너무 그냥 딴판임.."). **Held by** `report-lines`,
`reports.db`, `fit-to-show`. **Look next** at anywhere WAKA picks words of theirs for a picture.

### "정말 귀엽고 쓰기 재밌고 쉬운 프로덕트를 만들고 싶어" (2026-12-29) · laws 4 and 5

**WAKA was absent exactly when they gave it something.** A save dissolved into the body, a yes got a glow,
a no got nothing, and a press got one of seventeen tricks drawn by lot. **The class: an answer that would
have been the same whatever they had done.** Now the body answers the thing itself.

- **What they give, it takes.** WAKA catches the note or the picture and eats it, and only once the server has
  it. What was not saved is held out to them. It chews exactly as long as the reading takes.
- **One feeling, one answer** (`wakaFeels`): 맞아요, 💓, 😳 and 🔥 are the same yes; 아니에요 and 🙅 the same no.
- **Where it is pressed is where it gives.** Five quick ones roll it over. The seventeen tricks, asked for on
  2026-11-20 so that no two presses were alike, went: chance is not an answer.
- Nothing waits for a move, the next press ends one, and reduced motion holds one still pose.
- **Easy is also easy to put right.** Since Save ends the talking and saves in one press, a misheard word is
  pressed where it stands and the note opens there. The last words still come, and never over what they fixed.
  Where the phone can only record, Save ends that and saves it too. Leaning in is one switch, `WAKA_LISTENS`.

- **Words of pain are held, not eaten.** One rule (`isHard`): no jump, no swallow, no chewing, no light. The
  three lights in the bubble went everywhere WAKA chews; its sentence says it is reading, and hugs its words.

Held by `gesture.test`, `give-to-waka.test`, `waka-attends`, `line-reactions.test`. **Look next** at a chat,
where what they send still goes to nobody's hands.

### 2026-12-29, "이 메모, 지금도 중요해요?" asked it of a death too (found by a reviewer)

**Law 6, nothing moves unless they moved it, for their own words too.** By itself, a month after
it was written, home lifted an inspiration and asked whether it still mattered. It went by age
alone: 184 of 184 invented lines about a death, an illness, abuse and wanting to die were offered.
**The class: WAKA picks up something of theirs, by a rule that cannot know what it says, and puts a
light question to it.** A list of words is a second net and never the first, so the question is
gone: no old inspiration is asked about, whatever it says. What an agent picked and what WAKA reads
are asked as before. One left out earlier still has its way back on its own page, and a chat begun
on the question still opens. **Held by** `home-asks-of-no-old-one`, `inspiration-relevance.db`,
`conversation-opening`. **Look next** at everything else home brings up from the past by itself.

### 2026-12-29, a chat shared from another app was offered with "그냥 저장" (found by a walk)

**Law 6, nothing of somebody else's is taken either.** The import has never taken a chat with another
person's words in it. Shared to WAKA, the same chat stood in the bubble with "그냥 저장" under it, and
through the iPhone's share button it would have been saved unseen. **The class: one rule about whose words
these are, kept at one door of several.** Both doors ask the import's own reader now (`readBrought`), with
no second rule. The bubble says why, in the import's words, and leads to what may come in; the phone says it
in one sentence. Nothing of the chat is written on the device or sent back. A chat only one person wrote in
is asked about first, as the import asks. **What it cannot do:** a picture of a chat is not known for one.
The same day the door stopped reading its address: `?to=cohort` let whoever held the key put something in
front of the program. What comes from outside is private, always.
**The next day a reviewer still got two chats in:** one copied line with somebody's name and the hour on it, and two
messages out of another app. The import takes such a line for a note that quotes a chat, and shows it to the person;
nobody sees it here. So at this door one dated line in another name is enough. "이름: ..." with no hour is still
taken: a recipe is written so. And a hundred sent together all came in, each counted before any was saved.
**Held by** `share-lands-in-notepad`, `share-door.db`. **Look next** at a chat pasted into the open note, and
at what an AI tool sends in: neither asks.

### 2026-12-29, saving with the iPhone's share button was for a program only, and four steps to set up

**Law 1, a way in that somebody cannot finish is not a way in.** Setting it up was: make a key, copy it, open
the Shortcut, paste. It said "connected" as soon as a key existed, so whoever stopped half way was told it
worked and could not go on. And it asked who may see each thing, in the one moment nobody wants a question.
**The class: a state said from what WAKA did, not from what the person has.** Now one press makes the key,
copies it and opens the Shortcut; it is connected when something has come through it; what is shared is
private and nothing is asked. It is for everybody with an account, one row in Settings, 다른 앱에서 가져오기,
drawn only once the Shortcut's link exists. A key that was ended is told to the phone as a sentence.
**Not seen on an iPhone:** the copy and the Shortcut's page opening from the one press. If it does not copy,
the key is shown to copy, and nothing opens over it. **Held by** `share-setup`, `share-door.db`. **Look next**
at the keys in 개발자, and whether one is called connected before anything has used it.

### Law 1, for whoever reads a report: what the page can tell is told (2026-12-29)

A report is read by two people, and one of them may be in it. **A page that shows somebody a report
about themselves has told them who reported them, whatever it leaves out.** So a reader who is one
of the two does not see that report, not even that it is there, and the other reader has it. For the
same reason nobody is named on the page: it is decided on what was said. And a place to meet is
named only where both are already going to be, read against the schedule each time it is shown, so
it never sends somebody to a bus the other has left. **Held by** `people-reports.db.test`,
`admin-reports.test`. **Look next** at any list an organizer reads that can hold the organizer.

### The world never moves, again: a phone somebody else is holding (2026-12-29)

The founder: "와카가 그 컨텍스트 전달 방식의 명함이 되면 좋을 듯". A phone lent for one page is still the
whole of somebody's notes, one swipe away. **The class: a screen that is safe to look at, on a device that
is not safe to hold.** Hiding the ways out is not enough: Back, a reload, a link and a notice each open an
address of their own. So the card stands in front of every address, nothing of theirs is mounted behind
it, and no word that ends it faces the other person. **What it cannot do:** the phone's own way home, and what other
apps show. Which way the words face is asked of the phone only where it answers without a question; one
press on 똑바로 wins over it for good.

Held by `waka-card`, `lies-flat`, `waka-card-absent`. **Look next** at anything else made to be looked at
over somebody's shoulder: the decorated picture before Send, a film playing, a code to scan.

### Law 11, where a rule says no: pain is not bad wording (2026-12-29)

People can write to each other, so some words must not be sent. The proposal did not say
what happens when somebody writes that they themselves want to die. "Change the words and try
again" would be an office answering a person. **Before a rule refuses, ask who it would be refusing.** Their own
pain is sent, whatever else stands beside it, and WAKA tells them alone where help is; only telling
somebody else to hurt themselves is held.

Found by the lead, reading the proposal. Held by `people-held` (both files). **Look next** at every
other place that refuses what somebody wrote: a line, a name, a save that is too long.

The same evening, three more ways it could be told or lost. A third person in a group knows who said
what, so nobody who is or was in the talk reads its report. When that leaves nobody, both are told
that one waits which nobody here may read, and not whose. And **what is promised to go, goes with the
switch off**: the daily clearing ran only while the feature was on, so a lost setting would have
kept everybody's words. **Look next** at any other clearing that asks a feature flag first.

And a stop has to hold everywhere: the program's own meeting round, its pods and the names under a
save had never asked who was blocked or stopped, so WAKA could have handed somebody back to the
person who reported them. **One rule, one place** (`people_apart` in the database), and
`people-apart.test` finds every place that puts one person before another and fails for one that
does not ask. An organizer who tries to seat two such people reads the reason anybody would.

**And after it, home went on (2026-12-29).** Somebody wrote of not wanting to go on, to WAKA or in
a save, and home asked for screenshots, offered "오늘 할 것 하나 고르기" and played "내 얘기 같아요?". That day
and the next it asks for nothing: a thought may stand with nothing under it, and WAKA says that it is here.
Only the server says that it is so, never why, and it stores nothing (`still-days`). **And only where it
was said plainly, by them, here**: a novel about why people live and a job somebody is tired of had
quieted home too, and so had an old talk opened again. **Look next** wherever one word of theirs, read by
a list, changes what a whole surface does: whose word, how sure, how long ago, and how they get out. In that talk no
"저장" stands beside their words. And the other way round, dough is not a death: "반죽은", "호박죽은",
"폭죽은" are read as what they are, and what could be either ("반죽은 듯이") stays pain.
Whatever a talk is opened from (a thought, shown alone or not, a principle, a guess, a sentence about a
save) is asked whether such a save is behind it, also one nobody who writes is handed, and then the talk
starts by hearing it (`wearyBehind`); behind a thing they count as they do for home, theirs and of these two days. A new chat brings no thought those two days: it is empty, WAKA is there.

### Law 1, before a yes: the thing itself (2026-12-29)

Turning on finding people is two short steps. First the card somebody else will see: a colour, one
line, nothing else that they get. Then six sentences at reading size, whole on a phone, with the
one press last. On one page what was agreed to had stood under the button, in small grey rows, off
the screen: **a yes given before it could be read is not a yes.** There is no page for having pressed
it: WAKA says at home that it goes, and goes. The offer at home turns nothing on, and is said once. Two
promises were made smaller, because they were not true: "nobody learns of a no" became "your answer
is shown to nobody", since a talk that never opens can be guessed at; and an older switch that was
left on keeps its row, so taking a yes back never depends on what replaced it. **Look next** at any
sentence that promises what somebody else can work out for themselves, and at any press that stands
above what it agrees to.

### Law 5, for somebody at the door: an answer is said to once (2026-12-29)

Somebody found stands half in at the edge of home, in their colour, and nothing they wrote is read
until "who is it?" is pressed. Then two lines, face to face, mine exactly as they read it and
changeable before the yes. A yes is answered with one sentence and then there is no waiting state
anywhere: a row that says "still waiting" is a way of being told no, every day. "Later" is not again
today and is no answer. The promise is the true one: the answer is shown to nobody. **Look next** at
any row that keeps saying what somebody else has not done.

### Law 1, again: what they pressed is what opens (2026-12-29)

A question pressed under what WAKA said of an inspiration sometimes opened an empty chat. The chat had been
made, with the question in it; home, which writes down where it is a moment after a page settles, was one
drawing behind and wrote the empty one back over it. **The class: what the app notices never writes over what
a person just asked for.** Any press answered inside that moment could be undone so. Held by
`chat-made-stays` and `note-address-history`.

### Law 2, again: a talk goes on, and it ends (2026-12-29)

Walked for five days, a talk with WAKA was pressed and not said, and the day after it nothing was there: the
round Chat opened on WAKA and an empty field, as if they had never spoken.

- **The next day.** With no thought of WAKA's still fresh, Chat asks "어제 하던 얘기, 이어서 할까요?" and nothing
  that was in it is quoted: what it was about is theirs to open. 이어서 is that very chat at its end; 새 얘기 is
  what today brings, and it is not asked again that visit. It comes before a principle, which comes every day.
- **After a hard talk, nothing is asked**, and an older one is not brought instead (`last-talk.ts`). Hard is by their
  words or by WAKA's own: it asked which it is, or gave a number to call. It is in
  지난 대화, where it always was. The words are a second net: nothing is lifted even where they miss.
- **Saves and no thought yet:** WAKA says that it has none, and hands it over.
- **The end.** WAKA does not guess the sentence worth saving. "ㅇㅇ", "몰라" and "그냥 잘래" are passed over, so
  저장 stays by the last thing they said that has something in it, and is still there after good night. One
  저장 on leaving, then choosing the message, was drawn: two presses for one, and one more thing on every chat.
- **The wait.** Three lights said a machine was working. WAKA comes over and leans in by what they just said,
  and the one that stood by its line above is that one: never two.

**The class: nothing of theirs is lifted out before they pressed it**, and a page they came back to knows that
they were here. Held by `talk-goes-on`, `conversations-last.db`, `only-an-answer`. **Look next** at a message
further back than the last: it can no longer be saved from the chat.

### Law 4, among people: whose words these are, and who hears them (2026-12-30)

A talk between people has no boxes. Mine stand right, theirs left, each in its light with a name
over it, so a colour is never the only thing that says who. WAKA sits between them, and the page
says so in every talk, always: **somebody who reads along is said to, not once in the terms.** Its
question comes first, both answers are shown together, and nothing anywhere says who has not
answered, who is writing or who has read. What is refused stays in the field, with where help is
beside it when the words hold pain. What is taken back goes from everybody at once, and in that
moment they are told it is held a week for a report. **Look next** at any page that says something
about somebody who is not there to answer it.

### Law 1, before asking for something: give something first (2026-12-30)

Home's first sentence asked a newcomer for one of theirs before WAKA had shown anything of its own.
So once, before a first save, it offers a secret and then does one of six things with its whole
body, held until it is told to come back, because a phone is turned to a friend after the thing has
happened. **A promise is said only where it is true:** "이건 진짜로 혼자만 봐요" is not said to
somebody in a program, where a save can be shown. It costs nobody a press: the bar writes over it.
**Held by** `secret-home`, `shapes`, `secret-absent`. **Look next** at any line that says who can
see something and was written before programs were.

### What they post is read by somebody else, small and in silence (2026-12-29)

Found by putting the film's last picture in a story, at the size a friend holds it: the line it was all for
was smaller than WAKA, and `waka.im` could not be read. **The class: a picture to post judged at the size it
was made.** Now the line is as large as a story holds and WAKA looks over it, inside what Instagram leaves
free. Two more were found on the way. Large words one after another on black can hurt somebody with
photosensitive epilepsy, so no more than three changes start in a second and nothing goes black between. And
a hand put right above a letter changes it (a dot over 제 is 체), so WAKA's hands look for an empty place.
Held by `film-last-shot`. **Look next** at every other picture they can send, in a story, at arm's length.

### Law 4, again: one door, one name (2026-12-30)

Found by signing up, logging out and logging in: the way in by email was "이메일로 계속하기" on one page
and "다른 방법으로" on the next, over the same field. And the round mark home calls 내 영감 was over
"내 메모" when a chat wore it. **The class: a thing met twice, named for where it stands and not for
what it is.** The email door has one name in both places, and it is the plain one, because a
nearsighted glance looks for the word it pressed last time; "다른 방법으로" is only where several ways
follow. The mark says 내 영감 wherever it is drawn. The card a chat was begun on carries no mark and
is one of them, so it stays 내 메모. **Held by** `signup-way-on`, `chat-thinking-with-saves`.
**Look next** at any mark with words beside it: the same mark, the same words.

### Law 1, again: no reason, no light (2026-12-30)

Two inspirations stood under a thought with one lit word in one of them, "만들던". The other, with
nothing lit, was drawn whole and bright, so what shared nothing was the first thing read. Two faults
in one light. **A word that fits any two things joins none of them**: 만들던, 보여, 해보고 are verbs of
everybody's, and the list that says so for other forms (`shared-verbs`) let these past because it
looked at stems it had built wrongly. They stay lit inside a phrase that says something, as in
손으로 만든. **And light is only ever a reason**: every row under a thought rests at the quiet step, and
nothing but a shared word is bright, so a row that shares nothing cannot win by being plain. A counted thing is lit
with its number, "네 명이면" and never "명이면". **The class: brightness by default.** The two places inspirations are listed under a thought have it now.
**Held by** `shared-words`, `lit-contrast`.

### Law 6, again: the way back stands where it always stands (2026-12-30)

Choosing the line for the picture of home, "<" floated over the last row at 390 and over two of them
at 320: the picture's own bar had been taken away and its button left behind. **The class: a control
kept when the thing that held it went.** The way back is on the foot every page has, the same one,
and the list ends above it with room for the largest text. The same on the page a principle or a
save is shared from: in English at 320 with large text "Share" stood on "<" and "Download image" ran
off the edge; the acts stand beside it now. There "Customize" opened wholly under the foot, so the
press looked as if it did nothing: what it opens is brought into view. **Held by** `picture-of-home`,
`principle-share`.

### Law 10, again: they chose, and it asked them to choose again (2026-12-30)

🔥 puts "오늘 할 것 하나 고르기" under a thought. They pressed it, chose watering a plant, came home, and the row asked
them to choose. Pressed, it began a second talk that knew nothing of the first; the next day it stood there still.
**The class: a control that starts something, and goes on offering to start it.** An offer that was taken says what
came of it and leads there. The row says "오늘은 “화분에 물 주기”", in the words they said it in, and opens that talk; with
nothing chosen yet it goes on with it. It is today's one thing, so for today the thought stands though a newer
one is written, and tomorrow the row is gone, and the 🔥 on the thought is not. No words are claimed for them: a nod, a question or a no is not a choice, and a talk that turned to something hard is
led back to and never quoted as a thing to do. It is read from the talk itself, so
another phone says the same. The row is one line however long they said it: the thought does not move up for it. Two such talks also stood under one name in 지난 대화, our own sentence; each is called by
what they said now. **Held by** `line-reactions-home`, `tried-today`, `line-reactions.db`. **Look next** at every
row that begins a chat: does it know the one it began?

### Law 7, again: the first one could be felt and the others could not (2026-12-30)

"user should be able to react to these top of minds" was built on the first line alone. The one behind it, the early
guess and a pattern said in the first line's place stood in the same bubble with nothing under WAKA, so a hand that
had learned the five looked for them and found dark. **The class: a gesture kept to the place it was asked for.** Every
thought WAKA has of them, said in home's bubble, has the same five in the same place, and what was pressed stays with its thought:
on the dot it stands on, on every phone, after a newer guess, and into the first reading. What WAKA says it will do is
true of each: a guess they love stays its days, one they refuse is not written again, and one that asks keeps its
place behind. What has answers of its own keeps those: "Is this you?", a pattern still forming, a pair to find; and
their own words and principles are theirs, not WAKA's to be felt. **Held by** `line-reactions-home`,
`line-reactions.db`, `tried-today`. **Look next** at what WAKA says of one save when it stands
as a dot: it goes by itself after its days and has no five yet.

### Law 1, for Chat beside a thought: what stands on home can be talked about (2026-12-29)

Home said three thoughts, Chat opened on a small WAKA and an empty field, and the page of the first
thought had only the way back. **The class: a thought that is not of this reading was drawn as one and
treated as none.** Whatever stands on home as theirs opens a chat: a line of an earlier reading on
itself, a pattern on the saves under it. A line with no question written for it has "더 들어보기". One
talked about already goes on in its chat, also after a reload, or it would be new every day. **Never**
on words they put right, on a pattern they said no to, or that day and the next after words of not
going on: WAKA brings nothing then, and is there. **Held by** `any-thought-talks`,
`chat-on-standing-thought.db`. **Look next** at the page of a thought of before, which does not know
its chat after a reload.

### Law 3, again: what they copied goes in with one press (2026-12-30)

Somebody back from another app with a thing copied had to open More to find 붙여 넣기, or know to press and hold.
A line on the empty paper was drawn and refused: the paper says 영감 저장 and nothing else. So a press stands in the
bar **while the paper is empty**, last of the tools, and goes with the first letter; nothing beside it moves. WAKA
looks at the clipboard only when it is pressed. **The mark is a sheet coming off a board**, as phones draw it: the
board with two lines read as a page once it stood without its word. More keeps 붙여 넣기 too, where the mark has its
word. **Look next** at an iPhone, which shows its own 붙여넣기 over it once before it gives the copy.

### Law 7, again: what comes after the "but" (2026-12-30)

Asked whether it is one thing or being alive at all, somebody wrote "everyone thinks it's about my job but
it isn't", and the talk heard "job" and gave tasks again. A named word is not an answer: what other people
take it for is theirs, and where a sentence turns, what comes after decides (`namesTheThing`). Not sure is
not answered, so the talk stays careful. **Look next** wherever a word is looked for in what somebody
wrote: who says it, and does the sentence turn after it.

The same day: home, still for two days, could open on "오늘 저녁 8시에 알람 하나만 맞춰요.", which Korean writes as
a statement. On those days a line that gives them something to do stands aside (`tellsToDo`).

### Every press is answered, again: ten pictures, and not a word (2026-12-30)

January 10 walked line by line by five made-up people. "오늘 찍은 것 열 개를 한 번에 넣어 보세요": the three
lights for pictures coming in had one place, the bubble, and only when nothing else stood in it. By the
second save WAKA's own thought always does, so ten pictures were answered by nothing, for over a minute on a
slow phone. **The class: a state with one place to be said, and that place taken.** The line stays, and the
bar says "가져오는 중이에요…", then "저장했어요". Held by `day-one-import`. The same walk found the bubble of a
week being written drawn as a foot with no sentence over it: the lights are what is said there, in a bubble
their own size.

Found and left to the founder: since 2026-12-29 nothing in WAKA leads to a program's page, where last night's
line, the week, taking a 공개 line back and leaving all are. **Look next** at anything else said only in the bubble.

### A place nothing leads to, and a lit press that led to the worse door (2026-12-30)

Two things January 10's walk had left open. **The class: what the light is on must be what is best for them,
and what WAKA made for somebody must have a way to it.** In KakaoTalk the lit press made an email account, whose
password cannot be reset, and the way to Google was small words over it. Now 브라우저에서 열기 is lit and takes the
invitation along; email is the quiet way. Only KakaoTalk is known to hand a page over, so in other apps email
stays lit. What comes after the press takes the place of the line above it, so the button does not move.
Settings has a row for the program, only for somebody in one. The day after an evening line, home has it one dot
behind the thought, and the next day it is not there; it is still in 내 이번 주.
**Look next** at any other page reached only by an address.

### Law 1, again: nothing found is not nothing saved (2026-12-30)

Found by photographing every screen in order: a word that found nothing was searched, home was visited, and 내 영감
opened on "검색 결과가 없어요." with the whole list gone. **The class: a state that outlives the question it answered.**
A search that found something is still kept, because they come back to go on reading it; one that found nothing is
over when its list is left, in both lists. **Held by** `list-view-state`.

### Law 4, again: one day, one name, and a thing said once (2026-12-30)

The same walk: what was saved today was 오늘 on the thought's own page and 12월 30일 in 그동안 든 생각; a principle in
their own words said 직접 쓴 문장 and, right under it, 직접 쓴 문장은 그대로예요; and what they chose for today opened a
quotation mark that a narrow row cut off before it closed. **The class: a line written without the line beside it.**
**Held by** `past-thoughts`. **Look next** at pictures: one page says 다운로드 and another 이미지 다운로드.

### Law 4, again: one thought is now, in three places (2026-12-30)

Found by photographing every screen in order: home said one thought first, 그동안 든 생각 called another 지금, and
대화 opened on that other one. Home may keep an earlier thought standing; the other two took the newest. **The
class: two places that each work out for themselves what one place decides.** Both ask home's first line now, by its
words; where home says none, nothing is 지금. **Held by** `past-thoughts`. **Look next** at anything that reads the
newest of a list to say what is on their mind.

### Law 1 and the fourth law, a month after a program (found by a walk of a made-up month, 2026-12-29)

A week was saved, everybody flew home, and WAKA had nothing to say of it. And somebody who
saves nothing for a month met one sentence for ever, because no earlier line is older than
thirty days. The class: a thing that is theirs has no way back to them unless they go and look.
Now an older thought comes back when nothing newer holds. And on a program's last evening they
pick one thing of the week, which comes back twice: after five quiet days, and three weeks on. It
waits on the second dot and never opens home. How many is never said, nobody else is told, and
"it's been a while" is not a sentence here.

- **Only what they pressed comes back by itself.** The first drawing lifted one of theirs by a
  rule and asked whether it still moved them, on every one of these days and for anybody at all.
  That is the question home stopped asking the same day (above). WAKA lifts nothing now: it asks
  them to pick, and asks of the pick what became of it. For somebody outside a program it is built
  and off, in code.
- **Its answers stand under WAKA**, as every answer does (`UnderWaka`): the question and their
  own words in the bubble, and what was pressed is taken back by choosing again.
- **Nothing takes a press's place while it is on its way.** Home's return to its first line ran
  out in the middle of one, and the first line flashed up between the two.

**Held by** `brought-back`, `program-month-on`, `earlier-statement`, `top-of-mind-first`.
**Look next** at anything new that makes a bubble taller.

### Law 4, again: what it said yesterday is not news today (2026-12-30)

Found by living twelve quiet days as three students. Four things saved in one sitting are no reading (the founder's
rule, and it stays), so home said one guess on day 1, 2, 5 and 12, word for word. 🤔 said "며칠 뒤에 다시 꺼낼게요" and
the guess stood there the next morning. After 🙅 one sentence stood on both dots. An old line outlived what they had
saved since, a bare pattern stood where a thought should, and the second day opened on the reply to the first save.
**The class: something standing first because nothing had been chosen, not because it was today's.** Now guesses take
turns as lines do, three days each and never again; what WAKA said of each save takes a turn, for no call; and with
nothing left it says so in one light line with one easy thing. **Held by** `guess-turns`, `hunch-bubble`,
`first-line-stands` and `hunches.db`. The ask to bring things in, which
had no end either, has the same three days. **Look next** at a reading of one sentence: once that is put down, a bare
pattern still stands in for it under "top of mind".

### Law 4, again: asking friends one thing is the whole of a group's link (2026-12-30)

The founder asked for "a way to share group chat link to let others join". Drawn eight ways, then three. A name for
the group, an invitation and a first question were three things to read and write. **The class: one act asked for in
several fields.** One line is now all of them: what the maker asks is what the group is about, what the link says,
and the way in, since answering it is coming in. WAKA picks one for somebody with nothing to ask. The bubble holds
its label and words; choosing one and sending the link stand at WAKA's hand, and what is pressed in a talk about a
question, a plan or a day stands under its bubble too. The link stays behind the `#`, so no log has it; the server
is asked for it in a body. Built off, behind `WAKA_PEOPLE`. **Held by** `people-link` and `people.db`.
**Look next** at a preview in a chat app: it cannot show the question, so the question goes in the message.

### What WAKA leaves alone, again: the phone had its own idea of pain (2026-12-30)

Found by walking one line of loss, in words no list knows, through a day with a reader that says yes. It was
left alone everywhere the server decides; but home said it back ("잘 들었어요", their words lit), asked for
screenshots, joined it to another when the reader was down, named it under 비슷한 메모, and opened the next morning
on 어제 "…". **The class: a place that decides from its own words, or before anybody has judged.** Each asks the
server now, and what is not judged is not said; only where it is their first few does "잘 들었어요" stand until the
answer comes. Nothing says why. **Held by** `save-close.db`, `inspirations-pair.db`, `last-words-home`,
`day-one-import`, `own-words`. **Look next** at anything new that quotes them from what the phone holds.

### Every press is answered, again: a word said after ten pictures (2026-12-30)

January 10's walk: two of five said something to WAKA right after ten pictures, and were answered an hour later. The
reply was first in line; the hour was already spent. **The class: an order cannot give what is gone.** The last ten
starts of an hour are now only for somebody looking at the screen: a reply, the week they pressed for, and the line
about the newest inspiration. The hour is no larger. Pictures past fifty are read when it frees.
**Held by** `someone-is-waiting`. **Look next** at a new picture saved past fifty: its line waits on its reading.

### Law 5 and Law 7, again: the bubble is only what is said (2026-12-30)

> *"좋긴 한데 어디서 나온 생각인지 보기랑 공유 저게 액션이 스피치 버블에 갇히는 게 좀 별로인 것 같았어. Maybe the speech
> bubble should just be the speech bubble, and then the reactions and actions towards the speech bubble should be
> separate. Like, I kind of like the bottom reactions, but also I think the emojis are kind of ugly, so maybe let's
> create our own more simple emojis and also decide how to include like share as part of there. I think leading to what
> inspirations led to this should also be a type of one of the actions and the buttons. … Also, make it super clear and
> simple and beautiful so that it doesn't feel like 2 layers of actions are top and bottom with the bottom bar."*
> *"Also, if something is not a top of mind, still label this as like what type of thing it is and still let them react
> to it with the emojis."*

WAKA's sentence shared its bubble with a line, a row and an icon, and what could be done about one thought stood in
three places. **The class: what is said and what is pressed in one box.** Eight ways were drawn on the hard cases; a row
of seven marks over the bar read as a second bar. **The rule, for every bubble of WAKA's, on every page:**

- **In the bubble: what kind of thing it is, and the words. Nothing else.** No line, row or icon. A press on the words
  still goes where the words go.
- **Under WAKA: everything that is pressed**, in one place that never moves (`UnderWaka`). What they felt is curved
  under WAKA like a smile. An answer in words is an outline there, since the dark is where it stands. (What stood at
  WAKA's two hands went the same afternoon: the next entry.)
- **It is not a second bar** because the bar is a straight row of plates and this is a curve with no plates, in WAKA's
  light, quieter than the thought.
- **The faces are WAKA's own** (`Face`), where they were the phone's emoji. Each has its
  word under it, always (it went after two days, and that was wrong: below).
- **Every bubble says its kind in one small line**, by what the code knows: 요즘 드는 생각, 또 드는 생각, 생각해 볼 질문,
  한번 해 볼 것, 저장한 걸 보고 든 생각, 이어진 두 메모, 떠오른 지난 메모, 내 원칙, 짝 맞추기, WAKA가 묻는 것, 가져온 것. A guess is
  still called a guess. Without one: what only reports on the app itself ("Saved", looking, offline, a save that did
  not go), since it is about no thought; the quiet days' "여기 있을게요."; and WAKA's secret, which is not to say what
  it is.
- **In the quiet days** (`still-days`) nothing stands under WAKA: no hands and no faces.

**Judged, and left in the bubble:** the two inspirations a person picks between (`PairToFind`) are what is being asked
about, and the field they correct a sentence in is the sentence. A question has Answer where Share stands: it is to be
answered and not shown. The picture of home keeps the words and WAKA, and none of this.

It replaces the row under the hairline (2026-10-15), the mark on the bubble's corner and the five behind a mark on
small screens (2026-12-29). **Held by** `bubble-spec`, `line-reactions-home`, `home-line-alone`, `picture-of-home`.
**The other kinds have the five faces too** (2026-12-30, the founder: "if something is not a top of mind, still label
this as like what type of thing it is and still let them react to it with the emojis"): what WAKA says of one
inspiration, two that connect, a memo from before, a principle, a question from months ago, last night's line. One
rule came of it: **what WAKA says after a press must be so of that kind.** A memo is not a sentence of WAKA's, so a no
there is only that home does not bring it up again. A principle is one they said yes to, so a no is said plainly, waits
until they have left it, and is undone exactly. **Held by** `react-to-everything-home` and `react-to-everything.db`.
**Look next** at a sentence WAKA says after any other press: whether it is so for every thing it can be pressed on.

### Law 1, again: one act has one name (2026-12-30)

The bar said 영감 저장 and an empty page said 메모 저장하기 for the same press; the page of a chat said 새 대화 and WAKA
asking "이어서 할까요?" said 새 얘기. **The class: a name chosen where it is used, not looked up where it already
stands.** 영감 저장 is beginning one, everywhere; what is already there is still a 메모. **Held by** `saves-rows`,
`talk-goes-on`.

### Law 1, again: a picture is sent or saved, and in those words (2026-12-30)

The picture of home said 다운로드 and 이미지 복사 at a desk and only 공유 on a phone; a principle said 공유 and 이미지
다운로드. **The class: the same act, drawn by each page from what its device can do.** Every picture has 공유 and
이미지 저장 now, on every device; where nothing can be sent, 공유 copies it. **Held by** `picture-of-home`,
`principle-share`, `share-sheet`.

### Law 4, again: a page loaded again is the page that was there (2026-12-30)

A new chat, reloaded or closed by the phone and opened again, was WAKA alone with no words and nothing to press. **The
class: a page whose address says less than it shows.** What it opened on is kept in the tab for an hour, never what they
had pressed to say (`lib/chat-opener.ts`). **Held by** `chat-back-to-past-chats`.

### Law 4, again: a word says what is there, or goes (2026-12-30)

"문장 전체 보기" opened a sentence that was already whole; "아직 확인 중이에요" stood above the memos it was about; "다른
말로 찾기" only put the cursor in the field above it; and the star beside WAKA had no word at all. **The class: words
written for one state and shown in another.** The first says 열기, the second is said only with no memo to show, the
third is gone, and the star has its name, always (as a name and no longer in sight since 2026-12-31: "remove text under the star"). **Held by** `line-page`,
`saves-rows`, `home-navigation`. **Look next** where one label is chosen for several states.

### Law 6, again: words that belong together stay together (2026-12-30)

"꺼내 보여 / 주는 자리가" broke inside one breath with room left on the line, and a light could stop inside a word.
**The class: text cut where a machine counts, not where a person would pause.** The film already knew which small words
lean on which; that one list (`lib/held-words`) is now asked by WAKA's bubble too. A light over a stored quote goes on to
the end of its word. **Held by** `breath-words`, `shared-words`. **Look next** at a principle and a chat's lines, which do
not ask the list yet.

### Law 2 and 6, again: the same thing looks the same, and stands where it stood (2026-12-30)

Page titles came in four styles; "<" was a round door on most pages and a bare mark ten pixels further left in a chat and
on an inspiration's page; the bubble in a chat was narrower than home's and pointed at nobody; and WAKA went back up to
its first line after every answer. **The class: a second drawing of something that had one.** One title, small, quiet and
centred; one "<", its mark in one place on a phone; home's bubble, tail and all, in a chat; and WAKA stands by the newest
of its own words. The months of a list are its dates, not its title, and stay as they are. The words over
the list end where the list ends, and "꾸미기" on a principle's picture stands clear of the fading foot. The round "<" had pushed "Save" past the end of its row on a
narrow phone: seen only by looking, in English, at 320. **Held by** `one-bubble-light`,
`talk-goes-on`, `past-chats-desktop`. **Look next** at a page whose first line is a question.

**The other pages, one by one, beside home's.** The rule had reached them in words and not in place:

- *The week and "is this you?"* (home, Principles, a sitting): what it came from was a long second row of answers on one
  and a mark inside the bubble on the others. It is at WAKA's left hand on all of them, with home's words. The week's
  line says its kind again (내 이번 주, 오늘 하루), which only a reader had heard since 2026-12-28.
- *A line's page and a principle's:* the one thing asked stood against the bar, as a second row over it. It stands with
  the words it is about. Where each press brings another inspiration it keeps its place, under the same thumb.
- *Chat's opening:* its answer wore the page's own quiet grey and a taller box. It is the pill it is everywhere, and one
  failed opening is said once, by WAKA.
- *A small window and a phone on its side:* what stands under a pressed face was 2px over the bar at 320x568 and half
  behind it at 844x390.

**Judged, and left:** a public page already holds a label and words, with its one door at the foot. Past chats is a list
and has no bubble. On the program page WAKA stands beside a question in a card: that is a form with a notice in it, and
nothing there is WAKA's sentence. What only reports ("저장한 게 조금 모이면…", "그 내용을 불러오지 못했어요") has no label, as above.

### Law 5 and Law 7, the same afternoon: a reaction belongs to its thought, and what is seldom pressed is not on show (2026-12-30)

> *"once they have selected one of the reactions, I think the reaction to be like tied to like go to the top right of
> the speech bubble and be gone. … it's okay that it's like a text appears below after they react, but like it should
> disappear after a while … the reactions shouldn't stay there after the user reacted."*
> *"I feel like the text under 공유 and 이 메모에서 is I don't like it that much. Also, I don't like it being so visible at
> all times, because especially when the star for the principles appeared, like we're gonna have to use that right space
> … find a more subtle way to provide these two options. Also, I don't like the term 이 메모에서."*
> *"every time I tap onto character to look at a different message, I do feel like the reaction should kind of animate
> back in and back out, because then it feels so static and not feel like this reaction is tied to this specific top of
> mind or thought that the character is having."*

The faces and the two hands stood still while the thought over them changed, so they read as furniture of the page and
not as something about that thought. **The class: what is about one thing, drawn as if it were about the screen.**

- **WAKA holds the five out for one thought.** They come out of WAKA after its words and go back in before the next's.
- **Pressed, the face goes to that bubble's corner**, round the words and never over them, and the other four go back
  in. It stands there whenever that thought does. Pressed there, it is taken back.
- **WAKA's answer is one short sentence, and it goes by itself.** One that did not arrive stays until it is pressed again.
- **Where a thought came from is behind its label** ("요즘 드는 생각 ›"), and **sending it is on that page**, headed
  "이런 영감에서 나왔어요". Seven ways were drawn. A question has no way to be sent: it is to be answered.
- **WAKA's sides are free**, so the principles' star is back at its right on every screen.

It replaces the lit face among quiet ones and WAKA's two hands, both of that morning. **Held by** `line-reactions`,
`line-reactions-home`, `picture-of-home`, `reading-bubble-text`. **Look next** at the kinds with no faces yet, and at
any row whose words would be the same whatever stood above it.

### Law 12, again: that two are alike is not a thought (2026-12-30)

The founder opened a screenshot they had saved and found the page confusing. WAKA's sentence over it said that it was
"the same worry" as something they wrote before. Nobody in the screenshot worries: it is a cheerful argument, and the
feeling came from the older one. And had it been true, it still left nothing to ask, think or do. **The class: a line
over two that says THAT they meet and not what follows.** Every gate let it through, because each asked whether the
words were in the two and none asked whether the claim was. The short line of a link was even told to say "what the two
hold in common". **The rule:** a feeling is given to an inspiration only if its own words show it, a line over two
leaves something neither holds, and WAKA names what a thing is about, never "this post". **Held by** `borrowed-feeling`.
A line already stored is hidden when it is untrue, not when it is only
thin. **Look next** at chat, whose replies are not held by this check.

### Law 12, for the press: it is answered at once, and it always ends (2026-12-30)

The hello could be pressed in three seconds, and then a dim button stood for five more. Where the
line failed it stood for good, or the same hello came back with nothing said. **The class: a press
that has only a dimmed button to show for it.** What it opens now comes before everything else
(the account page before the app's whole sheet, one language, then home). WAKA hops as it is
pressed, and the lights stand where the press was. It ends in the page, in one reload that brings
the press along, or in a sentence and Try again. A blank page is the same class with no button at
all: a language file that hangs is waited for eight seconds, then WAKA stands in the other one,
and with neither there is one line in both and a press. **Held by** `first-hello`, `dress`,
`one-language`, `words-hang`, `pages-ahead`. **Look next** at every other button that only dims
while something is fetched.

### Law 4, again: WAKA says it is looking only while it is (2026-12-30)

After one save, a hard one, home rested on "I'm looking at how these connect": there was one, and nothing was being read.
With more it said so for days. **The class: a line about work in progress, chosen by what is absent instead of by the
work.** It now says it is looking only while something of theirs is being read, and otherwise "잘 가지고 있을게요." / "I've got
it. It's safe with me.", the same after every save, asking for nothing. **Held by** `home-reading-state`. **Look next** at
any "-고 있어요" that no job stands behind.

### Law 4, again: a question of theirs has one shape, and so has "Is this you?" (2026-12-30)

On a principle's page the question they might ask next was plain words over "답 들어보기"; on a line's, a pair's and an
inspiration's it was the button. And one of the three bubbles that ask "내 얘기 같아요?" had words that opened nothing.
**The class: a shape made for one screen after the others had theirs.** On a page the question is the button. In a bubble
the question is what WAKA says, so the button under it says what a press gives. All three askings open what the sentence
came from. **Held by** `home-navigation`, `home-line-held`, `principle-question-home`. **Look next** at a page with two
lines of words where the others have one.

### Law 4, again: what WAKA reads is for WAKA (2026-12-30)

Founder, of an opened screenshot with the row "사진에서 읽은 글" under it: "못생겼고 헷갈림. 사진에서 가져온 글은
굳이 없어도 되는거 같아 its for waka to read whats in screenshot to capture inspiration". *Law 4, everything earns
its place.* REPLACES the fold of 2026-12-28, the "글을 읽는 중…" before it, and the correcting of those words.

**The class: WAKA's own working put on a person's page.** The picture is what they saved and it already says its
words. They are still read, for WAKA's thoughts, for search and for the row in 내 영감; a correction made before stands.
A recording keeps its row, because nobody can read a recording. Somebody who cannot see the picture hears its words.
**Held by** `pictures-as-saves`, `inspiration-composer`, `image-words-ui`.
**Look next** at the rest of that page, which is being drawn again (`claude/opened-again`): too many kinds of things
in one column, and no telling who is speaking.

### Laws 2 and 4, of an opened inspiration: theirs, the older one, and WAKA saying why (2026-12-30)

Founder, of the same page: "못생겼고 헷갈림". Seven kinds of things stood in one column, WAKA's sentence was cream
words nobody was saying, the older inspiration it was about looked like the list of others under it, and most of what
could be pressed was for adding to something they had come to look at.

**The class: a page to look at, dressed as a page to write on.** From the top now: the day, their thing, a light, the
older one of theirs with its day, and WAKA in its bubble. Under WAKA is the one way on, "더 들어보기", as on
home; the bubble's label opens the similar ones there. New words are never left under what was said of the old. The foot is "<" and ⋯, as on a line's page. Pressing their words writes in them; a picture with none has "한마디 덧붙이기" in
the ⋯, with the photo, the voice and the file, in words. The tools stand there while something is being written, or is
not saved yet, and leave when it is. The picture takes the room the rest does not need: WAKA is in sight on a 664px
phone, a higher picture goes out at its foot, and a press shows it whole. It is never cut through what somebody saved:
only a certain status bar and an empty foot go. Nothing said and nothing near: only theirs, and so for one WAKA leaves alone.
REPLACES the card under a cream line, the list always open, the outline of what they might ask (it goes along into the
talk), a picture that opened large and never said so, and the header and tab bar trims of 2026-11-27.
**Held by** `save-became`, `opened-again`, `picture-trim`, `note-tools-states`.
**Look next** at the writing page's bar on a phone, which still holds five tools before a word is written, and at a
principle's page.

### Law 3, again: help is where they saved, not only on home (2026-12-30)

New words saved on an opened inspiration were answered by the server with a way to somebody who answers, and the page
showed nothing: only home did. **The class: an answer known in one place, for an act there are two of.** Saving there
now gives what home gives: "저장했어요", WAKA beside it, and the one row under it, with no talk, question or similar
ones; under a picture the page goes to it. A read that fails is tried as often as on home. It is there after a save,
and when they come back from the numbers ("<" is back to the inspiration), and not each time it is opened.
Its words, when few, have even lines, as WAKA's do, until a letter is changed.
**Held by** `opened-again`, `kept-bubble`. **Look next** at new words that go by "<" with no Save, where nothing is shown.

### Law 12, once more: a line kept from before is held to it too (2026-12-30)

New lines could no longer give an inspiration a feeling it does not show; the ones already stored went on doing it, on
home, under 그동안 든 생각 and at the head of a talk. **The class: a rule that begins with the next line written, over a page
made of old ones.** They are judged as they are read, on a question the page asks anyway (`lib/untrue-lines.ts`), so no page
waits longer. Nothing is deleted, and a line they said yes to or felt something at is theirs. Nothing
replaces a stored line, so it goes only where one side shows the feeling and the other does not; where neither names it, it is
WAKA's reading of what is shown and stays. The evening's writer is held
to the links' rule, WAKA's first question in a talk to the untrue one, and "그대로 있어요" and "scared of the same thing" are
caught where the line stops there. **Held by** `untrue-lines`, `borrowed-feeling`, `pages-sooner`, `tonight-line`,
`conversation-reply-gates`. **Look next** at WAKA's replies in a talk and at an evening's line already stored.

### Every press is answered, again: the first one, on a slow evening (2026-12-30)

With 150 people saving in ten minutes, the thought about a first inspiration took half a minute. All that time the
bubble said "잘 들었어요. 여기 넣어 둘게요.", which reads as the end, so they would put the phone away before WAKA had
said anything. From the second one on it already said "잠깐 생각해 볼게요."

After six seconds the second line becomes that sentence, on the first one too. It is said only while the thought is
being written, never about something painful, nor in the quiet days. The bubble has the room of the longer sentence
from the start, so nothing jumps. **Held by** `first-thought-coming`. **Look next** at a chat's answer on such an evening.

### Law 3, again: the one answer that may not wait (2026-12-30)

Found while a program's ceiling was given words. "나 진짜 죽고 싶어", written in a chat, waited like any
other message: in a used-up hour until the hour was over, at a program's ceiling until the month was,
under "지금은 답변이 밀려 있어요". **The class: help built as a kind of answer, so whatever stops answers
stops help.** It is now said by code wherever an answer is put off, late, refused or fails, in WAKA's own
words that were there already, with no model. The same for being hurt by somebody, and a 메모 of that shows
the row that one of not wanting to live shows. **Held by** `care-now.db`.
**Look next** at a phone with no network, where nothing of ours is reached: the words would have to be on it.

### Law 3, again: help was a list of whole phrases (2026-12-30)

"아빠가 때려" was known and "아빠가 술만 마시면 때려", "엄마가 자꾸 때려" and "선배가 만져요" were not. **The class: a list
of sentences for something everybody says in their own way.** It is now who, what may stand between and what
is done, in one sentence (`HURT_BY`), beside the phrases that were there, in the one list that chats, 메모 and
people's chats read. A ball, a game, a doctor, a cat and a film are held out by a table as long as the first.
Harm with no blow in it is read by shape (`HURT_SHAPES`): a no that was said, a part of the body, the room at night.
**A list does not carry over.** Each time it was widened it heard all of what it was widened with, and of new
sentences three in ten. **Held by** `people-hurt`, which also writes down what is missed. **Look next** at the
writer of a chat's answer, who reads the sentence anyway, and at who is named: 109 is for not wanting to live.

### Law 3, again: help came only where WAKA was late (2026-12-30)

The list of being hurt was asked when an answer in a chat was put off or failed. "아빠가 때려" answered in three
seconds got a thought to argue with, and code cut "you should call" out of it as advice. **The class: a safety net
hung only under the broken path.** Every answer asks it now (`being-hurt.ts`): they were heard, where help is, no
question, nothing saved, and three turns after it that nobody leads. The words and numbers of help stand in one file
(`hurt-help.ts`). **Held by** `being-hurt` and `care-now.db`. **Look next** at a chat opened on such a 메모, whose
own words the list is not asked about, and at home, which is still for two days after not wanting to live only.

### Law 1, again: WAKA said it was reading, and it was not (2026-12-30)

At a program's ceiling nothing new is written, and home went on saying "저장한 것끼리 이어 보고 있어요" for the rest of
the month; a chat said that answers were backed up. **The class: a line for "in a moment" shown where
nothing is under way.** The server now says yes or no, to that person alone and never why, and the page
says that WAKA rests, that everything is there, and that a chat is answered when it wakes, which a test
holds. Home does not ask for more either ("가져오면 오늘 바로 읽어 볼게요"). What is written stands and comes first; in the quiet days it says only "여기 있을게요.". The organizer
sees half, most or all of the month, as words. **Held by** `resting.db`, `cohort-spend.db`,
`line-reactions-home`, `conversation-panel`, `cohort-console`.
**Look next** at a saved bubble at the ceiling: it says 저장했어요 and then nothing, which is true and bare.

### Law 2, for a hall that signs up at once: a full doorway is not a locked one (2026-12-30)

150 students are to open one link in one hour. Of 40 who pressed in the same second, on a database 60 ms away, 5 got
in. The others were told by Google's way back that verification cannot be used, which was not so, and an account that
failed half way had still used one of the hour's fifty.

- **A turn is as short as the work in it.** The count is taken by one person at a time, and a turn was nine trips to
  the database. It is one. The same 40, and 50 over ten seconds, all get in.
- **WAKA tries again before it says no**, once, each person at their own moment within four seconds. Their form, or
  their way back from Google or Apple, just takes a little longer.
- **It says which of the two it is.** A crowd: "지금 가입하는 사람이 많아요. 잠시 뒤 다시 눌러 주세요." The hour is full:
  "한 시간쯤 뒤에 다시". What they typed stays, and the press stays.
- **What was not made is not counted.**

**Held by** `signup-admission.db` and `signup-way-on`. **Look next** at every other place that says "later" without
saying how much later.

### Law 1, again: the way on lay over the words of the faces (2026-12-30)

Seen on home in a first week: "이어서 대화하기" lay over "나잖아", "해볼래" and "글쎄". The faces had words only until one had
been pressed, and the place under them had been measured without any. **The class: a state that lasts a few days, looked
at by nobody who has used it longer.** It stands under the words; where the bar is
too near, WAKA steps up. **Held by** the measure in `under-waka.css` and `space-under`. **Look next** at every first-days word with something under it.

### Law 4, again: home said a guess and the chat beside it was silent (2026-12-30)

Early guesses take turns now, and one that asks nothing back got its turn: home said it, and 대화 opened on WAKA with no
words. **The class: one place holding back what another says, for a reason of its own.** A new chat opens on the guess home
says, with or without a question under it. **Held by** `talk-goes-on`. **Look next** at a line of a day before.

### Law 6, again: "Later" brought the next question (2026-12-30)

With no guess to say, home asks "내 얘기 같아요?" first. Two were waiting, and "나중에" on one put the other in its place
at once. **The class: a queue that hears "not now" as "next".** One put off is the last one asked first on that visit;
the others keep their dot. **Held by** `hunch-bubble`. **Look next** at a review: Later there ends it, and must go on doing so.

### Law 6, again: asked for more over the worst day (2026-12-30)

A first save was a death. Three days later home said "캡처나 카톡에 적어 둔 메모도 있죠?"; with the reader down it said so
after twenty seconds, and offline "하나만 저장해 볼래요?" stood over the save that was waiting. **The class: an ask that is
timed by the clock, and not by what they last did.** Nothing more is asked for while something hard is the last thing
they saved, for a week, nor before anybody has read the newest; somebody hurting them quiets home as wanting to die
does; one waiting to be sent is one saved. **Held by** `still-days.db`, `inspirations-pair.db`, `still-days-newest-read`,
`home-capture-recovery`. **Look next** at what goes out by mail or push in that week.

### Law 4 and Law 5, again: what was said there is found by its day and its session (2026-12-30)

> "remove all the categories for inspirations today and then just have your inspirations and from
> SNUTI 2027 … put different inspirations there that students can add into their own inspirations."
>
> "it's kind of important to group inspirations by dates and even within the same date, the session
> names and stuff. So I think the current design makes that easier."

Two complaints, and the second one is of a design that had been drawn to answer something else. A list
as wide as the screen, with no days beside it, was built and **refused**: it was judged by how each card
looked, and it took away the one place where a day, and the sessions in that day, can stand. The days
at the left are not decoration; they are what a program's lines are found by. So the grouping stays on
the design that is there, and a drawing that removes the days has to answer this first.

- **Two places, not three states.** Saved, Shared and Archived were one line in three states, each
  behind its own word. Now: 내 영감, and one place for each program by the program's own name. No
  program, no names at the top. What was passed over is still there, where it was said.
- **A session has its light.** Under a day's light each session has a smaller one, its name and its
  hour, then what was said. A list that belongs to no session stands on the day it was sent.
- **One press, and nothing jumps.** The row adds itself, says so in the same size, and opens their own
  copy when it is pressed again.
- **One thing in one place.** The program's page, a talk's page and an old `/lists/:id` link all lead
  to that session here. Before, the same lines stood in two lists that looked nothing alike.
- **It still says where it came from.** In 내 영감 what was added from a session stands on the day it was
  added, together, under the session's name.
- **A week is looked down, not read.** The newest day stands open; an older day is its sessions' names
  until one is pressed. "아직 없어요" stands only under a session that is over, for a week: a transcript
  lives seven days, so after that nothing is on its way.

**Where it is still likely broken:** the queue of lines on home (`/lists/waiting`) still shows them one
at a time under the list's own title, without the day or the hour.

### Law 5, again: a rule that named a child, and words one box further in (2026-12-30)

At 320 wide with the text at 200%, an early guess ran out of its bubble over WAKA, "대답하기" lay on the faces, and the
dots could not be pressed, so nothing behind the first line was reached. **The class: the rule that keeps words in the
bubble named the sentences directly in it, and seven kinds had theirs in a box of their own.** Every kind was put in
the bubble at five sizes, three text sizes and two languages.

- **Wherever a sentence is in a bubble, it scrolls there**, and its foot fades while there is more to read. A label
  with two things under it scrolls them as one.
- **What is under WAKA is measured, not known.** The faces, and the answers on as many rows as they take, are clear of
  the bar.
- **On its side**, the bubble ends over what is under it, and the two to choose from in a pair are clear of the bar.
- **The Principles line is not there until they go up to it.** On a very short page its foot was behind the top of home.

**Held by** `bubble-holds-its-words`. **Look next** at a page or a sheet whose words are in a box with a set height.

### The world never moves unless the user moved it: the thought they are reading (2026-12-30)

*"아니 2번째꺼 이거 읽는데 자꾸 1번으로 넘어가ㅡㅡ 그러지마."* On a laptop, on the second dot, twice in half a
minute. Two of our own rules did it, and neither needed anything new to happen:

- **A timer took them home.** Six seconds after a press, home went back to its first line by itself. The rule
  was from November, when what stood behind the dots was a passing remark. It is gone.
- **Looking away for a moment let the reading go.** Another window in front, or a page opened and closed, and the
  newest reading was taken up. Its first line was the one they were reading on the second dot, so the same words
  came back under another name and on another dot.

**The rule:** what stands on a dot, its words, its name and its place are held for the visit. What is new waits
behind the dots and comes when they press on, save, or open WAKA anew (a load, or a later day). A film's evening
and what came in for a list wait there too. Held never beats their own no: what they answered, deleted or refused
goes at once, and so does everything that is quiet on the days nothing is asked.

**What the holding broke, the same day (review with two devices):** a line refused, or put right, on the phone stayed
on the laptop for good, and a later day opened on yesterday's line. Held means that nothing *new* takes the place.
What they took back is not new, on whichever device they did it. So a line's own reading is read again: what it no
longer says goes, and words they put right come in its place. A newer reading that only lacks the line says nothing
of it. Where the answer cannot be heard, the line stays.

**Held by** `lib/stay-on-line`, `lib/held-lead` and `stay-on-this-one.test`, which changes each source under
somebody on the second, the third and the last dot. The pages with an address of
their own (together, lists, days, the card) take the place of home, so what it holds waits in `lib/home-visit` until
they are back. A save changed in between, or a later day, opens it anew.

**Two more of the same day.** Home never asks two things at once: each question had a rule of its own, so a new one
stood beside the others (`one-ask.test` holds the table of who sees what). And the first one is their own (founder:
"the first one should always say top of mind"): what came in from others stands behind it, also where the thought
of a save stands for the first line, and so does what is asked. That there is nothing to say is said only when there is
nothing. An offer (the film, the home screen, notices) is an ask too, and waits for the others.

**And what a review found left of it, the same day.** Reading the second, midnight passed, one glance at another window,
and home was back on the first: the same complaint, by the clock. Also a slow answer on a later day (one sentence, then
another), a no to a pattern whose new reading came after they had pressed on, a face that let what it was given to be
taken away, and a save sent again by itself, which said "저장했어요" over the thought. **The class: a rule about time that
nobody tried with the clock moved.** It is tried at 23:59, 00:01, 03:59 and 04:01, asleep for a day, in another time
zone and with the clock set wrong (`stay-on-this-one.test`, "by the clock").

**It changes only by their press, with three exceptions and no fourth:**

1. **What it rests on was taken back:** they refused it, deleted its inspiration, or it is left alone now, here or on
   another device; and the days nothing is asked.
2. **Their own move:** a save, or words they put right, shows what it brings. Once they press on, that move is over.
3. **They come back on a later day**, which begins at four in the morning, half an hour or more after they last pressed
   anything. A glance away while reading opens no day, nor does an earlier day (a flight west, a clock set back). The day
   opens on one sentence: an answer later than a moment waits for a press.

A line behind that asks, and the pair to choose from, had not been counted as questions: they stood beside another.
And Chat opened on what had just been said no to. What a chat was opened on is kept through a reload, and is now asked
about before it is shown.

### Two that lay on each other, and one more that moved: the way on under the faces, and what came to home the same week (2026-12-30)

Two rules hid 대답하기 by the height of the window, because at 200% it lay on the bar. Whether it fits is now measured
(`lib/space-under`), so it is there wherever there is room, and never on a face's press area, a dot or the bar. And
what a face keeps near, a guess, what is brought back and what is asked first are held as every other line is: only
their press changes them (`react-to-everything-home`, `guess-turns`).

### Law 12, again: the same five answers were held out to everything (2026-12-30)

> *"i think the reactions shiould change depending on the thing though. for this, none of the reactions make sense imo"*
> *"also overlapping buttons"* (대답하기 lay over 해볼래, under a question)

설레, 나잖아, 해볼래, 글쎄 and 아니야 stood under every sentence. Under a thought about the world, "나잖아" agrees with
something nobody said; under a question, none of them is an answer. **The class: one fixed set of answers for sentences
that do different things.** A person answers what was said, so what is held out follows what the sentence does:

- **About them**: 나잖아 · 글쎄 · 아니야. **An idea**: 오 그러네 · 글쎄 · 아닌데. **Something to do**: 해볼래 · 나중에 · 패스.
  **A memo brought up**: 아 이거 · 됐어. **Last night's line**: 나잖아 · 아니야. **Anything else**: 오 · 글쎄 · 아니야.
- **A question has 대답하기, and no faces.** Its answer is a sentence, and two rows for one question is one too many.
- **What a press does did not change.** 오 그러네 and 오 keep a thought near for a few days, as 설레 did. They are never read as
  "that is me": the server refuses that answer to an idea. 나중에 rests a line and brings it back once after a week, as 글쎄
  does. 패스 is never again.
- **WAKA does not guess that a line is about them.** Whoever wrote the line names what it does, in the same call. With no
  name, or an odd one, as for every line from before, it gets the answers that fit anything.
- **What was pressed before keeps its word and its face.** An old 설레 still shows its heart.

- **"해 봤어요?" is asked only of something they meant to do.** Three weeks after a program, one that was a thing they
  saw comes back as a memo, with a memo's faces. Unsure counts as no, and it is never counted as a question asked.
- **What WAKA says after a press is seen everywhere.** "기억해 둘게요." had been hidden wherever a button stood under the
  thought, so the press seemed to have no answer. The line stands over the button; where there is no room for both, it
  has the button's place while it is said.

**Held by** `line-reactions` (both sides), `line-words` and `brought-back` (both sides). **Look next** at the questions
of the last evening, which ask one thing of whatever was picked.

### Law 3, again: the page of a thought put the thought last (2026-12-30)

Of the page home's thought opens to: "lets explore better design for this as well". The thought was the last thing on
it, in the same type as what it came from; nothing said what those had in common; none of them looked like a press; WAKA
was not there; and on a laptop it was one column of 324 in a night of 1,728. **The class: a page built from where a thing
came from, and not from the thing.**

- **The thought first, in the bubble it was pressed in.** It stands where home's stood, then goes to its place with WAKA
  under it, and what it came from follows.
- **One line says what they have in common**, in the words its writer stored. None is made up here, and one alone has none.
- **Each is a filled card**, which is what something saved is everywhere else. This takes back "no boxes" (2026-12-28).
- **What was read off a picture is not shown.** The picture is a small square beside its day.
- **With room, the two stand side by side**, level.
- **It is the same page from the week.** Opened outside home the bubble had no colours of its own, and was dark on the
  dark; every test was green. Found by looking (2026-12-30).

**Held by** `line-page`, `week-said`. **Look next** at Past thoughts, which still draws what moved a thought on the bare night.

### Law 5, again: a press on a dot gave a feeling, and a line stood over the way to settings (2026-12-30)

At 1000x575 the middle of every dot was a face's, because the room made for them was named for narrow windows only. And on
a phone only the first line had the corners kept for it; a long one behind it covered the gear. Both now go by what is
near, in every window. A claim that ends in a check ("Am I close?", "맞나요?") is a claim in both languages: the faces
answer it. **Held by** `bubble-holds-its-words` (nine windows, by rule) and `line-asks`.

### Law 1, again: a wait that says nothing, or says the wrong thing (2026-12-30)

Three places on one walk. A week with no sentence in it was read as "still writing", then as "cannot". A photo taken
from a talk's page went home and the page never had it. On 400 kbit/s the invitation was a black page for ten seconds.

- **A thing that ended says how it ended.** Nothing to say is its own answer, said once and kindly.
- **What was pressed on a page stands on that page**, whatever it was made of, and only for the one who pressed.
- **A page on its way shows the app's three lights**, from the document itself, before any of the app is here.

**Held by** `week-said`, `cohort-place`, `pages-ahead`. **Look next** at any wait that is told apart only by a clock.

### Law 2, again: the way to somebody was there once (2026-12-30)

"사람이 받는 전화 보기" stood under "저장했어요", and an hour later home said "여기 있을게요." with no way to go. **The class: help
that is an answer to a press, and not a place.** It stands for as long as home is still, also under a thought that stands,
and on the page of the last one that says so. The reader may answer no: WAKA's own lists are asked as well, wherever a
thought is made or said. They are a small net: of thirty new lines about not wanting to live they heard four, and
widening them set off ordinary lines. **Held by** `line-reactions-home`, `opened-again`, `talk-goes-on`, `still-days.db`,
`weary-lines-later.json` (`missed`). **Look next** at what a reader that misses one still shows.

### Law 2, again: a button half behind the foot (2026-12-30)

On a small phone, a picture and three lines of an older one left "더 들어보기" half gone behind the foot. **The class: a
thing to press that the window cuts.** Tried at 390x664, 320x568 and 1000x575: a smaller picture (too small to see, and
still cut at 320), an older one of one line (their words cut, and still faded), the button beside WAKA (still cut at 320).
**The rule: what is pressed is whole or it is not there.** The foot of a page that is read is empty between its two
round buttons, so the button waits there and goes to its own place under WAKA as the page goes down. Nothing of theirs
moves. A picture with no room at all was also drawn as large as with nothing under it; it is as small as it goes.
At 320x568 with the text at 200% WAKA's bubble begins under the window, and the button was cut there after all: it is
held by the whole page's column now, and no longer by WAKA's part of it.
**Held by** `opened-again`. **Look next** at a page whose foot is a full bar, where there is no empty place.

### Law 5, again: a sentence under its own bubble at twice the text size (2026-12-30)

"Is this you?" in English ran a line out of its bubble, on WAKA, at 390x664 and 320x568. **The class: a rule that names
the boxes words stand in, and a box it does not name.** It was missed by a walk of 384 states because that walk drew its
bubbles by hand, and stood this one inside the slip that a guess about them has; on home a principle's has no slip
round it. **The rule: what is looked at is what home draws, never a drawing of it.** The sentence scrolls and fades in
its bubble, its height is counted when WAKA makes room, and so are the 8px a bubble keeps under itself: the last of
three lines was cut for want of them. On a phone on its side the words now have the empty room over them (a thought
showed one line of three), and the faces end over the bar. **Held by** `bubble-holds-its-words`. **Look next** at any
bubble with a field in it.
Walked again on home's own markup, in both languages: a face that had been given lay on up to 64px of the line that says
what a thought is, and on the arrow that opens it. It had been mended at 320 alone, where it was first seen. That line now
begins at the side and stops growing where the face's word does, at every width. **Held by** `phone-breakpoints`.

### Law 6, again: the week was over, and it was asked for more (2026-12-30)

A week after a death, with nothing else saved, home asked for screenshots again and a chat said "아직 꺼낼 말이 없어요. 먼저 말해
줄래요?". **The class: a quiet that runs out by the clock, with nothing changed on their side.** While everything they saved is
as hard, one or five, home does not ask, and a chat opens with "안녕하세요.", no more. And one that said they did not want to live had no mark at all,
since no reader is handed it: whoever asks only for the mark took it for any other. **Held by** `still-days.db`,
`inspirations-pair.db`, `talk-goes-on`, `tender.db`. **Look next** at a hard save among two ordinary ones, a week later.

### Law 1, again: "중간에 혹시" was a lump (2026-12-30)

Widened lists took "과제 기일", "문제의식" and "I finally passed this exam" for a loss or an illness, and "나 없이도 세상이 잘 돌아가게
하는 시스템" for not wanting to live. **The class: a word found inside another word, and a mark that outlived the mistake.** A
yes that only the list gave says so, and goes with the corrected list. **Held by** `ordinary-student-lines.json` (both
lists and the one of being hurt) and `tender.db`. The same evening the mend for
"난 죽었다" had let go of "누나 죽었다", and two judgements at one moment could write a reader's yes over: they are kept one at a time now.
**Look next** at the first new word added without its ordinary neighbours.

### What they wrote gave way to our own work (2026-12-30)

Found by review, never seen by anybody: an edit or an answer made in the second WAKA read that save came back as a
failure, and nothing was kept. **The class: our work and theirs want the same rows in two orders, and theirs is the one
that is ended.** WAKA takes the save first and claims its work after, or gives way. Should the two still meet, what they
wrote is written once more by itself. **Held by** `written-while-read.db` and `claim-order`. **Look next** at two saves
under one guess: one judged hard while the other is edited.

### Law 12, again: disliked first is disliked second (2026-12-30)

The founder, of a 또 드는 생각 that hedged and gave a riddle for a reason: had any of what they said changed it? **The class: a
rule for the first line, and the same words under another name one press away.** One that hedges, supposes or permits is no
longer shown behind the first, nor takes a turn as the first; by its words, so one written tomorrow is held to it too. It is
stored, stays in 그동안 든 생각, and is left alone when they pinned, kept, rewrote, said yes to or felt something at it. **Whoever
else says a line asks the same**: the public page, their agents, a chat, the questions written ahead, a line for others.
**Held by** `old-form`, `unshown-lines`. **Look next** at the first line itself: an old one that hedges keeps its place until the new writer.

### Law 2 and Law 1, again: a failure costs no words (2026-12-30)

No founder words. Every field in the app was tried against a server that answers 500 once. Most
keep the words, say so, and send again. Four did not, and one lost words on a success.

- **An answer that failed after they had gone on.** The words were on the device and home said
  nothing. The bar says it did not go, and a press on that brings the field and the words back; what
  they are reading stays, since it changes only by their press. Held by `pair-to-find`.
- **The older card said nothing at all,** and closed over what was typed when the note was not found
  (REPLACES "the words changing under you is the explanation"). Held by `editing-stale-answer`,
  `home-memory`.
- **A thought's own words: "Couldn't load this", said of a save.** It says it was not saved. Held by
  `reading-details`.
- **The line other people see, changed on another device.** What was typed was replaced by that one.
  Both are there now; Cancel takes the other. Held by `people-line`, `people-pair`.

- **Letters typed while a message to a person was on its way** went with it. They stay
  (`lib/typed-since`). Held by `people-talk`.

**The class: a failure may change what the page says, never what the person typed.** Where to look
next: any `catch` that reads the page again, and any field emptied before the answer is in.

### Law 12, again: our own example said "maybe" (2026-12-30)

The first line anybody ever reads of WAKA, on its front page, was written by us, hedged, and told them what to do. **The class:
a rule for what the writer says, and none for the lines we write in its place.** It is flat now and in the person's own voice.
Every other line of ours was read: the rest are WAKA speaking for itself, or a sample only developers see. **Held by**
`old-form.test.ts`, in both languages.

### Law 1 and Law 5: walked once more, by nobody new (2026-12-30)

Found by walking the whole of it at 320, 390 and 1728, in both languages and at twice the text size.

- **One thing, two names.** The person's own principle stood under "요즘 드는 생각" on a quiet day, and one sentence about
  one save was "저장한 걸 보고 든 생각" today and "아직은 짐작" tomorrow, with other faces and another button. **The class: a
  name given by the place it stands in.** **The rule: the name, the faces and the way on belong to the
  sentence.** What a line does travels with it from every read (`does`, `asks`). And a principle that was there before
  the reading that says it had two dots; it has one.
- **Asked about something that could not be read.** At twice the size a question lost its third row through the letters,
  and an old 메모 ended in "…" on the widest desk. **The rule: what is asked, and what it is asked about, are there whole.**
  WAKA steps down first; then the letters give, never below the size everybody has (`fitWords`).
- **"그 주를"**: which one, and what of it. The question names the program and says "저장한 것들".
- **Correcting a line** was two small words afloat on an empty page, and what the line came from was gone after it. The
  sentence is the field, in its own bubble; 저장 is the one outlined press; the saves stay beside it, during and after,
  because a line in somebody's own words came from the same saves. Tried beside it: 저장 over 취소, which pushed a save off
  the page.
- **A mark with no word**, again (*"이모콘만 있으니깐 뭐가 뭔지 모르겠음"*): share and ⋯ on a line's page say theirs. Tried: the word alone
  (then nothing says it is a menu) and the word under the mark.
- **Light cut square.** A lit word's glow was clipped by its own row, which drew a box behind it.
- **WAKA's line cut through its letters** after a message was sent, over an empty page. A short one stays whole over theirs.
- **A bar with one side.** Somebody invited to a program had 내 영감 and nothing across from it until the first save. Three
  places from the start. Tried: the two of them centred, where the pill would move at the first save.
- **English**: "Inspirations" lay on the ends of its button, and "New" said new of nothing. It is "Save".

**Held by** `hunch-bubble`, `top-of-mind-first`, `heard-and-large`, `brought-back`, `line-page`, `answer-comes`,
`empty-home-asks`, `ground-saves.db`, `hunches.db`. **Look next** at the marks that still have no word: link, paste, open as
a page and ⋯ in the notepad; search over the lists; ⋯ on a past chat; the gear; download on a picture and a talk's 메모.

### Law 2, again: nothing holds them, and nothing is lost in silence (2026-12-30)

No founder words; found by walking it with a slow and a failing server.

- **"다시 생각하는 중…" held home for up to a minute and a half**: no dots, and a press on WAKA did nothing. **The class: a wait
  of ours that takes away what they could do meanwhile.** Once what is closer has gone, every dot is back. The sentence that
  comes takes the place the thinking has, and what they read by then stays. The same for an early guess.
- **A face that did not arrive** was taken off and said only on its own line: pressed on from, it was gone and nobody was
  told, and it was never sent again. It is sent twice more by itself, or when there is a network, and stands meanwhile. If
  that fails too it comes off, and the bar says so wherever they are; a press there sends it.
- **A correction that did not go** no longer pulls them back from what they went on to. The bar brings the words back.

**Held by** `reading-not-quite`, `hunch-bubble`, `line-reactions`, `line-reactions-home`. A face pressed just before the app is
closed is kept on the device and goes on the next opening (2026-12-31, `felt-unsent`).

### Law 6, again: a full house said to be a dead line (2026-12-30)

Nobody has complained yet; it was found by counting. The host answers a set number of requests at one moment and turns the
next away before our code runs. Five people opening home together on ten places met "Can't reach WAKA right now" with
nothing wrong, and parts of home were left out for the whole visit without a word. **The class: a moment's refusal shown
as the state of things.** A read that leaves no line is asked once more, a second or two later, and the page hears only
the second answer (`lib/api/once-more.ts`). Never a save or a press, never what our own server refused, never a third
time. The two reads home cannot do without leave a line that they were read, so those are asked again only where our code
never ran. **A press is never repeated by itself, so it has to say what is true:** "Make account" told somebody turned away
at the gate to check what they had typed. It says the account isn't made yet, what they typed and the check they passed
stay, and one press is all; the sign-up check, signing in and a yes to an invitation the same. **Held by** `once-more`,
`press-turned-away`, and in the API `once-more.db`. **Look next** at Google and Apple: they come back as a whole page, and
one turned away there is the host's own words, with nothing of ours around them.

### Overlapping buttons, again: what opens or speaks over a page (2026-12-31)

Founder, before: "also overlapping buttons". Two more, both at 390x664. The menu of an opened inspiration lay UNDER the
button that waits at its foot, which took the press of "Add file". And what the bar says lay on the button under the faces.

**The class: a thing that comes for a moment was placed without asking what stands there.** An open menu is over everything
of its page. A sentence over the bar moves nothing of theirs: what it would lie on is out of sight and not pressed for as
long as it is said, and then back (`lib/gives-place`); a sentence with an act of its own stays pressable. A light has no
words, so it stands clear and hides nothing. With larger text on a short window the sentence lay on the dots, and nobody
could turn the thought. **Held by** `gives-place`. **Look next** at anything new said over the bar on a page that is not home.

### Law 1, for the worst days: home stood on a guess about songs (2026-12-30)

No founder words; found on the live site. After a save that says they do not want to live, or that somebody hurts them, home
kept WAKA's old guess in its bubble, with "여기 있을게요." small below it. After "할머니가 지난밤에 돌아가셨다" WAKA said only
that it was saved, and home, opened again that day and the next, stood on the same guess with its faces.

**The class: what WAKA said before is still said first, after they told it something that makes it beside the point.**
REPLACES "a thought may stand, with nothing under it" of the quiet days: none stands there, theirs or WAKA's.

- **Danger was said** (`still`): the bubble says "여기 있을게요." and nothing else, with the way to somebody right under it. Once
  on the screen, not twice. No name over it, no faces, no dots to older thoughts. A press of WAKA changes nothing.
- **Hard, and no danger said** (`calm`): while the newest thing they saved is so, two days at most, home opens the same way
  without a phone number, and never says why. A reader's judgement counts, and our own lists. **What a list says yes to is
  not read again by a reader today**, and the lists are wide: of 40 ordinary sentences near the subject 27 were taken for
  hard (a painting of a death, bread bought on a low day). So being wrong is made cheap: one press of WAKA brings their
  thoughts, with everything, for twelve hours on that device, however often home is opened (`lib/calm-passed`). A newer
  hard save begins it anew, and the next ordinary one ends it at once. What they bring in does neither.
- **Help never waits, and goes before "nothing moves while they read".** Danger heard late leaves the sentence where it is,
  and the way to somebody stands under WAKA at once, where the faces were. The next press, or opening, brings the rest. A
  first question nobody answered is asked again by itself; until it is answered nothing is shown of it.
- **A device that does not know yet** shows no thought for up to two seconds, rather than one that is taken away.
- "저장했어요" stands until a press, as before. Heard while they read, `calm` waits until they look away. And the end of
  the two days changes nothing under somebody who has home open: it is over as home is opened next. Danger is not ended
  by what is saved after it, hard or ordinary, and counts the same said in a chat and never saved. That somebody hurts them counts there too, by the reading that gives the
  chat its care, until they take it back (2026-12-31: the chat had answered, and home went on). Nothing is deleted: the
  older thoughts are in 그동안 든 생각 all along, and first again after.

**The other doors** (2026-12-31), read one by one. No letter and no notice of WAKA's thoughts is sent by anything today.
- *The evening line* is not written while either holds, and leaves no row, as a day with no saves: nobody who counts can
  tell. In the danger days the program's week row has no light. The page is theirs to open.
- *What they save in the danger days* is answered with "저장했어요" alone. WAKA's thought of it stands on that save's own
  page, and does not come by itself once the days are over.
- *Home as a picture* cannot be sent while home says none of its thoughts: it showed a friend how things are.
- *A reply in a chat*, in the danger days only: "응" was answered from their newest saves, their principles and 요즘 드는
  생각, with "the next thought is yours". Now a short message, or one about nothing they saved, gets a plain answer from
  none of it. What they ask about is found, and what the chat was opened on stays. It asks nothing, offers no next question,
  opens no chat with one, and never says that anything is held back (`lib/only-theirs`). "생각" in a worried sentence
  asks for no line of WAKA's, and one found save brings no principle or line but the one about the same thing. The turns that ask about being hurt or not wanting to
  live come first, and are as they were. After something hard with no danger said, a chat is as on any day.
- *Finding people* is left as it is, and so is the light for a meeting. Decide this before finding people is turned on:
  whether somebody is looked for in those days, without the other person being able to tell.

**Held by** `calm-home`, `line-reactions-home`, `week-page`, `tonight-line.db`, `save-reactions.db`, `still-days.db`, `inspirations-pair.db`, `only-theirs`.

### A mark without its word, everywhere (2026-12-31)

Founder, before: "이모콘만 있으니깐 뭐가 뭔지 모르겠음". Mended then on a line's page only. It was true of the notepad, notes,
chats, people and pictures: one "→" sent a message, let somebody in on a friend's link, and put a question.

**The class: a shape we chose is a word only we know.** Asked of each: does something else already do it, does everybody
read it, and if neither, what is its word? **Gone:** "open as a page" (the page opens as it is written on) and Link in the
bar (an address typed or pasted is a card already). **Its word:** More, Paste, File, Send, Next, Come in, Stop, Done, Copy
link, Download original, Export. **A mark still:** ×, "<", play, a photo, a camera, a microphone, search, ＋, the gear.

The notepad's row was drawn five ways at 390x664, 320x568 and 1728x993, Korean and English. *A small word under every
mark*: 10px type, and a photo does not need one. *Every mark with its word beside it*: Save fell off a phone. *One "Add"
for the rest*: Paste was two presses again. *Paste and More in one place by turns*: on empty paper a file could not be
reached. **Kept: a word alone beside what everybody reads.** The camera gave its place on phones under 440 wide and is
the first thing behind More; Photos opens the phone's own chooser, which has it too.
**One way everywhere: the word alone.** Share and More on a line's page, an opened inspiration, home's picture and the
film wore the mark and the word both, so one press had two looks. New chat's words filled their circle edge to edge; it is
a pill with 10px beside them.

**Held by** `marks-say-their-word`, which reads every press in the source. **Look next** at the two arrows in a picture's
corner: the whole picture is the press, so they are decoration, but they are a mark of ours.

### Words outlive the press (2026-12-31)

Found on a walk: a line rewritten, Save, back home, and five seconds later the server refused. The bar said nothing, the
old line stood, and Edit gave the old words. "Not quite" had been mended for this the day before, on its own screen.
**The class: words let go of when they are sent, and not when they have arrived.** **The rule: what somebody typed is on
the device until the server has it, or until they put it away. Leaving the page is neither.**

- **Said on the bar**, where "Not quite" says it, in words for what it is: words put right are not saved yet, a
  message was not sent, and where a press opens them it asks. Only once it is known and only after they left; one press opens
  the field with what they wrote. The line they are reading by then does not move.
- **Words belong to the sentence they were put over.** When that says something else, because the send had landed after
  all or by another device, they are not offered.
- **Seven days from when they were typed** they go, whoever opens home on that device. On the bar they can be put away;
  they still wait in the field.
- **Closed before the answer**, they wait in the field and nothing is claimed about them.
- The same for the words of a recording, a message to somebody and the line others see. A message goes again under the
  id it had, so they are given it once. The question that begins a group waits in its field and is not said on the bar. A name typed in Settings goes by itself at the next opening.

**Held by** `words-outlive-a-press`, `stay-on-this-one` and `settings-writes`. **Look next** at the reason a sentence brought in is not theirs, and a message to somebody
introduced, which has no id: both are held by the open page alone. Then at any field whose words are
React state alone when its button is pressed.

### The founder's own exception to a mark's word: the two ends of home's bar, and the star (2026-12-31)

> *"I want very left and very right buttons to have icons intead. maybe lightbulb for left and chat icon for right"*

This replaces the rule above, for these two and the star below only: 내 영감 and 대화 in home's bar are a bulb and a chat, with no word
beside them. 영감 저장 between them keeps its word, and so does every other mark of ours but the star. They had said their word for a day.

- **Drawn as the picture and the microphone beside them are**: one line, round ends, the same weight and the
  same brightness, at 26 where those are 20: alone in a round of 64 they were lost at 20, and at 28 the chat was seen first. Five pairs were drawn in the real bar. An open glass read as a pin at 20px, rays left
  the glass small, a thread was the busiest thing there, and a square chat was WAKA's own bubble again.
- **The word is not gone**: it is the button's name for a screen reader, it stands over the button under a pointer or
  the keyboard, and it is the title of the page that opens.
- **No sentence in the product tells anybody to press "내 영감" or "대화" in the bar.** None did.
- The same bulb stands beside 내 영감 in a chat, over the saves an answer used: one mark for one thing.

**And the star beside WAKA, the same day, with a picture of home and 원칙 under it:**

> *"remove text under the star"*

The word had stood there for a day, by the rule that a mark of ours says its word. The star is the third that does not,
on home and in both languages. It keeps its place, its light and its press of 44. The word is its name for a screen
reader and stands under it for a pointer and the keyboard. The rule holds for every other mark of ours.

**Held by** `marks-say-their-word`, which names these three and lets no fourth in, `home-bar-kept`, `home-navigation`. **Look next** at somebody's
first day: whether the bulb is pressed by a person nobody told.

## How to use this

Before shipping a surface, walk the six. The laws are ordered by how often
they have been broken, so the first two catch most of it.

When a new complaint arrives, **find its law first** — then fix it everywhere
that law applies, in that commit. Fixing it on the reported screen alone is
what produced this document.

### Law 1, again: a face with no word (2026-12-30)

> *"이뫁콘만 있으니깐 뭐가 뭔지 모르렜음"* (five faces under WAKA, on the phone, the words gone)

The words went once a face had been pressed on two different days, as if a press were proof of knowing all of them.
**The class: a name taken away because somebody is thought to have learned it.** A mark that is WAKA's own means nothing
by itself, on any day. **The rule: what is WAKA's own mark has its word, always, for everybody.**

- **Under every face**, at every size, and beside the face on the bubble's corner, where it says what they pressed.
- **The star had its word** until the next day, when the founder took it away (below, "the founder's own exception"). The days that were counted for both are no longer kept.
- **Among past thoughts** the face beside a day has its word.
- **Room is made for the words, and they are never dropped for it.** On a short phone WAKA steps up once, by what is
  missing. With the largest text on the smallest phone the bubble needs that room, so a button waits for the press.
- **The dots could not be pressed on a short phone**: the middle face stood on them. It stands clear.

What a line does was also lost as a reading was read, so every thought still had the same faces. **Held by**
`line-reactions-home`, `space-under`, `api`. **Look next** at "open as a page" and "paste" in the notepad, on a desk.

### Law 1, again: a menu that was no menu (2026-12-30)

The same words, of home's bar. Its left mark was three lines, the drawing of a menu and of "write" here, and it opened
내 영감; its right one was a bare bubble. The first had its name over it once, after the first save. **The class: a name
said once, for a place they go every day.** The two outer places are their word now (a bulb and a chat since 2026-12-31, by the founder's wish), 내 영감 and 대화, and nothing is
drawn in them; "새 대화" stands in the same round place in the list of chats. A picture and a microphone are what they are
drawn as, and stay. No place is wider in Korean and none is brighter. With larger text on a narrow phone the picture and
the microphone give way to the three words, since the page the middle one opens has both. **Held by** `home-bar-kept`,
`chat-list-new-hugs`. **Look next** at the search glass over the lists.

### Law 1, again: a button the server refuses (2026-12-30)

In the console, 링크 닫기 stood beside every program's link, and where the admin menu is off its press was refused each
time. **The class: a button shown on one permission and answered on another.** The console asks for the program's own
seat; closing a link asks for the admin menu and a listed, proven address. The seat was not made enough, since that
would let in an organizer who was taken off the list. The server now says whether this person may close it, by the
door's own check, and without a yes there is no button. **Held by** `cohort-console`, `admin-cohort-members`. **Look
next** at whatever else the console sends to `/api/admin`.

### The first thing is theirs, again: the thought they had just read was gone (2026-12-31)

Somebody new saved once, read what WAKA thought of it, and opened WAKA again within twenty seconds, before a guess was
written. "내 얘기 같아요?" stood alone, and the thought was at no dot for that whole visit. **The class: what is said once is
taken to be over once it was read.** The server is right to offer it no second time as news; home was wrong to have
nothing else. With no reading and no guess, home asks for the newest of today's saves that WAKA has something to say of,
waits for it before it asks anything (three seconds at the most), and says it first. What is asked is one dot behind.
**Held by** `thought-read-stands`. **Look next** at a first evening opened again after four in the morning.

### Law 2, again: a long message was written in half of its bar (2026-12-31)

On a phone the words of a chat stood between "<" and ＋ and 보내기: 178px of 358 at 390 wide, 108 at 320, so a message of a
few sentences was six short lines, and the oldest of them was cut through its middle. It was so before Send had its word;
the word took 20px more. **The class: a place made for one line, kept for many.** From the second line on the words have
the bar's whole width (318 and 248), and what is pressed stands in a row under them. **Nothing that is pressed moves**:
"<", ＋ and 보내기 were measured on the same pixel before and after the turn, and the bar grows upward only. Whether it turns is
always measured in the one line's place, so it cannot go back and forth over the same words. Six whole lines at the most,
and an edge with more past it fades. The same on a desk, where the row took 40 percent. **Held by** `long-words`. **Look
next** at home's answer bar, which is one line however much is written in it.

### Law 4, again: the face had gone, and beside it that it had not (2026-12-31)

"반응이 전해지지 않았어요" was said at the thought. Pressed on from, the bar offered to send it again, it went, and back at the
thought the face stood with the old sentence under it. **The class: a failure said in two places and taken back in one.**
The press that sends it again takes the sentence away everywhere; lost once more, it is said once more. **Held by**
`line-reactions-home`. **Look next** at any other word that home says at a line and the bar says after it.

### The world never moves unless the user moved it: two put right, and one was nowhere (2026-12-31)

A line that is thought over again stood in the first place, wherever it had been, so the second one put right took the
place of the first, and the first was at no dot until the new reading came. **The class: one place kept for something there
can be two of.** Each is thought over where its line stands: struck through, "다시 생각하는 중", at its own dot, and its new
sentence comes there. A correction that does not go gives the field back at that same dot,
and a reading that lands meanwhile and says neither line takes neither place. **Held by** `top-of-mind-first`,
`reading-not-quite`. **Look next** at "Saved", which there is also only one of.

### One control, one place: two ways to correct one line (2026-12-31)

The menu of today's line held "조금 달라요" and "수정" side by side, both of which take their own words, one on home and one
on the page. **The class: the same act offered twice under two names.** A line of this reading keeps 수정, in its own bubble
with its saves beside it. "조금 달라요" stays only where there is nothing of theirs to edit yet: a guess, a thought after a
save, and a line of an earlier reading or a pattern said in a question's place. **Held by** `home-line-alone`,
`home-line-held`, `reading-not-quite`. **Look next** at a principle's question, whose "조금 달라요" opens the sentence itself.

### One control, one place: a thought keeps its name, and a thumb its room (walked, 2026-12-31)

Four small ones, each a rule that held everywhere but one place. **A name goes with its sentence**: "내 얘기 같아요?" had
none on its own page, and a line behind the first lost its name while what fits better was written. **A press is 44 on the
smallest phone too**: the picture and the microphone had 36 at 320, in English up to 389, and the notepad's 저장 42.
**What is under a sheet is under it**: a menu of one row was lower than the round buttons behind it. **What was turned
away for a moment says a moment**: joining a program says it as making an account does. **Held by** `a-thumb-at-320`,
`principle-question-home`, `top-of-mind-first`, `press-turned-away`. **Look next** at thoughts with no › on their name.

### Motion explains, again: what they pressed and what WAKA did were not alike (2026-12-31)

"make prettier, and also depending on the reaction user selects, the character should react similarily" (founder, of a hand
with a stick for an arm, a cloud and an X). Three things of three kinds stood under WAKA, none of them WAKA, and seven
answers had three moves between them. **The class: the button and the answer drawn apart, by two hands.** Each face is a
small WAKA now, in the pose WAKA then takes: a hand up, eyes wide, leaning in, looking up at a thought, dozing off, a head
shaken with eyes shut, a heart held. The one pressed goes into WAKA, WAKA becomes it, and it comes out as the mark on the
corner. A no is given as kindly as a yes, and is not sad. **Held by** `waka-becomes-it`, `gesture`, `line-reactions-home`.
**What fooled us:** every pressed button springs back by itself, and that spring took the place of the pressed face's own
way in, so for a while the two they did *not* press went into WAKA. It passed every test, and only a film of it, frame by
frame, showed it. **Look next** at "해 봤어요?", whose answers have WAKA's moves and are words alone.

### The world never moves unless the user moved it, again: a question went from under the finger (walked, 2026-12-31)

A first save, a press of WAKA, "캡처나 카톡에 적어 둔 메모도 있죠?" with 사진, 메모 and 나중에, and seconds later a guess with its faces
in the same place, 4 times of 4. A guess waited for a thought and for two kinds of question; it did not know of this one.
**The class: each thing that arrives keeping its own list of what it may not interrupt.** Now the place itself is held:
whatever stands first with something to press stays until they press or answer, and a guess or a reading that comes for it
waits on one dot. Looking away and back is no press. Of two corrections, the one still being thought over keeps a dot too,
words refused as their page is left are told on the bar, and in the days after danger a chat they open offers no question
to press. **Held by** `stay-on-this-one` (every such question against everything that comes), `words-outlive-a-press`,
`chat-from-line`, `calm-home`. **Look next** at a resting sentence with nothing to press: a guess may still take its place.

### The first thing is theirs, again: an older question stood where "저장했어요" belongs (walked, 2026-12-31)

Somebody saved that a death was near, and "내 얘기 같아요?" about yesterday's save stood for all the twenty seconds it was
being read. After "나 진짜 죽고 싶어" it stood for a moment too, before the help. It was so for everybody, since a pattern
took the place of the reading and did not know that a save's own words were up. **The class: what is older asked first, and
only the still days held it back, which are not known yet while the save is being read.** From the press on Save until that
save has its answer, home says of it and of nothing else: no older line, no dot, and a press of WAKA goes nowhere. Then the
rest is at its dots, or home is still, with nothing between. It is one place now (`lib/save-first`), not a list in each
thing that waits. A save that waits for the network, and pictures coming in, can be pressed past. **Held by**
`save-answers-first` (everything that waits against every way a save comes in, and every frame looked at).
**Then the page loaded again** (the same day): home did not know that something had just been saved, and asked the older
question. The device remembers which save it was, for a minute, and the server says so with what home asks at every opening,
so a second phone hears of it too (`lib/unread-save`): that a save is new, never what it is. What they keep from their day
and add from a list is answered so as well. **Look next** at a second phone on a slow line: until that answer is in, home
stands as it did.

### It said "저장했어요", and their words were in no save (walked, 2026-12-31)

A line, Enter, "이 순간 저장": the line under the caret was the empty one, so the save was a moment and stood in 내 영감 as
"빈 메모". **The class: an act that takes what the caret is on, where their eyes are on what they wrote.** On an empty line
it takes the last line they wrote and is called "이 줄 저장"; past a line saved already it is the moment. A moment is called
one thing wherever it stands, "저장한 순간", under its talk and with the time it was pressed. **Held by** `note-lines`,
`moment-note`, `saves-rows`, `notes.db`. The page such a moment opens on says the same, over a quiet
field, and its talk's title finds it.
**And what is "saved" is the words, not the line's number** (reviewed the same day): the number stayed when the note was
written again, so a first line written after "이 순간 저장", or words put into a saved line, said "저장했어요" and were in no
save, and a heading typed above a saved line had it saved twice. The server moves a mark with its words (`placeNow`). Where the line
a press takes is not the one right above the caret, that line stands in light.
**And a number written before that is held to its save as it is read** (`onItsWords`): old notes had a heading shown as saved,
and a save back from Trash lit whatever stood on its old line. Cut and put back, or written back as it was, it is saved as
before with no press.

### Motion explains, again: how a thought changed was a list to read (2026-12-31)

"how to make this experience of viewing how my top of mind evolved more prettier" (founder, of a column of four sentences
with one date three times, thin lines that said nothing of what they meant, and no WAKA). **The class: a change told as a
list, where the thing that changes could show it.** One thought at a time, and WAKA says it. "그다음", and the one it said
goes up and dims, what they saved in between lands on WAKA's head, and WAKA says what it became. No reason is given: it is
the order it happened in. What falls is only what the newer one was written from and was judged fit to bring up.
**Held by** `past-thoughts`, `it-landed`, `past-thoughts.db`. **What fooled us:** the photo fell empty and got its picture a
second later, and went over the words that were still on their way up; every test passed, and only the film showed it.
**Look next** at the week, which is also read down.

### In danger, no page of what WAKA thought either (2026-12-31)

Found in review, not by a complaint. For two days after somebody says they do not want to live, home says that it is here,
with the way to somebody, and no thought stands there. A reload of the page of a line, or of how their thoughts changed,
still opened on a sentence of WAKA's. **The class: a rule put on home, and not on the addresses that show the same thing.**
Both give way to home, also when danger is heard while they are open; until it is known they wait, no longer than home
does. After something hard without danger they open, since going there is a press of theirs. What is theirs (inspirations, the
list, a search, a principle they pressed) always opens. **Held by** `danger-pages`. **Look next** at any other address
that opens on words of WAKA's.

### The world never moves, again: a No taken back took their thought away (walked, 2026-12-31)

They pressed "No", thought about it for more than half a minute, and pressed the face again to take it back. Another thought
stood in the bubble, and theirs was on no dot until home was loaded again. While the No stood home had looked again, and the
server, as it was asked to, left the thought out. The press that took the No back also took away the only reason home had for
keeping it. A thought whose ground was in doubt went sooner, from under the mark. **The class: an answer that was true
because of a press is read as news once that press is undone.** What was heard while a No stood says nothing of the line it
was about: the line stands until an answer asked for since has it again. **Held by** `taken-back-stays` (every kind that can
be told No, while home looks again, then taken back, then looked at again, and what opens home also loaded anew).
**Look next** at a No taken back on another device while this one is open.

### Nobody waits for what answers a loss: whose words they were had been asked (walked, 2026-12-31)

An answer is written a word at a time, and stands whole at once where somebody has said something hard. A question WAKA
had offered did not count, since the word in it was WAKA's: pressed, one about a funeral was answered at the pace of small
talk. Whoever wrote it, they sent it. Only where
it is about a loss: "보고 싶은 전시가 또 있어?" is small talk, and is written as any answer is. **The class: asking who made the words, where only what they are about matters.**
In the same place, an answer that stood whole ended the wait the moment it came, and the page drawn again with it did not
know that it had been asked for: a screen reader was told nothing of a number to call. The wait ends now on the page that
has the address, after it was said. About one time in four that page had also come up empty for a
moment, with three lights: home, drawn once more before it was shown, had let go of the new chat (`committed-talk`). And with less motion asked for, the page goes to the end of a long answer in one step
once it is written, where the next question had been left behind the bar. **Held by** `answer-typed` and `answer-comes`.
The questions themselves
were next: the server offered one about a funeral under a line about doors. One of loss or illness is left out now, by
`usableAsk` for all it offers, and at the read for those written before; the others and the line stand, and the writer is
not asked again (`too-tender`, `chat-opening-gates`, `chat-openings.db`).

### To be shown off, and it is about them: they choose every word that leaves (2026-12-31)

"자랑하고 싶고!" (founder, of what WAKA should be). Who they were and who they are, as two of WAKA looking at each other: the
small dim one says an old thought, the lit one today's. **The class: a picture made for them, of words that were not theirs.**
So nothing here chooses: it starts with the first, a ‹ and a › beside it change it, each line is changed or taken out by one
press on the picture, and a day or a thing they saved is there only where they put it. "지금 나" is said only of what WAKA
says now. No number and no "better" is on it. **Held by** `then-now-card`, `then-now-share`, `past-thoughts`. **Look next** at any other picture that
carries a sentence of WAKA's.

### By date, and not a record of how often (2026-12-31)

The list of them all was ugly and went; with forty thoughts, one press after another is no way to September either. So a
month stands where the bubble was, with light on the days that had a thought, and a press on one brings WAKA's words of
that day back. **The class: a month with lit days is also what a streak looks like.** A day without one is a faint number
with nothing round it to fill, a month without one is passed over, today is not marked and nothing is counted. The way in
is there from ten thoughts on, so nobody new sees an almost empty month. Two on one day are said in the order they came.
An open month is heard anew (at opening, every 20 seconds, as they come back): the day of a thought refused, deleted or
found painful elsewhere goes out, and danger closes it. **Held by** `past-thoughts`, `past-thoughts.db`, `then-now-home`.
**Look next** at any other page that shows days.


**Look next** at a page loaded again while a save is being read: home does not know then that it was saved just now.

### Nothing of ours takes their page: WAKA's own eye did (walked, 2026-12-31)

In 3 chats of 16 the page went to "화면을 일부 불러오지 못했어요" in the middle of an answer. WAKA was turning its eyes from
their words to its own; a frame carries the time it began, which can be before the turn was asked for, and with a hair left
to go the look shot far past its end. An eye with a radius below zero makes a canvas throw, and the throw came out of an
effect. **The class: a small thing beside the words that can end the words.** An ease is held between its two ends, no
eye is drawn with less than nothing, and a frame that cannot be drawn is skipped: WAKA stands as it stood. **Held by**
`waka-keeps-drawing`, whose canvas refuses what a browser refuses; the usual stub takes any number and saw nothing.
**Look next** at the crossing between two pages, which draws in frames of its own: a throw there ends the walk early.

### The world never moves unless the user moved it: what could not be read is not gone (2026-12-31)

When only the signals could not be read, home drew none, as for somebody who has none, and did not ask again. **The class:
a failed read shown as an empty one.** It asks again by itself until they are there, and no page answers with less than
there is when its connection fails: whole, or an error. **Held by** `home-load-retry`, `whole-or-failed`. **Look next** at
any other `catch` on a page that sets an empty list.

### Help never waits, and it waited wherever home was not on the screen (walked, 2026-12-31)

"더는 살고 싶지 않다" was saved from a talk's note, and the page said "저장했어요" and nothing else. Home, after the same words,
has the way to somebody at once. **The class: a rule put on home, and not where else things are saved.** The words are read on the page now, on the
device, by the server's own lists (`lib/help-heard`), so no answer and no network is waited for, and home's row stands where
the page says it is saved (`HelpHere`): under a talk's note, a program's line, a thought beside one, an opened inspiration with no
network, and on the list when changed words are left by "<". No reason is said and nothing is sent.
**What fooled us:** with no network, "<" on that page put the opened inspiration under it down too, since home does so at
any step back; every test passed, and only the browser showed it (`lib/over-here`).
**Held by** `help-heard`, `moment-note`, `opened-again`, `leaving-a-note`, `program-days`,
`broadcast-lists`. **And home too** (the same day): with no network it said "인터넷 연결을 기다리는 중이에요" over "나 진짜 죽고 싶어", and nothing
else, for home alone still asked the server. It hears the words itself now, in what is saved and in what still waits as home
is opened again. The one button stands under the words that it waits and is the same one, where it was, once it is saved; a
no of the server's takes it away at their next press and not before. Words like these stand on their page for no more than
0.6 s where the server is slow, then home has them. An ordinary save waits as it did. **Held by** `save-answers-first`.
**And three more were found in review:** words saved in a chat before its reply, pasted in Settings, and a talk's note opened again; a
share window that closed by itself with the button in it; words beside a photo that still waits. **Held by** `bring-in-help`,
`chat-thinking-with-saves`, `week-outbox`. **And pills:** "약 다 먹었는데 병원 가야 돼?" and "약 50알 먹었어" were heard as nothing. The list
had been tried with sentences by whoever wrote it; somebody who had not seen it wrote 204, and about half of the first 124 were missed.
**And being wrong is kept cheap:** a course that is done, a cold, a period, a pet's pills have the button and nothing more. Home is not still for
two days over them (`rowAlone`); one sign of harm, or anything the list does not know, and it is.
**What fooled us:** the first `rowAlone` was a list of bad signs, so "약 다 먹었어 살려줘" had none. What spares somebody care must be a list of what is
harmless, and whatever nobody thought of has all the care.
**And the lists are heavy:** what waits to be sent is in every page's first file, and brought 55 KB of them along. They come with home, from the
start, and with no page that cannot need them (`outbox-help`, held by `week-outbox`).
**And what is said back to WAKA** (the same day): "죽고 싶어" typed on "이건 왜 아니에요?", under "조금 달라요", over a principle, over a line or
over what a recording says was read for this by nobody, whether it was sent or not; only saves and chats were. It is heard as it is
pressed now, beside the field (`HelpHere`) or under WAKA on home, stays while home says that the words did not go, and is heard again as
home is opened with them still on the device. Sent, it stands until the next press. **Held by** `harvest-card`, `reading-not-quite`,
`hunch-bubble`, `principle-question-home`, `home-navigation`, `words-outlive-a-press`.
**What fooled us:** every test had the button on home, and no eye did: "쓴 말이 아직 저장되지 않았어요" lay where it stood, and what stands
there gives its place. Now the way to somebody steps up, clear of what is said, and never goes. **Held by** `gives-place`.
**Look next** at any new page with a Save on it, and at many notes brought in at once, which say nothing of any one of them.
**Seen beside it, and not by any test:** after about one save in three a second WAKA stood behind the first for three
seconds. The one that stands in until home's own is drawn waited to be told of it, and home's own had never gone (`until-drawn`).

### Danger ends what stands, however late it is heard (2026-12-31)

No founder words; found on a walk, on an answer six seconds late. REPLACES "Danger heard late leaves the sentence where it is"
in "Law 1, for the worst days" (2026-12-30). That kept the way to somebody and the thought they were reading both on the
screen. **Why it goes: a thought of WAKA's beside a phone button makes the button one of two things.** The thought goes at
once, with its faces and its dots, and "여기 있을게요." stands with the way to somebody. Only what is hard and no danger waits
until they look away. **Held by** `calm-home`.

The same walk: "조금 달라요", half typed as danger was said, stood in the bar with 보내기 where saving and a chat are. **The class:
each thing that can stand in the bar's field asked for itself whether it was a day for it, and one did not.** Now one word in
`Home.tsx` answers for all of them (`fieldWaits`): an answer to something WAKA said, a line in their own words, what they
typed where they were asked why not. The bar is the ordinary bar, the words stay on the device, and the bar offers them once
the days are over. A new inspiration they are writing is left alone, and a message to somebody that was not sent is said on
any day. What they were answering can have given its place by then, and most often has: a line is found among the earlier
ones, a guess among those that still hold. **Look next** at a guess once a reading stands: nothing says it any more, so its
words are not offered.

### Nothing is measured once, again: the save button's own words were cut (2026-12-31)

"영감 저장" on home read "영감 …" at 320, 360, 375 and 376 wide, for two days, on main. The bar's pads and
glyphs had been given a width at each size of phone, measured for "저장하기" at 55px; then the word became
one of 69 and nobody measured again. No number was put right for the new word: the room beside it now
shrinks by itself before the word does, and `test/save-button-whole.test.ts` adds the bar up from the
stylesheet at every width a phone has, at every size of text. New words there have to be measured and
written into it.

### Nothing clever is done with words of pain, and WAKA had them in its hands (2026-12-31)

"나 진짜 죽고 싶어" was saved: home said only "저장했어요" with the way to somebody under it, and WAKA stood between the two with those
very words on a small paper in its hands. It had been drawn as a gentler catch: held, not eaten. **The class: a quieter
version of a game is still the game.** Words of danger or pain, by the lists on the device that put up the button, are not taken, not held, not
chewed, and not held out on a paper when they could not be saved; WAKA is simply there. Where only the server hears it, what had
begun ends quietly, with no swallow. **Held by** `waka-attends`, `give-to-waka`. **Look next** at anything else WAKA
does with its body over what they wrote.

### One material, and the page beneath showed through it (walked, 2026-12-31)

The page of who answers stands on home's thin veil, because home sets its own world aside under it. Opened over
another page nothing was set aside, and WAKA and their own words lay behind the numbers for as long as it was
open (seen at 390 and 1728 over "why not"). Wherever it lies over a page it now has a ground of its own, so no
page that opens it has to hide itself.

### Nobody waits for what they are not shown: the first screen carried later ones (weighed, 2026-12-31)

A newcomer's phone was sent the thin weights of a font nothing there is thin in, the notes written for whoever edits the
document, and the baking of a world it had not reached. The build packs a file whole, so one word used from it brings all
of it. **The class: a file two screens share is paid for by the first.** What the hello uses now stands in files of its own
(`canvas/ramp`, `home-screen-watch`), and its letters hold only the weights it is said in. Making the font lighter broke it
once: its sheet said a narrower range than its neighbour of the same name, and the browser quietly drew neither what was
meant nor an error. Every test passed; two pictures laid over each other did not. **Held by** `first-hello` and `pages-ahead`.
**Look next** at the page after a press, which nobody has weighed.

### What they made and liked is not ours to take away (founder, 2027-01-01)

"Wait, I really liked my old onboarding experience, like with like the 4 things of like inspirations being fleeting and like
the 4 things. Why is it gone? Please bring it back." The intro's four steps (saved and forgotten, one tap, WAKA reads it,
the people who care about the same things) had been cut to one page on 2026-12-26 under "every single text and design component must earn its place", and
replaced by an example of two saves on 2026-12-28. Neither was shown to them as a loss. **The class: a general permission to
simplify used to remove a whole experience they had shaped by hand.** Making a thing plainer is ours to do; ending one they
made is theirs. REPLACES both rulings: the four steps are back with their own words, props and motions; the buttons stand
where the next page's do. **Held by** `onboarding-intro-skip`, `first-run`. **Look next**, before any redesign, at what the
screen was asked to be and by whom, and say what will be gone in the same message as what is new.
**And bringing it back means THEIR version** (founder, the same night: "4th is supposed to be meet others / i liked the prev
onboarding version which had less text"): the last copy in the history was ours, a rewrite of 2026-11-25 that had turned the
people into talking with WAKA. Go back to the version they made, not to the newest one before it was removed.
