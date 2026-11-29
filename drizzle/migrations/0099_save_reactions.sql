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
-- change, or it leaves memory, the line goes; and so does any line that
-- noticed a connection to a save that is deleted, edited or excluded.
CREATE OR REPLACE FUNCTION "forget_save_reactions_citing_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_reactions" WHERE "profile_id" = OLD."profile_id"
    AND ("inspiration_id" = OLD."id" OR OLD."id" = ANY("connects_to"));
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_reactions_on_delete" AFTER DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_reactions_citing_inspiration"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_reactions_on_edit" AFTER UPDATE OF "text", "prompt", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR OLD."prompt" IS DISTINCT FROM NEW."prompt"
    OR (OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL))
  EXECUTE FUNCTION "forget_save_reactions_citing_inspiration"();
