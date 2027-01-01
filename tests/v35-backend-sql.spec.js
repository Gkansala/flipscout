const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { gotoApp } = require('./helpers/app');

test.describe('v35 backend SQL patch', () => {
  test('embedded setup SQL and agent_jobs.sql use unambiguous submit returning', { tag: '@smoke' }, async ({ page }) => {
    const root = path.join(__dirname, '..');
    const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const sql = fs.readFileSync(path.join(root, 'supabase/agent_jobs.sql'), 'utf8');
    for (const text of [index, sql]) {
      expect(text).toContain('#variable_conflict use_column');
      expect(text).toContain('insert into public.flipscout_agent_jobs as j');
      expect(text).toContain('set updated_at = j.updated_at');
      expect(text).not.toContain('public.flipscout_agent_jobs.updated_at');
    }
    await gotoApp(page);
    await expect(page.locator('[data-app-version]')).toHaveText('v42');
  });
});
