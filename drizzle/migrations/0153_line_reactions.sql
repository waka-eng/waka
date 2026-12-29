CREATE TABLE "account_reaction_limits" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"minute_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"minute_count" integer DEFAULT 0 NOT NULL,
	"hour_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hour_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "line_reactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"top_of_mind_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"body_revision" bigint NOT NULL,
	"kind" text NOT NULL,
	"feedback_id" uuid,
	"days" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "line_reactions_entry_unique" UNIQUE("entry_id"),
	CONSTRAINT "line_reactions_kind_check" CHECK ("line_reactions"."kind" IN ('moved', 'me', 'try', 'think', 'no')),
	CONSTRAINT "line_reactions_days_check" CHECK (cardinality("line_reactions"."days") <= 12)
);
--> statement-breakpoint
ALTER TABLE "account_reaction_limits" ADD CONSTRAINT "account_reaction_limits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_feedback_id_feedback_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."feedback"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_reading_fk" FOREIGN KEY ("profile_id","top_of_mind_id") REFERENCES "public"."top_of_minds"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_entry_fk" FOREIGN KEY ("top_of_mind_id","entry_id") REFERENCES "public"."top_of_mind_entries"("top_of_mind_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "line_reactions_person_idx" ON "line_reactions" USING btree ("profile_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "line_reactions_feedback_idx" ON "line_reactions" USING btree ("feedback_id");