import { saveCash } from "@/actions/masters";
import { db } from "@/lib/db";
import { pkr, todayIso } from "@/lib/format";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { LaunchingSoonShell } from "@/components/launching-soon-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";

export default async function CashPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const isReceipt = kind === "receipts";
  const rows = await db.cashTxn.findMany({
    where: { kind: isReceipt ? "receipt" : "payment" },
    orderBy: { date: "desc" },
  });
  const parties = await db.party.findMany({
    where: { kind: isReceipt ? "customer" : "vendor" },
  });
  const banks = await db.bank.findMany();

  return (
    <LaunchingSoonShell>
      <PageHeader title={isReceipt ? "Receipts (Cash / Bank)" : "Payments (Cash / Bank)"} />
      <form action={saveCash} className="rounded-xl border p-4">
        <input type="hidden" name="kind" value={isReceipt ? "receipt" : "payment"} />
        <FieldGroup className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="date">Date</FieldLabel>
            <DatePickerField id="date" name="date" defaultValue={todayIso()} />
          </Field>
          <Field>
            <FieldLabel htmlFor="method">Method</FieldLabel>
            <FormDropdown
              name="method"
              id="method"
              defaultValue="cash"
              aria-label="Method"
              options={[
                { value: "cash", label: "Cash" },
                { value: "bank", label: "Bank" },
              ]}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="partyId">{isReceipt ? "Customer" : "Vendor"}</FieldLabel>
            <FormDropdown
              name="partyId"
              id="partyId"
              defaultValue=""
              aria-label={isReceipt ? "Customer" : "Vendor"}
              placeholder="Optional"
              options={[
                { value: "", label: "Optional" },
                ...parties.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="bankId">Bank</FieldLabel>
            <FormDropdown
              name="bankId"
              id="bankId"
              defaultValue=""
              aria-label="Bank"
              placeholder="—"
              options={[
                { value: "", label: "—" },
                ...banks.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="amount">Amount</FieldLabel>
            <Input id="amount" name="amount" type="number" required />
          </Field>
          <Field>
            <FieldLabel htmlFor="reference">Reference</FieldLabel>
            <Input id="reference" name="reference" />
          </Field>
        </FieldGroup>
        <Button type="submit" className="mt-4">
          Post
        </Button>
      </form>
      <div className="erp-table-scroll rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">Date</th>
              <th className="p-2">Method</th>
              <th className="p-2">Amount</th>
              <th className="p-2">Ref</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2">{r.date}</td>
                <td className="p-2">{r.method}</td>
                <td className="p-2">{pkr(r.amount)}</td>
                <td className="p-2">{r.reference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </LaunchingSoonShell>
  );
}
