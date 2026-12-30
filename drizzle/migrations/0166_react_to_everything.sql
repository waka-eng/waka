-- WHATEVER WAKA SAYS ON HOME CAN BE FELT (2026-12-30, `packages/api/src/lib/line-reactions.ts`):
-- the thought after a save, a memo brought up, a principle, the answer to an old question
-- and last night's line, in the one table that held a line, a pattern and a guess.
-- Every lock together, or none (0164 says why); held already where 0164 runs in the same transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE line_reactions, tonight_lines IN ACCESS EXCLUSIVE MODE;
      LOCK TABLE inspirations, profiles, save_reactions, principles, asked_before IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;--> statement-breakpoint
ALTER TABLE "tonight_lines" ADD CONSTRAINT "tonight_lines_profile_id_id_unique" UNIQUE("profile_id","id");--> statement-breakpoint
ALTER TABLE "line_reactions" DROP CONSTRAINT "line_reactions_of_one_check";--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "thought_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "save_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "principle_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "asked_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "night_id" uuid;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD COLUMN "stood" text;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_thought_fk" FOREIGN KEY ("profile_id","thought_id") REFERENCES "public"."save_reactions"("profile_id","inspiration_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_save_fk" FOREIGN KEY ("profile_id","save_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_principle_fk" FOREIGN KEY ("profile_id","principle_id") REFERENCES "public"."principles"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_asked_fk" FOREIGN KEY ("profile_id","asked_entry_id") REFERENCES "public"."asked_before"("profile_id","entry_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_night_fk" FOREIGN KEY ("profile_id","night_id") REFERENCES "public"."tonight_lines"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_thought_unique" UNIQUE("thought_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_save_unique" UNIQUE("save_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_principle_unique" UNIQUE("principle_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_asked_unique" UNIQUE("asked_entry_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_night_unique" UNIQUE("night_id");--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_stood_check" CHECK ("line_reactions"."stood" IS NULL OR ("line_reactions"."stood" IN ('held', 'aspirational') AND "line_reactions"."principle_id" IS NOT NULL AND "line_reactions"."kind" = 'no'));--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_of_one_check" CHECK (num_nonnulls("line_reactions"."entry_id", "line_reactions"."signal_id", "line_reactions"."hunch_id", "line_reactions"."thought_id", "line_reactions"."save_id", "line_reactions"."principle_id", "line_reactions"."asked_entry_id", "line_reactions"."night_id") = 1 AND ("line_reactions"."entry_id" IS NULL) = ("line_reactions"."top_of_mind_id" IS NULL));--> statement-breakpoint
-- WHAT THEY FELT SOMETHING AT IS NOT DELETED BY A YES ("does this speak of something WAKA
-- leaves alone"): the face is kept, and no reader says the line while the judgement is yes.
-- The rest of the function is as in `their_talk_stays`.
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
    AND ("inspiration_id" = NEW."id" OR NEW."id" = ANY("connects_to")) AND "closer" IS NULL AND "answered_at" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "line_reactions" WHERE "line_reactions"."profile_id" = "save_reactions"."profile_id" AND "line_reactions"."thought_id" = "save_reactions"."inspiration_id");
  DELETE FROM "week_readings" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids") AND "verdict" IS NULL;
  DELETE FROM "tonight_lines" WHERE "profile_id" = NEW."profile_id" AND NEW."id" = ANY("inspiration_ids") AND "verdict" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "line_reactions" WHERE "line_reactions"."night_id" = "tonight_lines"."id");
  DELETE FROM "pod_steps" WHERE NEW."id" = ANY("inspiration_ids") AND "answer" IS NULL;
  DELETE FROM "save_drawings" WHERE "profile_id" = NEW."profile_id" AND ("inspiration_id" = NEW."id" OR "shows" @> ARRAY[NEW."id"]);
  UPDATE "asked_before" SET "inspiration_id" = NULL, "span" = NULL, "sentence" = NULL, "next_question" = NULL, "answered_at" = NULL
    WHERE "profile_id" = NEW."profile_id" AND "inspiration_id" = NEW."id" AND "closer" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "line_reactions" WHERE "line_reactions"."profile_id" = "asked_before"."profile_id" AND "line_reactions"."asked_entry_id" = "asked_before"."entry_id");
  RETURN NULL;
END;
$$;
--> statement-breakpoint
-- THE ANSWER GOES WITH THE MEMO IT WAS READ IN (0148 empties the row, which stays), and so
-- does what they felt at it: other words later are not the ones they felt it at.
CREATE OR REPLACE FUNCTION "forget_what_was_felt_at_an_answer"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "line_reactions" WHERE "profile_id" = NEW."profile_id" AND "asked_entry_id" = NEW."entry_id";
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "asked_before_forget_what_was_felt" AFTER UPDATE OF "sentence" ON "asked_before"
  FOR EACH ROW WHEN (OLD."sentence" IS NOT NULL AND NEW."sentence" IS DISTINCT FROM OLD."sentence")
  EXECUTE FUNCTION "forget_what_was_felt_at_an_answer"();
--> statement-breakpoint
-- And a thought written over in its place: a face is at the words that stood there.
CREATE OR REPLACE FUNCTION "forget_what_was_felt_at_a_thought"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "line_reactions" WHERE "profile_id" = NEW."profile_id" AND "thought_id" = NEW."inspiration_id";
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "save_reactions_forget_what_was_felt" AFTER UPDATE OF "line" ON "save_reactions"
  FOR EACH ROW WHEN (NEW."line" IS DISTINCT FROM OLD."line")
  EXECUTE FUNCTION "forget_what_was_felt_at_a_thought"();
