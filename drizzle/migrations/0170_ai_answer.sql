-- WHETHER WHAT IS THEIRS MAY GO TO AN AI COMPANY (2026-12-31, `packages/api/src/lib/ai-answer.ts`):
-- the answer, when it was given, and since when this person uses an app that asks. Null in all three
-- for everyone from before: nothing is filled in, so no row is written again.
-- `accounts` is read on every request, so its lock is asked for in short tries (0165 says why).
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE accounts IN ACCESS EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
ALTER TABLE "accounts" ADD COLUMN "ai_answer" text;
ALTER TABLE "accounts" ADD COLUMN "ai_answered_at" timestamp with time zone;
ALTER TABLE "accounts" ADD COLUMN "ai_asked_since" timestamp with time zone;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_ai_answer_check" CHECK (("accounts"."ai_answer" IS NULL) = ("accounts"."ai_answered_at" IS NULL) AND ("accounts"."ai_answer" IS NULL OR "accounts"."ai_answer" IN ('yes', 'no')));
