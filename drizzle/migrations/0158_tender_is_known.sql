ALTER TABLE "inspirations" ADD COLUMN "tender" boolean;--> statement-breakpoint
ALTER TABLE "inspirations" ADD COLUMN "tender_revision" bigint;--> statement-breakpoint
ALTER TABLE "inspirations" ADD COLUMN "tender_text_hash" text;--> statement-breakpoint
-- WHAT IS KEPT AND WHAT MOVES (2026-12-29, `packages/api/src/lib/tender.ts`).
-- NULL is not judged, and every row there is today starts as that: nothing is
-- backfilled. A judgement of "no" is no change of the person's material, so it
-- must not make a reading under way start over. One of "yes" is: what is being
-- written from it must not be published.
DROP TRIGGER "inspirations_generation_revision" ON "inspirations";--> statement-breakpoint
CREATE TRIGGER "inspirations_generation_revision" AFTER UPDATE ON "inspirations"
  FOR EACH ROW WHEN (
    (NEW."tender" IS TRUE AND OLD."tender" IS NOT TRUE) OR
    (to_jsonb(OLD) - ARRAY['updated_at','enrichment_updated_at','enrichment_error_reason','text_search_vector','text_search_vector_policy','review_after','review_version','review_request_id','review_choice','tender','tender_revision','tender_text_hash'])
      IS DISTINCT FROM
    (to_jsonb(NEW) - ARRAY['updated_at','enrichment_updated_at','enrichment_error_reason','text_search_vector','text_search_vector_policy','review_after','review_version','review_request_id','review_choice','tender','tender_revision','tender_text_hash'])
  ) EXECUTE FUNCTION "source_generation_revision"();--> statement-breakpoint
-- WHAT WAKA HAD WRITTEN FROM IT AND NOBODY ANSWERED GOES THE MOMENT IT IS JUDGED
-- SO. NOTHING THEY TYPED OR PRESSED GOES: a guess they answered, a thought they
-- put right or felt something at, a verdict on a week, an evening or a step stays, keeps every refusal
-- working (`said-no.ts`), and is brought up by no reader while the judgement is
-- yes. Judged no later, it is there again. A line of the reading is hidden by its
-- saves at the read, and the app asks for a new reading (`withdrawFromSignals`).
CREATE OR REPLACE FUNCTION "withdraw_what_rests_on_tender"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "hunches" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids")
    AND "status" NOT IN ('affirmed', 'declined') AND "correction" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "line_reactions" WHERE "line_reactions"."hunch_id" = "hunches"."id");
  DELETE FROM "chat_openings" WHERE "profile_id" = NEW."profile_id"
    AND ("inspiration_id" = NEW."id" OR "other_inspiration_id" = NEW."id");
  DELETE FROM "save_reactions" WHERE "profile_id" = NEW."profile_id"
    AND ("inspiration_id" = NEW."id" OR NEW."id" = ANY("connects_to")) AND "closer" IS NULL AND "answered_at" IS NULL;
  DELETE FROM "week_readings" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids") AND "verdict" IS NULL;
  DELETE FROM "tonight_lines" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids") AND "verdict" IS NULL;
  DELETE FROM "pod_steps" WHERE NEW."id" = ANY("inspiration_ids") AND "answer" IS NULL;
  DELETE FROM "save_drawings" WHERE "profile_id" = NEW."profile_id" AND ("inspiration_id" = NEW."id" OR "shows" @> ARRAY[NEW."id"]);
  UPDATE "asked_before" SET "inspiration_id" = NULL, "span" = NULL, "sentence" = NULL, "next_question" = NULL, "answered_at" = NULL
    WHERE "profile_id" = NEW."profile_id" AND "inspiration_id" = NEW."id" AND "closer" IS NULL;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_withdraw_on_tender" AFTER UPDATE OF "tender" ON "inspirations"
  FOR EACH ROW WHEN (NEW."tender" IS TRUE AND OLD."tender" IS NOT TRUE)
  EXECUTE FUNCTION "withdraw_what_rests_on_tender"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moments_on_tender" AFTER UPDATE OF "tender" ON "inspirations"
  FOR EACH ROW WHEN (NEW."tender" IS TRUE AND OLD."tender" IS NOT TRUE)
  EXECUTE FUNCTION "forget_save_moments_on_exclude"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moment_link_on_tender" AFTER UPDATE OF "tender" ON "inspirations"
  FOR EACH ROW WHEN (NEW."tender" IS TRUE AND OLD."tender" IS NOT TRUE)
  EXECUTE FUNCTION "forget_save_moment_link"();--> statement-breakpoint
-- NO PATTERN RESTS ON IT AGAIN WHILE THE JUDGEMENT IS YES, whoever writes. Every
-- writer of evidence leaves it out by itself; this stands behind them all.
CREATE OR REPLACE FUNCTION "leave_tender_out_of_evidence"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "inspirations" WHERE "id" = NEW."inspiration_id" AND "profile_id" = NEW."owner_profile_id" AND "tender" IS TRUE) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "signal_evidence_leaves_tender_out" BEFORE INSERT ON "signal_evidence"
  FOR EACH ROW EXECUTE FUNCTION "leave_tender_out_of_evidence"();--> statement-breakpoint
-- A NO BELONGS TO THE WORDS IT WAS GIVEN FOR. When they change (the text, an
-- answer, a recording's words, what was read off a picture or a page) it is not
-- judged again, in the same write, and our own lists speak until it is read. A
-- yes stays a yes until then. The names sort before the revision triggers, so
-- the inspiration is locked first, as everywhere else.
CREATE OR REPLACE FUNCTION "a_no_was_for_other_words"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."tender" := NULL; NEW."tender_revision" := NULL; NEW."tender_text_hash" := NULL;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_a_no_was_for_other_words" BEFORE UPDATE OF "text", "prompt" ON "inspirations"
  FOR EACH ROW WHEN (OLD."tender" IS FALSE AND NEW."tender" IS FALSE
    AND (OLD."text" IS DISTINCT FROM NEW."text" OR OLD."prompt" IS DISTINCT FROM NEW."prompt"))
  EXECUTE FUNCTION "a_no_was_for_other_words"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "a_no_was_for_other_answers"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_it text; after_it text; changed record;
BEGIN
  IF TG_OP <> 'INSERT' AND NOT OLD."skipped" THEN before_it := OLD."answer"; END IF;
  IF TG_OP <> 'DELETE' AND NOT NEW."skipped" THEN after_it := NEW."answer"; END IF;
  IF before_it IS NOT DISTINCT FROM after_it THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN changed := OLD; ELSE changed := NEW; END IF;
  UPDATE "inspirations" SET "tender" = NULL, "tender_revision" = NULL, "tender_text_hash" = NULL
    WHERE "profile_id" = changed."profile_id" AND "id" = changed."inspiration_id" AND "tender" IS FALSE;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "reflections_a_no_was_for_other_answers" AFTER INSERT OR UPDATE OR DELETE ON "reflections"
  FOR EACH ROW EXECUTE FUNCTION "a_no_was_for_other_answers"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "a_no_was_for_another_reading"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_it text; after_it text; changed record;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_it := concat_ws(chr(31), OLD."title", OLD."enrichment_text", OLD."transcript_correction"); END IF;
  IF TG_OP <> 'DELETE' THEN after_it := concat_ws(chr(31), NEW."title", NEW."enrichment_text", NEW."transcript_correction"); END IF;
  IF coalesce(before_it, '') = coalesce(after_it, '') THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN changed := OLD; ELSE changed := NEW; END IF;
  UPDATE "inspirations" SET "tender" = NULL, "tender_revision" = NULL, "tender_text_hash" = NULL
    WHERE "profile_id" = changed."profile_id" AND "id" = changed."inspiration_id" AND "tender" IS FALSE;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "attachments_a_no_was_for_another_reading" AFTER INSERT OR UPDATE OR DELETE ON "attachments"
  FOR EACH ROW EXECUTE FUNCTION "a_no_was_for_another_reading"();
