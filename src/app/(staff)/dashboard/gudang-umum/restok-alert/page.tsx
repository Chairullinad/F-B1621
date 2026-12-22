import { CentralRestokAlertManager } from "@/components/inventory/central-restok-alert-manager";
import { getCentralWarehouseCatalogData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function CentralRestokAlertPage() {
  const data = await getCentralWarehouseCatalogData("gudang_restok_alert");

  return <CentralRestokAlertManager initialData={data} />;
}
