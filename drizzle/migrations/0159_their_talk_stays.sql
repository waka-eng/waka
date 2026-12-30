-- A GUESS THEY BEGAN A CHAT ON IS NOT DELETED BY A YES (2026-12-30,
-- `packages/api/src/lib/tender.ts`). The chat opens on the guess's own words, read
-- from its row: with the row gone their talk said "That has changed or been
-- deleted", though they changed nothing. It stays for the chat alone and is said by
-- no reader while the judgement is yes. The rest of the function is as in
-- `tender_is_known`.
CREATE OR REPLACE FUNCTION "withdraw_what_rests_on_tender"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "hunches" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids")
    AND "status" NOT IN ('affirmed', 'declined') AND "correction" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "line_reactions" WHERE "line_reactions"."hunch_id" = "hunches"."id")
    AND NOT EXISTS (SELECT 1 FROM "conversations" WHERE "conversations"."profile_id" = "hunches"."profile_id" AND "conversations"."deleted_at" IS NULL
      AND "conversations"."opening"->'hunch'->>'id' = "hunches"."id"::text);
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
$$;
