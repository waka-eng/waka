CREATE TABLE "pod_lasting" (
	"pod_group_id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"origin" text DEFAULT 'not_recorded' NOT NULL,
	"cities" text DEFAULT 'not_recorded' NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"made_something_at" timestamp with time zone,
	CONSTRAINT "pod_lasting_origin_check" CHECK ("pod_lasting"."origin" IN ('mutual', 'shared_saves', 'not_recorded')),
	CONSTRAINT "pod_lasting_cities_check" CHECK ("pod_lasting"."cities" IN ('same', 'different', 'not_said', 'not_recorded'))
);
--> statement-breakpoint
ALTER TABLE "pod_lasting" ADD CONSTRAINT "pod_lasting_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pod_lasting_group_idx" ON "pod_lasting" USING btree ("group_id");--> statement-breakpoint
-- THE PODS THAT HAD ALREADY SAID "DONE" when this record begins: each keeps
-- that it made something, at the time it said so. How such a pod formed and
-- its members' cities were not recorded and stay 'not_recorded'.
INSERT INTO "pod_lasting" ("pod_group_id", "group_id", "approved_at", "made_something_at")
SELECT g."id", g."parent_group_id", g."created_at", coalesce(ps."answered_at", ps."written_at")
FROM "pod_steps" ps JOIN "groups" g ON g."id" = ps."pod_group_id"
WHERE ps."answer" = 'done' AND g."kind" = 'pod' AND g."parent_group_id" IS NOT NULL
ON CONFLICT ("pod_group_id") DO NOTHING;
