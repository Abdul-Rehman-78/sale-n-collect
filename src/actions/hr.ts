"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import {
  guardPermission,
  requireSessionPermissions,
} from "@/lib/permissions/session-guard";
import {
  buildEmployeePayrollPreview,
  currentPayrollPeriod,
  loanInstallment,
  overtimeTotal,
  pendingAdvanceTotal,
} from "@/lib/payroll";
import type { PayrollKind } from "@/lib/payroll";

function revalidateHr(kind: PayrollKind) {
  revalidatePath(`/hr/${kind}`);
  if (kind !== "payroll") revalidatePath("/hr/payroll");
}

const HR_VIEW_KEY: Record<PayrollKind, PermissionKey> = {
  staff: "hr.staff.view" as PermissionKey,
  advances: "hr.advances.view" as PermissionKey,
  overtime: "hr.overtime.view" as PermissionKey,
  loans: "hr.loans.view" as PermissionKey,
  payroll: "hr.payroll.view" as PermissionKey,
  settlements: "hr.settlements.view" as PermissionKey,
};

export async function saveHrRecord(kind: PayrollKind, formData: FormData) {
  const { permissions } = await requireSessionPermissions();
  guardPermission(HR_VIEW_KEY[kind], permissions);
  if (kind === "payroll") {
    guardPermission("hr.payroll.run" as PermissionKey, permissions);
  }

  if (kind === "staff") {
    await db.employee.create({
      data: {
        name: String(formData.get("name") || ""),
        cnic: String(formData.get("cnic") || ""),
        phone: String(formData.get("phone") || ""),
        role: String(formData.get("role") || "Staff"),
        salary: Number(formData.get("salary") || 0),
        joining: String(formData.get("joining") || ""),
        salaryPayDay: Number(formData.get("salaryPayDay") || 1),
      },
    });
  }

  if (kind === "advances") {
    await db.staffAdvance.create({
      data: {
        employeeId: String(formData.get("employeeId")),
        date: String(formData.get("date")),
        amount: Number(formData.get("amount") || 0),
        notes: String(formData.get("notes") || ""),
        status: "pending",
        deductedInPeriod: "",
      },
    });
  }

  if (kind === "overtime") {
    const hours = Number(formData.get("hours") || 0);
    const rate = Number(formData.get("rate") || 0);
    await db.staffOvertime.create({
      data: {
        employeeId: String(formData.get("employeeId")),
        period: String(formData.get("period") || currentPayrollPeriod()),
        date: String(formData.get("date")),
        hours,
        rate,
        amount: hours * rate,
        notes: String(formData.get("notes") || ""),
      },
    });
  }

  if (kind === "loans") {
    const amount = Number(formData.get("amount") || 0);
    await db.staffLoan.create({
      data: {
        employeeId: String(formData.get("employeeId")),
        date: String(formData.get("date")),
        amount,
        balance: amount,
        notes: String(formData.get("notes") || ""),
      },
    });
  }

  if (kind === "payroll") {
    const period = String(formData.get("period") || currentPayrollPeriod());
    const date = String(formData.get("date"));
    const existing = await db.payrollRun.findFirst({ where: { period, status: "posted" } });
    if (existing) throw new Error(`Payroll for ${period} is already posted.`);

    const [employees, advances, overtime, loans] = await Promise.all([
      db.employee.findMany(),
      db.staffAdvance.findMany(),
      db.staffOvertime.findMany({ where: { period } }),
      db.staffLoan.findMany(),
    ]);

    const lines = employees.map((employee) => {
      const advanceDeduction = pendingAdvanceTotal(advances, employee.id, period);
      const overtimeAmount = overtimeTotal(overtime, employee.id, period);
      const loanDeduction = loanInstallment(loans, employee.id);
      const baseSalary = employee.salary;
      const netPay = Math.max(baseSalary + overtimeAmount - advanceDeduction - loanDeduction, 0);
      return {
        employeeId: employee.id,
        baseSalary,
        advanceDeduction,
        overtimeAmount,
        loanDeduction,
        netPay,
        paidDate: date,
        status: "paid",
      };
    });

    const total = lines.reduce((sum, line) => sum + line.netPay, 0);
    const run = await db.payrollRun.create({
      data: {
        period,
        date,
        status: "posted",
        total,
      },
    });

    for (const line of lines) {
      await db.payrollLine.create({
        data: {
          payrollRunId: run.id,
          ...line,
        },
      });
    }

    for (const employee of employees) {
      const pending = advances.filter(
        (row) => row.employeeId === employee.id && row.status === "pending" && row.date.slice(0, 7) <= period
      );
      for (const advance of pending) {
        await db.staffAdvance.update({
          where: { id: advance.id },
          data: { status: "deducted", deductedInPeriod: period },
        });
      }

      const loanDeduction = loanInstallment(loans, employee.id);
      if (loanDeduction > 0) {
        const loan = loans.find((row) => row.employeeId === employee.id && row.balance > 0);
        if (loan) {
          await db.staffLoan.update({
            where: { id: loan.id },
            data: { balance: Math.max(loan.balance - loanDeduction, 0) },
          });
        }
      }
    }

    const sal = await db.account.findFirst({ where: { code: "5100" } });
    const cash = await db.account.findFirst({ where: { code: "1000" } });
    if (sal && cash && total > 0) {
      await db.journalEntry.create({
        data: {
          date,
          number: `PAY-${period}`,
          memo: `Payroll ${period}`,
          source: "payroll",
          lines: {
            create: [
              { accountId: sal.id, debit: total, credit: 0, memo: `Salaries ${period}` },
              { accountId: cash.id, debit: 0, credit: total, memo: `Salaries ${period}` },
            ],
          },
        },
      });
    }
  }

  if (kind === "settlements") {
    await db.finalSettlement.create({
      data: {
        employeeId: String(formData.get("employeeId")),
        date: String(formData.get("date")),
        amount: Number(formData.get("amount") || 0),
        notes: String(formData.get("notes") || ""),
      },
    });
  }

  revalidateHr(kind);
}

export async function getPayrollDashboardData(period = currentPayrollPeriod()) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("hr.payroll.view" as PermissionKey, permissions);

  const [employees, advances, overtime, loans, payrollRuns, payrollLines] = await Promise.all([
    db.employee.findMany(),
    db.staffAdvance.findMany(),
    db.staffOvertime.findMany({ where: { period } }),
    db.staffLoan.findMany(),
    db.payrollRun.findMany({ orderBy: { period: "desc" } }),
    db.payrollLine.findMany(),
  ]);

  const previews = employees.map((employee) =>
    buildEmployeePayrollPreview({
      employee,
      period,
      advances,
      overtime,
      loans,
      payrollLines,
      payrollRuns,
    })
  );

  return { period, employees, previews, payrollRuns, advances, overtime, loans };
}
