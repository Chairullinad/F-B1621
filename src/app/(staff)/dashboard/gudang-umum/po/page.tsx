import { CentralSupplierPoManager } from "@/components/inventory/central-supplier-po-manager";
import { toWibDateString } from "@/lib/datetime";
import { getCentralSuppliersAndPosData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumPoPage({
  searchParams,
}: {
  searchParams?: Promise<{ startDate?: string; endDate?: string; all?: string }>;
}) {
  const resolved = searchParams
    ? await searchParams
    : ({} as { startDate?: string; endDate?: string; all?: string });
  const todayWib = toWibDateString();
  const data = await getCentralSuppliersAndPosData({
    scope: "po",
    startDate: resolved.startDate || todayWib,
    endDate: resolved.endDate || resolved.startDate || todayWib,
    showAllDates: resolved.all === "1",
  });
  return <CentralSupplierPoManager initialData={data} mode="po" />;
}
