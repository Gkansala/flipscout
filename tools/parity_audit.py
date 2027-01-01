#!/usr/bin/env python3
"""Repeatable FlipScout competitor parity audit.

Default loops = 10. Each loop checks the same feasible parity surface against
the app, docs, extension, worker, SQL, and API stubs. External blockers are
reported separately and never counted as fake done.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHECKS = [
    ("cross post readiness", "index.html", "channelReadiness"),
    ("blocked skipped", "index.html", "Blocked or live channels skipped"),
    ("duplicate prevention", "index.html", "idempotencyKey"),
    ("retry failed only", "index.html", "Retry failed channels"),
    ("delist sold job", "index.html", "delist_everywhere"),
    ("relist stale job", "index.html", "relist_stale"),
    ("price sync job", "index.html", "price_sync"),
    ("inventory sync job", "index.html", "inventory_sync"),
    ("bulk actions", "index.html", "Bulk price sync"),
    ("bulk edit", "index.html", "Apply bulk edit"),
    ("search saved views", "index.html", "saveActiveViewBtn"),
    ("analytics sell through", "index.html", "Sell through"),
    ("notifications", "index.html", "data-notification-setting"),
    ("privacy support", "index.html", "Delete account data"),
    ("error log", "index.html", "errorLogPanel"),
    ("inventory export", "index.html", "exportInventoryCsvBtn"),
    ("accounting export", "index.html", "exportAccountingCsvBtn"),
    ("parity matrix", "docs/competitor-parity.md", "FlipScout after"),
    ("playbooks", "docs/automation-playbooks.md", "Stop before publish"),
    ("extension scaffold", "extension/manifest.json", "manifest_version"),
    ("api stubs", "tools/marketplace_api.py", "EbayClient"),
    ("worker playbooks", "tools/agent_worker.py", "Channel worker rules"),
    ("sql job types", "supabase/agent_jobs.sql", "inventory_sync"),
]

EXTERNAL_BLOCKERS = [
    "Supabase agent jobs SQL run once",
    "Muse worker schedule or manual claim",
    "Marketplace logins for assisted channels",
    "eBay OAuth and business policies",
    "Whatnot approved seller token or OAuth",
    "Depop partner approval",
    "StockX partner approval",
    "Backend keys for AI, push, labels, background removal",
    "App Store and extension store review assets",
]


def run_once() -> dict:
    results = []
    for label, rel, needle in CHECKS:
        path = ROOT / rel
        ok = path.exists() and needle in path.read_text(errors="ignore")
        results.append({"check": label, "file": rel, "ok": ok})
    return {
        "passed": sum(1 for r in results if r["ok"]),
        "total": len(results),
        "failed": [r for r in results if not r["ok"]],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--loops", type=int, default=10, help="Audit loops to run. Default 10.")
    args = parser.parse_args()
    loops = max(1, min(args.loops, 50))
    reports = [run_once() for _ in range(loops)]
    failed = reports[-1]["failed"]
    print(json.dumps({
        "loops": loops,
        "passedPerLoop": reports[-1]["passed"],
        "totalPerLoop": reports[-1]["total"],
        "failed": failed,
        "externalBlockers": EXTERNAL_BLOCKERS,
    }, indent=2))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
