import { InventoryListPage } from "@/components/add-inventory/inventory-list-page";

export default async function ViewInventoryPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const query = await searchParams;
  const tab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  return <InventoryListPage pathname="/add-inventory/view" initialTab={tab === "add" ? "add" : "view"} />;
}
