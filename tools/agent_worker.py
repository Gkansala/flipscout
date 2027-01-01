#!/usr/bin/env python3
"""Claim and update FlipScout backend Muse agent jobs.

This is the worker side of the in app Post to all recommended marketplaces
button and the secondary Ask Muse panel. FlipScout submits jobs to Supabase
using the private Connect Muse pairing code hash. A Muse scheduled run, or
any trusted worker Grayson controls, uses this script to claim work, do the
browser or research work outside FlipScout, then write status and results
back so FlipScout can render per marketplace status and links.

Examples:
  FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX \
    python3 tools/agent_worker.py claim --limit 3

  FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX \
    python3 tools/agent_worker.py update --job-id <uuid> \
      --status needs_approval --result-file result.json

  FLIPSCOUT_SYNC_CODE=FS-XXXX-XXXX-XXXX-XXXX \
    python3 tools/agent_worker.py complete --client-job-id <id> \
      --result-json '{"summary":"Posted.","platforms":{"eBay":{"status":"posted","url":"https://..."}}}'

Channel worker rules (v31):
  post_everywhere: respect payload.readiness and platformListings route,
    category, photoLimit, shipping, approvalStop, workerInstruction, and
    idempotencyKey. Skip already live or blocked channels. Check duplicates
    before drafting. eBay and Whatnot are official API only when connected
    and approved server side. Depop and StockX are partner API only when
    approved. Facebook, Poshmark, Mercari, OfferUp, Craigslist, Grailed,
    and GOAT are assisted browser drafts in Grayson logged in session.
  delist_everywhere: payload.action mark_sold_everywhere means Grayson
    marked the item sold in FlipScout. That user action is approval to mark
    sold or delist every listed channel, including payload.soldChannel.
    Facebook connector has no mark sold edit: use browser mark sold when
    available, otherwise delete the exact listing_id from the URL through
    the connector, then verify my-listings or listing details readback is
    sold or absent. Poshmark and assisted channels: mark sold, deactivate,
    or delete in the logged in session and verify readback. Report delisted
    per channel only after readback. Retry failed channels only.
  relist_stale: refresh only listed channels, new cover or title when useful,
    stop before publish unless approval.grantedAt is set in payload or result.approval. AI refresh batches carry payload approval from Approve batch.
  price_sync: update each channel to platformListings newPrice. Report
    updated per channel with URL. Never change sold channel price.
  inventory_sync: read linked channels only, return verified active, draft,
    paused, and sold listings with URLs and lastSyncedAt. Do not invent.
  inbox_sync: read only check of connected channels for buyer messages,
    comments, bids, and offers. Never reply, accept, decline, counter, or
    message. Return result.threads with full verified message/offer history,
    result.channelStatus per channel, and checkedAt. Blocked channels get a
    plain failed/blocked status. No fake live data.
  inbox_reply: Grayson approved exact action in FlipScout. Verify channel,
    item, buyer, thread, and current offer. Send replyText exactly for
    send_reply, or accept/decline only current verified offer. Report done
    only after marketplace readback and return updated result.thread.
  Retry jobs include retryOf and only failed channels. Never redo posted
    channels. Never store marketplace passwords or tokens in payloads/results.

Security:
  The pairing code is read from --code or FLIPSCOUT_SYNC_CODE, normalized,
  hashed with SHA-256, and never printed. Only the hash is sent. The
  publishable Supabase key is read from FLIPSCOUT_SUPABASE_ANON_KEY,
  --anon-key, or ../index.html. No service key and no marketplace password
  belong in this script, job payloads, or result payloads.
"""
import argparse
import gzip
import http.client
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

JOB_STATUSES = {"queued", "working", "done", "failed", "needs_approval"}
SECRET_KEYS = {
    "apikey",
    "api_key",
    "geminiapikey",
    "gemini_api_key",
    "password",
    "passwd",
    "secret",
    "synccode",
    "sync_code",
    "syncinbox",
    "token",
    "accesstoken",
    "access_token",
    "refreshtoken",
    "refresh_token",
    "apiphoto",
}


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


def strip_secrets(value):
    if isinstance(value, list):
        return [strip_secrets(item) for item in value]
    if isinstance(value, dict):
        clean = {}
        for key, item in value.items():
            normalized = re.sub(r"[^a-z0-9_]", "", str(key).lower())
            if normalized in SECRET_KEYS:
                continue
            clean[key] = strip_secrets(item)
        return clean
    return value


def load_result(args) -> dict | None:
    raw = ""
    if getattr(args, "result_file", None):
        raw = Path(args.result_file).expanduser().read_text()
    elif getattr(args, "result_json", None):
        raw = args.result_json
    elif getattr(args, "result_stdin", False):
        raw = sys.stdin.read()
    if not raw.strip():
        return None
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise SystemExit("Result must be a JSON object.")
    return strip_secrets(data)


JOB_PRIORITY = {
    "inbox_reply": 0,
    "delist_everywhere": 1,
    "post_everywhere": 2,
    "relist_stale": 3,
    "price_sync": 4,
    "inventory_sync": 5,
    "inbox_sync": 6,
}


def job_priority(job_type: str) -> int:
    return JOB_PRIORITY.get(job_type or "", 50)


LEGACY_TRANSPORT_TYPES = {"inbox_sync": "inventory_sync", "inbox_reply": "listing_help"}


def effective_job_type(job) -> str:
    if not isinstance(job, dict):
        return ""
    payload = job.get("payload") or {}
    payload_type = payload.get("type") if isinstance(payload, dict) else ""
    if payload_type in LEGACY_TRANSPORT_TYPES:
        return payload_type
    return str(job.get("job_type") or payload_type or "")


def _canonical_id(value, channel: str) -> bool:
    text = str(value or "")
    return bool(text and ":" in text and text.split(":", 1)[0] and channel)


def validate_inbox_result(result) -> list[str]:
    """Validate worker inbox results before they can claim success.

    Canonical external IDs are required so FlipScout can dedupe threads,
    messages, offers, and sales across repeated checks. A result without
    them is not verified history and must not be written as done.
    """
    errors: list[str] = []
    if not isinstance(result, dict):
        return ["result must be an object"]
    threads = result.get("threads")
    if threads is not None and not isinstance(threads, list):
        errors.append("threads must be a list")
        threads = []
    for ti, thread in enumerate(threads or []):
        if not isinstance(thread, dict):
            errors.append(f"threads[{ti}] must be an object")
            continue
        channel = str(thread.get("channel") or "")
        if not channel:
            errors.append(f"threads[{ti}].channel is required")
        if not thread.get("externalId"):
            errors.append(f"threads[{ti}].externalId is required")
        if not _canonical_id(thread.get("id"), channel):
            errors.append(f"threads[{ti}].id must be canonical channel:externalThreadId")
        messages = thread.get("messages") or []
        if not isinstance(messages, list):
            errors.append(f"threads[{ti}].messages must be a list")
            continue
        for mi, message in enumerate(messages):
            if not isinstance(message, dict):
                errors.append(f"threads[{ti}].messages[{mi}] must be an object")
                continue
            if not message.get("externalId") and not message.get("clientActionId"):
                errors.append(f"threads[{ti}].messages[{mi}].externalId is required")
            if message.get("externalId") and not _canonical_id(message.get("id"), channel):
                errors.append(f"threads[{ti}].messages[{mi}].id must be canonical channel:externalMessageId")
            if message.get("kind") == "offer" and not message.get("offerId"):
                errors.append(f"threads[{ti}].messages[{mi}].offerId is required for offers")
    thread = result.get("thread")
    if isinstance(thread, dict):
        errors.extend(validate_inbox_result({"threads": [thread]}))
    for si, sale in enumerate(result.get("sales") or []):
        if not isinstance(sale, dict) or not sale.get("externalOrderId"):
            errors.append(f"sales[{si}].externalOrderId is required")
        if isinstance(sale, dict) and str(sale.get("status") or "").lower() not in {"sold", "completed"}:
            errors.append(f"sales[{si}].status must be verified sold")
    return errors


def validate_job_payload(job_type: str, payload) -> list[str]:
    if not isinstance(payload, dict):
        return ["payload must be an object"]
    errors = []
    if job_type == "inbox_sync" and payload.get("readOnly") is not True:
        errors.append("inbox_sync payload must be readOnly")
    if job_type == "inbox_reply":
        if not payload.get("clientActionId"):
            errors.append("inbox_reply payload.clientActionId is required")
        approval = payload.get("approval") or {}
        if not approval.get("grantedAt"):
            errors.append("inbox_reply approval.grantedAt is required")
    return errors


def validate_ai_refresh_result(payload, result) -> list[str]:
    """AI refresh done requires per item readback or plain blocker."""
    if not isinstance(result, dict):
        return ["result must be an object"]
    payload_items = []
    if isinstance(payload, dict) and isinstance(payload.get("items"), list):
        payload_items = [str(x.get("id")) for x in payload["items"] if isinstance(x, dict) and x.get("id")]
    entries = result.get("items")
    if not isinstance(entries, list) or not entries:
        return ["ai refresh result.items with per item readback is required"]
    seen = {}
    errors = []
    for i, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"items[{i}] must be an object"); continue
        item_id = str(entry.get("itemId") or entry.get("id") or "")
        if not item_id:
            errors.append(f"items[{i}].itemId is required"); continue
        seen[item_id] = entry
        status = str(entry.get("status") or "").lower()
        if status in {"done", "relisted", "updated", "posted", "synced"}:
            if not (entry.get("url") or entry.get("channelUrls") or entry.get("newPrice") is not None or entry.get("readback")):
                errors.append(f"items[{i}] done requires url, channelUrls, newPrice, or readback")
        elif status in {"blocked", "failed", "problem", "skipped"}:
            if not (entry.get("error") or entry.get("message") or entry.get("blocker")):
                errors.append(f"items[{i}] blocked requires plain error")
        else:
            errors.append(f"items[{i}].status must be done or blocked")
    for item_id in payload_items:
        if item_id not in seen:
            errors.append(f"missing ai refresh result for item {item_id}")
    return errors


class AgentWorkerClient:
    def __init__(self, code: str, url: str, anon_key: str):
        normalized = normalize_code(code)
        if len(normalized) < 16:
            raise SystemExit(
                "Missing or too short --code. Use the Connect Muse code from FlipScout."
            )
        if not url or not anon_key:
            raise SystemExit(
                "Supabase URL or publishable key not found. Pass --url and --anon-key."
            )
        self.code_hash = hashlib.sha256(normalized.encode()).hexdigest()
        self.fingerprint = self.code_hash[-4:]
        self.url = url.rstrip("/")
        self.anon_key = anon_key

    @staticmethod
    def _read_response(resp) -> bytes:
        chunks = []
        while True:
            try:
                chunk = resp.read1(65536) if hasattr(resp, "read1") else resp.read(65536)
            except http.client.IncompleteRead as exc:
                if exc.partial:
                    chunks.append(exc.partial)
                break
            if not chunk:
                break
            chunks.append(chunk)
        return b"".join(chunks)

    def rpc(self, name: str, body: dict):
        payload = {"p_sync_code_hash": self.code_hash, **body}
        last_incomplete = None
        for attempt in range(2):
            try:
                if os.environ.get('FLIPSCOUT_HTTP') == 'urllib': raise ImportError
                import requests
                resp = requests.post(
                    f"{self.url}/rest/v1/rpc/{name}",
                    json=payload,
                    headers={
                        "apikey": self.anon_key,
                        "Authorization": f"Bearer {self.anon_key}",
                        "Content-Type": "application/json",
                    },
                    timeout=30,
                )
                if resp.status_code >= 400:
                    raise SystemExit(
                        f"{name} failed HTTP {resp.status_code}: {resp.text[:800]}\n"
                        "If the function is missing, run supabase/agent_jobs.sql once "
                        "in the Supabase SQL Editor."
                    )
                return resp.json() if resp.text.strip() else None
            except ImportError:
                pass
            req = urllib.request.Request(
                f"{self.url}/rest/v1/rpc/{name}",
                data=json.dumps(payload).encode(),
                method="POST",
                headers={
                    "apikey": self.anon_key,
                    "Authorization": f"Bearer {self.anon_key}",
                    "Content-Type": "application/json",
                    # Large job lists have truncated with gzip in the worker.
                    # Identity is slower but reliable; retry once if needed.
                    "Accept-Encoding": "identity" if attempt else "gzip",
                },
            )
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    raw = self._read_response(resp)
                    encoding = resp.headers.get("Content-Encoding", "").lower()
                if encoding == "gzip" and raw:
                    try:
                        raw = gzip.decompress(raw)
                    except (OSError, EOFError) as exc:
                        last_incomplete = exc
                        continue
                text = raw.decode().strip()
                if not text:
                    return None
                try:
                    return json.loads(text)
                except json.JSONDecodeError as exc:
                    last_incomplete = exc
                    continue
            except urllib.error.HTTPError as exc:
                raw_detail = self._read_response(exc)
                if exc.headers.get("Content-Encoding", "").lower() == "gzip":
                    try:
                        raw_detail = gzip.decompress(raw_detail)
                    except OSError:
                        pass
                detail = raw_detail.decode(errors="ignore")[:800]
                raise SystemExit(
                    f"{name} failed HTTP {exc.code}: {detail}\n"
                    "If the function is missing, run supabase/agent_jobs.sql once "
                    "in the Supabase SQL Editor."
                ) from exc
        raise SystemExit(f"{name} response was incomplete after retry: {last_incomplete}")


def print_json(value) -> None:
    print(json.dumps(strip_secrets(value), indent=2, sort_keys=True))


def add_common(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--code",
        default=os.environ.get("FLIPSCOUT_SYNC_CODE", ""),
        help="FlipScout Connect Muse pairing code. Prefer FLIPSCOUT_SYNC_CODE.",
    )
    parser.add_argument("--url", default=os.environ.get("FLIPSCOUT_SUPABASE_URL", ""))
    parser.add_argument(
        "--anon-key", default=os.environ.get("FLIPSCOUT_SUPABASE_ANON_KEY", "")
    )


def add_result_args(parser: argparse.ArgumentParser) -> None:
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--result-file", help="JSON object file with job result")
    group.add_argument("--result-json", help="Inline JSON object with job result")
    group.add_argument(
        "--result-stdin", action="store_true", help="Read result JSON object from stdin"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    list_parser = subparsers.add_parser("list", help="List recent jobs without claiming")
    add_common(list_parser)
    list_parser.add_argument("--limit", type=int, default=20)

    submit_parser = subparsers.add_parser(
        "submit", help="Submit a recurring or worker created job"
    )
    add_common(submit_parser)
    submit_parser.add_argument("--job-type", required=True)
    submit_parser.add_argument("--client-job-id", required=True)
    submit_parser.add_argument("--payload-file")
    submit_parser.add_argument("--payload-json")
    submit_parser.add_argument("--payload-stdin", action="store_true")

    heartbeat_parser = subparsers.add_parser(
        "heartbeat", help="Submit worker pairing heartbeat the phone can verify"
    )
    add_common(heartbeat_parser)

    claim_parser = subparsers.add_parser(
        "claim", help="Atomically claim queued jobs and mark them working"
    )
    add_common(claim_parser)
    claim_parser.add_argument("--limit", type=int, default=3)
    claim_parser.add_argument("--worker-id", default="claude-scheduled-worker")

    update_parser = subparsers.add_parser(
        "update", help="Write status, result, and error back to a job"
    )
    add_common(update_parser)
    update_parser.add_argument("--job-id", help="Remote Supabase job UUID")
    update_parser.add_argument("--client-job-id", help="FlipScout client job id")
    update_parser.add_argument("--status", required=True, choices=sorted(JOB_STATUSES))
    update_parser.add_argument("--error", default="")
    add_result_args(update_parser)

    for name, status, help_text in [
        ("complete", "done", "Mark a job done with a result"),
        ("fail", "failed", "Mark a job failed with an error or result"),
        (
            "needs-approval",
            "needs_approval",
            "Mark a job needs approval, usually with draft links",
        ),
    ]:
        child = subparsers.add_parser(name, help=help_text)
        add_common(child)
        child.add_argument("--job-id", help="Remote Supabase job UUID")
        child.add_argument("--client-job-id", help="FlipScout client job id")
        child.add_argument("--error", default="")
        child.add_argument("--summary", default="")
        add_result_args(child)
        child.set_defaults(status=status)

    args = parser.parse_args()
    index_url, index_key = config_from_index()
    client = AgentWorkerClient(
        code=args.code,
        url=args.url or index_url,
        anon_key=args.anon_key or index_key,
    )

    if args.command == "list":
        print_json(
            client.rpc("flipscout_get_agent_jobs", {"p_limit": max(1, min(args.limit, 100))})
        )
        return 0

    if args.command == "submit":
        raw_payload = ""
        if args.payload_file:
            raw_payload = Path(args.payload_file).expanduser().read_text()
        elif args.payload_json:
            raw_payload = args.payload_json
        elif args.payload_stdin:
            raw_payload = sys.stdin.read()
        payload = strip_secrets(json.loads(raw_payload or "{}"))
        errors = validate_job_payload(args.job_type, payload)
        if errors:
            raise SystemExit("Invalid job payload: " + "; ".join(errors))
        payload.setdefault("type", args.job_type)
        payload["source"] = "worker"
        payload["workerFingerprint"] = client.fingerprint
        try:
            submitted = client.rpc("flipscout_submit_agent_job", {
                "p_client_job_id": args.client_job_id,
                "p_job_type": args.job_type,
                "p_payload": payload,
            })
        except Exception as exc:
            legacy = LEGACY_TRANSPORT_TYPES.get(args.job_type)
            if not legacy or "invalid job type" not in str(exc).lower():
                raise
            payload = {**payload, "type": args.job_type, "transportJobType": legacy, "legacyTransport": True}
            submitted = client.rpc("flipscout_submit_agent_job", {
                "p_client_job_id": args.client_job_id,
                "p_job_type": legacy,
                "p_payload": payload,
            })
        print_json(submitted)
        return 0

    if args.command == "heartbeat":
        import time as _time
        submitted = client.rpc("flipscout_submit_agent_job", {
            "p_client_job_id": f"worker-heartbeat-{int(_time.time())}",
            "p_job_type": "listing_help",
            "p_payload": {"schema": "flipscout.agent_job.v2", "type": "listing_help",
                          "title": "Worker pairing check", "source": "worker",
                          "workerFingerprint": client.fingerprint, "platforms": []},
        })
        print_json({"heartbeat": "submitted", "fingerprint": client.fingerprint,
                    "rows": len(submitted) if isinstance(submitted, list) else 0})
        return 0

    if args.command == "claim":
        jobs = client.rpc(
            "flipscout_claim_agent_jobs",
            {
                "p_worker_id": args.worker_id,
                "p_limit": max(1, min(args.limit, 10)),
            },
        )
        if isinstance(jobs, list):
            jobs = sorted(jobs, key=lambda job: (job_priority(effective_job_type(job)), str(job.get("created_at") or "")))
        print_json(jobs)
        return 0

    if not args.job_id and not args.client_job_id:
        raise SystemExit("Pass --job-id or --client-job-id.")

    result = load_result(args)
    if result and args.status == "done" and result.get("aiRefresh"):
        errors = validate_ai_refresh_result(result.get("payload") or {}, result)
        if errors:
            raise SystemExit("Invalid ai refresh result: " + "; ".join(errors))
    if result and args.status == "done" and ("threads" in result or "thread" in result or "sales" in result):
        errors = validate_inbox_result(result)
        if errors:
            raise SystemExit("Invalid inbox result: " + "; ".join(errors))
    if result is not None:
        result = {**result, "workerFingerprint": client.fingerprint}
    summary = getattr(args, "summary", "")
    if summary:
        result = {**(result or {}), "summary": summary}

    updated = client.rpc(
        "flipscout_update_agent_job",
        {
            "p_job_id": args.job_id,
            "p_client_job_id": args.client_job_id,
            "p_status": args.status,
            "p_result": result,
            "p_error": args.error or "",
        },
    )
    if not updated:
        raise SystemExit("No matching agent job was updated. Check the pairing code and job id.")
    print_json(updated)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
