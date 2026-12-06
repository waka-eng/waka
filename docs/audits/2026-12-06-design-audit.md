# Design audit: simplicity, consistency, clarity, cleanliness, and transitions

2026-12-06. Read-only audit of `packages/web`, run against the local stack
(`localhost:3010`) at **390×664 (iPhone 13 emulation, touch), 768×1024 and
1440×900**, deviceScaleFactor 1, with the seeded audit account. No model
provider runs locally, so readings, principles and reactions are judged in
their empty states.

**Baseline.** The tree changed while I audited. Commit `20a4e2d` ("One way
back on every surface, the bar row everywhere, a calmer door") landed
mid-audit. Every measurement below is taken **after** `20a4e2d` unless it is
marked *(HEAD~1)*. That commit fixed real things: the login door, the
compose and note Back moving out of the pill, and `SurfaceHeader`'s corner
X/< becoming a Back at the foot. It also left a lot open, and introduced one
new P0.

Screenshots live in
`/tmp/claude-0/s/691559262407/scratchpad/design-agent/`, below called
**`$S`**. Contact sheets are `$S/sheet*.png`. Filmstrips are
`$S/film-phone-{a,b,c}.png` and `$S/film-desk-{a,b}.png`, with
per-frame geometry in `$S/film/{phone,desktop}/geo.json`. Injected-CSS
fix checks are in `$S/fix/`. Probe scripts are `$S/probe*.mjs`,
`$S/film.mjs` and `$S/verify*.mjs`.

---

## 0. The diagnosis in four sentences

1. **There is no single "bar line" rule.** Home's bar is `position: fixed`.
   The chat row floats in the flow, the chats-list row is `sticky` inside a
   box 48px short of the screen, and the saved note's row sits in the flow
   under its content. So the bottom row lands in four places, and one of
   them is off the screen.
2. **"Back" exists in three materials and two positions.** It is a quiet
   word left of a pill, a raised pill alone in the centre, and a star
   labelled "Home". The founder's standing rule (`ChatBar.tsx` header,
   2026-11-30) names only the first.
3. **On a phone the bar row is centred, but the pill is not.** Back takes
   the left gutter and nothing balances it. The pill's mass sits 22px right
   of the creature's axis. That is "mobile is not centered unlike the
   desktop version", and at 1440 the same 28px offset is too small to see.
4. **Controls are added per screen and never subtracted per product.** Home
   carries 11 presses, the writing page 8, and the chat a menu with one item
   in it. The only menus that exist hide one or five things, never three.

---

## 1. Inventory: every surface × {phone, desktop}

The "Controls" column counts visible, reachable interactive controls: fields
count, list rows and the creature's own press do not. Coordinates are CSS px.
Phone is 390 wide, so its axis is x=195. Desktop is 1440 wide, so its axis
is x=720.

| Surface | View | Exit (what / where) | Primary action | Controls | Alignment / centering issues | Screenshot |
|---|---|---|---|---|---|---|
| Login (rest) | phone | — | Continue with Google | 3 | OK, centred | `$S/shots4/phone-login-0.png` |
| Login (rest) | desk | — | Continue with Google | 3 | OK | `$S/shots4/desktop-login-0.png` |
| Login ("Other ways") | phone | "Fewer options" (quiet word, mid-column) | Sign in | **7** | "New here? Begin" is at y=656–674, **clipped below a 664 viewport**. Creature jumps 149px up on expand | `$S/shots4/phone-login-1.png` |
| Login ("Other ways") | desk | "Fewer options" | Sign in | 7 | Google is shown again above the email form | `$S/shots4/desktop-login-1.png` |
| Onboarding intro 0 | both | — | Begin | 4 | OK | `$S/shots6/phone-onb-0.png` |
| Onboarding intro 1–2 | both | **none** (Skip only, no Back) | Next | 2 | OK | `$S/shots6/phone-onb-1.png` |
| Onboarding intro 3 | both | **none, and no Skip** | Start | 1 | OK | `$S/shots6/phone-onb-3.png` |
| Onboarding first save | both | none | Save an inspiration | 3 | Bar is home's: OK | `$S/shots6/phone-onb-4.png` |
| Home | phone | — | Save an inspiration | **11** | Row centred (26–364). Star at x=330–374, **135px right of the creature**, anchored to the column measure rather than the body. Two top-right corner icons | `$S/shots2/phone-home.png` |
| Home | desk | — | Save an inspiration | 11 | Star at x=977, **257px from the creature**. Same 257px at 768 | `$S/shots2/desktop-home.png` |
| Home after a save ("Saved / Chat about this") | both | — | Chat about this | 12 | Handle prints a numeral ("12 inspirations") | `$S/film/phone/02-save-to-reaction-2500.png` |
| Home menu: Settings | phone | Back pill, centred at the foot, **sitting on top of the dimmed home bar** | — | 8 | Sheet is a top card that ends at y≈740 (of 844 at 0.6 scale). The foot between them shows dimmed home chrome | `$S/shots6/phone-set-account.png` |
| Home menu: Settings | desk | Back pill **at x=680–760 (page centre)** while the sheet is docked right at x=1021–1396 | — | 8 | Exit is 260px away from the surface it closes | `$S/shots6/desktop-set-account.png` |
| Home menu: Connect | phone/desk | same as Settings | Connect › | 3 / 4 | Same split | `$S/shots3/phone-m-connect.png` |
| Settings › Account | both | Back pill (foot) | — | 6 | "Delete account" is a row in the same register as "Change password" | `$S/shots6/phone-set-account.png` |
| Settings › How WAKA works | both | Back pill | — | 1 | OK | `$S/shots6/phone-set-how.png` |
| Trash | both | Back pill | — | 2 | **Search field on an empty trash** | `$S/shots6/phone-set-trash.png` |
| Compose (writing page) | phone | "Back" word left of the pill (16–60) | Save | 7 | Pill 68–374 is **off-axis: centre 221 vs 195** | `$S/shots4/phone-compose-more.png` |
| Compose | desk | "Back" word (440–489) | Save | **8** | Pill 497–1000, centre 748 vs 720 | `$S/shots3/desktop-m-savebtn.png` |
| Compose "…" menu | phone | — | — | +5 | "Open as a page" **wraps to two lines**. The menu floats at x=174–334, not anchored to the "…" at 232. The first item is boxed and the rest are not | `$S/shots4/phone-compose-more.png` |
| Chat (new) | phone | "Back" word (16–53) | Send (appears on typing) | 5 (+ "Past chats") | Pill 61–374, **centre 217 vs 195** | `$S/shots4/phone-chat-typed2.png` |
| Chat (new) | desk | "Back" word (440–489) | Send | 6 (+ "Past chats") | Pill 497–1000 | `$S/shots4/desktop-chat-typed2.png` |
| Chat "…" menu | phone | — | — | **+1: a menu holding only "Add file"** | — | `$S/shots3/phone-chat-more.png` |
| Past chats | phone | "Back" word | New chat (giant pill) | 3 + per-row "Delete" | Row is **48px above the chat's line** (y=524 vs 572). **Back lands on home, not the chat you came from** | `$S/film/phone/11-chat-to-past-3000.png` |
| Past chats | desk | "Back" word | New chat | 3 + per-row "Delete" | Row at y=760 vs 808 | `$S/shots2/desktop-past-chats.png` |
| Saves list | phone | **raised "Back" pill, centred** (155–235) | open a save | 3 | Search is an icon top-right | `$S/shots3/phone-m-handle.png` |
| Saves list | desk | raised Back pill (680–760) | open a save | 3 | Search is a **full-width field at the top** (862px), a different control from the phone's | `$S/shots3/desktop-m-handle.png` |
| Saves list | 768 | raised Back pill | open a save | 3 | **List hugs the left** (rows x=100–752) under an edge-to-edge header. Neither the phone nor the desk layout | `$S/sheet-tablet.png` |
| A save (text) | phone | "Back" word (16–53) | Save (dimmed, nothing changed) | 7 | Pill off-axis as in chat | `$S/shots4/phone-save-open-text.png` |
| A save (photo) | desk | **NONE VISIBLE: the bar is at y=900–964 in a 900 viewport** | — | 2 visible | Exit is below the fold | `$S/fix/desktop-photo-before.png`, `$S/shots4/desktop-save-open-4s.png` |
| Principles | phone | **a star labelled "Home"**, left edge, mid-height (16,310) | Save an inspiration (inside the bubble) | 3 | No bar at all. **~3s of no controls entering and leaving** | `$S/shots4/phone-star-4s.png` |
| Principles | desk | star "Home" at x=419 | same | 3 | Same | `$S/shots4/desktop-star-4s.png` |
| /days | both | Back pill *(was a × top-left at x=4 in HEAD~1)* | — | 1 + **119 day cells of 16×14px** | Phone grid runs 11px from both edges, against 16px everywhere else. Unreachable from the UI ("set aside by ruling", `lib/page-menu.ts:53`) | `$S/shots6/phone-days.png` |
| Public page (`/@handle`, not shared) | phone | **none** | "Create your WAKA" (plain 104px word) | 1 | **Left-aligned column, no creature.** The only uncentred surface in the product | `$S/shots6/phone-public-missing.png` |
| Public page | desk | none | same | 1 | Column starts at x=400, left-aligned | `$S/shots6/desktop-public-missing.png` |

**Exits, counted.** Even after `20a4e2d` the product still has **three
exits and two surfaces with none**:

- the quiet word left of a pill: chat, chats list, compose, saved note;
- a raised pill alone in the centre: saves, trash, days, settings, connect, account, how-it-works;
- a star labelled "Home": principles;
- nothing: onboarding steps 1–3 and the public page.

Login's "Fewer options" is a fourth exit wearing a different word.

---

## 2. Findings by law

The law numbers follow `docs/six-laws.md`. Each finding has an ID that the
fix list (§4) and the four-word index (§2b) refer back to.

### Law 2: every surface has a visible way out, one press

- **L2-1 (P0, new in `20a4e2d`): a saved photo note on a desk has no
  visible Back.**
  - What is wrong: the `.chat-bar.waka-note-row` row is in normal flow at
    the end of `.waka-over--note .waka-over-one`. A 680×453 picture plus a
    360px textarea push it to y=900–964 in a 900px window. The overlay
    scrolls (`scrollHeight 952 / clientHeight 888`), so the only way out is
    scrolling to find it.
  - Where: `claims.css`, `@layer chrome`, rule
    `.waka-over--note .waka-over-one > .waka-note-row { margin-top: auto; }`
    and the shared `margin: var(--sp-16) 0 var(--bar-bottom)`. The note
    row's wrapper comes from `NoteTools.tsx` `row()`.
  - Verified fix: `position: sticky; bottom: var(--bar-bottom); z-index: 3;
    margin-bottom: 0` puts it back at y=808–872. Before/after:
    `$S/fix/desktop-photo-before.png` and `$S/fix/desktop-photo-after.png`.
- **L2-2 (P1): Back from Past chats skips the chat you came from.**
  - What is wrong: you go chat → "Past chats" → Back and land on home. The
    law says "goes back where you came from".
  - Where: `Home.tsx:12576`, where
    `onPastChats={… () => { chatSwap.current = true; openOverHome('conversations'); }}`
    *replaces* the chat with the list. The overlay's `onBack={backPage}`
    (`Home.tsx:12516`) then closes to the world.
  - Filmstrip: `$S/film-phone-c.png` rows 11–12.
- **L2-3 (P1): Principles' exit is a star icon labelled "Home"**, at the
  left edge and mid-height. It is not on the bar line and it does not say
  Back.
  - Where: `PrinciplesOverlay.tsx:244`
    (`button.waka-principles-spark.waka-principles-spark--home`) and
    `claims.css:9299`.
  - This breaks the founder's 2026-11-30 rule directly ("Back, on the bar
    row, never in a corner"). The star makes sense as an entry; as an exit
    it is a riddle (Law 1).
- **L2-4 (P1): no exit for ~3 seconds entering or leaving Principles.**
  - What is wrong: geometry shows zero visible controls from t=0 to t≈3000ms
    in both directions (`$S/film/phone/geo.json`, steps 09 and 10;
    `$S/film-phone-c.png`).
  - Where: `CrossingCompanion.tsx:44–47`, with
    `CROSS_MS = 240·2 + 900 + 720 = 2100ms`, plus load. See also L6-1.
- **L2-5 (P1): onboarding steps 1–3 have no Back, and step 3 has no Skip
  either.**
  - Where: `components/onboarding/OnboardingIntro.tsx` and
    `EntryScreens.tsx`.
  - Screens: `$S/shots6/phone-onb-1.png` and `$S/shots6/phone-onb-3.png`.
- **L2-6 (P2): the public page has no way out**, signed in or not. It
  offers only "Create your WAKA".
  - Where: `PublicProfile.tsx:174` (`.waka-public-enter`).
- **L2-7 (P1): the settings exit is detached from the settings sheet on a
  desk.**
  - What is wrong: the sheet is docked right (x=1021–1396). Its Back is a
    pill at the page's centre foot (x=680–760), over a dimmed home bar.
  - On a phone the Back pill sits literally on top of the dimmed "Save an
    inspiration" pill (`$S/shots6/phone-set-account.png`), so two bars are
    stacked at one spot.
  - Where: `SurfaceHeader.tsx` (new `.waka-surface-foot`), the
    `.waka-surface-foot` rule in the `claims.css` chrome layer, and
    `SettingsPanel.tsx`.

### Law 1: a control names what it does and does only that

- **L1-1 (P1): two icon-only corner controls on home.** The chain-link is
  "Connect" and the cog is "Settings"
  (`Menu.tsx:378 .waka-corner--connect`, `Menu.tsx:393
  .waka-corner--settings`). A link glyph does not read as "connect your AI
  tools". Connect is a settings topic; it does not need a door of its own.
- **L1-2 (P2): the home star is unlabelled** (`Home.tsx:10052
  .waka-principles-spark`). Its position also drifts: it is pinned to the
  column measure (`claims.css:9281`, `right: calc((100% - min(var(--waka-measure)…)) / 2 + …)`),
  not to the creature. That puts it 135px from the body on a phone and
  257px away at 768 and 1440 (`$S/shots2/desktop-home.png`,
  `$S/sheet-tablet.png`). This is the "weirdly placed" thing on home.
- **L1-3 (P1): login "Fewer options"** (`EntryScreens.tsx:84`,
  `entryFewerOptions`) is the "Close menu" row the founder already called
  useless.
- **L1-4 (P2): "Save" on an unchanged saved note** is shown dimmed (opacity
  0.45) at rest (`NoteTools.tsx` `.waka-dock-save`). A press that cannot do
  anything still costs a glance.

### Law 4: don't print what they can see or already know (and *numerals never*)

- **L4-1 (P1): the home handle prints a count**: "6 / 10 / 12
  inspirations".
  - Where: `HomeBar.tsx:115` uses `worldBarKeptCount`. The numeral-free key
    `worldBarSaves` already exists one branch over.
- **L4-2 (P1): the creature says "You saved 8 inspirations today."**
  - Where: `api/src/lib/the-weather.ts:204` (`tellCounts`,
    `` `you saved ${exactCount(c.kept)} inspirations` ``). This is the same
    law, on the creature's own voice.
- **L4-3 (P2): the empty chat prompts twice.** The bubble says "What's on
  your mind?" and the field's placeholder says "Write here"
  (`ConversationPanel.tsx`, the `chat-creature-says` and
  `chat-input-label` placeholder). Keep the creature's question and leave
  the field's placeholder empty.
- **L4-4 (P2): a search field on an empty Trash** (`$S/shots6/phone-set-trash.png`).
  `20a4e2d` already ruled "nothing to search, no search" for the chats list
  (`ConversationsOverlay.tsx`). Law 7 says the ruling applies to the saves
  search and the trash too (`SavesOverlay.tsx:1798`).
- **L4-5 (P2): the three line dots are tap targets** (`Home.tsx`
  `.jar-char-line-go`, 20×28px each, below the 44px floor) with the
  accessible name "Line 1 of 3", which is a numeral spoken aloud. As
  indicators they are fine; as presses they are three extra controls on the
  busiest screen.

### Law 5: one material on every surface

- **L5-1 (P1): the public page is left-aligned with no creature and no
  light** (`claims.css:4440 .waka-public`, `:4463 .waka-public-head`
  with `justify-content: space-between`). It is the only uncentred surface
  in the product, and it reads as another app.
- **L5-2 (P1): Back is three materials.**
  - Quiet word: `.chat-bar > .chat-back-now`, `chat.css:1446`.
  - Raised pill: `.waka-days-now` (`SavesOverlay.tsx:1949`) and
    `.waka-surface-foot .waka-surface-back`.
  - Star: `.waka-principles-spark--home`.
  - The same word in two weights reads as two different acts.
- **L5-3 (P2): saves search is two different controls.** On a phone it is a
  magnifier top-right (`.waka-days-find-open`); on a desk it is a 862px
  field at the top (`input.waka-over-search`). At 768 the list falls
  between both layouts.

### Law 6: nothing moves unless the user moved it; motion explains

- **L6-1 (P1): the Principles crossing runs 2.1s of choreography plus load,
  about 3s per direction.**
  - What happens: the creature turns sideways, streaks fly past, and only
    then do the bubble and the exit appear (`$S/film-phone-c.png`).
  - The turn explains "we are going somewhere". The 900ms walk and the
    720ms glide after it are decoration, and they block the exit.
- **L6-2 (P2): blank frames.**
  - Home → saves shows a fully dark frame at t≈0–100ms.
  - Saves → a save shows dark frames from t≈0 to 200ms, the old list gone
    and the note not yet in (`$S/film-phone-b.png` rows 05–06, and the same
    on a desk in `$S/film-desk-a.png`).
  - The world blinks out rather than handing off. Home's bar already does a
    proper hand-off (`--bar-handoff`, `claims.css` near 7625); the content
    layer does not.
- **L6-3 (P2): the creature teleports from home into chat.** It is a 100px
  body at y≈430 on home and a 64px body at y≈286 in chat, joined by a dim
  and a cut (`$S/film-phone-a.png` row 03). A move-and-scale from one spot
  to the other would *explain* that you are now talking to the same
  creature, smaller and at the top.
- **L6-4 (P2): login expansion jumps the creature 149px up** (y=267→118)
  in one frame (`$S/shots4/phone-login-1.png`).

### Law 3 / Law 7: a ruling lands on the class, not the instance

- **L7-1 (P0): the bar line.** The founder's ruling is "Back on the bar
  row" and `--bar-*` is "home's bar line". Four implementations exist:
  - home is `position: fixed` (`claims.css:7607 .waka-home-bar`);
  - chat is in flex flow;
  - the chats list is `sticky` inside `.waka-over--chats`, whose height is
    capped by the base `.waka-over` measure at **852px of 900 / 616px of
    664**. That cap is the 48px offset (y=760 vs 808, 524 vs 572). The
    `margin-bottom` change in `20a4e2d` could not fix it. Verified fix:
    `.waka-page > .waka-over.waka-over--chats { max-height: none; height: 100%; }`
    lands it at 808 and 572, matching the chat.
  - the saved note is in flow (L2-1).
- **L7-2 (P0): the row is centred but the pill is not.**
  - Measured: home's row is symmetric (phone 26–364; desk 551–889). Every
    Back + pill row is not: phone Back 16–53 with pill 61–374 (pill centre
    217, creature 195); desk pill 497–1000 (centre 748, creature 720).
  - That 22px on a 390 screen, with the left gutter at 61px against 16px on
    the right, is "mobile is not centered".
  - Where: `chat.css:1442 .chat-bar` (flex, Back then a growing pill).
  - Verified fix (grid with a mirrored Back column): pill 61–329 on a phone
    (centre 195, and **266px wide, the exact width of home's pill**) and
    493–947 on a desk (centre 720). Shots: `$S/fix/phone-chat.png`,
    `$S/fix/desktop-chat.png`.
- **L7-3 (P1): "All buttons single line" (founder, Law 7).** "Open as a
  page" wraps in the compose "…" menu on a phone
  (`$S/shots4/phone-compose-more.png`; `worldComposeOpenPage`). The menu
  item also has no `white-space: nowrap`.
- **L7-4 (P1): "nothing to search, no search"** was applied to chats only
  (see L4-4).

### Law 11: answer, don't administer

- **L11-1 (P2): Past chats shows a "Delete" word on every row at rest**
  (`ConversationsOverlay.tsx:339`). A list of your own conversations
  presented as an admin table.

---

## 2b. The same findings by the founder's four words

- **Consistency:** L7-1 (four bar lines), L7-2 (pill off-axis on writing
  rows only), L5-2 (three Back materials), L2-3 (star as exit), L2-7 (exit
  detached from its sheet), L5-3 (two search controls), L2-2 (Back returns
  to a different place from the one you left), L6-3.
- **Clarity:** L1-1 (link icon = Connect), L1-2 (unlabelled star at a
  drifting offset), L1-3 ("Fewer options"), L1-4 (dead Save), L4-3 (two
  prompts), L2-4 (3s with no way out).
- **Cleanliness:** L4-1 and L4-2 (numerals on home), L11-1 (Delete on every
  row), L5-1 (public page off-material), the 768 saves list (L5-3), and
  /days' 119 rings at 11px margins.
- **Simplicity:**
  - Home: 11 controls → 7 is achievable (§4).
  - Compose: 8 → 6 on a desk.
  - Chat: a menu of one, and a separate "Past chats" link.
  - Login expanded: 7 controls.
  - /days: an orphan surface.
  - Past chats: a giant "New chat" pill *and* a search field *and* Back.

---

## 3. Transitions

Walked as one journey per width: home → compose → save → reaction → chat →
back → saves list → a save → back → back, plus home → principles → back and
chat → past chats → back. Frames were taken at
0/100/200/350/550/800/1200/2000/3000ms after each press, with the bar, Back
and creature boxes logged for each frame.

| Step | What moves | Verdict |
|---|---|---|
| home → compose | Creature dims in place. The writing card fades in above it. The bar hands off with a ~100ms empty line, then a new row 16–374 replaces home's 26–364 | The bar's **left edge jumps 10px on a phone and 111px on a desk** (551 → 440 for Back), because home's row hugs its content and the writing row fills `--bar-width`. With L7-2's grid, the writing pill becomes 61–329 on a phone and sits almost where home's pill (26–292) was. |
| compose → Save → reaction | The card drops toward the creature and home returns with "Saved / Chat about this". Bar back at 572/808 | Good: this is motion that explains. The handle under it reads "12 inspirations" (L4-1). |
| home → chat | Home's creature dims at its spot (y≈430), then a **cut** to a smaller creature at y≈286 with its question | Teleport (L6-3). The bar is on the same line, but the pill changes shape and gains a Back on the left. |
| chat → Back | Instant. Home's bubble fades back in ~200ms | Good. |
| home → saves (handle) | **One dark empty frame**, then the list with a raised Back pill that grows in at the centre | Blank frame (L6-2). The exit is now a *pill in the middle*, where a moment ago it was a *word on the left*. |
| saves → a save | **~200ms of empty dark**, then the note. Back jumps from **centre (155–235) to the left edge (16–53)** | This is the single most "so many ways to go back" moment: one overlay, two Backs, two places, two materials, 300ms apart. |
| a save → Back | Instant return to the list, Back jumps to the centre again | Same, in reverse. |
| saves → Back | List shrinks toward the centre, 350ms dark, home returns | The shrink explains "put away". The dark gap does not. |
| home → principles (star) | ~3s: turn, streaks, glide, then the bubble and a star on the **left** | Too long, with no exit throughout (L2-4, L6-1). The star moving from right (entry) to left (exit) is clever, but the founder has to *learn* it. |
| principles → star | ~3s back, no controls | Same. |
| chat → Past chats | List slides in. Row at **y=524, 48px above the chat's 572** | The bar visibly hops up (L7-1). |
| Past chats → Back | Lands on **home**, not the chat | L2-2. |
| any page → settings | Sheet from the top (phone) or the right (desk). Back **on the page's foot**, not the sheet's | L2-7. |

**The rule the transitions want:** the bar line is a fixed floor that never
moves. Only its contents change, and Back always occupies the same cell: the
left column of that floor. When nothing else stands on the floor, the cell
is still the left column and the pill cell is empty. Then the eye and thumb
learn one spot, and every hand-off is a crossfade inside fixed geometry.

---

## 4. Ranked fix list

Minimal and concrete. Changes that remove controls or unify exits and bars
come first.

### P0

1. **One bar line, one rule.**
   - Add a single class, used by every bottom row (`.waka-home-bar`,
     `.chat-bar`, `.waka-surface-foot`, the saves `.waka-days-bar`):
     ```css
     .waka-bar-line { position: fixed; left: 50%; transform: translateX(-50%);
       bottom: var(--bar-bottom); width: var(--bar-width); z-index: 60; }
     [data-keyboard] .waka-bar-line { bottom: var(--bar-bottom-keyboard); }
     ```
     Scrolling content then gets
     `padding-bottom: calc(var(--bar-height) + var(--bar-bottom) + var(--sp-16))`.
   - This fixes L2-1, where the photo note's Back is off-screen. The
     stop-gap, verified:
     `.waka-over--note .waka-over-one > .waka-note-row { position: sticky; bottom: var(--bar-bottom); margin-bottom: 0; z-index: 3; }`.
   - It also fixes L7-1, where the chats list sits 48px high. The
     stop-gap, verified:
     `.waka-page > .waka-over.waka-over--chats { max-height: none; height: 100%; }`,
     the same exemption `.waka-over--note` already has at `claims.css:8519`.
   - Add a Playwright test at 1440×900 *and* 390×664: open a photo save,
     press Back, and assert the list is open (Law 8: press it, don't just
     find it).
2. **Centre the pill, not the row.** In `chat.css:1442`:
   ```css
   .chat-bar { display: grid; grid-template-columns: var(--back-col) minmax(0,1fr) var(--back-col); column-gap: 0; --back-col: 53px; }
   @media (max-width: 760px) { .chat-bar { --back-col: 45px; } }
   .chat-bar > .chat-back-now { grid-column: 1; justify-self: start; }
   .chat-bar > .waka-note-bar { grid-column: 2; }
   ```
   Verified: the phone pill becomes 61–329 (centre 195, 266px, the same as
   home's pill) and the desk pill 493–947 (centre 720). This is the fix for
   "mobile is not centered" and for "remaining space on left and right" on
   every writing row (chat, chats list, compose, saved note) at once.
3. **One Back: the quiet word in the bar line's left cell, everywhere.**
   - Make `ChatBar` the only exit component. Render it with no pill where a
     surface has nothing for the bar.
   - Delete the raised-pill look from `.waka-days-now` and
     `.waka-surface-foot .waka-surface-back`: no background or shadow,
     `color: var(--ink-soft)`, in the grid's column 1.
   - Replace Principles' `waka-principles-spark--home` exit
     (`PrinciplesOverlay.tsx:244`) with `ChatBar onBack`.
   - Result: exits go from 3 materials and 2 positions to 1 and 1.
   - Gate it: a test that, for every `open=` value and `/days`, finds
     exactly one `button.chat-back-now` whose box sits within ±2px of
     `(bar-left, bar-line)`.

### P1

4. **Home: 11 controls → 7.**
   - (a) Delete the Connect corner (`Menu.tsx:378`) and add "Connect your AI
     tools ›" as the first row of Settings → About (`SettingsPanel.tsx`).
   - (b) Make the three `.jar-char-line-go` dots non-interactive
     indicators (`aria-hidden`, `pointer-events: none`). Advance lines by
     swiping or tapping the bubble.
   - What stays: Settings, star, handle, Save, screenshot, voice, Chat. That
     is 7, of which only Settings sits in a corner.
5. **Anchor the star to the creature, not the column.** In
   `claims.css:9281`, replace the measure-based `right:` with
   `left: calc(50% + var(--being, 100px) * 0.9)`, so the star sits about one
   body-width from the creature at every width (today it is 135px or 257px
   away).
6. **Numerals out of home.**
   - In `HomeBar.tsx:115`, always use `worldBarSaves` ("Your
     inspirations") and drop the `kept` count from the pull.
   - In `the-weather.ts:204`, `tellCounts` becomes a state: "you saved a
     lot today" / "you saved one inspiration" / "a quiet day"
     (`exactCount` out of every user-facing sentence).
   - Change the `worldCreatureLine` aria to "Next line".
7. **Past chats returns to the chat.** At `Home.tsx:12576`, open the list
   *over* the current chat (push `?open=conversations` on top of
   `/chat/:id`). `backPage` then pops to the chat. Also, in the same
   overlay:
   - Remove the giant "New chat" pill. Put the search into the bar pill
     (`[Back][Search chats]`). Make "New chat" the first list row, styled
     like a row.
   - Hide per-row "Delete" at rest: show it on hover/focus on a desk, swipe
     on a phone.
   - Net: 3 + N controls → 2 + N.
8. **Saves list wears the same row.** Bar = `[Back][Search pill]` on every
   width. Delete `.waka-days-find-open` (the phone's magnifier) and the
   desk's top `input.waka-over-search`. Apply the 800px centred column from
   ≥600px so 768 stops hugging the left. The saves → save hand-off then
   leaves Back exactly where it was (left cell) and only swaps the pill's
   contents: search becomes the note's tools.
9. **Settings and Connect sheets.** On a desk, centre the sheet
   (`max-width: 420px; margin-inline: auto`) instead of docking it right, so
   its Back sits under it. On a phone, make the sheet run to the bar line
   (`bottom: calc(var(--bar-bottom) + var(--bar-height) + var(--sp-12))`)
   and hide `.waka-home-bar` while a sheet is up (`.waka-home-bar--away`
   already exists). That stops Back sitting on top of the dimmed home pill.
10. **Principles crossing ≤600ms.** For this crossing, set
    `CROSS_GLIDE_MS` to 240 and the walk to 300 (`CrossingCompanion.tsx:44–46`).
    Keep the 240ms turn, which is the explanation. Render the bar's Back at
    t=0, not at arrival.
11. **Chat on a phone: delete the one-item menu.**
    `ConversationPanel.tsx:785` tucks File into "…" (`chat-file-tucked`,
    `.chat-more` at :1226). On a phone, drop File from chat entirely (Photo
    covers what a phone shares) and delete the "…". The phone pill becomes
    field + photo + mic/send, 3 presses.
12. **Compose "…" menu: 5 → 3, single-line.** On a phone, remove "Open as a
    page" (the phone's quick paper already *is* the page) and fold "Quote"
    into Paste. Add `white-space: nowrap` to the menu items. Anchor the menu
    to its trigger: `right` aligned to the "…" button. On a desk, move
    "Open as a page" and "Link" into a "…" as well. The desk bar becomes
    Back, photo, voice, file, …, Save: 8 → 6 including the field.
13. **Login expanded: 7 controls → 4.**
    - "Other ways to sign in" reveals only passkey + "Use email". Google
      stays where it was and is not re-shown above the form.
    - Replace "Fewer options" with the bar-line Back (the same
      `ChatBar onBack`).
    - Cap the column so "New here? Begin" never clips at 664px tall: move it
      into the rest state only.
14. **Onboarding gets Back.** Steps 2–4 get `ChatBar onBack`, left of the
    Next pebble, on the bar line. Step 3 keeps Skip parity with 1–2.
15. **Public page on the material.** Centre `.waka-public-head`
    (`justify-content: center; text-align: center`), put the creature
    above "This page is not here", make "Create your WAKA" the pebble on the
    bar line, and give a signed-in visitor a Back to their own home.

### P2

16. **Remove `/days`.** It is "set aside by ruling" (`lib/page-menu.ts:53`),
    reachable only by URL, and has 119 16×14px targets at 11px margins. Make
    `main.tsx:249` `<Navigate to="/?open=saves" replace />`, as
    `/inspirations` already does.
17. **No blank frames.** Overlap the overlays' content in and out by
    `--bar-handoff` the way the bar already does. The incoming surface
    starts at opacity 0 *over* the outgoing one, never after it. This
    applies to home ↔ saves and saves ↔ a save.
18. **The creature moves from home into chat** with a measured FLIP (home
    body box → chat body box, 240ms `--ease-settle`) instead of a dim and a
    cut.
19. **Saved note: hide Save until something changed**, instead of showing
    it at 0.45 opacity. Move File into the note's "…" so the note pill is
    photo, voice, …, plus Save once there is something to save.
20. **Empty chat: one prompt.** Keep the creature's "What's on your mind?"
    and give the field no placeholder.
21. **Search hides when there is nothing to search** in saves and trash, the
    same ruling `20a4e2d` applied to chats.

### Controls per surface, before → after (P0 + P1)

| Surface | Before | After |
|---|---|---|
| Home | 11 | 7 |
| Login expanded | 7 | 4 |
| Compose (desk / phone) | 8 / 7 | 6 / 6 |
| Chat (phone) | 5 + menu of 1 + Past chats | 4 + Past chats |
| Past chats | 3 + Delete per row | 2 (rows carry New chat; Delete on hover/swipe) |
| Saves list | 3 (different per width) | 2 (Back + search pill, every width) |
| Exits in the product | 3 materials, 2 positions, 2 surfaces with none | 1 word, 1 cell, everywhere |
