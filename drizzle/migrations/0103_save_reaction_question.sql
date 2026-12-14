ALTER TABLE "save_reactions" ADD COLUMN "question" text;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "options" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
-- One question, or none: options only with a question, two or three of them.
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_question_check" CHECK (
  ("question" IS NULL AND cardinality("options") = 0 AND "answered_at" IS NULL)
  OR ("question" IS NOT NULL AND char_length("question") BETWEEN 1 AND 160 AND cardinality("options") BETWEEN 2 AND 3));
