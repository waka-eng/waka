/** Thirty-day recovery outside the live memory stack; see docs/data-model.md. */
import { sql } from "drizzle-orm";
import { bigint, boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { inspirationKindEnum, inspirationSourceEnum, inspirationVisibilityEnum, type InspirationArrival } from "./schema-inspirations";
import type { Attachment } from "./schema-attachments";
import { profiles } from "./schema-profiles";

export const DELETED_KEEP_DAYS = 30;
/** JSON preserves every attachment field; timestamps cross the boundary as ISO strings. */
export type DeletedAttachment = { [K in keyof Attachment]:
  Attachment[K] extends Date ? string : Attachment[K] extends Date | null ? string | null : Attachment[K] };

export interface DeletedReflection {
  question: string;
  answer: string | null;
  skipped: boolean;
  /** When it was answered; not on a copy older than 2026-12-29. */
  answeredAt?: string;
}

/** What else comes back with the save, each only if what it points at is still there. */
export interface DeletedCarried {
  experienceId?: string;
  arrivedVia?: InspirationArrival;
  /** Their last answer to "is this still you?", and when it is asked again. */
  review?: { after: string | null; version: number; choice: 'relevant' | 'not_relevant' | 'later' | null };
  /** The line of their own note it was marked in, with what the speaker was saying. */
  noteOrigin?: { noteId: string; markedAt: string; lineStart: number; lineEnd: number; quote: string | null; quoteKo: string | null; clientMarkId: string | null };
  /** The lines of a program it was added from (`broadcast_item_saves`). */
  programLines?: string[];
  /** The words of that line that reached them. */
  pressedPhrase?: string;
  /** The chat it was taken from. */
  chatOrigin?: { conversationId: string | null; messageId: string | null; authorship: 'user' | 'adopted'; createdAt: string };
}

export const deletedInspirations = pgTable(
  "deleted_inspirations",
  {
    /** The inspiration's own id, reused when it comes back. */
    id: uuid("id").primaryKey(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    kind: inspirationKindEnum("kind"),
    category: text("category"),
    source: inspirationSourceEnum("source").notNull(),
    visibility: inspirationVisibilityEnum("visibility").notNull(),
    /** The question it answered, when it was an answer to one. */
    prompt: text("prompt"),
    /** Left out of WAKA's memory by its owner: it comes back left out. */
    memoryExcludedAt: timestamp("memory_excluded_at", { withTimezone: true }),
    /** The rest of what the save knew about itself; `{}` on a copy older than this. */
    carried: jsonb("carried").$type<DeletedCarried>().notNull().default({}),
    /** Restore must advance past both pre-deletion fences, even if clocks repeat. */
    personalRevision: bigint("personal_revision", { mode: "bigint" }).notNull().default(sql`0`),
    publicRevision: bigint("public_revision", { mode: "bigint" }).notNull().default(sql`0`),
    reflections: jsonb("reflections").$type<DeletedReflection[]>().notNull().default([]),
    attachments: jsonb("attachments").$type<DeletedAttachment[]>().notNull().default([]),
    /** Whether it had any attachment (photo, recording, file or link). */
    hadPhoto: boolean("had_photo").notNull().default(false),
    /** When it was first kept — what "Kept <date>" says after a restore. */
    keptAt: timestamp("kept_at", { withTimezone: true }).notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    attachmentKeys: index("deleted_inspirations_attachments_idx").using("gin", sql`${table.attachments} jsonb_path_ops`),
    recent: index("deleted_inspirations_recent").on(table.profileId, table.deletedAt),
    /** The daily sweep reads by age across everyone (`sweepDeletedShelf`). */
    expiry: index("deleted_inspirations_expiry").on(table.deletedAt),
  }),
);
