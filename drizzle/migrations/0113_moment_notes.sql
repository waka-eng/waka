CREATE TABLE "inspiration_note_origins" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"line_start" integer NOT NULL,
	"line_end" integer NOT NULL,
	"quote" text,
	"quote_ko" text,
	CONSTRAINT "inspiration_note_origins_pk" PRIMARY KEY("inspiration_id")
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"group_moment_id" uuid,
	"text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notes_profile_id_unique" UNIQUE("profile_id","id"),
	CONSTRAINT "notes_profile_moment_unique" UNIQUE("profile_id","group_moment_id")
);
--> statement-breakpoint
ALTER TABLE "inspiration_note_origins" ADD CONSTRAINT "inspiration_note_origins_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspiration_note_origins" ADD CONSTRAINT "inspiration_note_origins_note_fk" FOREIGN KEY ("profile_id","note_id") REFERENCES "public"."notes"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_group_moment_id_group_moments_id_fk" FOREIGN KEY ("group_moment_id") REFERENCES "public"."group_moments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inspiration_note_origins_note_idx" ON "inspiration_note_origins" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "notes_profile_idx" ON "notes" USING btree ("profile_id","updated_at");