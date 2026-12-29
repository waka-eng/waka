# A report about me

Status: **In progress** (2026-12-29): the server (`/api/report`) and its film are
built. Neither is in production: the privacy policy must first say WAKA keeps reports, and no
real phone has made a film yet.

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

Its look is open. What holds: WAKA's own look and feel (the founder, on seeing coloured
papers and a serif: "아냐 그래도 내 와카 프로덕트 look and feel은 유지해야해", "이건 너무
그냥 딴판임.."); no date, time or numeral on it; no 추구미 as a heading: "OO의 겨울"
stands. The server serves words and photos and nothing about how they look:

- `poster` a title, whose winter, up to three things of theirs, one photo.
- `work` a line of theirs with its photo. With no photo their words are it.
- `turn` an earlier line and a later one. `want` a thing that is not there yet.
- `pair` two lines that disagree. Private: never offered for posting.

Built: `web/src/lib/report-parts.ts` (the data, both sides), `api/src/lib/report-pages.ts`
(what may stand), `reports.ts` (made, kept and changed), `report-writer-request.ts` (the
one call, off). `docs/generation.md` has the numbers.

## The film

Chosen 2026-12-30 (the founder's round on the look): under eight seconds, their lines going
by like the credits, then WAKA breathes on the glass and writes what has not happened yet.
The server gives it as words, with no model (`film` in `/api/report`; `report-film.ts`,
`report-phrases.ts`):

- **Up to six lines**, those with no heading first, then places, then things said, each short
  to long. A line is called a place or a saying only when it can hardly be anything else.
- **The last scene** is one want of theirs, word for word: a verb that makes, learns or tries
  something, beside a thing worth making or a word for some day; not a chore, not dark, not
  about somebody, not since done. What they handed WAKA to hold will come first, once that is
  here. With none it is null and the screen asks for one: nothing stands in for it.
- **How often it is wrong**, on invented lines labelled by hand before the rules saw them.
  Headings: 0 wrong of 81, then 1 of 75 (mended); about half of the lines that
  should have one were left without. Wants: 12
  wrong of 40 that were no such want, then 16 of 38 harder ones; mended both times; then 1 of
  40, with 9 of 27 real ones missed. One person wrote the rules and the lines, so real ones
  will do worse. A name with nothing after it ("민수가") is not seen as one: the person sees
  every line before it is posted.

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

## The film

A film of about eight seconds at `/season-film`: their own lines go by like credits, then WAKA breathes on
the glass and writes the one thing still to come. What they watch and what they post are one
drawing (`web/src/film/draw.ts`), made from a clock.

- **Made on the phone** by its own video encoder (`film/make-film.ts`) and put in an mp4 by a
  small writer of ours (`film/mp4.ts`); no package. It is begun when they have watched it,
  because an iPhone opens its share sheet only inside a press. Nothing leaves the phone until
  they post. Where a phone cannot make one, the last picture is what goes.
- **The lines and the last scene come from the server** (`ReportFilm`), by rules. A line it is
  not sure of has no heading. With no plain want WAKA asks for one line and never guesses;
  what they write or leave out stays on that phone. The want comes whole; they can put it in fewer words.
- **They ask for it** from the top of the saved list. Home offers it once, on the evening the
  last talk ended, and not after a hard month: then the page says "옆에 있을게요. 보고 싶을
  때 봐요." and plays only at a press.
- "쿠키 영상" was left out: not everybody of forty-five knows it. It says "끝나고 나오는 장면".
- Nobody else is in it: the last scene is changed by writing it, never picked from the lines
  the server kept out. A bare first name is not seen by the rules; they can read every line.
- With less motion asked for, the last picture stands with its lines under it. A screen
  reader has the words in order.

**Try it on a phone:** `/season-film/try`, on dev only. An invented person's film, no sign-in
and no server; it makes the file and says how long it took, how large it is and whether the
share sheet opened, to be copied and sent by hand.

**What keeps it out of production.** The two pages are left out of a build that does not say
`VITE_SEASON_FILM=1` and `VITE_FILM_TRY=1` (`film-try-absent.test` builds it and looks). The
report's addresses answer 404 on any stage but dev (`api/src/lib/reports-open.ts`); no variable
opens them, only a change to that file, made together with the policy.

## Order

1. ~~The rules for what stands on it.~~ Done.
2. ~~The server: one report kept per person and season, made of their own phrases at once;
   the one call behind `WAKA_REPORT_WRITER`, off.~~ Done.
3. ~~How it looks: explored widely.~~ The film, sent to the founder.
4. ~~The page in the app: watch, leave a line out, change the last scene, be asked about
   anybody else on it, save or share.~~ Built, closed.
5. A few real drafts read, only with the founder's budget, before the flag is on. The
   privacy policy must first say WAKA keeps reports.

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
- 2026-12-29, a poster set in coloured papers with a serif title was drawn and refused by
  the founder: it was not WAKA. Taken out whole.
- 2026-12-29, the server built, with no writer needed.
- 2026-12-29, the film built. The same code made a playable 1080x1920 file in Chrome and in
  WebKit on a computer (4 to 8 MB). A phone is still to be tried.
