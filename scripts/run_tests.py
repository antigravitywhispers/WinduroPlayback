#!/usr/bin/env python3
"""Run Winduro's Python unit tests, Node invariant/unit tests, and optional Firefox E2E lifecycle checks."""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def find_node():
    for candidate in (shutil.which("node"), str(Path.home() / ".local" / "bin" / "node")):
        if candidate and Path(candidate).is_file():
            return candidate
    raise FileNotFoundError("node binary not found on PATH or ~/.local/bin/node")


def run_step(label, cmd):
    print(f"\n==> {label}")
    subprocess.run(cmd, cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser(description="Run Winduro project test suites.")
    parser.add_argument("--skip-e2e", action="store_true", help="Skip headless Firefox E2E lifecycle tests.")
    parser.add_argument("--url", help="Run Firefox E2E lifecycle tests against a live URL instead of local _site/.")
    args = parser.parse_args()

    node_bin = find_node()

    run_step("Python unit tests", [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"])
    run_step("JavaScript syntax checks", [node_bin, "--check", "app.js"])
    run_step("Racer Cam syntax check", [node_bin, "--check", "racer-cam.js"])
    run_step(
        "Node unit & boundary-crossing dataset invariant tests",
        [node_bin, "--test", "tests/test_course_progress.mjs", "tests/test_racer_cam.mjs"],
    )

    if not args.skip_e2e:
        if not shutil.which("firefox"):
            raise FileNotFoundError("firefox is required for E2E lifecycle checks (or pass --skip-e2e)")
        e2e_cmd = [sys.executable, str(ROOT / "tests" / "e2e_lifecycle_firefox.py")]
        if args.url:
            e2e_cmd.extend(["--url", args.url])
        run_step("Headless Firefox E2E lifecycle checkpoints", e2e_cmd)

    print("\nAll requested Winduro test suites passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
