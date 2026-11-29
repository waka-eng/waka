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
import stat
import subprocess
import sys
from urllib.parse import parse_qs, urlparse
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
    "C1_not_committed": "this invocation committed nothing (refused before COMMIT); fix the cause, refresh C0 and prepare a new C1 operation if still wanted",
    "C1_state_mismatch": "this invocation committed nothing, but the live state no longer matches this intent and may already be activated: run a C1_reconcile read for this intent before anything else",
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


# ---- Shared attestation flow (identical for every wrapper) -----------------
AWS_ERRORS = ["AccessDeniedException", "AccessDenied", "ExpiredToken", "ThrottlingException", "ResourceNotFoundException"]


def aws(args):
    """One bounded AWS CLI read: no retries, no pager, closed error codes,
    bounded stdout. Never returns stderr text."""
    r = subprocess.run(["aws", *args, "--cli-connect-timeout", "5", "--cli-read-timeout", "8"], capture_output=True, text=True, timeout=12,
                       env={**os.environ, "AWS_MAX_ATTEMPTS": "1", "AWS_PAGER": ""})
    if r.returncode:
        raise Refusal("aws", next((v for v in AWS_ERRORS if re.search(r"\b" + v + r"\b", r.stderr)), "aws_read_refused"))
    if len(r.stdout.encode()) > 65536:
        raise Refusal("aws", "aws_read_refused")
    try:
        return json.loads(r.stdout)
    except Exception:
        raise Refusal("aws", "aws_json")


def read_private_json(path, max_bytes, approved_sha, label, allow_trailing_newline=False):
    """Approved private input: regular non-symlink file, mode 0600, bounded,
    exact approved SHA256 and canonical compact JSON."""
    p = Path(path)
    if p.is_symlink() or not p.is_file() or stat.S_IMODE(p.stat().st_mode) != 0o600 or p.stat().st_size > max_bytes:
        raise Refusal(label, label + "_private")
    raw = p.read_bytes()
    if allow_trailing_newline:
        raw = raw.rstrip(b"\n")
    if digest(raw) != approved_sha:
        raise Refusal(label, label + "_hash")
    try:
        value = json.loads(raw)
    except Exception:
        raise Refusal(label, "canonical_json_required")
    if json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode() != raw:
        raise Refusal(label, "canonical_json_required")
    return value


WORKER_PROJECTION = "arn:FunctionArn,app:Environment.Variables.SST_RESOURCE_App,stage:Environment.Variables.WAKA_STAGE,db:Environment.Variables.DB_CONNECTION_URL"
D1_PROJECTION = ",router:Environment.Variables.OPENROUTER_API_KEY,collection:Environment.Variables.WAKA_OPENROUTER_DATA_COLLECTION,zdr:Environment.Variables.WAKA_OPENROUTER_REQUIRE_ZDR"


def attest_worker(t, extra_projection=""):
    """Attest account, the exact worker ARN, app/stage, the URI's pinned
    fingerprint (this target's and no other's) and Neon pooler/TLS topology,
    all before any SQL. Reads are explicitly us-west-2. Returns the worker
    metadata, whose `db` value stays in memory only."""
    identity = aws(["sts", "get-caller-identity", "--region", "us-west-2", "--query", "{account:Account}", "--output", "json"])
    if identity.get("account") != t["account"]:
        raise Refusal("target", "account")
    metadata = aws(["lambda", "get-function-configuration", "--region", "us-west-2", "--function-name", t["worker"],
                         "--query", "{" + WORKER_PROJECTION + extra_projection + "}", "--output", "json"])
    try:
        app = json.loads(metadata.get("app", ""))
    except Exception:
        raise Refusal("target", "app")
    if not isinstance(app, dict) or metadata.get("arn") != t["arn"] or metadata.get("stage") != t["stage"] or app.get("name") != t["appName"] or app.get("stage") != t["appStage"]:
        raise Refusal("target", "runtime")
    uri = metadata.get("db")
    if not isinstance(uri, str) or not fingerprint_matches(t, digest(uri.encode())):
        raise Refusal("target", "independent_fingerprint")
    u = urlparse(uri); q = parse_qs(u.query); tls = (q.get("sslmode") or q.get("ssl") or ["require"])[0]
    if u.scheme not in ["postgres", "postgresql"] or not u.username or not u.password or not u.hostname or not u.hostname.endswith(".neon.tech") or "us-east-1" not in u.hostname or "-pooler" not in u.hostname or tls in ["disable", "false"]:
        raise Refusal("target", "topology")
    return metadata


def attestation(t, regions=False):
    a = {"accountId": t["account"], "stage": t["stage"], "workerArn": t["arn"], "appName": t["appName"], "appStage": t["appStage"]}
    if regions:
        a.update(executionRegion="us-east-1", runtimeConfigurationRegion="us-west-2")
    return a


class Interrupted(BaseException):
    """A signal arrived before any child started: nothing was started."""


STATE = {"childStarted": False, "child": None, "children": 0}
SIGNAL_NAMES = ["SIGINT", "SIGTERM", "SIGHUP"]


def install_interrupt_handlers():
    """Before a child starts, Ctrl-C/hangup/termination exits at once (nothing
    started). Once a child starts, run_child switches these signals to ignored
    for the rest of the run: the wrapper always waits for the child, writes
    its receipt, then exits. There is no way to abandon a running child."""
    import signal

    def handler(signum, frame):
        raise Interrupted()
    for name in SIGNAL_NAMES:
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), handler)


def ignore_signals():
    import signal
    for name in SIGNAL_NAMES:
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), signal.SIG_IGN)


# ---- Receipt files ------------------------------------------------------
RECEIPTS_DIR = None  # default ~/receipts; tests point it at a temp folder


def receipts_dir():
    """~/receipts, created 0700 if missing. Refuses a symlink, a non-directory
    or a directory owned by someone else; only tightens a mode it owns."""
    d = Path(RECEIPTS_DIR) if RECEIPTS_DIR else Path.home() / "receipts"
    try:
        st = os.lstat(d)
    except FileNotFoundError:
        os.mkdir(d, 0o700); st = os.lstat(d)
    if stat.S_ISLNK(st.st_mode) or not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid():
        raise Refusal("receipts", "receipts_dir_unsafe")
    if stat.S_IMODE(st.st_mode) & 0o077:
        os.chmod(d, 0o700)
    return d


RECEIPT = {"path": None}


def receipt_path(tool):
    """Choose (once) this run's private receipt file and say where it WILL be
    written. The file exists only after finish() confirms it."""
    if RECEIPT["path"] is None:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
        RECEIPT["path"] = str(receipts_dir() / f"{tool}-{stamp}-{os.getpid()}.json")
        try:
            sys.stderr.write(f"receipt will be written to: {RECEIPT['path']}\n"); sys.stderr.flush()
        except Exception:
            pass
    return RECEIPT["path"]


def private_file(path):
    """Create a new 0600 file, never replacing an existing path."""
    return os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0), 0o600)


def fsync_dir(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def finish(tool, body):
    """Publish the receipt file first (temp + fsync + no-replace link + fsync
    of the directory), then print the receipt. If the file cannot be written
    the receipt is still printed and stderr says so; a path is announced as
    written only after it exists."""
    text = json.dumps(body, separators=(",", ":"))
    written, reason = None, None
    try:
        path = receipt_path(tool)
        tmp = path + ".pending"
        try:
            fd = private_file(tmp)
            try:
                os.write(fd, (text + "\n").encode()); os.fsync(fd)
            finally:
                os.close(fd)
            n = 0
            while True:
                try:
                    os.link(tmp, path); break
                except FileExistsError:
                    # Never replace an earlier receipt; keep both.
                    n += 1; path = RECEIPT["path"][:-5] + f".{n}.json"
            fsync_dir(os.path.dirname(path))
            written = path
        finally:
            try:
                os.unlink(tmp)
            except OSError:
                pass
    except Exception as error:
        reason = getattr(error, "code", None) or type(error).__name__
    try:
        print(text); sys.stdout.flush()
    except Exception:
        pass
    try:
        sys.stderr.write(f"receipt file: {written}\n" if written else f"receipt file NOT written ({reason}); keep the line printed above\n"); sys.stderr.flush()
    except Exception:
        pass
    return written


def run_child(argv, *, input, env, deadline, hard_kill, tool):
    """Run one owned child in its own session (terminal signals never reach
    it) and ignore SIGINT/SIGHUP/SIGTERM in the wrapper from here on: the
    wrapper always waits. stdin is delivered by communicate() under the same
    deadline (a child that refuses early still returns its own receipt); its
    stdout (the closed receipt) goes to a private file beside this run's
    receipt and stderr to a private temp file, so nothing can EPIPE a child.
    Without hard_kill the child is NEVER killed (a paid request may be in
    flight): past its deadline None is returned and it is left to finish,
    still writing its own receipt file. With hard_kill (C1) it is killed and
    reaped at the deadline."""
    status = {"deadlineReached": False, "killed": False, "childReceiptFile": None}
    STATE["children"] += 1
    status["childReceiptFile"] = receipt_path(tool)[:-5] + f".child-{STATE['children']}-stdout.json"
    out = private_file(status["childReceiptFile"])
    errdir = tempfile.mkdtemp(prefix="waka-embedding-child-"); err_path = os.path.join(errdir, "stderr")
    err = private_file(err_path)
    STATE["childStarted"] = True
    ignore_signals()
    try:
        child = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=out, stderr=err, env=env, start_new_session=True)
    finally:
        os.close(out); os.close(err)
    STATE["child"] = child
    try:
        try:
            child.communicate(input=input.encode(), timeout=deadline)
        except subprocess.TimeoutExpired:
            status["deadlineReached"] = True
            if not hard_kill:
                return None, status
            kill_and_reap(); status["killed"] = True
        stdout = Path(status["childReceiptFile"]).read_text()
        stderr = "present" if os.path.getsize(err_path) else ""
        return subprocess.CompletedProcess(argv, child.returncode, stdout, stderr), status
    finally:
        shutil.rmtree(errdir, ignore_errors=True)


def kill_and_reap():
    """Only for a hard-deadline (C1) child: kill and wait until it is gone."""
    child = STATE.get("child")
    if child is not None and child.poll() is None:
        child.kill(); child.wait()


def top_level_code(error):
    """Every BaseException a wrapper can see becomes a closed code; never a
    bare traceback."""
    if isinstance(error, Interrupted):
        return "interrupted"
    if isinstance(error, Refusal):
        return error.code
    if isinstance(error, subprocess.TimeoutExpired):
        return "deadline"
    return "operator_refused"
