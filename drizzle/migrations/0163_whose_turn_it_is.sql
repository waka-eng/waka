-- Nothing can be saved or claimed while this is built (0.2 s at 135,000 jobs), or while it waits for a
-- write that is under way. After five seconds of that it gives up, and the deploy is run again.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX "background_jobs_turn_idx" ON "background_jobs" USING btree ("profile_id","type","started_at") WHERE "background_jobs"."started_at" IS NOT NULL;--> statement-breakpoint
RESET lock_timeout;
