# Craft audit: spacing, type, alignment (2026-11-29)

Founder, after the saves sheet's tabs-to-heading gap: "Look at similar bugs
across the entire code base ... similar places where spacing, margins,
paddings, text size, alignment are all off and fix those things. So it's
truly high craft."

**Law.** This is Law 3 (a change to the system lands on every surface) and
Law 7 (a ruling stated in general words is applied to the class). Almost
every defect below is a ruling that already exists, in the product's own
words, applied to the screens someone happened to be looking at and not to
the others: "Korean breaks between words, never inside one" (door and
onboarding only), "every word on the card's one left edge" (Settings before
its panels, not after, and never Connect), "the product's 16" gutter (door,
not the legal pages), "one size for writing, typed or spoken" (home, not
onboarding).

**Scope.** Spacing, type sizes and weights, alignment, padding, line
breaking. Fills, borders, shadows, motion, the bubble and the buttons'
material are being replaced by a separate design branch and were not
touched. The saves sheet's tabs-to-first-heading gap and the gap between
its date sections, and the Principles-to-home creature hand-off, are fixed
on their own branches and were not touched.

## How it was measured

Rendered, not read. The web app ran on Vite against a local API and a
disposable local Postgres (`waka_craft_test`), seeded through the public
API with twelve saves in English and Korean across two categories and
several weeks, four conversations and three principles. Playwright
(Chromium) measured `getBoundingClientRect` and computed style at 390×844
and 1280×860, in en-US and ko-KR, signed in and signed out, on: home, the
saves sheet (pulled up from the bar) and the saves page (`?open=saves`),
Past chats, Principles, Settings, Settings › How WAKA works, Connect, the
door (`/login`), the set-up step (`/onboarding`), and the Terms and Privacy
pages. A second pass listed every visible text run's size, weight and
line-height per surface, and every rendered text field's size on a touch
device.

There is one theme. `prefers-color-scheme` appears nowhere in the
stylesheets, so "light and dark" is not a dimension this product has.

## Defects found and fixed

All measurements in CSS px at 390 wide unless marked.

| # | Surface | Element | Measured | Expected | Fix |
|---|---|---|---|---|---|
| 1 | Saves sheet, Past chats, Principles, every saved sentence (ko text in any locale) | Korean line breaks | Broke inside words: "앞 / 으로", "준 / 다.", "가르쳐 준 / 다." | Break between words, as the door and onboarding already did | `word-break: keep-all; overflow-wrap: anywhere` on `[lang|="ko"]` (global.css): `<html lang="ko-KR">` carries it for a Korean interface, and saved sentences in the saves and chats lists carry `lang="ko"` from `textLang()` (Hangul, no kana) in an English one. The door's and onboarding's own copies removed, so both wrap the same way. Not on `body`: that would hold Chinese, Japanese and a Korean word joined to a URL on one line. |
| 2 | Settings | Group headings ("Account", "Your data", "About") vs row words | Heading words at x 33 (4px in), row words at x 43 (14px in) | One left edge (the 2026-11-26 ruling) | Heading `padding-inline: var(--sp-14)` |
| 3 | Connect | Group headings ("Let your AI tools know you", "Bring things in") vs card words | Heading at x 29 (0px in), card words at x 43 | Same edge as Settings, the same card one corner over | Same rule, extended to Connect's sections |
| 4 | Connect | Space between groups | 32px (content gap 24 + an extra 8px margin) | Settings keeps 24 | Extra margin removed |
| 5 | Saves sheet and page, 390 and 1280 | Category tabs vs search well, day headings, row words | "All" at x 24; everything else at x 16 | One column edge | The tab row steps back by one tab's padding (`.waka-tabs { margin-inline-start: -8px }` as a token); every tab keeps its whole box, so "All" keeps its 31px-wide target |
| 6 | Set-up step (`/onboarding`, name and language) | Title "Let's get you set up." to the form | 4px from title to "Your name"; fields are 12px apart | Title further from the form than the fields are from each other; the door gives 32 (subtitle 28 + card gap 4) | On the set-up step only (`.login-card--setup`), the lone title carries the subtitle's 28px: now 32. The door, with its subtitle and its error banner, is unchanged |
| 7 | Terms, Privacy | Heading weight | h1 and h2 at 700 (the browser's `bold`; no rule set a weight) | The product sets 300, 400 and 500 only; the in-app copy of these documents uses 500 | h1 400, h2/h3 500 |
| 8 | Terms, Privacy | Side gutter at 390 | 24px, no notch inset | The product's 16 with the safe-area inset (the door's rule) | `max(var(--sp-16), env(safe-area-inset-*))` at the sides; the top and bottom add their safe-area insets |
| 9 | Onboarding, voice step | Transcript size | 17px over a 16px note box on the same step | `--t-writing` (founder, 2026-11-10: one size for writing, typed or spoken) | `--t-writing` (16px) |
| 10 | Onboarding (stylesheet) | Type sizes written as numbers | 15px, 16px ×3, 10px literals equal to `--t-body`, `--t-input`, `--t-label` | Named steps | Tokens; no rendered change |
| 11 | Onboarding (stylesheet) | Spacing written as numbers | `2px` ×2, `-2px`, `-10px` | Grid tokens | `--sp-2`, `--sp-10`; no rendered change |
| 12 | `onboarding.css`, `legal.css` | Outside every ratchet | Neither was in the type-scale gate's `GOVERNED`, which is how #9 to #11 grew | Counted | Both join a `GOVERNED_LAYOUT` list for the size and spacing ratchets. Size ceiling 2 → 4 for the two frame one-offs (25px intro title, 11px words inside a drawn note card). |

By category: line breaking 1, alignment (left edges) 4 (#2, #3, #5, #8),
spacing rhythm 2 (#4, #6), type size and weight 3 (#7, #9, #10), grid
literals 1 (#11), governance 1 (#12). Twelve found, twelve fixed.

### After, measured

- Saves sheet: "All" at x 16, the same as the search well, headings and
  rows. Korean rows wrap between words.
- Settings and Connect: every heading's words at x 43, on the rows' words.
  Connect's groups 24 apart.
- Set-up step: title bottom 327, form top 359: 32.
- Terms: h1 21px/400, h2 16px/500, text at x 16.

## What was checked and is consistent

- Korean and English in the same role measure identically (size, weight,
  line-height): list rows 15/1.45, meta 12/1.4, day headings 13/500, tabs 13,
  the door's title 28/300 and subtitle 13/1.6. No per-language drift.
- Every rendered text field on a touch device is 16px (no iOS focus zoom):
  the bar, the notepad, both searches, chat, Settings' account fields, the
  door and the set-up step.
- Section rhythm in Settings: 12 between a heading and its group, 24 between
  groups, 24 above Sign out.
- The bar is one 64px pill; nothing in it fills; the corners are where they
  were. Nothing in this pass touches them.

## Deliberately left

- **The saves sheet's tabs-to-first-heading gap and the gap between date
  sections** (52px and about 65px). Being fixed on their own branch. The
  same `.waka-list` / `.waka-list-chapter` rules space Past chats' date
  sections, so that fix should reach both; worth checking when it lands.
- **Header-to-search gap: Saves page 12px, Past chats 20px.** Same chrome,
  two rhythms (`.waka-over--archive { gap: 12 }` vs `.waka-over { gap: 20 }`).
  The archive's gap also sets the search-to-tabs distance the founder used
  as the reference in the reported bug, and that sheet is being changed on
  another branch. One value for both should be chosen after it lands.
- **Search text 13px in the saves sheet on desktop, 16px in Past chats.** The
  sheet's search was restyled on 2026-11-27 ("the search is a soft well") at
  `--t-ui`; a coarse pointer still gets 16, so there is no focus zoom. Which
  size both searches should share is part of the material pass now underway.
- **The menu's rungs and the introduction bubble's eyebrow** set tracked
  capitals at 0.14em in `claims.css`, a second label register beside the one
  in `system.css` (0.16em, 500). The rungs are pressable, and the register
  "belongs to eyebrows, never to things you press", so the right fix is a
  decision rather than a merge; the eyebrow sits inside a bubble, which the
  design branch is replacing.
- **Korean glyphs read larger than Jost at the same size** (Pretendard's
  Hangul against Jost's small x-height). Correcting it means a size-adjusted
  Pretendard face, which is a typeface decision rather than a spacing fix.
- **Onboarding's palette literals** are not admitted to the colour ratchet:
  they are the frames' own and are being reworked by the material pass.
- **The `/inspirations/:id` deep link** renders an older card with a lone "<"
  in the middle of its action row. It looked like a route in transition
  rather than a spacing defect and was not changed.

## Code review follow-ups (2026-11-29)

- Korean scoping, as in #1. Checked at 320 in Chromium against the rule
  itself, in a flex row and a grid cell: Japanese under `lang="ja"` and
  inside a Korean page, a Korean word joined to a URL, and a Korean sentence
  holding a long email all wrap inside the column (no overflow, document
  width 320).
- Connect's loading note, its failure message and Retry stand 14px in, on
  the headings' edge.
- Headings and emphasis elements (`h1` to `h6`, `strong`, `b`, `th`, `dt`)
  now start at 500 from a zero-specificity rule in `global.css`, so no
  element can fall back to the browser's 700 again. Any class that names a
  weight still wins.
- The onboarding transcript's caret is `1.1em` tall rather than 18px, so it
  follows the words' size.
- `.waka-tab`'s 44px floor is height only, as it was before this audit:
  "All" was 31px wide before and is 31px wide now. A 44px-wide target would
  need wider tabs or uneven spacing between the words, which is a design
  change rather than an alignment fix, and is left.

## Gates

`packages/web/test/craft-rhythm.test.ts` pins #1 to #9 and the review
follow-ups. It parses every stylesheet (every rule, inside `@layer` and
`@media`, selector lists split) rather than matching the first rule: keep-all
only on `[lang|="ko"]` and never on `body`, `html`, `.onb` or the door;
nothing setting `word-break: break-all | break-word | normal` or
`overflow-wrap: normal` except a raw shell command; no inline `wordBreak` in
a component; the lists' saved sentences carry `textLang`; the heading and
Connect-state inset; Connect's group gap; the tab row's step-back with each
tab's padding intact; the set-up title's 28, scoped; no weight over 500 in
`font-weight`, the `font` shorthand or an inline `fontWeight`, and the 500
floor for headings; the legal gutter and safe areas; the transcript size and
caret. `type-scale.test.ts` now counts `onboarding.css` and `legal.css` for
size and spacing.
