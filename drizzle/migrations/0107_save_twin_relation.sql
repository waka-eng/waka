ALTER TABLE "save_twins" ADD COLUMN "relation" text;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "detail_save" text;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "detail_twin" text;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "relation_fit" real;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "random_beaten" integer;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "random_pairs" integer;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "relation_outcome" text;--> statement-breakpoint
ALTER TABLE "save_twins" ADD COLUMN "relation_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "save_twins" ADD CONSTRAINT "save_twins_relation_outcome_check" CHECK ("save_twins"."relation_outcome" IS NULL OR "save_twins"."relation_outcome" IN ('specific', 'fits_anything', 'not_held', 'no_reason'));