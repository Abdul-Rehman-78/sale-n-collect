import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import { cn } from "@/lib/utils";

const SALE_TYPES = [
  { type: "Goods at standard rate", rate: "18%", note: "Default for most goods; SRO schedule not required." },
  { type: "Goods at Reduced Rate", rate: "5%", note: "Requires SRO schedule + item serial no.; omit extraTax." },
  { type: "Services", rate: "5%", note: "Provincial PST/SRB handled outside DI; ICT uses SRO path." },
  { type: "Goods at zero-rate", rate: "0%", note: "Zero-rated supplies; sales tax is 0." },
  { type: "Exempt Goods", rate: "0%", note: "Tax locked to 0 per FBR; SRO schedule expected." },
  { type: "Goods (FED in ST Mode)", rate: "8%", note: "FED collected in sales-tax mode on goods." },
  { type: "Services (FED in ST Mode)", rate: "8%", note: "FED collected in sales-tax mode on services." },
  { type: "Goods as per SRO.297(I)/2023", rate: "25%", note: "Wire string keeps the PRAL form; do not normalize." },
];

const LINE_FIELDS = [
  { field: "salesTaxApplicable", req: "Yes", desc: "Sales Tax / FED in sales-tax mode, excluding further & extra tax." },
  { field: "furtherTax", req: "No", desc: "Further tax, if applicable (e.g. unregistered buyers)." },
  { field: "extraTax", req: "No", desc: "Extra tax, if applicable — must be omitted for reduced-rate goods." },
  { field: "salesTaxWithheldAtSource", req: "Yes", desc: "Sales tax withheld at source (ST WHT)." },
  { field: "fedPayable", req: "No", desc: "Federal excise duty payable." },
  { field: "fixedNotifiedValueOrRetailPrice", req: "Yes", desc: "Mandatory for 3rd Schedule goods; tax = retail price × rate." },
  { field: "sroScheduleNo / sroItemSerialNo", req: "No", desc: "Required whenever rate ≠ 18% (reduced, exempt, SRO-based)." },
  { field: "rate / uoM / hsCode", req: "Yes", desc: "Rate must be valid for the sale type; UoM must be allowed for the HS code." },
];

const TAX_RULES = [
  { code: "0104", rule: "sales tax must equal Sale Value × rate" },
  { code: "0105", rule: "sales tax must equal Quantity × rate" },
  { code: "0102", rule: "3rd Schedule goods: tax = Fixed/Notified Value × rate" },
  { code: "0077", rule: "SRO/Schedule No. mandatory when rate ≠ 18%" },
  { code: "0091", rule: "extraTax must not be set for reduced-rate goods" },
  { code: "0052", rule: "HS code must be valid for the sale type (services use Chapter 98)" },
  { code: "0099", rule: "UoM must be allowed for the HS code" },
  { code: "0053", rule: "Buyer registration type must match the buyer's FBR profile" },
];

const SECTOR_SCENARIOS = [
  { sector: "Base set (all activities)", add: "—", list: "SN001, SN002, SN005–SN007, SN015–SN017, SN021, SN022, SN024" },
  { sector: "Steel", add: "SN003, SN004, SN011", list: "Manufacturers/Importers only; retailers use base set" },
  { sector: "FMCG", add: "SN008", list: "Base set + SN008" },
  { sector: "Textile", add: "SN009", list: "Base set + SN009" },
  { sector: "Telecom", add: "SN010", list: "Base set + SN010" },
  { sector: "Petroleum", add: "SN012", list: "Base set + SN012" },
  { sector: "Electricity / Gas Distribution", add: "SN013 / SN014", list: "Base set + utility scenario" },
  { sector: "Automobile", add: "SN020", list: "Base set + SN020" },
  { sector: "CNG Stations", add: "SN023", list: "Base set + SN023" },
  { sector: "Pharmaceuticals", add: "SN025", list: "Importers/Service providers + SN025" },
  { sector: "Services", add: "SN018, SN019", list: "Base set + FED-in-ST services scenarios" },
  { sector: "Wholesale / Retail", add: "SN026, SN027, SN028", list: "Distributor/retail chain scenarios + SN008" },
];

function ReferenceTable({
  title,
  columns,
  rows,
  tabularColumns = [],
  proseColumns = [],
  minWidth,
}: {
  title: string;
  columns: string[];
  rows: string[][];
  tabularColumns?: number[];
  proseColumns?: number[];
  minWidth?: number;
}) {
  const tabular = new Set(tabularColumns);
  const prose = new Set(proseColumns);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="erp-title text-base text-balance">{title}</h2>
      <div className="hidden md:block">
        <PlatformTableShell aria-label={title} minWidth={minWidth}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} className={PLATFORM_TABLE_HEAD}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className={PLATFORM_TABLE_ROW}>
                {row.map((cell, index) => (
                  <td
                    key={columns[index]}
                    className={cn(
                      PLATFORM_TABLE_CELL,
                      index === 0 && "font-medium",
                      tabular.has(index) && "tabular-nums",
                      prose.has(index) && "text-pretty"
                    )}
                  >
                    {formatEmptyCell(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </PlatformTableShell>
      </div>
      <PlatformMobileCardList>
        {rows.map((row) => (
          <article key={row[0]} className="space-y-2 p-4">
            <p className="font-medium text-pretty">{formatEmptyCell(row[0])}</p>
            <dl className="space-y-2 text-sm">
              {row.slice(1).map((cell, index) => {
                const colIndex = index + 1;
                const label = columns[colIndex];
                return (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd
                      className={cn(
                        "mt-0.5 text-pretty",
                        tabular.has(colIndex) && "tabular-nums",
                        prose.has(colIndex) && "text-muted-foreground"
                      )}
                    >
                      {formatEmptyCell(cell)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </article>
        ))}
      </PlatformMobileCardList>
    </section>
  );
}

export default function SuperadminTaxPage() {
  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <h1 className="sr-only">Tax</h1>

      <ReferenceTable
        title="Sale types"
        columns={["Type", "Rate", "Note"]}
        rows={SALE_TYPES.map((row) => [row.type, row.rate, row.note])}
        tabularColumns={[1]}
        proseColumns={[2]}
        minWidth={640}
      />

      <ReferenceTable
        title="Line fields"
        columns={["Field", "Required", "Meaning"]}
        rows={LINE_FIELDS.map((row) => [row.field, row.req, row.desc])}
        proseColumns={[2]}
        minWidth={640}
      />

      <ReferenceTable
        title="PRAL codes"
        columns={["Code", "Rule"]}
        rows={TAX_RULES.map((row) => [row.code, row.rule])}
        tabularColumns={[0]}
        proseColumns={[1]}
        minWidth={480}
      />

      <ReferenceTable
        title="Scenarios by sector"
        columns={["Sector", "Added scenarios", "List"]}
        rows={SECTOR_SCENARIOS.map((row) => [row.sector, row.add, row.list])}
        tabularColumns={[1]}
        proseColumns={[2]}
        minWidth={640}
      />
    </div>
  );
}
