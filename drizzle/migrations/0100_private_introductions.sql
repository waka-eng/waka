-- INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29). The rows written
-- under 0097 carried each side's raw principle words; the feature was never
-- on, and those words are exactly what the new rule forbids keeping, so every
-- old row and mark is deleted before the table changes shape. Principles no
-- longer take part at all: their triggers go, and so does the old erasure
-- trigger (replaced below).
--
-- CONSENT IS ASKED AGAIN. What an introduction is, and the words that ask
-- for it, changed; nobody stays opted in under copy they never read.
DROP TRIGGER IF EXISTS "principles_introductions_on_delete" ON "principles";--> statement-breakpoint
DROP TRIGGER IF EXISTS "principles_introductions_on_change" ON "principles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "principle_introductions_follow"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "profiles_withdraw_from_introductions" ON "profiles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "withdraw_profile_from_introductions"();--> statement-breakpoint
DELETE FROM "introductions";--> statement-breakpoint
DELETE FROM "introduction_followups";--> statement-breakpoint
UPDATE "introduction_consents" SET "enabled" = false, "updated_at" = now();--> statement-breakpoint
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
	"model" text NOT NULL,
	"input_hash" text NOT NULL,
	"embedding" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "introduction_theme_vectors_pkey" PRIMARY KEY("theme_key","space")
);
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_status_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_answer_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_a_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_b_fk";
--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "line" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "line_locale" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "hello_a_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "hello_b_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "both_hello_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "declined_a_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "declined_b_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "ended_by" text;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "lapsed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "dismissed_a_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "dismissed_b_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introduction_messages" ADD CONSTRAINT "introduction_messages_introduction_id_introductions_id_fk" FOREIGN KEY ("introduction_id") REFERENCES "public"."introductions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "introduction_messages_introduction_created_idx" ON "introduction_messages" USING btree ("introduction_id","created_at");--> statement-breakpoint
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
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_line_check" CHECK (("introductions"."line" IS NULL OR char_length("introductions"."line") BETWEEN 1 AND 200) AND ("introductions"."line_locale" IS NULL OR "introductions"."line_locale" IN ('en', 'ko')) AND ("introductions"."line" IS NULL OR "introductions"."line_locale" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_answer_check" CHECK (("introductions"."answer_a" IS NULL OR "introductions"."answer_a" = 'yes') AND ("introductions"."answer_b" IS NULL OR "introductions"."answer_b" = 'yes'));
--> statement-breakpoint
-- THE LINE IS WRITTEN ONCE. Both sides approve the exact text in the preview,
-- so it may never change under them: it is set at the match and only ever
-- erased (to NULL) when the introduction ends or lapses.
CREATE OR REPLACE FUNCTION "introductions_line_is_fixed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."line" IS NOT NULL AND (NEW."line" IS DISTINCT FROM OLD."line" OR NEW."line_locale" IS DISTINCT FROM OLD."line_locale") THEN
    RAISE EXCEPTION 'an introduction line is never rewritten' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introductions_line_is_fixed" BEFORE UPDATE OF "line", "line_locale" ON "introductions"
  FOR EACH ROW EXECUTE FUNCTION "introductions_line_is_fixed"();--> statement-breakpoint
-- A MESSAGE ONLY BETWEEN TWO PEOPLE WHO BOTH APPROVED, while it is open.
-- Beneath the route's own check, so no path can write a chat line into an
-- introduction one side has not approved, declined, or that has ended.
CREATE OR REPLACE FUNCTION "introduction_messages_only_when_open"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "introductions" i WHERE i."id" = NEW."introduction_id"
      AND i."answer_a" = 'yes' AND i."answer_b" = 'yes' AND i."ended_at" IS NULL AND i."lapsed_at" IS NULL
      AND i."declined_a_at" IS NULL AND i."declined_b_at" IS NULL) THEN
    RAISE EXCEPTION 'a message needs an open introduction both people approved' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introduction_messages_only_when_open" BEFORE INSERT ON "introduction_messages"
  FOR EACH ROW EXECUTE FUNCTION "introduction_messages_only_when_open"();--> statement-breakpoint
-- ERASING AN ACCOUNT LEAVES NO TELL. Before both approved it is a silent
-- decline of that side: the other side's view lapses exactly as silence
-- does. After both approved it is the ordinary end, the same "ended" any
-- End shows, with the line and every message erased. Then the foreign key
-- sets the erased side's profile id to NULL, so nothing of them is kept.
CREATE OR REPLACE FUNCTION "introductions_on_profile_erased"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "introduction_messages" m USING "introductions" i
   WHERE m."introduction_id" = i."id" AND (i."profile_a_id" = OLD."id" OR i."profile_b_id" = OLD."id");
  UPDATE "introductions" SET
    "ended_by" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL AND "ended_at" IS NULL
      THEN CASE WHEN "profile_a_id" = OLD."id" THEN 'a' ELSE 'b' END ELSE "ended_by" END,
    "ended_at" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL AND "ended_at" IS NULL
      THEN now() ELSE "ended_at" END,
    "line" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL THEN NULL ELSE "line" END,
    "line_locale" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL THEN NULL ELSE "line_locale" END,
    "declined_a_at" = CASE WHEN "profile_a_id" = OLD."id" AND NOT ("answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL)
      THEN coalesce("declined_a_at", now()) ELSE "declined_a_at" END,
    "declined_b_at" = CASE WHEN "profile_b_id" = OLD."id" AND NOT ("answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL)
      THEN coalesce("declined_b_at", now()) ELSE "declined_b_at" END,
    "updated_at" = now()
   WHERE "profile_a_id" = OLD."id" OR "profile_b_id" = OLD."id";
  RETURN OLD;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "profiles_erase_from_introductions" BEFORE DELETE ON "profiles"
  FOR EACH ROW EXECUTE FUNCTION "introductions_on_profile_erased"();--> statement-breakpoint
-- A CONSENTING PERSON WHOSE MEANING JUST BECAME MATCHABLE is marked for a
-- match pass: a signal turning active, or an Embedding2 vector written, for
-- someone enrolled with at least 3 active vectors (MIN_SIGNALS in
-- lib/introduction-meaning.ts; introductions.db.test.ts holds the two equal).
-- The application drains marks into ordinary queue jobs.
CREATE OR REPLACE FUNCTION "introductions_mark_ready"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  owner uuid := NEW."profile_id";
BEGIN
  -- One branch per table: a record's fields are resolved only where read.
  IF TG_TABLE_NAME = 'signals' THEN
    IF NOT (NEW."status" = 'active' AND OLD."status" IS DISTINCT FROM 'active') THEN RETURN NULL; END IF;
  ELSE
    IF NEW."model" <> 'waka.embedding.gemini-2.text-retrieval.v1.768.raw' THEN RETURN NULL; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM "introduction_consents" c WHERE c."profile_id" = owner AND c."enabled")
     AND EXISTS (SELECT 1 FROM "profile_embedding_indexes" e WHERE e."profile_id" = owner
       AND e."active_space" = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw' AND e."active_threshold_policy" = 'embedding2.dev-candidates.v1')
     AND (SELECT count(*) FROM "signal_embeddings" se JOIN "signals" s ON s."id" = se."signal_id" AND s."profile_id" = se."profile_id"
       WHERE se."profile_id" = owner AND se."model" = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw' AND s."status" = 'active') >= 3 THEN
    INSERT INTO "introduction_followups" ("profile_id") VALUES (owner) ON CONFLICT ("profile_id") DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "signals_introductions_ready" AFTER UPDATE OF "status" ON "signals"
  FOR EACH ROW EXECUTE FUNCTION "introductions_mark_ready"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready" AFTER INSERT OR UPDATE OF "embedding", "input_hash" ON "signal_embeddings"
  FOR EACH ROW EXECUTE FUNCTION "introductions_mark_ready"();
