CREATE TABLE "talk_transcript_lines" (
	"group_moment_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"from_second" integer NOT NULL,
	"to_second" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "talk_transcript_lines_pk" PRIMARY KEY("group_moment_id","position")
);
--> statement-breakpoint
ALTER TABLE "talk_recordings" ADD COLUMN "source" text DEFAULT 'sound' NOT NULL;--> statement-breakpoint
ALTER TABLE "talk_transcript_lines" ADD CONSTRAINT "talk_transcript_lines_group_moment_id_talk_recordings_group_moment_id_fk" FOREIGN KEY ("group_moment_id") REFERENCES "public"."talk_recordings"("group_moment_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talk_recordings" ADD CONSTRAINT "talk_recordings_source" CHECK ("talk_recordings"."source" IN ('sound', 'transcript'));