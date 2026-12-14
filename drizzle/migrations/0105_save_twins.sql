CREATE TABLE "save_twins" (
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"twin_id" uuid NOT NULL,
	"why_similarity" real NOT NULL,
	"topic_similarity" real NOT NULL,
	"why_rank" real NOT NULL,
	"topic_rank" real NOT NULL,
	"candidates" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "save_twins_pkey" PRIMARY KEY("profile_id","inspiration_id"),
	CONSTRAINT "save_twins_not_self" CHECK ("save_twins"."inspiration_id" <> "save_twins"."twin_id")
);
--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "why" text;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "why_embedding" jsonb;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "why_embedding_model" text;--> statement-breakpoint
ALTER TABLE "save_twins" ADD CONSTRAINT "save_twins_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "save_twins" ADD CONSTRAINT "save_twins_twin_fk" FOREIGN KEY ("profile_id","twin_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "save_twins_created_idx" ON "save_twins" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_why_check" CHECK (("save_reactions"."why" IS NULL OR char_length("save_reactions"."why") BETWEEN 8 AND 200)
    AND ("save_reactions"."why_embedding" IS NULL OR ("save_reactions"."why" IS NOT NULL AND "save_reactions"."why_embedding_model" IS NOT NULL)));