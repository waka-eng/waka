-- What WAKA wrote from a save goes when the save does, as a reaction already
-- does (0099). Three tables quote saves in a sentence: a student's week
-- reading, tonight's line, and a pod's step, which the whole pod reads.
--   deleted, or out of memory   all three go, answered or not
--   its words edited            the pod's step always (others read it); a
--                               reading or a line only while unanswered
--   taken out of the cohort     the pod's step
CREATE OR REPLACE FUNCTION "forget_cohort_lines_citing_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE gone boolean := TG_OP = 'DELETE';
BEGIN
  IF NOT gone THEN gone := OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL; END IF;
  DELETE FROM "week_readings" WHERE "profile_id" = OLD."profile_id" AND OLD."id" = ANY("inspiration_ids") AND (gone OR "verdict" IS NULL);
  DELETE FROM "tonight_lines" WHERE "profile_id" = OLD."profile_id" AND OLD."id" = ANY("inspiration_ids") AND (gone OR "verdict" IS NULL);
  DELETE FROM "pod_steps" WHERE OLD."id" = ANY("inspiration_ids");
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_cohort_lines_on_delete" AFTER DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_cohort_lines_citing_inspiration"();--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_cohort_lines_on_edit" AFTER UPDATE OF "text", "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."text" IS DISTINCT FROM NEW."text" OR (OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL))
  EXECUTE FUNCTION "forget_cohort_lines_citing_inspiration"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "forget_pod_steps_citing_placement"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "pod_steps" s USING "groups" g
    WHERE g."id" = s."pod_group_id" AND g."parent_group_id" = OLD."group_id" AND OLD."inspiration_id" = ANY(s."inspiration_ids");
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "group_inspirations_forget_pod_steps" AFTER DELETE ON "group_inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_pod_steps_citing_placement"();
