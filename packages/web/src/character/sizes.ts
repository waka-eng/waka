/**
 * ═══ THE CREATURE HAS TWO SIZES (the second whole-flow walk, 2026-12-26) ═══
 *
 * Founder, 2026-08-28: "character shouldnt be responsive to screensize. it
 * should always be consistent size". That was applied to home's canvas and
 * nowhere else (Law 7), so the walk found it at 120 on home, 112 on the
 * pages before home (96 on a short window, 140 on a wide one), 100 in first
 * run, 104, 96 and 88 on the three states of Principles, 104 and 132 on the
 * week page, and 60 or 72 in an empty chat.
 *
 * THE RULE. Where the creature is the one speaking and the page is its
 * place (home, the wait before home, sign-in and first run, Principles, the
 * week page, the week's picture), it is PRESENT: one size, on every screen
 * of every width, so going from one of those pages to another never
 * changes it. Where it only stands at the head of something else (an empty
 * chat, a sheet about someone), it is a MARK: half of that. Nothing in
 * between, and no size chosen from the window.
 *
 * A creature drawn beside another as a pair, or inside a control, is sized
 * by that pair or control and is not a third size of this one.
 */

/** The page is the creature's and it speaks there. Home's size. */
export const CREATURE_PRESENT = 120;
/** It heads something that is not its own page. */
export const CREATURE_MARK = 60;
