ALTER TABLE "principles" ADD COLUMN "chosen_over" text;--> statement-breakpoint
ALTER TABLE "principles" ADD COLUMN "unless_when" text;--> statement-breakpoint
ALTER TABLE "principles" ADD CONSTRAINT "principles_chosen_over_length" CHECK (char_length("principles"."chosen_over") <= 80);--> statement-breakpoint
ALTER TABLE "principles" ADD CONSTRAINT "principles_unless_when_length" CHECK (char_length("principles"."unless_when") <= 80);--> statement-breakpoint
ALTER TABLE "principles" ADD CONSTRAINT "principles_unless_needs_chosen_over" CHECK ("principles"."unless_when" IS NULL OR "principles"."chosen_over" IS NOT NULL);