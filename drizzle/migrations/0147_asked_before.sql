ALTER TYPE "public"."background_job_type" ADD VALUE IF NOT EXISTS 'answer_asked' BEFORE 'write_week_reading';--> statement-breakpoint
CREATE TABLE "asked_before" (
	"profile_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"top_of_mind_id" uuid NOT NULL,
	"body_revision" bigint NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	"tried" uuid[] DEFAULT '{}' NOT NULL,
	"inspiration_id" uuid,
	"span" text,
	"sentence" text,
	"next_question" text,
	"answered_at" timestamp with time zone,
	"said_at" timestamp with time zone,
	"closer" text,
	"closer_at" timestamp with time zone,
	CONSTRAINT "asked_before_pkey" PRIMARY KEY("profile_id","entry_id"),
	CONSTRAINT "asked_before_shape" CHECK (CASE WHEN "asked_before"."inspiration_id" IS NULL
    THEN "asked_before"."span" IS NULL AND "asked_before"."sentence" IS NULL AND "asked_before"."next_question" IS NULL AND "asked_before"."answered_at" IS NULL AND "asked_before"."closer" IS NULL AND "asked_before"."closer_at" IS NULL
    ELSE coalesce(char_length("asked_before"."span") BETWEEN 1 AND 240 AND char_length("asked_before"."sentence") BETWEEN 1 AND 200, false) AND "asked_before"."answered_at" IS NOT NULL
      AND ("asked_before"."next_question" IS NULL OR char_length("asked_before"."next_question") BETWEEN 1 AND 200)
      AND ("asked_before"."closer" IS NULL) = ("asked_before"."closer_at" IS NULL) AND ("asked_before"."closer" IS NULL OR char_length("asked_before"."closer") BETWEEN 1 AND 1000) END),
	CONSTRAINT "asked_before_bounded" CHECK (cardinality("asked_before"."tried") <= 24)
);
--> statement-breakpoint
ALTER TABLE "asked_before" ADD CONSTRAINT "asked_before_reading_fk" FOREIGN KEY ("profile_id","top_of_mind_id") REFERENCES "public"."top_of_minds"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_before" ADD CONSTRAINT "asked_before_entry_fk" FOREIGN KEY ("top_of_mind_id","entry_id") REFERENCES "public"."top_of_mind_entries"("top_of_mind_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_before" ADD CONSTRAINT "asked_before_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asked_before_inspiration_idx" ON "asked_before" USING btree ("profile_id","inspiration_id");--> statement-breakpoint
-- An answer goes with the inspiration it was read in: changed, left out of
-- memory or deleted, and the question stands unanswered. Whether it was ever
-- said (`said_at`) stays, so the same question never comes up twice.
CREATE OR REPLACE FUNCTION "forget_asked_answer_of_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed record;
BEGIN
  IF TG_OP = 'INSERT' THEN changed := NEW; ELSE changed := OLD; END IF;
  UPDATE "asked_before" SET "inspiration_id" = NULL, "span" = NULL, "sentence" = NULL, "next_question" = NULL,
      "answered_at" = NULL, "closer" = NULL, "closer_at" = NULL
    WHERE "profile_id" = changed."profile_id" AND "inspiration_id" = changed."id";
  UPDATE "asked_before" SET "tried" = array_remove("tried", changed."id")
    WHERE "profile_id" = changed."profile_id" AND "tried" @> ARRAY[changed."id"];
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
-- BEFORE the row goes, so the foreign key finds nothing left to take with it.
CREATE TRIGGER "inspirations_forget_asked_answer_on_delete" BEFORE DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_asked_answer_of_inspiration"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_asked_answer_on_edit" AFTER UPDATE OF "text", "prompt", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR OLD."prompt" IS DISTINCT FROM NEW."prompt"
    OR (OLD."memory_excluded_at" IS NULL) IS DISTINCT FROM (NEW."memory_excluded_at" IS NULL))
  EXECUTE FUNCTION "forget_asked_answer_of_inspiration"();--> statement-breakpoint
-- What was read off an attachment, and an answer kept with it, are its words too.
CREATE OR REPLACE FUNCTION "forget_asked_answer_on_material"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed record;
BEGIN
  IF TG_OP = 'INSERT' THEN changed := NEW; ELSE changed := OLD; END IF;
  UPDATE "asked_before" SET "inspiration_id" = NULL, "span" = NULL, "sentence" = NULL, "next_question" = NULL,
      "answered_at" = NULL, "closer" = NULL, "closer_at" = NULL
    WHERE "profile_id" = changed."profile_id" AND "inspiration_id" = changed."inspiration_id";
  UPDATE "asked_before" SET "tried" = array_remove("tried", changed."inspiration_id")
    WHERE "profile_id" = changed."profile_id" AND "tried" @> ARRAY[changed."inspiration_id"];
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "attachments_forget_asked_answer_on_change" AFTER INSERT OR DELETE ON "attachments"
  FOR EACH ROW EXECUTE FUNCTION "forget_asked_answer_on_material"();--> statement-breakpoint
CREATE TRIGGER "attachments_forget_asked_answer_on_read" AFTER UPDATE OF "enrichment_text", "enrichment_status", "transcript_correction", "transcript_revision", "title" ON "attachments"
  FOR EACH ROW WHEN (OLD."enrichment_text" IS DISTINCT FROM NEW."enrichment_text" OR OLD."enrichment_status" IS DISTINCT FROM NEW."enrichment_status"
    OR OLD."transcript_correction" IS DISTINCT FROM NEW."transcript_correction" OR OLD."transcript_revision" IS DISTINCT FROM NEW."transcript_revision"
    OR OLD."title" IS DISTINCT FROM NEW."title")
  EXECUTE FUNCTION "forget_asked_answer_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_asked_answer_on_change" AFTER INSERT OR DELETE ON "reflections"
  FOR EACH ROW EXECUTE FUNCTION "forget_asked_answer_on_material"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_asked_answer_on_edit" AFTER UPDATE OF "question", "answer", "skipped" ON "reflections"
  FOR EACH ROW WHEN (OLD."question" IS DISTINCT FROM NEW."question" OR OLD."answer" IS DISTINCT FROM NEW."answer" OR OLD."skipped" IS DISTINCT FROM NEW."skipped")
  EXECUTE FUNCTION "forget_asked_answer_on_material"();
