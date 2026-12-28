-- The two identities below come first by hand: the new table is held to them.
ALTER TABLE "top_of_minds" ADD CONSTRAINT "top_of_minds_owner_identity" UNIQUE("profile_id","id");--> statement-breakpoint
ALTER TABLE "top_of_mind_entries" ADD CONSTRAINT "top_of_mind_entries_reading_identity" UNIQUE("top_of_mind_id","id");--> statement-breakpoint
CREATE TABLE "home_line_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"top_of_mind_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"candidates" jsonb NOT NULL,
	"shadow_pick" integer NOT NULL,
	"rule" text NOT NULL,
	"reactions_read" integer NOT NULL,
	"seen_at" timestamp with time zone,
	"opened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_line_choices_entry_unique" UNIQUE("entry_id"),
	CONSTRAINT "home_line_choices_shape" CHECK (CASE WHEN jsonb_typeof("home_line_choices"."candidates") = 'array'
    THEN "home_line_choices"."shadow_pick" >= 0 AND "home_line_choices"."shadow_pick" < jsonb_array_length("home_line_choices"."candidates") ELSE false END AND "home_line_choices"."reactions_read" >= 0)
);
--> statement-breakpoint
ALTER TABLE "home_line_choices" ADD CONSTRAINT "home_line_choices_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_line_choices" ADD CONSTRAINT "home_line_choices_reading_fk" FOREIGN KEY ("profile_id","top_of_mind_id") REFERENCES "public"."top_of_minds"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_line_choices" ADD CONSTRAINT "home_line_choices_entry_fk" FOREIGN KEY ("top_of_mind_id","entry_id") REFERENCES "public"."top_of_mind_entries"("top_of_mind_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_line_choices_person_idx" ON "home_line_choices" USING btree ("profile_id","created_at" DESC NULLS LAST);