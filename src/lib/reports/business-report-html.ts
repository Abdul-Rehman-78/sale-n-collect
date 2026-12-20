import type { BusinessReportModel } from "@/lib/analytics/business-report-model";
import { buildBusinessReportChartsSection } from "@/lib/reports/business-report-charts";
import { pkr } from "@/lib/format";

function esc(value: string | number | null | undefined) {
  const s = String(value ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function deltaRow(d: BusinessReportModel["executive"]["periodDeltas"][number]) {
  const pct =
    d.changePct !== undefined ? `${d.changePct > 0 ? "+" : ""}${d.changePct}%` : "—";
  return `<tr><td>${esc(d.metric)}</td><td class="num">${esc(pkr(d.current))}</td><td class="num">${d.previous !== undefined ? esc(pkr(d.previous)) : "—"}</td><td class="num">${esc(pct)}</td></tr>`;
}

const REPORT_STYLES = `
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    body {
      font-family: Inter, system-ui, -apple-system, sans-serif;
      color: #1a1a1a;
      font-size: 11px;
      line-height: 1.5;
      margin: 0;
      background: #f1f0ec;
    }
    [data-business-report] {
      max-width: 210mm;
      margin: 0 auto;
      padding: 20px 22px 28px;
      background: #fff;
    }
    .cover {
      border: 1px solid #ccc;
      border-radius: 12px;
      padding: 18px 20px;
      margin-bottom: 22px;
      background: linear-gradient(180deg, #fafaf8 0%, #fff 100%);
    }
    .cover-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
    .cover h1 { font-size: 22px; margin: 14px 0 6px; color: #274b3f; letter-spacing: -0.02em; }
    .cover-meta { margin: 0; }
    .cover-meta strong { color: #1a1a1a; }
    .muted { color: #555; font-size: 10px; }
    h2 {
      font-size: 14px;
      margin: 0 0 10px;
      color: #274b3f;
      padding-bottom: 6px;
      border-bottom: 1px solid #ccc;
    }
    h3 { font-size: 12px; margin: 14px 0 8px; color: #333; }
    .block { margin-bottom: 20px; }
    .report-section > h2 {
      margin-bottom: 12px;
    }
    .section-card {
      border: 1px solid #ccc;
      border-radius: 10px;
      padding: 14px 16px;
      background: #fff;
    }
    .section-card--flow {
      break-inside: auto;
      page-break-inside: auto;
    }
    .report-keep-together {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .page-break-soft { page-break-before: auto; break-before: auto; }
    .appendix-section {
      margin-top: 4px;
    }
    .charts-section .chart-period-foot {
      margin: 0 0 10px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    table thead {
      display: table-header-group;
    }
    table.data-table tbody tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    table.appendix-table tbody tr {
      break-inside: auto;
      page-break-inside: auto;
    }
    th, td { border: 1px solid #ccc; padding: 5px 8px; text-align: left; vertical-align: top; }
    th { background: #f5f5f2; font-weight: 600; font-size: 10px; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    table.kv { margin-top: 4px; }
    table.kv th {
      width: 42%;
      background: transparent;
      border: none;
      padding: 3px 8px 3px 0;
      font-weight: 600;
      color: #444;
    }
    table.kv td { border: none; padding: 3px 0; }
    table.dense th, table.dense td { font-size: 9px; padding: 3px 5px; }
    ul, ol { margin: 8px 0; padding-left: 20px; }
    .chart-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 8px;
      align-items: start;
    }
    .chart-card {
      border: 1px solid #ddd;
      border-radius: 8px;
      padding: 8px 10px 6px;
      background: #fafaf8;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .chart-card--wide {
      grid-column: 1 / -1;
    }
    .chart-card--compact {
      padding: 6px 10px 6px;
    }
    .chart-head h4 { margin: 0 0 1px; font-size: 10px; font-weight: 600; color: #274b3f; }
    .chart-head--tight h4 { font-size: 10px; }
    .chart-sub { margin: 0 0 4px; font-size: 8px; color: #666; line-height: 1.35; }
    .chart-svg {
      width: 100%;
      height: auto;
      display: block;
      max-height: 148px;
    }
    .chart-svg--slim {
      max-height: 28px;
    }
    .chart-empty { margin: 6px 0; font-size: 9px; color: #888; text-align: center; }
    .chart-period-foot { margin-bottom: 4px; }
    .chart-legend-inline {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 4px;
      font-size: 8px;
      color: #555;
    }
    .chart-legend-inline--tight {
      margin-top: 2px;
      gap: 8px;
    }
    .chart-legend-inline span { display: inline-flex; align-items: center; gap: 5px; }
    .chart-legend-inline i {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }
    .report-footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid #ccc;
    }
    @media print {
      html, body {
        height: auto;
        overflow: visible;
      }
      [data-business-report] {
        padding-bottom: 0;
      }
      .cover,
      .report-keep-together,
      .chart-card {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      h2, h3 {
        break-after: avoid;
        page-break-after: avoid;
      }
      .section-card--flow {
        break-inside: auto;
        page-break-inside: auto;
      }
    }
`;

export function buildBusinessReportHtml(model: BusinessReportModel, logoUrl?: string | null) {
  const logo = logoUrl
    ? `<img src="${esc(logoUrl)}" alt="" style="max-height:52px;max-width:180px;object-fit:contain;" />`
    : `<div style="font-weight:700;font-size:17px;color:#274b3f;">Amekit Sales and Collect</div>`;

  const highlightsBullets = model.executive.highlights.bullets
    .map((b) => `<li>${esc(b.text)}</li>`)
    .join("");

  const chartsSection = buildBusinessReportChartsSection(model);

  const aiBlock = model.executive.ai
    ? `<section class="block section-card">
        <h2>AI executive summary</h2>
        <p>${esc(model.executive.ai.executiveSummary)}</p>
        ${model.executive.ai.highlights.length ? `<h3>Highlights</h3><ul>${model.executive.ai.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}
        ${model.executive.ai.risks.length ? `<h3>Risks</h3><ul>${model.executive.ai.risks.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}
        ${model.executive.ai.recommendedActions.length ? `<h3>Recommended actions</h3><ol>${model.executive.ai.recommendedActions.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
      </section>`
    : "";

  const salesSection = model.sales
    ? `<section class="block report-section">
        <h2>Sales &amp; revenue</h2>
        <div class="section-card report-keep-together">
        <table class="kv"><tbody>
          <tr><th>Gross posted sales</th><td>${esc(model.sales.grossPostedLabel)}</td></tr>
          <tr><th>Posted invoices</th><td>${esc(model.sales.invoiceCount)}</td></tr>
          <tr><th>Average invoice</th><td>${esc(pkr(model.sales.averageInvoice))}</td></tr>
          <tr><th>Returns</th><td>${esc(model.sales.returnsCount)} (${esc(pkr(model.sales.returnsValue))})</td></tr>
          <tr><th>Draft pipeline (snapshot)</th><td>${esc(model.sales.draftCountSnapshot)}</td></tr>
        </tbody></table>
        </div>
        ${
          model.sales.topCustomers.length
            ? `<div class="section-card report-keep-together" style="margin-top:12px;">
        <h3>Top customers</h3>
        <table class="data-table"><thead><tr><th>Customer</th><th class="num">Amount</th></tr></thead><tbody>
          ${model.sales.topCustomers.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${esc(r.amountLabel)}</td></tr>`).join("")}
        </tbody></table>
        </div>`
            : ""
        }
        ${
          model.sales.topItems.length
            ? `<div class="section-card report-keep-together" style="margin-top:12px;">
        <h3>Top line items</h3>
        <table class="data-table"><thead><tr><th>Item</th><th class="num">Amount</th></tr></thead><tbody>
          ${model.sales.topItems.map((r) => `<tr><td>${esc(r.description)}</td><td class="num">${esc(r.amountLabel)}</td></tr>`).join("")}
        </tbody></table>
        </div>`
            : ""
        }
      </section>`
    : "";

  const fbrSection = model.fbr
    ? `<section class="block report-section">
        <h2>FBR digital invoicing</h2>
        <div class="section-card report-keep-together">
        <p class="muted" style="margin-top:0;">Period metrics below; open queue is all-time (not limited to report period).</p>
        <table class="kv"><tbody>
          <tr><th>Fiscalization rate</th><td>${esc(model.fbr.fiscalizationRate)}%</td></tr>
          <tr><th>Fiscalized / eligible</th><td>${esc(model.fbr.fiscalizedCount)} / ${esc(model.fbr.eligiblePosted)}</td></tr>
          <tr><th>Failed in period</th><td>${esc(model.fbr.failedPeriod)}</td></tr>
          <tr><th>Output tax</th><td>${esc(model.fbr.outputTaxLabel)}</td></tr>
          <tr><th>Open backlog</th><td>${esc(model.fbr.openQueue.backlogAll)}</td></tr>
          <tr><th>Failed open</th><td>${esc(model.fbr.openQueue.failedOpen)}</td></tr>
        </tbody></table>
        </div>
        ${
          model.fbr.topErrors.length
            ? `<div class="section-card report-keep-together" style="margin-top:12px;">
        <h3>Top PRAL error codes</h3>
        <table class="data-table"><thead><tr><th>Code</th><th class="num">Count</th><th>Hint</th></tr></thead><tbody>
          ${model.fbr.topErrors.map((r) => `<tr><td>${esc(r.code)}</td><td class="num">${esc(r.count)}</td><td>${esc(r.hint ?? r.sampleMessage)}</td></tr>`).join("")}
        </tbody></table>
        </div>`
            : ""
        }
      </section>`
    : "";

  const purchasesSection = model.purchases
    ? `<section class="block report-section">
        <h2>Purchases &amp; procurement</h2>
        <div class="section-card report-keep-together">
        <table class="kv"><tbody>
          <tr><th>Net PI spend</th><td>${esc(model.purchases.netPiSpendLabel)}</td></tr>
          <tr><th>PO committed</th><td>${esc(model.purchases.poCommittedLabel)}</td></tr>
          <tr><th>Open POs</th><td>${esc(model.purchases.openPoCount)} (${esc(pkr(model.purchases.openPoValue))})</td></tr>
          <tr><th>GRN without PI</th><td>${esc(model.purchases.grnWithoutPi)}</td></tr>
          <tr><th>Direct PI %</th><td>${esc(model.purchases.directPiPct)}%</td></tr>
        </tbody></table>
        </div>
        ${
          model.purchases.topVendors.length
            ? `<div class="section-card report-keep-together" style="margin-top:12px;">
        <h3>Top vendors</h3>
        <table class="data-table"><thead><tr><th>Vendor</th><th class="num">Net spend</th></tr></thead><tbody>
          ${model.purchases.topVendors.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${esc(r.spendLabel)}</td></tr>`).join("")}
        </tbody></table>
        </div>`
            : ""
        }
      </section>`
    : "";

  const appendix =
    model.fbr?.appendix.length
      ? `<section class="block section-card section-card--flow appendix-section">
        <h2>Appendix — sale invoices (max 500)</h2>
        <table class="dense appendix-table data-table"><thead><tr><th>No.</th><th>Date</th><th>Customer</th><th>FBR</th><th class="num">Total</th></tr></thead><tbody>
          ${model.fbr.appendix
            .slice(0, 100)
            .map(
              (r) =>
                `<tr><td>${esc(r.number)}</td><td>${esc(r.date)}</td><td>${esc(r.customer)}</td><td>${esc(r.fbrStatus)}</td><td class="num">${esc(pkr(r.grandTotal))}</td></tr>`
            )
            .join("")}
        </tbody></table>
        ${model.fbr.appendix.length > 100 ? `<p class="muted">Showing first 100 rows in PDF; full list in Excel export.</p>` : ""}
      </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(model.meta.title)}</title>
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div data-business-report>
    <div class="cover report-keep-together">
      <div class="cover-top">
        <div>${logo}</div>
        <p class="muted" style="text-align:right;margin:0;">Facts hash ${esc(model.meta.factsHash)}</p>
      </div>
      <h1>${esc(model.meta.title)}</h1>
      <p class="cover-meta"><strong>${esc(model.meta.companyName)}</strong>${model.meta.companyNtn ? ` · NTN ${esc(model.meta.companyNtn)}` : ""}</p>
      <p class="cover-meta">${esc(model.meta.period.label)} · ${esc(model.meta.period.from)} to ${esc(model.meta.period.to)}</p>
      <p class="muted">Generated ${esc(model.meta.generatedAtPkt)} (PKT)${model.meta.fbrEnvironmentNote ? ` · ${esc(model.meta.fbrEnvironmentNote)}` : ""}</p>
    </div>

    <section class="block section-card report-keep-together">
      <h2>Executive summary</h2>
      <p>${esc(model.executive.highlights.summary)}</p>
      <ul>${highlightsBullets}</ul>
      ${model.executive.periodDeltas.length ? `<h3>Period comparison</h3><table class="data-table"><thead><tr><th>Metric</th><th class="num">Current</th><th class="num">Prior</th><th class="num">Δ%</th></tr></thead><tbody>${model.executive.periodDeltas.map(deltaRow).join("")}</tbody></table>` : ""}
    </section>
    ${aiBlock}
    ${chartsSection}
    ${salesSection}
    ${fbrSection}
    ${purchasesSection}
    ${appendix}
    <p class="muted report-footer">${esc(model.meta.disclaimer)}</p>
  </div>
</body>
</html>`;
}
