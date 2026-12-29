CREATE TABLE "people_report_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"reader_id" uuid,
	"day" date DEFAULT CURRENT_DATE NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "people_report_reads" ADD CONSTRAINT "people_report_reads_report_id_people_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."people_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_report_reads" ADD CONSTRAINT "people_report_reads_reader_id_profiles_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "people_report_reads_once_idx" ON "people_report_reads" USING btree ("report_id","reader_id","day");--> statement-breakpoint
-- APART, WHEREVER TWO PEOPLE ARE PROPOSED TO EACH OTHER: one blocked the other, or
-- either was stopped. Finding people, introductions, the meeting round, pods and who
-- else saved this all ask this one function (`lib/people-apart.ts`).
CREATE OR REPLACE FUNCTION "people_apart"(one uuid, other uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "people_blocks" b WHERE (b."blocker_id" = one AND b."blocked_id" = other) OR (b."blocker_id" = other AND b."blocked_id" = one))
    OR EXISTS (SELECT 1 FROM "people_stopped" s WHERE s."profile_id" IN (one, other))
$$;
