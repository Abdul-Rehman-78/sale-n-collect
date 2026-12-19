import { redirect } from "next/navigation";
import { InventoryListPage } from "@/components/add-inventory/inventory-list-page";

export default async function AddInventoryPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const query = await searchParams;
  const tab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  if (tab === "csv") redirect("/maintain/import?tab=inventory");
  return <InventoryListPage pathname="/add-inventory" initialTab={tab === "add" ? "add" : "view"} />;
}
