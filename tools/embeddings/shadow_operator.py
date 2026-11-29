"""Preparation only. Exact Main/owner approval is required before execution.

Attests the CURRENT development worker (default) or, only with --target
production and the exact typed identity, the reviewed production worker, and
an independently approved DB URI fingerprint before passing credentials in
memory/stdin to a frozen bundle. Production mutations need a typed confirmation.
AWS returns its full configuration to the CLI; --query narrows CLI stdout.
No claim of service-level field permissions, ZDR or a hard USD cap is made.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import types
from urllib.parse import urlparse

COMMON_SHA = "4269020a518d1aed6da63c82cc66578df0349118b6dec9e11548504c8cc7b9c8"


def _load_common():
    # Execute only the shared table/gate bytes this hashed wrapper pins.
    path = Path(__file__).with_name("operator_common.py")
    try:
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != COMMON_SHA:
            raise ValueError()
        module = types.ModuleType("waka_embedding_operator_common"); module.__file__ = str(path)
        exec(compile(raw, str(path), "exec"), module.__dict__)
        return module
    except Exception as error:
        # A shared module that loaded but refused its own table stays visible.
        code = error.code if type(error).__name__ == "Refusal" and getattr(error, "code", None) == "targets_guard" else "common_guard"
        print(json.dumps({"passed": False, "phase": "operator", "code": code, "retryAuthorized": False})); sys.exit(1)


common = _load_common()
Refusal = common.Refusal
TARGETS = common.TARGETS
# Historical development names, kept for callers/tests; values come from the table.
ACCOUNT = TARGETS["development"]["account"]
FUNCTION = TARGETS["development"]["worker"]
ARN = TARGETS["development"]["arn"]
MUTATING_MODES = ["D1_prepare", "D1", "R1_signal"]
CHILD_STARTED = False


def digest(value):
    return hashlib.sha256(value).hexdigest()


def aws(phase, args):
    result = subprocess.run(
        ["aws", *args], capture_output=True, text=True, timeout=20,
        env={**os.environ, "AWS_MAX_ATTEMPTS": "1"},
    )
    if result.returncode:
        known = ["AccessDeniedException", "AccessDenied", "ExpiredToken",
                 "ResourceNotFoundException", "ThrottlingException"]
        code = next((v for v in known if re.search(r"\b" + v + r"\b", result.stderr)), "aws_read_failed")
        raise Refusal(phase, code)
    try:
        return json.loads(result.stdout)
    except Exception:
        raise Refusal(phase, "invalid_json")


def main():
    global CHILD_STARTED
    CHILD_STARTED = False
    parser = argparse.ArgumentParser(description="Prepared embedding shadow operator; development unless --target production")
    parser.add_argument("--execute-reviewed", action="store_true")
    for name in ["bundle", "manifest", "mode", "invocation", "approved-bundle-sha",
                 "approved-manifest-sha", "approved-operator-sha"]:
        parser.add_argument("--" + name, required=True)
    parser.add_argument("--target", default="development")
    for name in ["expect-identity", "max-profiles", "max-cells", "max-spend-usd", "price-usd-per-million"]:
        parser.add_argument("--" + name)
    args = parser.parse_args()
    if not args.execute_reviewed:
        raise Refusal("approval", "explicit_execution_required")
    for value in [args.approved_bundle_sha, args.approved_manifest_sha, args.approved_operator_sha]:
        if not re.fullmatch(r"[a-f0-9]{64}", value):
            raise Refusal("approval", "hash_required")
    if digest(Path(__file__).read_bytes()) != args.approved_operator_sha:
        raise Refusal("operator", "source_guard")
    # Read and verify the bundle once; only that private copy ever runs.
    with common.verified_bundle(args.bundle, args.approved_bundle_sha) as bundle:
        return run_verified(args, bundle)


def run_verified(args, bundle):
    global CHILD_STARTED
    manifest_path = Path(args.manifest)
    if stat.S_IMODE(manifest_path.stat().st_mode) != 0o600:
        raise Refusal("manifest", "private_file_required")
    raw_manifest = manifest_path.read_bytes().rstrip(b"\n")
    if len(raw_manifest) > 65536 or digest(raw_manifest) != args.approved_manifest_sha:
        raise Refusal("manifest", "source_guard")
    manifest = json.loads(raw_manifest)
    try:
        if common.seconds_left(manifest["expiresAt"]) <= 0:
            raise Refusal("manifest", "approval_expired")
    except Refusal:
        raise
    except Exception:
        raise Refusal("manifest", "expiry_required")
    # The supplied file must use the canonical schema order/JSON serialization
    # emitted by the reviewed preparation command; the bundle verifies it too.
    if json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode() != raw_manifest:
        raise Refusal("manifest", "canonical_json_required")
    if args.mode not in ["D0", "D1_prepare", "D1", "R1_signal"] or not re.fullmatch(r"[a-f0-9-]{36}", args.invocation):
        raise Refusal("input", "operation_guard")
    production = args.target == "production"
    target = common.select_target(args.target, args.expect_identity)
    # Every target's manifest must carry exactly that target's reviewed pin.
    if not common.fingerprint_matches(target, manifest.get("approvedDbSha256")):
        raise Refusal("target", "pinned_fingerprint_guard")
    if production:
        common.production_expiry(manifest["expiresAt"])
    caps = common.d1_caps(args.max_profiles, args.max_cells, args.max_spend_usd, args.price_usd_per_million, manifest, production) if args.mode == "D1" else None
    marker = Path(f"/tmp/waka-embedding-shadow-{args.approved_manifest_sha}-{args.invocation}.once")
    if marker.exists():
        raise Refusal("once", "already_attempted")
    if os.environ.get("AWS_REGION") != "us-west-2" or os.environ.get("AWS_DEFAULT_REGION") != "us-west-2":
        raise Refusal("region", "native_region_guard")
    node = subprocess.check_output(["node", "--version"], text=True, timeout=5).strip()
    if not re.fullmatch(r"v20\.\d+\.\d+", node):
        raise Refusal("node", "version_guard")
    identity = aws("account", ["sts", "get-caller-identity", "--query", "{account:Account}", "--output", "json"])
    if identity.get("account") != target["account"]:
        raise Refusal("account", "identity_guard")
    projection = "{arn:FunctionArn,app:Environment.Variables.SST_RESOURCE_App,stage:Environment.Variables.WAKA_STAGE,db:Environment.Variables.DB_CONNECTION_URL"
    if args.mode == "D1":
        projection += ",router:Environment.Variables.OPENROUTER_API_KEY,collection:Environment.Variables.WAKA_OPENROUTER_DATA_COLLECTION,zdr:Environment.Variables.WAKA_OPENROUTER_REQUIRE_ZDR"
    projection += "}"
    metadata = aws("runtime", ["lambda", "get-function-configuration", "--region", "us-west-2", "--function-name", target["worker"], "--query", projection, "--output", "json"])
    if metadata.get("arn") != target["arn"] or metadata.get("stage") != target["stage"]:
        raise Refusal("runtime", "identity_guard")
    app = json.loads(metadata.get("app", ""))
    if app.get("name") != "waka" or app.get("stage") != target["stage"]:
        raise Refusal("app", "identity_guard")
    uri = metadata.get("db")
    if not isinstance(uri, str) or digest(uri.encode()) != manifest.get("approvedDbSha256") or not common.fingerprint_matches(target, digest(uri.encode())):
        raise Refusal("database", "independent_fingerprint_guard")
    parsed = urlparse(uri)
    if parsed.scheme not in ["postgres", "postgresql"] or not parsed.hostname or not parsed.hostname.endswith(".neon.tech") or "us-east-1" not in parsed.hostname or "-pooler" not in parsed.hostname:
        raise Refusal("database", "development_topology_guard")
    privacy = {"dataCollection": metadata.get("collection") or None, "requireZdr": metadata.get("zdr") or None}
    if privacy["dataCollection"] not in [None, "deny"] or privacy["requireZdr"] not in [None, "0", "1"]:
        raise Refusal("privacy", "configuration_guard")
    if production and args.mode == "D1" and privacy["dataCollection"] != "deny":
        # Production memory is only sent with provider data collection denied.
        raise Refusal("privacy", "production_data_collection_must_deny")
    payload = {"mode": args.mode, "invocationId": args.invocation, "manifest": manifest,
               "manifestSha256": args.approved_manifest_sha, "dbUrl": uri, "privacy": privacy,
               "attestation": {"accountId": target["account"], "stage": target["stage"], "workerArn": target["arn"],
                               "appName": target["appName"], "appStage": target["appStage"]}}
    if args.mode == "D1":
        if not isinstance(metadata.get("router"), str) or len(metadata["router"]) < 8:
            raise Refusal("credential", "missing_runtime_credential")
        payload["apiKey"] = metadata["router"]
    if production and args.mode in MUTATING_MODES:
        # A separate typed confirmation per mutating invocation, after the
        # worker/DB attestation and before the child can write or call out.
        # The hashed child verifies the resulting token again.
        lines = [f"PRODUCTION {args.mode}. Attested {common.identity_string(target)}; DB fingerprint matches the reviewed production pin.",
                 f"Manifest {args.approved_manifest_sha[:12]}: {len(manifest['profiles'])} profile(s) of one account."]
        if args.mode == "D1_prepare":
            lines.append(f"Writes metadata only: building space and missing work rows for at most {manifest['maxInventoryCells']} cells. No provider call.")
        elif args.mode == "R1_signal":
            lines.append("Renews one known failed signal's work metadata. No provider call and NO worker wake in production: "
                         "the next ordinary worker event runs that signal's embedding (one call, at most 48,000 input bytes) and its "
                         "ordinary derivation, under the existing per-account count limits. That spend is not covered by any D1 cap.")
        else:
            lines += [f"PAID: at most {manifest['maxCellsPerInvocation']} cells this invocation; manifest-wide at most {manifest['maxRequests']} requests and {manifest['maxFormattedInputBytes']} formatted input bytes.",
                      f"Worst case for this manifest: {manifest['maxFormattedInputBytes']} bytes >= tokens at USD{caps['priceUsdPerMillion']}/M = USD{caps['worstCaseUsd']:.4f} (your cap USD{caps['maxSpendUsd']}). Not an invoice.",
                      common.DATA_NOTICE,
                      f"Worker OpenRouter privacy settings: data_collection={privacy['dataCollection'] or 'unset'}, require_zdr={privacy['requireZdr'] or 'unset'}."]
        payload["confirmation"] = common.confirm(lines, args.mode, args.approved_manifest_sha, args.invocation)
        if caps:
            payload["caps"] = {k: caps[k] for k in ["maxProfiles", "maxCells", "maxSpendUsd", "priceUsdPerMillion"]}
        # The human may have waited: the manifest must still be live.
        if common.seconds_left(manifest["expiresAt"]) <= 20:
            raise Refusal("manifest", "approval_expired")
    env = {k: v for k, v in os.environ.items() if k in ["PATH", "LANG", "LC_ALL", "TZ"]}
    env["WAKA_BACKGROUND_JOB_AUTODRAIN"] = "0"
    CHILD_STARTED = True
    result = subprocess.run(["node", bundle, "--execute", "--approved-sha", args.approved_bundle_sha], input=json.dumps(payload), capture_output=True, text=True, env=env, timeout=75)
    metadata.clear(); payload.clear(); uri = None
    if len(result.stdout.encode()) > 65536:
        raise Refusal("runner", "receipt_size")
    receipt = json.loads(result.stdout)
    if not isinstance(receipt, dict) or not isinstance(receipt.get("passed"), bool):
        raise Refusal("runner", "invalid_receipt")
    wake = {"attempted": False, "accepted": False}
    if args.mode == "R1_signal" and result.returncode == 0 and receipt["passed"]:
        if receipt.get("bundleSha256") != args.approved_bundle_sha or receipt.get("manifestSha256") != args.approved_manifest_sha or receipt.get("mode") != args.mode:
            raise Refusal("runner", "recovery_receipt_identity")
        recovery = receipt.get("receipt")
        if not isinstance(recovery, dict) or type(recovery.get("renewedCells")) is not int or recovery["renewedCells"] not in [0, 1]:
            raise Refusal("runner", "invalid_recovery_receipt")
        if recovery["renewedCells"] == 1 and production:
            # The production worker wake drains every account's eligible
            # backlog; the operator never sends it. Ordinary events run it.
            wake["deferredToNextWorkerEvent"] = True
        elif recovery["renewedCells"] == 1:
            # The child has committed metadata and terminated. Never import
            # the local app queue or dispatch a model inside the operator.
            # One asynchronous wake uses only this freshly attested worker.
            wake["attempted"] = True
            try:
                response = aws("wake", ["lambda", "invoke", "--region", "us-west-2",
                    "--function-name", target["arn"], "--invocation-type", "Event",
                    "--payload", '{"mode":"enqueue"}', "--cli-binary-format", "raw-in-base64-out",
                    "--query", "{status:StatusCode}", "--output", "json", "/dev/null"])
                wake["accepted"] = response.get("status") == 202
            except (Refusal, subprocess.TimeoutExpired):
                # Metadata is confirmed; an uncertain wake is not rollback
                # and does not authorize replaying either mutation or HTTP.
                wake["accepted"] = False
    report = {"operatorIdentityVerified": True, "mode": args.mode,
              "bundleSha256": args.approved_bundle_sha, "childExit": result.returncode,
              "stderrPresent": bool(result.stderr), "receipt": receipt,
              "workerWake": wake, "automaticRetryAuthorized": False}
    if result.returncode != 0 or not receipt["passed"]:
        report.update(common.failure_after_spawn(args.mode))
    print(json.dumps(report))
    if wake["attempted"] and not wake["accepted"]:
        return 1
    return result.returncode


def failure(phase, code):
    body = {"passed": False, "phase": phase, "code": code, "retryAuthorized": False}
    if CHILD_STARTED:
        body.update(common.failure_after_spawn(MODE[0]))
    return body


MODE = [None]
if __name__ == "__main__":
    MODE[0] = next((sys.argv[i + 1] for i, v in enumerate(sys.argv[:-1]) if v == "--mode"), None)
    try:
        sys.exit(main())
    except Refusal as error:
        print(json.dumps(failure(error.phase, error.code))); sys.exit(1)
    except subprocess.TimeoutExpired:
        print(json.dumps(failure("operator", "deadline"))); sys.exit(1)
    except Exception:
        print(json.dumps(failure("operator", "operator_refused"))); sys.exit(1)
