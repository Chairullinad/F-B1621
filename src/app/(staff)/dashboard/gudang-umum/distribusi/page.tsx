import { WarehouseDistributionManager } from "@/components/inventory/warehouse-distribution-manager";
import { getWarehouseDistributionData } from "@/server/warehouse-distribution";

export const dynamic = "force-dynamic";

export default async function GudangUmumDistribusiPage() {
  const data = await getWarehouseDistributionData({ scope: "central" });
  return <WarehouseDistributionManager initialData={data} />;
}
