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
 *     the row id never leaves the server. `line` is written once, at the
 *     match, from abstract themes only, and is immutable (migration 0100);
 *     ending the introduction erases it and every message.
 *   - `introduction_messages`: the anonymous chat, by SIDE, never by profile.
 *     A database trigger refuses a message unless both sides said yes and
 *     the introduction is still open.
 *   - `introduction_theme_vectors`: WAKA's own theme phrases (never anyone's
 *     words) embedded in the matching space. Nothing personal.
 *
 * DELETION CASCADES. Deleting a profile deletes its introductions and their
 * messages; turning introductions off ends every open one and erases its
 * line and chat (`lib/introductions.ts`).
 *
 * Humans only: a trigger in migration 0100 refuses agent and room profiles.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { profiles } from "./schema-profiles";

export const introductionConsents = pgTable("introduction_consents", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  /** When the person first answered the ask, either way. It never repeats. */
  answeredAt: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const introductionAnswerValues = ["yes", "no"] as const;
export type IntroductionAnswer = (typeof introductionAnswerValues)[number];
export const introductionSideValues = ["a", "b"] as const;
export type IntroductionSide = (typeof introductionSideValues)[number];
export const introductionLineLocaleValues = ["en", "ko"] as const;
export type IntroductionLineLocale = (typeof introductionLineLocaleValues)[number];

export const introductions = pgTable("introductions", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** EACH SIDE'S OWN HANDLE: the only id a person is ever given. Two random
      values, so the two people never hold a shared token. */
  handleA: uuid("handle_a").notNull().defaultRandom(),
  handleB: uuid("handle_b").notNull().defaultRandom(),
  profileAId: uuid("profile_a_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  profileBId: uuid("profile_b_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  /** The one shared line, written from abstract themes only and leak checked.
      Null: light only (no theme was common enough, or the check refused it),
      and null again once the introduction ends. */
  line: text("line"),
  lineLocale: text("line_locale").$type<IntroductionLineLocale>(),
  /** yes: approved the preview (Send). no: Not now. Null: not answered. */
  answerA: text("answer_a").$type<IntroductionAnswer>(),
  answerB: text("answer_b").$type<IntroductionAnswer>(),
  answeredAAt: timestamp("answered_a_at", { withTimezone: true }),
  answeredBAt: timestamp("answered_b_at", { withTimezone: true }),
  /** Ended by a side (Not now, End, turning introductions off). Null while open. */
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endedBy: text("ended_by").$type<IntroductionSide>(),
  /** The ender also turned introductions off. Told only to the ender. */
  endedOff: boolean("ended_off").notNull().default(false),
  /** That side has read the ended state; it is not shown again. */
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
    sql`(${table.answerA} IS NULL OR ${table.answerA} IN ('yes', 'no')) AND (${table.answerB} IS NULL OR ${table.answerB} IN ('yes', 'no'))`),
  endedCheck: check("introductions_ended_check",
    sql`(${table.endedAt} IS NULL) = (${table.endedBy} IS NULL) AND (${table.endedBy} IS NULL OR ${table.endedBy} IN ('a', 'b'))`),
  lineCheck: check("introductions_line_check",
    sql`(${table.line} IS NULL OR char_length(${table.line}) BETWEEN 1 AND 200) AND (${table.lineLocale} IS NULL OR ${table.lineLocale} IN ('en', 'ko')) AND (${table.line} IS NULL OR ${table.lineLocale} IS NOT NULL)`),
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
  /** SHA-256 of the exact phrase embedded; a reworded theme is embedded again. */
  inputHash: text("input_hash").notNull(),
  embedding: jsonb("embedding").$type<number[]>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.themeKey, table.space], name: "introduction_theme_vectors_pkey" }),
}));
