ALTER TYPE "public"."background_job_type" ADD VALUE IF NOT EXISTS 'draw_save' BEFORE 'write_week_reading';--> statement-breakpoint
CREATE TABLE "save_drawings" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"spec" jsonb,
	"sentence" text,
	"question" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shows" uuid[] DEFAULT '{}' NOT NULL,
	"shows_principles" uuid[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone,
	CONSTRAINT "save_drawings_pkey" PRIMARY KEY("profile_id","inspiration_id"),
	CONSTRAINT "save_drawings_shape" CHECK (("save_drawings"."outcome" = 'drawn' AND "save_drawings"."spec" IS NOT NULL AND jsonb_typeof("save_drawings"."spec") = 'object' AND char_length("save_drawings"."sentence") BETWEEN 1 AND 160 AND char_length("save_drawings"."question") BETWEEN 1 AND 160)
    OR ("save_drawings"."outcome" IN ('none', 'refused') AND "save_drawings"."spec" IS NULL AND "save_drawings"."sentence" IS NULL AND "save_drawings"."question" IS NULL AND "save_drawings"."sources" = '[]'::jsonb)),
	CONSTRAINT "save_drawings_bounded" CHECK (cardinality("save_drawings"."shows") <= 3 AND cardinality("save_drawings"."shows_principles") <= 3)
);
--> statement-breakpoint
ALTER TABLE "save_drawings" ADD CONSTRAINT "save_drawings_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "save_drawings_shows_idx" ON "save_drawings" USING gin ("shows");--> statement-breakpoint
-- A drawing goes with what it shows. Its own inspiration's words changing,
-- leaving memory or being deleted takes it, and so does the same happening to
-- an inspiration it was woven with. Opening it then draws it again.
CREATE OR REPLACE FUNCTION "forget_save_drawings_showing_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_drawings" WHERE "profile_id" = OLD."profile_id"
    AND ("inspiration_id" = OLD."id" OR "shows" @> ARRAY[OLD."id"]);
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_drawings_on_delete" AFTER DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_drawings_showing_inspiration"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_drawings_on_edit" AFTER UPDATE OF "text", "prompt", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR OLD."prompt" IS DISTINCT FROM NEW."prompt"
    OR (OLD."memory_excluded_at" IS NULL) IS DISTINCT FROM (NEW."memory_excluded_at" IS NULL))
  EXECUTE FUNCTION "forget_save_drawings_showing_inspiration"();--> statement-breakpoint
-- What was read off an attachment, and an answer kept with it, are its words too.
CREATE OR REPLACE FUNCTION "forget_save_drawings_on_material"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed record;
BEGIN
  IF TG_OP = 'INSERT' THEN changed := NEW; ELSE changed := OLD; END IF;
  IF changed."inspiration_id" IS NOT NULL THEN
    DELETE FROM "save_drawings" WHERE "profile_id" = changed."profile_id"
      AND ("inspiration_id" = changed."inspiration_id" OR "shows" @> ARRAY[changed."inspiration_id"]);
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "attachments_forget_save_drawings_on_change" AFTER INSERT OR DELETE ON "attachments"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_drawings_on_material"();--> statement-breakpoint
CREATE TRIGGER "attachments_forget_save_drawings_on_read" AFTER UPDATE OF "enrichment_text", "enrichment_status", "transcript_correction", "transcript_revision", "title" ON "attachments"
  FOR EACH ROW WHEN (OLD."enrichment_text" IS DISTINCT FROM NEW."enrichment_text" OR OLD."enrichment_status" IS DISTINCT FROM NEW."enrichment_status"
    OR OLD."transcript_correction" IS DISTINCT FROM NEW."transcript_correction" OR OLD."transcript_revision" IS DISTINCT FROM NEW."transcript_revision"
    OR OLD."title" IS DISTINCT FROM NEW."title")
  EXECUTE FUNCTION "forget_save_drawings_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_save_drawings_on_change" AFTER INSERT OR DELETE ON "reflections"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_drawings_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_save_drawings_on_edit" AFTER UPDATE OF "question", "answer", "skipped" ON "reflections"
  FOR EACH ROW WHEN (OLD."question" IS DISTINCT FROM NEW."question" OR OLD."answer" IS DISTINCT FROM NEW."answer" OR OLD."skipped" IS DISTINCT FROM NEW."skipped")
  EXECUTE FUNCTION "forget_save_drawings_on_material"();--> statement-breakpoint
-- A principle it shows, rewritten, disputed, no longer supported or deleted.
CREATE OR REPLACE FUNCTION "forget_save_drawings_showing_principle"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_drawings" WHERE "profile_id" = OLD."profile_id" AND "shows_principles" @> ARRAY[OLD."id"];
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "principles_forget_save_drawings_on_delete" AFTER DELETE ON "principles"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_drawings_showing_principle"();--> statement-breakpoint
CREATE TRIGGER "principles_forget_save_drawings_on_edit" AFTER UPDATE OF "statement", "state", "unsupported_at" ON "principles"
  FOR EACH ROW WHEN (OLD."statement" IS DISTINCT FROM NEW."statement" OR OLD."state" IS DISTINCT FROM NEW."state"
    OR (OLD."unsupported_at" IS NULL AND NEW."unsupported_at" IS NOT NULL))
  EXECUTE FUNCTION "forget_save_drawings_showing_principle"();
