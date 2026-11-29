/**
 * INTRODUCTIONS, ON THE FOUNDER'S PRIVACY RULE (2026-11-29): "I never want
 * the raw things from my inspirations or even raw top of minds and
 * principles to be shared with that person ... make sure user privacy and
 * data is well kept and never breached but we can design the experience of
 * forming connections."
 *
 * DATA MINIMISATION IS THE SHAPE OF THESE TABLES. What is stored about an
 * introduction is the pair, each side's consent, the one line both approved,
 * and the chat. No principle, save, signal, reading or score is copied here;
 * matching reads meaning (Embedding2 signal vectors) in memory and writes
 * only the result.
 *
 *   - `introduction_consents`: one row per HUMAN profile that answered.
 *     No row means never asked, and off. The matcher reads only `enabled`.
 *   - `introductions`: one row per pair, ever (the unique index makes "never
 *     offered twice" a database fact). Each side holds its own random handle;
 *     the row id never leaves the server. `theme_key` is written once, at the
 *     match, from abstract themes only, and is immutable (migration 0100);
 *     ending the introduction erases it and every message.
 *   - `introduction_messages`: the anonymous chat, by SIDE, never by profile.
 *     A database trigger refuses a message unless both sides said yes and
 *     the introduction is still open.
 *   - `introduction_theme_vectors`: WAKA's own theme phrases (never anyone's
 *     words) embedded in the matching space, with the model that embedded
 *     them. Nothing personal.
 *   - `introduction_followups`: people to look at again (a consenting person
 *     whose meaning just became matchable), written by migration 0100's
 *     triggers and drained into ordinary queue jobs. Ids only.
 *
 * A DECLINE LOOKS EXACTLY LIKE SILENCE. Not now before both approved marks
 * only the decliner's side (`declined_x_at`); the other side's view does not
 * change until the visit lapses at the window's end, which is also what
 * silence does. Erasing an account is the same: before both approved it is a
 * silent decline, after it is the ordinary "ended" (migration 0100's
 * trigger), and the erased side's profile id becomes NULL, so nothing of the
 * erased person is kept. A lapse (`lapsed_at`) erases the line.
 *
 * Humans only: a trigger in migration 0100 refuses agent and room profiles.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { profiles } from "./schema-profiles";

export const introductionConsents = pgTable("introduction_consents", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  /** Whether this person's meaning was matchable at the last change the
      readiness triggers saw (migration 0100): a mark is made only when it
      turns true, so a crossing is noticed once, however many rows or
      transactions carried it. Written only by those triggers. */
  meaningReady: boolean("meaning_ready").notNull().default(false),
  /** When the person first answered the ask, either way. It never repeats. */
  answeredAt: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const introductionAnswerValues = ["yes", "no"] as const;
export type IntroductionAnswer = (typeof introductionAnswerValues)[number];
export const introductionSideValues = ["a", "b"] as const;
export type IntroductionSide = (typeof introductionSideValues)[number];

export const introductions = pgTable("introductions", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** EACH SIDE'S OWN HANDLE: the only id a person is ever given. Two random
      values, so the two people never hold a shared token. */
  handleA: uuid("handle_a").notNull().defaultRandom(),
  handleB: uuid("handle_b").notNull().defaultRandom(),
  /** Null once that person's account is erased (migration 0100's trigger
      first ends or declines their side, so the other side sees no tell). */
  profileAId: uuid("profile_a_id").references(() => profiles.id, { onDelete: "set null" }),
  profileBId: uuid("profile_b_id").references(() => profiles.id, { onDelete: "set null" }),
  /**
   * THE ONE SHARED LINE, AS A THEME KEY: WAKA's own theme, never anyone's
   * words. Each side reads it rendered in THEIR OWN language from the
   * catalog, so the line's language never says anything about the other
   * person; both renderings passed the leak check at the match. Null: light
   * only, and null again once it ends, lapses, or both sides closed.
   */
  themeKey: text("theme_key"),
  /** Say hello on the light only visit. */
  helloAAt: timestamp("hello_a_at", { withTimezone: true }),
  helloBAt: timestamp("hello_b_at", { withTimezone: true }),
  /** The moment both had said hello with neither declined: from here, and
      only from here, either side may preview the line. */
  bothHelloAt: timestamp("both_hello_at", { withTimezone: true }),
  /** yes: approved the preview (Send). Null: not yet. */
  answerA: text("answer_a").$type<IntroductionAnswer>(),
  answerB: text("answer_b").$type<IntroductionAnswer>(),
  answeredAAt: timestamp("answered_a_at", { withTimezone: true }),
  answeredBAt: timestamp("answered_b_at", { withTimezone: true }),
  /** Not now before both approved: that side only, never shown to the other. */
  declinedAAt: timestamp("declined_a_at", { withTimezone: true }),
  declinedBAt: timestamp("declined_b_at", { withTimezone: true }),
  /** Ended after both approved (End, turning off, an erased account). */
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endedBy: text("ended_by").$type<IntroductionSide>(),
  /** The visit's window closed before both approved: the line is erased. */
  lapsedAt: timestamp("lapsed_at", { withTimezone: true }),
  /** That side has read its ended state; it is not shown again. */
  dismissedAAt: timestamp("dismissed_a_at", { withTimezone: true }),
  dismissedBAt: timestamp("dismissed_b_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pairUnique: uniqueIndex("introductions_pair_unique_idx").on(table.profileAId, table.profileBId),
  handleAUnique: uniqueIndex("introductions_handle_a_unique_idx").on(table.handleA),
  handleBUnique: uniqueIndex("introductions_handle_b_unique_idx").on(table.handleB),
  profileBIdx: index("introductions_profile_b_idx").on(table.profileBId),
  orderedPair: check("introductions_ordered_pair_check", sql`${table.profileAId} < ${table.profileBId}`),
  answerCheck: check("introductions_answer_check",
    sql`(${table.answerA} IS NULL OR ${table.answerA} = 'yes') AND (${table.answerB} IS NULL OR ${table.answerB} = 'yes')`),
  endedCheck: check("introductions_ended_check",
    sql`(${table.endedAt} IS NULL) = (${table.endedBy} IS NULL) AND (${table.endedBy} IS NULL OR ${table.endedBy} IN ('a', 'b'))`),
  themeCheck: check("introductions_theme_check", sql`${table.themeKey} IS NULL OR char_length(${table.themeKey}) BETWEEN 1 AND 64`),
}));

export const introductionMessages = pgTable("introduction_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  introductionId: uuid("introduction_id").notNull().references(() => introductions.id, { onDelete: "cascade" }),
  side: text("side").$type<IntroductionSide>().notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  introductionCreatedIdx: index("introduction_messages_introduction_created_idx").on(table.introductionId, table.createdAt),
  sideCheck: check("introduction_messages_side_check", sql`${table.side} IN ('a', 'b')`),
  bodyCheck: check("introduction_messages_body_check", sql`char_length(${table.body}) BETWEEN 1 AND 500`),
}));

export const introductionThemeVectors = pgTable("introduction_theme_vectors", {
  themeKey: text("theme_key").notNull(),
  space: text("space").notNull(),
  /** The model that embedded it; a vector from another model is embedded again. */
  model: text("model").notNull(),
  /** SHA-256 of the exact phrase embedded; a reworded theme is embedded again. */
  inputHash: text("input_hash").notNull(),
  embedding: jsonb("embedding").$type<number[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.themeKey, table.space], name: "introduction_theme_vectors_pkey" }),
}));

export const introductionFollowups = pgTable("introduction_followups", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
