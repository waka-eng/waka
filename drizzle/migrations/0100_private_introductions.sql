-- INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29). The rows written
-- under 0097 carried each side's raw principle words; the feature was never
-- on, and those words are exactly what the new rule forbids keeping, so every
-- old row is deleted before the table changes shape. Principles no
-- longer take part at all: their triggers go, the old erasure trigger is
-- replaced below, and the mark table they fed (introduction_followups) is
-- dropped: a scheduled sweep finds people ready to match instead, and no
-- trigger on anyone's saves, signals or vectors takes part.
--
-- CONSENT IS ASKED AGAIN. What an introduction is, and the words that ask
-- for it, changed: every old answer is deleted, so everyone is asked anew
-- under the new copy and nobody stays opted in under words they never read.
DROP TRIGGER IF EXISTS "principles_introductions_on_delete" ON "principles";--> statement-breakpoint
DROP TRIGGER IF EXISTS "principles_introductions_on_change" ON "principles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "principle_introductions_follow"();--> statement-breakpoint
DROP TRIGGER IF EXISTS "profiles_withdraw_from_introductions" ON "profiles";--> statement-breakpoint
DROP FUNCTION IF EXISTS "withdraw_profile_from_introductions"();--> statement-breakpoint
DELETE FROM "introductions";--> statement-breakpoint
DELETE FROM "introduction_consents";--> statement-breakpoint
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
ALTER TABLE "introduction_followups" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "introduction_followups" CASCADE;--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_status_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_answer_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_a_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_b_fk";
--> statement-breakpoint
ALTER TABLE "introduction_consents" ADD COLUMN "last_pass_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "introductions" ADD COLUMN "theme_key" text;--> statement-breakpoint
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
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_theme_check" CHECK ("introductions"."theme_key" IS NULL OR char_length("introductions"."theme_key") BETWEEN 1 AND 64);--> statement-breakpoint
ALTER TABLE "introductions" ADD CONSTRAINT "introductions_answer_check" CHECK (("introductions"."answer_a" IS NULL OR "introductions"."answer_a" = 'yes') AND ("introductions"."answer_b" IS NULL OR "introductions"."answer_b" = 'yes'));
--> statement-breakpoint
-- THE MATCHING SPACE, IN ONE PLACE. The matcher and the readiness sweep
-- (lib/introductions.ts) read the space, its policy, the minimum number of
-- signals, the document prefix and the vector size from these functions; introductions.db.test.ts holds
-- them equal to EMBEDDING_2_SPACE, EMBEDDING_2_CANDIDATE_POLICY and
-- MIN_SIGNALS.
CREATE OR REPLACE FUNCTION "introduction_space"() RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'waka.embedding.gemini-2.text-retrieval.v1.768.raw'::text $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_policy"() RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'embedding2.dev-candidates.v1'::text $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_min_signals"() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 3 $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_document_prefix"() RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'title: none | text: '::text $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_dimensions"() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 768 $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_enrolled"(who uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "profile_embedding_indexes" e WHERE e."profile_id" = who
    AND e."active_space" = "introduction_space"() AND e."active_threshold_policy" = "introduction_policy"())
$$;--> statement-breakpoint
-- A vector counts when it is in the space, of the space's size, on an active
-- signal, and is the vector of the statement as it now stands (its hash,
-- computed here, so the statement itself is never returned to anyone).
CREATE OR REPLACE FUNCTION "introduction_vector_counts"(model text, dims integer, input_hash text, statement text, status text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT model = "introduction_space"() AND dims = "introduction_dimensions"() AND status = 'active'
    AND input_hash = encode(sha256(convert_to("introduction_document_prefix"() || statement, 'UTF8')), 'hex')
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introduction_meaning_count"(who uuid) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT count(*)::integer FROM "signal_embeddings" se JOIN "signals" s ON s."id" = se."signal_id" AND s."profile_id" = se."profile_id"
   WHERE se."profile_id" = who AND se."model" = "introduction_space"()
     AND "introduction_vector_counts"(se."model", se."dimensions", se."input_hash", s."statement", s."status"::text)
$$;--> statement-breakpoint
-- THE THEME IS WRITTEN ONCE. Both sides approve the exact line it renders,
-- so it may never change under them: it is set at the match and only ever
-- erased (to NULL).
CREATE OR REPLACE FUNCTION "introductions_theme_is_fixed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."theme_key" IS NOT NULL AND NEW."theme_key" IS DISTINCT FROM OLD."theme_key" THEN
    RAISE EXCEPTION 'an introduction line is never rewritten' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introductions_theme_is_fixed" BEFORE UPDATE OF "theme_key" ON "introductions"
  FOR EACH ROW EXECUTE FUNCTION "introductions_theme_is_fixed"();--> statement-breakpoint
-- ERASED THE MOMENT NOTHING CAN BE SHOWN: once both sides are closed
-- (declined or erased), or it ended or lapsed, the theme goes.
CREATE OR REPLACE FUNCTION "introductions_erase_when_closed"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."declined_a_at" IS NOT NULL AND NEW."declined_b_at" IS NOT NULL) OR NEW."ended_at" IS NOT NULL OR NEW."lapsed_at" IS NOT NULL THEN
    NEW."theme_key" := NULL;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "introductions_erase_when_closed" BEFORE UPDATE ON "introductions"
  FOR EACH ROW EXECUTE FUNCTION "introductions_erase_when_closed"();--> statement-breakpoint
-- A MESSAGE ONLY BETWEEN TWO PEOPLE WHO BOTH APPROVED, while it is open.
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
-- does. After both approved it is the ordinary end, the same "ended" any End
-- shows, with every message erased. Then the foreign key sets the erased
-- side's profile id to NULL, so nothing of them is kept.
CREATE OR REPLACE FUNCTION "introductions_on_profile_erased"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Every row first, in id order, as every other path locks them.
  PERFORM 1 FROM "introductions" WHERE "profile_a_id" = OLD."id" OR "profile_b_id" = OLD."id" ORDER BY "id" FOR UPDATE;
  DELETE FROM "introduction_messages" m USING "introductions" i
   WHERE m."introduction_id" = i."id" AND (i."profile_a_id" = OLD."id" OR i."profile_b_id" = OLD."id");
  UPDATE "introductions" SET
    "ended_by" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL AND "ended_at" IS NULL
      THEN CASE WHEN "profile_a_id" = OLD."id" THEN 'a' ELSE 'b' END ELSE "ended_by" END,
    "ended_at" = CASE WHEN "answer_a" IS NOT DISTINCT FROM 'yes' AND "answer_b" IS NOT DISTINCT FROM 'yes' AND "declined_a_at" IS NULL AND "declined_b_at" IS NULL AND "ended_at" IS NULL
      THEN now() ELSE "ended_at" END,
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
  FOR EACH ROW EXECUTE FUNCTION "introductions_on_profile_erased"();
