import { WarehouseDistributionManager } from "@/components/inventory/warehouse-distribution-manager";
import { getWarehouseDistributionData } from "@/server/warehouse-distribution";

export const dynamic = "force-dynamic";

export default async function TransferStockPage() {
  const distributionData = await getWarehouseDistributionData({
    scope: "outlet",
    mode: "transfer",
  });

  return (
    <WarehouseDistributionManager
      initialData={distributionData}
      mode="transfers"
    />
  );
}
