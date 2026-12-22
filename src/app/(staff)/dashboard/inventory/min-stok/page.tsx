import { OutletMinStockManager } from "@/components/inventory/outlet-min-stock-manager";
import { getOutletMinStockPageData } from "@/server/inventory";

export const dynamic = "force-dynamic";

export default async function OutletMinStockPage() {
  const data = await getOutletMinStockPageData();

  return <OutletMinStockManager initialData={data} />;
}

