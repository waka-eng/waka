-- A talk taken off the schedule keeps its row, so a note written in it still has
-- the talk it stood in (2026-12-29). Always, whether or not anybody wrote.
ALTER TABLE "group_moments" ADD COLUMN "removed_at" timestamp with time zone;