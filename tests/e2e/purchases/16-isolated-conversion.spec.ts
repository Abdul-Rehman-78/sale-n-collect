import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';

test('PO to receipt to invoice preserves discount, avoids duplicate stock, and reverses cleanly', async ({page})=>{
 test.skip(process.env.PURCHASE_QA_FINANCIAL !== '1','Requires explicitly prepared, isolated tenant fixtures');
 test.setTimeout(300_000);
 const path='/tmp/purchase-financial-current.json';const f=JSON.parse(readFileSync(path,'utf8'));
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
 async function record(type:string){
   await page.waitForURL(new RegExp(`/docs/${type}/(?!new)[^/]+$`),{timeout:45_000});
   const ref=decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);
   const q=await db.from('Document').select('id,number,sourceId,discount,status').eq('tenantId',f.tenant).eq('type',type).or(`id.eq.${ref},number.eq.${ref}`).single();
   expect(q.error).toBeNull();f.createdDocs.push({...q.data,type});writeFileSync(path,JSON.stringify(f),{mode:0o600});return q.data!;
 }
 async function post(p:Page){
   await p.getByRole('button',{name:/^review/i}).first().click({timeout:30_000});
   await p.getByRole('button',{name:/^post$/i}).first().click({timeout:30_000});
   await expect(p.getByText('Posted',{exact:true}).first()).toBeVisible({timeout:45_000});
 }
 await page.goto('/docs/purchase_order/new');
 await expect(page.locator('#party')).not.toHaveAttribute('aria-busy','true',{timeout:30_000});
 await page.locator('#party').click();await page.getByRole('option',{name:/PW Atlas Industrial Suppliers/i}).first().click();
 await page.getByRole('button',{name:/^location$/i}).first().click();await page.getByRole('option',{name:f.location.name}).click();
 await page.getByRole('combobox',{name:/^item 1$/i}).fill('PW Stock Tracked');await page.getByRole('option',{name:/PW Stock Tracked Bearing/i}).first().click();
 await page.getByRole('textbox',{name:/^quantity 1$/i}).fill('2');await page.getByRole('textbox',{name:/^rate 1$/i}).fill('1000');
 await page.getByRole('button',{name:/notes & discount/i}).click();await page.locator('#purchase-doc-notes').fill(`PW chain ${f.run}`);await page.locator('#purchase-doc-discount').fill('100');
 await page.getByRole('button',{name:/^save draft$/i}).first().click();const po=await record('purchase_order');await post(page);
 await page.getByRole('button',{name:/convert to goods receipt/i}).first().click();const grn=await record('goods_receipt');
 expect(grn.sourceId).toBe(po.id);expect(grn.discount).toBe(100);await post(page);
 const gm=await db.from('StockMove').select('qty,locationId').eq('tenantId',f.tenant).eq('documentId',grn.id);expect(gm.error).toBeNull();expect(gm.data).toEqual([expect.objectContaining({qty:2,locationId:f.location.id})]);
 await page.getByRole('button',{name:/convert to purchase invoice/i}).first().click();const invoice=await record('purchase_invoice');
 expect(invoice.sourceId).toBe(grn.id);expect(invoice.discount).toBe(100);await post(page);
 const im=await db.from('StockMove').select('id').eq('tenantId',f.tenant).eq('documentId',invoice.id);expect(im.error).toBeNull();expect(im.data).toHaveLength(0);
 const j=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${invoice.number}`);expect(j.error).toBeNull();expect(j.data).toHaveLength(1);
 for(const doc of [invoice,grn,po]){
   const type=doc===invoice?'purchase_invoice':doc===grn?'goods_receipt':'purchase_order';
   await page.goto(`/docs/${type}`);await page.getByRole('searchbox').first().fill(doc.number);
   await page.getByRole('button',{name:`Actions for ${doc.number}`}).click();await page.getByRole('menuitem',{name:/^delete$/i}).click();await page.getByRole('dialog').getByRole('button',{name:/^delete$/i}).click();
   await expect.poll(async()=>{const q=await db.from('Document').select('id').eq('tenantId',f.tenant).eq('id',doc.id);return q.data?.length;},{timeout:60_000}).toBe(0);
 }
 const moves=await db.from('StockMove').select('id').eq('tenantId',f.tenant).in('documentId',[po.id,grn.id,invoice.id]);expect(moves.error).toBeNull();expect(moves.data).toHaveLength(0);
 const journals=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${invoice.number}`);expect(journals.error).toBeNull();expect(journals.data).toHaveLength(0);
});
