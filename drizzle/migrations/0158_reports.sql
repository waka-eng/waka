ALTER TYPE "public"."background_job_type" ADD VALUE IF NOT EXISTS 'write_report' BEFORE 'write_week_reading';--> statement-breakpoint
CREATE TABLE "report_lines" (
	"profile_id" uuid NOT NULL,
	"season" date NOT NULL,
	"place" smallint NOT NULL,
	"kind" text NOT NULL,
	"slot" text NOT NULL,
	"words" text NOT NULL,
	"shown" text,
	"chosen" boolean DEFAULT false NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"also_id" uuid,
	CONSTRAINT "report_lines_pkey" PRIMARY KEY("profile_id","season","place","slot"),
	CONSTRAINT "report_lines_shape" CHECK ("report_lines"."kind" IN ('poster', 'work', 'turn', 'want', 'pair') AND "report_lines"."place" BETWEEN 0 AND 11
    AND char_length("report_lines"."words") BETWEEN 1 AND 240 AND ("report_lines"."shown" IS NULL OR char_length("report_lines"."shown") BETWEEN 1 AND 240))
);
--> statement-breakpoint
CREATE TABLE "report_photos" (
	"profile_id" uuid NOT NULL,
	"season" date NOT NULL,
	"place" smallint NOT NULL,
	"attachment_id" uuid NOT NULL,
	CONSTRAINT "report_photos_pkey" PRIMARY KEY("profile_id","season","place")
);
--> statement-breakpoint
CREATE TABLE "report_refusals" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"words" text NOT NULL,
	"refused_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_refusals_pkey" PRIMARY KEY("profile_id","inspiration_id","words"),
	CONSTRAINT "report_refusals_shape" CHECK (char_length("report_refusals"."words") BETWEEN 1 AND 240)
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"profile_id" uuid NOT NULL,
	"season" date NOT NULL,
	"made_from" text NOT NULL,
	"worded" boolean DEFAULT false NOT NULL,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_pkey" PRIMARY KEY("profile_id","season")
);
--> statement-breakpoint
ALTER TABLE "report_lines" ADD CONSTRAINT "report_lines_report_fk" FOREIGN KEY ("profile_id","season") REFERENCES "public"."reports"("profile_id","season") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_photos" ADD CONSTRAINT "report_photos_report_fk" FOREIGN KEY ("profile_id","season") REFERENCES "public"."reports"("profile_id","season") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_lines_inspiration_idx" ON "report_lines" USING btree ("profile_id","inspiration_id");--> statement-breakpoint
CREATE INDEX "report_lines_also_idx" ON "report_lines" USING btree ("profile_id","also_id");--> statement-breakpoint
CREATE INDEX "report_photos_attachment_idx" ON "report_photos" USING btree ("attachment_id");--> statement-breakpoint
-- A line goes with what it was cut from. Deleted is the foreign keys' work;
-- changed, or left out of memory, is this. A title of WAKA's rests on two, and
-- goes with either.
CREATE OR REPLACE FUNCTION "forget_report_lines_of_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "report_lines" WHERE "profile_id" = NEW."profile_id" AND ("inspiration_id" = NEW."id" OR "also_id" = NEW."id");
  DELETE FROM "report_refusals" WHERE "profile_id" = NEW."profile_id" AND "inspiration_id" = NEW."id" AND position("words" IN NEW."text") = 0;
  IF NEW."memory_excluded_at" IS NOT NULL THEN
    DELETE FROM "report_photos" WHERE "profile_id" = NEW."profile_id"
      AND "attachment_id" IN (SELECT "id" FROM "attachments" WHERE "profile_id" = NEW."profile_id" AND "inspiration_id" = NEW."id");
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
-- An answer kept with it is their words too.
CREATE OR REPLACE FUNCTION "forget_report_lines_of_answer"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "report_lines" WHERE "profile_id" = OLD."profile_id" AND ("inspiration_id" = OLD."inspiration_id" OR "also_id" = OLD."inspiration_id");
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- A photo on a page is the person's own. Asked here and not by a key on both,
-- which would need a new index on "attachments": building it stops every read and
-- write of a file until the whole migration ends. A file never changes owner.
CREATE OR REPLACE FUNCTION "report_photo_is_theirs"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "attachments" WHERE "id" = NEW."attachment_id" AND "profile_id" = NEW."profile_id") THEN
    RAISE EXCEPTION 'report_photos_owner: the photo is not this person''s' USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'report_photos_owner';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "report_photos_owner" BEFORE INSERT OR UPDATE ON "report_photos"
  FOR EACH ROW EXECUTE FUNCTION "report_photo_is_theirs"();--> statement-breakpoint
-- From here on other tables are held until this is done, so these come last.
ALTER TABLE "report_lines" ADD CONSTRAINT "report_lines_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_lines" ADD CONSTRAINT "report_lines_also_fk" FOREIGN KEY ("profile_id","also_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_refusals" ADD CONSTRAINT "report_refusals_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_report_lines" AFTER UPDATE OF "text", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR (OLD."memory_excluded_at" IS NULL) IS DISTINCT FROM (NEW."memory_excluded_at" IS NULL))
  EXECUTE FUNCTION "forget_report_lines_of_inspiration"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_report_lines_on_delete" AFTER DELETE ON "reflections"
  FOR EACH ROW EXECUTE FUNCTION "forget_report_lines_of_answer"();--> statement-breakpoint
CREATE TRIGGER "reflections_forget_report_lines_on_edit" AFTER UPDATE OF "answer", "skipped" ON "reflections"
  FOR EACH ROW WHEN (OLD."answer" IS DISTINCT FROM NEW."answer" OR OLD."skipped" IS DISTINCT FROM NEW."skipped")
  EXECUTE FUNCTION "forget_report_lines_of_answer"();--> statement-breakpoint
ALTER TABLE "report_photos" ADD CONSTRAINT "report_photos_attachment_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE cascade ON UPDATE no action;
