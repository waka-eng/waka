CREATE TABLE "cohort_grouping_members" (
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"grouping_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_grouping_members_pk" PRIMARY KEY("grouping_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "cohort_groupings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cohort_groupings_group_id_id_unique" UNIQUE("group_id","id"),
	CONSTRAINT "cohort_groupings_group_id_id_kind_unique" UNIQUE("group_id","id","kind"),
	CONSTRAINT "cohort_groupings_kind_check" CHECK ("cohort_groupings"."kind" IN ('team', 'bus', 'tour')),
	CONSTRAINT "cohort_groupings_label_check" CHECK (length(btrim("cohort_groupings"."label")) BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "group_moments" ADD COLUMN "grouping_id" uuid;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD COLUMN "chance_moment_id" uuid;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD COLUMN "chance_evening_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cohort_grouping_members" ADD CONSTRAINT "cohort_grouping_members_grouping_fk" FOREIGN KEY ("group_id","grouping_id","kind") REFERENCES "public"."cohort_groupings"("group_id","id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_grouping_members" ADD CONSTRAINT "cohort_grouping_members_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_groupings" ADD CONSTRAINT "cohort_groupings_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cohort_grouping_members_one_team_one_bus" ON "cohort_grouping_members" USING btree ("group_id","profile_id","kind") WHERE "cohort_grouping_members"."kind" <> 'tour';--> statement-breakpoint
CREATE INDEX "cohort_grouping_members_person_idx" ON "cohort_grouping_members" USING btree ("group_id","profile_id");--> statement-breakpoint
ALTER TABLE "group_moments" ADD CONSTRAINT "group_moments_grouping_fk" FOREIGN KEY ("group_id","grouping_id") REFERENCES "public"."cohort_groupings"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD CONSTRAINT "cohort_meetings_chance_moment_fk" FOREIGN KEY ("group_id","chance_moment_id") REFERENCES "public"."group_moments"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cohort_meetings" ADD CONSTRAINT "cohort_meetings_chance_check" CHECK ("cohort_meetings"."chance_moment_id" IS NULL OR "cohort_meetings"."chance_evening_at" IS NULL);