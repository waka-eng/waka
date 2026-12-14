"""Hermetic operator contract tests. All subprocess/AWS seams are fake.
The development pin is patched to the synthetic URI hash (explicit seam, not
target attestation); production pins are patched the same way per case."""
import contextlib
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import sys
import unittest
from unittest.mock import patch
import uuid

source = Path(__file__).with_name("shadow_operator.py")
spec = importlib.util.spec_from_file_location("embedding_shadow_operator", source)
operator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(operator)
# Receipt files go to a private temp folder, never the real ~/receipts.
import atexit as _atexit, shutil as _shutil, tempfile as _tempfile
operator.common.RECEIPTS_DIR=_tempfile.mkdtemp(prefix='waka-test-receipts-');_atexit.register(_shutil.rmtree,operator.common.RECEIPTS_DIR,True)


class OperatorContract(unittest.TestCase):
    def run_case(self, mode="D0", changed=None, renewed=1, wake_ok=True, child_ok=True, receipt_change=None, wake_unknown=False):
        with tempfile.TemporaryDirectory(prefix="waka-embedding-operator-fake-") as folder:
            folder = Path(folder)
            bundle = folder / "bundle.mjs"; bundle.write_text("// fixed fake bundle")
            uri = "postgres" + "://synthetic:synthetic@ep-dev-pooler.us-east-1.aws.neon.tech/waka?sslmode=require"
            manifest = {"version": "embedding2-shadow-v1", "approvedDbSha256": operator.common.digest(uri.encode()), "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()}
            path = folder / "manifest.json"
            raw = json.dumps(manifest, separators=(",", ":")).encode(); path.write_bytes(raw); path.chmod(0o600)
            args = [str(source), "--execute-reviewed", "--bundle", str(bundle), "--manifest", str(path), "--mode", mode,
                    "--invocation", str(uuid.uuid4()), "--approved-bundle-sha", operator.common.digest(bundle.read_bytes()),
                    "--approved-manifest-sha", operator.common.digest(raw), "--approved-operator-sha", operator.common.digest(source.read_bytes())]
            child_inputs = []; wake_calls = []

            def run(command, **kwargs):
                if command[:2] == ["aws", "sts"]:
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"account": operator.ACCOUNT}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "invoke"]:
                    self.assertEqual(mode, "R1_signal"); self.assertEqual(len(child_inputs), 1)
                    self.assertEqual(command[command.index("--function-name") + 1], operator.ARN)
                    self.assertEqual(command[command.index("--invocation-type") + 1], "Event")
                    self.assertEqual(command[command.index("--payload") + 1], '{"mode":"enqueue"}')
                    self.assertIn("/dev/null", command); wake_calls.append(command)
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
            with patch.object(operator.sys, "argv", args), patch.object(operator.subprocess, "run", side_effect=run), patch.object(operator.common, "run_child", side_effect=lambda argv, **kw: (run(argv, **kw), {"deadlineReached": False, "killed": False, "childReceiptFile": None})), patch.object(operator.common, "run_child", side_effect=lambda argv, **kw: (run(argv, **kw), {"deadlineReached": False, "killed": False, "childReceiptFile": None})), patch.object(operator.subprocess, "check_output", return_value="v20.20.2\n"), patch.dict(os.environ, {"AWS_REGION": "us-west-2", "AWS_DEFAULT_REGION": "us-west-2"}, clear=True), patch.dict(operator.TARGETS["development"], {"db": operator.common.digest(uri.encode())}), contextlib.redirect_stdout(output):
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


class OwnedChild(unittest.TestCase):
    """Real local python children (no node, network or AWS): signal, deadline
    and receipt-file behaviour of the shared owned-child runner."""
    def setUp(self):
        import signal
        self.signal = signal; c = operator.common
        self.saved = {n: signal.getsignal(getattr(signal, n)) for n in ["SIGINT", "SIGTERM", "SIGHUP"]}
        c.install_interrupt_handlers(); c.STATE.update(childStarted=False, child=None); c.RECEIPT["path"] = None
        self.folder = tempfile.mkdtemp(prefix="waka-owned-child-")

    def tearDown(self):
        for n, h in self.saved.items(): self.signal.signal(getattr(self.signal, n), h)
        operator.common.STATE.update(childStarted=False, child=None); operator.common.RECEIPT["path"] = None
        pid = Path(self.folder, "pid")
        if pid.exists():
            try: os.kill(int(pid.read_text()), self.signal.SIGKILL)
            except ProcessLookupError: pass
        import shutil; shutil.rmtree(self.folder, ignore_errors=True)

    def child(self, seconds, read=True):
        code = f"import os,sys,time;open({str(Path(self.folder, 'pid'))!r},'w').write(str(os.getpid()));{'sys.stdin.read();' if read else 'sys.stdin.close();'}time.sleep({seconds});print(os.getsid(0),end='')"
        return [sys.executable, "-c", code]

    def later(self, *signals, after=0.2):
        import threading
        def send():
            for sig in signals:
                os.kill(os.getpid(), sig); import time; time.sleep(0.05)
        threading.Timer(after, send).start()

    def run_child(self, seconds, deadline=10, hard_kill=False, read=True, payload="x"):
        return operator.common.run_child(self.child(seconds, read), input=payload, env=dict(os.environ), deadline=deadline, hard_kill=hard_kill, tool="test")

    def test_signals_during_a_child_are_ignored_and_it_finishes_in_its_own_session_writing_a_private_file(self):
        self.later(self.signal.SIGINT, self.signal.SIGINT, self.signal.SIGTERM, self.signal.SIGHUP)
        r, status = self.run_child(0.8)
        self.assertEqual(r.returncode, 0); self.assertNotEqual(int(r.stdout), os.getsid(0)); self.assertFalse(status["killed"])
        self.assertEqual(Path(status["childReceiptFile"]).read_text(), r.stdout); self.assertEqual(oct(os.stat(status["childReceiptFile"]).st_mode & 0o777), "0o600")
        self.assertEqual(self.signal.getsignal(self.signal.SIGINT), self.signal.SIG_IGN)  # ignored for the rest of the run

    def test_hard_kill_child_is_killed_and_reaped_at_its_deadline_even_with_signals(self):
        self.later(self.signal.SIGINT, self.signal.SIGHUP)
        r, status = self.run_child(5, deadline=0.6, hard_kill=True)
        self.assertTrue(status["deadlineReached"]); self.assertTrue(status["killed"]); self.assertLess(r.returncode, 0)
        with self.assertRaises(ProcessLookupError): os.kill(int(Path(self.folder, "pid").read_text()), 0)

    def test_deadline_without_hard_kill_leaves_the_child_running(self):
        r, status = self.run_child(3, deadline=0.5)
        self.assertIsNone(r); self.assertTrue(status["deadlineReached"]); os.kill(int(Path(self.folder, "pid").read_text()), 0)

    def test_a_child_that_stops_reading_early_still_returns_its_own_receipt(self):
        r, status = self.run_child(0.1, read=False, payload="x" * 1000000)
        self.assertEqual(r.returncode, 0); self.assertTrue(r.stdout)

    def test_signal_with_no_child_running_interrupts_at_once(self):
        with self.assertRaises(operator.common.Interrupted): os.kill(os.getpid(), self.signal.SIGTERM); import time; time.sleep(0.2)

    def test_receipt_file_is_written_privately_before_printing_and_never_replaced(self):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            operator.common.finish("test", {"passed": False, "code": "x"}); operator.common.finish("test", {"passed": False, "code": "y"})
        first = Path(operator.common.RECEIPT["path"]); second = Path(str(first)[:-5] + ".1.json")
        self.assertEqual(json.loads(first.read_text())["code"], "x"); self.assertEqual(json.loads(second.read_text())["code"], "y")
        self.assertEqual(oct(first.stat().st_mode & 0o777), "0o600"); self.assertFalse(Path(str(first) + ".pending").exists())
        self.assertEqual([json.loads(l)["code"] for l in out.getvalue().splitlines()], ["x", "y"])
        self.assertIn(f"receipt file: {first}", err.getvalue()); self.assertIn(f"receipt file: {second}", err.getvalue())

    def test_unwritable_receipt_still_prints_and_never_claims_a_path(self):
        c = operator.common; out, err = io.StringIO(), io.StringIO()
        with patch.object(c, "private_file", side_effect=OSError("read-only")), contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            self.assertIsNone(c.finish("test", {"passed": False, "code": "z"}))
        self.assertEqual(json.loads(out.getvalue())["code"], "z"); self.assertIn("receipt file NOT written (OSError)", err.getvalue()); self.assertNotIn("receipt file: /", err.getvalue())

    def test_receipts_dir_refuses_symlinks_and_foreign_dirs_and_creates_0700(self):
        c = operator.common; base = Path(self.folder)
        with patch.object(c, "RECEIPTS_DIR", str(base / "new")):
            self.assertEqual(oct(c.receipts_dir().stat().st_mode & 0o777), "0o700")
        (base / "real").mkdir(); (base / "link").symlink_to(base / "real")
        with patch.object(c, "RECEIPTS_DIR", str(base / "link")):
            with self.assertRaises(c.Refusal) as caught: c.receipts_dir()
            self.assertEqual(caught.exception.code, "receipts_dir_unsafe")
        (base / "file").write_text("x")
        with patch.object(c, "RECEIPTS_DIR", str(base / "file")):
            with self.assertRaises(c.Refusal): c.receipts_dir()
        with patch.object(c, "RECEIPTS_DIR", str(base / "real")), patch.object(c.os, "getuid", return_value=os.getuid() + 1):
            with self.assertRaises(c.Refusal): c.receipts_dir()


class ProductionTarget(unittest.TestCase):
    """Production is explicit: exact typed identity, reviewed source pin,
    operator caps for D1, a typed confirmation per mutating invocation whose
    token reaches the hashed child, and no production worker wake."""
    URI = "postgres" + "://synthetic:PRIVATE_SYNTHETIC_PASSWORD@ep-prod-pooler.us-east-1.aws.neon.tech/waka?sslmode=require"
    IDENTITY = "production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk"

    def call(self, mode="D0", extra=None, pin=True, identity=IDENTITY, manifest_change=None, runtime_change=None, answer=None, caps=True, target="production", child_ok=True, swap_bundle=False, renewed=1, child_interrupt=False):
        events = []; child_inputs = []; executed = []
        prod = operator.TARGETS["production"]
        with tempfile.TemporaryDirectory(prefix="waka-embedding-operator-fake-") as folder:
            folder = Path(folder)
            bundle = folder / "bundle.mjs"; bundle.write_text("// fixed fake bundle")
            manifest = {"version": "embedding2-shadow-v1", "profiles": [{"id": str(uuid.uuid4()), "epoch": "0"}],
                        "approvedDbSha256": operator.common.digest(self.URI.encode()), "expiresAt": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
                        "maxInventoryCells": 10, "maxCellsPerInvocation": 5, "maxRequests": 10, "maxFormattedInputBytes": 1000000, "operationalAllowanceUsd": 0.5}
            manifest.update(manifest_change or {})
            path = folder / "manifest.json"; raw = json.dumps(manifest, separators=(",", ":")).encode(); path.write_bytes(raw); path.chmod(0o600)
            bundle_sha = operator.common.digest(bundle.read_bytes())
            args = [str(source), "--execute-reviewed", "--bundle", str(bundle), "--manifest", str(path), "--mode", mode,
                    "--invocation", str(uuid.uuid4()), "--approved-bundle-sha", bundle_sha,
                    "--approved-manifest-sha", operator.common.digest(raw), "--approved-operator-sha", operator.common.digest(source.read_bytes()), "--target", target]
            if identity is not None: args += ["--expect-identity", identity]
            if mode == "D1" and caps: args += ["--max-profiles", "1", "--max-cells", "5", "--max-spend-usd", "1", "--price-usd-per-million", "0.20"]
            args += extra or []
            phrase = f"{mode} production {operator.common.digest(raw)[:12]}"

            def run(command, **kwargs):
                events.append(command[0] + ":" + command[1])
                if command[:2] == ["aws", "sts"]:
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"account": "182498323408"}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "invoke"]:
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps({"status": 202}), "stderr": ""})()
                if command[:3] == ["aws", "lambda", "get-function-configuration"]:
                    self.assertEqual(command[command.index("--function-name") + 1], "waka-production-BackgroundWorkerFunction-bantheuk")
                    metadata = {"arn": prod["arn"], "app": json.dumps({"name": "waka", "stage": "production"}), "stage": "production", "db": self.URI}
                    if mode == "D1": metadata.update({"router": "SYNTHETIC_ROUTER_DO_NOT_PRINT", "collection": "deny"})
                    metadata.update(runtime_change or {})
                    if swap_bundle: bundle.write_text("// SWAPPED AFTER VERIFICATION")
                    return type("Result", (), {"returncode": 0, "stdout": json.dumps(metadata), "stderr": ""})()
                if child_interrupt: raise operator.common.Interrupted()
                executed.append(Path(command[1]).read_bytes())
                self.assertNotEqual(command[1], str(bundle))
                body = json.loads(kwargs["input"]); child_inputs.append(body)
                receipt = {"passed": child_ok, "bundleSha256": bundle_sha, "manifestSha256": args[args.index("--approved-manifest-sha") + 1], "mode": mode, "receipt": {"renewedCells": renewed}}
                return type("Result", (), {"returncode": 0 if child_ok else 1, "stdout": json.dumps(receipt), "stderr": ""})()

            out, err = io.StringIO(), io.StringIO()
            confirmation = patch.object(operator.common, "read_confirmation", side_effect=(lambda: phrase if answer is True else answer) if isinstance(answer, (bool, str)) else operator.Refusal("confirmation", "confirmation_required"))
            with patch.object(operator.sys, "argv", args), patch.object(operator.subprocess, "run", side_effect=run), patch.object(operator.common, "run_child", side_effect=lambda argv, **kw: (run(argv, **kw), {"deadlineReached": False, "killed": False, "childReceiptFile": None})), patch.object(operator.subprocess, "check_output", return_value="v20.20.2\n"), \
                 patch.dict(os.environ, {"AWS_REGION": "us-west-2", "AWS_DEFAULT_REGION": "us-west-2"}, clear=True), patch.dict(prod, {"db": operator.common.digest(self.URI.encode()) if pin else ""}), \
                 confirmation as asked, contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                try: code = operator.main(); refusal = None
                except operator.Refusal as error: code = None; refusal = error.code
                failure = operator.failure("x", refusal) if refusal else None
            for text in [out.getvalue(), err.getvalue(), json.dumps(failure)]:
                self.assertNotIn("PRIVATE_SYNTHETIC_PASSWORD", text); self.assertNotIn("SYNTHETIC_ROUTER", text); self.assertNotIn(manifest["profiles"][0]["id"], text)
            return {"code": code, "refusal": refusal, "events": events, "children": child_inputs, "executed": executed, "asked": asked.call_count, "stderr": err.getvalue(), "out": out.getvalue(), "failure": failure}

    def test_production_refuses_while_db_fingerprint_is_unpinned_before_any_tool(self):
        self.assertRegex(operator.TARGETS["production"]["db"], r"^(|[a-f0-9]{64})$")  # unpinned today, or a valid reviewed pin
        r = self.call(pin=False); self.assertEqual(r["refusal"], "production_unpinned"); self.assertEqual(r["events"], [])

    def test_production_refuses_without_exact_typed_identity_before_any_tool(self):
        for identity in [None, "", "production", self.IDENTITY.replace("bantheuk", "other"), "development:182498323408:waka-development-BackgroundWorkerFunction-xxbrbmcx", self.IDENTITY + " "]:
            r = self.call(identity=identity); self.assertEqual(r["refusal"], "production_identity", identity); self.assertEqual(r["events"], [])

    def test_development_attestation_can_never_reach_a_production_pinned_database(self):
        # Manifest carries the production pin while the target is development.
        r = self.call(target="development", identity=None); self.assertEqual(r["refusal"], "pinned_fingerprint_guard"); self.assertEqual(r["events"], [])
        with patch.dict(operator.TARGETS["development"], {"db": operator.common.digest(self.URI.encode())}):
            r = self.call(target="development", identity=None)  # dev pin == prod pin
        self.assertEqual(r["refusal"], "pin_collision"); self.assertEqual(r["events"], [])

    def test_production_read_attests_production_worker_without_confirmation_or_key(self):
        r = self.call("D0")
        self.assertEqual(r["code"], 0); self.assertEqual(r["asked"], 0); self.assertEqual(len(r["children"]), 1)
        self.assertEqual(r["children"][0]["attestation"], {"accountId": "182498323408", "stage": "production", "workerArn": operator.TARGETS["production"]["arn"], "appName": "waka", "appStage": "production"})
        for key in ["apiKey", "confirmation", "caps"]: self.assertNotIn(key, r["children"][0])

    def test_production_refuses_development_or_foreign_runtime_before_child(self):
        for change in [{"stage": "development"}, {"app": json.dumps({"name": "waka", "stage": "development"})}, {"arn": operator.ARN}, {"db": self.URI.replace("ep-prod", "ep-other")}]:
            r = self.call(runtime_change=change); self.assertIsNotNone(r["refusal"]); self.assertEqual(r["children"], [])

    def test_production_manifest_must_carry_the_reviewed_pin_and_short_expiry(self):
        r = self.call(manifest_change={"approvedDbSha256": "a" * 64}); self.assertEqual(r["refusal"], "pinned_fingerprint_guard"); self.assertEqual(r["events"], [])
        r = self.call(manifest_change={"expiresAt": (datetime.now(timezone.utc) + timedelta(hours=7)).isoformat()}); self.assertEqual(r["refusal"], "production_expiry"); self.assertEqual(r["events"], [])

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

    def test_production_d1_refuses_unless_provider_data_collection_is_denied(self):
        for collection in [None, ""]:
            r = self.call("D1", answer=True, runtime_change={"collection": collection})
            self.assertEqual(r["refusal"], "production_data_collection_must_deny"); self.assertEqual(r["children"], []); self.assertEqual(r["asked"], 0)

    def test_production_mutation_needs_typed_confirmation_and_passes_its_token(self):
        for mode in ["D1_prepare", "D1", "R1_signal"]:
            with self.subTest(mode=mode):
                missing = self.call(mode); self.assertEqual(missing["refusal"], "confirmation_required"); self.assertEqual(missing["children"], []); self.assertEqual(missing["asked"], 1)
                self.assertNotIn("childStarted", missing["failure"])
                wrong = self.call(mode, answer="yes"); self.assertEqual(wrong["refusal"], "confirmation_refused"); self.assertEqual(wrong["children"], [])
                ok = self.call(mode, answer=True); self.assertEqual(ok["code"], 0); self.assertEqual(len(ok["children"]), 1)
                self.assertIn("PRODUCTION " + mode, ok["stderr"])
                token = ok["children"][0]["confirmation"]
                self.assertEqual(set(token), {"phrase", "invocationId", "confirmedAt", "nonce"}); self.assertEqual(token["invocationId"], ok["children"][0]["invocationId"]); self.assertTrue(token["phrase"].startswith(mode + " production "))
                self.assertEqual("apiKey" in ok["children"][0], mode == "D1")
                self.assertEqual("caps" in ok["children"][0], mode == "D1")

    def test_production_signal_recovery_never_wakes_the_production_worker(self):
        r = self.call("R1_signal", answer=True)
        self.assertEqual(r["code"], 0); self.assertNotIn("aws:lambda-invoke", r["events"]); self.assertEqual(r["events"].count("aws:lambda"), 1)
        wake = json.loads(r["out"])["workerWake"]; self.assertEqual(wake, {"attempted": False, "accepted": False, "deferredToNextWorkerEvent": True})
        self.assertIn("NO worker wake in production", r["stderr"])

    def test_production_d1_prints_data_and_spend_notice_before_asking(self):
        r = self.call("D1", answer=True); notice = r["stderr"]
        for words in ["OpenRouter", "google/gemini-embedding-2", "saved text", "reflection", "transcripts", "signal statement", "USD0.2000", "your cap USD1.0", "data_collection=deny", "require_zdr=unset", "Not an invoice"]:
            self.assertIn(words, notice)

    def test_executes_only_the_verified_private_copy(self):
        ok = self.call("D0"); self.assertEqual(ok["executed"], [b"// fixed fake bundle"])
        # Read once at start: a later swap of the original path is never run.
        r = self.call("D0", swap_bundle=True); self.assertEqual(r["code"], 0); self.assertEqual(r["executed"], [b"// fixed fake bundle"])
        with tempfile.TemporaryDirectory() as folder:
            original = Path(folder) / "b.mjs"; original.write_bytes(b"VERIFIED")
            with operator.common.verified_bundle(str(original), operator.common.digest(b"VERIFIED")) as copy:
                original.write_bytes(b"SWAPPED"); self.assertEqual(Path(copy).read_bytes(), b"VERIFIED")
                self.assertEqual(oct(os.stat(copy).st_mode & 0o777), "0o400"); self.assertEqual(oct(os.stat(Path(copy).parent).st_mode & 0o777), "0o700")
            self.assertFalse(Path(copy).exists())

    def test_child_failure_after_spawn_reports_unknown_outcome_and_recovery(self):
        for mode, words in [("D1", "do not rerun"), ("D0", "read only")]:
            r = self.call(mode, answer=True, child_ok=False)
            report = json.loads(r["out"]); self.assertTrue(report["writeOrDispatchOutcomeMayBeUnknown"]); self.assertTrue(report["childStarted"]); self.assertIn(words, report["recovery"])

    def test_real_confirmation_refuses_without_an_interactive_terminal(self):
        with patch.object(operator.sys, "stdin", io.StringIO("D1 production 000000000000\n")):
            with self.assertRaises(operator.Refusal) as caught: operator.common.read_confirmation()
            self.assertEqual(caught.exception.code, "confirmation_required")

    def test_development_default_is_unchanged_and_never_asks(self):
        with patch.object(operator.common, "read_confirmation") as asked:
            OperatorContract("test_paid_mode_only_forwards_attested_same_stage_key_in_stdin").run_case("D1")
            OperatorContract("test_d0_does_not_request_or_forward_provider_key").run_case("R1_signal")
            asked.assert_not_called()

    def test_one_shared_table_is_pinned_by_every_wrapper_and_bundled_for_the_children(self):
        import re
        here = source.parent
        self.assertEqual(operator.common.TARGETS_SHA, operator.common.digest((here / "operator-targets.json").read_bytes()))
        common_sha = operator.common.digest((here / "operator_common.py").read_bytes())
        table = json.loads((here / "operator-targets.json").read_text())
        self.assertEqual(table["development"], {"accountId": "182498323408", "stage": "development", "worker": "waka-development-BackgroundWorkerFunction-xxbrbmcx", "appName": "waka", "appStage": "development", "dbSha256": "6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda"})
        self.assertEqual({k: v for k, v in table["production"].items() if k != "dbSha256"}, {"accountId": "182498323408", "stage": "production", "worker": "waka-production-BackgroundWorkerFunction-bantheuk", "appName": "waka", "appStage": "production"})
        for name in ["shadow_operator.py", "coverage_operator.py", "cutover_operator.py"]:
            text = (here / name).read_text()
            self.assertEqual(re.search(r"COMMON_SHA ?= ?['\"]([a-f0-9]{64})['\"]", text).group(1), common_sha, name + ": run tools/embeddings/sync_pins.py")
            self.assertNotRegex(text, r"PRODUCTION_DB_SHA|[a-f0-9]{64}'\s*$", name)
        self.assertIn("from './operator-targets.json'", (here / "operator-targets.ts").read_text())

    def test_pinned_production_entry_is_accepted_only_with_matching_identity(self):
        with patch.dict(operator.TARGETS["production"], {"db": "b" * 64}):
            self.assertIs(operator.common.select_target("production", self.IDENTITY), operator.TARGETS["production"])
            for identity in [None, self.IDENTITY.upper(), self.IDENTITY.replace("182498323408", "000000000000")]:
                with self.assertRaises(operator.Refusal) as caught: operator.common.select_target("production", identity)
                self.assertEqual(caught.exception.code, "production_identity")

    def test_pins_are_current(self):
        r = operator.subprocess.run([sys.executable, str(source.parent / "sync_pins.py"), "--check"], capture_output=True, text=True, timeout=10)
        self.assertEqual(r.returncode, 0, r.stdout); self.assertIn("pins current", r.stdout)

    def test_shared_attestation_refuses_each_mismatch_before_returning(self):
        c = operator.common; t = dict(c.TARGETS["production"])
        def attest(target, read):
            with patch.object(c, "aws", side_effect=read): return c.attest_worker(target)
        good = "postgres" + "://u:PRIVATE_P@ep-x-pooler.us-east-1.aws.neon.tech/db?sslmode=require"
        def reader(meta, account="182498323408"):
            return lambda args: {"account": account} if args[0] == "sts" else meta
        base = {"arn": t["arn"], "stage": "production", "app": json.dumps({"name": "waka", "stage": "production"}), "db": good}
        t["db"] = operator.common.digest(good.encode())
        with patch.dict(c.TARGETS["production"], {"db": t["db"]}):
            t = c.TARGETS["production"]
            self.assertEqual(attest(t, reader(base))["db"], good)
            cases = [(reader(base, "000000000000"), "account"), (reader({**base, "app": "{"}), "app"), (reader({**base, "stage": "development"}), "runtime"),
                     (reader({**base, "app": json.dumps({"name": "waka", "stage": "development"})}), "runtime"), (reader({**base, "arn": operator.ARN}), "runtime"),
                     (reader({**base, "db": good.replace("ep-x", "ep-y")}), "independent_fingerprint")]
            for read, code in cases:
                with self.assertRaises(operator.Refusal) as caught: attest(t, read)
                self.assertEqual(caught.exception.code, code)
            for bad in [good.replace("sslmode=require", "sslmode=disable"), good.replace("-pooler", ""), good.replace("us-east-1", "us-west-2"), good.replace("u:PRIVATE_P@", "")]:
                with patch.dict(c.TARGETS["production"], {"db": operator.common.digest(bad.encode())}):
                    with self.assertRaises(operator.Refusal) as caught: attest(c.TARGETS["production"], reader({**base, "db": bad}))
                    self.assertEqual(caught.exception.code, "topology")

    def test_interrupt_after_spawn_prints_unknown_outcome_with_reconcile_recovery(self):
        import signal
        previous = {n: signal.getsignal(getattr(signal, n)) for n in ["SIGINT", "SIGTERM", "SIGHUP"]}
        try:
            operator.common.install_interrupt_handlers()
            with self.assertRaises(operator.common.Interrupted): signal.raise_signal(signal.SIGTERM)
        finally:
            for n, h in previous.items(): signal.signal(getattr(signal, n), h)
        with patch.object(operator, "MODE", ["D1"]):
            with self.assertRaises(operator.common.Interrupted): self.call("D1", answer=True, child_interrupt=True)
            body = operator.failure("operator", "interrupted")
        self.assertTrue(body["childStarted"]); self.assertTrue(body["writeOrDispatchOutcomeMayBeUnknown"]); self.assertIn("reconcileManifestHash", body["recovery"])

    def test_shared_aws_reader_is_bounded_and_never_returns_stderr(self):
        calls = []
        def run(command, **kw):
            calls.append((command, kw)); return type("R", (), {"returncode": 1, "stdout": "", "stderr": "PRIVATE AccessDeniedException"})()
        with patch.object(operator.subprocess, "run", side_effect=run):
            with self.assertRaises(operator.Refusal) as caught: operator.common.aws(["sts", "get-caller-identity"])
        self.assertEqual(caught.exception.code, "AccessDeniedException"); command, kw = calls[0]
        self.assertIn("--cli-connect-timeout", command); self.assertEqual(kw["timeout"], 12); self.assertEqual(kw["env"]["AWS_PAGER"], ""); self.assertEqual(kw["env"]["AWS_MAX_ATTEMPTS"], "1")

    def test_tampered_target_table_is_reported_as_targets_guard(self):
        with tempfile.TemporaryDirectory() as folder:
            for name in ["shadow_operator.py", "operator_common.py"]:
                (Path(folder) / name).write_bytes((source.parent / name).read_bytes())
            (Path(folder) / "operator-targets.json").write_text((source.parent / "operator-targets.json").read_text().replace("bantheuk", "tampered"))
            r = operator.subprocess.run([sys.executable, str(Path(folder) / "shadow_operator.py")], capture_output=True, text=True, timeout=10)
            self.assertEqual(r.returncode, 1); self.assertEqual(json.loads(r.stdout)["code"], "targets_guard")

    def test_tampered_shared_module_refuses_at_load(self):
        with tempfile.TemporaryDirectory() as folder:
            for name in ["shadow_operator.py", "operator-targets.json"]:
                (Path(folder) / name).write_bytes((source.parent / name).read_bytes())
            (Path(folder) / "operator_common.py").write_text((source.parent / "operator_common.py").read_text() + "\n# tampered\n")
            r = operator.subprocess.run([sys.executable, str(Path(folder) / "shadow_operator.py")], capture_output=True, text=True, timeout=10)
            self.assertEqual(r.returncode, 1); self.assertEqual(json.loads(r.stdout)["code"], "common_guard")


if __name__ == "__main__": unittest.main()
