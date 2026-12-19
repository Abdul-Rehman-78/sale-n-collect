import {expect,test} from '@playwright/test';
import {createClient} from '@supabase/supabase-js';
import {readFileSync,writeFileSync} from 'node:fs';

test('two tabs posting the same invoice create at most one stock move and journal',async({page,context})=>{
 test.skip(process.env.PURCHASE_QA_FINANCIAL!=='1','Requires explicitly prepared, isolated tenant fixtures');test.setTimeout(240_000);
 const path='/tmp/purchase-financial-current.json', f=JSON.parse(readFileSync(path,'utf8'));
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
 await page.goto('/docs/purchase_invoice/new');await expect(page.locator('#party')).not.toHaveAttribute('aria-busy','true',{timeout:30_000});
 await page.locator('#party').click();await page.getByRole('option',{name:/PW Atlas Industrial Suppliers/i}).first().click();
 await page.getByRole('button',{name:/^location$/i}).first().click();await page.getByRole('option',{name:f.location.name}).click();
 await page.getByRole('combobox',{name:/^item 1$/i}).fill('PW Stock Tracked');await page.getByRole('option',{name:/PW Stock Tracked Bearing/i}).first().click();
 await page.getByRole('textbox',{name:/^quantity 1$/i}).fill('2');await page.getByRole('textbox',{name:/^rate 1$/i}).fill('1000');
 await page.getByRole('button',{name:/notes & discount/i}).click();await page.locator('#purchase-doc-notes').fill(`PW concurrency ${f.run}`);
 await page.getByRole('button',{name:/^save draft$/i}).first().click();await page.waitForURL(/\/docs\/purchase_invoice\/(?!new)[^/]+$/,{timeout:45_000});
 const ref=decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!);const doc=await db.from('Document').select('id,number,notes').eq('tenantId',f.tenant).eq('type','purchase_invoice').or(`id.eq.${ref},number.eq.${ref}`).single();
 expect(doc.error).toBeNull();expect(doc.data!.notes).toContain(f.run);f.createdDocs.push({...doc.data,type:'purchase_invoice'});writeFileSync(path,JSON.stringify(f),{mode:0o600});
 const second=await context.newPage();await second.goto(`/docs/purchase_invoice/${doc.data!.id}`);
 await Promise.all([page,second].map(p=>p.getByRole('button',{name:/^review/i}).first().click({timeout:30_000})));
 await Promise.all([page,second].map(p=>p.getByRole('button',{name:/^post$/i}).first().click({timeout:30_000})));
 await expect.poll(async()=>{const q=await db.from('Document').select('status').eq('tenantId',f.tenant).eq('id',doc.data!.id).single();return q.data?.status;},{timeout:60_000}).toBe('posted');
 const moves=await db.from('StockMove').select('id,qty').eq('tenantId',f.tenant).eq('documentId',doc.data!.id);expect(moves.error).toBeNull();expect(moves.data).toEqual([expect.objectContaining({qty:2})]);
 const journal=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${doc.data!.number}`);expect(journal.error).toBeNull();expect(journal.data).toHaveLength(1);
 await second.close();await page.goto('/docs/purchase_invoice');await page.getByRole('searchbox').first().fill(doc.data!.number);await page.getByRole('button',{name:`Actions for ${doc.data!.number}`}).click();await page.getByRole('menuitem',{name:/^delete$/i}).click();await page.getByRole('dialog').getByRole('button',{name:/^delete$/i}).click();
 await expect.poll(async()=>{const q=await db.from('Document').select('id').eq('tenantId',f.tenant).eq('id',doc.data!.id);return q.data?.length;},{timeout:60_000}).toBe(0);
 const left=await db.from('StockMove').select('id').eq('tenantId',f.tenant).eq('documentId',doc.data!.id);expect(left.error).toBeNull();expect(left.data).toHaveLength(0);
 const remaining=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${doc.data!.number}`);expect(remaining.error).toBeNull();expect(remaining.data).toHaveLength(0);
});
