ALTER TABLE "save_reactions" ADD COLUMN "closer" text;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "closer_to" text;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD COLUMN "closer_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "save_reactions" ADD CONSTRAINT "save_reactions_closer_check" CHECK (num_nulls("save_reactions"."closer", "save_reactions"."closer_to", "save_reactions"."closer_at") IN (0, 3)
    AND ("save_reactions"."closer" IS NULL OR (char_length("save_reactions"."closer") BETWEEN 1 AND 2000 AND char_length("save_reactions"."closer_to") BETWEEN 1 AND 160)));