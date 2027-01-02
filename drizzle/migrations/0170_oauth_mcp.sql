-- OAUTH 2.1 FOR HOSTED REMOTE MCP AND DURABLE RATE-LIMIT TABLES (2027-01-01):
-- Dynamic Client Registration (`oauth_clients`), short-lived consent requests
-- (`oauth_auth_requests`), durable per-profile connections (`oauth_grants`),
-- single-use PKCE codes (`oauth_codes`), hashed access/rotating refresh tokens
-- (`oauth_tokens`), plus atomic Postgres rate limiters (`account_mcp_limits`,
-- `oauth_rate_limits`). Acquire referenced table locks together or retry cleanly.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE accounts, profiles IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE TABLE "account_mcp_limits" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"read_minute_started_at" timestamp with time zone NOT NULL,
	"read_minute_count" integer NOT NULL,
	"read_hour_started_at" timestamp with time zone NOT NULL,
	"read_hour_count" integer NOT NULL,
	"write_minute_started_at" timestamp with time zone NOT NULL,
	"write_minute_count" integer NOT NULL,
	"write_hour_started_at" timestamp with time zone NOT NULL,
	"write_hour_count" integer NOT NULL,
	CONSTRAINT "account_mcp_limits_counts" CHECK ("account_mcp_limits"."read_minute_count" >= 0 AND "account_mcp_limits"."read_hour_count" >= 0 AND "account_mcp_limits"."write_minute_count" >= 0 AND "account_mcp_limits"."write_hour_count" >= 0)
);
CREATE TABLE "oauth_auth_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"code_challenge_method" text DEFAULT 'S256' NOT NULL,
	"scope" text DEFAULT 'memory:read' NOT NULL,
	"resource" text NOT NULL,
	"state" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "oauth_auth_requests_shape" CHECK ("oauth_auth_requests"."code_challenge_method" = 'S256' AND char_length("oauth_auth_requests"."code_challenge") BETWEEN 43 AND 128 AND char_length("oauth_auth_requests"."redirect_uri") BETWEEN 8 AND 512 AND char_length("oauth_auth_requests"."resource") BETWEEN 8 AND 256)
);
CREATE TABLE "oauth_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_name" text NOT NULL,
	"client_host" text NOT NULL,
	"redirect_uris" text[] NOT NULL,
	"token_endpoint_auth_method" text DEFAULT 'none' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "oauth_clients_shape" CHECK (char_length(btrim("oauth_clients"."client_name")) BETWEEN 1 AND 120 AND char_length(btrim("oauth_clients"."client_host")) BETWEEN 1 AND 255 AND cardinality("oauth_clients"."redirect_uris") BETWEEN 1 AND 5 AND "oauth_clients"."token_endpoint_auth_method" IN ('none'))
);
CREATE TABLE "oauth_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"grant_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"resource" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_codes_code_hash_unique" UNIQUE("code_hash")
);
CREATE TABLE "oauth_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"client_name" text NOT NULL,
	"client_host" text NOT NULL,
	"access" text DEFAULT 'read_only' NOT NULL,
	"resource" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "oauth_grants_shape" CHECK ("oauth_grants"."access" IN ('read_only', 'read_capture') AND char_length(btrim("oauth_grants"."client_name")) BETWEEN 1 AND 120 AND char_length(btrim("oauth_grants"."client_host")) BETWEEN 1 AND 255 AND char_length("oauth_grants"."resource") BETWEEN 8 AND 256)
);
CREATE TABLE "oauth_rate_limits" (
	"bucket_key" text PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_rate_limits_counts" CHECK ("oauth_rate_limits"."count" >= 0)
);
CREATE TABLE "oauth_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"token_hash" text NOT NULL,
	"resource" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"rotated_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oauth_tokens_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "oauth_tokens_shape" CHECK ("oauth_tokens"."kind" IN ('access', 'refresh') AND char_length("oauth_tokens"."resource") BETWEEN 8 AND 256)
);
ALTER TABLE "account_mcp_limits" ADD CONSTRAINT "account_mcp_limits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_auth_requests" ADD CONSTRAINT "oauth_auth_requests_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_grant_id_oauth_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."oauth_grants"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_codes" ADD CONSTRAINT "oauth_codes_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_client_id_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_grant_id_oauth_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."oauth_grants"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "oauth_auth_requests_client_idx" ON "oauth_auth_requests" USING btree ("client_id","created_at");
CREATE INDEX "oauth_auth_requests_expires_idx" ON "oauth_auth_requests" USING btree ("expires_at");
CREATE INDEX "oauth_clients_host_created_idx" ON "oauth_clients" USING btree ("client_host","created_at");
CREATE INDEX "oauth_clients_created_idx" ON "oauth_clients" USING btree ("created_at");
CREATE INDEX "oauth_codes_expires_idx" ON "oauth_codes" USING btree ("expires_at");
CREATE INDEX "oauth_grants_profile_idx" ON "oauth_grants" USING btree ("profile_id","created_at");
CREATE INDEX "oauth_grants_client_idx" ON "oauth_grants" USING btree ("client_id");
CREATE INDEX "oauth_rate_limits_updated_idx" ON "oauth_rate_limits" USING btree ("updated_at");
CREATE INDEX "oauth_tokens_grant_idx" ON "oauth_tokens" USING btree ("grant_id","kind");
CREATE INDEX "oauth_tokens_expires_idx" ON "oauth_tokens" USING btree ("expires_at");
