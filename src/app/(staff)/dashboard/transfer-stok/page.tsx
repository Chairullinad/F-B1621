import { OutletTransferTabs } from "@/components/inventory/outlet-transfer-tabs";
import { getStockTransferPageData } from "@/server/inventory";
import { getWarehouseDistributionData } from "@/server/warehouse-distribution";

export const dynamic = "force-dynamic";

export default async function TransferStockPage() {
  const [distributionData, internalTransferData] = await Promise.all([
    getWarehouseDistributionData({ scope: "outlet", mode: "transfer" }),
    getStockTransferPageData(),
  ]);

  return (
    <OutletTransferTabs
      distributionData={distributionData}
      internalTransferData={internalTransferData}
    />
  );
}
