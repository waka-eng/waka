ALTER TABLE "save_reactions" ADD COLUMN IF NOT EXISTS "moment" jsonb;
-- The moment names the earlier save it showed by id (`moment.linkedId`), also
-- when no line cited it (`connects_to` is then empty, so the 0099 trigger does
-- not see it). When that earlier save is deleted or leaves memory, the id
-- goes, and with it the mark that this moment kept its promise: deleting a
-- save removes what points at it. The outcome word and the times stay.
CREATE OR REPLACE FUNCTION "forget_save_moment_link"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "save_reactions" SET "moment" = "moment" - 'linkedId' - 'kept'
    WHERE "profile_id" = OLD."profile_id" AND "moment" ->> 'linkedId' = OLD."id"::text;
  RETURN NULL;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "inspirations_forget_save_moment_link_on_delete" ON "inspirations";--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moment_link_on_delete" AFTER DELETE ON "inspirations"
  FOR EACH ROW EXECUTE FUNCTION "forget_save_moment_link"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "inspirations_forget_save_moment_link_on_exclude" ON "inspirations";--> statement-breakpoint
CREATE TRIGGER "inspirations_forget_save_moment_link_on_exclude" AFTER UPDATE OF "memory_excluded_at" ON "inspirations"
  FOR EACH ROW WHEN (OLD."memory_excluded_at" IS NULL AND NEW."memory_excluded_at" IS NOT NULL)
  EXECUTE FUNCTION "forget_save_moment_link"();
