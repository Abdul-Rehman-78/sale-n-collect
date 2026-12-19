import type { Employee, PayrollLine, PayrollRun, StaffAdvance, StaffLoan, StaffOvertime } from "@/types/database";

export const PAYROLL_KINDS = ["staff", "advances", "overtime", "loans", "payroll", "settlements"] as const;
export type PayrollKind = (typeof PAYROLL_KINDS)[number];

export function currentPayrollPeriod(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function nextPayrollPeriod(period: string) {
  const [y, m] = period.split("-").map(Number);
  const next = new Date(y, m, 1);
  return currentPayrollPeriod(next);
}

export function periodPayDate(period: string, salaryPayDay = 1) {
  const [y, m] = period.split("-").map(Number);
  const day = Math.min(Math.max(salaryPayDay, 1), 28);
  const payMonth = m === 12 ? 0 : m;
  const payYear = m === 12 ? y + 1 : y;
  return `${payYear}-${String(payMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysUntilPayDate(period: string, salaryPayDay = 1, today = new Date()) {
  const payDate = periodPayDate(period, salaryPayDay);
  const target = new Date(payDate);
  const start = new Date(today.toISOString().slice(0, 10));
  const diff = Math.ceil((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(diff, 0);
}

export function advancesForPeriod(advances: StaffAdvance[], employeeId: string, period: string) {
  return advances.filter(
    (row) =>
      row.employeeId === employeeId &&
      (row.status === "pending" || row.deductedInPeriod === period) &&
      row.date.slice(0, 7) <= period
  );
}

export function pendingAdvanceTotal(advances: StaffAdvance[], employeeId: string, period: string) {
  return advancesForPeriod(advances, employeeId, period)
    .filter((row) => row.status === "pending")
    .reduce((sum, row) => sum + row.amount, 0);
}

export function overtimeForPeriod(overtime: StaffOvertime[], employeeId: string, period: string) {
  return overtime.filter((row) => row.employeeId === employeeId && row.period === period);
}

export function overtimeTotal(overtime: StaffOvertime[], employeeId: string, period: string) {
  return overtimeForPeriod(overtime, employeeId, period).reduce((sum, row) => sum + row.amount, 0);
}

export function loanInstallment(loans: StaffLoan[], employeeId: string, max = 0) {
  const loan = loans.find((row) => row.employeeId === employeeId && row.balance > 0);
  if (!loan) return 0;
  return max > 0 ? Math.min(loan.balance, max) : loan.balance;
}

export type EmployeePayrollPreview = {
  employeeId: string;
  employeeName: string;
  role: string;
  baseSalary: number;
  advanceDeduction: number;
  overtimeAmount: number;
  loanDeduction: number;
  netPay: number;
  payStatus: "paid" | "pending";
  paidDate: string;
  daysRemaining: number;
  pendingAdvances: StaffAdvance[];
  overtimeRows: StaffOvertime[];
};

export function buildEmployeePayrollPreview(input: {
  employee: Employee;
  period: string;
  advances: StaffAdvance[];
  overtime: StaffOvertime[];
  loans: StaffLoan[];
  payrollLines: PayrollLine[];
  payrollRuns: PayrollRun[];
}) {
  const { employee, period, advances, overtime, loans, payrollLines, payrollRuns } = input;
  const run = payrollRuns.find((row) => row.period === period && row.status === "posted");
  const line = payrollLines.find((row) => row.employeeId === employee.id && row.payrollRunId === run?.id);
  const advanceDeduction = line?.advanceDeduction ?? pendingAdvanceTotal(advances, employee.id, period);
  const overtimeAmount = line?.overtimeAmount ?? overtimeTotal(overtime, employee.id, period);
  const loanDeduction = line?.loanDeduction ?? loanInstallment(loans, employee.id);
  const baseSalary = line?.baseSalary ?? employee.salary;
  const netPay = line?.netPay ?? Math.max(baseSalary + overtimeAmount - advanceDeduction - loanDeduction, 0);
  const paid = Boolean(line && (line.status === "paid" || run?.status === "posted"));
  const paidDate = line?.paidDate || run?.date || "";
  const daysRemaining = paid
    ? daysUntilPayDate(nextPayrollPeriod(period), employee.salaryPayDay || 1)
    : daysUntilPayDate(period, employee.salaryPayDay || 1);

  return {
    employeeId: employee.id,
    employeeName: employee.name,
    role: employee.role,
    baseSalary,
    advanceDeduction,
    overtimeAmount,
    loanDeduction,
    netPay,
    payStatus: paid ? ("paid" as const) : ("pending" as const),
    paidDate,
    daysRemaining,
    pendingAdvances: advancesForPeriod(advances, employee.id, period).filter((row) => row.status === "pending"),
    overtimeRows: overtimeForPeriod(overtime, employee.id, period),
  } satisfies EmployeePayrollPreview;
}
