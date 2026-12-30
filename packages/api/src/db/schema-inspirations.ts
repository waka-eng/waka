/**
 * Drizzle ORM schema — inspirations (layer 1).
 *
 * An inspiration is a capture event: whatever arrived — pasted text, a link,
 * an image, an agent's relayed excerpt. Editable and deletable, unbounded,
 * and never distilled in place: distillation produces *signals* (layer 2),
 * which cite inspirations as evidence.
 *
 * Inspirations cross an account boundary ONLY when their author marked them
 * public. That is a deliberate reversal of the original invariant ("only
 * signals are shareable"): rooms now hold a field made of their members'
 * memories, so a room can show what people actually keep rather than only the
 * machine's readings of it. The gate is per capture and set by the person
 * saving it, never inferred and never defaulted open — `private` is the
 * default at the column level, so anything written by an older path or a
 * client that has not been updated stays invisible to everyone else.
 * See docs/data-model.md.
 *
 * `source` records whose initiative the content is, which is a different
 * fact from which session captured it (that is the session's bound profile):
 * an agent relaying the human's own words on request writes "app"; an agent
 * logging its own observation writes "agent".
 */

import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  customType,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./schema-profiles";

const tsvector=customType<{data:string;driverData:string}>({dataType:()=> 'tsvector'});

/** Shape of what arrived. Advisory: extraction reads the content regardless. */
/**
 * "decision" joined the shape kinds 2026-08-23 (goals/no-quiet-corners.md,
 * Phase 1): a decision is a capture, not a layer — recorded by the acting
 * session into its own profile, optionally citing the principles it
 * consulted through `decision_principle_citations`, whose composite FKs
 * make an invented citation physically unstorable.
 */
export const inspirationKindValues = ["note", "link", "image", "mixed", "decision", "audio"] as const;
export type InspirationKind = (typeof inspirationKindValues)[number];
export const inspirationKindEnum = pgEnum("inspiration_kind", inspirationKindValues);

/**
 * THE DOOR A SAVE CAME THROUGH, when the app knows it (principles-as-context
 * goal, Phase 5): the share sheet, the day-one import, or an AI chat pasted
 * or shared (kept as the person's lines and the AI's quote). NULL is typed
 * in WAKA, or saved before this was recorded. Never shown; counted weekly.
 */
export const inspirationArrivalValues = ["share", "import", "chat", "list"] as const;
export type InspirationArrival = (typeof inspirationArrivalValues)[number];

/** Whose initiative the content is — never inferred from the connection. */
export const inspirationSourceValues = ["app", "agent"] as const;
export type InspirationSource = (typeof inspirationSourceValues)[number];
export const inspirationSourceEnum = pgEnum("inspiration_source", inspirationSourceValues);

/**
 * Who may see this capture. `private` is the whole archive's default and the
 * column default, so the failure mode of every bug, older row and stale
 * client is "nobody else sees it" rather than "everyone does".
 *
 * `public` does not mean the internet — it means the rooms this profile's
 * account belongs to. There is no world-readable capture.
 */
export const inspirationVisibilityValues = ["private", "public"] as const;
export type InspirationVisibility = (typeof inspirationVisibilityValues)[number];
export const inspirationVisibilityEnum = pgEnum(
  "inspiration_visibility",
  inspirationVisibilityValues,
);

export const inspirations = pgTable(
  "inspirations",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),

    text: text("text").notNull(),
    /** Full normalized original wording for evidence comparisons, computed on save/edit. */
    evidenceTextHash: text("evidence_text_hash").generatedAlwaysAs(sql`evidence_text_hash("text")`),
    /** Internal raw-text projection. Trigger-maintained; historical rows may
     * be unfilled and search must use current text in that case. No DTO field. */
    textSearchVector:tsvector('text_search_vector'),
    textSearchVectorPolicy:integer('text_search_vector_policy'),
    kind: inspirationKindEnum("kind"),
    /**
     * WHAT THIS KEEP IS ABOUT, in a word or two — the archive's shelves.
     *
     * Derived, never filed. There is no folder to put a keep in and no tag to
     * remember to apply: saving has to cost nothing, and a taxonomy a person
     * maintains is a cost charged at exactly the moment the product promises
     * not to charge one. The reading names it, the same pass that names a
     * signal, from the same material.
     *
     * FREE TEXT, NOT AN ENUM, and deliberately so. An enum would be a
     * taxonomy decided here, in advance, for everybody — and the whole claim
     * of this product is that what a person keeps about is particular to
     * them. The vocabulary converges instead by showing the model the
     * shelves this archive already has (see `existingCategories` in
     * signal-derivation), which is a convergence per person rather than a
     * constraint across everyone.
     *
     * NULL is a real answer and the default: a keep the reading could not
     * place sits in "all" and in nothing else, which is honest. Nothing
     * downstream may treat null as a category named "null".
     */
    category: text("category"),
    /**
     * THE QUESTION THIS WAS AN ANSWER TO, when it was one (insight goal,
     * phase 3, 2026-11-26): onboarding asks three, and an answer without its
     * question loses what it means. Context for the readings, never shown as
     * the save's own words. NULL for an ordinary save.
     */
    prompt: text("prompt"),
    /**
     * WHETHER IT SPEAKS OF SOMETHING WAKA LEAVES ALONE (2026-12-29,
     * `lib/tender.ts`): a death, an illness, harm, wanting to die, an open
     * wound. NULL is not judged. Never shown to anybody, never a label. It is
     * true of `tenderRevision` of the material (`inspiration_revisions`), and
     * of the words `tenderTextHash` names.
     */
    tender: boolean("tender"),
    tenderRevision: bigint("tender_revision", { mode: "number" }),
    tenderTextHash: text("tender_text_hash"),
    source: inspirationSourceEnum("source").notNull().default("app"),
    visibility: inspirationVisibilityEnum("visibility").notNull().default("private"),
    /**
     * The experience this memory was kept during — nullable, because most
     * personal captures are not "during" anything nameable. The composite FK
     * `(profile_id, experience_id) → experiences (profile_id, id)` lives in
     * migration 0026 rather than here (same reason `profiles.group_id`'s
     * does: it needs `ON DELETE SET NULL (experience_id)`, the column-list
     * form, which the builder cannot express — a bare SET NULL on a
     * composite key would null `profile_id` too).
     */
    experienceId: uuid("experience_id"),
    arrivedVia: text("arrived_via").$type<InspirationArrival>(),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Retained in the archive, excluded from machine memory by the owner. */
    memoryExcludedAt: timestamp("memory_excluded_at", { withTimezone: true }),
    reviewAfter: timestamp("review_after", { withTimezone: true }),
    reviewVersion: integer("review_version").notNull().default(0),
    reviewRequestId: uuid("review_request_id"),
    reviewChoice: text("review_choice").$type<'relevant' | 'not_relevant' | 'later'>(),
  },
  (table) => ({
    // The archive's default read: newest first, scoped to one profile.
    profileCreatedIdx: index("inspirations_profile_created_idx").on(
      table.profileId,
      table.createdAt.desc(),
    ),
    /**
     * Full-text search index. The old archive filtered the newest ~200 rows
     * in application memory, so recall silently stopped at the edge of that
     * window; searching in Postgres is what makes a deep archive findable.
     * "simple" rather than "english": WAKA captures are frequently Korean,
     * and the simple configuration does not stem-mangle non-English text.
     */
    textSearchIdx: index("inspirations_text_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${table.text})`,
    ),
    /**
     * The target of every child table's composite foreign key. Children
     * reference (profile_id, id) rather than id alone, so Postgres itself
     * refuses a row whose parent belongs to a different profile — tenant
     * isolation becomes an invariant of the schema instead of a rule every
     * query has to remember.
     *
     * A table constraint rather than a unique index: a composite foreign key
     * needs its target to exist when the constraint is created, and
     * constraints are emitted with the table while indexes come after.
     */
    profileIdIdUnique: unique("inspirations_profile_id_id_unique").on(
      table.profileId,
      table.id,
    ),
    arrivedVia: check("inspirations_arrived_via_check",
      sql`${table.arrivedVia} IS NULL OR ${table.arrivedVia} IN ('share', 'import', 'chat', 'list')`),
  }),
);

export type Inspiration = typeof inspirations.$inferSelect;
export type NewInspiration = typeof inspirations.$inferInsert;

export const inspirationsRelations = relations(inspirations, ({ one }) => ({
  profile: one(profiles, {
    fields: [inspirations.profileId],
    references: [profiles.id],
  }),
}));
