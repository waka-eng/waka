-- UNIVERSAL PER-ACCOUNT MONTHLY MODEL SPEND & ACTION RATE LIMITS (2027-01-02):
-- Adds `account_model_spend` (universal US$10/month UTC spend ledger) and
-- `account_action_limits` (durable cross-container rate limits for expensive
-- account actions). Acquire referenced `accounts` lock with bounded retry.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
CREATE TABLE "account_action_limits" (
	"account_id" uuid NOT NULL,
	"action" text NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"window_count" integer DEFAULT 0 NOT NULL,
	"day_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "account_action_limits_pk" PRIMARY KEY("account_id","action"),
	CONSTRAINT "account_action_limits_counts" CHECK ("account_action_limits"."window_count" >= 0 AND "account_action_limits"."day_count" >= 0 AND char_length(btrim("account_action_limits"."action")) BETWEEN 1 AND 64)
);
CREATE TABLE "account_model_spend" (
	"account_id" uuid NOT NULL,
	"month" date NOT NULL,
	"micros" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_model_spend_pk" PRIMARY KEY("account_id","month"),
	CONSTRAINT "account_model_spend_micros" CHECK ("account_model_spend"."micros" >= 0)
);
ALTER TABLE "account_action_limits" ADD CONSTRAINT "account_action_limits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "account_model_spend" ADD CONSTRAINT "account_model_spend_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
