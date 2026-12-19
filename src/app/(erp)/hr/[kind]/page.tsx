import { saveHrRecord, getPayrollDashboardData } from "@/actions/hr";
import { db } from "@/lib/db";
import { pkr, todayIso } from "@/lib/format";
import { currentPayrollPeriod, periodPayDate, type PayrollKind } from "@/lib/payroll";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { PageHeader, StatusBadge } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";
import { notFound } from "next/navigation";

const TITLES: Record<string, string> = {
  staff: "Staff",
  advances: "Staff Advance",
  overtime: "Overtime",
  loans: "Staff Loan",
  payroll: "Payroll Run",
  settlements: "Final Settlement",
};

function employeeName(employees: { id: string; name: string }[], id: string) {
  return employees.find((row) => row.id === id)?.name || "—";
}

export default async function HrPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!Object.keys(TITLES).includes(kind)) notFound();

  const employees = await db.employee.findMany();
  const period = currentPayrollPeriod();
  const dashboard = kind === "payroll" ? await getPayrollDashboardData(period) : null;
  const advances = kind === "advances" ? await db.staffAdvance.findMany({ orderBy: { date: "desc" } }) : [];
  const overtimeRows = kind === "overtime" ? await db.staffOvertime.findMany({ orderBy: { date: "desc" } }) : [];
  const loans = kind === "loans" ? await db.staffLoan.findMany({ orderBy: { date: "desc" } }) : [];
  const settlements = kind === "settlements" ? await db.finalSettlement.findMany({ orderBy: { date: "desc" } }) : [];
  const payrollRuns = kind === "payroll" ? dashboard?.payrollRuns || [] : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={TITLES[kind]}
        description={
          kind === "payroll"
            ? `Current period ${period}. Salary is due on ${periodPayDate(period)} unless already paid.`
            : undefined
        }
      />

      <form action={saveHrRecord.bind(null, kind as PayrollKind)} className="rounded-xl border p-4">
        <FieldGroup className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {kind === "staff" ? (
            <>
              <Field>
                <FieldLabel htmlFor="name">Name</FieldLabel>
                <Input id="name" name="name" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="cnic">CNIC</FieldLabel>
                <Input id="cnic" name="cnic" inputMode="numeric" placeholder="12345-1234567-1" />
              </Field>
              <Field>
                <FieldLabel htmlFor="phone">Phone</FieldLabel>
                <Input id="phone" name="phone" inputMode="tel" />
              </Field>
              <Field>
                <FieldLabel htmlFor="role">Role</FieldLabel>
                <Input id="role" name="role" defaultValue="Staff" />
              </Field>
              <Field>
                <FieldLabel htmlFor="salary">Monthly salary</FieldLabel>
                <Input id="salary" name="salary" type="number" min={0} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="salaryPayDay">Pay day (1-28)</FieldLabel>
                <Input id="salaryPayDay" name="salaryPayDay" type="number" min={1} max={28} defaultValue={1} />
              </Field>
              <Field>
                <FieldLabel htmlFor="joining">Joining date</FieldLabel>
                <DatePickerField id="joining" name="joining" defaultValue={todayIso()} />
              </Field>
            </>
          ) : null}

          {kind !== "staff" && kind !== "payroll" ? (
            <Field>
              <FieldLabel htmlFor="employeeId">Employee</FieldLabel>
              <FormDropdown
                name="employeeId"
                id="employeeId"
                defaultValue={employees[0]?.id || ""}
                required
                aria-label="Employee"
                minMenuWidth={200}
                options={employees.map((employee) => ({ value: employee.id, label: employee.name }))}
              />
            </Field>
          ) : null}

          {kind === "payroll" ? (
            <Field>
              <FieldLabel htmlFor="period">Period (YYYY-MM)</FieldLabel>
              <Input id="period" name="period" defaultValue={period} required />
            </Field>
          ) : null}

          {kind === "overtime" ? (
            <>
              <Field>
                <FieldLabel htmlFor="period">Period (YYYY-MM)</FieldLabel>
                <Input id="period" name="period" defaultValue={period} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="hours">Hours</FieldLabel>
                <Input id="hours" name="hours" type="number" min={0} step="0.5" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="rate">Rate per hour</FieldLabel>
                <Input id="rate" name="rate" type="number" min={0} required />
              </Field>
            </>
          ) : null}

          {kind !== "payroll" ? (
            <Field>
              <FieldLabel htmlFor="date">Date</FieldLabel>
              <DatePickerField id="date" name="date" defaultValue={todayIso()} />
            </Field>
          ) : (
            <Field>
              <FieldLabel htmlFor="date">Payment date</FieldLabel>
              <DatePickerField id="date" name="date" defaultValue={todayIso()} />
            </Field>
          )}

          {kind !== "payroll" && kind !== "staff" ? (
            <Field>
              <FieldLabel htmlFor="amount">Amount</FieldLabel>
              <Input id="amount" name="amount" type="number" min={0} required />
            </Field>
          ) : null}

          {kind !== "staff" ? (
            <Field className={kind === "payroll" ? "md:col-span-2 lg:col-span-3" : undefined}>
              <FieldLabel htmlFor="notes">Notes</FieldLabel>
              <Input id="notes" name="notes" />
            </Field>
          ) : null}
        </FieldGroup>
        <Button type="submit" className="mt-4">
          {kind === "payroll" ? "Post payroll" : "Save"}
        </Button>
      </form>

      {kind === "payroll" && dashboard ? (
        <div className="erp-table-scroll rounded-xl border">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2">Employee</th>
                <th className="p-2">Role</th>
                <th className="p-2">Base salary</th>
                <th className="p-2">Advance</th>
                <th className="p-2">Overtime</th>
                <th className="p-2">Loan</th>
                <th className="p-2">Net pay</th>
                <th className="p-2">Status</th>
                <th className="p-2">Paid on</th>
                <th className="p-2">Days to pay</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.previews.map((row) => (
                <tr key={row.employeeId} className="border-t align-top">
                  <td className="p-2 font-medium">{row.employeeName}</td>
                  <td className="p-2">{row.role}</td>
                  <td className="p-2">{pkr(row.baseSalary)}</td>
                  <td className="p-2">
                    {row.advanceDeduction ? (
                      <span className="text-destructive">-{pkr(row.advanceDeduction)}</span>
                    ) : (
                      "—"
                    )}
                    {row.pendingAdvances.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.pendingAdvances.length} pending advance(s)
                      </p>
                    ) : null}
                  </td>
                  <td className="p-2">
                    {row.overtimeAmount ? pkr(row.overtimeAmount) : "—"}
                    {row.overtimeRows.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {row.overtimeRows.reduce((sum, item) => sum + item.hours, 0)} hrs
                      </p>
                    ) : null}
                  </td>
                  <td className="p-2">{row.loanDeduction ? `-${pkr(row.loanDeduction)}` : "—"}</td>
                  <td className="p-2 font-medium">{pkr(row.netPay)}</td>
                  <td className="p-2">
                    <StatusBadge status={row.payStatus === "paid" ? "posted" : "pending"} />
                  </td>
                  <td className="p-2">{row.paidDate || "—"}</td>
                  <td className="p-2">{row.daysRemaining} day(s)</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="erp-table-scroll rounded-xl border">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              {kind === "staff" ? (
                <>
                  <th className="p-2">Name</th>
                  <th className="p-2">CNIC</th>
                  <th className="p-2">Phone</th>
                  <th className="p-2">Role</th>
                  <th className="p-2">Salary</th>
                  <th className="p-2">Pay day</th>
                  <th className="p-2">Joining</th>
                </>
              ) : null}
              {kind === "advances" ? (
                <>
                  <th className="p-2">Employee</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Deducted in</th>
                  <th className="p-2">Notes</th>
                </>
              ) : null}
              {kind === "overtime" ? (
                <>
                  <th className="p-2">Employee</th>
                  <th className="p-2">Period</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Hours</th>
                  <th className="p-2">Rate</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Notes</th>
                </>
              ) : null}
              {kind === "loans" ? (
                <>
                  <th className="p-2">Employee</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Balance</th>
                  <th className="p-2">Notes</th>
                </>
              ) : null}
              {kind === "payroll" ? (
                <>
                  <th className="p-2">Period</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Total</th>
                </>
              ) : null}
              {kind === "settlements" ? (
                <>
                  <th className="p-2">Employee</th>
                  <th className="p-2">Date</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Notes</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {kind === "staff"
              ? employees.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2 font-medium">{row.name}</td>
                    <td className="p-2">{row.cnic || "—"}</td>
                    <td className="p-2">{row.phone || "—"}</td>
                    <td className="p-2">{row.role}</td>
                    <td className="p-2">{pkr(row.salary)}</td>
                    <td className="p-2">{row.salaryPayDay || 1}</td>
                    <td className="p-2">{row.joining || "—"}</td>
                  </tr>
                ))
              : null}
            {kind === "advances"
              ? advances.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{employeeName(employees, row.employeeId)}</td>
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">{pkr(row.amount)}</td>
                    <td className="p-2">
                      <StatusBadge status={row.status === "deducted" ? "posted" : "pending"} />
                    </td>
                    <td className="p-2">{row.deductedInPeriod || "—"}</td>
                    <td className="p-2">{row.notes || "—"}</td>
                  </tr>
                ))
              : null}
            {kind === "overtime"
              ? overtimeRows.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{employeeName(employees, row.employeeId)}</td>
                    <td className="p-2">{row.period}</td>
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">{row.hours}</td>
                    <td className="p-2">{pkr(row.rate)}</td>
                    <td className="p-2">{pkr(row.amount)}</td>
                    <td className="p-2">{row.notes || "—"}</td>
                  </tr>
                ))
              : null}
            {kind === "loans"
              ? loans.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{employeeName(employees, row.employeeId)}</td>
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">{pkr(row.amount)}</td>
                    <td className="p-2">{pkr(row.balance)}</td>
                    <td className="p-2">{row.notes || "—"}</td>
                  </tr>
                ))
              : null}
            {kind === "payroll"
              ? payrollRuns.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{row.period}</td>
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="p-2">{pkr(row.total)}</td>
                  </tr>
                ))
              : null}
            {kind === "settlements"
              ? settlements.map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="p-2">{employeeName(employees, row.employeeId)}</td>
                    <td className="p-2">{row.date}</td>
                    <td className="p-2">{pkr(row.amount)}</td>
                    <td className="p-2">{row.notes || "—"}</td>
                  </tr>
                ))
              : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
