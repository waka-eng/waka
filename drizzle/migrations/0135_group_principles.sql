CREATE TABLE "group_principles" (
	"group_id" uuid NOT NULL,
	"principle_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"statement_revision" bigint NOT NULL,
	"consent_version" text NOT NULL,
	"consent_locale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_principles_pk" PRIMARY KEY("group_id","principle_id"),
	CONSTRAINT "group_principles_revision" CHECK ("group_principles"."statement_revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "group_principles" ADD CONSTRAINT "group_principles_principle_fk" FOREIGN KEY ("profile_id","principle_id") REFERENCES "public"."principles"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_principles" ADD CONSTRAINT "group_principles_member_fk" FOREIGN KEY ("group_id","profile_id") REFERENCES "public"."group_members"("group_id","profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_principles_profile_idx" ON "group_principles" USING btree ("profile_id");