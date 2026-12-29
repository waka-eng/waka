# People you share it with

Status: **In progress** (2026-12-29): the rules and the order of work are written; the drawings are being made; nothing is on.

The founder, 2026-12-29: "help me add a feature where the character says: i found
someone / 5 other people who have a similar top of mind! do you want to join this
chat / create a chat with them?" · "the chat function should clearly let user chat
with themself, chat with 1 other person, group chat, and a way to share group chat
link to let others join (if 1:1 chat, have option to create a group chat that can
add more people via unique link into it)" · "waka to nudge people to chat, meet up,
etc" · "everything needed to really find people who i share ambitions with".

## What it is

WAKA finds people whose top of mind is close, asks both sides, opens the talk so
nobody has to write the first line, stays in it, and gets them to meet.

## Rules

1. **Off until a person says yes, once.** Finding people reads their top of mind for
   closeness. It reads only those who turned it on, and it is behind a flag the
   founder turns on (`WAKA_PEOPLE`).
2. **Nothing private is shown.** Closeness is computed; words are not passed on. What
   another person sees is one line the person saw and approved WHEN THEY TURNED IT ON,
   can change at any time, or nothing. WAKA may show that line when it finds someone, so
   a yes is never blind. No
   saved thing, principle or chat with WAKA ever goes into a chat between people,
   unless its owner puts that exact thing there.
3. **A one-sided yes is never shown.** Not now, silence and never looking are the
   same to everyone else.
4. **A colour first, a name when both choose.** The colour is drawn anew for each chat,
   so nobody is recognised from one to another. In a program of people who already see
   each other's names, the name.
5. **WAKA is in the chat and says so.** Everyone is told before joining that WAKA
   reads this chat in order to help. What is said there does not become anybody's
   top of mind, signal or principle.
6. **Reachable at all times:** leave, mute, block, report. Blocking works both ways,
   ends a talk of two, and the two are never matched again or put in a group together
   by WAKA.
7. **Adults only**, as the terms already say.
8. No percent, score, ranking, streak or "seen by". How many people is said only when
   it is people one could talk to now.

## The kinds of chat, in one list

| Kind | Who | How it starts |
| --- | --- | --- |
| Alone, with WAKA | the person | as today; nobody else can ever be added to it |
| Two | the person and one other | both said yes to WAKA's introduction |
| Group | three to twelve | WAKA gathers those who said yes; or the person starts one and sends its link |

- **From two to a group starts a new chat.** What the two said to each other stays
  between them; the new chat begins empty, and whoever makes it sends its link to the
  other like to anyone (asking for both to want it would show one person's wish). A link never opens
  a talk of two.
- **A group's link** is random, works for seven days, can be made anew or turned off
  by whoever started the group, and stops when the group is full. Before joining, a
  person sees what the group is about and who asked them, never the messages or the
  members' names. Someone new reads from when they joined, and the
  answers to its first question once they have given their own; whoever answers it is
  told so before they do. WAKA itself gathers three to five.

## What WAKA says in it

1. **Opens:** one question both can answer in a line. Each sees the other's answer
   after giving their own.
2. **When it goes quiet:** once, with something new: what two of them said that meets,
   or a small thing to answer. Never twice in a row, never at night.
3. **Toward meeting:** when two have talked, or are about to be in the same place, one
   suggestion with a time and a place, answered by a press.
4. **After:** "만났어요" by either; then what stayed with them, for their own keeping.

Times, places and "same bus" are written by code. Only (2) may ask a model, inside the
existing ceilings, and at most a few times a chat a day.

One idea runs through all of it: **an answer is shown when both have given one** (the
first question, times to meet, names, meeting again). So no press ever stands visibly
unanswered. "답 대신 인사하기" is an answer too. One that is never met closes quietly.

Leaving and blocking erase a talk of two for both. A report keeps a copy of what was
reported for the person who reads it, until it is dealt with; people are told so.

The pale bubble is always WAKA; people's words stand on the dark in their colour.
In the list, people stand on top, and talks alone with WAKA stay as they are today.

## Order

1. Matching that knows the week (`claude/who-is-near`).
2. Drawings of the whole story and a prototype; the founder looks.
3. The ground: people, chats, members, messages, links, blocks, reports, erasure,
   export, tenancy held by the database. No screen.
4. The list of chats and the chat itself, for two and for a group.
5. WAKA finds someone and says so on home; the yes; the first question.
6. WAKA's nudges; meeting; after.
7. Telling someone who is not looking that a message came.
8. Five people try it.

**Gate before anyone is let in:** a privacy test on what the server returns for every
route, as a member, a former member, a blocked person, a stranger with an old link,
and a person who never turned it on.

## Only the founder can decide

- **Being told outside the app** (a phone notification or an email). Without it a
  message waits until the other person happens to open WAKA, and most talks will die.
- **Who reads reports**, and how fast.
- **The privacy policy and terms**: chats between people, WAKA reading them, how long
  they are held, and sharing between strangers, read by the lawyer in Korean.
- **When it is turned on**, and for whom first.

## Log

- 2026-12-29: drawn (three ways for each moment, one story, a prototype for both sides);
  five rules above changed by what the drawings showed. The terms say 18, not 19.
- 2026-12-29: written. `introductions.ts` (one other person, no names, both approve
  one line, off) and `meetings.ts` (the week) exist and are built upon, not beside.
