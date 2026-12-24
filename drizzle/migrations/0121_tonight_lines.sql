ALTER TYPE "public"."background_job_type" ADD VALUE 'write_tonight_line';--> statement-breakpoint
CREATE TABLE "tonight_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"evening" date NOT NULL,
	"body" text,
	"inspiration_ids" uuid[] DEFAULT '{}' NOT NULL,
	"trace" jsonb NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verdict" text,
	"novelty" text,
	"answered_at" timestamp with time zone,
	CONSTRAINT "tonight_lines_member_evening" UNIQUE("group_id","profile_id","evening"),
	CONSTRAINT "tonight_lines_verdict_check" CHECK ("tonight_lines"."verdict" IS NULL OR ("tonight_lines"."body" IS NOT NULL AND "tonight_lines"."verdict" IN ('true', 'partly', 'not_true'))),
	CONSTRAINT "tonight_lines_novelty_check" CHECK ("tonight_lines"."novelty" IS NULL OR ("tonight_lines"."novelty" IN ('knew', 'new') AND "tonight_lines"."verdict" IN ('true', 'partly')))
);
--> statement-breakpoint
ALTER TABLE "tonight_lines" ADD CONSTRAINT "tonight_lines_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tonight_lines" ADD CONSTRAINT "tonight_lines_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;