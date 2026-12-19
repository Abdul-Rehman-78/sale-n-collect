import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('purchase invoice PDF contains the same identifying values as print view', async ({page, request}) => {
  await page.goto('/docs/purchase_invoice');
  await page.getByRole('searchbox').first().fill('PI-PW-001');
  await page.getByRole('link',{name:'PI-PW-001',exact:true}).first().click();
  await page.waitForURL(/\/docs\/purchase_invoice\/[^/]+$/);
  const id = new URL(page.url()).pathname.split('/').pop();
  await page.goto(`/docs/purchase_invoice/${id}/print`);
  await expect(page.locator('body')).toContainText('PI-PW-001');
  const response = await request.get(`/api/docs/purchase_invoice/${id}/invoice-pdf`);
  expect(response.status()).toBe(200);
  const dir = await mkdtemp(join(tmpdir(),'purchase-pdf-'));
  try {
    const path = join(dir, 'invoice.pdf');
    await writeFile(path, await response.body());
    const pdfText = execFileSync('pdftotext', ['-layout', path, '-'], {encoding:'utf8'});
    for (const value of ['PI-PW-001','ITM-0029','25,000.00','4,500.00','29,000.00']) {
      await expect(page.locator('body')).toContainText(value);
      expect(pdfText).toContain(value);
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
});
