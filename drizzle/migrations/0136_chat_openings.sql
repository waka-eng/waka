CREATE TABLE "chat_openings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"subject_hash" text NOT NULL,
	"line" text NOT NULL,
	"asks" jsonb NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"other_inspiration_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_openings_subject_unique" UNIQUE("profile_id","subject_hash"),
	CONSTRAINT "chat_openings_shape" CHECK (length(trim("chat_openings"."line")) > 0 AND length("chat_openings"."line") <= 4000 AND jsonb_typeof("chat_openings"."asks") = 'array')
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "subject_hash" text;--> statement-breakpoint
ALTER TABLE "chat_openings" ADD CONSTRAINT "chat_openings_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_openings" ADD CONSTRAINT "chat_openings_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_openings" ADD CONSTRAINT "chat_openings_other_fk" FOREIGN KEY ("profile_id","other_inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversations_owner_subject_idx" ON "conversations" USING btree ("profile_id","subject_hash");