import { ItemsWorkspace } from "@/components/items/items-workspace";
import { loadItemsWorkspace } from "@/lib/items-workspace-data";

export default async function ItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ tool?: string; item?: string }>;
}) {
  const [data, params] = await Promise.all([loadItemsWorkspace(), searchParams]);
  return (
    <ItemsWorkspace
      data={data}
      initialBulkTool={params.tool === "bulk-tax"}
      initialItemId={params.item?.trim() || undefined}
    />
  );
}
