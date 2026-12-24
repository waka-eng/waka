CREATE TABLE "cohort_meeting_answers" (
	"meeting_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"answer" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_meeting_answers_pk" PRIMARY KEY("meeting_id","profile_id"),
	CONSTRAINT "cohort_meeting_answers_answer_check" CHECK ("cohort_meeting_answers"."answer" IN ('keep_talking', 'not_now'))
);
--> statement-breakpoint
CREATE TABLE "cohort_meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"first_profile_id" uuid NOT NULL,
	"second_profile_id" uuid NOT NULL,
	"suggested_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_meetings_pair_unique" UNIQUE("group_id","first_profile_id","second_profile_id"),
	CONSTRAINT "cohort_meetings_ordered_check" CHECK ("cohort_meetings"."first_profile_id" < "cohort_meetings"."second_profile_id")
);
--> statement-breakpoint
ALTER TABLE "cohort_meeting_answers" ADD CONSTRAINT "cohort_meeting_answers_meeting_id_cohort_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."cohort_meetings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meeting_answers" ADD CONSTRAINT "cohort_meeting_answers_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD CONSTRAINT "cohort_meetings_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD CONSTRAINT "cohort_meetings_first_member_fk" FOREIGN KEY ("group_id","first_profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD CONSTRAINT "cohort_meetings_second_member_fk" FOREIGN KEY ("group_id","second_profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cohort_meetings_first_idx" ON "cohort_meetings" USING btree ("group_id","first_profile_id");--> statement-breakpoint
CREATE INDEX "cohort_meetings_second_idx" ON "cohort_meetings" USING btree ("group_id","second_profile_id");