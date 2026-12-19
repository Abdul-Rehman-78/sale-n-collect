import {expect,test} from '@playwright/test';
import {createClient} from '@supabase/supabase-js';
import {writeFileSync} from 'node:fs';

test('upload a mock purchase invoice PDF and observe extraction outcome',async({page,context})=>{
 test.skip(process.env.PURCHASE_QA_IMPORT!=='1','Requires explicitly authorized extraction');test.setTimeout(180_000);
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!);const tenant='mia-arabia-df404b6e';
 const name=`pw-extraction-${Date.now()}.pdf`;writeFileSync('/tmp/purchase-extraction-current.json',JSON.stringify({tenant,name}),{mode:0o600});
 const doc=await context.newPage();await doc.setContent('<h1>TEST PURCHASE INVOICE</h1><p>Vendor: PW Atlas Industrial Suppliers</p><p>Invoice QA-IMPORT-123 Date 2026-11-14</p><p>Item: Test Bearing, Quantity 2, Rate 1000, Tax 18%, Total 2360</p>');const pdf=await doc.pdf({format:'A4'});await doc.close();
 await page.goto('/purchases/import');await page.locator('input[type=file]').first().setInputFiles({name,mimeType:'application/pdf',buffer:pdf});await page.getByRole('button',{name:/^extract$/i}).click();
 let row:{id:string,extractionStatus:string,extractionError:string,documentId:string|null,extractedData:unknown}|undefined;
 await expect.poll(async()=>{const q=await db.from('PurchaseDocumentImport').select('id,extractionStatus,extractionError,documentId,extractedData').eq('tenantId',tenant).eq('fileName',name);if(q.error)throw q.error;row=q.data?.[0];return row?.extractionStatus;},{timeout:120_000,intervals:[2000,4000]}).toMatch(/needs_review|failed|linked/);
 expect(row).toBeTruthy();writeFileSync('/tmp/purchase-extraction-current.json',JSON.stringify({tenant,name,row}),{mode:0o600});
 console.log(`Extraction status: ${row!.extractionStatus}; error: ${row!.extractionError||'none'}`);
 expect(row!.documentId).toBeNull();
 expect(row!.extractionStatus).toBe('needs_review');
 expect(JSON.stringify(row!.extractedData).toLowerCase()).toContain('bearing');
 const removed=await db.from('PurchaseDocumentImport').delete().eq('tenantId',tenant).eq('id',row!.id).eq('fileName',name).select('id');expect(removed.error).toBeNull();expect(removed.data).toHaveLength(1);
});
