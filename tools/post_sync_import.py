#!/usr/bin/env python3
"""Post a FlipScout listings payload to the automated sync inbox.

Examples:
  python3 tools/post_sync_import.py --code FS-XXXX-XXXX-XXXX-XXXX \
      --channel "FB Marketplace" --file ~/workspace/flipscout-import/facebook-marketplace-listings.json

  python3 tools/post_sync_import.py --code "$FLIPSCOUT_SYNC_CODE" \
      --channel Poshmark --file ~/workspace/flipscout-import/poshmark-listings.json

No service key is used. The publishable Supabase key is read from
FLIPSCOUT_SUPABASE_ANON_KEY, --anon-key, or ../index.html.
Only the SHA-256 hash of the normalized sync code is sent.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path


def normalize_code(code: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", code or "").upper()


def config_from_index() -> tuple[str, str]:
    index = Path(__file__).resolve().parents[1] / "index.html"
    if not index.exists():
        return "", ""
    text = index.read_text(errors="ignore")
    url = re.search(r"url:\s*'(https://[^']+)'", text)
    key = re.search(r"anonKey:\s*'([^']+)'", text)
    return (url.group(1) if url else "", key.group(1) if key else "")


def load_payload(path: str | None) -> dict:
    raw = Path(path).expanduser().read_text() if path else sys.stdin.read()
    data = json.loads(raw)
    if isinstance(data, list):
        data = {"listings": data}
    if not isinstance(data, dict) or not isinstance(data.get("listings"), list):
        raise SystemExit("Payload must be JSON with a listings array.")
    return data


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--code", default=os.environ.get("FLIPSCOUT_SYNC_CODE", ""), help="FlipScout sync code from the app")
    parser.add_argument("--channel", required=True, help='Channel name, for example "FB Marketplace" or Poshmark')
    parser.add_argument("--file", help="JSON file with listings array. Reads stdin when omitted.")
    parser.add_argument("--url", default=os.environ.get("FLIPSCOUT_SUPABASE_URL", ""))
    parser.add_argument("--anon-key", default=os.environ.get("FLIPSCOUT_SUPABASE_ANON_KEY", ""))
    parser.add_argument("--dry-run", action="store_true", help="Validate and print summary without posting")
    args = parser.parse_args()

    code = normalize_code(args.code)
    if len(code) < 16:
        raise SystemExit("Missing or too short --code. Copy the Connect Muse code from FlipScout Listings.")
    payload = load_payload(args.file)
    code_hash = hashlib.sha256(code.encode()).hexdigest()
    summary = {"channel": args.channel, "listings": len(payload["listings"]), "code_hash_prefix": code_hash[:8]}
    if args.dry_run:
        print(json.dumps({**summary, "dry_run": True}, indent=2))
        return 0

    index_url, index_key = config_from_index()
    url = (args.url or index_url).rstrip("/")
    key = args.anon_key or index_key
    if not url or not key:
        raise SystemExit("Supabase URL or publishable key not found. Pass --url and --anon-key.")

    body = json.dumps({
        "p_sync_code_hash": code_hash,
        "p_channel": args.channel,
        "p_payload": payload,
    }).encode()
    req = urllib.request.Request(
        f"{url}/rest/v1/rpc/flipscout_post_sync_import",
        data=body,
        method="POST",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = resp.read().decode().strip()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="ignore")[:500]
        raise SystemExit(f"Post failed HTTP {exc.code}: {detail}\nIf the function is missing, run supabase/sync_inbox.sql once in Supabase SQL Editor.")
    print(json.dumps({**summary, "posted": True, "import_id": result.strip('"')}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
