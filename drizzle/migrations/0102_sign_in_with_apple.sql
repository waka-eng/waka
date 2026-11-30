CREATE TABLE "apple_sign_in_nonces" (
	"nonce_hash" text PRIMARY KEY NOT NULL,
	"flow" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apple_sign_in_nonces_shape" CHECK ("apple_sign_in_nonces"."nonce_hash" ~ '^[0-9a-f]{64}$' AND "apple_sign_in_nonces"."flow" IN ('web','native') AND "apple_sign_in_nonces"."expires_at" > "apple_sign_in_nonces"."created_at")
);
--> statement-breakpoint
ALTER TABLE "signup_admissions" DROP CONSTRAINT "signup_admissions_shape";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "apple_sub" text;--> statement-breakpoint
CREATE INDEX "apple_sign_in_nonces_expires_idx" ON "apple_sign_in_nonces" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_apple_sub_unique_idx" ON "accounts" USING btree ("apple_sub");--> statement-breakpoint
ALTER TABLE "signup_admissions" ADD CONSTRAINT "signup_admissions_shape" CHECK ("signup_admissions"."nonce_hash" ~ '^[0-9a-f]{64}$' AND "signup_admissions"."token_hash" ~ '^[0-9a-f]{64}$'
 AND "signup_admissions"."stage" IN ('development','dev','production') AND "signup_admissions"."flow" IN ('password','google','apple','guest')
 AND "signup_admissions"."state" IN ('reserved','verified','rejected','unknown','creating','oauth_bound','consumed')
 AND "signup_admissions"."expires_at" > "signup_admissions"."created_at"
 AND (("signup_admissions"."oauth_state_hash" IS NULL AND "signup_admissions"."oauth_pkce_hash" IS NULL) OR ("signup_admissions"."oauth_state_hash" IS NOT NULL AND "signup_admissions"."oauth_pkce_hash" IS NOT NULL AND "signup_admissions"."oauth_state_hash" ~ '^[0-9a-f]{64}$' AND "signup_admissions"."oauth_pkce_hash" ~ '^[0-9a-f]{64}$'))
 AND ("signup_admissions"."state" <> 'consumed' OR ("signup_admissions"."consumed_at" IS NOT NULL AND "signup_admissions"."creation_started_at" IS NOT NULL)));