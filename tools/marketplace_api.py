#!/usr/bin/env python3
"""Clean room marketplace API stubs for FlipScout backend work.

These classes are integration scaffolding only. They read OAuth or partner
credentials from environment variables on a backend worker, never from the
FlipScout web app, job payloads, or extension storage. Default mode is
dry_run, which returns the planned request shape without network calls or
secret values.

Live blockers:
  eBay: OAuth app, seller consent, business policies, inventory location.
  Whatnot: approved live seller, personal access token or OAuth app.
  Depop: private partner approval and API key.
  StockX: partner approval and exact catalog product mapping.
"""
from __future__ import annotations

import argparse
import json
import os
from dataclasses import dataclass


@dataclass
class ApiPlan:
    provider: str
    action: str
    method: str
    path: str
    approval_stop: str
    dry_run: bool
    missing_env: list[str]
    payload_keys: list[str]


class BaseClient:
    provider = "base"
    env_names: tuple[str, ...] = ()

    def __init__(self, dry_run: bool = True):
        self.dry_run = dry_run
        self.config = {name: os.environ.get(name, "") for name in self.env_names}

    def missing_env(self) -> list[str]:
        return [name for name, value in self.config.items() if not value]

    def plan(self, action: str, method: str, path: str, approval_stop: str, payload: dict) -> ApiPlan:
        if not self.dry_run and self.missing_env():
            raise RuntimeError(
                f"{self.provider} live mode blocked. Missing env: {', '.join(self.missing_env())}"
            )
        return ApiPlan(
            provider=self.provider,
            action=action,
            method=method,
            path=path,
            approval_stop=approval_stop,
            dry_run=self.dry_run,
            missing_env=self.missing_env(),
            payload_keys=sorted(payload.keys()),
        )


class EbayClient(BaseClient):
    """eBay Sell Inventory API scaffold: item, offer, publish offer."""

    provider = "eBay"
    env_names = ("EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET", "EBAY_REFRESH_TOKEN", "EBAY_INVENTORY_LOCATION_KEY")

    def create_inventory_item(self, sku: str, payload: dict) -> ApiPlan:
        return self.plan("create_inventory_item", "PUT", f"/sell/inventory/v1/inventory_item/{sku}", "before_publish", payload)

    def create_offer(self, payload: dict) -> ApiPlan:
        return self.plan("create_offer", "POST", "/sell/inventory/v1/offer", "before_publish", payload)

    def publish_offer(self, offer_id: str) -> ApiPlan:
        return self.plan("publish_offer", "POST", f"/sell/inventory/v1/offer/{offer_id}/publish", "before_publish", {})

    def update_price(self, offer_id: str, payload: dict) -> ApiPlan:
        return self.plan("update_price", "PUT", f"/sell/inventory/v1/offer/{offer_id}", "before_publish", payload)

    def delist(self, offer_id: str) -> ApiPlan:
        return self.plan("delist", "DELETE", f"/sell/inventory/v1/offer/{offer_id}", "none_sold", {})


class WhatnotClient(BaseClient):
    """Whatnot Seller API scaffold. Product is not merchandising."""

    provider = "Whatnot"
    env_names = ("WHATNOT_ACCESS_TOKEN",)

    def create_product(self, payload: dict) -> ApiPlan:
        return self.plan("create_product", "POST", "/products", "before_merchandising", payload)

    def create_variant(self, product_id: str, payload: dict) -> ApiPlan:
        return self.plan("create_variant", "POST", f"/products/{product_id}/variants", "before_merchandising", payload)

    def merchandise(self, payload: dict) -> ApiPlan:
        return self.plan("merchandise", "POST", "/merchandising", "before_merchandising", payload)

    def delist(self, payload: dict) -> ApiPlan:
        return self.plan("delist", "POST", "/merchandising/remove", "none_sold", payload)


class DepopClient(BaseClient):
    """Depop partner Selling API scaffold. Approval required."""

    provider = "Depop"
    env_names = ("DEPOP_PARTNER_API_KEY", "DEPOP_SELLER_ID")

    def create_listing(self, payload: dict) -> ApiPlan:
        return self.plan("create_listing", "POST", "/partner/listings", "before_publish", payload)

    def update_price(self, listing_id: str, payload: dict) -> ApiPlan:
        return self.plan("update_price", "PATCH", f"/partner/listings/{listing_id}", "before_publish", payload)

    def delist(self, listing_id: str) -> ApiPlan:
        return self.plan("delist", "DELETE", f"/partner/listings/{listing_id}", "none_sold", {})


class StockXClient(BaseClient):
    """StockX partner API scaffold. Exact product and size only."""

    provider = "StockX"
    env_names = ("STOCKX_API_KEY", "STOCKX_ACCESS_TOKEN")

    def create_ask(self, payload: dict) -> ApiPlan:
        required = {"product_id", "size", "condition", "price"}
        missing = sorted(required.difference(payload.keys()))
        if missing:
            raise ValueError(f"StockX exact match missing: {', '.join(missing)}")
        return self.plan("create_ask", "POST", "/partner/asks", "before_publish", payload)

    def cancel_ask(self, ask_id: str) -> ApiPlan:
        return self.plan("cancel_ask", "DELETE", f"/partner/asks/{ask_id}", "none_sold", {})


CLIENTS = {
    "ebay": EbayClient,
    "whatnot": WhatnotClient,
    "depop": DepopClient,
    "stockx": StockXClient,
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=sorted(CLIENTS))
    parser.add_argument("--live", action="store_true", help="Fail unless backend env credentials exist. Still scaffold only.")
    args = parser.parse_args()
    client = CLIENTS[args.provider](dry_run=not args.live)
    sample = {"title": "Sample", "price": 100, "product_id": "sample", "size": "10", "condition": "new"}
    if args.provider == "ebay":
        plan = client.create_offer(sample)
    elif args.provider == "whatnot":
        plan = client.create_product(sample)
    elif args.provider == "depop":
        plan = client.create_listing(sample)
    else:
        plan = client.create_ask(sample)
    print(json.dumps(plan.__dict__, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
