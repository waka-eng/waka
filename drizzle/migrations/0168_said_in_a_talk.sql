-- A LINE CHOSEN FROM A TALK'S TRANSCRIPT, AND THE SPEAKER'S YES TO SHOWING IT (2026-12-30,
-- `packages/api/src/lib/speaker-yes.ts`). Locks are taken in the order the app takes them:
-- the talk, the list, the line. After five seconds of waiting it gives up and nothing has changed.
SET lock_timeout = '5s';--> statement-breakpoint
DO $$ BEGIN LOCK TABLE "group_moments" IN SHARE ROW EXCLUSIVE MODE; END $$;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD COLUMN "speaker_yes_wording" text;--> statement-breakpoint
ALTER TABLE "broadcast_lists" ADD CONSTRAINT "broadcast_lists_speaker_yes_check" CHECK (("broadcast_lists"."speaker_yes_at" IS NULL) = ("broadcast_lists"."speaker_yes_wording" IS NULL));--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD COLUMN "said_in" uuid;--> statement-breakpoint
ALTER TABLE "broadcast_items" ADD CONSTRAINT "broadcast_items_said_in_group_moments_id_fk" FOREIGN KEY ("said_in") REFERENCES "public"."group_moments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "broadcast_items_said_in_idx" ON "broadcast_items" USING btree ("said_in") WHERE "broadcast_items"."said_in" IS NOT NULL;--> statement-breakpoint
RESET lock_timeout;
