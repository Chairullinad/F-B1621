import { CentralCategoryManager } from "@/components/inventory/central-category-manager";
import { getCentralCategoryMasterData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumKategoriPage() {
  const data = await getCentralCategoryMasterData();
  return <CentralCategoryManager initialData={data} />;
}
