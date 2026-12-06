ALTER TABLE "save_reactions" ADD COLUMN "readings" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "ask_withheld" text;--> statement-breakpoint
-- Readings are short guesses, at most four; a withheld question names why, and a withheld one was not asked.
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_readings_check" CHECK (
  cardinality("readings") <= 4
  AND ("ask_withheld" IS NULL OR ("ask_withheld" IN ('holdout', 'budget', 'spacing', 'burst') AND "question" IS NULL)));
