import {expect,test} from '@playwright/test';
import {createClient} from '@supabase/supabase-js';
import {readFileSync,writeFileSync} from 'node:fs';

test('reviewing an extracted purchase import creates one linked draft',async({page})=>{
 test.skip(process.env.PURCHASE_QA_IMPORT!=='1','Requires an explicitly prepared isolated import fixture');test.setTimeout(150_000);
 const path='/tmp/purchase-import-current.json', f=JSON.parse(readFileSync(path,'utf8'));
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
 await page.goto(`/purchases/import/${f.id}`);
 await expect(page.locator('body')).toContainText(f.name);
 const suggested=page.getByRole('button',{name:/Use PW Atlas Industrial Suppliers/i});await expect(suggested).toBeVisible({timeout:20_000});await suggested.click();
 const create=page.getByRole('button',{name:/^create draft$/i});await expect(create).toBeEnabled();await create.click();
 await page.waitForURL(/\/docs\/purchase_invoice\/(?!new)[^/]+$/,{timeout:45_000});
 const linked=await db.from('PurchaseDocumentImport').select('documentId,extractionStatus').eq('tenantId',f.tenant).eq('id',f.id).single();expect(linked.error).toBeNull();expect(linked.data!.documentId).toBeTruthy();
 const doc=await db.from('Document').select('id,number,status').eq('tenantId',f.tenant).eq('id',linked.data!.documentId).single();expect(doc.error).toBeNull();expect(doc.data!.status).toBe('draft');
 f.document=doc.data;writeFileSync(path,JSON.stringify(f),{mode:0o600});
 await expect(page.getByRole('combobox',{name:/^item 1$/i})).toHaveValue(/PW Stock Tracked Bearing/);
 await expect(page.locator('[data-invoice-field="grandTotal"]:visible').first()).toContainText('14,160');
 await page.goto(`/purchases/import/${f.id}`);await expect(page.locator('body')).toContainText(/linked|created|draft/i);
 const removed=await db.from('PurchaseDocumentImport').delete().eq('tenantId',f.tenant).eq('id',f.id).eq('fileName',f.name).select('id');expect(removed.error).toBeNull();expect(removed.data).toHaveLength(1);
 await page.goto('/docs/purchase_invoice');await page.getByRole('searchbox').first().fill(doc.data!.number);
 await page.getByRole('button',{name:`Actions for ${doc.data!.number}`}).click();await page.getByRole('menuitem',{name:/^delete$/i}).click();await page.getByRole('dialog').getByRole('button',{name:/^delete$/i}).click();
 await expect.poll(async()=>{const q=await db.from('Document').select('id').eq('tenantId',f.tenant).eq('id',doc.data!.id);return q.data?.length;},{timeout:60_000}).toBe(0);
});
