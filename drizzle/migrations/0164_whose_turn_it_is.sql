-- EVERY LOCK TOGETHER, OR NONE. The migrator runs what is new in one transaction, so a lock taken here is
-- held until the last of them is done: this index, then 0165 to 0167. Taken one after another they met a
-- save that had its inspiration and wanted its job, and the save failed; and whoever waits long for a lock
-- stops everybody behind it. So all that the four touch is asked for here. If any of it cannot be had in
-- a fifth of a second, all is let go, whoever was waiting goes first, and it is asked for again, for
-- fifteen seconds; then this fails with nothing changed, and the deploy is run again. The limit is LOCAL,
-- so it ends with the transaction: a RESET here would leave the later ones without one.
-- SENT IN ONE GO, so there is no breakpoint in these files: home reads what is locked here each time it
-- opens, and with a trip to the database for each of forty statements it waited for the trips, not the work.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE line_reactions, tonight_lines, top_of_mind_entries, hunches, save_reactions,
        broadcast_lists, broadcast_items, broadcast_item_saves, talk_transcript_lines IN ACCESS EXCLUSIVE MODE;
      LOCK TABLE inspirations, profiles, group_members, groups, principles, asked_before, background_jobs, group_moments IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE INDEX "background_jobs_turn_idx" ON "background_jobs" USING btree ("profile_id","type","started_at") WHERE "background_jobs"."started_at" IS NOT NULL;
