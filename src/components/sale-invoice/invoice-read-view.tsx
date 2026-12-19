import { useState } from "react";
import { ArrowRight, CalendarDays, Check, Clock, FileText, MapPin, Package, X, Zap } from "lucide-react";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { cn } from "@/lib/utils";
import type { LineInput } from "@/actions/documents";
import { RegistrationPill } from "@/components/maintain/party-workspace-shared";
import type { ReactNode } from "react";
import { WhatsAppContactAvatar } from "@/components/whatsapp/inbox/contact-avatar";
import { CheckFbrRegistrationLink } from "./check-fbr-registration-link";
import type { PartyRecord } from "@/actions/parties";
import { documentCopy, formatBilingualName, lineUrduSubtitle } from "@/lib/document-locale-copy";
import { formatPrintDate, pkr, fmtDecimal, todayIso } from "@/lib/format";
import { linePrintMetrics } from "@/lib/document-print";
import { formatBillDate, formatBillingPeriod, roundPaisa, roundRupees } from "@/lib/invoice-templates/utility-bill/format";
import { isBackupBillTemplateId, isBillTemplateId, isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import type { UtilityBillResolution } from "@/lib/invoice-templates/utility-bill/resolve";
import { amountInWordsPkr } from "@/lib/number-to-words";
import { InvoiceTotals } from "./invoice-totals";
import { UtilityBillSummary } from "./invoice-template-fields";
import { useI18n } from "@/components/language-provider";
import type { DocumentMeterReading } from "@/types/database";

export type InvoiceReadValues = {
  date: string;
  poNo?: string;
  deliveryChallanNo?: string;
  invoiceRefNo?: string;
  notes: string;
  discount: number;
  lines: LineInput[];
  invoiceTemplateId?: string;
  dueDate?: string;
  billingPeriod?: string;
  readingDate?: string;
  arrearsAmount?: number;
  adjustmentAmount?: number;
  incomeTaxAmount?: number;
  extraTaxAmount?: number;
  lateSurchargeAmount?: number;
  totalPayable?: number;
  outletNo?: string;
  advanceBroughtForward?: number;
  advanceCarriedForward?: number;
  unitsBroughtForward?: number;
  meterReading?: DocumentMeterReading | null;
};

function buildSavedBillResolution(values: InvoiceReadValues): UtilityBillResolution {
  const line = values.lines[0] as (LineInput & { amount?: number }) | undefined;
  const energyCharges = line?.amount ?? line?.valueExSt ?? roundPaisa((line?.qty ?? 0) * (line?.rate ?? 0));
  const taxRate = line?.taxRate ?? 0;
  const gstAmount = roundPaisa((energyCharges * taxRate) / 100);
  const incomeTax = values.incomeTaxAmount ?? 0;
  const extraTax = values.extraTaxAmount ?? 0;
  // Further tax is stored on the charge line (FBR furtherTax); older saved lines have none.
  const furtherTax = line?.furtherTax ?? 0;
  const currentBill = roundRupees(energyCharges + gstAmount + extraTax + furtherTax + incomeTax);
  const arrears = values.arrearsAmount ?? 0;
  const adjustment = values.adjustmentAmount ?? 0;
  const totalPayable = values.totalPayable ?? currentBill + arrears + adjustment;
  const lateSurcharge = values.lateSurchargeAmount ?? 0;
  // The backup bill stores its administrative fee in the late surcharge column; other bills show arrears.
  const adminFee = isBackupBillTemplateId(values.invoiceTemplateId) || isRentalBillTemplateId(values.invoiceTemplateId) ? lateSurcharge : arrears;
  const payableAfterDueDate = totalPayable + lateSurcharge;
  const reading = values.meterReading;
  return {
    states: [],
    effective: () => "",
    issueDate: values.date,
    calc: {
      consumedUnits: reading?.consumedUnits ?? line?.qty ?? 0,
      qty: line?.qty ?? 0,
      rate: line?.rate ?? 0,
      taxRate,
      valueExSt: energyCharges,
      salesTax: gstAmount,
      lineTotal: roundPaisa(energyCharges + gstAmount),
      energyCharges,
      gstAmount,
      extraTax,
      furtherTax,
      incomeTax,
      currentBill,
      arrears,
      adjustment,
      totalPayable,
      lateSurcharge,
      adminFee,
      payableAfterDueDate,
      amountInWords: totalPayable > 0 ? amountInWordsPkr(totalPayable) : "",
    },
    line: {
      description: line?.description ?? (isRentalBillTemplateId(values.invoiceTemplateId) ? "Monthly rent" : "Electricity"),
      hsCode: line?.hsCode ?? "2716.0000",
      uomCode: line?.uomCode ?? "",
      qty: line?.qty ?? 0,
      rate: line?.rate ?? 0,
      taxRate,
      valueExSt: energyCharges,
      extraTax,
      furtherTax,
    },
    readings: {
      meterNo: reading?.meterNo ?? "",
      meterType: reading?.meterType ?? "",
      previousReading: reading?.previousReading ?? 0,
      currentReading: reading?.currentReading ?? 0,
      consumedUnits: reading?.consumedUnits ?? line?.qty ?? 0,
      readingDate: values.readingDate ?? "",
    },
    columns: {
      dueDate: values.dueDate ?? "",
      billingPeriod: values.billingPeriod ?? "",
      readingDate: values.readingDate ?? "",
      arrearsAmount: arrears,
      adjustmentAmount: adjustment,
      incomeTaxAmount: incomeTax,
      extraTaxAmount: extraTax,
      lateSurchargeAmount: lateSurcharge,
      totalPayable,
      outletNo: values.outletNo ?? "",
      advanceBroughtForward: values.advanceBroughtForward ?? 0,
      advanceCarriedForward: values.advanceCarriedForward ?? 0,
      unitsBroughtForward: values.unitsBroughtForward ?? 0,
    },
    missing: [],
    issues: [],
    visible: [],
    autoFilled: [],
    partyUpdates: {},
  };
}

type ReadLocale = string;

function isUrAr(locale: ReadLocale) {
  return locale === "ur-ar";
}

function InvoiceReadLineCard({
  line,
  taxOn,
  hideMobileTotal = false,
  locale,
  showSaleType = true,
  rental = false,
}: {
  line: LineInput & { descriptionUr?: string };
  taxOn: boolean;
  hideMobileTotal?: boolean;
  locale: ReadLocale;
  showSaleType?: boolean;
  /** Monthly rental bill: tax columns are not shown. */
  rental?: boolean;
}) {
  const urAr = isUrAr(locale);
  const copy = urAr ? documentCopy("ur-ar") : null;
  const metrics = linePrintMetrics({ ...line, amount: line.qty * line.rate, taxRate: taxOn ? line.taxRate : 0 });
  const subtitle = lineUrduSubtitle(line.descriptionUr, locale);
  // The third element marks facts hidden on rental bills (tax and HS code).
  const allFacts: [string, string, boolean][] = urAr
    ? [
        [copy!.colHsCode, line.hsCode || "—", true],
        [copy!.colUom, line.uomCode || "pcs", false],
        [copy!.colQty, fmtDecimal(line.qty), false],
        [copy!.colUnitRate, pkr(line.rate), false],
        [copy!.colTaxPct, `${taxOn ? line.taxRate : 0}%`, true],
        ["Value ex ST", pkr(line.qty * line.rate), false],
        [copy!.colSalesTax, pkr(metrics.salesTaxApplicable), true],
        [copy!.colFurtherTax, pkr(metrics.furtherTax), true],
      ]
    : [
        ["HS code", line.hsCode || "—", true],
        ["UOM", line.uomCode || "pcs", false],
        [rental ? "Months" : "Qty", fmtDecimal(line.qty), false],
        ["Rate", pkr(line.rate), false],
        ["Tax %", `${taxOn ? line.taxRate : 0}%`, true],
        ["Value ex ST", pkr(line.qty * line.rate), false],
        ["Sales tax", pkr(metrics.salesTaxApplicable), true],
        ["Further tax", pkr(metrics.furtherTax), true],
      ];
  const facts: [string, string][] = allFacts
    .filter(([, , hiddenOnRental]) => !(rental && hiddenOnRental))
    .map(([label, value]) => [label, value]);
  const totalLabel = urAr ? copy!.colTotal : "Total";
  return (
    <article className="invoice-read-line">
      <div className="invoice-read-line-head">
        <div className="min-w-0">
          <h3>{line.description || "Untitled item"}</h3>
          {subtitle ? (
            <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground" dir="rtl" lang="ur">
              {subtitle}
            </p>
          ) : null}
        </div>
        <div className={hideMobileTotal ? "invoice-read-line-total max-md:hidden" : "invoice-read-line-total"}>
          <span>{totalLabel}</span>
          <strong>{pkr(metrics.totalValues)}</strong>
        </div>
      </div>
      <dl className="invoice-read-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </article>
  );
}

function InvoiceReadLinesTable({
  lines,
  taxOn,
  locale,
  showSaleType = true,
  rental = false,
}: {
  lines: (LineInput & { descriptionUr?: string })[];
  taxOn: boolean;
  locale: ReadLocale;
  showSaleType?: boolean;
  /** Monthly rental bill: Tax %, Sales tax and Further tax columns are hidden. */
  rental?: boolean;
}) {
  const urAr = isUrAr(locale);
  const copy = urAr ? documentCopy("ur-ar") : null;
  const head = urAr
    ? { item: copy!.colItem, hs: copy!.colHsCode, uom: copy!.colUom, qty: copy!.colQty, rate: copy!.colUnitRate, value: "Value ex ST", tax: copy!.colTaxPct, sales: copy!.colSalesTax, further: copy!.colFurtherTax, total: copy!.colTotal, totals: copy!.colTotal }
    : { item: "Item/service", hs: "HS code", uom: "UOM", qty: rental ? "Months" : "Qty", rate: "Rate", value: "Value ex ST", tax: "Tax %", sales: "Sales tax", further: "Further tax", total: "Total", totals: "Totals" };
  const rows = lines.map((line) => {
    const value = line.qty * line.rate;
    const metrics = linePrintMetrics({ ...line, amount: value, taxRate: taxOn ? line.taxRate : 0 });
    return { line, value, tax: taxOn ? line.taxRate : 0, metrics };
  });
  const sum = rows.reduce(
    (acc, row) => ({
      qty: acc.qty + row.line.qty,
      value: acc.value + row.value,
      sales: acc.sales + row.metrics.salesTaxApplicable,
      further: acc.further + row.metrics.furtherTax,
      total: acc.total + row.metrics.totalValues,
    }),
    { qty: 0, value: 0, sales: 0, further: 0, total: 0 },
  );
  const th = "px-4 py-3 text-end text-xs font-semibold whitespace-nowrap text-muted-foreground";
  const td = "px-4 py-[18px] align-middle text-sm tabular-nums text-end whitespace-nowrap";
  const uoms = new Set(rows.map((row) => row.line.uomCode || "pcs"));
  const hsPrefix = urAr ? copy!.colHsCode : "HS";
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className={cn("w-full border-collapse", rental ? "min-w-[480px]" : "min-w-[720px]")}>
        <thead className="bg-muted/50">
          <tr>
            <th scope="col" className={cn(th, "min-w-[10rem] ps-6 text-start")}>{head.item}</th>
            <th scope="col" className={th}>{head.qty}</th>
            <th scope="col" className={th}>{head.rate}</th>
            <th scope="col" className={th}>{head.value}</th>
            {!rental && <th scope="col" className={th}>{head.tax}</th>}
            {!rental && <th scope="col" className={th}>{head.sales}</th>}
            {!rental && <th scope="col" className={th}>{head.further}</th>}
            <th scope="col" className={cn(th, "pe-6")}>{head.total}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-border/60">
              <th scope="row" className={cn(td, "min-w-[10rem] ps-6 text-start font-normal whitespace-normal")}>
                <div className="font-semibold break-words">{row.line.description || "Untitled item"}</div>
                {!rental && <div className="mt-0.5 text-xs text-muted-foreground">{hsPrefix} {row.line.hsCode || "—"}</div>}
              </th>
              <td className={td}>
                {rental ? fmtDecimal(row.line.qty) : <>{fmtDecimal(row.line.qty)} <span className="text-muted-foreground">{row.line.uomCode || "pcs"}</span></>}
              </td>
              <td className={td}>{pkr(row.line.rate)}</td>
              <td className={td}>{pkr(row.value)}</td>
              {!rental && <td className={td}>{`${row.tax}%`}</td>}
              {!rental && <td className={td}>{pkr(row.metrics.salesTaxApplicable)}</td>}
              {!rental && <td className={td}>{pkr(row.metrics.furtherTax)}</td>}
              <td className={cn(td, "pe-6 font-bold")}>{pkr(row.metrics.totalValues)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-muted/50">
          <tr className="border-t border-border/60">
            <th scope="row" className={cn(td, "ps-6 text-start font-bold")}>{head.totals}</th>
            <td className={cn(td, "font-semibold")}>{uoms.size === 1 ? fmtDecimal(sum.qty) : ""}</td>
            <td className={td} />
            <td className={cn(td, "font-semibold")}>{pkr(sum.value)}</td>
            {!rental && <td className={td} />}
            {!rental && <td className={cn(td, "font-semibold")}>{pkr(sum.sales)}</td>}
            {!rental && <td className={cn(td, "font-semibold")}>{pkr(sum.further)}</td>}
            <td className={cn(td, "pe-6 font-bold text-[var(--color-forest)]")}>{pkr(sum.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function CustomerSummary({
  party,
  compact = false,
  partyLabel = "Client",
  locale = "en",
}: {
  party?: (PartyRecord & { nameUr?: string }) | null;
  compact?: boolean;
  partyLabel?: string;
  locale?: ReadLocale;
}) {
  if (!party) return <p className="text-sm text-muted-foreground">No {partyLabel.toLowerCase()} selected</p>;
  const bilingual = formatBilingualName(party.name, party.nameUr, locale);
  const hasDetails = Boolean(party.ntn || party.cnic || party.strn || party.address);
  // The editor strip is only worth showing when the customer has something to show.
  if (compact && !hasDetails) return null;
  const body = (
    <div className={compact ? "min-w-0 flex-1" : "min-w-0"}>
      {!compact && (
        <h3 className="text-base font-medium [overflow-wrap:anywhere]">
          {bilingual.primary}
          {bilingual.secondary ? (
            <>
              {" "}
              <span dir="rtl" lang="ur" className="unicode-isolate font-normal text-muted-foreground">
                {bilingual.secondary}
              </span>
            </>
          ) : null}
        </h3>
      )}
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {party.ntn && <span>NTN <span className="text-foreground">{party.ntn}</span></span>}
        {party.cnic && <span>CNIC <span className="text-foreground">{party.cnic}</span></span>}
                {party.cnic && !party.ntn && <CheckFbrRegistrationLink cnic={party.cnic} className="text-primary underline underline-offset-2" />}
        {party.strn && <span>STRN <span className="text-foreground">{party.strn}</span></span>}
      </div>
      {party.address && <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{party.address}{party.province ? ` · ${party.province}` : ""}</p>}
    </div>
  );
  if (!compact) return body;
  const facts: { label: string; value: string }[] = [
    ...(party.ntn ? [{ label: "NTN", value: party.ntn }] : []),
    ...(party.cnic ? [{ label: "CNIC", value: party.cnic }] : []),
    ...(party.strn ? [{ label: "STRN", value: party.strn }] : []),
  ];
  const address = party.address ? `${party.address}${party.province ? ` · ${party.province}` : ""}` : "";
  return (
    <div className="invoice-customer-summary invoice-customer-summary--card">
      <div className="flex min-w-0 items-center gap-2.5 md:contents">
        <WhatsAppContactAvatar seed={party.id || party.name} label={party.name} size={36} className="shrink-0 md:size-10" />
        <p className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere] md:hidden">{bilingual.primary}</p>
        {party.registrationType ? <RegistrationPill type={party.registrationType} className="h-5 shrink-0 px-2 text-[11px] md:hidden" /> : null}
      </div>
      <div className="min-w-0 flex-1 max-md:mt-2.5 max-md:border-t max-md:border-border/50 max-md:pt-2.5">
        <div className="hidden flex-wrap items-center gap-x-2.5 gap-y-1 md:flex">
          <p className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{bilingual.primary}</p>
          {party.registrationType ? <RegistrationPill type={party.registrationType} className="h-5 px-2 text-[11px]" /> : null}
          {party.cnic && !party.ntn ? <CheckFbrRegistrationLink cnic={party.cnic} className="ms-auto text-xs text-primary underline underline-offset-2" /> : null}
        </div>
        <p className="invoice-customer-line">
          {facts.map((fact) => (
            <span key={fact.label}>{fact.label} <b className="tabular-nums">{fact.value}</b></span>
          ))}
          {address ? <span className="invoice-customer-line__address">{address}</span> : null}
        </p>
        {party.cnic && !party.ntn ? (
          <div className="mt-2 md:hidden">
            <CheckFbrRegistrationLink cnic={party.cnic} className="inline-flex items-center text-xs font-medium text-primary underline underline-offset-2" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function InvoiceRecordCustomerCard({
  party,
  partyLabel = "Client",
  locale = "en",
  partyKind = "customer",
}: {
  party?: (PartyRecord & { nameUr?: string }) | null;
  partyLabel?: string;
  locale?: ReadLocale;
  partyKind?: "customer" | "vendor";
}) {
  if (!party) return <p className="text-sm text-muted-foreground">No {partyLabel.toLowerCase()} selected</p>;
  const urAr = isUrAr(locale);
  const copy = urAr ? documentCopy("ur-ar") : null;
  const bilingual = formatBilingualName(party.name, party.nameUr, locale);
  const addressLine = [party.address, party.province].filter(Boolean).join(" · ");
  const addressLabel = urAr ? copy!.address : "Address";
  const facts: { key: string; label: string; value: string }[] = [
    ...(party.ntn ? [{ key: "ntn", label: "NTN", value: party.ntn }] : []),
    ...(party.cnic ? [{ key: "cnic", label: "CNIC", value: party.cnic }] : []),
    ...(party.strn ? [{ key: "strn", label: "STRN", value: party.strn }] : []),
  ];
  const paneLabel = urAr ? copy!.partyBlockTitle(partyKind) : partyKind === "vendor" ? "Billed by" : "Billed to";
  return (
    <div className="invoice-record-party">
      <PartyAvatar name={party.name} phone={party.phone} className="invoice-record-avatar size-[68px]" />
      <div className="min-w-0">
        <p className="invoice-record-eyebrow">{paneLabel}</p>
        <p className="invoice-record-party-name [overflow-wrap:anywhere]">
          <span>{bilingual.primary}</span>
          {bilingual.secondary ? (
            <>
              {" "}
              <span dir="rtl" lang="ur" className="unicode-isolate text-muted-foreground">
                {bilingual.secondary}
              </span>
            </>
          ) : null}
        </p>
        <span className="invoice-record-chip invoice-record-chip--violet">{partyLabel}</span>
      </div>
      {facts.length > 0 || addressLine ? (
        <dl className="invoice-record-party-facts">
          {facts.map(({ key, label, value }) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd className="tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
          {addressLine && (
            <div>
              <dt>{addressLabel}</dt>
              <dd className="[overflow-wrap:anywhere]">{addressLine}</dd>
            </div>
          )}
        </dl>
      ) : null}
    </div>
  );
}

export type InvoiceLifecycleInput = {
  /** Document status: draft or posted. */
  status: string;
  /** FBR fiscalization state; only read when `showFbr` is set. */
  fbrStatus?: string | null;
  showFbr: boolean;
  cancelled?: boolean;
};

type LifecycleStep = { key: string; label: string; sub: string; state: "done" | "current" | "failed" | "todo" };

function lifecycleSteps(input: InvoiceLifecycleInput): LifecycleStep[] {
  const posted = input.status !== "draft";
  const steps: LifecycleStep[] = [
    { key: "draft", label: "Draft", sub: "Created", state: "done" },
    { key: "posted", label: "Posted", sub: posted ? "Stock and ledger updated" : "Not posted yet", state: posted ? "done" : "current" },
  ];
  if (input.showFbr) {
    const fbr = input.fbrStatus ?? "draft";
    steps.push(
      fbr === "fiscalized"
        ? { key: "fbr", label: "FBR fiscalized", sub: "Finalized and locked", state: "done" }
        : fbr === "failed"
          ? { key: "fbr", label: "FBR fiscalization", sub: "Submission failed", state: "failed" }
          : fbr === "pending" || fbr === "provisional"
            ? { key: "fbr", label: "FBR fiscalization", sub: "Submission in progress", state: "current" }
            : { key: "fbr", label: "FBR fiscalization", sub: posted ? "Waiting to be submitted" : "After posting", state: posted ? "current" : "todo" },
    );
  }
  return steps;
}

function InvoiceLifecycle({ input }: { input: InvoiceLifecycleInput }) {
  if (input.cancelled) return null;
  const steps = lifecycleSteps(input);
  return (
    <ol className="invoice-record-lifecycle" aria-label="Document progress">
      {steps.map((step) => (
        <li key={step.key} data-state={step.state}>
          <span className="invoice-record-step-icon" aria-hidden>
            {step.state === "done" ? <Check className="size-[18px]" strokeWidth={2.6} /> : step.state === "failed" ? <X className="size-[18px]" strokeWidth={2.6} /> : <Clock className="size-[18px]" strokeWidth={2.2} />}
          </span>
          <span className="invoice-record-step-label">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

function daysUntil(isoDate: string): number | null {
  const due = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${todayIso()}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(today)) return null;
  return Math.round((due - today) / 86_400_000);
}

function dueChipLabel(days: number): string {
  if (days === 0) return "Due today";
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} left`;
  return `${-days} ${days === -1 ? "day" : "days"} overdue`;
}

function DetailItem({ icon, label, value, sub, chip }: { icon?: React.ReactNode; label: string; value: React.ReactNode; sub?: string; chip?: { text: string; tone: "muted" | "danger" } }) {
  return (
    <div className="invoice-record-detail">
      <p className="invoice-record-detail-label">{icon}{label}</p>
      <p className="invoice-record-detail-value [overflow-wrap:anywhere]">
        {value}
        {chip ? <span className={cn("invoice-record-chip invoice-record-chip--sm", chip.tone === "danger" ? "invoice-record-chip--danger" : "invoice-record-chip--muted")}>{chip.text}</span> : null}
      </p>
      {sub ? <p className="invoice-record-detail-sub tabular-nums">{sub}</p> : null}
    </div>
  );
}

export type InvoiceRecordTab = { id: string; label: string; content: React.ReactNode };

/** Pill tabs under the record; only the active panel is mounted. */
export function InvoiceRecordTabs({ tabs }: { tabs: InvoiceRecordTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  if (tabs.length === 0) return null;
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  return (
    <div className="invoice-record-tabs">
      {tabs.length > 1 ? (
        <div role="group" aria-label="Document records" className="invoice-record-tabs-bar">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" aria-pressed={tab.id === current.id} data-active={tab.id === current.id} onClick={() => setActive(tab.id)}>
              {tab.label}
            </button>
          ))}
        </div>
      ) : null}
      {current.content}
    </div>
  );
}

export function InvoiceReadView({
  values,
  party,
  locationName,
  templateName,
  taxOn,
  children,
  partyLabel = "Client",
  partyKind = "customer",
  locale = "en",
  showAmountInWords,
  hideMobileLineTotal = false,
  showSaleType = true,
  documentLabels = false,
  billResolution = null,
  lifecycle,
}: {
  values: InvoiceReadValues;
  party?: (PartyRecord & { nameUr?: string }) | null;
  locationName?: string;
  templateName?: string;
  taxOn: boolean;
  children?: React.ReactNode;
  partyLabel?: string;
  partyKind?: "customer" | "vendor";
  locale?: ReadLocale;
  showAmountInWords?: boolean;
  hideMobileLineTotal?: boolean;
  showSaleType?: boolean;
  documentLabels?: boolean;
  billResolution?: UtilityBillResolution | null;
  lifecycle?: InvoiceLifecycleInput;
}) {
  const { lines } = values;
  const { t } = useI18n();
  const resolvedBill =
    billResolution ??
    (isBillTemplateId(values.invoiceTemplateId) ? buildSavedBillResolution(values) : null);
  const urAr = isUrAr(locale);
  const copy = urAr ? documentCopy("ur-ar") : null;
  const invoiceDateLabel = documentLabels ? t("common.date") : urAr ? copy!.dateLabel.replace(/\s*:$/, "") : "Invoice date";
  const locationLabel = urAr ? "لوکیشن" : "Location";
  const poLabel = urAr ? copy!.poNoLabel.replace(/\s*:$/, "") : "PO No";
  const challanLabel = urAr ? copy!.deliveryChallanNoLabel.replace(/\s*:$/, "") : "Delivery challan";
  const templateLabel = urAr ? "پرنٹ ٹیمپلیٹ" : "Print template";
  const itemsHeading = urAr ? copy!.colItem : "Items/services";
  const itemCountLabel = urAr
    ? `${lines.length} ${lines.length === 1 ? "آئٹم" : "آئٹمز"}`
    : `${lines.length} ${lines.length === 1 ? "item" : "items"}`;
  const notesHeading = urAr ? copy!.defaultNotesLabel.replace(/:$/, "") : "Notes";
  const dueDate = resolvedBill?.columns.dueDate ?? "";
  const dueDays = dueDate ? daysUntil(dueDate) : null;
  const billingPeriod = resolvedBill?.columns.billingPeriod
    ? formatBillingPeriod(resolvedBill.columns.billingPeriod) || resolvedBill.columns.billingPeriod
    : "";
  const readings = resolvedBill?.readings;
  const tableLines = resolvedBill
    ? [{
        itemId: "bill",
        itemCode: "",
        description: resolvedBill.line.description,
        hsCode: resolvedBill.line.hsCode,
        uomCode: resolvedBill.line.uomCode || "kWh",
        qty: resolvedBill.line.qty,
        rate: resolvedBill.line.rate,
        taxRate: resolvedBill.line.taxRate,
      }]
    : lines;
  return (
    <div className="invoice-body-layout invoice-record-layout">
      {lifecycle ? (
        <section className="invoice-panel invoice-record-progress">
          <InvoiceLifecycle input={lifecycle} />
        </section>
      ) : null}
      <div className="invoice-record-main">
        <section className="invoice-panel invoice-record-party-card">
          <InvoiceRecordCustomerCard party={party} partyLabel={partyLabel} locale={locale} partyKind={partyKind} />
          <div className="invoice-record-details">
            <DetailItem icon={<CalendarDays className="size-3.5" aria-hidden />} label={invoiceDateLabel} value={<span className="tabular-nums">{formatPrintDate(values.date)}</span>} />
            {dueDate ? (
              <DetailItem
                label="Due date"
                value={<span className="tabular-nums">{formatBillDate(dueDate) || dueDate}</span>}
                chip={dueDays === null ? undefined : { text: dueChipLabel(dueDays), tone: dueDays < 0 ? "danger" : "muted" }}
              />
            ) : null}
            {billingPeriod ? <DetailItem label="Billing period" value={billingPeriod} /> : null}
            {locationName ? <DetailItem icon={<MapPin className="size-3.5" aria-hidden />} label={locationLabel} value={locationName} /> : null}
            {values.invoiceRefNo ? <DetailItem label={urAr ? "اصل FBR انوائس نمبر" : "Original FBR invoice no."} value={values.invoiceRefNo} /> : null}
            {values.poNo ? <DetailItem label={poLabel} value={values.poNo} /> : null}
            {values.deliveryChallanNo ? <DetailItem label={challanLabel} value={values.deliveryChallanNo} /> : null}
            {templateName ? <DetailItem icon={<FileText className="size-3.5" aria-hidden />} label={templateLabel} value={templateName} /> : null}
          </div>
          {readings?.meterNo ? (
            <div className="invoice-record-meter">
              <div className="invoice-record-meter-head">
                <p><Zap className="size-[18px]" aria-hidden />Meter reading</p>
                <span>Meter no. <b className="tabular-nums">{readings.meterNo}</b></span>
              </div>
              <div className="invoice-record-meter-figures">
                <div><span>Previous</span><strong>{fmtDecimal(readings.previousReading)}</strong></div>
                <ArrowRight className="size-5 text-muted-foreground icon-directional" aria-hidden />
                <div><span>Current</span><strong>{fmtDecimal(readings.currentReading)}</strong></div>
                <div className="invoice-record-meter-used"><span>Consumed</span><strong>{fmtDecimal(readings.consumedUnits)} <small>kWh</small></strong></div>
              </div>
            </div>
          ) : null}
        </section>
        <section className="invoice-panel invoice-items-panel invoice-read-items invoice-record-items min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 pt-6 pb-[18px]"><h2 className="flex items-center gap-2.5 text-lg font-bold"><Package className="size-5 text-[var(--color-violet-deep)]" />{itemsHeading}</h2><span className="invoice-record-chip invoice-record-chip--muted">{itemCountLabel}</span></div>
          <div>
            <InvoiceReadLinesTable lines={tableLines} taxOn={taxOn} locale={locale} showSaleType={showSaleType} rental={isRentalBillTemplateId(values.invoiceTemplateId)} />
            <div className="md:hidden">
              <div className="invoice-read-cards">{tableLines.map((line, i) => <InvoiceReadLineCard key={i} line={line} taxOn={taxOn} hideMobileTotal={hideMobileLineTotal} locale={locale} showSaleType={showSaleType} rental={isRentalBillTemplateId(values.invoiceTemplateId)} />)}</div>
            </div>
          </div>
        </section>
        {values.notes && <section className="invoice-panel invoice-record-notes"><h2 className="mb-2 text-sm font-medium">{notesHeading}</h2><p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{values.notes}</p></section>}
      </div>
      <aside className="invoice-record-aside">
        <section className="invoice-panel invoice-record-totals">
          {resolvedBill ? (
            <UtilityBillSummary resolution={resolvedBill} embedded rental={isRentalBillTemplateId(values.invoiceTemplateId)} templateId={values.invoiceTemplateId} />
          ) : (
            <InvoiceTotals lines={values.lines} discount={values.discount} taxOn={taxOn} embedded showAmountInWords={showAmountInWords} documentLabels={documentLabels} />
          )}
        </section>
        {children ? <div className="invoice-record-fbr min-w-0">{children}</div> : null}
      </aside>
    </div>
  );
}
