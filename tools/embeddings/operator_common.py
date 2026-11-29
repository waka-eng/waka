"""Shared reviewed targets and production gates for the embedding wrappers.

Each wrapper pins this file's SHA256 (COMMON_SHA) and executes only the bytes it
verified. This file pins operator-targets.json (TARGETS_SHA), the one target
table the Node children also bundle. Development is the default target;
production needs the exact typed identity, a reviewed DB pin, and for every
mutation a typed confirmation whose single-use token the hashed child verifies
again (see confirm() for what that token does and does not prove).
"""
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import uuid

TARGETS_SHA = "978c776233edecb527876f1b84cd498b98d87f8a13c1c3929e15bc3790e454ba"
REFERENCE_USD_PER_MILLION = 0.20
PRODUCTION_MAX_MANIFEST_SECONDS = 6 * 3600
CONFIRMATION_WINDOW_SECONDS = 120
DATA_NOTICE = ("Data that leaves WAKA: for every cell embedded, the saved text of the save (text, kind, "
               "answered reflection questions and answers, attachment-derived text such as link page "
               "bodies, image descriptions and transcripts) or the signal statement, sent to OpenRouter "
               "google/gemini-embedding-2 pinned to Google AI Studio with fallback off. This is the "
               "same provider and endpoint that newly enrolled profiles use.")
RECOVERY = {
    "D0": "read only: no memory was written; rerun with a new invocation UUID",
    "C0": "read only: no memory was written; rerun with a new invocation UUID",
    "C1_reconcile": "read only: no memory was written; run a new read operation",
    "D1_prepare": "metadata only: run D0 to inspect; rerunning D1_prepare on the same manifest preserves existing work versions",
    "D1": "paid outcome may be unknown: do not rerun; run C0 with reconcileManifestHash and continue only if unresolvedAttempts.total is 0",
    "R1_signal": "do not rerun; run C0 and inspect the signal's work and attempts before any further recovery",
    "C1": "never rerun C1; run a C1_reconcile read operation for this intent",
    "C1_not_activated": "nothing was activated (refused before COMMIT); refresh C0 and prepare a new C1 operation if still wanted",
}


class Refusal(Exception):
    """Accepts (code) or (phase, code), matching both wrapper styles."""
    def __init__(self, *args):
        self.phase, self.code = (args[0], args[1]) if len(args) == 2 else ("target", args[0])


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def _load_targets():
    raw = Path(__file__).with_name("operator-targets.json").read_bytes()
    if digest(raw) != TARGETS_SHA:
        raise Refusal("source", "targets_guard")
    table = {}
    for name, t in json.loads(raw).items():
        table[name] = {"account": t["accountId"], "worker": t["worker"], "stage": t["stage"],
                       "appName": t["appName"], "appStage": t["appStage"], "db": t["dbSha256"],
                       "arn": f"arn:aws:lambda:us-west-2:{t['accountId']}:function:{t['worker']}"}
    return table


TARGETS = _load_targets()


def identity_string(t):
    return f"{t['stage']}:{t['account']}:{t['worker']}"


def select_target(name, expect_identity):
    # Before any tool or AWS read. Development needs nothing new; production
    # needs the exact typed identity and a reviewed, distinct source DB pin.
    if name not in TARGETS:
        raise Refusal("unknown_target")
    t = TARGETS[name]
    pins = [v["db"] for v in TARGETS.values() if re.fullmatch(r"[a-f0-9]{64}", v["db"])]
    if len(set(pins)) != len(pins):
        raise Refusal("pin_collision")
    if not re.fullmatch(r"[a-f0-9]{64}", t["db"]):
        raise Refusal("production_unpinned" if name == "production" else "target_unpinned")
    if name == "production" and expect_identity != identity_string(t):
        raise Refusal("production_identity")
    if name != "production" and expect_identity is not None and expect_identity != identity_string(t):
        raise Refusal("target_identity")
    return t


def fingerprint_matches(t, sha):
    """The URI/manifest fingerprint is this target's pin and no other's."""
    return sha == t["db"] and not any(v["db"] == sha for v in TARGETS.values() if v is not t)


def seconds_left(expires_at):
    return (datetime.fromisoformat(expires_at.replace("Z", "+00:00")) - datetime.now(timezone.utc)).total_seconds()


def production_expiry(expires_at):
    try:
        left = seconds_left(expires_at)
    except Exception:
        raise Refusal("expiry")
    if not 0 < left <= PRODUCTION_MAX_MANIFEST_SECONDS:
        raise Refusal("production_expiry")


def d1_caps(max_profiles, max_cells, max_spend_usd, price_usd_per_million, manifest, required):
    values = [max_profiles, max_cells, max_spend_usd, price_usd_per_million]
    if all(v is None for v in values):
        if required:
            raise Refusal("caps", "production_caps_required")
        return None
    if any(v is None for v in values):
        raise Refusal("caps", "caps_incomplete")
    try:
        profiles, cells = int(max_profiles), int(max_cells)
        spend, price = float(max_spend_usd), float(price_usd_per_million)
    except ValueError:
        raise Refusal("caps", "caps_invalid")
    if not 1 <= profiles <= 32 or not 1 <= cells <= 100 or not 0 < spend <= 10 or not REFERENCE_USD_PER_MILLION <= price <= 100:
        raise Refusal("caps", "caps_invalid")
    if len(manifest["profiles"]) > profiles or manifest["maxCellsPerInvocation"] > cells:
        raise Refusal("caps", "manifest_exceeds_cap")
    worst = manifest["maxFormattedInputBytes"] / 1e6 * price
    if worst > spend or manifest["operationalAllowanceUsd"] > spend:
        raise Refusal("caps", "spend_exceeds_cap")
    return {"maxProfiles": profiles, "maxCells": cells, "maxSpendUsd": spend, "priceUsdPerMillion": price, "worstCaseUsd": worst}


def confirmation_phrase(mode, sha):
    return f"{mode} production {sha[:12]}"


def read_confirmation():
    if not sys.stdin.isatty():
        raise Refusal("confirmation", "confirmation_required")
    return sys.stdin.readline().rstrip("\n")


def confirm(lines, mode, sha, invocation):
    """stderr only (stdout stays the closed receipt). Returns a token bound to
    this manifest/operation hash, this invocation and a 120 s window; the
    hashed child re-verifies it and records its nonce in the once marker, so
    one token authorizes at most one invocation. It proves the wrapper's
    attested confirmation flow ran, not that a person was present: anyone
    who can run the child can deliberately build one."""
    phrase = confirmation_phrase(mode, sha)
    sys.stderr.write("\n".join(lines) + f"\nTo proceed type exactly: {phrase}\n> ")
    sys.stderr.flush()
    if read_confirmation() != phrase:
        raise Refusal("confirmation", "confirmation_refused")
    return {"phrase": phrase, "invocationId": invocation, "confirmedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"), "nonce": str(uuid.uuid4())}


@contextmanager
def verified_bundle(path, approved_sha):
    """Read the bundle once, verify those bytes, and run only a private copy
    of them, so a later swap of the original path cannot be executed."""
    raw = Path(path).read_bytes()
    if digest(raw) != approved_sha:
        raise Refusal("bundle", "source_guard")
    folder = tempfile.mkdtemp(prefix="waka-embedding-bundle-")
    try:
        os.chmod(folder, 0o700)
        copy = os.path.join(folder, os.path.basename(path))
        fd = os.open(copy, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(raw)
        os.chmod(copy, 0o400)
        yield copy
    finally:
        shutil.rmtree(folder, ignore_errors=True)


C1_REFUSAL_CODES = {"identity", "scope", "policy", "busy", "stale", "coverage", "unsupported_deadline", "deadline", "database", "byte_limit", "statement_limit",
                    "foreign_manifest", "domain_limit", "source_limit", "ledger_limit", "read_bound", "database_read", "statement_timeout", "lock_timeout", "readonly_violation", "schema_mismatch"}


def definite_c1_refusal(returncode, timed_out, stdout, mode, operation_sha):
    """A validated child failure receipt that proves nothing committed: either
    SQL never started, or a typed refusal was raised inside the transaction
    callback, so COMMIT was never sent. Anything else stays unknown."""
    if mode != "C1" or timed_out or returncode != 1 or len(stdout.encode()) > 16384:
        return None
    try:
        v = json.loads(stdout)
    except Exception:
        return None
    keys = {"passed", "mode", "phase", "code", "operationSha256", "sqlMayHaveStarted", "transactionTimeoutObserved", "outcome", "providerCalls", "memoryTextMutations", "activationReplayAuthorized"}
    if not isinstance(v, dict) or set(v) != keys or v["passed"] is not False or v["mode"] != "C1" or v["operationSha256"] != operation_sha:
        return None
    if v["providerCalls"] != 0 or v["memoryTextMutations"] != 0 or v["activationReplayAuthorized"] is not False or v["transactionTimeoutObserved"] is not False or v["code"] not in C1_REFUSAL_CODES | {"operation_refused"}:
        return None
    if v["outcome"] == "not_started" and v["sqlMayHaveStarted"] is False and v["phase"] in ["approval", "input", "target", "once"]:
        return v
    if v["outcome"] == "refused_before_commit" and v["sqlMayHaveStarted"] is True and v["phase"] == "sql" and v["code"] in C1_REFUSAL_CODES:
        return v
    return None


def failure_after_spawn(mode):
    return {"childStarted": True, "writeOrDispatchOutcomeMayBeUnknown": True, "recovery": RECOVERY.get(mode, "do not rerun; reconcile first")}
