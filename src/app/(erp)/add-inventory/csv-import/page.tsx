import { redirect } from "next/navigation";

/** CSV import now lives on the unified Maintain → Import page; keep the old URL working. */
export default function InventoryCsvImportPage() {
  redirect("/maintain/import?tab=inventory");
}
