# Journeys and key moments — 2026-12-06

Three simulated people walked the real product on the local stack
(`http://localhost:3010`, production build, **no model provider**): a
phone-first saver (iPhone 13 emulation), a desktop writer who reviews weekly
(1440×900), and a skeptic arriving cold. Every journey below was actually
performed with Playwright; press counts are real taps/clicks/keys, seconds
are wall-clock from the first press (typing excluded unless stated).
Scripts and screenshots: `/tmp/claude-0/s/691559262407/scratchpad/journey-agent/`
(`shots/` holds every frame; `s-*.png` are contact sheets).

The yardstick is the founder's promise: *save every raw inspiration with the
lowest friction; they become top of mind; those become principles; an agent
using my principles acts like me. Raw inspiration = the moment my heart
reacts, even if I don't know why.*

**Side effects of the walk:** two cold accounts were created
(`cold-1796543930964@…`, `cold-1796543993526@…`); the seeded account gained a
link, two texts, a long thought, three photos, one shared item and one chat.

---

## 0. The one-paragraph finding

The product's **capture** is close to the promise (2–3 presses for text and
photo). Everything *after* capture is carried almost entirely by model
output, and the product has no designed state for when the model is late,
refuses, or is absent. So today, for all three personas, the experience is:
save → "Saved · Chat about this" (the exact generic line the founder rejected
on 2026-12-06) → twenty seconds later "Nothing to say yet. Save a few more
things." — at save six, at save twelve, forever. The skeptic gives three
answers, signs up, watches "Thinking… Usually a few seconds." for twenty
seconds, and is dropped on home with a request to **import more**. Nobody
is ever told one true thing about themselves. Locally that is the missing
provider; in production it is what happens on every save whose line misses
the three-second window or fails the anchor gate, which by design is often.
The highest-leverage work is not more model features; it is (1) making the
moments that *do* have a reaction actually show it, (2) giving every
key moment a truthful non-model state built from what the system already
knows, and (3) moving the new question's rarity rules from the prompt into
code.

---

## 1. Key-moments map

Legend for **Carry**: D = design (layout, motion, copy, what is shown/hidden,
fewer controls), A = algorithm (what the system computes and says), D+A = both.
"Lands?" is judged on what was observed, with the production behaviour read
from code where the local stack cannot show it.

| # | Moment | Persona | Transition in | What happens today | Lands? | What should happen | Carry | Transition out |
|---|---|---|---|---|---|---|---|---|
| M1 | **First glance** (cold) | C | URL / link | Four-frame intro: "How many things have you saved and never looked at again?" → "Here, saving is one tap" → "I read what you save and tell you what's on your mind" → "You can talk through…". Language picked here, asked again after sign-up. | Partly. Clear, calm, but 4 presses before anything is *done*, and it promises a read it then fails to deliver (M4). | Two frames max, or let the first question *be* the intro (the creature asks; the frames become its first line). Ask language once. | D | Start → Q1 |
| M2 | **The heart-reacts capture** | A, B, C | Bar tap / share sheet / photo icon | Text: 2 presses. Photo: 3. Link paste: 3 (4 on real iOS: long-press + Paste). Share sheet: **4, and nothing is saved until the 4th** (see M2b). | Text/photo: yes. Share: no. | Share-sheet arrival saves in one press with the *why* optional, not gating. | D | M3 |
| M2b | **Share-sheet arrival** | A | Another app's Share → WAKA | Bubble: "Want to say why?" + quote + **Add words · Not this**. There is no "save" verb. "Add words" opens the notepad which asks again: **Add words · Just save it** + Save. | No. The person who wanted 3 seconds reads two questions and no save. Law 1 ("Add words" appears twice and means two things). | Bubble: quote + **Save** · Add words · Not this. Save is one press; security rationale (any page can open `/share`) is preserved because a press is still required. | D | M3 |
| M3 | **The instant after saving** (the new feature) | A, B | Save press | "Saved" + **Chat about this** for 20 s (`KEPT_STAY_MS`), then the creature's resting line, which for every account without a top of mind is **"Nothing to say yet. Save a few more things."** The reaction line is looked for only 3 s (text) / 15 s (media) (`REACTION_WAIT_MS`), so any line slower than one fast queued model call never appears in the moment it was written for; it is said "late" on the next visit. | No (locally: never; production: only when the line wins a 3-second race and passes the anchor gate). The fallback is precisely the generic "Saved / Chat about it" the founder ruled out. | (a) Keep looking for the line for as long as "Saved" is on screen (20 s), and swap it in with the bubble's own light, not a jump. (b) When there is no line, "Saved" shows *the thing itself* (its picture or first words, as the close-to row already does) instead of a chat invitation — proof it is held, zero template. (c) Never follow a save with "Save a few more things." | D+A | Leave app (A) / next save / chat |
| M3q | **The one contrastive question** | A, B | Line landed with an `ask` | Readings as one-press foot rows + "Something else"; pick is stored as a weak reflection; unanswered costs nothing. How often it asks is decided **only by the prompt** ("Ask ONLY when those readings genuinely diverge", `queue/gemini.ts:2245`). No burden cap, no skip streak, no holdout, no "home is already asking" check, no 24 h limit. The model's `readings` are **thrown away** when it does not ask. | Not observable locally. Shape is right (ClaimSlip register, Law 11); rarity is not enforced. | Enforce rarity in code (research: "the gate must be explicit code, not a prompt"); store `readings` every time as the save's why-hypotheses even when silent. | A | M3 → home |
| M4 | **First time it says something true about you** (cold) | C | Name → Continue | "Thinking… Usually a few seconds." → at 12 s "Taking longer than usual. Your reading will be on home." → at 20 s home, whose bubble is the **import ask** ("Saved things in other apps? Bring them here…"). The reading never arrives locally; the promise "will be on home" is not kept, and nothing on home says it is still coming. | **No.** This is the moment the skeptic decides. They gave three intimate answers and the product asked for more work. | (a) If the read is not back, home's first line is a holding state that *is* true: the three answers' own words drifting as three lights ("I'm reading these three"), not an import ask. (b) Import ask only after the person has received something. (c) A model-free "first read" fallback is the wrong fix (founder rejects templates); the right fix is a first-read path with a tighter budget and retry, plus an honest wait. | D+A | Home (M5) |
| M4b | **Losing the three answers** | C | Reload / app switch to Photos on iOS | Answers live in page memory only (`lib/onboarding-answers.ts`, deliberate). A reload at any point up to "What should I call you? → Continue" silently restarts at **Begin**: verified twice (reload after Q3; answers not on server at the name step). | No — silent data loss at the most fragile moment, and iOS Safari reloads tabs evicted while the photo picker is open. | Hold answers in `sessionStorage` (survives reload, not new tabs, never sent pre-account) or at least say "I lost those, sorry" instead of restarting the intro. | D+A | — |
| M5 | **Coming back the next day** | A, B | Open app | Home: resting line (top of mind, or "Nothing to say yet…"), a late reaction line said once if one landed after they left, the review invite "I have a question for you. / Ask me" when claims exist, and a 3–4-dot line carousel: activity ("You saved 10 inspirations today." / "a new signal was spoken") and "Which principles are guiding you lately? / See all" (shown with zero principles). | Partly. The *late line* is the best thing here and it is invisible to anyone who didn't save yesterday. The carousel's activity line is a count (numerals law) using banned product words (`signal`, `memories`). | First line on return = the newest thing the system learned *about them* since last visit (late line, a signal that moved, an answer it used), else silence. No counts. No principles prompt when there are no principles. | A (what) + D (silence when nothing) | Review / save |
| M6 | **Finding an old save** | A, B | Handle "N inspirations" → row, or search | 2 presses to a save. The save opens as an **editable blank page** with its text, a date and a disabled Save. Nothing says what came of it: no reaction line, no "close to", no question it answered, no theme it feeds. Search is lexical: "patience" finds the cabin; **"craft that takes time" → "Nothing here matches that."** Links render as raw URLs. | No. Opening a save is the moment the archive could prove it *understood*; today it is a text editor. | Under the save (read-only, quiet): its reaction line if any, its answered question, the one save it is close to, and the theme it feeds by name. Search falls back to meaning (signal embeddings already exist) when words find nothing. Links show hostname from the URL even when the read failed. | D+A | Back → list → home (2 presses) |
| M7 | **Seeing a pattern/top of mind** | A, B | Home resting line | Not reachable locally (no model). By code: a reading with Edit · Remove · Write a new one, "From n inspirations". | n/a locally | Keep; drop the numeral. Until it exists, render emerging signals as forming light (the system knows them; it shows nothing). | A+D | Review |
| M8 | **Seeing a principle** | A, B | Star (right edge) | Empty: "Save a few more things. Your first principle comes from patterns in them." after 12 saves. The way out is **the same star, moved to the left edge, now labelled "Home"** (aria only). | No. "Where am I? How do I get back?" — the star is both the door in and the door out; no word "Back" (Law 2, Law 1). | Visible "Back" in the same place every overlay puts it (bottom-left, as Saves/Settings/Chat do). Empty state names what is forming, not a quota. | D | Home |
| M9 | **Correcting the product** | A, B | Review sitting / reading Edit / reveal "Not quite" | Locally unreachable (review requires model claims; `?open=claims` drops to home). By code: ClaimSlip left/right, reading Edit/Remove. | n/a locally | Unchanged design; the *algorithm* should use corrections as negatives (research rank 4). | A | Home |
| M10 | **Deciding with it** (chat) | A, B | Chat button / "Chat about this" / Past chats | Chat: 3 presses to send. Failure state is honest: "WAKA can't reply right now. Your message is still here." From Past chats → a chat → **Back lands on home, not Past chats** (Law 2). | Failure copy lands; navigation does not. | Back returns where you came from. | D | Home |
| M11 | **The week** (desktop reviewer) | B | Sunday | WeeklyCard ("This week you came back to … / From n inspirations") is a shareable picture, offered only when the server wrote a line. Without a model there is **no weekly surface at all**: no review, no "this week" list, `/days` is a 120-dot calendar of "Nothing saved". | No for persona B. They have nowhere to sit for ten minutes. | A weekly sitting that works on saves alone (the week's saves, one per card, "still true / not anymore") and becomes the research's blind forced-choice slot when principles exist. | D+A | Review |

---

## 2. Friction log by journey

Counts are presses (taps, clicks, keys that act). "?" lines are verbatim
moments of confusion from the persona's seat.

### Persona A — phone-first, 3-second saves (iPhone 13)

| Journey | Presses | Time | Notes / confusion |
|---|---|---|---|
| A1 Save a link (paste) | 3 (4 on real iOS) | 1.2 s chrome | Composer placeholder says "What stayed with you?" while the bar said "Save an inspiration" (two names for one field). Saved as a **raw URL**; link read failed (`ENOTFOUND`, local network) and the failure is invisible. Bubble: "Saved · Chat about this", 20 s, then "Nothing to say yet. Save a few more things." **? "I just saved. Why is it telling me to save more?"** |
| A2 Save a text | 2 | 1.1 s chrome | Same bubble arc. Polling stops at 3 s; a real model line arriving at 4 s is never seen. |
| A3 Save a screenshot (home) | 3 | ~1.7 s | Photo icon → picker → composer with optional "Say something about it" → Save. Good: the why is optional and beside the picture. Bubble held "Saved" 15 s waiting for a picture read that never came. |
| A4 Share sheet from another app | 2 (OS) + **2–3 in WAKA** | ~6 s | "Want to say why? · Add words · Not this". **? "Did it save? Where's save?"** Pressing "Add words" opens a notepad asking "Add words · Just save it". The shared text is set in a serif display face no other surface uses (Law 5). |
| A5 Open the save just made, come back | 2 in, 2 out | 4.3 s | Handle "N inspirations" is the only way in (a numeral). Save opens as an editor. Back → list, Back → home. **? "Is this editing it? Did I change something?"** |
| A6 Search | 2 + typing | 2–3 s | "patience" → 1 hit. "chair" → 1 hit. "craft that takes time" → "Nothing here matches that." **? "I know I saved something like this."** |
| A7 Chat | 3 | 3.5 s | Enter inserts a newline on phone (fine); send is the arrow. Failure copy honest. |
| A8 Principles | 1 in, 1 out | — | Out is the star on the left, aria "Home". **? "How do I get back? Is the star a button?"** |
| A9 Line dots | 1 each | — | Dots are unlabeled; line 2 "You saved 10 inspirations today."; line 3 asks about principles that do not exist. **? "What are these dots?"** |
| A10 Settings / Connect | 1 in, 1 out | 1.5 s | Clear, real "Back". Account row shows "Audit" (display name) over email. |

### Persona B — desktop writer, weekly reviewer (1440×900)

| Journey | Presses | Time | Notes / confusion |
|---|---|---|---|
| B1 Write a long thought | 2 (click bar, ⌘Enter) | 0.9 s chrome | Typing on home with nothing focused does **nothing** (no type-to-capture). ⌘Enter works; "Saving…" then "Saved · Chat about this". A 300-character reflective thought gets the same "Saved" as a URL. |
| B2 Past chats | 3 in (Chat → Past chats → chat) | 4.6 s | **Back from the chat goes to home, not Past chats** (Law 2: back where you came from). |
| B3 Open and edit an old save | 2 in + 1 click into text + ⌘Enter | ~3 s | Note opens unfocused; keys typed before the click are lost. Huge empty page: one line of text top-left, nothing about what it meant. |
| B4 How WAKA works | 2 | 3.4 s | Good, plain. Promises "After a few saves, the creature tells you what's on your mind" — false at twelve saves locally. |
| B5 Weekly review | **unreachable** | — | Review needs model claims; WeeklyCard needs a server line; `/days` is a calendar of empty dots. **? "Where do I sit down with my week?"** |
| B6 Days view | URL only (`/days`) | — | 120 buttons named "Aug 10, 2026, Nothing saved". Not linked from home except via the saves list's dot row. |

### Persona C — skeptical cold visitor (iPhone 13, fresh context)

| Journey | Presses | Time | Notes / confusion |
|---|---|---|---|
| C1 Arrive → first answer saved | 6 (Begin, Next, Next, Start, bar, Save) | 11 s + typing | Four frames before doing anything. After Save there is **no acknowledgement** — the next question just replaces the first. |
| C2 Three answers (text, text, photo) | 10 | 22 s + typing | Photo answer: "Nice. What about it stuck with you?" — fails the product's own question gate (`GENERIC_ASK` matches "what about it"; `GENERIC` forbids "Nice"). Law 3. |
| C3 "Want me to remember this?" → email account | +3 (Use email, Remember with email, Continue after name) | 29 s | Name and language asked *after* sign-up; language was already chosen at Begin. **Answers not on the server yet at the name step; a reload here loses all three.** |
| C4 First read | 0 | **20 s of "Thinking…"**, total 52 s / 13 presses | Then home with the import ask. **? "So what did you read?"** Not one sentence about them. |
| C5 Reload after Q3 (control test) | — | — | Back to "Begin", answers gone, no word said. |

---

## 3. The ten highest-leverage changes, ranked

Ranked by (moments fixed × personas affected × how often the moment occurs)
÷ cost. Each names where to change it.

### 1. Let the post-save line actually reach the person — BOTH

The reaction is the product's answer to "the moment my heart reacts", and it
is raced against a 3-second timer on a queued model call. Lines that lose the
race are stored and said *tomorrow*, which turns the reaction into a
non-sequitur.

- **Algorithm:** keep polling while "Saved" is on screen, not 3 s: tie
  `reactionLooks()` to `KEPT_STAY_MS` (20 s) — `packages/web/src/lib/kept-bubble.ts`
  (`REACTION_WAIT_MS`, `MEDIA_REACTION_WAIT_MS`), consumed at
  `packages/web/src/pages/Home.tsx` (`reactTo`, `reactionPending`, ~6502–6574).
  Give the save-reaction job queue priority over background derivation
  (`packages/api/src/lib/queue.ts:819`, `enqueueSaveReaction`).
- **Design:** the swap-in is a change of light in the same bubble (motion
  explains: "it was thinking about what you saved"), not a jump.
- Measure: share of written lines that were *seen in the moment* vs. said late.

### 2. Replace the generic fallback with the thing itself, and never follow a save with "Save a few more things" — DESIGN

When there is no line (no model, refused by the gate, late), the bubble is
"Saved · Chat about this" — the exact line the founder rejected — and then
reverts to "Nothing to say yet. Save a few more things." on every save,
however many there are.

- Under "Saved", show the save's own picture or first words (the
  `jar-char-bubble-close-to` row already renders exactly this shape for a
  cited save) — `Home.tsx` ~10589–10660. Keep "Chat about this" only when a
  line exists to open on.
- After a save, the resting line must not be the not-enough quota: suppress
  `worldFormingNothingAdopted` / `worldPersonalReadingNotReady`
  (`packages/web/src/lib/i18n/messages/en-US.json:411,509`) for the rest of
  the visit after a save; let the creature be quiet instead.

### 3. Make the new question rare in code, and keep its readings — ALGORITHM

The research is explicit that "ask only if useful" in a prompt does not hold;
today the prompt is the only gate (`packages/api/src/queue/gemini.ts:2245`).
`gateSaveReactionAsk` checks *quality*, not *frequency*.

- In `writeSaveReaction` (`packages/api/src/lib/save-reactions.ts`, before the
  insert at ~line 134) drop the `ask` when: a question was stored for this
  profile in the last 24 h (cap ~1/day, ~3/week to start); the last three
  asks went unanswered (back off); the save came in a burst (≥2 saves in
  60 s, or `source = share`); or a review/claim is waiting (Law 11, "a page
  gets one ask"). All derivable from `saveReactions` rows
  (`packages/api/src/db/schema-save-reactions.ts`).
- Hold out a deterministic ~10% of eligible saves from ever asking, and record
  that they were held out, so cost and value can be measured.
- Persist `readings` (the model's competing whys) on every reaction, asked or
  not — they are the research's per-save "why" rung (rank 2 there) and are
  currently discarded after parsing (`gemini.ts:2301`).

### 4. Rescue the skeptic's first read — BOTH

The moment that decides whether a cold visitor stays (M4) currently ends in
an import request.

- **Design:** if the read is not back when home opens, home's first line is
  "I'm still reading your three" with the three answers' first words as the
  three lights the reading screen already draws (`OnboardingRead.tsx` ORBS);
  the `ImportAsk` must not take the bubble until something was read
  (`Home.tsx`, the `ImportAsk` branch near 10530; `worldImportAsk`).
- **Algorithm:** the first read waits on derivation before refreshing
  (`packages/web/src/lib/first-read.ts`); give onboarding saves a fast lane
  and one retry so the 20 s patience (`FIRST_READ_PATIENCE_MS`,
  `pages/Onboarding.tsx:94`) is usually enough; when it lands later, home
  announces it once (the late-line mechanism already does this for reactions).

### 5. One-press save from the share sheet — DESIGN

Share arrival costs 2–3 in-app presses and offers no "save" at all in its
first screen (M2b).

- Bubble at `Home.tsx` ~10548 (`worldShareArrived`, `takeOfferedShare`):
  **Save** (keeps it as-is, one press) · Add words · Not this. Drop the second
  "Add words / Just save it" chip row in the notepad when the person already
  chose. Copy keys `worldShareAddNote`, `worldShareNotThis`
  (`en-US.json:866–868`). Render the shared text in the same Jost body face
  as every other note (Law 5).

### 6. Don't lose the three onboarding answers on reload — BOTH

`lib/onboarding-answers.ts` holds them in page memory by decision; the walk
showed a reload restarts at Begin with no word said, and the answers are not
uploaded until after the name step.

- Hold them in `sessionStorage` for the tab (still never sent before an
  account; still discarded on "Not now"), and resume at the step reached
  (`lib/onboarding-progress.ts`). If kept in memory, then at minimum: upload
  immediately when the account is created (before the name step,
  `pages/Onboarding.tsx` keep/upload sequence), and on a cold restart say
  "I lost what you told me — sorry" instead of replaying the intro.
- While here: ask language once (it is asked at Begin and again at the name
  step), and acknowledge each answer as it is saved (C1: the question simply
  changes).

### 7. An opened save shows what came of it — BOTH

Finding an old save (M6) is where the archive can prove it understood; today
it is an editor.

- **Design:** `components/NotePage.tsx` / the saved-note branch in
  `components/SavesOverlay.tsx`: below the text, read-only and quiet — the
  reaction line (`GET /inspirations/:id/reaction`), the answered question
  (reflections), the one save it is close to (`connectsTo`), and the theme it
  feeds by name. Open the note read-first; editing on a deliberate press, so
  "Did I change something?" cannot arise. Links render a hostname card from
  the URL even when enrichment failed (the share notepad already draws one).
- **Algorithm:** expose "the signal this save is evidence for" on the
  inspiration detail (signal evidence rows already exist).

### 8. Search that finds by meaning when words fail — ALGORITHM

"craft that takes time" finds nothing, though two saves are exactly that.
Archive search is `to_tsvector('simple', …)` only (`docs/data-model.md`,
Archive search).

- When lexical search returns nothing (or few), fall back to embedding
  similarity over saves (the embedding index work in `docs/data-model.md`,
  "Embedding index migration", is the substrate) and label the fallback
  quietly ("Close in meaning"). Code: `packages/api/src/lib/inspiration-search.ts` and
  `components/InspirationSearch.tsx` for the label.

### 9. Every overlay exits the same way, and Back returns where you came from — DESIGN

- Principles: the exit is the star moved to the left edge with aria "Home"
  (`components/PrinciplesOverlay.tsx:245`, `aria-label={say("worldBackHome")}`). Put the same
  bottom-left "Back" that Saves, Settings, Connect and Chat use (Law 2, Law 1).
- Chat opened from Past chats: Back goes home (`components/ConversationPanel.tsx`
  / `ConversationsOverlay.tsx` back handling). It should return to Past chats.
- The line-carousel dots are unlabeled buttons; line 3 asks "Which principles
  are guiding you lately?" with zero principles — hide that line until one
  exists (`promptLines`, `Home.tsx:1810`).

### 10. Numerals and banned words out of the spoken lines — DESIGN (with a gate)

Founder law: *states render, numerals never*; copy rules ban "signal",
"memory", "note" in the creature's voice. Observed: "10 inspirations" under
the handle (`worldBarKeptCount`, `en-US.json:846`), "You saved 10
inspirations today." and "a new signal was spoken" / "your signals found N
more memories behind them" (`packages/api/src/lib/the-weather.ts` `tellCounts`,
~190–230), "From n inspirations" on readings and the week card
(`worldReadingFromCount`, `en-US.json:855`). Also the onboarding photo prompt
"Nice. What about it stuck with you?" (`onboardingPhotoAsk`, `en-US.json:83`;
`worldMomentAsk:485`) fails the product's own `GENERIC_ASK`/`GENERIC` gates in
`save-reaction-gates.ts` (Law 3).

- Apply Law 7: run the reaction gate's `BANNED_WORDS` and digit rule over the
  weather sentences and i18n strings the creature speaks, as a test, and fix
  the set in one commit.

### Just below the line

- **Weekly sitting for persona B (D+A).** No weekly surface exists without a
  model. A ten-minute sitting over the week's saves ("still true / not
  anymore", ClaimSlip register) is buildable today and is where the research's
  blind forced-choice belongs once principles exist (`Home.tsx` `reviewing`,
  `WeeklyCard.tsx`).
- **Type-to-capture on desktop (D).** Typing on home with nothing focused
  should open the notepad with the keystroke (`Home.tsx` keydown listener
  ~7337 already filters editable targets).
- **Name the empty state's reason (D+A).** "Nothing to say yet. Save a few
  more things." is shown whether the cause is too few saves or reading being
  unavailable; the pipeline knows which (`ReadingPausedNotice` exists).
  Emerging signals exist and are never shown; rendered as faint forming light
  they would answer "is anything happening?" without a numeral.

---

## 4. Where design ends and the algorithm begins

Read across the map, the split is consistent:

- **Design owns the transitions** — what is on screen in the seconds after a
  press, and what the screen does when the algorithm has nothing. Every
  failed moment above (M3, M4, M6, M8, M11) fails first in its *empty or late
  state*, which no model improvement fixes.
- **The algorithm owns three things design cannot fake:** whether there is a
  line in time (latency and priority), whether a question is rare (code-level
  burden rules), and whether the archive can find by meaning and say what a
  save fed. Each of those has a concrete, cheap first step above.
- **Neither should paper over the other.** The founder has rejected templated
  lines; the design answer to "no line" is to show the save itself, not to
  invent a sentence. The algorithm answer to "the question is annoying" is a
  code gate, not softer wording.
