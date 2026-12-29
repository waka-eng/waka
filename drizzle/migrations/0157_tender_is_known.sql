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
-- WHAT WAKA HAD ALREADY WRITTEN FROM IT GOES THE MOMENT IT IS JUDGED SO: every
-- stored line, pair, starter and answer that rests on it, as when it is left out
-- of memory. A line of the reading is hidden by its saves at the read, and the
-- app asks for a new reading (`withdrawFromSignals`).
CREATE OR REPLACE FUNCTION "withdraw_what_rests_on_tender"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "hunches" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids");
  DELETE FROM "chat_openings" WHERE "profile_id" = NEW."profile_id"
    AND ("inspiration_id" = NEW."id" OR "other_inspiration_id" = NEW."id");
  DELETE FROM "save_reactions" WHERE "profile_id" = NEW."profile_id"
    AND ("inspiration_id" = NEW."id" OR NEW."id" = ANY("connects_to"));
  DELETE FROM "week_readings" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids");
  DELETE FROM "tonight_lines" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids");
  DELETE FROM "pod_steps" WHERE NEW."id" = ANY("inspiration_ids");
  DELETE FROM "save_drawings" WHERE "profile_id" = NEW."profile_id" AND ("inspiration_id" = NEW."id" OR "shows" @> ARRAY[NEW."id"]);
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
CREATE TRIGGER "inspirations_forget_asked_answer_on_tender" AFTER UPDATE OF "tender" ON "inspirations"
  FOR EACH ROW WHEN (NEW."tender" IS TRUE AND OLD."tender" IS NOT TRUE)
  EXECUTE FUNCTION "forget_asked_answer_of_inspiration"();
