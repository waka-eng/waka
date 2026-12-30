-- Every lock together, or none (0164 says why); held already where 0164 runs in the same transaction.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE inspirations, profiles, group_members, groups IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;--> statement-breakpoint
CREATE TABLE "brought_back" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"group_id" uuid,
	"inspiration_id" uuid,
	"kind" text NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text,
	"answered_at" timestamp with time zone,
	CONSTRAINT "brought_back_once" UNIQUE("profile_id","kind","inspiration_id"),
	CONSTRAINT "brought_back_kind_check" CHECK ("brought_back"."kind" IN ('evening', 'week', 'quiet', 'stayed', 'alone', 'here')),
	CONSTRAINT "brought_back_answer_check" CHECK ("brought_back"."answer" IS NULL OR ("brought_back"."kind" = 'evening' AND "brought_back"."answer" IN ('picked', 'passed'))
    OR ("brought_back"."kind" = 'quiet' AND "brought_back"."answer" IN ('sent', 'passed')) OR ("brought_back"."kind" IN ('stayed', 'alone') AND "brought_back"."answer" IN ('did', 'still', 'gone_quiet'))),
	CONSTRAINT "brought_back_answered_check" CHECK (("brought_back"."answer" IS NULL) = ("brought_back"."answered_at" IS NULL)),
	CONSTRAINT "brought_back_about_check" CHECK (("brought_back"."inspiration_id" IS NULL) = ("brought_back"."kind" IN ('week', 'here')) AND ("brought_back"."group_id" IS NULL) = ("brought_back"."kind" = 'alone'))
);
--> statement-breakpoint
CREATE TABLE "program_month_on" (
	"group_id" uuid PRIMARY KEY NOT NULL,
	"counts" jsonb NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "brought_back" ADD CONSTRAINT "brought_back_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brought_back" ADD CONSTRAINT "brought_back_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brought_back" ADD CONSTRAINT "brought_back_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_month_on" ADD CONSTRAINT "program_month_on_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "brought_back_program_once_idx" ON "brought_back" USING btree ("group_id","profile_id","kind") WHERE "brought_back"."inspiration_id" IS NULL;--> statement-breakpoint
CREATE INDEX "brought_back_group_idx" ON "brought_back" USING btree ("group_id","kind");