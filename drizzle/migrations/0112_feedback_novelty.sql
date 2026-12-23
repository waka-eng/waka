CREATE TYPE "public"."feedback_novelty" AS ENUM('knew', 'new');--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "novelty" "feedback_novelty";--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_novelty_after_agreement" CHECK ("feedback"."novelty" IS NULL OR "feedback"."value" IN ('true', 'partly'));