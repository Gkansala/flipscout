const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

test.describe('v31 tactics scaffold', () => {
  test('parity matrix and automation playbooks cover competitors and channels', () => {
    const matrix = read('docs/competitor-parity.md');
    for (const name of ['Crosslist','Vendoo','List Perfectly','Nifty','eBay','Poshmark','Mercari']) expect(matrix).toContain(name);
    for (const col of ['Feature','Competitor','FlipScout before','FlipScout after','Blocker']) expect(matrix).toContain(col);
    const playbooks = read('docs/automation-playbooks.md');
    for (const name of ['Facebook Marketplace','eBay','Poshmark','Mercari','OfferUp','Depop','Craigslist','Whatnot','Grailed','StockX','GOAT']) expect(playbooks).toContain(name);
    expect(playbooks).toMatch(/stop before publish/i);
    expect(playbooks).toMatch(/never store.*password/i);
  });

  test('browser extension scaffold is clean room assisted only', () => {
    const manifest = JSON.parse(read('extension/manifest.json'));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).not.toContain('cookies');
    expect(manifest.permissions).not.toContain('webRequest');
    const all = ['extension/popup.js','extension/content.js','extension/background.js'].map(read).join('\n');
    expect(all).toMatch(/stop before publish/i);
    expect(all).toMatch(/password/i);
    expect(all).not.toMatch(/\.submit\(\)|requestSubmit|auto.?publish/i);
  });

  test('marketplace API stubs use env OAuth placeholders and dry run', () => {
    const api = read('tools/marketplace_api.py');
    for (const name of ['EbayClient','WhatnotClient','DepopClient','StockXClient']) expect(api).toContain(name);
    expect(api).toContain('dry_run');
    expect(api).toContain('os.environ');
    expect(api).not.toMatch(/client_secret\s*=\s*["'][^"']+["']/i);
    const audit = read('tools/parity_audit.py');
    expect(audit).toContain('--loops');
    expect(audit).toContain('10');
  });
});
