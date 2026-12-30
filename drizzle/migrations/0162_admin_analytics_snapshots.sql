CREATE TABLE "admin_analytics_snapshots" (
	"day" date NOT NULL,
	"cohorts_on" boolean NOT NULL,
	"payload" jsonb NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_analytics_snapshots_pk" PRIMARY KEY("day","cohorts_on")
);
--> statement-breakpoint
CREATE TABLE "admin_directory_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_profile_id" uuid,
	"filter" text NOT NULL,
	"cohort_id" uuid,
	"had_query" boolean DEFAULT false NOT NULL,
	"result_count" integer NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_directory_reads" ADD CONSTRAINT "admin_directory_reads_actor_profile_id_profiles_id_fk" FOREIGN KEY ("actor_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_directory_reads_read_at_idx" ON "admin_directory_reads" USING btree ("read_at");--> statement-breakpoint
CREATE INDEX "admin_directory_reads_actor_idx" ON "admin_directory_reads" USING btree ("actor_profile_id","read_at");