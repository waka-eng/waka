# A report about me

Status: **In progress** (2026-12-29): it is a film the person makes of their own lines. The
server gives the lines to pick from (`GET /api/report/lines`, off unless `WAKA_REPORT=1`);
the film is at `/season-film`, in a build that says `VITE_SEASON_FILM=1`. Nothing of it is kept
on the server.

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

## The film

Chosen 2026-12-29 (the founder's round on the look): under ten seconds, their lines going
by like the credits, then what has not happened yet stands large and WAKA looks over it, holding on.
WAKA's own look and feel, no date, time or numeral on it; "OO의 겨울" stands. They press, and
nothing says one is due.

**They pick every line before anything plays.** A film that chose for them was tried first and
an independent review broke it: of 150 invented lines of pain or somebody's name, 131 went by,
and so did a speaker's words, WAKA's own and a pasted chat. Rules cannot hold that, so the
person does, and the rules only find what is worth picking.

**What they may pick** (`report-lines.ts`): short things they typed or answered, whole and word
for word, what they want first.
- Not read at all: what came in from another app, a list or an agent, and anything out of a
  talk, where nobody can tell which words were heard and which were thought. A pasted chat, a
  quoted line, and an answer WAKA worded and they only pressed give nothing. What a chat looks
  like is one rule for the import, the film and the decorated picture (`web/src/lib/chat-lines.ts`): every
  form of export the import reads, and one line copied by hand. "하린: 불 꺼진 가게가 좋아" gives
  nothing unless every word before the mark is a known heading ("오늘의 교훈"), so some lines of
  their own are lost with it: a word alone above a paragraph, a place before a dash.
- An inspiration that speaks of pain anywhere gives nothing, nor its photo (`fit-to-show.ts`).
- Somebody by name comes last and is marked, for the screen to ask about.
- **What gets through, and only the person can see:** pain said in words nobody listed, a bare
  name ("민수가"), a lyric typed with no sign of it.

A line is called a place or a saying only when it can hardly be anything else: on invented
lines labelled before the rules saw them, 0 wrong of 81, then 1 of 75 (mended); about half of
those that should have a heading have none. A want is a verb that makes, learns or tries
something beside a thing worth making: 1 wrong of 40 at the last count, 9 of 27 real ones
missed. One person wrote the rules and the lines, so real ones will do worse.

**Kept nowhere.** The server stores no film, no line picked and no report, so there is nothing
to export or erase, and what they did to it stays on their device. A report of pages (a title of
WAKA's, one model call, four tables) was built and taken out the same day: it stored what
nobody had picked, and no screen asked for it. Its last commit is 66e717f6.

**On the phone** (`web/src/pages/SeasonFilm.tsx`).
- Their lines stand in the dark, none lit. The ones they press light up and go by, nine at most;
  then one is picked, or written, for the last scene. One question at a time on one list. A
  circle on every line, and both questions on one page, were drawn and lost: two things to
  press in a row, and the same lines twice.
- **The lines they press and the film never leave the phone unless they post it**
  (`season-film-stays.test`). Even the photos are asked for before anything is pressed, the same
  ones whatever is, so a request does not say which line it was. What a server can see: the
  typeface is ninety-two files split by letter, and writing the last scene may ask for one or two the
  page had not used. That says a letter of a group was used, never which, or a word. Loading
  all of it first would close it and costs three megabytes, so it is not done.
- The picks stay on that device until they sign out, each with its inspiration: deleted there,
  forgotten here, and one deleted on another device when home opens.
- Somebody else in a line: the rule for a name knows few of them, so the page says it over every
  line, and one it does know is asked about once more before it plays (`names-someone.ts`).
- What they watch and what they post are one drawing (`film/draw.ts`), made from a clock. The
  phone's own encoder makes the file (`film/make-film.ts`) and a small writer of ours puts it in
  an mp4 (`film/mp4.ts`); no package. It is begun when they have watched it, because an iPhone
  opens its share sheet only inside a press. Where a phone cannot make one, the last picture goes.
- They ask for it from the top of the saved list. Home offers it once, on the evening the last
  talk ended, and never after a hard month: then the page says "옆에 있을게요. 보고 싶을 때
  봐요." first.
- "쿠키 영상" was left out: not everybody of forty-five knows it. It says "끝나고 나오는 장면".
- **The last shot is what a friend sees**: a story passes with no sound, as one still. WAKA first
  breathed on a window and wrote the line there, and at that size the line was smaller than WAKA.
  Now it is as large as a story holds, `waka.im` can be read, and both stand clear of what
  Instagram lays over a story (`film/last-shot.ts`). WAKA is larger here than its one size, and
  only here.
- **It never flashes.** Large bright words changing on black can bring on a seizure, so no more
  than three changes start in any second, each fades in, WAKA's light stays on under them, and a
  line of one phrase only arrives (`film-last-shot.test`).
- With less motion asked for, the last picture stands with its lines under it. A screen
  reader has the words in order.

**Try it on a phone:** `/season-film/try`, on dev only. An invented person's film, no sign-in
and no server; it makes the file and says how long it took, how large it is and whether the
share sheet opened, to be copied and sent by hand.

**What keeps it out of production.** Both pages are left out of a build that does not say
`VITE_SEASON_FILM=1` and `VITE_FILM_TRY=1` (`film-try-absent.test` builds it and looks), and the
server answers 404 without `WAKA_REPORT=1`. Then there is no way in, and nothing is said of it.

## Order

1. ~~The lines to pick from.~~ Done, off.
2. ~~The film: pick, play, share.~~ Built, off. No real phone has made one yet.
3. On for a few people, and their films looked at with them.

**Gate:** of ten films of invented people, nine readers of ten can tell whose each is.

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
- 2026-12-29, the last two seconds were drawn eight ways at the size a friend sees them, and
  the breath on the glass was replaced by WAKA looking over the line.
- 2026-12-29, built with no model; then made theirs to pick, after the review above.
