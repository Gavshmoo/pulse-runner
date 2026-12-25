#!/usr/bin/env python3
"""Self-contained CLI runner for the PULSE RUNNER opaque-box E2E suite."""

from __future__ import annotations

import argparse
import os
import sys
import time
import traceback
from contextlib import nullcontext
from pathlib import Path
from typing import Any, Callable

# Ensure workspace root is importable and PLAYWRIGHT_BROWSERS_PATH is set before Playwright imports.
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")

from playwright.sync_api import sync_playwright  # noqa: E402

from e2e import (  # noqa: E402
    test_tier1_features,
    test_tier2_boundaries,
    test_tier3_combinations,
    test_tier4_scenarios,
    test_tier5_adversarial,
)
from e2e.helpers import StaticSiteServer  # noqa: E402

TIER_MODULES: dict[str, Any] = {
    "1": test_tier1_features,
    "2": test_tier2_boundaries,
    "3": test_tier3_combinations,
    "4": test_tier4_scenarios,
    "5": test_tier5_adversarial,
}


def collect_tests(tier: str) -> list[tuple[str, Callable[..., None]]]:
    tiers = ["1", "2", "3", "4", "5"] if tier == "all" else [tier]
    collected: list[tuple[str, Callable[..., None]]] = []
    for t in tiers:
        mod = TIER_MODULES[t]
        for fn in mod.TESTS:
            collected.append((t, fn))
    return collected


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="PULSE RUNNER E2E Test Runner")
    parser.add_argument(
        "--tier",
        choices=("all", "1", "2", "3", "4", "5"),
        default="all",
        help="Test tier to run (default: all)",
    )
    parser.add_argument(
        "--browser",
        choices=("all", "webkit", "chromium"),
        default="all",
        help="Browser engine to test (default: all)",
    )
    parser.add_argument(
        "--base-url",
        default=None,
        help="Use an already-running server URL instead of starting the ephemeral HTTP server",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List discovered tests and exit without launching browsers",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Print full tracebacks on failure",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    tests = collect_tests(args.tier)

    if args.list:
        for tier_id, fn in tests:
            print(f"[Tier {tier_id}] {fn.__module__}.{fn.__name__}")
        print(f"Total: {len(tests)} tests")
        return 0

    browsers = ["webkit", "chromium"] if args.browser == "all" else [args.browser]
    total = len(tests) * len(browsers)
    passed = 0
    failed = 0
    failures: list[tuple[str, str, str]] = []

    server_ctx = nullcontext(None) if args.base_url else StaticSiteServer(ROOT_DIR)
    suite_start = time.monotonic()

    with server_ctx as server:
        base_url = args.base_url.rstrip("/") if args.base_url else server.base_url
        print(f"PULSE RUNNER E2E Suite | base_url={base_url} | browsers={','.join(browsers)} | tests={len(tests)}")

        with sync_playwright() as playwright:
            for browser_name in browsers:
                for tier_id, fn in tests:
                    label = f"[T{tier_id}][{browser_name}] {fn.__name__}"
                    t0 = time.monotonic()
                    try:
                        fn(playwright, browser_name, base_url)
                        dt = time.monotonic() - t0
                        passed += 1
                        print(f"PASS {label} ({dt:.2f}s)")
                    except Exception as exc:
                        dt = time.monotonic() - t0
                        failed += 1
                        tb = traceback.format_exc()
                        failures.append((label, str(exc), tb))
                        print(f"FAIL {label} ({dt:.2f}s): {exc}")
                        if args.verbose:
                            print(tb)

    total_dt = time.monotonic() - suite_start
    print("-" * 72)
    print(f"Summary: {passed}/{total} passed, {failed} failed in {total_dt:.2f}s")
    if failures and not args.verbose:
        print("\nFailures (re-run with --verbose for full tracebacks):")
        for label, msg, _ in failures:
            print(f"  - {label}: {msg}")

    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
