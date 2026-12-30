-- A LINE CHOSEN FROM A TALK'S TRANSCRIPT, AND THE SPEAKER'S YES TO SHOWING IT (2026-12-30,
-- `packages/api/src/lib/speaker-yes.ts`): the words as they were said beside the line, and whether the
-- transcript says the speaker said them; the phrases it breaks into, the one that reached a student
-- (`lib/pressed-phrase.ts`), and the evenings lines were brought (`lib/program-evening.ts`).
-- Every lock together, or none (0165 says why). 0165 to 0168 are released and do not ask for these tables,
-- so this is deployed after them, on its own.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE broadcast_lists, broadcast_items, broadcast_item_saves, talk_transcript_lines IN ACCESS EXCLUSIVE MODE;
      LOCK TABLE profiles, group_moments IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE TABLE "program_evenings" (
	"profile_id" uuid NOT NULL,
	"night" date NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "program_evenings_pk" PRIMARY KEY("profile_id","night")
);
ALTER TABLE "program_evenings" ADD CONSTRAINT "program_evenings_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_at" timestamp with time zone;
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_wording" text;
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_speaker_yes_check" CHECK (("broadcast_lists"."speaker_yes_at" IS NULL) = ("broadcast_lists"."speaker_yes_wording" IS NULL));
ALTER TABLE "broadcast_items" ADD COLUMN "said_in" uuid;
ALTER TABLE "broadcast_items" ADD COLUMN "said_words" text;
ALTER TABLE "broadcast_items" ADD COLUMN "said_by_speaker" boolean;
ALTER TABLE "broadcast_items" ADD COLUMN "phrases" text[];
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_said_in_group_moments_id_fk" FOREIGN KEY ("said_in") REFERENCES "public"."group_moments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_said_check" CHECK (("broadcast_items"."said_in" IS NOT NULL OR "broadcast_items"."said_words" IS NULL) AND ("broadcast_items"."said_words" IS NULL) = ("broadcast_items"."said_by_speaker" IS NULL));
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_phrases_check" CHECK ("broadcast_items"."phrases" IS NULL OR cardinality("broadcast_items"."phrases") BETWEEN 2 AND 6);
CREATE INDEX "broadcast_items_said_in_idx" ON "broadcast_items" USING btree ("said_in") WHERE "broadcast_items"."said_in" IS NOT NULL;
ALTER TABLE "talk_transcript_lines" ADD COLUMN "by_speaker" boolean;
ALTER TABLE "broadcast_item_saves" ADD COLUMN "pressed_phrase" text;
ALTER TABLE "broadcast_item_saves" ADD CONSTRAINT "broadcast_item_saves_pressed_check" CHECK ("broadcast_item_saves"."pressed_phrase" IS NULL OR length("broadcast_item_saves"."pressed_phrase") BETWEEN 1 AND 2000);
-- A save's row outlives the save, so that it can be added again. What reached them does not: however
-- the save goes (deleted, or by its key), the phrase goes with it.
CREATE FUNCTION "public"."forget_pressed_phrase"() RETURNS trigger AS $$
BEGIN
  NEW.pressed_phrase := NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER broadcast_item_saves_forget_phrase BEFORE UPDATE ON "public"."broadcast_item_saves"
  FOR EACH ROW WHEN (NEW.inspiration_id IS NULL AND NEW.pressed_phrase IS NOT NULL) EXECUTE FUNCTION "public"."forget_pressed_phrase"();
