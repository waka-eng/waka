-- WHO KEPT THE SAME, WORKED OUT ONCE FOR A WHOLE PROGRAM (`packages/api/src/lib/who-else.ts`):
-- ids only, believed only while its fingerprint stands. Every lock together, or none (0165 says why).
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE groups IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE TABLE "group_alike" (
	"group_id" uuid NOT NULL,
	"without" text NOT NULL,
	"made_from" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"said" jsonb NOT NULL,
	CONSTRAINT "group_alike_pk" PRIMARY KEY("group_id","without")
);
ALTER TABLE "group_alike" ADD CONSTRAINT "group_alike_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;
