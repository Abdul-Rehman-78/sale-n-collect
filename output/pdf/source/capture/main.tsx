import React from 'react';
import { createRoot } from 'react-dom/client';
import { DashboardOverview } from '@/components/dashboard-overview';
import { DashboardPeriodProvider } from '@/components/dashboard-period';
import { LanguageProvider } from '@/components/language-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { AppShell } from '@/components/app-shell';
import { PurchaseImportReview } from '@/components/purchase-import-review';
import { DocumentPrintView } from '@/components/document-print-view';
import { ErpAiAssistantWidget } from '@/components/erp-ai-assistant-widget';
import { SaleInvoiceList } from '@/components/sale-invoice-list';
import '@/app/globals.css';
import '@/styles/invoice-print.css';
import './showcase.css';

const query = new URLSearchParams(location.search);
const view = query.get('view') || 'dashboard';
const captureLocale = query.get('locale') === 'ur-ar' ? 'ur-ar' : 'en';
const isUrdu = captureLocale === 'ur-ar';
localStorage.setItem('jadeedx-locale', captureLocale);
const fixtureNames: Record<string,string> = {'Atlas Trading':'اٹلس ٹریڈنگ','Ayesha Khan':'عائشہ خان','Crescent Retail':'کریسنٹ ریٹیل','Northline Packaging':'نارتھ لائن پیکیجنگ','Unity Stores':'یونٹی اسٹورز','Harbor Supplies':'ہاربر سپلائز','Summit Distributors':'سمٹ ڈسٹری بیوٹرز','Cedar Traders':'سیڈر ٹریڈرز','Metro Wholesale':'میٹرو ہول سیل','Main warehouse':'مرکزی گودام','Packaging cartons':'پیکیجنگ کارٹن','Packing tape rolls':'پیکنگ ٹیپ رول','Sample Business Avenue, Lahore, Punjab':'نمونہ بزنس ایونیو، لاہور، پنجاب','Sample Market Road, Lahore':'نمونہ مارکیٹ روڈ، لاہور','Punjab':'پنجاب'};
const demo = (s:string) => isUrdu ? fixtureNames[s] || s : s;
const values=[18,23,20,32,27,42,36,49,44,63,55,72];
const data = {
  kpis:[
    {id:'sales',label:'Total sales',value:'PKR 2,480,000',delta:18,series:values.map(value=>({value}))},
    {id:'invoices',label:'Invoices',value:'128',delta:12,series:[4,3,6,4,8,7,11,9,12,10,14,16].map(value=>({value}))},
    {id:'customers',label:'Customers',value:'42',delta:8,series:[1,3,2,4,3,5,4,6,5,8,7,9].map(value=>({value}))},
    {id:'pending',label:'Pending FBR',value:'3',delta:-25,series:[9,7,8,5,6,4,5,4,3,4,2,3].map(value=>({value}))},
  ],
  chart:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((label,i)=>({label,value:[105,128,139,152,160,177,185,203,210,248,0,0][i]*10000})),
  recent:[{id:'1',name:'Crescent Retail',date:'15 Oct 2026',amount:118000,direction:'in',href:'#'},{id:'2',name:'Northline Packaging',date:'14 Oct 2026',amount:59000,direction:'out',href:'#'},{id:'3',name:'Unity Stores',date:'14 Oct 2026',amount:59000,direction:'in',href:'#'}],
  extra:{purchasesValue:'PKR 1,320,000',purchasesDelta:6,fiscalizedRate:97.7,fiscalizedCount:125,avgInvoice:'PKR 19,375',topCustomer:{name:'Crescent Retail',value:'PKR 420,000'},failedFbr:0,pendingFbr:3,postedPendingFbr:3},
};
const sourceLines=[{description:'Packaging cartons',itemCode:'CTN-100',hsCode:'4819.1000',uomCode:'pcs',qty:100,rate:350,taxRate:18,amount:35000},{description:'Packing tape rolls',itemCode:'TAP-050',hsCode:'3919.1000',uomCode:'pcs',qty:50,rate:300,taxRate:18,amount:15000}];
const extracted={vendorName:'Northline Packaging',vendorNtn:'0000000',vendorStrn:'',vendorAddress:'Sample Industrial Estate, Lahore',documentNumber:'NP-2048',documentDate:'2026-10-14',dueDate:'2026-11-14',poNumber:'PO-0042',deliveryChallan:'GRN-0038',notes:'Fictional showcase data',subtotal:50000,taxAmount:9000,discount:0,grandTotal:59000,lines:sourceLines,readMode:'vision',pagesSkipped:0};
const reviewed={partyId:null,locationId:'loc-1',date:'2026-10-14',lines:sourceLines.map((l,i)=>({...l,itemId:'',sourceLineIndex:i})),notes:'',discount:0,poNo:'PO-0042',deliveryChallanNo:'GRN-0038',linkToDocumentId:null,updatedAt:'2026-10-15T10:00:00Z'};
const context={import:{id:'showcase',tenantId:'demo',documentType:'purchase_invoice',fileName:'northline-invoice.png',fileSize:164000,mimeType:'image/png',extractedData:extracted,reviewedData:reviewed,extractionStatus:'needs_review',extractionError:'',documentId:null,createdAt:'2026-10-15T10:00:00Z',updatedAt:'2026-10-15T10:00:00Z'},vendors:[{id:'vendor-1',name:'Northline Packaging',ntn:'0000000',kind:'vendor'}],items:sourceLines.map((l,i)=>({id:`item-${i}`,sku:l.itemCode,name:l.description,hsCode:l.hsCode,taxRate:18,saleRate:l.rate,purchaseRate:l.rate,uomId:'pcs',reorderLevel:10,locationId:'loc-1'})),locations:[{id:'loc-1',name:'Main warehouse'}],reviewed,vendorSuggestions:[{id:'vendor-1',name:'Northline Packaging',reason:'Exact vendor name'}],duplicate:null,permissions:{canSave:true,canConfirm:true,canRetry:true,readOnly:false},extractionStale:false};
if(new URLSearchParams(location.search).get('matched')==='1'){
  reviewed.partyId='vendor-1' as any;
  reviewed.lines=reviewed.lines.map((l,i)=>({...l,itemId:`item-${i}`}));
}

const company={name:'Atlas Trading',ntn:'0000000',strn:'',address:'Sample Business Avenue, Lahore, Punjab',phone:'',email:'accounts@example.com'};
const printLines=[{id:'l1',itemCode:'CTN-100',description:'Packaging cartons',hsCode:'4819.1000',qty:100,rate:500,taxRate:18,amount:50000,unitCode:'pcs'},{id:'l2',itemCode:'TAP-050',description:'Packing tape rolls',hsCode:'3919.1000',qty:100,rate:500,taxRate:18,amount:50000,unitCode:'pcs'}];
const invoice={type:'sale_invoice',number:'SI-0126',date:'2026-10-15',createdAt:'2026-10-15T10:00:00Z',subtotal:100000,taxAmount:18000,discount:0,grandTotal:118000,fbrIrn:'DEMO - NOT SUBMITTED',fbrInvoiceNumber:null,fbrQrPayload:'/showcase-assets/demo-invoice-qr.svg',fbrStatus:'draft',notes:'Sample invoice for product demonstration only.',poNo:'PO-1086',deliveryChallanNo:'DC-0084'};
// 128 posted invoices / 125 fiscalized / PKR 2,480,000, matching the dashboard.
const saleRows=Array.from({length:128},(_,i)=>({
  id:`showcase-invoice-${i}`,type:'sale_invoice',
  number:`SI-${String(128-i).padStart(4,'0')}`,
  date:`2026-10-${String(15-Math.floor(i/9)).padStart(2,'0')}`,
  partyName:['Harbor Supplies','Unity Stores','Crescent Retail','Summit Distributors','Cedar Traders','Metro Wholesale'][i%6],
  partyId:`customer-${i%42}`,grandTotal:i===0?35400:i===1?59000:i===2?118000:i===127?35600:18000,
  status:'posted',fbrStatus:i<3?'pending':'fiscalized',cancelled:false,
  fbrIrn:i<3?null:`DEMO-FBR-${String(i).padStart(4,'0')}`,
  createdAt:'2026-10-15T10:00:00Z',locationName:'Main warehouse',
}));

if(isUrdu){
  data.recent.forEach(row=>{row.name=demo(row.name);row.date=row.date.replace('Oct','اکتوبر');});
  data.extra.topCustomer.name=demo(data.extra.topCustomer.name);
  company.name=demo(company.name);company.address=demo(company.address);
  printLines.forEach(row=>{row.description=demo(row.description);row.unitCode='عدد';});
  saleRows.forEach(row=>{row.partyName=demo(row.partyName);row.locationName=demo(row.locationName);});
  invoice.fbrIrn='نمونہ - FBR کو جمع نہیں کیا گیا';
}

function Content(){
  if(view==='invoice')return <div className="invoice-capture"><DocumentPrintView printLocale={captureLocale} doc={invoice} company={company} seller={{...company,province:demo('Punjab')}} buyer={{name:demo('Crescent Retail'),ntn:'0000000',strn:'',address:demo('Sample Market Road, Lahore'),province:demo('Punjab')}} locationName="Main warehouse" lines={printLines} fbrDemo footer={{address:company.address,phone:'',email:company.email,landline:'',notes:''}} /></div>;
  if(view==='urdu')return <div id="urdu-label" dir="rtl">اردو</div>;
  return <AppShell companyName={demo('Atlas Trading')} userId="demo" userName={demo('Ayesha Khan')} userRole="admin" askAiAllowed={false}>
    <div className="capture-demo-label">{isUrdu?'فرضی کاروباری ڈیٹا':'FICTIONAL DEMO DATA'}</div>
    {view==='import'?<PurchaseImportReview context={context as any}/>:view==='sales'?<SaleInvoiceList rows={saleRows as any} documentCaps={{create:true,export:true,delete:false}}/>:<DashboardOverview data={{daily:data,weekly:data,monthly:data} as any}/>}
    {view==='assistant'?<ErpAiAssistantWidget allowed/>:null}
  </AppShell>;
}

createRoot(document.getElementById('root')!).render(<ThemeProvider><LanguageProvider initialLocale={captureLocale}><DashboardPeriodProvider><Content/></DashboardPeriodProvider></LanguageProvider></ThemeProvider>);
