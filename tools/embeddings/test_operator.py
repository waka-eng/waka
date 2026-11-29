"""Hermetic operator contract tests. All subprocess/AWS seams are fake."""
import contextlib
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid

source = Path(__file__).with_name("shadow_operator.py")
spec = importlib.util.spec_from_file_location("embedding_shadow_operator", source)
operator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator)


class OperatorContract(unittest.TestCase):
    def run_case(self, mode="D0", changed=None, renewed=1, wake_ok=True, child_ok=True, receipt_change=None, wake_unknown=False):
        with tempfile.TemporaryDirectory(prefix="waka-embedding-operator-fake-") as folder:
            folder = Path(folder)
            bundle = folder / "bundle.mjs"; bundle.write_text("// fixed fake bundle")
            uri = "postgres" + "://synthetic:synthetic@ep-dev-pooler.us-east-1.aws.neon.tech/waka?sslmode=require"
            manifest = {"version": "embedding2-shadow-v1", "approvedDbSha256": operator.digest(uri.encode()), "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()}
            path = folder / "manifest.json"
            raw = json.dumps(manifest, separators=(",", ":")).encode(); path.write_bytes(raw); path.chmod(0o600)
            args = [str(source), "--execute-reviewed", "--bundle", str(bundle), "--manifest", str(path), "--mode", mode,
                    "--invocation", str(uuid.uuid4()), "--approved-bundle-sha", operator.digest(bundle.read_bytes()),
                    "--approved-manifest-sha", operator.digest(raw), "--approved-operator-sha", operator.digest(source.read_bytes())]
            child_inputs = []; wake_calls = []

            def run(command, **kwargs):
                if command[:2] == ["aws", "sts"]:
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"account": operator.ACCOUNT}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "invoke"]:
                    self.assertEqual(mode, "R1_signal"); self.assertEqual(len(child_inputs), 1)
                    self.assertEqual(command[command.index("--function-name") + 1], operator.ARN)
                    self.assertEqual(command[command.index("--invocation-type") + 1], "Event")
                    self.assertEqual(command[command.index("--payload") + 1], '{"mode":"enqueue"}')
                    self.assertEqual(command[-1], "/dev/null"); wake_calls.append(command)
                    self.assertEqual(kwargs["env"]["AWS_MAX_ATTEMPTS"], "1")
                    if wake_unknown: raise operator.subprocess.TimeoutExpired(command, 20)
                    return type("Result", (), {"returncode": 0 if wake_ok else 1, "stdout": json.dumps({"status": 202}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "get-function-configuration"]:
                    query = command[command.index("--query") + 1]
                    self.assertIn("DB_CONNECTION_URL", query)
                    self.assertEqual("OPENROUTER_API_KEY" in query, mode == "D1")
                    self.assertNotIn("GEMINI_API_KEY", query)
                    metadata = {"arn": operator.ARN, "app": json.dumps({"name": "waka", "stage": "development"}), "stage": "development", "db": uri}
                    if mode == "D1": metadata["router"] = "SYNTHETIC_ROUTER_DO_NOT_PRINT"
                    metadata.update(changed or {})
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps(metadata), "stderr": ""})()
                self.assertEqual(command[0], "node")
                self.assertNotIn("DB_CONNECTION_URL", kwargs["env"])
                self.assertNotIn("OPENROUTER_API_KEY", kwargs["env"])
                self.assertEqual(kwargs["env"]["WAKA_BACKGROUND_JOB_AUTODRAIN"], "0")
                body = json.loads(kwargs["input"]); child_inputs.append(body)
                self.assertEqual("apiKey" in body, mode == "D1")
                receipt = {"passed": child_ok, "bundleSha256": args[args.index("--approved-bundle-sha")+1], "manifestSha256": args[args.index("--approved-manifest-sha")+1], "mode": mode, "receipt": {"providerCalls": 0, "renewedCells": renewed}}
                receipt.update(receipt_change or {})
                return type("Result", (), {"returncode": 0 if child_ok else 1, "stdout": json.dumps(receipt), "stderr": "PRIVATE_FAKE_BODY"})()

            output = io.StringIO()
            with patch.object(operator.sys, "argv", args), patch.object(operator.subprocess, "run", side_effect=run), patch.object(operator.subprocess, "check_output", return_value="v20.20.2\n"), patch.dict(os.environ, {"AWS_REGION": "us-west-2", "AWS_DEFAULT_REGION": "us-west-2"}, clear=True), contextlib.redirect_stdout(output):
                if changed:
                    with self.assertRaises(operator.Refusal): operator.main()
                    self.assertEqual(child_inputs, [])
                elif receipt_change:
                    with self.assertRaises(operator.Refusal): operator.main()
                    self.assertEqual(len(child_inputs), 1); self.assertEqual(wake_calls, [])
                else:
                    self.assertEqual(operator.main(), 0 if wake_ok and child_ok and not wake_unknown else 1)
                    self.assertEqual(len(child_inputs), 1)
                    self.assertEqual(len(wake_calls), 1 if mode == "R1_signal" and renewed == 1 and child_ok else 0)
                    if mode == "R1_signal" and child_ok:
                        self.assertTrue(json.loads(output.getvalue())["receipt"]["passed"])
                        self.assertEqual(json.loads(output.getvalue())["workerWake"]["accepted"], renewed == 1 and wake_ok and not wake_unknown)
            self.assertNotIn(uri, output.getvalue()); self.assertNotIn("SYNTHETIC_ROUTER", output.getvalue()); self.assertNotIn("PRIVATE_FAKE_BODY", output.getvalue())

    def test_d0_does_not_request_or_forward_provider_key(self): self.run_case()
    def test_metadata_prepare_does_not_request_provider_key(self): self.run_case("D1_prepare")
    def test_signal_metadata_recovery_does_not_request_provider_key(self): self.run_case("R1_signal")
    def test_signal_no_renewal_does_not_invoke_worker(self): self.run_case("R1_signal", renewed=0)
    def test_signal_wake_failure_never_replays_confirmed_metadata(self): self.run_case("R1_signal", wake_ok=False)
    def test_signal_unknown_wake_ack_never_replays_confirmed_metadata(self): self.run_case("R1_signal", wake_unknown=True)
    def test_failed_child_never_wakes(self): self.run_case("R1_signal", child_ok=False)
    def test_signal_receipt_requires_exact_bundle_manifest_and_mode(self):
        for change in [{"bundleSha256": "0"*64}, {"manifestSha256": "0"*64}, {"mode": "D1"}]:
            self.run_case("R1_signal", receipt_change=change)
    def test_paid_mode_only_forwards_attested_same_stage_key_in_stdin(self): self.run_case("D1")
    def test_different_database_is_rejected_before_child(self): self.run_case(changed={"db": "postgres" + "://synthetic:synthetic@ep-other-pooler.us-east-1.aws.neon.tech/waka"})
    def test_production_or_foreign_runtime_is_rejected_before_child(self):
        self.run_case(changed={"stage": "production"})
        self.run_case(changed={"arn": operator.ARN + "-foreign"})


class ProductionTarget(unittest.TestCase):
    """Production is explicit: exact typed identity, reviewed source pin,
    operator caps for D1 and a typed confirmation per mutating invocation."""
    URI = "postgres" + "://synthetic:PRIVATE_SYNTHETIC_PASSWORD@ep-prod-pooler.us-east-1.aws.neon.tech/waka?sslmode=require"
    IDENTITY = "production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk"

    def call(self, mode="D0", extra=None, pin=True, identity=IDENTITY, manifest_change=None, runtime_change=None, answer=None, caps=True):
        events = []; child_inputs = []
        prod = operator.TARGETS["production"]
        with tempfile.TemporaryDirectory(prefix="waka-embedding-operator-fake-") as folder:
            folder = Path(folder)
            bundle = folder / "bundle.mjs"; bundle.write_text("// fixed fake bundle")
            manifest = {"version": "embedding2-shadow-v1", "profiles": [{"id": str(uuid.uuid4()), "epoch": "0"}],
                        "approvedDbSha256": operator.digest(self.URI.encode()), "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
                        "maxInventoryCells": 10, "maxCellsPerInvocation": 5, "maxRequests": 10, "maxFormattedInputBytes": 1000000, "operationalAllowanceUsd": 0.5}
            manifest.update(manifest_change or {})
            path = folder / "manifest.json"; raw = json.dumps(manifest, separators=(",", ":")).encode(); path.write_bytes(raw); path.chmod(0o600)
            args = [str(source), "--execute-reviewed", "--bundle", str(bundle), "--manifest", str(path), "--mode", mode,
                    "--invocation", str(uuid.uuid4()), "--approved-bundle-sha", operator.digest(bundle.read_bytes()),
                    "--approved-manifest-sha", operator.digest(raw), "--approved-operator-sha", operator.digest(source.read_bytes()), "--target", "production"]
            if identity is not None: args += ["--expect-identity", identity]
            if mode == "D1" and caps: args += ["--max-profiles", "1", "--max-cells", "5", "--max-spend-usd", "1", "--price-usd-per-million", "0.20"]
            args += extra or []
            phrase = f"{mode} production {operator.digest(raw)[:12]}"

            def run(command, **kwargs):
                events.append(command[0] + ":" + command[1])
                if command[:2] == ["aws", "sts"]:
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"account": "182498323408"}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "invoke"]:
                    self.assertEqual(command[command.index("--function-name") + 1], prod["arn"])
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"status": 202}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "get-function-configuration"]:
                    self.assertEqual(command[command.index("--function-name") + 1], "waka-production-BackgroundWorkerFunction-bantheuk")
                    metadata = {"arn": prod["arn"], "app": json.dumps({"name": "waka", "stage": "production"}), "stage": "production", "db": self.URI}
                    if mode == "D1": metadata.update({"router": "SYNTHETIC_ROUTER_DO_NOT_PRINT", "collection": "deny"})
                    metadata.update(runtime_change or {})
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps(metadata), "stderr": ""})()
                body = json.loads(kwargs["input"]); child_inputs.append(body)
                receipt = {"passed": True, "bundleSha256": args[args.index("--approved-bundle-sha") + 1], "manifestSha256": args[args.index("--approved-manifest-sha") + 1], "mode": mode, "receipt": {"renewedCells": 1}}
                return type("Result", (), {"returncode": 0, "stdout": json.dumps(receipt), "stderr": ""})()

            out, err = io.StringIO(), io.StringIO()
            confirmation = patch.object(operator, "read_confirmation", side_effect=(lambda: phrase if answer is True else answer) if isinstance(answer, (bool, str)) else operator.Refusal("confirmation", "confirmation_required"))
            with patch.object(operator.sys, "argv", args), patch.object(operator.subprocess, "run", side_effect=run), patch.object(operator.subprocess, "check_output", return_value="v20.20.2\n"), \
                 patch.dict(os.environ, {"AWS_REGION": "us-west-2", "AWS_DEFAULT_REGION": "us-west-2"}, clear=True), patch.dict(prod, {"db": operator.digest(self.URI.encode()) if pin else ""}), \
                 confirmation as asked, contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try: code = operator.main(); refusal = None
                except operator.Refusal as error: code = None; refusal = error.code
            for text in [out.getvalue(), err.getvalue()]:
                self.assertNotIn("PRIVATE_SYNTHETIC_PASSWORD", text); self.assertNotIn("SYNTHETIC_ROUTER", text); self.assertNotIn(manifest["profiles"][0]["id"], text)
            return {"code": code, "refusal": refusal, "events": events, "children": child_inputs, "asked": asked.call_count, "stderr": err.getvalue()}

    def test_production_refuses_while_db_fingerprint_is_unpinned_before_any_tool(self):
        self.assertEqual(operator.TARGETS["production"]["db"], "")
        r = self.call(pin=False); self.assertEqual(r["refusal"], "production_unpinned"); self.assertEqual(r["events"], [])

    def test_production_refuses_without_exact_typed_identity_before_any_tool(self):
        for identity in [None, "", "production", self.IDENTITY.replace("bantheuk", "other"), "development:182498323408:waka-development-BackgroundWorkerFunction-xxbrbmcx", self.IDENTITY + " "]:
            r = self.call(identity=identity); self.assertEqual(r["refusal"], "production_identity", identity); self.assertEqual(r["events"], [])

    def test_production_read_attests_production_worker_without_confirmation_or_key(self):
        r = self.call("D0")
        self.assertEqual(r["code"], 0); self.assertEqual(r["asked"], 0); self.assertEqual(len(r["children"]), 1)
        self.assertEqual(r["children"][0]["attestation"], {"accountId": "182498323408", "stage": "production", "workerArn": operator.TARGETS["production"]["arn"], "appName": "waka", "appStage": "production"})
        self.assertNotIn("apiKey", r["children"][0])

    def test_production_refuses_development_or_foreign_runtime_before_child(self):
        for change in [{"stage": "development"}, {"app": json.dumps({"name": "waka", "stage": "development"})}, {"arn": operator.ARN}, {"db": self.URI.replace("ep-prod", "ep-other")}]:
            r = self.call(runtime_change=change); self.assertIsNotNone(r["refusal"]); self.assertEqual(r["children"], [])

    def test_production_manifest_must_carry_the_reviewed_pin(self):
        r = self.call(manifest_change={"approvedDbSha256": "a" * 64}); self.assertEqual(r["refusal"], "pinned_fingerprint_guard"); self.assertEqual(r["events"], [])

    def test_production_d1_requires_operator_caps_before_any_tool(self):
        r = self.call("D1", caps=False); self.assertEqual(r["refusal"], "production_caps_required"); self.assertEqual(r["events"], [])
        r = self.call("D1", caps=False, extra=["--max-profiles", "1"]); self.assertEqual(r["refusal"], "caps_incomplete")

    def test_production_d1_caps_refuse_oversized_manifest_or_spend(self):
        cases = [({"profiles": [{"id": str(uuid.uuid4()), "epoch": "0"}, {"id": str(uuid.uuid4()), "epoch": "0"}]}, None, "manifest_exceeds_cap"),
                 ({"maxCellsPerInvocation": 6}, None, "manifest_exceeds_cap"),
                 ({"maxFormattedInputBytes": 6000000}, None, "spend_exceeds_cap"),
                 ({"operationalAllowanceUsd": 2}, None, "spend_exceeds_cap"),
                 (None, ["--price-usd-per-million", "0.10"], "caps_invalid"),
                 (None, ["--max-spend-usd", "0"], "caps_invalid"),
                 (None, ["--max-profiles", "33"], "caps_invalid"),
                 (None, ["--max-cells", "x"], "caps_invalid")]
        for manifest_change, extra, expected in cases:
            r = self.call("D1", manifest_change=manifest_change, extra=extra)
            self.assertEqual(r["refusal"], expected, (manifest_change, extra)); self.assertEqual(r["events"], [])

    def test_production_mutation_needs_typed_confirmation_before_child(self):
        for mode in ["D1_prepare", "D1", "R1_signal"]:
            with self.subTest(mode=mode):
                missing = self.call(mode); self.assertEqual(missing["refusal"], "confirmation_required"); self.assertEqual(missing["children"], []); self.assertEqual(missing["asked"], 1)
                wrong = self.call(mode, answer="yes"); self.assertEqual(wrong["refusal"], "confirmation_refused"); self.assertEqual(wrong["children"], [])
                ok = self.call(mode, answer=True); self.assertEqual(ok["code"], 0); self.assertEqual(len(ok["children"]), 1)
                self.assertIn("PRODUCTION " + mode, ok["stderr"])
                self.assertEqual("apiKey" in ok["children"][0], mode == "D1")
                self.assertEqual(ok["events"].count("aws:lambda") == 2, mode == "R1_signal")

    def test_production_d1_prints_data_and_spend_notice_before_asking(self):
        r = self.call("D1", answer=True); notice = r["stderr"]
        for words in ["OpenRouter", "google/gemini-embedding-2", "saved text", "reflection", "transcripts", "signal statement", "USD0.2000", "your cap USD1.0", "data_collection=deny", "require_zdr=unset", "Not an invoice"]:
            self.assertIn(words, notice)

    def test_real_confirmation_refuses_without_an_interactive_terminal(self):
        with patch.object(operator.sys, "stdin", io.StringIO("D1 production 000000000000\n")):
            with self.assertRaises(operator.Refusal) as caught: operator.read_confirmation()
            self.assertEqual(caught.exception.code, "confirmation_required")

    def test_development_default_is_unchanged_and_never_asks(self):
        with patch.object(operator, "read_confirmation") as asked:
            OperatorContract("test_paid_mode_only_forwards_attested_same_stage_key_in_stdin").run_case("D1")
            OperatorContract("test_d0_does_not_request_or_forward_provider_key").run_case("R1_signal")
            asked.assert_not_called()

    def test_pins_match_every_wrapper_and_the_bundled_ts_targets(self):
        import re
        here = source.parent; ts = (here / "operator-targets.ts").read_text()
        prod_ts = re.search(r"production:\{([^}]*)\}", ts).group(1); dev_ts = re.search(r"development:\{([^}]*)\}", ts).group(1)
        for name in ["shadow_operator.py", "coverage_operator.py", "cutover_operator.py"]:
            text = (here / name).read_text()
            db = re.search(r"PRODUCTION_DB_SHA ?= ?['\"]([a-f0-9]*)['\"]", text).group(1)
            worker = re.search(r"PRODUCTION_(?:FUNCTION|WORKER) ?= ?['\"]([^'\"]+)['\"]", text).group(1)
            account = re.search(r"PRODUCTION_ACCOUNT ?= ?['\"](\d{12})['\"]", text).group(1)
            self.assertIn(f"dbSha256:'{db}'", prod_ts, name); self.assertIn(f"function:{worker}'", prod_ts, name); self.assertIn(f"accountId:'{account}'", prod_ts, name)
            self.assertIn("xxbrbmcx", dev_ts); self.assertIn("6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda", dev_ts)


if __name__ == "__main__": unittest.main()
