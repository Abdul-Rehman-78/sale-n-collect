import QRCode from "qrcode";
import { buildBuyerParty, buildPrintFileName, buildSellerParty } from "@/lib/document-print";
import { FBR_SANDBOX_BUYERS } from "@/lib/fbr-sandbox-buyers";
import { getRequestLocale } from "@/lib/i18n/server";
import type { AppLocale } from "@/lib/i18n/locale";
import type { Company } from "@/types/database";

const DEMO_IRN = "IRN-20250916-DEMO01";
const DEMO_QR_PAYLOAD = JSON.stringify({
  irn: DEMO_IRN,
  sellerNtn: "1234567-8",
  invoiceNumber: "SI-0001",
  total: 126850,
  date: "2025-09-16",
});

export async function buildDemoInvoicePreview(company: Company | null, locale?: AppLocale) {
  let printLocale: AppLocale = locale ?? "en";
  if (!locale) {
    try {
      printLocale = await getRequestLocale();
    } catch {
      printLocale = "en";
    }
  }
  const seller = company ? buildSellerParty(company) : buildSellerParty({
    name: "Noor Traders (Pvt) Ltd",
    ntn: "1234567-8",
    strn: "3277876123456",
    address: "Plot 14, S.I.T.E., Karachi",
    phone: "021-111-667-667",
  });

  const reg = FBR_SANDBOX_BUYERS.registered;
  const buyer = buildBuyerParty(
    {
      name: reg.name,
      ntn: reg.ntn,
      strn: reg.strn,
      phone: reg.phone,
      address: reg.address,
      registrationType: reg.registrationType,
      province: reg.province,
    },
    reg.province
  );

  const lines = [
    {
      id: "demo-1",
      itemCode: "FAN-24",
      description: 'Ceiling Fan 56"',
      hsCode: "8414.5110",
      qty: 10,
      rate: 8500,
      taxRate: 18,
      amount: 85000,
      unitCode: "pcs",
    },
    {
      id: "demo-2",
      itemCode: "LED-12",
      description: "LED Bulb 12W",
      hsCode: "8539.5210",
      qty: 50,
      rate: 450,
      taxRate: 18,
      amount: 22500,
      unitCode: "pcs",
      furtherTax: 337.5,
    },
  ];

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const taxAmount = lines.reduce((sum, line) => sum + line.amount * (line.taxRate / 100), 0);
  const grandTotal = subtotal + taxAmount;
  const demoQr = await QRCode.toDataURL(DEMO_QR_PAYLOAD);

  return {
    doc: {
      type: "sale_invoice",
      number: "SI-0001",
      date: "2025-09-16",
      createdAt: "2025-09-16T10:30:00.000Z",
      subtotal,
      taxAmount,
      discount: 0,
      grandTotal,
      fbrIrn: DEMO_IRN,
      fbrQrPayload: demoQr,
      fbrStatus: "fiscalized",
      notes: "Thank you for your business.",
      poNo: "PO-7742",
      deliveryChallanNo: "DC-2210",
    },
    seller,
    buyer,
    lines,
    fbrDemo: true,
    printFileName: buildPrintFileName("SI-0001", buyer?.name),
    printLocale,
  };
}
