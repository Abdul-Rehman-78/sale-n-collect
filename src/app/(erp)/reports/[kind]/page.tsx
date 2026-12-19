import { db } from "@/lib/db";
import { LaunchingSoonShell } from "@/components/launching-soon-banner";
import { ReportRunner } from "@/components/report-runner";

const TITLES: Record<string, string> = {
  main: "Main Report",
  purchase: "Purchase Report",
  sale: "Sale Report",
  inventory: "Inventory Report",
  financial: "Financial Report",
  ledger: "Ledger Report",
  salary: "Salary Report",
  "fixed-asset": "Fixed Asset Report",
  job: "Job Report",
  production: "Production Report",
  "cash-book": "Cash Book",
};

export default async function ReportPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const years = await db.financialYear.findMany();
  return (
    <LaunchingSoonShell>
      <ReportRunner kind={kind} title={TITLES[kind] || "Report"} years={years} />
    </LaunchingSoonShell>
  );
}
