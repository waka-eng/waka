CREATE TYPE "public"."group_kind" AS ENUM('room', 'cohort', 'pod');--> statement-breakpoint
CREATE TABLE "group_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"notice_version" text NOT NULL,
	"locale" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "group_inspirations" (
	"group_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"group_moment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_inspirations_pk" PRIMARY KEY("group_id","inspiration_id")
);
--> statement-breakpoint
CREATE TABLE "group_moments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"speaker" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"recording_attachment_id" uuid,
	"transcript_status" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_moments_group_id_id_unique" UNIQUE("group_id","id"),
	CONSTRAINT "group_moments_window" CHECK ("group_moments"."ends_at" > "group_moments"."starts_at"),
	CONSTRAINT "group_moments_title" CHECK (length(btrim("group_moments"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "group_moments_transcript_status" CHECK ("group_moments"."transcript_status" IN ('none', 'pending', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "kind" "group_kind" DEFAULT 'room' NOT NULL;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "parent_group_id" uuid;--> statement-breakpoint
ALTER TABLE "groups" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "group_consents" ADD CONSTRAINT "group_consents_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_consents" ADD CONSTRAINT "group_consents_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_inspirations" ADD CONSTRAINT "group_inspirations_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_inspirations" ADD CONSTRAINT "group_inspirations_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_inspirations" ADD CONSTRAINT "group_inspirations_moment_fk" FOREIGN KEY ("group_id","group_moment_id") REFERENCES "public"."group_moments"("group_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_moments" ADD CONSTRAINT "group_moments_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_consents_group_profile_idx" ON "group_consents" USING btree ("group_id","profile_id");--> statement-breakpoint
CREATE INDEX "group_consents_profile_idx" ON "group_consents" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "group_inspirations_group_moment_idx" ON "group_inspirations" USING btree ("group_id","group_moment_id");--> statement-breakpoint
CREATE INDEX "group_inspirations_profile_idx" ON "group_inspirations" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "group_moments_group_starts_idx" ON "group_moments" USING btree ("group_id","starts_at");--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_parent_group_fk" FOREIGN KEY ("parent_group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "groups_kind_idx" ON "groups" USING btree ("kind");