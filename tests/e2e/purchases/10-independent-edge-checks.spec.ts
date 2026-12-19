import { test, expect } from '@playwright/test';
import { assertNoHorizontalOverflow } from './helpers';

test('calculation oracle with fractional quantity, tax and discount', async ({ page }) => {
  await page.goto('/docs/purchase_invoice/new');
  await expect(page.getByRole('combobox', {name: /^item 1$/i})).toBeVisible();
  await page.getByRole('combobox', {name: /^item 1$/i}).fill('PW arithmetic check');
  await page.getByRole('textbox', {name: /^quantity 1$/i}).fill('2.5');
  await page.getByRole('textbox', {name: /^rate 1$/i}).fill('1000');
  await page.getByRole('textbox', {name: /^tax percentage item 1$/i}).fill('18');
  await page.getByRole('button', {name: /notes & discount/i}).click();
  await page.locator('#purchase-doc-discount').fill('100');
  await page.locator('#purchase-doc-discount').blur();
  await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText('2,850');
});

test('purchase upload rejects unsupported, empty and oversized files', async ({ page }) => {
  await page.goto('/purchases/import');
  const upload = page.locator('input[type=file]').first();
  await upload.setInputFiles({name:'qa.txt', mimeType:'text/plain', buffer:Buffer.from('x')});
  await expect(page.getByText(/choose a pdf or image/i)).toBeVisible();
  await upload.setInputFiles({name:'qa.pdf', mimeType:'application/pdf', buffer:Buffer.alloc(0)});
  await expect(page.getByText(/between 1 byte/i)).toBeVisible();
  await upload.setInputFiles({name:'qa-large.pdf', mimeType:'application/pdf', buffer:Buffer.alloc(6*1024*1024+1)});
  await expect(page.getByText(/6\s*mb|between 1 byte/i).first()).toBeVisible();
});

test('320px purchase pages reflow without document overflow', async ({page}) => {
  await page.setViewportSize({width:320,height:720});
  for (const route of ['/purchases/import','/docs/purchase_order','/docs/goods_receipt','/docs/purchase_invoice','/docs/purchase_return','/docs/purchase_invoice/new','/docs/purchase_order/new']) {
    await page.goto(route);
    await expect(page.locator('main')).toBeVisible();
    await assertNoHorizontalOverflow(page, `320px ${route}`);
  }
});

test('purchase editor renders typed markup as text', async ({page}) => {
  await page.goto('/docs/purchase_invoice/new');
  let invoked = false;
  page.on('dialog', async d => { invoked = true; await d.dismiss(); });
  const item = page.getByRole('combobox', {name:/^item 1$/i});
  const value = '<img src=x onerror=alert(1)>';
  await item.fill(value);
  await item.blur();
  await expect(item).toHaveValue(value);
  expect(invoked).toBe(false);
});

test('zero-rate purchase draft persists after reload and can be deleted', async ({page}) => {
  test.setTimeout(120_000);
  const marker = "PW Zero Tax Exempt Material";
  await page.goto('/docs/purchase_invoice/new');
  const item = page.getByRole('combobox', {name:/^item 1$/i});
  await item.fill('PW Zero Tax');
  await page.getByRole('option', {name:/PW Zero Tax Exempt Material/i}).first().click();
  await page.getByRole('textbox', {name:/^quantity 1$/i}).fill('2.5');
  await page.getByRole('textbox', {name:/^rate 1$/i}).fill('0');
  await page.getByRole('textbox', {name:/^tax percentage item 1$/i}).fill('0');
  await page.getByRole('button', {name:/^save draft$/i}).first().click();
  await page.waitForURL(/\/docs\/purchase_invoice\/(?!new)[^/]+$/, {timeout:30_000});
  const id = new URL(page.url()).pathname.split('/').pop()!;
  try {
    await page.reload();
    await expect(page.getByRole('combobox', {name:/^item 1$/i})).toHaveValue(new RegExp(marker));
    await expect(page.getByRole('textbox', {name:/^rate 1$/i})).toHaveValue('');
    await expect(page.getByRole('textbox', {name:/^tax percentage item 1$/i})).toHaveValue('0');
    await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText('0');
  } finally {
    await page.goto('/docs/purchase_invoice');
    const link = page.locator(`a[href="/docs/purchase_invoice/${id}"]`).first();
    await expect(link).toBeVisible();
    const row = link.locator('xpath=ancestor::tr[1]');
    await row.getByRole('button', {name:/actions for/i}).click();
    await page.getByRole('menuitem',{name:/^delete$/i}).click();
    await page.getByRole('dialog').getByRole('button',{name:/^delete$/i}).click();
    await expect(link).toHaveCount(0);
  }
});
