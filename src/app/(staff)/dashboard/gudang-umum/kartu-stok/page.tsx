import { CentralSchemaAlert } from "@/components/inventory/central-schema-alert";
import { StockCardViewer } from "@/components/inventory/stock-card-viewer";
import { toWibDateString } from "@/lib/datetime";
import { getCentralStockCardData } from "@/server/central-warehouse";

export const dynamic = "force-dynamic";

export default async function GudangUmumKartuStokPage({
  searchParams,
}: {
  searchParams?: Promise<{ startDate?: string; endDate?: string; all?: string }>;
}) {
  const resolved = searchParams
    ? await searchParams
    : ({} as { startDate?: string; endDate?: string; all?: string });
  const todayWib = toWibDateString();
  const data = await getCentralStockCardData({
    startDate: resolved.startDate || todayWib,
    endDate: resolved.endDate || resolved.startDate || todayWib,
    showAllDates: resolved.all === "1",
  });
  if (!data.schemaReady) {
    return <CentralSchemaAlert message={data.schemaMessage} />;
  }

  return (
    <StockCardViewer
      title="Kartu Stok Gudang Umum (Pusat)"
      subtitle={`Catatan keluar-masuk lengkap Gudang Umum (${data.filterLabel}) beserta user & waktu WIB`}
      scope="central"
      ingredients={data.ingredients}
      movements={data.movements}
      initialStartDate={data.activeStartDate}
      initialEndDate={data.activeEndDate}
    />
  );
}
