-- INTRODUCTIONS ON THE FOUNDER'S PRIVACY RULE (2026-11-29). The rows written
-- under 0097 carried each side's raw principle words; the feature was never
-- on, and those words are exactly what the new rule forbids keeping, so every
-- old row and mark is deleted before the table changes shape. Principles no
-- longer take part at all: their triggers go, and so does the old erasure
-- trigger (replaced below).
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
DELETE FROM "introduction_followups";--> statement-breakpoint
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
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_status_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_answer_check";--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_a_fk";
--> statement-breakpoint
ALTER TABLE "introductions" DROP CONSTRAINT "introductions_principle_b_fk";
--> statement-breakpoint
ALTER TABLE "introduction_consents" ADD COLUMN "meaning_ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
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
-- THE MATCHING SPACE, IN ONE PLACE. The matcher (lib/introductions.ts) and
-- the readiness triggers below read the space, its policy and the minimum
-- number of signals from these functions; introductions.db.test.ts holds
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
  FOR EACH ROW EXECUTE FUNCTION "introductions_on_profile_erased"();--> statement-breakpoint
-- A CONSENTING PERSON WHOSE MEANING JUST BECAME MATCHABLE is marked for a
-- match pass once, when it BECOMES matchable: `meaning_ready` on their
-- consent row holds what was last seen, so a crossing from below is noticed
-- once however many rows or transactions carried it, and dropping below
-- resets it. The person's own introductions lock (the one lib/introductions.ts
-- takes, hashtextextended of the id with the WAKA seed) is taken BEFORE
-- counting, so two transactions crossing together serialise, and the second
-- counts with the first's vector committed.
CREATE OR REPLACE FUNCTION "introduction_refresh_ready"(who uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  was boolean;
  now_ready boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "introduction_consents" c WHERE c."profile_id" = who AND c."enabled") THEN RETURN; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(who::text, 1463897921));
  SELECT c."meaning_ready" INTO was FROM "introduction_consents" c WHERE c."profile_id" = who AND c."enabled";
  IF NOT FOUND THEN RETURN; END IF;
  now_ready := "introduction_enrolled"(who) AND "introduction_meaning_count"(who) >= "introduction_min_signals"();
  IF now_ready IS DISTINCT FROM was THEN
    UPDATE "introduction_consents" SET "meaning_ready" = now_ready WHERE "profile_id" = who;
    IF now_ready THEN
      INSERT INTO "introduction_followups" ("profile_id") VALUES (who) ON CONFLICT ("profile_id") DO NOTHING;
    END IF;
  END IF;
END;
$$;--> statement-breakpoint
-- UPDATE: row level and narrow (UPDATE OF the columns that can change what
-- counts, and a WHEN that the value really changed), so unrelated updates
-- cost nothing. Postgres allows no transition tables with column lists.
CREATE OR REPLACE FUNCTION "introductions_ready_row"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "introduction_refresh_ready"(NEW."profile_id");
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- INSERT and DELETE: statement level, once per person touched.
CREATE OR REPLACE FUNCTION "introductions_ready_inserted"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT n."profile_id" AS who FROM new_rows n
      JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled" ORDER BY 1 LOOP
    PERFORM "introduction_refresh_ready"(r.who);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introductions_ready_deleted"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT o."profile_id" AS who FROM old_rows o
      JOIN "introduction_consents" c ON c."profile_id" = o."profile_id" AND c."enabled" ORDER BY 1 LOOP
    PERFORM "introduction_refresh_ready"(r.who);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "signals_introductions_ready" AFTER UPDATE OF "status", "statement" ON "signals"
  FOR EACH ROW WHEN (OLD."status" IS DISTINCT FROM NEW."status" OR OLD."statement" IS DISTINCT FROM NEW."statement")
  EXECUTE FUNCTION "introductions_ready_row"();--> statement-breakpoint
CREATE TRIGGER "signals_introductions_ready_delete" AFTER DELETE ON "signals"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_deleted"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready_insert" AFTER INSERT ON "signal_embeddings"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_inserted"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready_update" AFTER UPDATE OF "input_hash", "model", "dimensions" ON "signal_embeddings"
  FOR EACH ROW WHEN ((OLD."input_hash", OLD."model", OLD."dimensions") IS DISTINCT FROM (NEW."input_hash", NEW."model", NEW."dimensions"))
  EXECUTE FUNCTION "introductions_ready_row"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready_delete" AFTER DELETE ON "signal_embeddings"
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_deleted"();--> statement-breakpoint
CREATE TRIGGER "profile_embedding_indexes_introductions_ready_insert" AFTER INSERT ON "profile_embedding_indexes"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_inserted"();--> statement-breakpoint
CREATE TRIGGER "profile_embedding_indexes_introductions_ready_update" AFTER UPDATE OF "active_space", "active_threshold_policy" ON "profile_embedding_indexes"
  FOR EACH ROW WHEN ((OLD."active_space", OLD."active_threshold_policy") IS DISTINCT FROM (NEW."active_space", NEW."active_threshold_policy"))
  EXECUTE FUNCTION "introductions_ready_row"();
