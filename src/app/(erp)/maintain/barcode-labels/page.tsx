import { db } from "@/lib/db";
import { PageHeader } from "@/components/page-header";

export default async function BarcodeLabelsPage() {
  const items = await db.item.findMany();
  return (
    <div>
      <PageHeader title="Barcode Labels" description="Print-ready labels from item barcodes." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
        {items.map((i) => (
          <div key={i.id} className="rounded-xl border p-4 text-center">
            <p className="font-semibold">{i.name}</p>
            <p className="font-mono text-lg tracking-widest">{i.barcode || i.sku}</p>
            <p className="text-sm text-muted-foreground">{i.sku}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
