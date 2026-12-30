CREATE TABLE "people_stopped" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "people_reports" ADD COLUMN "chat_id" uuid;--> statement-breakpoint
ALTER TABLE "people_reports" ADD COLUMN "act" text;--> statement-breakpoint
ALTER TABLE "people_reports" ADD COLUMN "dealt_by" uuid;--> statement-breakpoint
ALTER TABLE "people_stopped" ADD CONSTRAINT "people_stopped_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_reports" ADD CONSTRAINT "people_reports_chat_id_people_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."people_chats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_reports" ADD CONSTRAINT "people_reports_dealt_by_profiles_id_fk" FOREIGN KEY ("dealt_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_reports" ADD CONSTRAINT "people_reports_acts" CHECK (("people_reports"."dealt_at" IS NULL) = ("people_reports"."act" IS NULL) AND ("people_reports"."act" IS NULL OR "people_reports"."act" IN ('nothing', 'ended', 'stopped')) AND ("people_reports"."dealt_by" IS NULL OR "people_reports"."act" IS NOT NULL));--> statement-breakpoint
-- SOMEBODY WHO WAS STOPPED has no way back in: not to being found, not to a seat in any talk.
CREATE OR REPLACE FUNCTION "people_not_stopped"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "people_stopped" s WHERE s."profile_id" = NEW."profile_id") THEN
    RAISE EXCEPTION 'this person may not use people and chats' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_finding_not_stopped" BEFORE INSERT ON "people_finding" FOR EACH ROW EXECUTE FUNCTION "people_not_stopped"();--> statement-breakpoint
CREATE TRIGGER "people_chat_members_not_stopped" BEFORE INSERT ON "people_chat_members" FOR EACH ROW EXECUTE FUNCTION "people_not_stopped"();--> statement-breakpoint
CREATE TRIGGER "people_chat_members_not_stopped_back" BEFORE UPDATE OF "left_at" ON "people_chat_members" FOR EACH ROW WHEN (OLD."left_at" IS NOT NULL AND NEW."left_at" IS NULL) EXECUTE FUNCTION "people_not_stopped"();
