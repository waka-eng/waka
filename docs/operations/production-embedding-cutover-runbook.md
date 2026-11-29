# Production Embedding2 cutover runbook

Who this is for: a person with production AWS access (the founder or agikee).
Nobody without that access can run it, and no agent runs it.

What it fixes: production profiles that existed before Embedding2 still have
`active_space = gemini-embedding-001`. Native `gemini-embedding-001` dispatch
was retired on Nov 18 (1a74ead0). Those profiles therefore get no signals,
readings or principles: their derivation jobs wait (`EmbeddingPolicyWait`)
until the profile is enrolled in Embedding2 with policy
`embedding2.dev-candidates.v1`. New production signups are already enrolled at
creation (see the flag check in step 10).

The migration is four steps per account, always in this order:

| Step | Tool | Shell region | Writes? | Spends? |
| --- | --- | --- | --- | --- |
| D0 | `shadow_operator.py --mode D0` | us-west-2 | No (read only counts) | No |
| D1 | `shadow_operator.py --mode D1_prepare`, then `--mode D1` | us-west-2 | Metadata, then Embedding2 vectors and attempt ledger | **Yes**, OpenRouter |
| C0 | `coverage_operator.py` | us-east-1 | No (read only coverage) | No |
| C1 | `cutover_operator.py` | us-east-1 | Activates the profiles, atomically | No |

Each manifest covers **one account** and at most 32 of its profiles. Most
accounts have one human profile, so plan one small manifest set per account.

## The rule that overrides every step below

If a command's output is not a success and has `"childStarted":true`,
`"writeOrDispatchOutcomeMayBeUnknown":true` or `"outcome":"unknown"`, do
**not** run that step again. Do what its `recovery` field says, using the
recovery table at the end. Only refusals that never started the child, or a C1
output that says `"writeOrDispatchOutcomeMayBeUnknown":false`, are safe to fix
and redo.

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
tool (and the hashed child again) refuses unless
`maxFormattedInputBytes / 1e6 × price ≤ cap` and `operationalAllowanceUsd ≤ cap`.
The cap is per manifest; the total for the migration is the sum over manifests,
including any retry manifests (step 7). It is not an invoice. After C1,
ordinary metered indexing and derivation resumes for those profiles under the
existing count limits (recall 10/min and 60/h, chat 20/h, 60 queue starts/h
per account). Those calls are not covered by the D1 cap.

## 0. Prerequisites

- **Source.** A reviewed commit of this branch, merged or at least reviewed by
  agikee, with step 1 done. Every bundle, wrapper and shared file is
  hash-pinned.
- **AWS.** Account `182498323408`, AWS CloudShell, with a role allowed to:
  - `sts:GetCallerIdentity`;
  - `lambda:GetFunctionConfiguration` on
    `waka-production-BackgroundWorkerFunction-bantheuk` (us-west-2). This
    returns the full environment to the CLI process, including the DB URL and
    the OpenRouter key. The tool narrows what it prints, not what AWS returns.
    The `CompareKnownRuntimeBindingsPrivately` statement in
    `docs/reviews/production-binding-read-access.example.json` is the shape;
  - `lambda:GetFunctionConfiguration` on the production `ApiFunction` (step 10
    only);
  - `lambda:ListFunctions` (steps 1 and 10; it has no resource-level scope).

  Nothing in this runbook invokes a Lambda. No `lambda:InvokeFunction` is
  needed or wanted: production `R1_signal` sends no worker wake.
- **Two CloudShell regions, each with its own home folder.** CloudShell keeps a
  separate `$HOME` per region and never keeps `/tmp` between sessions.
  - The **west shell** (region us-west-2) runs D0 and D1. Its `AWS_REGION` and
    `AWS_DEFAULT_REGION` must both be `us-west-2`.
  - The **east shell** (region us-east-1, next to the Neon DB) runs C0 and C1.
    Both variables must be `us-east-1`; the tools still read the worker
    configuration from us-west-2 explicitly.

  Do not export fake region variables. Each shell gets its own verified upload
  (step 3). Nothing moves between the shells except the values you copy by hand
  (listed in each step).
- **Node 20** in both shells (`node --version` prints `v20.x.y`), and `python3`.
- **OpenRouter.** The tool uses the production worker's own
  `OPENROUTER_API_KEY`. Before D1, check that key's credit limit and the
  account balance in the OpenRouter dashboard, and the current price of
  `google/gemini-embedding-2`. A per-key credit limit there is the only hard
  provider-side stop.
- **Read-only SQL access** to the production database (Neon console SQL editor
  with a read-only role is fine) for choosing profiles and filling manifests.
  All SQL in this runbook is `SELECT` only.
- **Keep each shell session open for a whole account.** Once markers live in
  that shell's `/tmp`. If a session ends, its markers are gone; that never
  makes a rerun safe. Decide from receipt files, not from missing markers.
- **Receipt files.** At start every wrapper prints `receipt will be written to:
  ~/receipts/<tool>-<time>-<pid>.json` on stderr. At the end it writes its
  final receipt there (mode 0600, never replaced, flushed to disk) **before**
  printing it, then prints `receipt file: <path>`. If the file could not be
  written it prints `receipt file NOT written (…)`: keep the printed line
  instead. The child's own raw receipt goes to `…child-1-stdout.json` beside
  it. `~/receipts` must be a real directory you own (not a symlink). Read and
  keep these files; copy the ones you need by hand between the two shells
  (each region has its own `~/receipts/`).
- **Ctrl-C does nothing during a run.** Before the tool starts its child, a
  Ctrl-C, hangup or termination stops it at once (nothing started). Once the
  child starts, the wrapper ignores them, always waits for the child (D0, D1
  and C0 up to their deadlines; C1 is killed and reaped at 6 s), writes the
  receipt and exits. To stop early, wait for it to finish.

## 1. Pin the production identity (one reviewed commit)

Production refuses with `production_unpinned` until its DB fingerprint is
pinned in source. All targets live in one table,
`tools/embeddings/operator-targets.json`. The Node bundles include it, and the
Python wrappers load it through `operator_common.py`, each file pinned by
SHA256 in the next. Do this once, in the west shell:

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
4. On the trusted machine, put that hex value in `dbSha256` of the
   `production` entry in `tools/embeddings/operator-targets.json` (one line, no
   newline at the end). Run `python3 tools/embeddings/sync_pins.py`, which
   rewrites `TARGETS_SHA` in `operator_common.py` and `COMMON_SHA` in the three
   wrappers. `python3 tools/embeddings/sync_pins.py --check` must print
   `pins current`.
5. Run the operator tests (see "Tests"); they pass both before and after the
   pin. agikee reviews and the commit lands.

The identity you will type on every production command is:

```
production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
```

## 2. Build the bundles (offline, on the trusted machine)

At the reviewed commit, with a **clean** worktree, after
`pnpm install --frozen-lockfile`:

```sh
node tools/embeddings/build-shadow-operator.mjs   /tmp/waka-embedding-2-20261114/prod-$(date +%Y%m%d)
node tools/embeddings/build-coverage-operator.mjs /tmp/waka-embedding-2-20261115/c0/prod-$(date +%Y%m%d)
node tools/embeddings/build-cutover-operator.mjs  /tmp/waka-embedding-2-20261115/c1-implementation-r0/prod-$(date +%Y%m%d)
cd tools/embeddings && sha256sum shadow_operator.py coverage_operator.py cutover_operator.py operator_common.py operator-targets.json
```

Each builder prints its `bundleSha256`, `sourceHead`, and
`"productionCapable":true`. If it prints `"sourceWorktreeDirty":true` /
`"productionCapable":false`, the bundle refuses every production target: clean
the tree and rebuild. Record the three bundle SHAs, three wrapper SHAs and the
two shared-file SHAs; a reviewer checks them against the reviewed commit.

## 3. Upload and verify, separately in each shell

**West shell** (`~/waka-op/`): `shadow-index-<SHADOW_SHA>.mjs`,
`shadow_operator.py`, `operator_common.py`, `operator-targets.json`.

**East shell** (`~/waka-op/`): `coverage-index-<C0_SHA>.mjs`,
`cutover-index-<C1_SHA>.mjs`, `coverage_operator.py`, `cutover_operator.py`,
`operator_common.py`, `operator-targets.json`.

In each shell, run `cd ~/waka-op && sha256sum *` and compare every line to the
values recorded in step 2. A wrapper whose shared files differ refuses with
`common_guard` or `targets_guard`. Each wrapper reads its bundle once,
verifies it and runs only a private copy of those bytes.

In each shell, set up once per session:

```sh
umask 077; mkdir -p ~/receipts ~/manifests; cd ~/manifests
canon() { python3 -c 'import json,sys;sys.stdout.write(json.dumps(json.loads(sys.stdin.read()),ensure_ascii=False,separators=(",",":")))' < "$1.draft" > "$1" && chmod 600 "$1" && sha256sum "$1"; }
ID=production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk
uuid() { python3 -c 'import uuid;print(uuid.uuid4())'; }
```

## 4. Pick the batch (read only SQL)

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
a C1 `"mode":"empty"` manifest (step 9). The rest take the full path.

## Manifest files

Every manifest is written as `<name>.draft`, then turned into `<name>` by
`canon <name>`, which writes one line of compact JSON, sets mode `0600` and
prints its SHA256. That printed hash is the `--approved-…-sha` value. Keys must
be **in exactly the order shown**. The names used below:

| File | Shell | Used by |
| --- | --- | --- |
| `shadow.json` | west | D0, D1_prepare, D1 (one manifest, one set of caps) |
| `shadow-retry-N.json` | west | D1 retry of definite failures (step 7) |
| `c0.json` | east | C0 |
| `c1.json` | east | C1 |
| `c1-read.json` | east | C1 reconcile (read only) |

A wrong key order or extra field refuses before any SQL (`canonical_json_required`,
`schema_preflight` or child `identity`), so a mistake is safe, just annoying.
`expiresAt` must be in the future: at most 6 hours ahead for production
shadow manifests, 2 hours for C1, 24 hours for C0. If you wait at a
confirmation prompt until the manifest has under 20 seconds left (6 seconds
for C1), the tool refuses before the child starts.

## 5. D0: count what D1 would read (west shell, read only)

`shadow.json.draft` (also used for D1, so set D1's caps now):

```json
{"version":"embedding2-shadow-v1","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","epoch":"0"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO, at most 6h ahead>","maxInventoryCells":200,"maxCellsPerInvocation":20,"maxRequests":200,"maxFormattedInputBytes":2000000,"maxDurationMs":60000,"operationalAllowanceUsd":1}
```

```sh
canon shadow.json          # prints SHADOW_MANIFEST_SHA
python3 ~/waka-op/shadow_operator.py --execute-reviewed \
  --bundle ~/waka-op/shadow-index-<SHADOW_SHA>.mjs --manifest shadow.json --mode D0 \
  --invocation "$(uuid)" --approved-bundle-sha <SHADOW_SHA> \
  --approved-manifest-sha <SHADOW_MANIFEST_SHA> --approved-operator-sha <SHADOW_WRAPPER_SHA> \
  --target production --expect-identity "$ID"
```

Success: `"receipt":{"passed":true,…,"receipt":{"mode":"D0","counts":{…}}}`
with counts of saves, signals, public saves, text bytes, native and Embedding2
vectors, pending cells and unknown attempts. No words, IDs or vectors.
Size the D1 caps from it: cells ≈ saves + public saves + signals; bytes ≈ the
three byte totals plus a few percent for prefixes. If the caps are wrong, write
a new `shadow.json` and run D0 again. If `unknown_attempts` is not 0, stop and
get a review. D0 is read only: if it fails, run it again with a new UUID.

## 6. D1: prepare, then the paid backfill (west shell)

**6a. D1_prepare** (metadata only, no provider call). The D0 command with
`--mode D1_prepare` and a new UUID. It prints a production notice on stderr and
asks you to type `D1_prepare production <first 12 of SHADOW_MANIFEST_SHA>`.
Success: `"mode":"D1_prepare","inventoryCells":"…","newCells":…,"providerCalls":0`.
If it fails after its child started, run D0 to inspect first. D1_prepare only
adds missing rows and keeps existing work versions, so running it again on the
same manifest with a new UUID is safe once D0 looks right.

**6b. D1** (paid). The D0 command with `--mode D1`, a new UUID, and your caps:

```sh
  --max-profiles 1 --max-cells 20 --max-spend-usd 1 --price-usd-per-million <TODAY'S PRICE>
```

Before anything is sent, it prints the attested identity, the cell, request and
byte caps, the worst-case spend, the data notice and the worker's privacy
flags, and asks you to type `D1 production <first 12 of SHADOW_MANIFEST_SHA>`.
The confirmation token it creates is bound to that manifest and that one
invocation, lasts 120 s, and is recorded in the child's once marker. It proves
the wrapper's confirmation flow ran, not that a person was present. Each
invocation embeds at most `maxCellsPerInvocation` cells within about a minute.

Success: `"passed":true` and a receipt like
`"mode":"D1","completedCells":N,"stoppedBecause":"…","moreWork":true|false,"noProgress":true|false,"refusedUnderManifest":{"prior_attempt":A,"committed_without_current_vector":B,"input_too_large":C,"exceeds_remaining_bytes":E,"total":…},"ledger":{…,"unresolved":"0"}`.
D1 always says why it stopped:

| `stoppedBecause` | Meaning | Next |
| --- | --- | --- |
| `cell_limit`, or `time_guard` with `noProgress:false` | This invocation's cell or time budget is used up; more cells remain | Repeat 6b with a new UUID |
| `time_guard` with `noProgress:true` | Not even one cell fit in the invocation window | Stop and get a review (slow DB or provider); do not loop |
| `none_left` (`moreWork:false`) | No cell remains that **this manifest** can still index | If `refusedUnderManifest.total` minus `input_too_large` is > 0: step 7. Otherwise go to C0 (step 8) |
| `ledger_exhausted` | The manifest's `maxRequests` is used up. The refused reservation sent nothing | Step 7 (fresh manifest sized by the formula) |
| `invocation_window_closed` | This invocation's window closed just before sending; that one attempt is recorded `stale` and sent nothing | Repeat 6b with a new UUID; the `stale` cell is retried in step 7 |
| `manifest_expired` | The manifest expired (before or during a send attempt; any such attempt is `stale`, nothing sent) | Step 7 (fresh manifest) |
| `ledger_config_invalid` | The ledger caps reached the database malformed | Stop and get a review; never stepped past |
| `inventory_limit` | More pending cells exist than `maxInventoryCells` | Step 7 with the formula's `maxInventoryCells` (up to 1,000); beyond that, split the profiles across manifests |

`refusedUnderManifest` counts cells this manifest stepped past without a
request: `prior_attempt` (an earlier attempt under this manifest ended
definitely, as `http_failed` or `stale`; later invocations skip these in one
query), `committed_without_current_vector` (a committed attempt whose vector is
no longer current), `exceeds_remaining_bytes` (the cell needs more bytes than
the manifest's remaining byte ledger; step 7) and `input_too_large` (the source
exceeds 48,000 bytes; a new manifest does not help, so that profile needs
review before it can be cut over).

This table is the only rule for what to run next after a successful D1 (and
only when its `ledger.unresolved` is `"0"`; otherwise follow the paragraph
below).

After **any** other D1 output (failure after `childStarted`, `interrupted`, a
timeout, a nonzero `unresolved`, `once`/`already_attempted`), **or no output at
all** (a closed or disconnected shell, a Python traceback), do not run D1
again yet. Read the receipt file first; if there is none, read the child's
`…child-1-stdout.json`; if neither exists, treat the outcome as unknown. Wait
at least two minutes, then:
Copy `SHADOW_MANIFEST_SHA` to the east shell and run C0 (step 8) with
`reconcileManifestHash` set to it:

- `unresolvedAttempts.total` is 0: every attempt so far ended definitely
  (committed, HTTP failed or stale). Run 6b on the same manifest with a new
  UUID and follow the table above with its result.
- `unresolvedAttempts.total` > 0: an attempt is reserved, received or unknown.
  Stop. That cell needs a separate reviewed recovery; nothing in this runbook
  replays it.

## 7. Retry stepped-past cells with a fresh manifest (west shell)

A definite HTTP failure (for example a 429, 5xx or 400 from OpenRouter) is
recorded as `http_failed`; an attempt whose dispatch window closed before
sending is `stale`. The manifest that saw either never sends that cell again.
Come here when the table above sends you here: `none_left` with stepped-past
cells, `ledger_exhausted`, `manifest_expired`, `inventory_limit`, or
`refusedUnderManifest.exceeds_remaining_bytes` > 0. First make sure a C0 with
`reconcileManifestHash` for the old manifest shows `unresolvedAttempts.total`
0. Then:

1. Count what is still pending for these profiles (read only SQL):

   ```sql
   SELECT count(*) AS pending FROM embedding_index_work
   WHERE profile_id = ANY(ARRAY['<PROFILE_UUID_1>','<PROFILE_UUID_2>']::uuid[])  -- every profile in the manifest
     AND space = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw'
     AND requested_version > completed_version;
   ```

   `P` = `pending`: every cell not yet completed, counted fresh (stepped
   past, oversized, newly seeded by a save since, or never tried). Use
   `R` = `P` below. Oversized cells cost nothing (they are refused before any
   request), so sizing for all of them is a safe upper bound.
2. Write `shadow-retry-1.json.draft`: same account and profiles, new
   `expiresAt` (at most 6 h), and these values, which always pass the schema:

   | Field | Value |
   | --- | --- |
   | `maxInventoryCells` | `min(1000, max(1, P))` |
   | `maxCellsPerInvocation` | `min(100, max(1, R))` |
   | `maxRequests` | `min(1000, max(1, R))` |
   | `maxFormattedInputBytes` | `min(48000000, max(1, R × 48100))` (48,000 body bytes plus the prefix per cell, a hard upper bound) |
   | `maxDurationMs` | `60000` |
   | `operationalAllowanceUsd` | `maxFormattedInputBytes / 1e6 × price`, rounded **up** to the cent, at least `0.01`, at most `10` |

   If that allowance would exceed `10` (the schema and wrapper maximum),
   lower `R` for this manifest (`R ≤ 10 / price × 1e6 / 48100`) and cover the
   rest with `shadow-retry-2.json`.
   Pass `--max-profiles` ≥ the profile count, `--max-cells` ≥
   `maxCellsPerInvocation`, `--max-spend-usd` ≥ `operationalAllowanceUsd`.
   A new manifest is a new hash, a new ledger cap and a new approval.
   `canon shadow-retry-1.json`.
3. Run 6b with `--manifest shadow-retry-1.json`, its hash, a new UUID and caps
   that fit it. No D1_prepare is needed (the work rows already exist). Each
   failed cell gets **one** new attempt under this manifest.
4. If a cell fails definitely again with a 4xx other than 429, stop: the
   provider is refusing that input. That profile cannot be cut over until the
   cause is reviewed. For 429/5xx you may repeat with `shadow-retry-2.json`
   later, each one separately approved.

`R1_signal` is **not** a pre-C1 recovery: it only renews work for profiles that
are already active in Embedding2 and renews nothing before C1.

## 8. C0: verify coverage (east shell, read only)

Carry over from the west shell by hand: `SHADOW_MANIFEST_SHA` (and any retry
manifest hashes). `c0.json.draft`:

```json
{"version":"embedding-coverage-v1","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","epoch":"0","activeSpace":"gemini-embedding-001","activePolicy":"gemini-embedding-001.thresholds.v1","buildingSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","buildingPolicy":"embedding2.unvalidated"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO>","maxCells":1000,"maxBytes":8388608,"maxStatements":4096,"maxDurationMs":60000,"reconcileManifestHash":"<SHADOW_MANIFEST_SHA>","maxLedgerAttempts":1000}
```

(`reconcileManifestHash` is optional; drop the key entirely to omit it.)

```sh
canon c0.json              # prints C0_MANIFEST_SHA
python3 ~/waka-op/coverage_operator.py --execute-reviewed \
  --bundle ~/waka-op/coverage-index-<C0_SHA>.mjs --manifest c0.json \
  --invocation "$(uuid)" --approved-bundle-sha <C0_SHA> \
  --approved-manifest-sha <C0_MANIFEST_SHA> --approved-operator-sha <C0_WRAPPER_SHA> \
  --target production --expect-identity "$ID"
```

Success: `"report":{"complete":true,…,"unresolvedAttempts":{"total":0,"resolutionRequired":false}}`.
It writes `/tmp/waka-embedding-coverage-<C0_MANIFEST_SHA>-<UUID>.private.json`
(0600) with each profile's `epoch`, `generationRevision` and
`maxRequestedVersion`; copy it to `~/receipts/` (`cp -p`) before anything else,
because `/tmp` does not survive the session. You need those values for C1.
`complete:false` names the nonzero count (for example `missingVector`): go
back to step 6 or 7, then run C0 again with a new UUID. C0 is a snapshot, not
a certificate; C1 re-verifies under its own locks.

## 9. C1: activate (east shell)

`c1.json.draft`, one entry per profile, **sorted by id**:

```json
{"version":"embedding-cutover-v1","mode":"covered","accountId":"<ACCOUNT_UUID>","profiles":[{"id":"<PROFILE_UUID>","profileType":"human","epoch":"0","generation":"<generationRevision>","frontier":"<maxRequestedVersion>","controlPresent":true,"coveredVersion":null,"buildingSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","buildingPolicy":"embedding2.unvalidated"}],"targetSpace":"waka.embedding.gemini-2.text-retrieval.v1.768.raw","thresholdPolicy":"embedding2.dev-candidates.v1","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<ISO, at most 2h ahead>","maxCells":1000,"maxBytes":8388608,"maxStatements":4096,"maxDurationMs":5000,"maxLedgerAttempts":1000}
```

`epoch`, `generation` and `frontier` come from the C0 private file;
`controlPresent`, `coveredVersion` (`cutover_covered_version`, usually null)
and the building fields come from the step 4 query, re-run just before C1. For
an **empty** profile use `"mode":"empty"`, `"frontier":"0"`, `"maxCells":1`
and that profile's actual `controlPresent`/`generation` (a profile with no
control row needs `"epoch":"0"`, `"coveredVersion":null` and null building
fields). Do not mix covered and empty profiles in one manifest.

```sh
canon c1.json              # prints C1_OPERATION_SHA
python3 ~/waka-op/cutover_operator.py --execute-reviewed \
  --bundle ~/waka-op/cutover-index-<C1_SHA>.mjs --operation c1.json \
  --invocation "$(uuid)" --approved-bundle-sha <C1_SHA> \
  --approved-operation-sha <C1_OPERATION_SHA> --approved-operator-sha <C1_WRAPPER_SHA> \
  --target production --expect-identity "$ID"
```

It validates the operation, attests the worker and DB, prints a production
notice and asks you to type `C1 production <first 12 of C1_OPERATION_SHA>`,
then runs one transaction capped at 5 s (PG17 `transaction_timeout`) inside a
6 s child. One C1 operation runs **once**: its once marker is keyed by the
operation hash.

The timing guarantee comes from the database, not from the process: C1's
transaction sets `transaction_timeout = 5s` as its first statement, so a C1
transaction that began can never commit more than 5 s after it began. The
wrapper ignores Ctrl-C and hangups while the child runs, waits, and kills and
reaps the child at 6 s as an extra safeguard (an unknown outcome: reconcile).
Before acting on a `before_or_in_flight` reconcile, wait at least **60
seconds** counted from the C1 receipt file's modification time
(`ls -l --time-style=full-iso ~/receipts/cutover-…json`), or from when the
wrapper exited if there is no receipt file.

| C1 output | Meaning | Next |
| --- | --- | --- |
| `"passed":true,"outcome":"activated"` | Activated | Step 10 (verify) |
| `"outcome":"not_started"` and `"sqlMayHaveStarted":false` with **no** `writeOrDispatchOutcomeMayBeUnknown` key (a wrapper refusal such as `confirmation_refused`, `native_region`, `account`) | The child never ran, so no once marker exists | Safe to redo: fix the cause and run the **same** command with a new UUID while `c1.json` has not expired |
| `"outcome":"refused_before_commit"` with `"code":"stale"` or `"scope"` | **This** invocation committed nothing, but the live state no longer matches the intent. That can mean an earlier run already activated it, or ordinary activity (a new save) moved the profile on | Reconcile first (below) and follow its result |
| `"outcome":"not_started"`, or `"refused_before_commit"` with any other code (`coverage`, `busy`, `policy`, a limit), with `"writeOrDispatchOutcomeMayBeUnknown":false` | This invocation committed nothing (SQL never started, or a typed refusal inside the transaction, so COMMIT was never sent) | Fix the cause (for `coverage`: steps 6 to 8), then a **new** `c1.json` (new hash) |
| Anything else: `"outcome":"unknown"`, `child_unknown`, `deadline`, `interrupted`, a timeout, a missing receipt or no output at all | The commit may or may not have happened | **Never run C1 again.** Reconcile (below) |

**Reconcile** with `c1-read.json.draft`:

```json
{"version":"embedding-cutover-read-v1","intent":<the exact contents of c1.json>,"intentSha256":"<C1_OPERATION_SHA>","approvedDbSha256":"<PRODUCTION_DB_SHA>","expiresAt":"<new ISO, at most 2h ahead>","maxDurationMs":5000}
```

`canon c1-read.json`, then the C1 command with `--operation c1-read.json`, its
hash and a new UUID. It is read only and asks no confirmation.

| Reconcile `outcome` | Meaning | Next |
| --- | --- | --- |
| `after` | Activated | Step 10 |
| `moved_not_activated` | Not activated, and it can no longer be: the profile is still native at the intent's epoch, but its generation or frontier moved on, or ordinary activity created its control row (saves, signals). Source writers and generation updates cannot move while a C1 holds its barrier | Re-run the step 4 query. If the profile now has saves or signals (for example an `empty` intent outrun by a first save), take the full path from **D1_prepare** (step 6a, which sets the building space), then D1, C0 and a new `covered` C1. Otherwise fresh C0 (step 8), then a **new** `c1.json` |
| `before_or_in_flight` | Exactly the before-state: not visible yet, or never ran | A C1 transaction commits within 5 s of beginning or never (PG17 `transaction_timeout`). Once 60 s have passed since the C1 receipt file was written (or the wrapper exited), read once more; if still `before_or_in_flight`, it did not activate: prepare a new C1 from a fresh C0 |
| `hold` | Genuinely inconsistent (for example building space or coverage changed, or mixed profiles) | Stop and get a review |

## 10. Verify afterwards (read only)

```sql
SELECT count(*) FROM profile_embedding_indexes
WHERE active_space = 'waka.embedding.gemini-2.text-retrieval.v1.768.raw'
  AND active_threshold_policy = 'embedding2.dev-candidates.v1';
```

Re-run the step 4 count: `waiting_profiles` should drop by the profiles you
activated. An activated profile's waiting derivation jobs are pending rows that
become runnable on the next ordinary worker event (any new enqueue, or the
scheduled safety net). Nothing in this tooling wakes the worker. Check they
drain:

```sql
SELECT type, status, count(*) FROM background_jobs
WHERE profile_id = '<PROFILE_UUID>' AND created_at > now() - interval '30 days'
GROUP BY 1,2 ORDER BY 1,2;
```

Then, after the worker has run, open the app as that user (or check
`waka_list_signals`): new signals and readings should appear.

**Is new-signup enrollment actually on in production?** Source: `sst.config.ts`
sets `WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: "1"` on the production API on
both `main` and `dev` (since #559), and the production release audit requires
API `=1` and the flag absent on the workers. Check the **deployed** value
(west shell); source is not deployment:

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
path the helper does not cover, or before the flag deployed, and they need
this runbook too.

## Stopping and resuming

- You can stop between any two commands. Nothing chains automatically.
- Resume D1 on the **same manifest** with a **new UUID** only when the last D1
  invocation succeeded with `unresolved` `"0"`, or a C0 with
  `reconcileManifestHash` shows `unresolvedAttempts.total` 0.
- A confirmation answer other than the exact phrase, or no interactive
  terminal, refuses before the child starts (no `childStarted`). Nothing was
  written; run the same command again (D0/D1: with a new UUID).
- If a manifest expires, write a new one (new hash, new caps). If the old one
  ever had a failed D1 invocation, run the C0 reconcile for it first.
- C1 cannot be resumed or rerun. After any uncertain C1, reconcile.
- If a shell session ended, its `/tmp` markers and C0 private file are gone.
  Decide from that region's `~/receipts/` files. A lost marker never
  authorizes a rerun of D1 or C1.

## Recovery truth table

"Before the child" means the output has no `childStarted` and (for C1)
`"sqlMayHaveStarted":false`. Those are safe to fix and redo.

| What you see | What it means | What to do |
| --- | --- | --- |
| `production_unpinned` | Step 1 not done in this source | Do step 1, review, rebuild |
| `receipts_dir_unsafe` | `~/receipts` is a symlink, not a directory, or not yours | Fix `~/receipts` (a plain directory you own); nothing started |
| `common_guard`, `targets_guard`, `source_guard` | Files in this shell do not match the reviewed hashes | Re-upload to this shell; recheck `sha256sum` |
| child `identity` on a production target right away | Bundle built from a dirty tree, or wrong pin | Rebuild from a clean tree (`productionCapable:true`) |
| `production_identity` / `target_identity` | Typed identity is not the exact pinned string | Retype it; if the worker changed, step 1 again |
| `pin_collision`, `pinned_fingerprint_guard`, `manifest`, `operation` | Manifest carries another target's fingerprint | Fix the manifest |
| `production_expiry`, `expiry`, `approval_expired` (before the child) | Manifest too long or expired | New manifest |
| `child_deadline_child_may_still_run` (D0, D1, C0) | The child passed the wrapper's deadline; it was never killed and may still be finishing (its own `…child-1-stdout.json` appears when it does) | Wait two minutes. D1: C0 with `reconcileManifestHash`. D0/C0: run again with a new UUID |
| `native_region` / `native_region_guard` | Wrong shell | West shell for D0/D1, east shell for C0/C1 |
| `account`, `app`, `runtime`, `independent_fingerprint`, `topology` | AWS session, worker or DB is not the reviewed production target | Stop. Check the account, role and worker; never substitute values |
| `AccessDenied…`, `ExpiredToken`, `ThrottlingException`, `aws_read_refused`, `aws_json` | An AWS read failed (nothing was started) | Fix credentials/permissions; run the same command again |
| `manifest_private`, `manifest_hash`, `operation_private`, `operation_hash`, `canonical_json_required` | The file is not 0600, not the approved hash, or not canonical | Re-run `canon <name>` and use the hash it prints |
| `production_data_collection_must_deny` | Worker does not deny OpenRouter data collection | Stop; reviewed config change first |
| `confirmation_required` | Not an interactive terminal | Run it interactively in CloudShell |
| `confirmation_refused` | Phrase did not match | Run the same command again and type the phrase shown |
| `production_caps_required`, `caps_incomplete`, `caps_invalid` | D1 caps missing or out of range | Pass all four caps |
| `manifest_exceeds_cap`, `spend_exceeds_cap` | Manifest asks for more than your caps | Lower the manifest, or raise the cap knowingly |
| `once` / `already_attempted` on D0 or C0 | That read invocation already ran | New UUID |
| `once` / `already_attempted` on D1 | That paid invocation already ran | Do not rerun. C0 with `reconcileManifestHash`; continue only at `unresolvedAttempts.total` 0 |
| `once` on C1 | That operation already ran | Never rerun. Reconcile |
| D0 or C0 failed after `childStarted` | Read only; nothing written | Run it again with a new UUID |
| D1_prepare failed after `childStarted` | Metadata may be partly or fully written | Run D0, then D1_prepare again on the same manifest |
| D1 failed after `childStarted`, any timeout, or `unresolved` > 0 | A paid attempt may have an unknown outcome | C0 with `reconcileManifestHash`. Total 0: continue (step 6b, then step 7 for skipped cells). Total > 0: stop for a separate reviewed recovery |
| D1 `stoppedBecause:"ledger_exhausted"` | `maxRequests` used up; nothing sent for the refused reservation | Step 7 (formula) |
| D1 `stoppedBecause:"invocation_window_closed"` | Invocation window closed before sending; one `stale` attempt, nothing sent | Repeat 6b with a new UUID; step 7 later for the `stale` cell |
| D1 `stoppedBecause:"ledger_config_invalid"` | Malformed ledger caps | Stop; review |
| D1 `refusedUnderManifest.exceeds_remaining_bytes` > 0 | Cell needs more bytes than the manifest has left | Step 7 (formula) |
| D1 `stoppedBecause:"time_guard"` with `noProgress:true` | No cell fit in the window | Stop; review |
| D1 `stoppedBecause:"manifest_expired"` or `"inventory_limit"` | Manifest expired, or more pending cells than its inventory cap | Step 7 (formula; split profiles beyond 1,000 cells) |
| No output, `interrupted`, or a traceback during D1 | The child may have been running | C0 with `reconcileManifestHash`, as for any D1 failure; never a blind rerun |
| D1 `refusedUnderManifest.prior_attempt` or `committed_without_current_vector` > 0 at `none_left` | Cells this manifest can no longer index (`http_failed`, `stale`, committed without a current vector) | Step 7 (fresh retry manifest, one attempt each) |
| D1 `refusedUnderManifest.input_too_large` > 0 | Source exceeds 48,000 bytes | That profile waits for review; a new manifest does not help |
| Same cell fails definitely again with 4xx (not 429) | Provider refuses that input | Stop; that profile waits for review |
| C0 `complete:false` | Some cell lacks a current vector | Step 6 or 7, then C0 again |
| C0 `unresolvedAttempts.total > 0` | An attempt is still reserved, received or unknown | Do not C1. Get the attempt reviewed |
| C1 `refused_before_commit` with `stale`/`scope` | This invocation committed nothing; live state differs from the intent (may already be activated) | Reconcile first (step 9) |
| C1 `not_started`, or `refused_before_commit` with another code, with `writeOrDispatchOutcomeMayBeUnknown:false` | This invocation committed nothing | Fix the cause; new C1 operation |
| C1 `not_started` with no `writeOrDispatchOutcomeMayBeUnknown` key | Refused before the child ran | Safe to redo the same command (new UUID) |
| Reconcile `moved_not_activated` | Not activated; ordinary activity moved the profile | Step 4 query; with saves now: D1_prepare, D1, C0, new C1; otherwise fresh C0, new C1 |
| C1 anything else | The commit may or may not have happened | **Never rerun C1.** Reconcile (step 9) |

## Tests

Hermetic, no AWS, DB or provider keys:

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
