CREATE TABLE "conversation_drawings" (
	"profile_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"spec" jsonb,
	"sentence" text,
	"question" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"shows" uuid[] DEFAULT '{}' NOT NULL,
	"shows_principles" uuid[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone,
	CONSTRAINT "conversation_drawings_pkey" PRIMARY KEY("profile_id","conversation_id","message_id"),
	CONSTRAINT "conversation_drawings_shape" CHECK (("conversation_drawings"."outcome" = 'drawn' AND "conversation_drawings"."spec" IS NOT NULL AND jsonb_typeof("conversation_drawings"."spec") = 'object' AND char_length("conversation_drawings"."sentence") BETWEEN 1 AND 160 AND char_length("conversation_drawings"."question") BETWEEN 1 AND 160)
    OR ("conversation_drawings"."outcome" IN ('none', 'refused') AND "conversation_drawings"."spec" IS NULL AND "conversation_drawings"."sentence" IS NULL AND "conversation_drawings"."question" IS NULL AND "conversation_drawings"."sources" = '[]'::jsonb)),
	CONSTRAINT "conversation_drawings_bounded" CHECK (cardinality("conversation_drawings"."shows") <= 6 AND cardinality("conversation_drawings"."shows_principles") <= 3)
);
--> statement-breakpoint
ALTER TABLE "conversation_drawings" ADD CONSTRAINT "conversation_drawings_message_fk" FOREIGN KEY ("profile_id","conversation_id","message_id") REFERENCES "public"."conversation_messages"("profile_id","conversation_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_drawings_shows_idx" ON "conversation_drawings" USING gin ("shows");--> statement-breakpoint
-- A picture of a reply goes with what it was made from, on the changes 0143
-- already watches: the same three functions now let go of both kinds. The
-- triggers themselves are unchanged. Its chat being deleted takes it by the
-- foreign key above.
CREATE OR REPLACE FUNCTION "forget_save_drawings_showing_inspiration"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_drawings" WHERE "profile_id" = OLD."profile_id"
    AND ("inspiration_id" = OLD."id" OR "shows" @> ARRAY[OLD."id"]);
  DELETE FROM "conversation_drawings" WHERE "profile_id" = OLD."profile_id" AND "shows" @> ARRAY[OLD."id"];
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "forget_save_drawings_on_material"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed record;
BEGIN
  IF TG_OP = 'INSERT' THEN changed := NEW; ELSE changed := OLD; END IF;
  IF changed."inspiration_id" IS NOT NULL THEN
    DELETE FROM "save_drawings" WHERE "profile_id" = changed."profile_id"
      AND ("inspiration_id" = changed."inspiration_id" OR "shows" @> ARRAY[changed."inspiration_id"]);
    DELETE FROM "conversation_drawings" WHERE "profile_id" = changed."profile_id" AND "shows" @> ARRAY[changed."inspiration_id"];
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "forget_save_drawings_showing_principle"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM "save_drawings" WHERE "profile_id" = OLD."profile_id" AND "shows_principles" @> ARRAY[OLD."id"];
  DELETE FROM "conversation_drawings" WHERE "profile_id" = OLD."profile_id" AND "shows_principles" @> ARRAY[OLD."id"];
  RETURN NULL;
END;
$$;
