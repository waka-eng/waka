CREATE TABLE "people_answers" (
	"ask_id" uuid NOT NULL,
	"chat_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"value" jsonb NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_answers_pkey" PRIMARY KEY("ask_id","member_id"),
	CONSTRAINT "people_answers_size" CHECK (char_length("people_answers"."value"::text) <= 1000)
);
--> statement-breakpoint
CREATE TABLE "people_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"about" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"by_waka" boolean DEFAULT false NOT NULL,
	"closes_at" timestamp with time zone,
	"met_at" timestamp with time zone,
	"outcome" jsonb,
	"done" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "people_asks_identity" UNIQUE("chat_id","id"),
	CONSTRAINT "people_asks_shape" CHECK ("people_asks"."kind" IN ('first', 'names', 'times', 'meet', 'again', 'after', 'small') AND ("people_asks"."done" IS NULL) = ("people_asks"."done_at" IS NULL) AND ("people_asks"."done" IS NULL OR "people_asks"."done" IN ('met', 'cannot')) AND ("people_asks"."outcome" IS NULL OR "people_asks"."met_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "people_blocks" (
	"blocker_id" uuid NOT NULL,
	"blocked_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_blocks_pkey" PRIMARY KEY("blocker_id","blocked_id"),
	CONSTRAINT "people_blocks_shape" CHECK ("people_blocks"."blocker_id" <> "people_blocks"."blocked_id")
);
--> statement-breakpoint
CREATE TABLE "people_chat_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"colour" text NOT NULL,
	"facing" text,
	"shows_name" boolean DEFAULT false NOT NULL,
	"joined_after" bigint DEFAULT 0 NOT NULL,
	"read_to" bigint DEFAULT 0 NOT NULL,
	"read_at" timestamp with time zone,
	"muted" boolean DEFAULT false NOT NULL,
	"night_from" smallint,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "people_chat_members_once" UNIQUE("chat_id","profile_id"),
	CONSTRAINT "people_chat_members_identity" UNIQUE("chat_id","id"),
	CONSTRAINT "people_chat_members_colour" UNIQUE("chat_id","colour"),
	CONSTRAINT "people_chat_members_night_check" CHECK ("people_chat_members"."night_from" IS NULL OR "people_chat_members"."night_from" BETWEEN 0 AND 1439)
);
--> statement-breakpoint
CREATE TABLE "people_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"topic" text,
	"topic_key" text,
	"program_id" uuid,
	"maker_id" uuid,
	"last_person_at" timestamp with time zone,
	"last_waka_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_chats_kind_identity" UNIQUE("id","kind"),
	CONSTRAINT "people_chats_shape" CHECK ("people_chats"."kind" IN ('two', 'group'::text) AND ("people_chats"."kind" = 'group'::text OR ("people_chats"."topic" IS NULL AND "people_chats"."maker_id" IS NULL))),
	CONSTRAINT "people_chats_topic_check" CHECK ("people_chats"."topic" IS NULL OR char_length("people_chats"."topic") BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TABLE "people_devices" (
	"installation_id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"token" text NOT NULL,
	"night_from" smallint,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_devices_token_unique" UNIQUE("token"),
	CONSTRAINT "people_devices_shape" CHECK ("people_devices"."platform" IN ('ios', 'android') AND char_length("people_devices"."token") BETWEEN 8 AND 4096 AND ("people_devices"."night_from" IS NULL OR "people_devices"."night_from" BETWEEN 0 AND 1439))
);
--> statement-breakpoint
CREATE TABLE "people_finding" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"line" text,
	"line_revision" integer DEFAULT 0 NOT NULL,
	"entry_id" uuid,
	"line_fell" boolean DEFAULT false NOT NULL,
	"night_from" smallint,
	"last_pass_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_finding_line_check" CHECK ("people_finding"."line" IS NULL OR char_length("people_finding"."line") BETWEEN 1 AND 120),
	CONSTRAINT "people_finding_night_check" CHECK ("people_finding"."night_from" IS NULL OR "people_finding"."night_from" BETWEEN 0 AND 1439)
);
--> statement-breakpoint
CREATE TABLE "people_found" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"topic_key" text,
	"program_id" uuid,
	"asked" smallint NOT NULL,
	"chat_id" uuid,
	"opened_at" timestamp with time zone,
	"closes_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_found_shape" CHECK (("people_found"."kind" = 'two' AND "people_found"."asked" = 2) OR ("people_found"."kind" = 'group'::text AND "people_found"."asked" BETWEEN 3 AND 5))
);
--> statement-breakpoint
CREATE TABLE "people_found_sides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"found_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"colour" text NOT NULL,
	"facing" text,
	"answer" text,
	"answered_at" timestamp with time zone,
	"line_until" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_found_sides_once" UNIQUE("found_id","profile_id"),
	CONSTRAINT "people_found_sides_answer_check" CHECK ("people_found_sides"."answer" IS NULL OR "people_found_sides"."answer" IN ('yes', 'no'))
);
--> statement-breakpoint
CREATE TABLE "people_link_tries" (
	"source" text NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"tries" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "people_link_tries_pkey" PRIMARY KEY("source","hour")
);
--> statement-breakpoint
CREATE TABLE "people_links" (
	"chat_id" uuid PRIMARY KEY NOT NULL,
	"chat_kind" text DEFAULT 'group'::text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_links_token_unique" UNIQUE("token_hash"),
	CONSTRAINT "people_links_only_groups" CHECK ("people_links"."chat_kind" = 'group'::text)
);
--> statement-breakpoint
CREATE TABLE "people_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"place" bigint GENERATED ALWAYS AS IDENTITY (sequence name "people_messages_place_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"request_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_messages_once" UNIQUE("member_id","request_id"),
	CONSTRAINT "people_messages_body_check" CHECK (char_length("people_messages"."body") BETWEEN 1 AND 500)
);
--> statement-breakpoint
CREATE TABLE "people_own_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"ask_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_own_lines_once" UNIQUE("profile_id","ask_id"),
	CONSTRAINT "people_own_lines_body_check" CHECK (char_length("people_own_lines"."body") BETWEEN 1 AND 200)
);
--> statement-breakpoint
CREATE TABLE "people_pairs" (
	"first_id" uuid NOT NULL,
	"second_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"parted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_pairs_pkey" PRIMARY KEY("first_id","second_id","kind"),
	CONSTRAINT "people_pairs_shape" CHECK ("people_pairs"."first_id" < "people_pairs"."second_id" AND "people_pairs"."kind" IN ('two', 'group'::text))
);
--> statement-breakpoint
CREATE TABLE "people_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid,
	"reported_id" uuid,
	"reason" text NOT NULL,
	"words" text,
	"copy" jsonb,
	"dealt_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "people_reports_shape" CHECK ("people_reports"."reason" IN ('unkind', 'pushing', 'minor', 'scam', 'other') AND ("people_reports"."words" IS NULL OR char_length("people_reports"."words") BETWEEN 1 AND 500) AND ("people_reports"."dealt_at" IS NULL OR "people_reports"."copy" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "people_tellings" (
	"profile_id" uuid NOT NULL,
	"chat_id" uuid NOT NULL,
	"lane" text NOT NULL,
	"kind" text NOT NULL,
	"day" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	CONSTRAINT "people_tellings_pkey" PRIMARY KEY("profile_id","chat_id","lane"),
	CONSTRAINT "people_tellings_shape" CHECK ("people_tellings"."kind" IN ('both', 'message', 'answered', 'joined', 'today') AND ("people_tellings"."lane" = 'day') = ("people_tellings"."kind" = 'today') AND ("people_tellings"."lane" = 'day') = ("people_tellings"."day" IS NOT NULL) AND "people_tellings"."lane" IN ('now', 'day'))
);
--> statement-breakpoint
ALTER TABLE "people_answers" ADD CONSTRAINT "people_answers_ask_fk" FOREIGN KEY ("chat_id","ask_id") REFERENCES "public"."people_asks"("chat_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_answers" ADD CONSTRAINT "people_answers_who_fk" FOREIGN KEY ("chat_id","member_id") REFERENCES "public"."people_chat_members"("chat_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_asks" ADD CONSTRAINT "people_asks_chat_id_people_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."people_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_blocks" ADD CONSTRAINT "people_blocks_blocker_id_profiles_id_fk" FOREIGN KEY ("blocker_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_blocks" ADD CONSTRAINT "people_blocks_blocked_id_profiles_id_fk" FOREIGN KEY ("blocked_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_chat_members" ADD CONSTRAINT "people_chat_members_chat_id_people_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."people_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_chat_members" ADD CONSTRAINT "people_chat_members_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_chats" ADD CONSTRAINT "people_chats_program_id_groups_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_chats" ADD CONSTRAINT "people_chats_maker_id_profiles_id_fk" FOREIGN KEY ("maker_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_devices" ADD CONSTRAINT "people_devices_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_devices" ADD CONSTRAINT "people_devices_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_finding" ADD CONSTRAINT "people_finding_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_found" ADD CONSTRAINT "people_found_program_id_groups_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_found" ADD CONSTRAINT "people_found_chat_id_people_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."people_chats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_found_sides" ADD CONSTRAINT "people_found_sides_found_id_people_found_id_fk" FOREIGN KEY ("found_id") REFERENCES "public"."people_found"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_found_sides" ADD CONSTRAINT "people_found_sides_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_links" ADD CONSTRAINT "people_links_group_fk" FOREIGN KEY ("chat_id","chat_kind") REFERENCES "public"."people_chats"("id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_messages" ADD CONSTRAINT "people_messages_writer_fk" FOREIGN KEY ("chat_id","member_id") REFERENCES "public"."people_chat_members"("chat_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_own_lines" ADD CONSTRAINT "people_own_lines_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_pairs" ADD CONSTRAINT "people_pairs_first_id_profiles_id_fk" FOREIGN KEY ("first_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_pairs" ADD CONSTRAINT "people_pairs_second_id_profiles_id_fk" FOREIGN KEY ("second_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_reports" ADD CONSTRAINT "people_reports_reporter_id_profiles_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_reports" ADD CONSTRAINT "people_reports_reported_id_profiles_id_fk" FOREIGN KEY ("reported_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_tellings" ADD CONSTRAINT "people_tellings_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people_tellings" ADD CONSTRAINT "people_tellings_chat_id_people_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."people_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "people_asks_one_idx" ON "people_asks" USING btree ("chat_id","kind") WHERE "people_asks"."kind" IN ('first', 'names');--> statement-breakpoint
CREATE INDEX "people_blocks_blocked_idx" ON "people_blocks" USING btree ("blocked_id");--> statement-breakpoint
CREATE INDEX "people_chat_members_person_idx" ON "people_chat_members" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "people_devices_person_idx" ON "people_devices" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "people_found_sides_person_idx" ON "people_found_sides" USING btree ("profile_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "people_messages_order_idx" ON "people_messages" USING btree ("chat_id","place");--> statement-breakpoint
CREATE INDEX "people_pairs_second_idx" ON "people_pairs" USING btree ("second_id");--> statement-breakpoint
CREATE INDEX "people_reports_waiting_idx" ON "people_reports" USING btree ("created_at") WHERE "people_reports"."dealt_at" IS NULL;--> statement-breakpoint
CREATE INDEX "people_tellings_waiting_idx" ON "people_tellings" USING btree ("created_at") WHERE "people_tellings"."sent_at" IS NULL;--> statement-breakpoint
-- BLOCKING WORKS BOTH WAYS, wherever it is asked.
CREATE OR REPLACE FUNCTION "people_apart"(one uuid, other uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "people_blocks" b WHERE (b."blocker_id" = one AND b."blocked_id" = other) OR (b."blocker_id" = other AND b."blocked_id" = one))
$$;--> statement-breakpoint
-- ONLY A PERSON: never an agent's profile, never a group's mind.
CREATE OR REPLACE FUNCTION "people_only_humans"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p."id" = NEW."profile_id" AND p."type" = 'human') THEN
    RAISE EXCEPTION 'only a person' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_finding_only_humans" BEFORE INSERT ON "people_finding" FOR EACH ROW EXECUTE FUNCTION "people_only_humans"();--> statement-breakpoint
CREATE TRIGGER "people_chat_members_only_humans" BEFORE INSERT ON "people_chat_members" FOR EACH ROW EXECUTE FUNCTION "people_only_humans"();--> statement-breakpoint
-- TWO IS TWO, AND A GROUP IS AT MOST TWELVE. The talk's own row is held, so two
-- people at the last place are let in one after the other, and the second is not.
CREATE OR REPLACE FUNCTION "people_chat_members_fit"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE chat "people_chats"%ROWTYPE; here integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."chat_id" <> OLD."chat_id" OR NEW."profile_id" <> OLD."profile_id" OR NEW."id" <> OLD."id" THEN
      RAISE EXCEPTION 'a seat in a talk is one person''s' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD."left_at" IS NULL OR NEW."left_at" IS NOT NULL THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO chat FROM "people_chats" WHERE "id" = NEW."chat_id" FOR UPDATE;
  IF chat."ended_at" IS NOT NULL THEN RAISE EXCEPTION 'this talk is over' USING ERRCODE = 'check_violation'; END IF;
  IF chat."kind" = 'two' THEN
    SELECT count(*) INTO here FROM "people_chat_members" WHERE "chat_id" = NEW."chat_id";
    IF TG_OP = 'UPDATE' OR here >= 2 THEN RAISE EXCEPTION 'a talk of two stays two' USING ERRCODE = 'check_violation'; END IF;
  ELSE
    SELECT count(*) INTO here FROM "people_chat_members" WHERE "chat_id" = NEW."chat_id" AND "left_at" IS NULL;
    IF here >= 12 THEN RAISE EXCEPTION 'this group is full' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_chat_members_fit" BEFORE INSERT OR UPDATE ON "people_chat_members" FOR EACH ROW EXECUTE FUNCTION "people_chat_members_fit"();--> statement-breakpoint
-- NOBODY LEFT IN IT: the talk is over. Its words are held a week, for a report.
CREATE OR REPLACE FUNCTION "people_chats_end_when_empty"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "people_chats" c SET "ended_at" = now() WHERE c."id" = NEW."chat_id" AND c."ended_at" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."left_at" IS NULL);
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_chats_end_when_empty" AFTER UPDATE OF "left_at" ON "people_chat_members" FOR EACH ROW
  WHEN (OLD."left_at" IS NULL AND NEW."left_at" IS NOT NULL) EXECUTE FUNCTION "people_chats_end_when_empty"();--> statement-breakpoint
-- ONLY SOMEBODY WHO IS IN IT NOW writes or answers. Leaving holds the same row, so
-- a message sent as somebody leaves is either before it or not there.
CREATE OR REPLACE FUNCTION "people_words_only_from_members"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE chat "people_chats"%ROWTYPE;
BEGIN
  SELECT * INTO chat FROM "people_chats" WHERE "id" = NEW."chat_id" FOR UPDATE;
  IF chat."id" IS NULL OR chat."ended_at" IS NOT NULL OR NOT EXISTS (SELECT 1 FROM "people_chat_members" m
      WHERE m."id" = NEW."member_id" AND m."chat_id" = NEW."chat_id" AND m."left_at" IS NULL) THEN
    RAISE EXCEPTION 'only somebody who is in this talk' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_TABLE_NAME = 'people_messages' THEN
    NEW."created_at" := clock_timestamp();
    UPDATE "people_chats" SET "last_person_at" = NEW."created_at" WHERE "id" = NEW."chat_id";
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_messages_only_from_members" BEFORE INSERT ON "people_messages" FOR EACH ROW EXECUTE FUNCTION "people_words_only_from_members"();--> statement-breakpoint
CREATE TRIGGER "people_answers_only_from_members" BEFORE INSERT OR UPDATE ON "people_answers" FOR EACH ROW EXECUTE FUNCTION "people_words_only_from_members"();--> statement-breakpoint
-- WAKA NEVER SPEAKS TWICE IN A ROW: after a turn of its own, people come first.
CREATE OR REPLACE FUNCTION "people_asks_take_turns"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE chat "people_chats"%ROWTYPE;
BEGIN
  SELECT * INTO chat FROM "people_chats" WHERE "id" = NEW."chat_id" FOR UPDATE;
  IF chat."ended_at" IS NOT NULL THEN RAISE EXCEPTION 'this talk is over' USING ERRCODE = 'check_violation'; END IF;
  IF NOT NEW."by_waka" THEN RETURN NEW; END IF;
  IF chat."last_waka_at" IS NOT NULL AND coalesce(chat."last_person_at" <= chat."last_waka_at", true) THEN
    RAISE EXCEPTION 'WAKA does not speak twice in a row' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE "people_chats" SET "last_waka_at" = clock_timestamp() WHERE "id" = NEW."chat_id";
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_asks_take_turns" BEFORE INSERT ON "people_asks" FOR EACH ROW EXECUTE FUNCTION "people_asks_take_turns"();--> statement-breakpoint
-- AN ENDED TALK DOES NOT BEGIN AGAIN, and nothing of it waits to be told. Its words
-- are shown to nobody and go after a week (`sweepPeople`).
CREATE OR REPLACE FUNCTION "people_chats_end"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."kind" <> OLD."kind" OR (OLD."ended_at" IS NOT NULL AND NEW."ended_at" IS NULL) THEN
    RAISE EXCEPTION 'a talk keeps its kind and does not begin again' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."ended_at" IS NOT NULL AND OLD."ended_at" IS NULL THEN
    DELETE FROM "people_links" WHERE "chat_id" = NEW."id";
    DELETE FROM "people_tellings" WHERE "chat_id" = NEW."id";
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_chats_end" BEFORE UPDATE ON "people_chats" FOR EACH ROW EXECUTE FUNCTION "people_chats_end"();--> statement-breakpoint
-- A REPORT DEALT WITH KEEPS NO COPY.
CREATE OR REPLACE FUNCTION "people_reports_dealt"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."dealt_at" IS NOT NULL THEN NEW."copy" := NULL; NEW."words" := NULL; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "people_reports_dealt" BEFORE UPDATE ON "people_reports" FOR EACH ROW EXECUTE FUNCTION "people_reports_dealt"();--> statement-breakpoint
-- ERASING AN ACCOUNT IS LEAVING. A talk of two ends for the other as any leaving
-- ends it. In a group their seat goes, and with it (by the foreign keys) every
-- word they wrote; a group they made keeps neither their topic nor their link. With
-- nobody else in it a talk is over; one nobody else was ever in goes whole.
CREATE OR REPLACE FUNCTION "people_on_profile_erased"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "people_chats" c WHERE c."maker_id" = OLD."id" OR EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."profile_id" = OLD."id")
    ORDER BY c."id" FOR UPDATE;
  DELETE FROM "people_links" l USING "people_chats" c WHERE c."id" = l."chat_id" AND c."maker_id" = OLD."id";
  UPDATE "people_chats" SET "topic" = NULL, "maker_id" = NULL WHERE "maker_id" = OLD."id";
  UPDATE "people_chats" c SET "ended_at" = now() WHERE c."ended_at" IS NULL
    AND EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."profile_id" = OLD."id")
    AND (c."kind" = 'two' OR NOT EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."profile_id" <> OLD."id" AND m."left_at" IS NULL));
  DELETE FROM "people_chats" c WHERE EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."profile_id" = OLD."id")
    AND NOT EXISTS (SELECT 1 FROM "people_chat_members" m WHERE m."chat_id" = c."id" AND m."profile_id" <> OLD."id");
  RETURN OLD;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "profiles_erase_from_people" BEFORE DELETE ON "profiles" FOR EACH ROW EXECUTE FUNCTION "people_on_profile_erased"();
