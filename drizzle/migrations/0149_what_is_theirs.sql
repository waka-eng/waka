ALTER TABLE "deleted_inspirations" ADD COLUMN "prompt" text;--> statement-breakpoint
ALTER TABLE "deleted_inspirations" ADD COLUMN "memory_excluded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deleted_inspirations" ADD COLUMN "carried" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "pod_steps" ADD COLUMN "from_shown" boolean DEFAULT false NOT NULL;