import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('line CSV export does not delete documents unless explicitly requested', async ({page}) => {
  await page.goto('/docs/purchase_order');
  await page.getByRole('searchbox').first().fill('PO-PW-001');
  await expect(page.getByRole('link', {name:'PO-PW-001', exact:true}).first()).toBeVisible();
  await page.getByRole('button', {name:/^export/i}).first().click();
  const dialog = page.getByRole('dialog');
  const remove = dialog.getByRole('checkbox', {name:/remove exported documents from database/i});
  await expect(remove).toBeVisible();
  await expect(remove).not.toBeChecked();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', {name:/^export csv$/i}).click();
  const download = await downloadPromise;
  const content = await readFile((await download.path())!, 'utf8');
  expect(content).toContain('PO-PW-001');
  await expect(page.getByRole('link', {name:'PO-PW-001', exact:true}).first()).toBeVisible();
  await page.reload();
  await page.getByRole('searchbox').first().fill('PO-PW-001');
  await expect(page.getByRole('link', {name:'PO-PW-001', exact:true}).first()).toBeVisible();
});
