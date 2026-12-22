import { WarehouseDistributionManager } from "@/components/inventory/warehouse-distribution-manager";
import { getWarehouseDistributionData } from "@/server/warehouse-distribution";

export const dynamic = "force-dynamic";

export default async function RequestBarangPage() {
  const data = await getWarehouseDistributionData({
    scope: "outlet",
    mode: "request",
  });

  return <WarehouseDistributionManager initialData={data} mode="requests" />;
}
