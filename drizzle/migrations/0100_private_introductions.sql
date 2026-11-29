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
-- Whether one signal, read with the given statement and status, counts.
CREATE OR REPLACE FUNCTION "introduction_signal_counted"(who uuid, signal uuid, statement text, status text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT status = 'active' AND EXISTS (SELECT 1 FROM "signal_embeddings" se
    WHERE se."profile_id" = who AND se."signal_id" = signal AND se."model" = "introduction_space"()
      AND "introduction_vector_counts"(se."model", se."dimensions", se."input_hash", statement, status))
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
-- match pass, once, as the count of counted vectors CROSSES the minimum from
-- below, or as their profile becomes enrolled with enough already; never on
-- every write. STATEMENT LEVEL, over transition tables, so a statement that
-- changes many rows is counted once per person, correctly. The cheap check
-- (a gain at all, for someone consenting) runs first; only then the count.
-- `gained` NULL: newly enrolled, so nothing counted before.
CREATE OR REPLACE FUNCTION "introduction_mark_if_crossed"(who uuid, gained integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  counted integer;
BEGIN
  IF gained IS NOT NULL AND gained <= 0 THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM "introduction_consents" c WHERE c."profile_id" = who AND c."enabled") THEN RETURN; END IF;
  IF NOT "introduction_enrolled"(who) THEN RETURN; END IF;
  counted := "introduction_meaning_count"(who);
  IF counted >= "introduction_min_signals"() AND (gained IS NULL OR counted - gained < "introduction_min_signals"()) THEN
    INSERT INTO "introduction_followups" ("profile_id") VALUES (who) ON CONFLICT ("profile_id") DO NOTHING;
  END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introductions_ready_signals"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM new_rows n JOIN old_rows o ON o."id" = n."id"
       JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
      WHERE n."status" = 'active' AND (o."status" IS DISTINCT FROM n."status" OR o."statement" IS DISTINCT FROM n."statement")) THEN
    RETURN NULL;
  END IF;
  FOR r IN
    SELECT n."profile_id" AS who,
           sum(("introduction_signal_counted"(n."profile_id", n."id", n."statement", n."status"::text))::int
             - ("introduction_signal_counted"(o."profile_id", o."id", o."statement", o."status"::text))::int)::int AS gained
      FROM new_rows n JOIN old_rows o ON o."id" = n."id"
      JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
     WHERE o."status" IS DISTINCT FROM n."status" OR o."statement" IS DISTINCT FROM n."statement"
     GROUP BY n."profile_id"
  LOOP
    PERFORM "introduction_mark_if_crossed"(r.who, r.gained);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introductions_ready_vectors_inserted"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM new_rows n JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
      WHERE n."model" = "introduction_space"()) THEN
    RETURN NULL;
  END IF;
  FOR r IN
    SELECT n."profile_id" AS who, count(*)::int AS gained
      FROM new_rows n JOIN "signals" s ON s."id" = n."signal_id" AND s."profile_id" = n."profile_id"
      JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
     WHERE n."model" = "introduction_space"()
       AND "introduction_vector_counts"(n."model", n."dimensions", n."input_hash", s."statement", s."status"::text)
     GROUP BY n."profile_id"
  LOOP
    PERFORM "introduction_mark_if_crossed"(r.who, r.gained);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introductions_ready_vectors_updated"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM new_rows n JOIN old_rows o ON o."id" = n."id"
       JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
      WHERE n."model" = "introduction_space"()
        AND (o."input_hash", o."model", o."dimensions") IS DISTINCT FROM (n."input_hash", n."model", n."dimensions")) THEN
    RETURN NULL;
  END IF;
  FOR r IN
    SELECT n."profile_id" AS who,
           sum(("introduction_vector_counts"(n."model", n."dimensions", n."input_hash", s."statement", s."status"::text))::int
             - ("introduction_vector_counts"(o."model", o."dimensions", o."input_hash", s."statement", s."status"::text))::int)::int AS gained
      FROM new_rows n JOIN old_rows o ON o."id" = n."id"
      JOIN "signals" s ON s."id" = n."signal_id" AND s."profile_id" = n."profile_id"
      JOIN "introduction_consents" c ON c."profile_id" = n."profile_id" AND c."enabled"
     GROUP BY n."profile_id"
  LOOP
    PERFORM "introduction_mark_if_crossed"(r.who, r.gained);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "introductions_ready_enrolled"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n."profile_id" AS who FROM new_rows n
     WHERE n."active_space" = "introduction_space"() AND n."active_threshold_policy" = "introduction_policy"()
       AND NOT EXISTS (SELECT 1 FROM old_rows o WHERE o."profile_id" = n."profile_id"
         AND o."active_space" = "introduction_space"() AND o."active_threshold_policy" = "introduction_policy"())
  LOOP
    PERFORM "introduction_mark_if_crossed"(r.who, NULL);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- INSERT has no old rows: an empty set stands in for them.
CREATE OR REPLACE FUNCTION "introductions_ready_enrolled_inserted"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n."profile_id" AS who FROM new_rows n
     WHERE n."active_space" = "introduction_space"() AND n."active_threshold_policy" = "introduction_policy"()
  LOOP
    PERFORM "introduction_mark_if_crossed"(r.who, NULL);
  END LOOP;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "signals_introductions_ready" AFTER UPDATE ON "signals"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_signals"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready_insert" AFTER INSERT ON "signal_embeddings"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_vectors_inserted"();--> statement-breakpoint
CREATE TRIGGER "signal_embeddings_introductions_ready_update" AFTER UPDATE ON "signal_embeddings"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_vectors_updated"();--> statement-breakpoint
CREATE TRIGGER "profile_embedding_indexes_introductions_ready_insert" AFTER INSERT ON "profile_embedding_indexes"
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_enrolled_inserted"();--> statement-breakpoint
CREATE TRIGGER "profile_embedding_indexes_introductions_ready_update" AFTER UPDATE ON "profile_embedding_indexes"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION "introductions_ready_enrolled"();
