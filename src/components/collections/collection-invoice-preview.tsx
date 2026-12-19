"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { renderCollectionInvoiceHtmlCore } from "@/lib/collections/invoice-html-core";
import type { CollectionTemplateLayout } from "@/lib/collections/templates";
import { isSalesStructureId } from "@/lib/collections/templates";
import { renderSalesTemplateHtml } from "@/lib/collections/sales-template-html";
import type { CollectionInvoiceBranding } from "@/lib/collections/template-customization";
import type { PreviousBalanceItem } from "@/lib/collections/previous-balance";

type PreviewLine = { description: string; qty: number; rate: number; amount: number };

/** Sample previous balances (sum 25,000). The second month uses the current charge's service. */
const PREVIEW_PREVIOUS_BALANCE_ITEMS: PreviousBalanceItem[] = [
  { month: "2026-09", amount: 15_000, service: "Retainer support" },
  { month: "2026-08", amount: 10_000 },
];
const PREVIEW_PREVIOUS_BALANCE = PREVIEW_PREVIOUS_BALANCE_ITEMS.reduce((sum, item) => sum + item.amount, 0);

function sampleFor(type: string): {
  partyName: string;
  contactName: string;
  invoiceNo: string;
  issueDate: string;
  dueDate: string;
  issueISO: string;
  dueISO: string;
  overdue?: string;
  lines: PreviewLine[];
} {
  if (type === "statement") {
    return {
      partyName: "Northwind Traders",
      contactName: "Ayesha Khan",
      invoiceNo: "COL-2026-0018",
      issueDate: "19 Oct 2026",
      issueISO: "2026-10-19",
      dueDate: "02 Nov 2026",
      dueISO: "2026-11-02",
      lines: [
        { description: "RCV-2026-0004 · October retainer", qty: 1, rate: 85000, amount: 85000 },
        { description: "RCV-2026-0009 · Site visit", qty: 1, rate: 22000, amount: 22000 },
        { description: "RCV-2026-0011 · Spare parts", qty: 1, rate: 14500, amount: 14500 },
      ],
    };
  }
  if (type === "reminder") {
    return {
      partyName: "Northwind Traders",
      contactName: "Ayesha Khan",
      invoiceNo: "COL-2026-0012",
      issueDate: "01 Oct 2026",
      issueISO: "2026-10-01",
      dueDate: "01 Oct 2026",
      dueISO: "2026-10-01",
      overdue: "18 days overdue",
      lines: [{ description: "Original invoice COL-2026-0007", qty: 1, rate: 120000, amount: 120000 }],
    };
  }
  if (type === "claim") {
    return {
      partyName: "Hassan Ali",
      contactName: "",
      invoiceNo: "COL-2026-0021",
      issueDate: "19 Oct 2026",
      issueISO: "2026-10-19",
      dueDate: "26 Oct 2026",
      dueISO: "2026-10-26",
      lines: [{ description: "October field claim", qty: 1, rate: 18500, amount: 18500 }],
    };
  }
  if (type === "proforma") {
    return {
      partyName: "Northwind Traders",
      contactName: "Ayesha Khan",
      invoiceNo: "COL-2026-0030",
      issueDate: "19 Oct 2026",
      issueISO: "2026-10-19",
      dueDate: "02 Nov 2026",
      dueISO: "2026-11-02",
      lines: [
        { description: "Proposed installation", qty: 1, rate: 150000, amount: 150000 },
        { description: "Training day", qty: 2, rate: 25000, amount: 50000 },
      ],
    };
  }
  if (type === "payment_request") {
    return {
      partyName: "Northwind Traders",
      contactName: "Ayesha Khan",
      invoiceNo: "COL-2026-0014",
      issueDate: "19 Oct 2026",
      issueISO: "2026-10-19",
      dueDate: "02 Nov 2026",
      dueISO: "2026-11-02",
      lines: [{ description: "Amount due on open receivables", qty: 1, rate: 175000, amount: 175000 }],
    };
  }
  return {
    partyName: "Northwind Traders",
    contactName: "Ayesha Khan",
    invoiceNo: "COL-2026-0014",
    issueDate: "19 Oct 2026",
      issueISO: "2026-10-19",
    dueDate: "02 Nov 2026",
      dueISO: "2026-11-02",
    lines: [
      { description: "Professional services", qty: 2, rate: 75000, amount: 150000 },
      { description: "Software licence", qty: 1, rate: 45000, amount: 45000 },
    ],
  };
}

export function CollectionInvoicePreview({
  templateType,
  templateId,
  layout,
  branding,
  titleText,
  companyName,
  flyerHtml = null,
}: {
  templateType: string;
  templateId: string;
  layout: CollectionTemplateLayout;
  branding: CollectionInvoiceBranding;
  titleText: string;
  companyName: string;
  flyerHtml?: string | null;
}) {
  const isSales = isSalesStructureId(templateId);
  const isQuotation = templateId === "quotation" || templateType === "quotation";
  // The preview renders the same HTML the print route, PDF, email and WhatsApp send, so the two cannot drift apart.
  const html = useMemo(() => {
    if (isSales) return "";
    const sample = sampleFor(templateType);
    const currentCharges = sample.lines.reduce((sum, line) => sum + line.amount, 0);
    const previousBalance = isQuotation ? 0 : PREVIEW_PREVIOUS_BALANCE;
    return renderCollectionInvoiceHtmlCore({
      invoiceNo: sample.invoiceNo,
      templateId,
      type: templateType,
      issueDate: sample.issueISO,
      dueDate: sample.dueISO,
      partyName: sample.partyName,
      contactName: sample.contactName,
      taxId: "",
      subtotal: currentCharges,
      tax: 0,
      previousBalance,
      previousBalanceItems: isQuotation ? [] : PREVIEW_PREVIOUS_BALANCE_ITEMS,
      total: currentCharges + previousBalance,
      version: 1,
      status: "final",
      lines: sample.lines,
      company: {
        name: companyName || "Your company",
        address: branding.address || "Address appears here",
        phone: branding.phone,
        secondaryPhone: branding.secondaryPhone,
        logoUrl: branding.logoDataUrl,
      },
      layout: {
        ...layout,
        titleText: titleText.trim(),
        footerText: branding.footerText.trim() || "Footer text appears here",
      },
      flyer: null,
    });
  }, [isSales, isQuotation, templateId, templateType, layout, branding, titleText, companyName]);

  if (isSales) {
    return <SalesTemplatePreview templateId={templateId} layout={layout} branding={branding} companyName={companyName} />;
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[#e8e6e1] p-3 md:p-5 dark:bg-muted/30">
      <A4Scaler>
        <iframe
          title="Collection invoice preview"
          data-testid="collection-invoice-preview"
          srcDoc={html}
          sandbox=""
          scrolling="no"
          className="block shrink-0 border-0 bg-white shadow-sm"
          style={{ width: A4_WIDTH_PX, height: A4_HEIGHT_PX }}
        />
      </A4Scaler>

      {!isQuotation && flyerHtml ? <FlyerPreviewFrame flyerHtml={flyerHtml} /> : null}
    </div>
  );
}

/** The Sales templates, filled with a sample receivable and the company's branding. */
function SalesTemplatePreview({
  templateId,
  layout,
  branding,
  companyName,
}: {
  templateId: string;
  layout: CollectionTemplateLayout;
  branding: CollectionInvoiceBranding;
  companyName: string;
}) {
  const html = useMemo(
    () =>
      renderSalesTemplateHtml({
        invoiceNo: "COL-2026-0014",
        templateId,
        type: templateId,
        issueDate: "2026-10-19",
        dueDate: "2026-11-02",
        partyName: "Northwind Traders",
        contactName: "Ayesha Khan",
        taxId: "",
        subtotal: 195000,
        tax: 0,
        previousBalance: 25000,
        total: 220000,
        version: 1,
        status: "final",
        lines: [{ description: "Professional services", qty: 1, rate: 195000, amount: 195000 }],
        company: {
          name: companyName,
          address: branding.address,
          phone: branding.phone,
          secondaryPhone: branding.secondaryPhone,
          logoUrl: branding.logoDataUrl,
        },
        layout,
        flyer: null,
      }),
    [templateId, layout, branding, companyName],
  );
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[#e8e6e1] p-3 md:p-5 dark:bg-muted/30">
      <A4Scaler>
        <iframe
          title="Sales template preview"
          data-testid="collection-invoice-preview"
          srcDoc={html}
          sandbox=""
          className="block shrink-0 border-0 bg-white shadow-sm"
          style={{ width: A4_WIDTH_PX, height: A4_HEIGHT_PX }}
        />
      </A4Scaler>
    </div>
  );
}

function A4Scaler({ children }: { children: React.ReactNode }) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.max(0.1, Math.min(1, width / A4_WIDTH_PX)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={outerRef}>
      <div className="mx-auto overflow-hidden" style={{ width: A4_WIDTH_PX * scale, height: A4_HEIGHT_PX * scale }}>
        <div style={{ width: A4_WIDTH_PX, height: A4_HEIGHT_PX, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
      </div>
    </div>
  );
}

/** A4 at 96dpi — the iframe renders the flyer sheet at true print size, then scales to fit. */
const A4_WIDTH_PX = 793.7;
const A4_HEIGHT_PX = 1122.5;

function FlyerPreviewFrame({ flyerHtml }: { flyerHtml: string }) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.max(0.1, Math.min(1, width / A4_WIDTH_PX)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outerRef} className="mt-4">
      <div
        data-testid="collection-invoice-services-frame"
        className="mx-auto overflow-hidden bg-white shadow-sm"
        style={{ width: A4_WIDTH_PX * scale, height: A4_HEIGHT_PX * scale }}
      >
        <iframe
          title="Collection invoice page 2"
          srcDoc={flyerHtml}
          data-testid="collection-invoice-services"
          scrolling="no"
          className="block border-0 bg-white"
          style={{
            width: A4_WIDTH_PX,
            height: A4_HEIGHT_PX,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      </div>
    </div>
  );
}
