import { saveJournal } from "@/actions/masters";
import { db } from "@/lib/db";
import type { JournalEntryWithLines } from "@/types/database";
import { pkr, todayIso } from "@/lib/format";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { LaunchingSoonShell } from "@/components/launching-soon-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";

export default async function JournalPage() {
  const accounts = await db.account.findMany({ orderBy: { code: "asc" } });
  const entries = (await db.journalEntry.findMany({
    include: { lines: true },
    orderBy: { date: "desc" },
    take: 50,
  })) as JournalEntryWithLines[];

  return (
    <LaunchingSoonShell>
      <PageHeader title="General Journal" description="Balanced double-entry vouchers." />
      <form action={saveJournal} className="rounded-xl border p-4">
        <FieldGroup className="grid gap-3 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="date">Date</FieldLabel>
            <DatePickerField id="date" name="date" defaultValue={todayIso()} />
          </Field>
          <Field>
            <FieldLabel htmlFor="amount">Amount</FieldLabel>
            <Input id="amount" name="amount" type="number" required />
          </Field>
          <Field>
            <FieldLabel htmlFor="debitAccount">Debit account</FieldLabel>
            <FormDropdown
              name="debitAccount"
              id="debitAccount"
              defaultValue={accounts[0]?.id || ""}
              required
              aria-label="Debit account"
              minMenuWidth={240}
              options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="creditAccount">Credit account</FieldLabel>
            <FormDropdown
              name="creditAccount"
              id="creditAccount"
              defaultValue={accounts[0]?.id || ""}
              required
              aria-label="Credit account"
              minMenuWidth={240}
              options={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="memo">Memo</FieldLabel>
            <Input id="memo" name="memo" />
          </Field>
        </FieldGroup>
        <Button type="submit" className="mt-4">
          Post journal
        </Button>
      </form>
      <div className="erp-table-scroll rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">Number</th>
              <th className="p-2">Date</th>
              <th className="p-2">Memo</th>
              <th className="p-2">Debit</th>
              <th className="p-2">Credit</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="p-2">{e.number}</td>
                <td className="p-2">{e.date}</td>
                <td className="p-2">{e.memo}</td>
                <td className="p-2">{pkr(e.lines.reduce((s, l) => s + l.debit, 0))}</td>
                <td className="p-2">{pkr(e.lines.reduce((s, l) => s + l.credit, 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </LaunchingSoonShell>
  );
}
