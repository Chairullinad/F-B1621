import { CentralSupplierPoManager } from "@/components/inventory/central-supplier-po-manager";
import { getCentralSuppliersAndPosData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumSupplierPage() {
  const data = await getCentralSuppliersAndPosData({ scope: "suppliers" });
  return <CentralSupplierPoManager initialData={data} mode="suppliers" />;
}
