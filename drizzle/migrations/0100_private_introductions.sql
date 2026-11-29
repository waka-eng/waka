-- INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29). The rows written
-- under 0097 carried each side's raw principle words; the feature was never
-- on, and those words are exactly what the new rule forbids keeping, so every
-- old row is deleted before the table changes shape. Principles no longer
-- take part at all: their triggers, and the profile trigger that kept a
-- row alive after erasure, go (deletion now cascades).
DROP TRIGGER IF EXISTS "principles_introductions_on_delete" ON "principles";--> statement-breakpoint
DROP TRIGGER IF EXISTS "principles_introductions_on_change" ON "principles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "principle_introductions_follow"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "profiles_withdraw_from_introductions" ON "profiles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "withdraw_profile_from_introductions"();--> statement-breakpoint
DELETE FROM "introductions";--> statement-breakpoint
CREATE TABLE "introduction_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"introduction_id" uuid NOT NULL,
	"side" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "introduction_messages_side_check" CHECK ("introduction_messages"."side" IN ('a', 'b')),
	CONSTRAINT "introduction_messages_body_check" CHECK (char_length("introduction_messages"."body") BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "introduction_theme_vectors" (
	"theme_key" text NOT NULL,
	"space" text NOT NULL,
	"input_hash" text NOT NULL,
	"embedding" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "introduction_theme_vectors_pkey" PRIMARY KEY("theme_key","space")
);
--> statement-breakpoint
ALTER TABLE "introduction_followups" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "introduction_followups" CASCADE;--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_status_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_a_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_b_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_profile_a_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_profile_b_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "introductions" ALTER COLUMN "profile_a_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "introductions" ALTER COLUMN "profile_b_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "line" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "line_locale" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "ended_by" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "ended_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "dismissed_a_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "dismissed_b_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introduction_messages" ADD CONSTRAINT "introduction_messages_introduction_id_introductions_id_fk" FOREIGN KEY ("introduction_id") REFERENCES "public"."introductions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "introduction_messages_introduction_created_idx" ON "introduction_messages" USING btree ("introduction_id","created_at");--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_profile_a_id_profiles_id_fk" FOREIGN KEY ("profile_a_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_profile_b_id_profiles_id_fk" FOREIGN KEY ("profile_b_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "principle_a_id";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "principle_b_id";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "principle_a_text";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "principle_b_text";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "seen_a_at";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "seen_b_at";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "withdrawn_a_at";--> statement-breakpoint
ALTER TABLE "introductions" DROP COLUMN "withdrawn_b_at";--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_ended_check" CHECK (("introductions"."ended_at" IS NULL) = ("introductions"."ended_by" IS NULL) AND ("introductions"."ended_by" IS NULL OR "introductions"."ended_by" IN ('a', 'b')));--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_line_check" CHECK (("introductions"."line" IS NULL OR char_length("introductions"."line") BETWEEN 1 AND 200) AND ("introductions"."line_locale" IS NULL OR "introductions"."line_locale" IN ('en', 'ko')) AND ("introductions"."line" IS NULL OR "introductions"."line_locale" IS NOT NULL));
--> statement-breakpoint
-- THE LINE IS WRITTEN ONCE. Both sides approve the exact text in the preview,
-- so it may never change under them: it is set at the match and only ever
-- erased (to NULL) when the introduction ends.
CREATE OR REPLACE FUNCTION "introductions_line_is_fixed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."line" IS NOT NULL AND NEW."line" IS DISTINCT FROM OLD."line" THEN
    RAISE EXCEPTION 'an introduction line is never rewritten' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."line" IS NOT NULL AND NEW."line_locale" IS DISTINCT FROM OLD."line_locale" THEN
    RAISE EXCEPTION 'an introduction line is never rewritten' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introductions_line_is_fixed" BEFORE UPDATE OF "line", "line_locale" ON "introductions"
  FOR EACH ROW EXECUTE FUNCTION "introductions_line_is_fixed"();--> statement-breakpoint
-- A MESSAGE ONLY BETWEEN TWO PEOPLE WHO BOTH SAID YES, while it is open.
-- Beneath the route's own check, so no path can write a chat line into an
-- introduction one side has not approved or has ended.
CREATE OR REPLACE FUNCTION "introduction_messages_only_when_open"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "introductions" i WHERE i."id" = NEW."introduction_id"
      AND i."answer_a" = 'yes' AND i."answer_b" = 'yes' AND i."ended_at" IS NULL) THEN
    RAISE EXCEPTION 'a message needs an open introduction both people said yes to' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introduction_messages_only_when_open" BEFORE INSERT ON "introduction_messages"
  FOR EACH ROW EXECUTE FUNCTION "introduction_messages_only_when_open"();
