ALTER TYPE "public"."background_job_type" ADD VALUE 'quote_marks';--> statement-breakpoint
CREATE TABLE "talk_passages" (
	"group_moment_id" uuid NOT NULL,
	"from_second" integer NOT NULL,
	"spoken" text NOT NULL,
	"korean" text,
	CONSTRAINT "talk_passages_pk" PRIMARY KEY("group_moment_id","from_second")
);
--> statement-breakpoint
CREATE TABLE "talk_recordings" (
	"group_moment_id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"key" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"seconds" integer NOT NULL,
	"speaker_said_yes_at" timestamp with time zone NOT NULL,
	"arrived_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "talk_passages" ADD CONSTRAINT "talk_passages_group_moment_id_talk_recordings_group_moment_id_fk" FOREIGN KEY ("group_moment_id") REFERENCES "public"."talk_recordings"("group_moment_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talk_recordings" ADD CONSTRAINT "talk_recordings_group_moment_id_group_moments_id_fk" FOREIGN KEY ("group_moment_id") REFERENCES "public"."group_moments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talk_recordings" ADD CONSTRAINT "talk_recordings_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;