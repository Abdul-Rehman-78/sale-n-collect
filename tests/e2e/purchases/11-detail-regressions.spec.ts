import { expect, test } from '@playwright/test';

test('purchase order detail displays its number and document labels on desktop and mobile', async ({ page }) => {
  await page.goto('/docs/purchase_order');
  await page.getByRole('searchbox').first().fill('PO-PW-CHAIN-1');
  await page.getByRole('link', { name: 'PO-PW-CHAIN-1' }).first().click();
  await expect(page.getByRole('navigation', {name: /breadcrumb/i})).toContainText('PO-PW-CHAIN-1');
  await expect(page.locator('.invoice-record-meta-grid')).toContainText('Date');
  await expect(page.locator('.invoice-record-meta-grid')).not.toContainText('Invoice date');
  await expect(page.locator('.invoice-record-header-totals')).toContainText('Total');
  await expect(page.locator('.invoice-record-header-totals')).not.toContainText('Invoice total');
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('.erp-title:visible')).toHaveText('PO-PW-CHAIN-1');
});

test('purchase invoice detail keeps invoice terminology', async ({ page }) => {
  await page.goto('/docs/purchase_invoice');
  await page.getByRole('searchbox').first().fill('PI-PW-001');
  await page.getByRole('link', {name:'PI-PW-001', exact:true}).first().click();
  await expect(page.getByRole('navigation', {name:/breadcrumb/i})).toContainText('PI-PW-001');
  await expect(page.locator('.invoice-record-meta-grid')).toContainText('Invoice date');
  await expect(page.locator('.invoice-record-header-totals')).toContainText('Invoice total');
});
