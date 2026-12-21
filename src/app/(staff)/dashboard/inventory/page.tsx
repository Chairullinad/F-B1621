import { InventoryManager } from "@/components/dashboard/inventory-manager";
import { getInventoryPageData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams?: Promise<{ action?: string }>;
}) {
  const [data, resolvedParams] = await Promise.all([
    getInventoryPageData(),
    searchParams ?? Promise.resolve({} as { action?: string }),
  ]);

  return (
    <InventoryManager
      initialData={data}
      initialAction={resolvedParams?.action}
    />
  );
}
