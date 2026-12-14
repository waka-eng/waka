-- The deed rule may mint more than the first principle (founder yes,
-- 2026-12-09). Count those mints per person, and mark each such principle so
-- reconciliation keeps its two-save bar. Existing first mints count as one.
ALTER TABLE "principles" ADD COLUMN "deed_bar" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_principle_history" ADD COLUMN "deed_mints" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "profile_principle_history" SET "deed_mints" = 1 WHERE "first_principle_id" IS NOT NULL;--> statement-breakpoint
UPDATE "principles" p SET "deed_bar" = true FROM "profile_principle_history" h WHERE h."first_principle_id" = p."id";
