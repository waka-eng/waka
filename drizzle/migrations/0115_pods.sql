CREATE TABLE "pod_opt_ins" (
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"city" text,
	"opted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pod_opt_ins_pk" PRIMARY KEY("group_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "pod_proposal_members" (
	"proposal_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	CONSTRAINT "pod_proposal_members_pk" PRIMARY KEY("proposal_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "pod_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"line" text,
	"trace" jsonb NOT NULL,
	"pod_group_id" uuid,
	"proposed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_profile_id" uuid,
	CONSTRAINT "pod_proposals_status_check" CHECK ("pod_proposals"."status" IN ('proposed', 'approved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "pod_opt_ins" ADD CONSTRAINT "pod_opt_ins_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pod_proposal_members" ADD CONSTRAINT "pod_proposal_members_proposal_id_pod_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."pod_proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pod_proposal_members" ADD CONSTRAINT "pod_proposal_members_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pod_proposals" ADD CONSTRAINT "pod_proposals_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pod_proposals" ADD CONSTRAINT "pod_proposals_pod_group_id_groups_id_fk" FOREIGN KEY ("pod_group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pod_proposals" ADD CONSTRAINT "pod_proposals_decided_by_profile_id_profiles_id_fk" FOREIGN KEY ("decided_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pod_proposal_members_profile_idx" ON "pod_proposal_members" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "pod_proposals_group_idx" ON "pod_proposals" USING btree ("group_id","proposed_at");