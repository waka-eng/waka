CREATE TABLE "group_placement_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"acted_by_profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"act" text NOT NULL,
	"cause" text DEFAULT 'chosen' NOT NULL,
	"notice_version" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_placement_events_self_check" CHECK ("group_placement_events"."acted_by_profile_id" = "group_placement_events"."profile_id"),
	CONSTRAINT "group_placement_events_act_check" CHECK ("group_placement_events"."act" IN ('put_in', 'taken_out')),
	CONSTRAINT "group_placement_events_cause_check" CHECK ("group_placement_events"."cause" IN ('chosen', 'left', 'save_deleted') AND ("group_placement_events"."act" = 'taken_out' OR "group_placement_events"."cause" = 'chosen'))
);
--> statement-breakpoint
CREATE TABLE "group_tallies" (
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "group_tallies_pk" PRIMARY KEY("group_id","kind"),
	CONSTRAINT "group_tallies_kind_check" CHECK ("group_tallies"."kind" IN ('declined', 'erased')),
	CONSTRAINT "group_tallies_count_check" CHECK ("group_tallies"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "who_else_first_shown" (
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "who_else_first_shown_pk" PRIMARY KEY("group_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "group_placement_events" ADD CONSTRAINT "group_placement_events_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_placement_events" ADD CONSTRAINT "group_placement_events_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_placement_events" ADD CONSTRAINT "group_placement_events_acted_by_profile_id_profiles_id_fk" FOREIGN KEY ("acted_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_tallies" ADD CONSTRAINT "group_tallies_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "who_else_first_shown" ADD CONSTRAINT "who_else_first_shown_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "who_else_first_shown" ADD CONSTRAINT "who_else_first_shown_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_placement_events_group_profile_idx" ON "group_placement_events" USING btree ("group_id","profile_id","at");--> statement-breakpoint
CREATE INDEX "group_placement_events_profile_idx" ON "group_placement_events" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "who_else_first_shown_profile_idx" ON "who_else_first_shown" USING btree ("profile_id");--> statement-breakpoint
-- APPEND-ONLY. A row of the record is never rewritten: what a student did
-- with their own sharing stays as it happened. Rows still go when the
-- person is erased or the group is removed (the cascades above).
CREATE OR REPLACE FUNCTION "group_placement_events_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'group_placement_events is append-only' USING ERRCODE = 'check_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "group_placement_events_append_only" BEFORE UPDATE ON "group_placement_events"
  FOR EACH ROW EXECUTE FUNCTION "group_placement_events_append_only"();--> statement-breakpoint
-- THE SAVES ALREADY IN A GROUP when this record begins: each gets its put-in
-- row, at the time it was placed, with the notice its owner had then.
INSERT INTO "group_placement_events" ("group_id", "profile_id", "acted_by_profile_id", "inspiration_id", "act", "cause", "notice_version", "at")
SELECT gi."group_id", gi."profile_id", gi."profile_id", gi."inspiration_id", 'put_in', 'chosen',
  (SELECT gc."notice_version" FROM "group_consents" gc
    WHERE gc."group_id" = gi."group_id" AND gc."profile_id" = gi."profile_id" AND gc."accepted_at" <= gi."created_at"
    ORDER BY gc."accepted_at" DESC LIMIT 1),
  gi."created_at"
FROM "group_inspirations" gi;
