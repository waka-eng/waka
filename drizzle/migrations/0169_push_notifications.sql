-- APP-WIDE PUSH DEVICES AND ADMIN PUSH SEND LEDGER (2026-12-31):
-- Device tokens for mobile push delivery (`push_devices`, cascading on sign-out and
-- account erasure) and an idempotent aggregate audit ledger for admin broadcasts
-- (`admin_push_sends`). Kept separate from `people_devices` / `people_tellings`.
-- Acquire every referenced table's lock together, or retry cleanly (`migration-locks.test.ts`).
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE profiles, sessions, group_moments IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE TABLE "admin_push_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"sent_by_profile_id" uuid,
	"audience" text NOT NULL,
	"group_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"group_moment_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"deep_link_path" text DEFAULT '/' NOT NULL,
	"targeted_profiles" integer DEFAULT 0 NOT NULL,
	"targeted_devices" integer DEFAULT 0 NOT NULL,
	"delivered_devices" integer DEFAULT 0 NOT NULL,
	"failed_devices" integer DEFAULT 0 NOT NULL,
	"pruned_devices" integer DEFAULT 0 NOT NULL,
	"skipped_quiet" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_push_sends_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "admin_push_sends_shape" CHECK ("admin_push_sends"."audience" IN ('cohorts', 'all') AND char_length(btrim("admin_push_sends"."title")) BETWEEN 1 AND 120 AND char_length(btrim("admin_push_sends"."body")) BETWEEN 1 AND 300 AND char_length("admin_push_sends"."deep_link_path") BETWEEN 1 AND 240 AND "admin_push_sends"."targeted_profiles" >= 0 AND "admin_push_sends"."targeted_devices" >= 0 AND "admin_push_sends"."delivered_devices" >= 0 AND "admin_push_sends"."failed_devices" >= 0 AND "admin_push_sends"."pruned_devices" >= 0 AND "admin_push_sends"."skipped_quiet" >= 0)
);
CREATE TABLE "push_devices" (
	"installation_id" uuid PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"token" text NOT NULL,
	"night_from" smallint,
	"locale" text DEFAULT 'en-US' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_devices_token_unique" UNIQUE("token"),
	CONSTRAINT "push_devices_shape" CHECK ("push_devices"."platform" IN ('ios', 'android') AND char_length("push_devices"."token") BETWEEN 8 AND 4096 AND ("push_devices"."night_from" IS NULL OR "push_devices"."night_from" BETWEEN 0 AND 1439) AND "push_devices"."locale" IN ('en-US', 'ko-KR'))
);
ALTER TABLE "admin_push_sends" ADD CONSTRAINT "admin_push_sends_sent_by_profile_id_profiles_id_fk" FOREIGN KEY ("sent_by_profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "admin_push_sends" ADD CONSTRAINT "admin_push_sends_group_moment_id_group_moments_id_fk" FOREIGN KEY ("group_moment_id") REFERENCES "public"."group_moments"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "admin_push_sends_created_at_idx" ON "admin_push_sends" USING btree ("created_at");
CREATE INDEX "push_devices_profile_idx" ON "push_devices" USING btree ("profile_id");
CREATE INDEX "push_devices_session_idx" ON "push_devices" USING btree ("session_id");
