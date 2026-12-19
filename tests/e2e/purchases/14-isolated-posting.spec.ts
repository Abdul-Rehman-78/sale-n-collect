import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

test('isolated purchase invoice posts and reverses stock and payable', async ({page}) => {
  test.skip(process.env.PURCHASE_QA_FINANCIAL !== '1', 'Requires explicitly prepared, isolated tenant fixtures');
  test.setTimeout(180_000);
  const path = '/tmp/purchase-financial-current.json';
  const f = JSON.parse(readFileSync(path,'utf8'));
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const target = f.createdDocs.at(-1);
  expect(target?.type).toBe('purchase_invoice');
  const document = await db.from('Document').select('id,number,notes,status').eq('tenantId',f.tenant).eq('id',target.id).single();
  expect(document.error).toBeNull();
  expect(document.data!.notes).toContain(f.run);
  expect(document.data!.status).toBe('draft');
  await page.goto(`/docs/purchase_invoice/${target.id}`);
  await page.getByRole('button',{name:/^review (purchase )?invoice$/i}).first().click({timeout:30_000});
  await page.getByRole('button',{name:/^post$/i}).first().click();
  await expect(page.getByText('Posted',{exact:true}).first()).toBeVisible({timeout:45_000});
  const moves=await db.from('StockMove').select('qty,locationId,reason').eq('tenantId',f.tenant).eq('documentId',document.data!.id);
  expect(moves.error).toBeNull();
  expect(moves.data).toEqual([expect.objectContaining({qty:2,locationId:f.location.id,reason:'purchase_invoice'})]);
  const journal=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${document.data!.number}`);
  expect(journal.error).toBeNull();expect(journal.data).toHaveLength(1);
  const lines=await db.from('JournalLine').select('accountId,debit,credit').eq('entryId',journal.data![0].id);
  expect(lines.error).toBeNull();expect(lines.data).toHaveLength(3);
  for(const [code,field,amount] of [['1200','debit',2000],['2100','debit',360],['2000','credit',2360]] as const) {
    const account=f.accounts.find((a:{code:string})=>a.code===code);
    expect(lines.data!.find(line=>line.accountId===account.id)?.[field]).toBe(amount);
  }
  await page.goto('/docs/purchase_invoice');
  await page.getByRole('searchbox').first().fill(document.data!.number);
  await page.getByRole('button',{name:`Actions for ${document.data!.number}`}).click();
  await page.getByRole('menuitem',{name:/^delete$/i}).click();
  await page.getByRole('dialog').getByRole('button',{name:/^delete$/i}).click();
  await expect.poll(async()=>{const r=await db.from('Document').select('id').eq('tenantId',f.tenant).eq('id',document.data!.id);return r.data?.length;},{timeout:60_000}).toBe(0);
  const remainingMoves=await db.from('StockMove').select('id').eq('tenantId',f.tenant).eq('documentId',document.data!.id);
  const remainingJournal=await db.from('JournalEntry').select('id').eq('tenantId',f.tenant).eq('number',`JV-${document.data!.number}`);
  expect(remainingMoves.error).toBeNull();expect(remainingMoves.data).toHaveLength(0);
  expect(remainingJournal.error).toBeNull();expect(remainingJournal.data).toHaveLength(0);
});
