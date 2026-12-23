ALTER TYPE "public"."background_job_type" ADD VALUE 'write_week_reading';--> statement-breakpoint
CREATE TABLE "week_readings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"body" text NOT NULL,
	"inspiration_ids" uuid[] NOT NULL,
	"saves_read" integer NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verdict" text,
	"novelty" text,
	"answered_at" timestamp with time zone,
	CONSTRAINT "week_readings_verdict_check" CHECK ("week_readings"."verdict" IS NULL OR "week_readings"."verdict" IN ('true', 'partly', 'not_true')),
	CONSTRAINT "week_readings_novelty_check" CHECK ("week_readings"."novelty" IS NULL OR ("week_readings"."novelty" IN ('knew', 'new') AND "week_readings"."verdict" IN ('true', 'partly')))
);
--> statement-breakpoint
ALTER TABLE "week_readings" ADD CONSTRAINT "week_readings_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "week_readings" ADD CONSTRAINT "week_readings_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "week_readings_member_idx" ON "week_readings" USING btree ("group_id","profile_id","written_at");