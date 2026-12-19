# Finance Insights (`/ai`)

## Run locally

1. Ensure `main.ai.view` is enabled for the company (superadmin **Modules → Insights**).
2. Open **Insights** in the ERP sidebar (`/ai`).
3. Optional mock data: set `USE_MOCK_INSIGHTS=true` in `.env.local` (or `NEXT_PUBLIC_USE_MOCK_INSIGHTS=true` for client-aware flags).

## Filters and URL state

Shareable query parameters (survive refresh):

| Param | Meaning |
|-------|---------|
| `vendor` | Party id; omit for all vendors |
| `fy` | Financial year id |
| `period` | `month` \| `quarter` \| `ytd` \| `custom` |
| `month` | `YYYY-MM` when `period=month` |
| `from` / `to` | Custom range |
| `compare` | `prior_period` \| `prior_year` |
| `trend` | `sales` \| `purchases` (monthly chart) |
| `selMonth` | Cross-filter month from chart click |
| `aging` | Aging bucket key |
| `tab` | Detail table: `pos` \| `invoices` \| `payments` |

**Esc** clears filters (client). **/** focuses vendor search. **?** shows shortcut help.

**Save this view** stores named filter presets in `AppSetting` (`finance_insights_views:{tenantId}`).

## API

- `GET /api/finance/overview` — full workspace payload (`asOf`, KPIs, charts, table).
- `GET /api/finance/vendors` — vendor rail slice (same filters).

Server rollup: `src/lib/insights/finance/rollup.ts` (60s in-memory cache per tenant + query).

## Add a new insight rule (§6.8)

1. Open `src/lib/insights/finance/insight-rules.ts`.
2. Add a block in `buildFinanceInsightItems` with a unique `id`, `rule`, `severity`, `headline` (use real numbers from `ctx`), `ctaLabel`, and `ctaHref`.
3. Rules must stay **deterministic** — no LLM-invented figures. Optional copy polish stays in **Enhance with AI** (`generateInsights`).

## Acceptance criteria (§12) mapping

| # | Criterion | Code |
|---|-----------|------|
| 1 | Vendor re-scope &lt;800ms (cached) | `src/lib/insights/finance/cache.ts`, `GET /api/finance/overview` |
| 2 | 12-month chart | `fiscalYearMonthKeys` + `buildMonthlySeries` in `rollup.ts` |
| 3 | Released-not-received POs + vendor payables | `releasedNotReceived`, KPI payables/overdue, PO pipeline panel |
| 4 | Red only failed/overdue | `insight-action-queue.tsx`, overdue KPI `tone: "ink"`, FBR failed styling |
| 5 | PDF greyscale / tagged PDF | Not in this slice — `ReportExportDialog` / future R1–R5 |
| 6 | Ledger reconciliation | Footnote in `DATA_NOTE`; nightly job not implemented |
| 7 | Loading / empty / error | `ai/page.tsx` Suspense skeleton; chart/table empty copy; workspace `error` state |

## Key files

- UI: `src/components/insights/finance/*`
- Data: `src/lib/insights/finance/*`, `src/actions/financial-insights.ts`
- Theme tokens: `src/app/globals.css` (finance block)
