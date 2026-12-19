import {expect,test} from '@playwright/test';
import {assertNoHorizontalOverflow} from './helpers';

test('purchase line export dialog opens from keyboard and escape returns focus', async ({page})=>{
 await page.goto('/docs/purchase_order');
 await page.getByRole('searchbox').first().fill('PO-PW-001');
 const trigger=page.getByRole('button',{name:/^export/i}).first();
 await trigger.focus();
 await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog');
 await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('button',{name:/^export csv$/i})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
 await expect(trigger).toBeFocused();
});

test('purchase invoice print preview fits a phone and remains scrollable',async ({page})=>{
 await page.setViewportSize({width:390,height:500});
 await page.goto('/docs/purchase_invoice');
 await page.getByRole('searchbox').first().fill('PI-PW-001');
 await page.getByRole('link',{name:'PI-PW-001',exact:true}).first().click();
 await page.waitForURL(/\/docs\/purchase_invoice\/[^/]+$/);
 const id=new URL(page.url()).pathname.split('/').pop();
 await page.goto(`/docs/purchase_invoice/${id}/print`);
 await expect(page.locator('body')).toContainText('PI-PW-001');
 await assertNoHorizontalOverflow(page,'mobile purchase invoice print');
 const scroll=page.locator('.print-preview-scroll');
 await expect(scroll).toBeVisible();
 expect(await scroll.evaluate(el=>el.scrollHeight > el.clientHeight)).toBe(true);
 await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;});
 expect(await scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
});
