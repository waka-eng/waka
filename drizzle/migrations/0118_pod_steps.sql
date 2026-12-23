ALTER TYPE "public"."background_job_type" ADD VALUE 'write_pod_steps';--> statement-breakpoint
CREATE TABLE "pod_steps" (
	"pod_group_id" uuid PRIMARY KEY NOT NULL,
	"body" text NOT NULL,
	"inspiration_ids" uuid[] NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text,
	"answered_at" timestamp with time zone,
	CONSTRAINT "pod_steps_answer_check" CHECK ("pod_steps"."answer" IS NULL OR "pod_steps"."answer" IN ('done', 'not_for_me'))
);
--> statement-breakpoint
ALTER TABLE "pod_steps" ADD CONSTRAINT "pod_steps_pod_group_id_groups_id_fk" FOREIGN KEY ("pod_group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;