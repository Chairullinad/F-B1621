import { CentralMinStockManager } from "@/components/inventory/central-min-stock-manager";
import { getCentralWarehouseCatalogData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function CentralMinStockPage() {
  const data = await getCentralWarehouseCatalogData("gudang_min_stock");

  return <CentralMinStockManager initialData={data} />;
}
