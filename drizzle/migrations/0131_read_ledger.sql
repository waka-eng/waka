CREATE TABLE "group_read_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"read_profile_id" uuid NOT NULL,
	"reader_profile_id" uuid,
	"reader_seat" text NOT NULL,
	"door" text NOT NULL,
	"day" date DEFAULT ((now() AT TIME ZONE 'UTC')::date) NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_read_ledger_seat_check" CHECK ("group_read_ledger"."reader_seat" IN ('organizer', 'member')),
	CONSTRAINT "group_read_ledger_other_check" CHECK ("group_read_ledger"."reader_profile_id" IS NULL OR "group_read_ledger"."reader_profile_id" <> "group_read_ledger"."read_profile_id")
);
--> statement-breakpoint
ALTER TABLE "group_read_ledger" ADD CONSTRAINT "group_read_ledger_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_read_ledger" ADD CONSTRAINT "group_read_ledger_read_profile_id_profiles_id_fk" FOREIGN KEY ("read_profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_read_ledger" ADD CONSTRAINT "group_read_ledger_reader_profile_id_profiles_id_fk" FOREIGN KEY ("reader_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_read_ledger_once_idx" ON "group_read_ledger" USING btree ("group_id","read_profile_id","reader_profile_id","door","day");--> statement-breakpoint
CREATE INDEX "group_read_ledger_read_idx" ON "group_read_ledger" USING btree ("read_profile_id","at");--> statement-breakpoint
CREATE INDEX "group_read_ledger_reader_idx" ON "group_read_ledger" USING btree ("reader_profile_id");--> statement-breakpoint
-- APPEND-ONLY. A line of the ledger is never rewritten, with one exception:
-- the reader's id going blank when the reader erases their account (the
-- foreign key's SET NULL). The line is the record of the person who was
-- read, so it stays; lines go when THAT person is erased or the group is
-- removed (the cascades above).
CREATE OR REPLACE FUNCTION "group_read_ledger_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."reader_profile_id" IS NULL AND OLD."reader_profile_id" IS NOT NULL
    AND NEW."id" = OLD."id" AND NEW."group_id" = OLD."group_id" AND NEW."read_profile_id" = OLD."read_profile_id"
    AND NEW."reader_seat" = OLD."reader_seat" AND NEW."door" = OLD."door" AND NEW."day" = OLD."day" AND NEW."at" = OLD."at" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'group_read_ledger is append-only' USING ERRCODE = 'check_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "group_read_ledger_append_only" BEFORE UPDATE ON "group_read_ledger"
  FOR EACH ROW EXECUTE FUNCTION "group_read_ledger_append_only"();
