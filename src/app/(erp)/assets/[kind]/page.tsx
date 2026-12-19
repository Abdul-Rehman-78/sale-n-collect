import { saveAsset } from "@/actions/masters";
import { db } from "@/lib/db";
import { pkr, todayIso } from "@/lib/format";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { LaunchingSoonShell } from "@/components/launching-soon-banner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";
import { notFound } from "next/navigation";

export default async function AssetsPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!["register", "depreciation", "disposal"].includes(kind)) notFound();
  const cats = await db.assetCategory.findMany();
  const assets = await db.asset.findMany();
  const deps = await db.depreciationRun.findMany();
  const disposals = await db.assetDisposal.findMany();
  const title = kind === "register" ? "Asset Register" : kind === "depreciation" ? "Depreciation Run" : "Asset Disposal";

  return (
    <LaunchingSoonShell>
      <PageHeader title={title} />
      <form action={saveAsset.bind(null, kind)} className="rounded-xl border p-4">
        <FieldGroup className="grid gap-3 md:grid-cols-2">
          {kind === "register" ? (
            <>
              <Field>
                <FieldLabel htmlFor="name">Name</FieldLabel>
                <Input id="name" name="name" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="categoryId">Category</FieldLabel>
                <FormDropdown
                  name="categoryId"
                  id="categoryId"
                  defaultValue={cats[0]?.id || ""}
                  aria-label="Category"
                  options={cats.map((c) => ({ value: c.id, label: c.name }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="cost">Cost</FieldLabel>
                <Input id="cost" name="cost" type="number" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="method">Method</FieldLabel>
                <Input id="method" name="method" defaultValue="straight-line" />
              </Field>
            </>
          ) : null}
          {kind === "depreciation" ? (
            <Field>
              <FieldLabel htmlFor="period">Period</FieldLabel>
              <Input id="period" name="period" defaultValue="2026-09" />
            </Field>
          ) : null}
          {kind === "disposal" ? (
            <>
              <Field>
                <FieldLabel htmlFor="assetId">Asset</FieldLabel>
                <FormDropdown
                  name="assetId"
                  id="assetId"
                  defaultValue={assets[0]?.id || ""}
                  aria-label="Asset"
                  options={assets.map((a) => ({ value: a.id, label: a.name }))}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="proceeds">Proceeds</FieldLabel>
                <Input id="proceeds" name="proceeds" type="number" />
              </Field>
            </>
          ) : null}
          <Field>
            <FieldLabel htmlFor="date">Date</FieldLabel>
            <DatePickerField id="date" name="date" defaultValue={todayIso()} />
          </Field>
        </FieldGroup>
        <Button type="submit" className="mt-4">
          Save
        </Button>
      </form>
      <div className="erp-table-scroll rounded-xl border text-sm">
        {kind === "register" && (
          <table className="w-full">
            <thead>
              <tr className="bg-muted/50 text-left">
                <th className="p-2">Name</th>
                <th className="p-2">Cost</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id} className="border-t">
                  <td className="p-2">{a.name}</td>
                  <td className="p-2">{pkr(a.cost)}</td>
                  <td className="p-2">{a.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {kind === "depreciation" && <pre className="p-3 text-xs">{JSON.stringify(deps, null, 2)}</pre>}
        {kind === "disposal" && <pre className="p-3 text-xs">{JSON.stringify(disposals, null, 2)}</pre>}
      </div>
    </LaunchingSoonShell>
  );
}
