-- A LINE CHOSEN FROM A TALK'S TRANSCRIPT, AND THE SPEAKER'S YES TO SHOWING IT (2026-12-30,
-- `packages/api/src/lib/speaker-yes.ts`); the phrases it breaks into, the one that reached a
-- student (`lib/pressed-phrase.ts`), and the evenings lines were brought (`lib/program-evening.ts`).
-- Locks are taken in the order the app takes them: the person, the talk, the list, the line, the
-- save of it. After five seconds of waiting it gives up and nothing has changed.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "program_evenings" (
	"profile_id" uuid NOT NULL,
	"night" date NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "program_evenings_pk" PRIMARY KEY("profile_id","night")
);--> statement-breakpoint
ALTER TABLE "program_evenings" ADD CONSTRAINT "program_evenings_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
DO $$ BEGIN LOCK TABLE "group_moments" IN SHARE ROW EXCLUSIVE MODE; END $$;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_wording" text;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_speaker_yes_check" CHECK (("broadcast_lists"."speaker_yes_at" IS NULL) = ("broadcast_lists"."speaker_yes_wording" IS NULL));--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD COLUMN "said_in" uuid;--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD COLUMN "phrases" text[];--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_said_in_group_moments_id_fk" FOREIGN KEY ("said_in") REFERENCES "public"."group_moments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_phrases_check" CHECK ("broadcast_items"."phrases" IS NULL OR cardinality("broadcast_items"."phrases") BETWEEN 2 AND 6);--> statement-breakpoint
CREATE INDEX "broadcast_items_said_in_idx" ON "broadcast_items" USING btree ("said_in") WHERE "broadcast_items"."said_in" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "broadcast_item_saves" ADD COLUMN "pressed_phrase" text;--> statement-breakpoint
ALTER TABLE "broadcast_item_saves" ADD CONSTRAINT "broadcast_item_saves_pressed_check" CHECK ("broadcast_item_saves"."pressed_phrase" IS NULL OR length("broadcast_item_saves"."pressed_phrase") BETWEEN 1 AND 2000);--> statement-breakpoint
-- A save's row outlives the save, so that it can be added again. What reached them does not: however
-- the save goes (deleted, or by its key), the phrase goes with it.
CREATE FUNCTION "public"."forget_pressed_phrase"() RETURNS trigger AS $$
BEGIN
  NEW.pressed_phrase := NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER broadcast_item_saves_forget_phrase BEFORE UPDATE ON "public"."broadcast_item_saves"
  FOR EACH ROW WHEN (NEW.inspiration_id IS NULL AND NEW.pressed_phrase IS NOT NULL) EXECUTE FUNCTION "public"."forget_pressed_phrase"();--> statement-breakpoint
RESET lock_timeout;
