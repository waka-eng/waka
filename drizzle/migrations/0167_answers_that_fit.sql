-- WHAT CAN BE SAID BACK TO A LINE FITS THE LINE (2026-12-30, `packages/web/src/lib/line-answers.ts`):
-- what the sentence does, in its writer's word, and which kind an answer was given to; and what the
-- saves under a thought share. Null for every one from before: nothing is filled in.
-- Every lock together, or none (0164 says why); held already where 0164 runs in the same transaction.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE line_reactions, top_of_mind_entries, hunches, save_reactions IN ACCESS EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
ALTER TABLE "top_of_mind_entries" ADD COLUMN "does" text;
ALTER TABLE "top_of_mind_entries" ADD COLUMN "common" text;
ALTER TABLE "hunches" ADD COLUMN "does" text;
ALTER TABLE "save_reactions" ADD COLUMN "does" text;
ALTER TABLE "line_reactions" ADD COLUMN "said_to" text;
ALTER TABLE "line_reactions" ADD CONSTRAINT "line_reactions_said_to_check" CHECK ("line_reactions"."said_to" IS NULL OR "line_reactions"."said_to" IN ('me', 'idea', 'todo', 'ask', 'memory', 'today', 'any'));
