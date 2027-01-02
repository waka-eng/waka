-- RECORD LEGAL AGREEMENT AND 18+ AGE ATTESTATION ON ACCOUNTS (2027-01-02):
-- Four nullable columns on `accounts` (`terms_version`, `privacy_version`,
-- `legal_agreed_at`, `age_attested_at`). Acquire the lock with bounded retry
-- and send all statements in one round trip.
SET LOCAL lock_timeout = '5s';
DO $$
DECLARE began timestamptz := clock_timestamp();
BEGIN
  LOOP
    BEGIN
      PERFORM set_config('lock_timeout', '200ms', true);
      LOCK TABLE accounts IN ACCESS EXCLUSIVE MODE;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() > began + interval '15 seconds' THEN RAISE; END IF;
      PERFORM pg_sleep(0.1);
    END;
  END LOOP;
  PERFORM set_config('lock_timeout', '5s', true);
END;
$$;
ALTER TABLE "accounts" ADD COLUMN "terms_version" text;
ALTER TABLE "accounts" ADD COLUMN "privacy_version" text;
ALTER TABLE "accounts" ADD COLUMN "legal_agreed_at" timestamp with time zone;
ALTER TABLE "accounts" ADD COLUMN "age_attested_at" timestamp with time zone;
