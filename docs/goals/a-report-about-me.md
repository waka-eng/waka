# A report about me

Status: **In progress** (2026-12-29): the drawing and the rules are built and joined to
nothing; no page opens one yet. Next is the server (see Order).

The founder, 2026-12-29: "Help me brainstorm how to make this product genuinely fun,
insightful to understanding themselves and their ambitions. ex) generate report about
me etc." then: "A report about me -> let them generate on demand".

## What it is

A person asks WAKA for a report about themselves whenever they like, and gets one
short thing worth reading twice: what has been pulling them, what changed, and the
ambition they keep coming near and have not said.

## Shape

It opens at once and arrives part by part, WAKA speaking. At most five parts, each one
or two sentences, each only when there is something true to say:

1. **What pulls you**: not a topic, the thing their inspirations have in common.
2. **What changed**: an earlier thought beside today's, and what moved it.
3. **Where you pull two ways**: two of their own inspirations that disagree.
4. **What you keep coming near**: the ambition their saves circle, offered as a guess.
5. **One question or one small thing to try this week**.

- Every sentence opens the inspirations under it. A sentence with none is not said.
- Each can be answered "내 얘기예요" or "아니에요"; a no never comes back, anywhere.
- No numbers, charts, types, percentages or labels for a kind of person. It must be
  impossible to swap with somebody else's: a sentence that would fit a stranger is
  refused by the bar that already stands.
- **Made to be posted.** The founder, 2026-12-29: "this is for 대학교 1학년. 무조건
  인스타에 올리고 싶은 감성 만들어야해". So each part is itself a 9:16 picture somebody of
  twenty would put in their story as it is, and the page IS those pictures, not a page
  with a share button. It is private until they post it; what they post holds only what
  they can see on it, never the inspirations under it, unless they put a phrase in.
- Past reports stay and can be read again: what a person was in winter is the point.

**What comes first** (the founder, the same evening: "이해하는것도 좋지만 결국엔 애들이
만들어서 그걸 공유하고 자랑하고 싶어야해", "자랑 가능이 젤 중요한듯", "이쁘고 감각적인거"):
1. they are proud to show it, 2. it is beautiful, 3. it helps them understand
themselves. So it shows THEIR photos, phrases and taste, and makes them look
interesting, not WAKA clever. What exposes them (where they pull two ways, what they
have not said) stays on the private side.

## On demand

- They press, it is written; no schedule, no reminder that one is due.
- **Asked again with nothing new saved or answered, it shows the one that stands**,
  at no cost, and says what would make a new one. Never a second version of the same
  days: a report that changes each press is a slot machine, not a mirror.
- With too few inspirations it says so plainly and gives what can already be said.
- It is written on the queue inside the existing ceilings; leaving the page loses
  nothing. If the ceiling is reached it says when, and keeps the ask.

## What a page is

Chosen for the founder, who may overrule it: the poster set. Each page is a 1080x1920
picture in one paper colour taken from the photo, with their words very large. The
posted pages leave the dark; the app around them keeps it. No date, time or numeral. No
추구미 as a heading: "OO의 겨울" stands.

- `poster` a title, whose winter, up to three things of theirs, one photo.
- `work` their photo as a work on a wall, with its name. With no photo their words are it.
- `turn` an earlier line and a later one. `want` an empty frame for what is not there yet.
- `pair` two lines that disagree. Private: never offered for posting.

Built: `web/src/lib/report-paper.ts` (the colour), `report-page.ts` (the drawing),
`report-parts.ts` (the data, both sides), `api/src/lib/report-pages.ts` (what may stand on
one). Seen on `packages/web/test/report-pages/` with ordinary invented people.

**What may stand.** Every line is cut word for word from what they typed or answered; only
the title is WAKA's, and it rests on two inspirations and takes a word from one. When no
title stands, a phrase of theirs is the title. A title is good when nobody else could
have it: "폐장 후", "악기 없음", "의자 두 개", "After closing". It is refused when anybody
could ("밤의 조각들"), when it is a kind of person ("고독한 산책자"), a picture they never
drew ("버려진 유원지"), or advice. Ten of each, with why, are in `report-pages.test.ts`.

**Never on a page:** loss, health, what the law calls sensitive, or anything cut from an
inspiration that speaks of them (`tooTender`); another person by name (code knows the
common shapes, the writer marks the rest, the person reads it before posting).
**A photo is offered** only when its stored description calls it a photograph, with
nobody in it, few words, and it did not come in from another app. A screenshot or a
post is theirs to choose and never chosen for them.

## Order

1. ~~The page drawn, and the rules for what stands on it.~~ Done, joined to nothing.
2. The server: one report kept per person and season, one call, the "아니에요" kept for good.
3. The page in the app: write it, turn the title, choose the photo, save the picture.
4. A few real ones, only with the founder's budget.

**Gate:** of ten reports on invented people, nine readers of ten can tell which person
each is about, and no sentence rests on nothing.

## Log

- 2026-12-29: written.
- 2026-12-29, what looks good to people of twenty (search summaries and articles, not a
  count of real stories): small plain type carefully placed over a film-like photo
  (Bustle quoting Instagram; Oricon); hand feel and grain against AI gloss (Sandoll,
  Creative Bloq); sentences worth copying out are something to be proud of (텍스트힙);
  taste as identity is why Wrapped is shared, and the strange and specific is what was
  missed when it went (Fortune, Fast Company); 추구미, who one is trying to become, is the
  everyday word nearest to ambition (대학내일20대연구소). Read as direction, not proof.
- 2026-12-29, the poster set and its rules built. 600 made pictures, ugly on purpose, each
  gave a paper with ink at 4.5 to 1 or more. The title's face adds 2.7 MB to what is
  shipped and is fetched only when a page is drawn: 60 to 200 KB for a whole report.
