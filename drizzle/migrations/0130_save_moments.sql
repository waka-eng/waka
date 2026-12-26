CREATE TABLE "save_moments" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"linked_id" uuid,
	"kept" boolean DEFAULT false NOT NULL,
	"shown_at" timestamp with time zone,
	"opened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "save_moments_pkey" PRIMARY KEY("profile_id","inspiration_id"),
	CONSTRAINT "save_moments_outcome_check" CHECK ("save_moments"."outcome" IN ('link_with_why', 'link_only', 'first_of_kind', 'none')),
	CONSTRAINT "save_moments_link_check" CHECK (("save_moments"."linked_id" IS NULL OR "save_moments"."linked_id" <> "save_moments"."inspiration_id") AND (NOT "save_moments"."kept" OR "save_moments"."linked_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "save_moments" ADD CONSTRAINT "save_moments_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "save_moments" ADD CONSTRAINT "save_moments_linked_fk" FOREIGN KEY ("profile_id","linked_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "save_moments_linked_idx" ON "save_moments" USING btree ("profile_id","linked_id") WHERE "save_moments"."linked_id" IS NOT NULL;--> statement-breakpoint
-- What the moment after a save came to, kept whether or not a line was ever
-- written for it (`save_reactions.line` is required, so a save whose line
-- failed had nowhere to keep that it was told "I'll keep it close").
-- The 0128 column and its trigger are left exactly as they were; nothing
-- writes or reads that column from here on.
--
-- When the EARLIER save a moment showed is deleted, its id and the mark that
-- this moment kept its promise go first (before the delete, so the foreign
-- key never sees a dangling id); the outcome word and the times stay.
CREATE OR REPLACE FUNCTION "forget_save_moments_link_on_delete"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "save_moments" SET "linked_id" = NULL, "kept" = false
    WHERE "profile_id" = OLD."profile_id" AND "linked_id" = OLD."id";
  RETURN OLD;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "inspirations_forget_save_moments_link_on_delete" ON "inspirations";--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moments_link_on_delete" BEFORE DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_moments_link_on_delete"();--> statement-breakpoint
-- When a save leaves memory: its own moment goes (as its reaction row does,
-- 0099), and every moment that showed it loses the id and the kept mark.
CREATE OR REPLACE FUNCTION "forget_save_moments_on_exclude"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_moments" WHERE "profile_id" = OLD."profile_id" AND "inspiration_id" = OLD."id";
  UPDATE "save_moments" SET "linked_id" = NULL, "kept" = false
    WHERE "profile_id" = OLD."profile_id" AND "linked_id" = OLD."id";
  RETURN NULL;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "inspirations_forget_save_moments_on_exclude" ON "inspirations";--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moments_on_exclude" AFTER UPDATE OF "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL)
  EXECUTE FUNCTION "forget_save_moments_on_exclude"();--> statement-breakpoint
-- What 0128 had stored is copied across, so a promise made before this
-- table can still be kept. Only a save still in memory, and an earlier save
-- only while it is the same person's and still in memory. A value that is
-- not one of the closed words, or not a time, is left behind.
INSERT INTO "save_moments" ("profile_id", "inspiration_id", "outcome", "linked_id", "kept", "shown_at", "opened_at", "created_at")
SELECT r."profile_id", r."inspiration_id", r."moment" ->> 'outcome', l."id",
  (l."id" IS NOT NULL AND r."moment" ->> 'kept' = 'true'),
  CASE WHEN r."moment" ->> 'shownAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$' THEN (r."moment" ->> 'shownAt')::timestamptz END,
  CASE WHEN r."moment" ->> 'openedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$' THEN (r."moment" ->> 'openedAt')::timestamptz END,
  r."created_at"
FROM "save_reactions" r
JOIN "inspirations" i ON i."profile_id" = r."profile_id" AND i."id" = r."inspiration_id" AND i."memory_excluded_at" IS NULL
LEFT JOIN "inspirations" l ON l."profile_id" = r."profile_id" AND l."memory_excluded_at" IS NULL AND l."id" <> r."inspiration_id"
  AND l."id" = (CASE WHEN r."moment" ->> 'linkedId' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN (r."moment" ->> 'linkedId')::uuid END)
WHERE r."moment" ->> 'outcome' IN ('link_with_why', 'link_only', 'first_of_kind', 'none')
ON CONFLICT DO NOTHING;
