# Production Embedding2 cutover runbook

Who this is for: a person with production AWS access (the founder or agikee).
Nobody without that access can run it, and no agent runs it.

What it fixes: production profiles that existed before Embedding2 still have
`active_space = gemini-embedding-001`. Native `gemini-embedding-001` dispatch
was retired on Nov 18 (1a74ead0). Those profiles therefore get no signals,
readings or principles: their derivation jobs wait (`EmbeddingPolicyWait`)
until the profile is enrolled in Embedding2 with policy
`embedding2.dev-candidates.v1`. New production signups are already enrolled at
creation (see the flag check in step 9).

The migration is four steps per account, always in this order:

| Step | Tool | Writes? | Spends? |
| --- | --- | --- | --- |
| D0 | `shadow_operator.py --mode D0` | No (read only counts) | No |
| D1 | `shadow_operator.py --mode D1_prepare`, then `--mode D1` | Metadata, then Embedding2 vectors and attempt ledger | **Yes**, OpenRouter |
| C0 | `coverage_operator.py` | No (read only coverage) | No |
| C1 | `cutover_operator.py` | Activates the profiles, atomically | No |

Each manifest covers **one account** and at most 32 of its profiles. Most
accounts have one human profile, so plan one small manifest set per account.

## Data and spend notice (read before you start)

D1 sends existing users' saved words to OpenRouter's Embedding2 endpoint:
`google/gemini-embedding-2`, pinned to Google AI Studio, fallback off. That is
the same provider and endpoint new signups already use. For each cell it sends
the save's text, its kind, answered reflection questions and answers, and
attachment-derived text (link page bodies, image descriptions, transcripts),
or the signal statement. Google AI Studio's published terms (as recorded in the
cutover review): 55-day retention, no prompt training, not zero data retention.
The tool prints this notice and the worker's OpenRouter privacy flags
(`data_collection`, `require_zdr`) before every production D1 and waits for you
to type a confirmation. Production D1 refuses unless the production worker's
`WAKA_OPENROUTER_DATA_COLLECTION` is `deny`. If it is not, stop: changing it
is a reviewed deployment change, not something to work around here.

Spend: the D1 manifest's `maxFormattedInputBytes` is a durable, manifest-wide
cap enforced in the database ledger across restarts. A token is at least one
byte, so bytes bound tokens. You type today's verified price and a USD cap; the
tool refuses unless `maxFormattedInputBytes / 1e6 × price ≤ cap` and
`operationalAllowanceUsd ≤ cap`. The cap is per manifest; the total for the
migration is the sum over manifests. It is not an invoice. After C1, ordinary
metered indexing and derivation resumes for those profiles under the existing
count limits (recall 10/min and 60/h, chat 20/h, 60 queue starts/h per
account). Those calls are not covered by the D1 cap.

## 0. Prerequisites

- **Source.** A reviewed commit of this branch, merged or at least reviewed by
  agikee, with step 1 done. Every bundle and wrapper is hash-pinned: you will
  pass their SHA256s on every command.
- **AWS.** Account `182498323408`. AWS CloudShell, signed in with a role that
  can do, in **us-west-2**:
  - `sts:GetCallerIdentity`
  - `lambda:GetFunctionConfiguration` on
    `waka-production-BackgroundWorkerFunction-bantheuk`. This returns the full
    environment to the CLI process, including the DB URL and the OpenRouter
    key. The tool narrows what it prints, not what AWS returns. Use the
    narrowest role you have; the `CompareKnownRuntimeBindingsPrivately`
    statement in `docs/reviews/production-binding-read-access.example.json`
    is the shape needed.
  - `lambda:InvokeFunction` on that worker, only if you ever run `R1_signal`.
- **CloudShell regions.** D0/D1 refuse unless the shell's `AWS_REGION` and
  `AWS_DEFAULT_REGION` are both `us-west-2`. C0/C1 refuse unless both are
  `us-east-1` (next to the Neon DB); they still read the worker configuration
  from us-west-2 explicitly. Open CloudShell in the region the step needs.
  Do not export fake region variables.
- **Node 20** in CloudShell (`node --version` must print `v20.x.y`), and
  `python3`.
- **OpenRouter.** The tool uses the production worker's own
  `OPENROUTER_API_KEY`. Before D1, check that key's credit limit and the
  account balance in the OpenRouter dashboard, and check the current price of
  `google/gemini-embedding-2`. Setting a per-key credit limit there is the only
  hard provider-side stop.
- **Read-only SQL access** to the production database (Neon console SQL editor
  with a read-only role is fine) for choosing profiles and filling manifests.
  All SQL in this runbook is `SELECT` only.
- **One CloudShell session per manifest.** Once markers live in `/tmp` and
  CloudShell does not keep `/tmp` across sessions. Keep every receipt you get
  (append stdout to `~/receipts/`). Losing a marker or a receipt never makes a
  rerun safe.
- **The one rule that overrides everything below:** if a command's output has
  `"childStarted":true`, `"writeOrDispatchOutcomeMayBeUnknown":true`,
  `"sqlMayHaveStarted":true` or `"outcome":"unknown"` and is not a success,
  do **not** run that step again. Follow its `recovery` field and the recovery
  table. Only refusals that never started the child are safe to fix and redo.

## 1. Pin the production identity (one reviewed commit)

Production refuses with `production_unpinned` until its DB fingerprint is
pinned in source. All targets live in one table,
`tools/embeddings/operator-targets.json`. The Node bundles include it, and the
Python wrappers load it through `operator_common.py`, each file pinned by
SHA256 in the next. Do this once:

1. Confirm the worker name is still current:
   `aws lambda list-functions --region us-west-2 --query "Functions[?starts_with(FunctionName,'waka-production-BackgroundWorkerFunction')].FunctionName"`.
   If it is not `waka-production-BackgroundWorkerFunction-bantheuk`, change
   `worker` in the `production` entry of the table in the same reviewed commit.
2. Compute the fingerprint **from an independent source**: copy the pooled
   (`-pooler`) production connection string from the Neon console and hash it
   without printing it: `read -rs U; printf %s "$U" | sha256sum; unset U`.
3. Compute the same hash from the worker configuration and check they match:
   `aws lambda get-function-configuration --region us-west-2 --function-name waka-production-BackgroundWorkerFunction-bantheuk --query Environment.Variables.DB_CONNECTION_URL --output text | tr -d '\n' | sha256sum`.
   If they differ, stop: the deployed worker does not point where you think.
4. Put that hex value in `dbSha256` of the `production` entry in
   `tools/embeddings/operator-targets.json` (keep it one line, no newline at
   the end). Then run `python3 tools/embeddings/sync_pins.py`, which rewrites
   `TARGETS_SHA` in `operator_common.py` and `COMMON_SHA` in the three
   wrappers. `python3 tools/embeddings/sync_pins.py --check` must print
   `pins current`.
5. agikee reviews that commit. Run the operator tests (see "Tests" below).

The identity you will type on every production command is:

```
production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
```

## 2. Build the bundles (offline, on a trusted machine)

At the reviewed commit, clean worktree, after `pnpm install --frozen-lockfile`:

```sh
node tools/embeddings/build-shadow-operator.mjs   /tmp/waka-embedding-2-20261114/prod-$(date +%Y%m%d)
node tools/embeddings/build-coverage-operator.mjs /tmp/waka-embedding-2-20261115/c0/prod-$(date +%Y%m%d)
node tools/embeddings/build-cutover-operator.mjs  /tmp/waka-embedding-2-20261115/c1-implementation-r0/prod-$(date +%Y%m%d)
sha256sum tools/embeddings/shadow_operator.py tools/embeddings/coverage_operator.py tools/embeddings/cutover_operator.py
```

Each builder prints `{"bundleSha256":…,"executed":false}` and writes a
`build-inputs-*.json` with `sourceWorktreeDirty`, which must be `false`.
Record the three bundle SHAs and three wrapper SHAs; a reviewer checks them.
Upload the three `.mjs` bundles, the three `*_operator.py` wrappers,
`operator_common.py` and `operator-targets.json` to one CloudShell folder
(`~/waka-op/`) and re-run `sha256sum` there. They must match. A wrapper whose
shared files differ refuses with `common_guard` or `targets_guard`. Each
wrapper re-reads the bundle immediately before running it and executes a
private copy of exactly the verified bytes.

Generate a fresh UUID for every invocation: `python3 -c 'import uuid;print(uuid.uuid4())'`.

## 3. Pick the batch (read only)

How many existing profiles still need the cutover:

```sql
SELECT count(*) AS waiting_profiles, count(DISTINCT p.account_id) AS accounts
FROM profiles p LEFT JOIN profile_embedding_indexes e ON e.profile_id = p.id
WHERE p.type IN ('human','agent')
  AND (e.profile_id IS NULL OR e.active_space = 'gemini-embedding-001');
```

Choose the accounts, smallest first, and start with your own account as the
first canary. For one account, list its profiles and the values every manifest
needs:

```sql
SELECT p.account_id, p.id, p.type::text AS profile_type,
  coalesce(e.active_epoch,0)::text AS epoch, e.profile_id IS NOT NULL AS control_present,
  e.building_space, e.building_threshold_policy, e.cutover_covered_version::text AS covered,
  g.revision::text AS generation,
  (SELECT count(*) FROM inspirations i WHERE i.profile_id = p.id) AS saves,
  (SELECT count(*) FROM signals s WHERE s.profile_id = p.id) AS signals
FROM profiles p
LEFT JOIN profile_embedding_indexes e ON e.profile_id = p.id
LEFT JOIN generation_revisions g ON g.profile_id = p.id
WHERE p.account_id = '<ACCOUNT_UUID>' AND p.type IN ('human','agent')
  AND (e.profile_id IS NULL OR e.active_space = 'gemini-embedding-001')
ORDER BY p.id;
```

Profiles with `saves = 0` and `signals = 0` skip D0/D1/C0: they go straight to
a C1 `"mode":"empty"` manifest (step 7). The rest take the full path.

## Manifest files

Every manifest is one line of compact JSON with keys **in exactly the order
shown**, mode `0600`, no trailing newline. Write it with:

```sh
python3 -c 'import json,sys;sys.stdout.write(json.dumps(json.loads(sys.stdin.read()),ensure_ascii=False,separators=(",",":")))' < draft.json > m.json
chmod 600 m.json; sha256sum m.json
```

A wrong key order or extra field refuses before any SQL (`canonical_json_required`,
`schema_preflight` or child `identity`), so a mistake is safe, just annoying.
`expiresAt` must be in the future: at most 6 hours ahead for production D0/D1
manifests, 2 hours for C1, 24 hours for C0. If you wait at a confirmation
prompt until the manifest has under 20 seconds left (6 seconds for C1), the
tool refuses before the child starts.

## 4. D0: count what D1 would read (read only, us-west-2 shell)

`d0.json` (also used for D1, so set D1's caps now):

```json
{"version":"embedding2-shadow-v1","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","epoch":"0"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO, at most 6h ahead>","maxInventoryCells":200,"maxCellsPerInvocation":20,"maxRequests":200,"maxFormattedInputBytes":2000000,"maxDurationMs":60000,"operationalAllowanceUsd":1}
```

```sh
python3 ~/waka-op/shadow_operator.py --execute-reviewed \
  --bundle ~/waka-op/shadow-index-<BUNDLE_SHA>.mjs --manifest m.json --mode D0 \
  --invocation <NEW_UUID> --approved-bundle-sha <BUNDLE_SHA> \
  --approved-manifest-sha <MANIFEST_SHA> --approved-operator-sha <WRAPPER_SHA> \
  --target production \
  --expect-identity production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
```

Prints one JSON line. Success: `"receipt":{"passed":true,…,"receipt":{"mode":"D0","counts":{…}}}`
with counts of saves, signals, public saves, text bytes, native and Embedding2
vectors, pending cells and unknown attempts. No words, IDs or vectors.
Use the counts to size the D1 caps: cells ≈ saves + public saves + signals;
bytes ≈ the three byte totals plus a few percent for prefixes. If
`unknown_attempts` is not 0, stop and get a review. D0 is read only: if it
fails, it is safe to run D0 again with a new invocation UUID.

## 5. D1: prepare, then the paid backfill (us-west-2 shell)

D1 uses the same manifest as D0 (its caps are part of its hash). If the D0
counts show your caps are wrong, write a new manifest and run D0 again.

**5a. D1_prepare** (metadata only, no provider call). Same command with
`--mode D1_prepare` and a new invocation UUID. It prints a production notice on
stderr and asks you to type `D1_prepare production <first 12 of MANIFEST_SHA>`.
Success: `"mode":"D1_prepare","inventoryCells":"…","newCells":…,"providerCalls":0`.
If D1_prepare fails after its child started, run D0 to inspect before anything
else. D1_prepare only adds missing rows and keeps existing work versions, so
running it again on the same manifest with a new UUID is safe once D0 looks
right.

**5b. D1** (paid). Same command with `--mode D1`, a new invocation UUID, and
your caps:

```sh
  --max-profiles 1 --max-cells 20 --max-spend-usd 1 --price-usd-per-million <TODAY'S PRICE>
```

Before anything is sent, it prints the attested identity, the cell/request/byte
caps, the worst-case spend, the data notice and the worker's privacy flags, and
asks you to type `D1 production <first 12 of MANIFEST_SHA>`. Each invocation
embeds at most `maxCellsPerInvocation` cells within about a minute.

Success: `"mode":"D1","completedCells":N,"generatedThisInvocation":N,"ledger":{"requests":"…","bytes":"…","unresolved":"0"}`
with `"passed":true`.

Only after a **successful** invocation with `unresolved` `"0"`, repeat 5b with
a new invocation UUID (and a new confirmation) until `completedCells` is 0.
The ledger caps hold across all those invocations. After **any** other D1
output (a refusal after `childStarted`, a timeout, a nonzero `unresolved`,
`once`/`already_attempted`): do not run D1 again. Run C0 (step 6) with
`reconcileManifestHash` set to this D1 manifest. Continue D1 only if
`unresolvedAttempts.total` is 0; otherwise the attempt needs a separate
reviewed recovery. D1 never retries automatically.

`R1_signal` in production renews one known-failed signal's work metadata and
sends **no** worker wake (the production wake would drain every account's
backlog). The signal is embedded on the next ordinary worker event: one
embedding call of at most 48,000 input bytes plus its ordinary derivation,
under the existing count limits and outside any D1 cap. It asks its own typed
confirmation.

## 6. C0: verify coverage (read only, us-east-1 shell)

`c0.json`:

```json
{"version":"embedding-coverage-v1","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","epoch":"0","activeSpace":"gemini-embedding-001","activePolicy":"gemini-embedding-001.thresholds.v1","buildingSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","buildingPolicy":"embedding2.unvalidated"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO>","maxCells":1000,"maxBytes":8388608,"maxStatements":4096,"maxDurationMs":60000,"maxLedgerAttempts":1000}
```

Add `"reconcileManifestHash":"<D1 MANIFEST_SHA>"` before `maxLedgerAttempts`
to also get that manifest's attempt totals.

```sh
python3 ~/waka-op/coverage_operator.py --execute-reviewed \
  --bundle ~/waka-op/coverage-index-<C0_SHA>.mjs --manifest c0.json \
  --invocation <NEW_UUID> --approved-bundle-sha <C0_SHA> \
  --approved-manifest-sha <MANIFEST_SHA> --approved-operator-sha <WRAPPER_SHA> \
  --target production \
  --expect-identity production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
```

Success looks like `"report":{"complete":true,…,"unresolvedAttempts":{"total":0,"resolutionRequired":false}}`.
It also writes `/tmp/waka-embedding-coverage-<MANIFEST_SHA>-<UUID>.private.json`
(0600) with each profile's `epoch`, `generationRevision` and
`maxRequestedVersion`. You need those for C1. `complete:false` names which
count is nonzero (for example `missingVector`): run more D1, then C0 again.
C0 is a snapshot, not a certificate; C1 re-verifies under its own locks.

## 7. C1: activate (us-east-1 shell)

`c1.json`, one entry per profile, **sorted by id**:

```json
{"version":"embedding-cutover-v1","mode":"covered","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","profileType":"human","epoch":"0","generation":"<generationRevision>","frontier":"<maxRequestedVersion>","controlPresent":true,"coveredVersion":null,"buildingSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","buildingPolicy":"embedding2.unvalidated"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","thresholdPolicy":"embedding2.dev-candidates.v1","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO, at most 2h ahead>","maxCells":1000,"maxBytes":8388608,"maxStatements":4096,"maxDurationMs":5000,"maxLedgerAttempts":1000}
```

`epoch`, `generation`, `frontier` come from the C0 private file;
`controlPresent`, `coveredVersion` (`cutover_covered_version`, usually null)
and building fields from the step 3 query, re-run just before C1. For an
**empty** profile use `"mode":"empty"`, `"frontier":"0"`, `"maxCells":1` and
that profile's actual `controlPresent`/`generation` (a profile with no control
row needs `"epoch":"0"`, `"coveredVersion":null`, building fields null).
Do not mix covered and empty profiles in one manifest.

```sh
python3 ~/waka-op/cutover_operator.py --execute-reviewed \
  --bundle ~/waka-op/cutover-index-<C1_SHA>.mjs --operation c1.json \
  --invocation <NEW_UUID> --approved-bundle-sha <C1_SHA> \
  --approved-operation-sha <OPERATION_SHA> --approved-operator-sha <WRAPPER_SHA> \
  --target production \
  --expect-identity production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
```

It validates the operation, attests the worker and DB, prints a production
notice and asks you to type `C1 production <first 12 of OPERATION_SHA>`, then
runs one transaction capped at 5 s (PG17 `transaction_timeout`) inside a 6 s
child. Success: `"passed":true,"mode":"C1","outcome":"activated","profiles":N`.
One C1 operation runs **once**: its once marker is keyed by the operation hash.
If C1 prints anything other than success **and** `"sqlMayHaveStarted":true`
(including `deadline`, `child_unknown`, a timeout or a missing receipt), the
activation may have committed. Never run C1 again; reconcile (recovery table).
Only a refusal with `"sqlMayHaveStarted":false` (`"outcome":"not_started"`)
means nothing ran; fix the cause and run it again.

## 8. Verify afterwards (read only)

```sql
SELECT count(*) FROM profile_embedding_indexes
WHERE active_space = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw'
  AND active_threshold_policy = 'embedding2.dev-candidates.v1';
```

Re-run the step 3 count: `waiting_profiles` should drop by the profiles you
activated. For one activated profile, its waiting derivation jobs are pending
rows that become runnable on the next ordinary worker event (any new enqueue,
or the scheduled safety net). Nothing in this tooling wakes the worker after
C1. Check they drain:

```sql
SELECT type, status, count(*) FROM background_jobs
WHERE profile_id = '<PROFILE_UUID>' AND created_at > now() - interval '30 days'
GROUP BY 1,2 ORDER BY 1,2;
```

Then open the app as that user (or check `waka_list_signals`) after the worker
has run: new signals and readings should appear.

## 9. Is new-signup enrollment actually on in production?

Source: `sst.config.ts` sets `WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: "1"` on
the production API on both `main` and `dev` (since #559), and the production
release audit requires API `=1` and the flag absent on the workers. Check the
**deployed** value; source is not deployment:

```sh
aws lambda list-functions --region us-west-2 --query "Functions[?starts_with(FunctionName,'waka-production-ApiFunction')].FunctionName"
aws lambda get-function-configuration --region us-west-2 --function-name <API NAME> \
  --query 'Environment.Variables.WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2' --output text
```

It must print `1`. Then confirm in data that recent signups were enrolled:

```sql
SELECT count(*) FILTER (WHERE e.active_space = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw') AS enrolled,
       count(*) AS created
FROM profiles p LEFT JOIN profile_embedding_indexes e ON e.profile_id = p.id
WHERE p.type = 'human' AND p.created_at > now() - interval '7 days';
```

`enrolled` should equal `created`. If not, those profiles were created by a
path the helper does not cover or before the flag deployed, and they need this
runbook too.

## Stopping and resuming

- You can stop between any two commands. Nothing chains automatically.
- Resume D1 with the **same manifest** and a **new invocation UUID** only when
  the last D1 invocation succeeded with `unresolved` `"0"`, or a C0 with
  `reconcileManifestHash` shows `unresolvedAttempts.total` 0. Its ledger caps
  continue. A new manifest starts a new cap.
- A confirmation answer other than the exact phrase, or no interactive
  terminal, refuses before the child starts (`sqlMayHaveStarted:false`, no
  `childStarted`). Nothing was written; run the same command again (D0/D1:
  with a new UUID).
- If a manifest expires, write a new one (new hash, new caps). Run C0 first if
  the old one ever had a failed D1 invocation.
- C1 cannot be resumed or rerun. After any uncertain C1, reconcile (below).

## Recovery truth table

"Before the child" means the output has no `childStarted` and (for C1)
`"sqlMayHaveStarted":false`. Those are safe to fix and redo. Everything else
is the second half of the table.

| What you see | What it means | What to do |
| --- | --- | --- |
| `production_unpinned` | Step 1 not done in this source | Do step 1, review, rebuild |
| `common_guard`, `targets_guard`, `source_guard` | Uploaded files do not match the reviewed hashes | Re-upload the reviewed files; recheck `sha256sum` |
| `production_identity` / `target_identity` | Typed identity is not the exact pinned string | Retype it; if the worker changed, step 1 again |
| `pin_collision`, `pinned_fingerprint_guard`, `manifest`, `operation` | Manifest carries another target's fingerprint | Fix the manifest |
| `production_expiry`, `expiry`, `approval_expired` (before the child) | Manifest too long or expired | New manifest |
| `native_region` / `native_region_guard` | Shell is in the wrong region | Open CloudShell in us-west-2 (D0/D1) or us-east-1 (C0/C1) |
| `account`, `runtime`, `identity_guard`, `independent_fingerprint`, `topology` | AWS session or worker is not the reviewed production target | Stop. Check the AWS account, role and worker; do not substitute values |
| `production_data_collection_must_deny` | Worker does not deny OpenRouter data collection | Stop; reviewed config change first |
| `confirmation_required` | Not an interactive terminal | Run it interactively in CloudShell |
| `confirmation_refused` | Phrase did not match | Run the same command again and type the phrase shown |
| `production_caps_required`, `caps_incomplete`, `caps_invalid` | D1 caps missing or out of range | Pass all four caps |
| `manifest_exceeds_cap`, `spend_exceeds_cap` | Manifest asks for more than your caps | Lower the manifest, or raise the cap knowingly |
| `once` / `already_attempted` on D0 or C0 | That read invocation already ran | New invocation UUID |
| `once` / `already_attempted` on D1 | That paid invocation already ran, outcome possibly unknown | Do not rerun. C0 with `reconcileManifestHash`; continue only at `unresolvedAttempts.total` 0 |
| `once` on C1 | That operation already ran | Never rerun. Reconcile (last row) |
| D0 or C0 failed after `childStarted` | Read only; nothing written | Run it again with a new invocation UUID |
| D1_prepare failed after `childStarted` | Metadata may be partly or fully written | Run D0; then D1_prepare again on the same manifest |
| D1 failed after `childStarted`, any timeout, or `unresolved` > 0 | A paid attempt's outcome may be unknown | Stop. C0 with `reconcileManifestHash`; any reserved/received/unknown attempt needs a separate reviewed recovery. Never rerun D1 to "fix" it |
| D1 definite HTTP failure on one signal | Known failed attempt | `R1_signal` manifest (adds `signalRecovery`), reviewed; own confirmation; no wake in production |
| R1_signal failed after `childStarted` | Metadata may be renewed | Do not rerun. Run C0 and inspect that signal's work before any further step |
| C0 `complete:false` | Some cell lacks a current vector | More D1 (if its last run succeeded), then C0 again |
| C0 `unresolvedAttempts.total > 0` | An attempt is still reserved/received/unknown | Do not C1. Get the attempt reviewed |
| C1 refused with `"sqlMayHaveStarted":false` | Nothing ran | Fix the cause. If the cause is staleness, refresh C0 and write a new C1 operation |
| C1 anything else: `deadline`, `child_unknown`, `childExit` nonzero, `busy`/`stale`/`coverage` after the child started, timeout, missing receipt | The commit may or may not have happened | **Never rerun C1.** Run an `embedding-cutover-read-v1` operation for the unchanged intent: `after` = activated; `before_or_in_flight` = not visible yet, read again later; `hold` = mixed, stop and review. Only after a reconcile says `before_or_in_flight` on a later read and the original can no longer be running may a **new** C1 operation (fresh C0, new hash) be prepared, with review |

A read operation looks like
`{"version":"embedding-cutover-read-v1","intent":<unchanged c1.json>,"intentSha256":"<sha256 of c1.json>","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<new ISO>","maxDurationMs":5000}`
and runs with the same `cutover_operator.py` command and a new `--operation`.
It is read only and asks no confirmation.

## Tests

Hermetic, no AWS, DB, or provider keys:

```sh
python3 tools/embeddings/sync_pins.py --check
python3 -m unittest tools/embeddings/test_operator.py tools/embeddings/test_coverage_operator.py tools/embeddings/test_cutover_operator.py
pnpm --filter @waka/api exec vitest run --config vitest.unit.config.ts --maxWorkers=3 \
  src/lib/embedding-coverage-cli.test.ts src/lib/embedding-cutover-cli.test.ts \
  src/lib/embedding-operator-cli.test.ts src/lib/embedding-operator-targets.test.ts
```

PG17 proof against a disposable local cluster (`initdb` in a temp directory,
database name containing `test`), never a shared DB:

```sh
DB_CONNECTION_URL=postgres://<user>@127.0.0.1:<port>/waka_c1_test WAKA_C1_LOCAL_DISPOSABLE_DIR=<that data dir> \
  pnpm --filter @waka/api exec vitest run --config vitest.cutover17.config.ts
```
