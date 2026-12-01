"""Offline pin maintenance, never an operator. After a reviewed edit of
operator-targets.json (for example the production DB fingerprint), rewrite the
TARGETS_SHA pin in operator_common.py and the COMMON_SHA pin in each wrapper.
`--check` only reports drift. No network, AWS, database or credential access."""
import hashlib
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
WRAPPERS = ["shadow_operator.py", "coverage_operator.py", "cutover_operator.py"]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def rewrite(path, name, value, check):
    text = path.read_text()
    new = re.sub(r"(%s ?= ?)(['\"])[a-f0-9]*\2" % name, lambda m: m.group(1) + m.group(2) + value + m.group(2), text, count=1)
    if new != text and not check:
        path.write_text(new)
    return new == text


def main():
    check = "--check" in sys.argv[1:]
    ok = rewrite(HERE / "operator_common.py", "TARGETS_SHA", sha(HERE / "operator-targets.json"), check)
    common = sha(HERE / "operator_common.py")
    for wrapper in WRAPPERS:
        ok = rewrite(HERE / wrapper, "COMMON_SHA", common, check) and ok
    print(("pins current" if ok else "pins drifted") if check else "pins written; review the diff")
    return 0 if ok or not check else 1


if __name__ == "__main__":
    sys.exit(main())
