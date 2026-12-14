ALTER TYPE "public"."background_job_type" ADD VALUE IF NOT EXISTS 'react_to_save';--> statement-breakpoint
CREATE TABLE "save_reactions" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"line" text NOT NULL,
	"connects_to" uuid[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"shown_at" timestamp with time zone,
	CONSTRAINT "save_reactions_pkey" PRIMARY KEY("profile_id","inspiration_id")
);
--> statement-breakpoint
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "save_reactions_unseen_idx" ON "save_reactions" USING btree ("profile_id","created_at" DESC NULLS LAST) WHERE "save_reactions"."shown_at" IS NULL;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_line_length_check" CHECK (char_length("line") BETWEEN 1 AND 160);--> statement-breakpoint
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_connects_check" CHECK (cardinality("connects_to") <= 3 AND NOT ("inspiration_id" = ANY("connects_to")));--> statement-breakpoint
-- A reaction quotes what it rests on: when its own save's words or question
-- change, or it leaves memory, the line goes. A line that noticed a
-- connection to a save that is DELETED or EXCLUDED from memory goes too,
-- said or not: deleting a save must remove what quotes it (a chat opened on
-- that line still opens, on the save alone). A cited save merely EDITED
-- takes only a line not yet said; a said line may be bound to a chat.
CREATE OR REPLACE FUNCTION "forget_save_reactions_citing_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM "save_reactions" WHERE "profile_id" = OLD."profile_id"
      AND ("inspiration_id" = OLD."id" OR OLD."id" = ANY("connects_to"));
  ELSIF OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL THEN
    DELETE FROM "save_reactions" WHERE "profile_id" = OLD."profile_id"
      AND ("inspiration_id" = OLD."id" OR OLD."id" = ANY("connects_to"));
  ELSE
    DELETE FROM "save_reactions" WHERE "profile_id" = OLD."profile_id"
      AND ("inspiration_id" = OLD."id" OR (OLD."id" = ANY("connects_to") AND "shown_at" IS NULL));
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_reactions_on_delete" AFTER DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_reactions_citing_inspiration"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_reactions_on_edit" AFTER UPDATE OF "text", "prompt", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR OLD."prompt" IS DISTINCT FROM NEW."prompt"
    OR (OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL))
  EXECUTE FUNCTION "forget_save_reactions_citing_inspiration"();
--> statement-breakpoint
-- And the line goes when what it saw changes: what was read off one of the
-- save's attachments (its words fixed, a transcript corrected, a re-read),
-- an attachment removed, or one of its answers edited or removed. Only a
-- line not yet said: a said line may be bound to a chat, so it stays until
-- the save's own words change.
CREATE OR REPLACE FUNCTION "forget_save_reactions_on_material"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."inspiration_id" IS NOT NULL THEN
    DELETE FROM "save_reactions" WHERE "profile_id" = OLD."profile_id" AND "inspiration_id" = OLD."inspiration_id" AND "shown_at" IS NULL;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "attachments_forget_save_reactions_on_delete" AFTER DELETE ON "attachments"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_reactions_on_material"();--> statement-breakpoint
CREATE TRIGGER "attachments_forget_save_reactions_on_read" AFTER UPDATE OF "enrichment_text", "enrichment_status", "transcript_correction", "transcript_revision", "title" ON "attachments"
  FOR EACH ROW WHEN (OLD."enrichment_text" IS DISTINCT FROM NEW."enrichment_text" OR OLD."enrichment_status" IS DISTINCT FROM NEW."enrichment_status"
    OR OLD."transcript_correction" IS DISTINCT FROM NEW."transcript_correction" OR OLD."transcript_revision" IS DISTINCT FROM NEW."transcript_revision"
    OR OLD."title" IS DISTINCT FROM NEW."title")
  EXECUTE FUNCTION "forget_save_reactions_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_save_reactions_on_delete" AFTER DELETE ON "reflections"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_reactions_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_save_reactions_on_edit" AFTER UPDATE OF "question", "answer", "skipped" ON "reflections"
  FOR EACH ROW WHEN (OLD."question" IS DISTINCT FROM NEW."question" OR OLD."answer" IS DISTINCT FROM NEW."answer" OR OLD."skipped" IS DISTINCT FROM NEW."skipped")
  EXECUTE FUNCTION "forget_save_reactions_on_material"();
