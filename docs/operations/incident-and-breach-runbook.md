# Incident and breach runbook

Concise operational playbook for security incidents and personal-data breaches
on `waka.im` (production) and `dev.waka.im` (development). Complements
[`docs/operations/production-readiness.md`](production-readiness.md) and
[`docs/operations/the-week-runbook.md`](the-week-runbook.md).

> **Legal review notice:** Statutory obligations below reflect Korean PIPA
> (Art. 34) as summarized in
> [`docs/operations/privacy-security-compliance.md`](privacy-security-compliance.md).
> Confirm exact notification templates and PIPC/KISA filing links with a
> licensed Korean privacy lawyer before a public cohort launch.

---

## 1. Roles

Assign a single **Incident Commander** as soon as an incident is declared so
containment, evidence preservation, and communications do not collide.

| Role | Responsibility | Owner |
| --- | --- | --- |
| Incident Commander | Owns triage, containment order, timeline log, and all-clear | Founder / designated operator |
| Privacy Officer (CPO) | Owns PIPA Art. 34 assessment, regulatory filing, and user notices | `[TBD — founder fills before launch]` |
| Operator | Executes AWS/SST/Neon/GitHub actions and collects non-content diagnostics | `[TBD — founder fills before launch]` |

---

## 2. Severity and the 72-hour clock

| Severity | Definition | Target containment | PIPA 72-hour clock? |
| --- | --- | --- | --- |
| **Sev-1** | Confirmed or reasonably suspected unauthorized access to or disclosure of personal data (DB leak, cross-account read, leaked `JwtSecret`/`DbConnectionUrl`, compromised admin/organizer account, or private save shown to another user) | Immediate (< 30 min) | **Yes — starts at discovery** |
| **Sev-2** | Active abuse or exploitable vulnerability without confirmed data exposure (credential stuffing, leaked cohort join link, leaked provider API key, suspicious OAuth client spam) | < 2 hours | Evaluate; escalate to Sev-1 if any exposure is plausible |
| **Sev-3** | Availability fault, queue backlog, or provider outage with no integrity or confidentiality impact | Follow `the-week-runbook.md` / `queue-recovery.md` | No |

### Korean PIPA Art. 34 statutory clock (Sev-1)

- **72 hours from awareness** to notify affected individuals when personal
  information is leaked — or when a breach is reasonably suspected.
- **72 hours from awareness** to report to **PIPC** (Personal Information
  Protection Commission) or **KISA** when any of the following applies:
  1. 1,000 or more individuals are affected;
  2. sensitive information or unique-identifier information is involved; or
  3. the breach resulted from external unauthorized intrusion (hacking,
     credential compromise, unauthorized external access).
- Keep a UTC timestamped timeline from the first alert onward; the clock runs
  from when WAKA first became aware of the breach (or reasonable suspicion),
  not from when root cause analysis finishes.

---

## 3. First 30 minutes: preserve, contain, revoke

Run these steps in order. **Never mutate production data before preserving
evidence**, and **never delete CloudWatch logs** during triage.

### 3.1 Preserve evidence

1. **Snapshot Neon immediately** before any containment write: in the Neon
   console (`us-east-1`), create an isolated point-in-time branch at the
   current timestamp (production Neon history is only **24 hours**; see
   `production-readiness.md`).
2. Record the exact UTC start/end window and AWS request IDs for CloudWatch
   logs (30-day retention; no save text by design).
3. Record the deployed Git SHA (`waka.im` / GitHub Actions `Deploy production`
   run ID).

### 3.2 Close entry doors

- **Stop all new sign-ups:** ensure GitHub Actions variable
  `WAKA_SIGNUP_ADMISSION` is unset or `closed` for production and re-run
  **Deploy production** (missing/invalid production values default to
  `closed` in `sst.config.ts`).
- **Close cohort features (if private cohort data was exposed):** set
  `WAKA_COHORTS_PRODUCTION=0` in GitHub Actions variables and re-run
  **Deploy production**. Every person keeps their own saves and can still
  leave or remove a placement (`the-week-runbook.md`).
- **Close a leaked cohort join link only:** if `WAKA_ADMIN_HUB_PRODUCTION=1`
  is active, click **링크 닫기** beside the join link in `/cohort-console`
  (no deploy needed; existing members stay unaffected).
- **Disable admin routes:** set `WAKA_ADMIN_HUB_PRODUCTION=0` (or remove the
  compromised email from `WAKA_ADMIN_EMAILS_PRODUCTION`) and re-run
  **Deploy production**.

### 3.3 Revoke compromised credentials in Postgres

Verify the target database host before running any SQL (never trust a local
`.env` default). Use bounded timeouts on every statement.

**Single compromised account** (replace `<account_uuid>`):

```sql
BEGIN;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '2s';

WITH target_profiles AS (
  SELECT id FROM profiles WHERE account_id = '<account_uuid>'
)
DELETE FROM sessions
WHERE profile_id IN (SELECT id FROM target_profiles);

WITH target_profiles AS (
  SELECT id FROM profiles WHERE account_id = '<account_uuid>'
), revoked_grants AS (
  UPDATE oauth_grants
  SET revoked_at = NOW()
  WHERE profile_id IN (SELECT id FROM target_profiles)
    AND revoked_at IS NULL
  RETURNING id
)
UPDATE oauth_tokens
SET revoked_at = NOW()
WHERE grant_id IN (SELECT id FROM revoked_grants)
  AND revoked_at IS NULL;

DELETE FROM oauth_codes
WHERE grant_id IN (
  SELECT g.id FROM oauth_grants g
  JOIN profiles p ON p.id = g.profile_id
  WHERE p.account_id = '<account_uuid>'
);

UPDATE keeper_keys
SET revoked_at = NOW()
WHERE profile_id IN (SELECT id FROM profiles WHERE account_id = '<account_uuid>')
  AND revoked_at IS NULL;

UPDATE agent_keys
SET revoked_at = NOW()
WHERE profile_id IN (SELECT id FROM profiles WHERE account_id = '<account_uuid>')
  AND revoked_at IS NULL;

DELETE FROM cli_login_codes
WHERE profile_id IN (SELECT id FROM profiles WHERE account_id = '<account_uuid>');

DELETE FROM mobile_login_codes
WHERE profile_id IN (SELECT id FROM profiles WHERE account_id = '<account_uuid>');

COMMIT;
```

**Global emergency revocation (Sev-1 credential/signing-key compromise):**

```sql
BEGIN;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

DELETE FROM sessions;
UPDATE oauth_grants SET revoked_at = NOW() WHERE revoked_at IS NULL;
UPDATE oauth_tokens SET revoked_at = NOW() WHERE revoked_at IS NULL;
DELETE FROM oauth_codes;
UPDATE keeper_keys SET revoked_at = NOW() WHERE revoked_at IS NULL;
UPDATE agent_keys SET revoked_at = NOW() WHERE revoked_at IS NULL;
DELETE FROM cli_login_codes;
DELETE FROM mobile_login_codes;

COMMIT;
```

### 3.4 Rotate secrets and redeploy

Rotate every secret that was exposed or may have been accessed, then re-run
**Deploy production** (or **Deploy dev** for `development`) so Lambdas pick
up the new secret values immediately:

```bash
# Always verify --stage explicitly (production or development)
pnpm sst secret set JwtSecret "<new-32+-byte-random-hex>" --stage production
pnpm sst secret set SessionSecret "<new-32+-byte-random-hex>" --stage production
```

Notes on specific SST secrets (`sst.config.ts`):

- **`JwtSecret`**: signs JWT session tokens, OAuth state / legal-consent
  cookies, and `login_failures` HMAC keys. Rotating it immediately
  invalidates all outstanding JWTs and in-flight OAuth handshakes.
- **`SessionSecret`**: signs cookie sessions; rotate alongside `JwtSecret`
  for any auth compromise.
- **`DbConnectionUrl`**: rotate the Postgres role password in Neon first,
  then update `DbConnectionUrl` via `sst secret set` and redeploy.
- **External provider secrets** (rotate in the provider's console first,
  then update via `sst secret set` and redeploy): `GoogleClientSecret`,
  `OpenAiApiKey`, `OpenRouterApiKey`, `AnthropicApiKey`, `GeminiApiKey`,
  `TurnstileSecret`, `TiroApiKey`, `ApnsKeyP8`, `FcmServiceAccountJson`.

---

## 4. Notify affected people (within 72 hours)

### 4.1 Identifying who to contact

- For a cohort incident, use the cohort organizer's participant roster /
  program channel.
- For account-level notifications, run a read-only query that returns **only**
  account IDs and emails for the confirmed affected scope (never select
  `inspirations`, `attachments`, `signals`, `principles`, or `conversations`):

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '1s';

SELECT id, email
FROM accounts
WHERE guest_expires_at IS NULL
  AND id = ANY(ARRAY['<affected_account_uuid>']::uuid[]);

COMMIT;
```

### 4.2 What every breach notice must include

1. **What happened and when** (plain summary + UTC/KST dates of the incident
   and discovery).
2. **Which categories of data were affected** (be exact — e.g., email address,
   save text, attachment metadata; do not overstate or downplay).
3. **What WAKA has already done** (containment, credential revocation, key
   rotation, bug fix).
4. **What the person should do** (change their password on any other service
   where they reused it; review connected MCP apps in Settings; export or
   erase their account if they wish).
5. **How to reach WAKA's Privacy Officer** (`team@waka.im` / named CPO once
   confirmed) for questions or rights requests.

If full facts are not yet complete at hour 48, send an initial notice within
the 72-hour window with what is confirmed and follow up with a second notice
once investigation concludes.

---

## 5. Staff access and privacy rule

This written rule governs everyone who can administer WAKA infrastructure
(closing the staff-access half of gap G9 in `privacy-security-compliance.md`):

1. **Authorized holders:** Only named operators approved by the founder may
   hold the production `DbConnectionUrl`, AWS console / IAM credentials,
   GitHub `production` environment approval rights, or appear in
   `WAKA_ADMIN_EMAILS_PRODUCTION`. MFA is mandatory on AWS, Neon, GitHub,
   Google Workspace, and all AI provider consoles.
2. **No reading personal content:** Private saves (`inspirations`), uploaded
   files (`attachments`, S3 objects), reflections, chats (`conversations`),
   and derived memory (`signals`, `principles`, `top_of_minds`) are **never**
   opened directly in Postgres or S3 to debug product issues or answer
   support requests. Diagnostics use aggregate counts, fault codes, or the
   user's own screen with their consent.
3. **No unmanaged local production dumps:** Do not keep ad-hoc `pg_dump`
   exports of production on developer laptops. Any temporary backup created
   for a migration or recovery test must be encrypted, scope-limited, and
   deleted as soon as verification completes.
4. **Break-glass access log:** If Sev-1 containment or a legally required
   investigation requires inspecting a non-aggregate record directly, the
   operator must record in an access log held by the Privacy Officer:
   - UTC timestamp and duration;
   - operator name and approver;
   - incident reference and specific reason;
   - exact tables / S3 prefixes touched; and
   - confirmation that any local query output was deleted immediately after.

---

## 6. Post-incident closeout (within 5 business days)

- Write a short postmortem recording timeline, root cause, blast radius,
  detection gap, and permanent fix (PR link + regression test).
- Confirm any temporary containment switches (`WAKA_SIGNUP_ADMISSION`,
  `WAKA_COHORTS_PRODUCTION`) are intentionally set before reopening.
- Update this runbook if any command, secret name, or table name drifted.
