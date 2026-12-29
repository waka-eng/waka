/**
 * ONE TYPE SCALE, AND A RATCHET THAT ONLY TURNS ONE WAY.
 *
 * Founder, 2026-08-25: "ensure font and text style used is also consistent and
 * feel like we built it from an official design system instead of using random
 * font and sizes and spacing here and there."
 *
 * Measured that day, before anything was moved: FIFTY-THREE distinct
 * `font-size` values across six stylesheets, forty-five of them raw literals.
 * Seven were half-pixel — `6.5px`, `7.5px`, `8.5px`, `10.5px`, `12.5px`,
 * `13.5px`, `14.5px` — which is not a scale anybody chose. It is what happens
 * when a size is nudged at the call site until it looks right, and then the
 * nudge ships.
 *
 * The register a person sees most often had no name at all: `10px`, tracked
 * and uppercased, is every signpost, eyebrow and quiet verb row in the
 * product, written as a bare literal in twenty-one places and referenced by
 * nothing.
 *
 * ── WHY A RATCHET AND NOT A BAN ────────────────────────────────────────────
 *
 * A gate that forbids every literal would have to ship with an allowlist
 * holding the ninety-five sites that existed when it was written, and an
 * allowlist that large is not a gate — it is a list of things the gate has
 * agreed not to look at.
 *
 * So this counts instead. Sixty-six sites moved onto named steps the day it
 * was written, with no visual change: each one already matched a step exactly.
 * What is left is recorded as a CEILING. A new literal pushes the count over
 * and fails; converting one lowers it, and the ceiling is meant to be lowered
 * with it. The number only goes down.
 *
 * ── THE ONE THING THAT IS BANNED OUTRIGHT ──────────────────────────────────
 *
 * Half-pixel sizes. There is no reading of the scale in which `13.5px` is a
 * deliberate step, and every one of them got there the same way.
 *
 * ── WHAT IS NOT COVERED, AND WHY ───────────────────────────────────────────
 *
 * NOTHING IS EXEMPT ANY MORE, and the exemption that used to sit here is
 * worth recording rather than simply deleting. `surface.css` was exempt: the
 * flat screens' stylesheet, slated for deletion, and converting 2,093 lines
 * on their way out is work spent twice. It said of itself that "when the file
 * is deleted this line is what tells the next person the exemption can go
 * too." The file was deleted on 2026-08-26. The line did its job; it goes now.
 *
 * `one-class-one-thing.test.ts` had COPIED this exemption and caught its own
 * copy first, recording that it "described a file that is not there, in a list
 * it was not in". This is the other half of that correction. A ruling applies
 * to the class, and an exemption left standing in one gate is how it gets
 * copied into the next.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. It reads stylesheets off disk
 * and counts, exactly as `contrast.test.ts` and `hq-pointer.test.ts` do.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const STYLES = resolve(HERE, "../src/styles");

/**
 * The stylesheets the product is keeping. Nothing is exempt — see above.
 *
 * `claims.css` and `chat.css` JOINED ON 2026-10-08, and the fact that they
 * could be written and grow without ever being listed here is the whole
 * reason the founder could say "font sizes, type, placement — everything is
 * so inconsistent and all over the place" while every gate was green. The
 * governed files were the ones that existed when this was written; the pages
 * built on top of them inherited the rules in spirit and nothing in fact.
 *
 * A gate with a hand-written list of what it watches only watches the past.
 * Anything added to `src/styles` belongs in this list on the day it is added.
 */
const GOVERNED = ["home.css", "chrome.css", "global.css", "claims.css", "chat.css"] as const;

/**
 * TYPE AND SPACING REACH TWO MORE SHEETS THAN COLOUR DOES (craft audit,
 * 2026-11-29). `onboarding.css` and `legal.css` were outside every ratchet,
 * which is Law 3's own named failure ("any stylesheet not in GOVERNED"):
 * onboarding had grown 15px, 16px, 17px and 10px literals beside the named
 * steps that hold those values, and a 17px transcript under a 16px note box.
 * Both now count for size and spacing. Colour stays on the five sheets
 * above: onboarding's palette is the frames' own and is being reworked by
 * the material pass, so admitting it here would rebase a ceiling for
 * literals that are about to move.
 */
const GOVERNED_LAYOUT = [...GOVERNED, "onboarding.css", "legal.css"] as const;

/**
 * THE CEILING, and it is a number to be lowered.
 *
 * 2026-08-25: ninety-five literal sites, cut to twenty-one in one pass by
 * converting every size that already matched a named step. What remains is
 * `16px`, `17px`, `9px`, and the display-cluster one-offs (`20`–`44px`) that
 * belong to headings nobody has decided the scale for yet.
 */
const CEILING = 4;
/* 2 -> 4 on 2026-11-29, UP, and only because the counted set grew:
   `onboarding.css` joined the size ratchet (`GOVERNED_LAYOUT`). It brought
   eight literals; five were named steps written as numbers (15 `--t-body`,
   16 x3 `--t-input`, 10 `--t-label`) and the sixth, a 17px transcript,
   moved to `--t-writing`. Admitted, the other two: the intro frames' 25px title and the
   11px words drawn inside an illustrated note card, both display one-offs
   of the frames, like the landing page's two. */
/* 21 -> 13 on 2026-08-26. Not a pass over the call sites: `e2e:dead-css`
   deleted ninety-six unreachable selectors and eight of the remaining
   literals went out inside them. A ratchet only ratchets if it follows the
   count down, and these two tightened themselves by failing the moment the
   slack opened.

   13 -> 2 on 2026-10-08, and this one WAS a pass over the call sites.
   Founder: "font sizes, type, placement — everything is so inconsistent and
   all over the place." It was, and the cause was two parallel systems: the
   older surfaces wore the named steps while the pages built on top of them
   (`claims.css`, `chat.css`) wrote raw pixels — so the same ROLE came out at
   three sizes depending on which screen you were standing on. An eyebrow was
   10px on one screen, 11px on another and 12px on a third; a quiet control
   was 12px here and 13px there.
   Every one of those is a named step now, chosen by role rather than by
   eye — quiet meta `--t-meta`, interface text `--t-ui` (which absorbed the
   eyebrow, the quiet control and the list row when six steps became three on
   2026-10-11), prose `--t-body`, fields `--t-input`, a sentence of
   yours `--t-lead`, the one with weight `--t-reading`. A whole dead claims
   stylesheet went out in the same pass, taking a third set of sizes with it.
   What is left is the two display one-offs on the landing page. */

/**
 * READ THE RULES, NOT THE PROSE.
 *
 * These stylesheets carry long block comments that quote CSS — `home.css` has
 * a comment describing a rule "at f4e0f93: `font-size: 15px`, `border-bottom:
 * 1px solid`" — and the first version of this gate counted that sentence as a
 * twenty-second literal. A gate that reads its own documentation as evidence
 * will report work that was never done and demand work that is not needed.
 * `check-seams.mjs` learned this the same way and for the same reason.
 */
const commentsBlanked = (css: string): string =>
  css.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "));

const read = (file: string): string =>
  commentsBlanked(readFileSync(resolve(STYLES, file), "utf8"));

/** Every `font-size` value as written, per governed file. */
function sizesIn(file: string): string[] {
  const out: string[] = [];
  for (const m of read(file).matchAll(/font-size:\s*([^;]+);/g)) out.push(m[1]!.trim());
  return out;
}

/** A value the scale accounts for: a token, a fluid display step, or inherited. */
function onTheScale(value: string): boolean {
  return value.startsWith("var(") || value.startsWith("clamp(") || value === "inherit";
}

/**
 * THE SPACING GRID, held the same way.
 *
 * 47 distinct spacing literals when this was measured, and the founder called
 * it "random spacing here and there". It was not a wild scatter: nearly every
 * frequent value was already even. What existed was a two-pixel grid nobody
 * had written down, with a handful of odd values sitting off it.
 *
 * So `system.css` declares the grid by pixel value (`--sp-14` is 14px, and
 * naming a step after what it IS beats a `--sp-7` a reader has to translate),
 * 194 declarations moved onto it with no geometry change, and what is left is
 * counted here. The point is not shorter CSS — `var(--sp-14)` is longer than
 * `14px`. It is that "off the grid" becomes something a machine can see.
 */
/* 29 -> 19 on 2026-10-11, and the ten were not drained by hand. The
   settings page was deleted — founder: "I want all setting-related stuff
   to be only accessible through the drop down and not be its own thing" —
   and 130 rules went with it across four stylesheets, carrying their
   off-grid paddings. The same thing happened to the colour ceiling in the
   same run. A ratchet that only notices deliberate work is not watching
   the thing that actually moves these numbers. */
/* 19 -> 15 on 2026-10-12, same shape again. Rooms were removed (founder: "방
   없애") and the memory's Private/Public toggle with them, and four off-grid
   literals went out inside those rules: the room ground-switcher's `5px`
   swatch, the pair's own `5px` gap and `30px` minimum height, and the phone
   breakpoint's `17px` — which was 17 rather than 16 precisely because the
   words were 11px and 16 landed the row on 43, one pixel short of the touch
   gate. Four is also exactly the slack this ceiling had, which is the
   companion test below earning its keep for the fourth time: left at 19 it
   would have gone on permitting four new literals nobody decided on. */
const SPACE_CEILING = 11;
/* 38 -> 33 on 2026-08-26, for the same reason as `CEILING` above: the
   literals left with the dead rules that carried them.
   33 -> 32 on 2026-09-08: the mouth's coarse-pointer air was a raw 13px on
   each side of the resting phrase. Fixing the founder's jump meant saying the
   same number to the field, which would have been two more literals — so it
   moved to `--sp-14` instead, which is on the grid, lands the act on 47
   rather than 45, and clears 44 either way. Two literals gone, none added.

   32 -> 29 on 2026-10-10, and for the third time this number has fallen
   because DEAD RULES WENT OUT, not because anybody drained a call site.
   Founder, three times: "remove all unused and deadcode across the
   codebase." 142 dead selector parts across 127 rules went, and the three
   raw values they were carrying went with them — the room form's `3px` row
   gap under a name nothing renders, the capture shortcut's `47px` offset for
   a modifier the markup never builds, and the forming line's margin.
   This is exactly the slack the companion test below exists to catch: the
   count fell three and the ceiling would have gone on permitting three new
   literals, which is how a ratchet quietly stops being one. */

/** Spacing values, per governed file, as written. */
function spacingIn(file: string): string[] {
  const out: string[] = [];
  const decl = /\b(padding|margin|gap|row-gap|column-gap)(-top|-right|-bottom|-left)?:\s*([^;{}]+);/g;
  for (const m of read(file).matchAll(decl)) {
    const value = m[3]!;
    /* `clamp(` joins them on 2026-10-08. A fluid gutter is a CHOSEN CURVE,
       not a value that drifted off the grid — the page padding that narrows
       from 28px to 20px on a phone is one decision, and flagging it as two
       stray literals asks for it to be replaced by a fixed step, which is a
       worse page. The type half of this same file has always counted
       `clamp()` as on the scale; this is the spacing half agreeing. */
    if (/var\(|calc\(|env\(|clamp\(/.test(value)) continue;
    for (const px of value.matchAll(/\b\d+px\b/g)) out.push(`${file}: ${m[1]}${m[2] ?? ""}: ${px[0]}`);
  }
  return out;
}

describe("the spacing grid is one grid", () => {
  it("declares the grid in one place", () => {
    const system = read("system.css");
    for (const step of ["--sp-2", "--sp-8", "--sp-14", "--sp-24", "--sp-96"]) {
      expect(
        new RegExp(`(?<![\\w-])${step}:`).test(system),
        `\`${step}\` is gone from system.css. Call sites naming it now resolve ` +
          "to nothing, and a spacing value that resolves to nothing is not a " +
          "layout that looks broken — it is one that quietly collapsed.",
      ).toBe(true);
    }
  });

  it("keeps the count of off-grid spacing at or under the ceiling", () => {
    const loose = GOVERNED_LAYOUT.flatMap((f) => spacingIn(f));
    expect(
      loose.length,
      `${loose.length} raw spacing values, and the ceiling is ${SPACE_CEILING}.\n` +
        `  ${loose.join("\n  ")}\n` +
        "Either the value is on the two-pixel grid — use its token — or it is " +
        "off it, in which case it is one of the odd values this ratchet exists " +
        "to drain, and the fix is to move to the step above or below.",
    ).toBeLessThanOrEqual(SPACE_CEILING);
  });

  it("has a spacing ceiling that is still worth having", () => {
    const loose = GOVERNED_LAYOUT.flatMap((f) => spacingIn(f));
    expect(
      SPACE_CEILING - loose.length,
      `the ceiling is ${SPACE_CEILING} and there are ${loose.length} left. Lower it.`,
    ).toBeLessThanOrEqual(3);
  });
});

/**
 * THE PALETTE, held the same way — and the finding that opened it.
 *
 * 97 distinct colour literals across the three governed stylesheets when this
 * was measured. Thirteen of them were the VALUE OF A TOKEN THAT ALREADY
 * EXISTED: `--jar-deep: #06080d` is declared, and `#06080d` was then written
 * raw four times; `--jar-panel-edge` and `--jar-muted` the same. A token
 * declared and then bypassed is worse than no token — the next person changes
 * the declaration, watches most of the product follow, and has no way to see
 * the places that did not.
 *
 * Those thirteen are converted. The rest is a long tail of one-off shadows and
 * gradients where a name would add nothing, so it is counted rather than
 * forced. Colour is the most design-sensitive of the three scales, and a blind
 * mapping of 97 values is a redesign nobody asked for.
 */
/* 90 -> 84 on 2026-10-11, and the six went out as a SIDE EFFECT rather than
   as a tidy-up, which is the best way for a ratchet to move. Founder:
   "몽글몽글 소중소중 dreamy dreamy." The primitives that carry this
   product's edges and raised tones were neutral white alphas —
   `rgba(255, 255, 255, 0.14)` and friends — sitting inside a warm palette,
   so every hairline in the product was the one cold thing on its screen.
   Each became `color-mix(in srgb, var(--moon-warm) N%, transparent)`, which
   is a token reference and therefore not a literal. Warming the material
   drained six of these by writing the colour the way it should have been
   written anyway. */
/* 79 -> 72 on 2026-10-12, and this is the FOURTH time this number has fallen
   because dead rules went out rather than because anybody drained a call
   site — which is now the only way it has ever moved. The cleanliness review
   predicted this one to the literal: it measured the ceiling at 79 against 76
   actual, called the slack-of-3 "tight, and it will fail the moment H4's
   rules go out, which is the behaviour wanted", and it did.

   TWO DELETIONS, IN TWO SESSIONS, SEVEN LITERALS. The machinery doors took
   `home.css`'s `.jar-ante-*` / `.jar-duplicates` block with them (79 -> 75,
   and the gate went red on that alone before this sweep began). Then the
   stranded-CSS sweep took `global.css`'s `.form-success` and
   `.btn-destructive` blocks — `Profile.tsx`'s vocabulary, dead since the
   `/profile` route went — and with them `rgba(15, 15, 14, 0.04)`,
   `rgba(179, 38, 30, 0.45)` and `rgba(179, 38, 30, 0.08)`: the only red FILL
   and the only red BORDER in the product, kept alive by a page nobody could
   reach while `chrome.css`'s actions note said in capitals "There is no red
   anywhere in Waka". Three literals that contradicted a stated rule, held up
   by a dead renderer, and no gate could see either fact.

   SET AT THE COUNT, WITH ZERO SLACK, which is a choice and not a default.
   The companion case below caps slack at 3, so 75 would have passed. 72 is
   chosen for the same reason `SPACE_CEILING` sits at 19 against 19: this file
   has now been caught four times by a ceiling that had room in it, and three
   permitted literals is three one-off shadows nobody has to justify. The
   tail is still being "counted rather than forced" — what is refused is
   quietly growing it. A real new one-off raises this line by one, in a commit
   that says what the colour is for.

   The other two scales were re-measured in the same pass and neither moved:
   off-grid spacing is 19 against `SPACE_CEILING` 19, and off-scale font sizes
   are 2 (`44px` and `0.64em`, the landing page's display one-offs) against
   `CEILING` 2. Both are already at zero slack. */
const COLOUR_CEILING = 72;
/* 84 -> 79 on 2026-10-11, and nobody drained five colours by hand — the
   door's craft pass did it as a side effect, which is the behaviour this
   ratchet exists to notice. Founder, of `/login`: the first screen anybody
   sees had no companion on it and a fake lamp instead. What went: the
   `rgba(242, 236, 225, …)` radial gradient painted at the top of the shell
   — an attempt at the world's light with nothing in the room making it,
   which read as a smudge — and the Google button's `#fff` / `#1f1f1f` /
   `rgba(0,0,0,.12)` surface, replaced by Google's own published dark
   variant built from palette tokens. The creature's aura is the lamp now,
   and it is `--jar-live` like every other light in the product.

   125 -> 104 on 2026-08-26. Nobody drained twenty-one colours: the dead rules
   that held them were deleted by `e2e:dead-css`, and this ceiling had no way
   to notice, which is the whole point of the test added below.

   89 -> 90 on 2026-10-11, and UP, which a ratchet is not supposed to do. The
   one literal is `--moon-field-edge: rgba(255, 255, 255, 0.38)` in the palette
   block of `chrome.css`. It is the case this ratchet's own failure message
   asks for by name — "if it is a tier the palette should own, name it" — and
   naming a tier costs exactly one literal, at the declaration, which is where
   every literal is supposed to be. Measured first: the two composers in this
   product were drawn with a 1.41:1 hairline on a ground where 3:1 is the
   floor at which a boundary can be relied on to be seen at all. Raising
   `--moon-edge` instead would have cost zero literals and repainted every
   border in the product to buy two inputs an edge.

   109 -> 90 on 2026-10-10. Nobody drained nineteen colours by hand: the 37
   dead `.nc-*` rules in `global.css` went out and the literals went with
   them. `.nc-note` and its stage were the flat screens' post-it — paper
   colour, ink colour, five pastel tints, two wall keyframes — and the last
   `.tsx` touching any of it was rewritten away. This is the second time this
   number has fallen for exactly that reason, which is the argument for the
   companion test below rather than for this one: a ratchet only ratchets if
   it follows the count DOWN, and slack is room for the thing it was built to
   stop.

   104 -> 109 on 2026-10-08, and this is the ONE direction this number is not
   supposed to move. It moved because the GOVERNED list grew: `claims.css` and
   `chat.css` had been written and grown entirely outside it, so their colours
   were never counted by anything. Raising the ceiling to admit them is a
   one-time rebase of the BASELINE, not slack handed to a call site — the
   alternative is leaving two live stylesheets unwatched, which is how they
   drifted in the first place.
   The five admitted are real: the raised surface's whisper of white, the
   scrim's black, and two mask stops that are opacity rather than colour.
   Three scrims written three ways (55%, 62%, and a flat black at .55
   opacity) became one `--waka-scrim` in the same pass, and a `var(--jar-live,
   #fff2dc)` fallback that duplicated its own token went out — so the count
   admitted is already lower than what was found. From here it only falls.

   90 -> 89 on 2026-10-10. One literal, and it is logged for the same reason
   the nineteen before it were: it left inside a dead rule rather than being
   drained. `.jar-here-list` was the sheet the wall rows used to hang in, and
   its `0 18px 44px -26px rgba(0, 0, 0, 0.8)` lift was the last raw colour in
   that corner of `home.css`. The rows outlived their container — they are in
   the menu's own surface now — so the shadow went and they stayed. */

/** Colour literals, per governed file. */
function coloursIn(file: string): string[] {
  const out: string[] = [];
  for (const m of read(file).matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g)) {
    out.push(`${file}: ${m[0]}`);
  }
  return out;
}

describe("the palette does not bypass itself", () => {
  it("never writes a colour a declared token already holds", () => {
    /* THE FINDING THIS EXISTS FOR, and it is exact rather than a count: a raw
       value identical to a token's own value means the cascade was stepped
       around, and nothing about the rule looks wrong when you read it. */
    const declared = new Map<string, string>();
    for (const file of [...GOVERNED, "system.css"]) {
      for (const m of read(file).matchAll(
        /^\s*(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))\s*;/gm,
      )) {
        if (!declared.has(m[2]!.toLowerCase())) declared.set(m[2]!.toLowerCase(), m[1]!);
      }
    }
    const bypassed: string[] = [];
    for (const file of GOVERNED) {
      for (const line of read(file).split("\n")) {
        if (/^\s*--[a-z0-9-]+:/.test(line)) continue;
        for (const [value, name] of declared) {
          if (line.toLowerCase().includes(value)) bypassed.push(`${file}: ${value} is var(${name})`);
        }
      }
    }
    expect(
      bypassed,
      "a colour was written raw when a token already holds that exact value. " +
        "Change the token and this rule will not follow — use var().",
    ).toEqual([]);
  });

  it("keeps the count of colour literals at or under the ceiling", () => {
    const loose = GOVERNED.flatMap((f) => coloursIn(f));
    expect(
      loose.length,
      `${loose.length} colour literals, ceiling ${COLOUR_CEILING}. A new one means ` +
        "a colour was chosen at a call site. If it is a tier the palette should " +
        "own, name it; if it is a one-off shadow, it is part of the tail this " +
        "ratchet is draining.",
    ).toBeLessThanOrEqual(COLOUR_CEILING);
  });

  it("has a ceiling that is still worth having", () => {
    /* THE THIRD SCALE DID NOT HAVE THIS, AND THAT IS WHY IT DRIFTED. Type and
       spacing each carry a test whose only job is to fail when the ceiling has
       floated above the real count; colour did not, so when ninety-six dead
       rules were deleted and took twenty-one colour literals with them, the
       ratchet went on happily allowing twenty-one new ones. A ratchet that
       cannot notice its own slack is a ratchet that only ever ran once. */
    const loose = GOVERNED.flatMap((f) => coloursIn(f));
    expect(
      COLOUR_CEILING - loose.length,
      `the ceiling is ${COLOUR_CEILING} and there are only ${loose.length} literals ` +
        "left. Lower it — slack in a ratchet is room for the thing it was built " +
        "to stop.",
    ).toBeLessThanOrEqual(3);
  });
});

describe("the type scale is one scale", () => {
  it("declares every step it claims, in one place", () => {
    /* If a step is renamed or dropped, the call sites below are pointing at
       nothing and the browser silently falls back to an initial value — which
       is exactly how the first version of this migration turned the four
       signposts from 10px into 16px without any rule looking wrong. */
    const system = read("system.css");
    for (const step of [
      "--t-display",
      "--t-reading",
      "--t-home-reading",
      "--t-lead",
      "--t-body",
      "--t-input",
      /* `--t-note` (14) AND `--t-fine` (12) LEFT THE SCALE on 2026-10-11,
         and the list is the right place to notice: five steps inside four
         pixels is not a hierarchy, and the founder called it — "keep
         consistent throughout without too many variations. This size is
         perfect." `--t-note` folded into `--t-ui`, `--t-fine` and the old
         11px `--t-meta` into one 12px `--t-meta`. The reasoning is in
         system.css where the steps are declared. */
      "--t-ui",
      "--t-meta",
      "--t-label",
      "--t-micro",
    ]) {
      expect(
        new RegExp(`(?<![\\w-])${step}:`).test(system),
        `\`${step}\` is no longer declared in system.css. Every call site that ` +
          "names it now resolves to nothing and falls back to an initial value, " +
          "which does not look like a broken rule anywhere — it looks like type " +
          "that quietly changed size.",
      ).toBe(true);
    }
  });

  it("never sets a size in half pixels", () => {
    const offenders: string[] = [];
    for (const file of GOVERNED_LAYOUT) {
      for (const v of sizesIn(file)) if (/\d+\.\d+px/.test(v)) offenders.push(`${file}: ${v}`);
    }
    expect(
      offenders,
      "a half-pixel size is back. There is no reading of the scale in which " +
        "13.5px is a deliberate step — it is a call-site nudge, and seven of " +
        "them had shipped by the time anyone counted. Pick the step above or " +
        "below it.",
    ).toEqual([]);
  });

  it("keeps the count of un-tokenised sizes at or under the ceiling", () => {
    const loose: string[] = [];
    for (const file of GOVERNED_LAYOUT) {
      for (const v of sizesIn(file)) if (!onTheScale(v)) loose.push(`${file}: ${v}`);
    }
    expect(
      loose.length,
      `${loose.length} literal font sizes, and the ceiling is ${CEILING}.\n` +
        `  ${loose.join("\n  ")}\n` +
        "A new literal means a size was chosen at a call site instead of taken " +
        "from the scale. Either it is one of the named steps — use the token — " +
        "or it is a step the scale is missing, in which case name it in " +
        "system.css and say why — but read the note on the reading cluster " +
        "first: `--t-note` and `--t-fine` were named that way and then " +
        "removed for being indistinguishable from their neighbours.",
    ).toBeLessThanOrEqual(CEILING);
  });

  it("has a ceiling that is still worth having", () => {
    /* A ratchet whose ceiling has drifted far above the real count has stopped
       ratcheting: it would take a dozen new literals before it complained. If
       this fails, the work is done — lower `CEILING` to the number reported. */
    const loose = GOVERNED_LAYOUT.flatMap((f) => sizesIn(f).filter((v) => !onTheScale(v)));
    expect(
      CEILING - loose.length,
      `the ceiling is ${CEILING} and there are only ${loose.length} literals left. ` +
        "Lower the ceiling to match — slack in a ratchet is room for the thing " +
        "it was built to stop.",
    ).toBeLessThanOrEqual(3);
  });
});

/**
 * THE LABEL REGISTER IS ONE RULE, AND STAYS ONE RULE.
 *
 * Founder, 2026-08-25: "ensure font and text style used is also consistent
 * and feel like we built it from an official design system instead of using
 * random font and sizes and spacing here and there."
 *
 * Small, uppercase, tracked — the most repeated gesture in the product, and
 * on 2026-08-26 it was declared TWENTY-FIVE times across `home.css`,
 * `chrome.css` and `global.css`, in four sizes, five trackings and three
 * weights. `chrome.css` had already begun correcting `global.css` by
 * overriding it rather than editing it, which is how three sheets end up
 * disagreeing about one gesture and nobody notices, because every one of them
 * looks reasonable on its own.
 *
 * The count is the whole gate. One declaration cannot drift from itself; two
 * can, and the one that stops being read is the one that keeps being edited.
 */
describe("the label register is declared once", () => {
  const SHEETS = ["home.css", "chrome.css", "global.css", "system.css", "layers.css"] as const;

  const bodies = (name: string): string =>
    /* the same comment-blanking the rest of this file does: these sheets quote
       CSS in their prose, and a gate that reads its own documentation as
       evidence reports work that was never done */
    readFileSync(resolve(STYLES, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, " ");

  it("nothing in the tree says `uppercase` except the register", () => {
    const where = SHEETS.map((name) => ({
      name,
      count: (bodies(name).match(/text-transform:\s*uppercase/g) ?? []).length,
    })).filter((sheet) => sheet.count > 0);

    expect(
      where.map((sheet) => `${sheet.name}:${sheet.count}`).join(" "),
      "the register must be declared in exactly one place, in system.css",
    ).toBe("system.css:1");
  });

  it("it is set in tokens, not in numbers somebody remembered", () => {
    const css = bodies("system.css");
    const rule = css.match(/@layer register\s*\{([\s\S]*)\}\s*$/);
    expect(rule, "there is no `register` layer in system.css").not.toBeNull();
    const body = rule![1]!;
    expect(body).toContain("font-size: var(--t-label-size, var(--t-label))");
    expect(body).toContain("letter-spacing: 0.16em");
    expect(body).toContain("font-weight: 500");
  });

  it("the register layer holds that one rule and nothing else", () => {
    /* THE LAYER IS NOT A CONVENIENCE FOR WINNING ARGUMENTS WITH THE CASCADE.
       It is last so that one declaration cannot be out-ranked — by a `font:`
       shorthand in `chrome.css`, or by `home.css` landing after `system.css`
       in the same layer, both of which really happened. The moment a second
       rule moves in to borrow that power, the layer stops meaning "the
       register" and starts meaning "things that win", and the next person
       cannot tell which. */
    const body = bodies("system.css").match(/@layer register\s*\{([\s\S]*)\}\s*$/)![1]!;
    const rules = (body.match(/\{/g) ?? []).length;
    expect(rules, "the register layer must hold exactly one rule").toBe(1);
  });

  it("the layer order names it last", () => {
    const order = bodies("layers.css").match(/@layer\s+([a-z,\s]+);/);
    expect(order, "layers.css no longer declares an order").not.toBeNull();
    const names = order![1]!.split(",").map((one) => one.trim());
    expect(names[names.length - 1], "`register` must be the last layer").toBe("register");
  });
});

/**
 * ONE TYPEFACE, AND A RATCHET THAT HOLDS IT AT ONE.
 *
 * Founder, 2026-12-27: "폰트도 다양하게 봐봐 젤 이 프로덕트에 맞는 깔끔한
 * 옵션으로 부탁해"; "simple design is best design … apple style". Until that
 * day Latin and numerals were drawn in Jost and Hangul in Pretendard, so a
 * sentence mixing them changed face mid-line; the page-title rule wore a
 * third (Fraunces); `index.html` asked two other hosts for six families.
 * Now one family, Pretendard Variable, bundled from the app's own origin.
 *
 * These read the sources, so they hold the rule and not the look: a face
 * that fails to arrive is a thing only a browser can say.
 */
describe("one typeface", () => {
  const SRC = resolve(HERE, "../src");
  const sheets = readdirSync(STYLES).filter((name) => name.endsWith(".css"));
  /** Where a stack may be spelled: the one face, and the device's monospace. */
  const DEFINES: Record<string, RegExp> = {
    "claims.css": /--waka-face:\s*"Pretendard Variable",[^;]*;/,
    "global.css": /--font-mono:\s*ui-monospace,[^;]*;/,
  };

  it("no stylesheet spells a font stack outside the token definitions", () => {
    const literal: string[] = [];
    for (const file of sheets) {
      if (file === "fonts.css" || file === "font-files.css" || file === "font-report.css") continue;
      let css = read(file);
      if (DEFINES[file]) css = css.replace(DEFINES[file]!, "");
      /* every `font-family` is a token or `inherit` */
      for (const [, value] of css.matchAll(/(?:^|[;{\s])font-family\s*:\s*([^;}]+)/g)) {
        if (!/^(?:var\(--[a-z-]+\)|inherit)\s*(?:!important)?$/.test(value!.trim())) literal.push(`${file}: font-family: ${value!.trim()}`);
      }
      /* every face token points at another token */
      for (const [, name, value] of css.matchAll(/(--(?:waka-face|waka-page-serif|font-[a-z]+|voice-[a-z]+))\s*:\s*([^;]+);/g)) {
        if (!/^var\(--[a-z-]+\)$/.test(value!.trim())) literal.push(`${file}: ${name}: ${value!.trim()}`);
      }
      /* and no `font:` shorthand smuggles a family in */
      for (const [, value] of css.matchAll(/(?:^|[;{\s])font\s*:\s*([^;}]+)/g)) {
        if (/["']|serif|monospace|system-ui/.test(value!)) literal.push(`${file}: font: ${value!.trim()}`);
      }
    }
    expect(literal, "a face is named at a call site; point it at --waka-face (or --font-mono)").toEqual([]);
    for (const [file, definition] of Object.entries(DEFINES)) expect(read(file), `${file} lost its definition`).toMatch(definition);
  });

  it("the set of font families the app loads is exactly one, from its own origin", () => {
    /* the device's face at once, the files after the page (`font-files.css`) */
    const fonts = (readFileSync(resolve(STYLES, "fonts.css"), "utf8") + readFileSync(resolve(STYLES, "font-files.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, " ");
    expect([...fonts.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((m) => m[1])).toEqual(["pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css"]);
    /* the two faces declared here name faces already on the device, and no file */
    const faces = [...fonts.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]!);
    expect(faces).toHaveLength(2);
    for (const face of faces) { expect(face).not.toMatch(/url\(/); expect(face).toMatch(/src: local\(/); }
    /* Android's face is set at Pretendard's own width (0.8643 of an em a syllable,
       against 0.92), so a line does not break elsewhere when the files arrive; the
       overrides are divided by it, so its baseline is the other face's. */
    const adjust = Number(/size-adjust: ([\d.]+)%/.exec(faces[1]!)![1]) / 100;
    expect(0.92 * adjust).toBeCloseTo(0.8643, 3);
    const lines = (face: string) => ['ascent', 'descent'].map((edge) => Number(new RegExp(`${edge}-override: ([\\d.]+)%`).exec(face)![1]));
    lines(faces[1]!).forEach((edge, at) => expect(edge * adjust).toBeCloseTo(lines(faces[0]!)[at]!, 1));
    /* no other stylesheet declares a face or imports one */
    for (const file of sheets) if (!/^font(?:s|-files|-report)\.css$/.test(file)) expect(read(file), `${file} loads a font`).not.toMatch(/@font-face|@import[^;]*(?:font|pretendard)/i);
    /* nothing is asked of another host, by the page or by a script */
    const html = readFileSync(resolve(HERE, "../index.html"), "utf8").replace(/<!--[\s\S]*?-->/g, " ");
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/);
    const preloads = [...html.matchAll(/<link\b[^>]*rel="preload"[^>]*as="font"[^>]*>/g)].map((m) => m[0]);
    expect(preloads.length).toBeGreaterThan(0);
    for (const link of preloads) {
      expect(link).toMatch(/href="\/node_modules\/pretendard\/dist\/web\/variable\/woff2-dynamic-subset\/PretendardVariable\.subset\.\d+\.woff2"/);
      expect(link, "a font preload without crossorigin is fetched twice").toMatch(/\bcrossorigin\b/);
    }
    expect(Object.keys(JSON.parse(readFileSync(resolve(HERE, "../package.json"), "utf8")).dependencies).filter((name) => /font|pretendard/i.test(name))).toEqual(["pretendard"]);
    expect(readFileSync(resolve(SRC, "main.tsx"), "utf8")).toMatch(/^import "\.\/styles\/fonts\.css";$\n^void import\("\.\/styles\/font-files\.css"\)/m);
  });

  /* THE ONE OTHER FACE (founder, 2026-12-29: "이쁘고 감각적인거"): the title of
     a page of the report, which is a picture and never the app. Held here to
     what makes that true: whole files of our own with their licence beside
     them, and one script that asks for them, when a page is drawn. */
  it("the report's title face is drawn, never set in the app, and comes with its licence", () => {
    const sheet = read("font-report.css"), files = [...sheet.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]!);
    expect(new Set([...sheet.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]))).toEqual(new Set(["Noto Serif KR"]));
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) { expect(file).toMatch(/^\.\.\/fonts\/noto-serif-kr-black\/[\w-]+\.woff2$/); expect(statSync(resolve(STYLES, file)).size).toBeGreaterThan(0); }
    expect(readFileSync(resolve(SRC, "fonts/noto-serif-kr-black/LICENSE"), "utf8")).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
    const asks: string[] = [];
    const walk = (dir: string): void => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(?:tsx?|css)$/.test(entry.name) && /font-report\.css["']|REPORT_FACE/.test(readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, " "))) asks.push(path.slice(SRC.length + 1));
    } };
    walk(SRC);
    expect(asks.sort()).toEqual(["lib/face.ts", "lib/report-page.ts"]);
    expect(readFileSync(resolve(SRC, "lib/report-page.ts"), "utf8")).toMatch(/await import\("\.\.\/styles\/font-report\.css"\)/);
  });

  it("no script names a face except the one file that holds it", () => {
    const named: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = resolve(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && !path.endsWith("lib/face.ts")) {
          const code = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
          if (/["'`][^"'`\n]*(?:\bJost\b|Fraunces|Pretendard|Inter Tight|Caveat|Instrument Serif|JetBrains|sans-serif)[^"'`\n]*["'`]/.test(code)) named.push(path.slice(SRC.length + 1));
        }
      }
    };
    walk(SRC);
    expect(named, "a face is named in a script; read FACE from lib/face.ts").toEqual([]);
  });
});
