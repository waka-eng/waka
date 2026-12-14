CREATE TABLE "account_passkeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" "bytea" NOT NULL,
	"sign_count" bigint DEFAULT 0 NOT NULL,
	"transports" text[] DEFAULT '{}'::text[] NOT NULL,
	"backed_up" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "account_passkeys_shape" CHECK ("account_passkeys"."credential_id" ~ '^[A-Za-z0-9_-]+$' AND length("account_passkeys"."credential_id") BETWEEN 16 AND 1366 AND "account_passkeys"."sign_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "guest_keep_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_starts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stage" text NOT NULL,
	"source_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_starts_shape" CHECK ("guest_starts"."source_hash" IS NULL OR "guest_starts"."source_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "webauthn_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"challenge_hash" text NOT NULL,
	"purpose" text NOT NULL,
	"session_id" uuid,
	"challenge" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "webauthn_challenges_shape" CHECK ("webauthn_challenges"."purpose" IN ('register','sign_in')
    AND ("webauthn_challenges"."purpose" = 'sign_in') = ("webauthn_challenges"."session_id" IS NULL)
    AND "webauthn_challenges"."challenge_hash" ~ '^[0-9a-f]{64}$' AND "webauthn_challenges"."expires_at" > "webauthn_challenges"."created_at")
);
--> statement-breakpoint
ALTER TABLE "signup_admissions" DROP CONSTRAINT "signup_admissions_shape";--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
-- AN ADDRESS ALREADY PROVEN STAYS PROVEN (coordinator, 2026-11-29): every
-- account Google has signed in counts as verified, so proving its address
-- again never drops its password. Legacy password-only accounts were never
-- proven and keep today's behaviour: the first Google sign in that proves
-- the address drops the unproven password (lib/account-reproof.ts).
UPDATE "accounts" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL AND "google_sub" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "guest_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "account_passkeys" ADD CONSTRAINT "account_passkeys_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_keep_attempts" ADD CONSTRAINT "guest_keep_attempts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webauthn_challenges" ADD CONSTRAINT "webauthn_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_passkeys_credential_unique" ON "account_passkeys" USING btree ("credential_id");--> statement-breakpoint
CREATE INDEX "account_passkeys_account_idx" ON "account_passkeys" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "guest_keep_attempts_account_idx" ON "guest_keep_attempts" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "guest_starts_stage_idx" ON "guest_starts" USING btree ("stage","created_at");--> statement-breakpoint
CREATE INDEX "guest_starts_source_idx" ON "guest_starts" USING btree ("source_hash","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "webauthn_challenges_hash_unique" ON "webauthn_challenges" USING btree ("challenge_hash");--> statement-breakpoint
CREATE INDEX "webauthn_challenges_expiry_idx" ON "webauthn_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "accounts_guest_expiry_idx" ON "accounts" USING btree ("guest_expires_at") WHERE "accounts"."guest_expires_at" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "signup_admissions" ADD CONSTRAINT "signup_admissions_shape" CHECK ("signup_admissions"."nonce_hash" ~ '^[0-9a-f]{64}$' AND "signup_admissions"."token_hash" ~ '^[0-9a-f]{64}$'
 AND "signup_admissions"."stage" IN ('development','dev','production') AND "signup_admissions"."flow" IN ('password','google','guest')
 AND "signup_admissions"."state" IN ('reserved','verified','rejected','unknown','creating','oauth_bound','consumed')
 AND "signup_admissions"."expires_at" > "signup_admissions"."created_at"
 AND (("signup_admissions"."oauth_state_hash" IS NULL AND "signup_admissions"."oauth_pkce_hash" IS NULL) OR ("signup_admissions"."oauth_state_hash" IS NOT NULL AND "signup_admissions"."oauth_pkce_hash" IS NOT NULL AND "signup_admissions"."oauth_state_hash" ~ '^[0-9a-f]{64}$' AND "signup_admissions"."oauth_pkce_hash" ~ '^[0-9a-f]{64}$'))
 AND ("signup_admissions"."state" <> 'consumed' OR ("signup_admissions"."consumed_at" IS NOT NULL AND "signup_admissions"."creation_started_at" IS NOT NULL)));