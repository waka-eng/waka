CREATE TABLE "signal_kin_shadow" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"inspiration_id" uuid NOT NULL,
	"signal_id" uuid NOT NULL,
	"minted_signal_id" uuid NOT NULL,
	"candidate_statement" text NOT NULL,
	"target_statement" text NOT NULL,
	"kind" text,
	"similarity" real NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signal_kin_shadow_not_self" CHECK ("signal_kin_shadow"."signal_id" <> "signal_kin_shadow"."minted_signal_id"),
	CONSTRAINT "signal_kin_shadow_kind_length" CHECK ("signal_kin_shadow"."kind" IS NULL OR char_length("signal_kin_shadow"."kind") BETWEEN 4 AND 160)
);
--> statement-breakpoint
ALTER TABLE "signal_kin_shadow" ADD CONSTRAINT "signal_kin_shadow_inspiration_fk" FOREIGN KEY ("profile_id","inspiration_id") REFERENCES "public"."inspirations"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signal_kin_shadow" ADD CONSTRAINT "signal_kin_shadow_signal_fk" FOREIGN KEY ("profile_id","signal_id") REFERENCES "public"."signals"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signal_kin_shadow" ADD CONSTRAINT "signal_kin_shadow_minted_fk" FOREIGN KEY ("profile_id","minted_signal_id") REFERENCES "public"."signals"("profile_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signal_kin_shadow_pair_unique_idx" ON "signal_kin_shadow" USING btree ("signal_id","minted_signal_id");--> statement-breakpoint
CREATE INDEX "signal_kin_shadow_profile_created_idx" ON "signal_kin_shadow" USING btree ("profile_id","created_at");