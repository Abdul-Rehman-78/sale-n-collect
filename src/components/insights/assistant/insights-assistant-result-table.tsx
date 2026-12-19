"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { InsightsAssistantTable } from "@/lib/llm/insights/insights-assistant-types";
import { PlatformMobileCardList } from "@/components/platform/platform-table";

export function InsightsAssistantResultTable({ table }: { table: InsightsAssistantTable }) {
  const [showAll, setShowAll] = useState(false);
  const resultsId = useId();
  const rows = showAll ? table.rows : table.rows.slice(0, 5);
  const rankColumn = table.columns.find((column) => column.key === "rank");
  const primaryColumn = table.columns.find((column) => !numericColumn(column.key)) ?? table.columns[0];
  const detailColumns = table.columns.filter((column) => column !== primaryColumn && column !== rankColumn);
  const columnClass = (key: string) => key === "rank" ? "is-rank" : numericColumn(key) ? "is-numeric" : "is-text";
  return (
    <section className="jadeedx-results" aria-label={table.title || "Assistant results"}>
      <div className="jadeedx-results-heading"><span>{table.title || "Results"}</span><span className="jadeedx-result-count">{table.rows.length} {table.rows.length === 1 ? "record" : "records"}</span></div>
      <div id={resultsId}>
        {table.rows.length === 0 ? <p className="jadeedx-empty-results">No matching records.</p> : (
          <>
            <div className="hidden md:block jadeedx-results-table-scroll scrollbar-hide">
              <table className="jadeedx-results-table" aria-label={table.title || "Assistant results"}>
                <colgroup>{table.columns.map((column) => <col key={column.key} className={columnClass(column.key)} />)}</colgroup>
                <thead><tr>{table.columns.map((column) => <th scope="col" key={column.key} className={columnClass(column.key)}>{column.label}</th>)}</tr></thead>
                <tbody>{rows.map((row, index) => <tr key={index}>{table.columns.map((column) => <td key={column.key} className={columnClass(column.key)}>{formatCell(row[column.key])}</td>)}</tr>)}</tbody>
              </table>
            </div>
            <PlatformMobileCardList className="md:hidden rounded-none border-0 jadeedx-results-mobile">
              {rows.map((row, index) => <dl key={index} className="jadeedx-result-record">
                <div className="jadeedx-result-record-heading"><dt className="sr-only">{primaryColumn.label}</dt>
                  <dd>{rankColumn && rankColumn !== primaryColumn && <span className="jadeedx-result-rank"><span className="sr-only">Rank </span>{formatCell(row[rankColumn.key])}</span>}
                    <span>{formatCell(row[primaryColumn.key])}</span>
                  </dd>
                </div>
                {detailColumns.map((column) => (
                  <div className="jadeedx-result-record-detail" key={column.key}><dt>{column.label}</dt><dd className={numericColumn(column.key) ? "is-numeric" : undefined}>{formatCell(row[column.key])}</dd></div>
                ))}
              </dl>)}
            </PlatformMobileCardList>
          </>
        )}
      </div>
      {table.rows.length > 5 && <button type="button" className="jadeedx-results-toggle" aria-expanded={showAll} aria-controls={resultsId} onClick={() => setShowAll((previous) => !previous)}>
        {showAll ? "Show less" : `Show all ${table.rows.length} records`}<ChevronDown size={14} aria-hidden className={showAll ? "rotate-180" : undefined} />
      </button>}
    </section>
  );
}

function formatCell(value: string | number | null | undefined) {
  if (value == null) return "—";
  return typeof value === "number" ? value.toLocaleString("en-PK", { maximumFractionDigits: 2 }) : value;
}

function numericColumn(key: string) {
  return ["rank", "amount", "spend", "count", "value", "qty", "total", "rate", "tax"].includes(key);
}
