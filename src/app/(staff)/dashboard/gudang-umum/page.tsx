import { CentralWarehouseManager } from "@/components/inventory/central-warehouse-manager";
import { getCentralWarehouseCatalogData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumPage({
  searchParams,
}: {
  searchParams?: Promise<{ action?: string }>;
}) {
  const [data, resolvedParams] = await Promise.all([
    getCentralWarehouseCatalogData(),
    searchParams ?? Promise.resolve({} as { action?: string }),
  ]);
  return (
    <CentralWarehouseManager
      initialData={data}
      initialAction={resolvedParams?.action}
    />
  );
}
